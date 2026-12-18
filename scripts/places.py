#!/usr/bin/env python3
"""역과 초등학교 위치를 data/places.csv로 뽑고 place 표에 적재

실행
    python3 scripts/places.py --build --stations 원본.xlsx --schools 원본.csv
        두 원본에서 data/places.csv 생성
    python3 scripts/places.py
        data/places.csv를 place 표에 적재
        DB의 값과 다른 행만 전송
    python3 scripts/places.py --dry-run
        적재 계획만 출력

수집 워크플로가 도는 동안 적재하지 말 것
  - 갱신 job이 일부만 바뀐 place로 거리를 계산
"""

import argparse
import csv
import hashlib
import io
import math
import os
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

if __package__:
    from . import collect, load_complex
else:
    import collect
    import load_complex

InputError = load_complex.InputError

ROOT = pathlib.Path(__file__).resolve().parents[1]
PLACES_PATH = ROOT / "data" / "places.csv"
COLUMNS = ("place_id", "kind", "name", "line", "lat", "lon")
KIND_STATION = "역"
KIND_SCHOOL = "초등학교"

# 원본이 바뀌면 아래 좌표 고침과 제외 목록을 다시 확인해야 함
STATIONS_SHA256 = "cdf1d84a7e5c898b2aacd622783ba8ba9af35c40bee0561dc97d55ce8e063f94"
SCHOOLS_SHA256 = "36636f7320eea5a9dafca63da32dbc375f838ec44fc2807b6c0db4a5cb5731a0"

STATION_COLUMNS = ("역사명", "노선명", "역위도", "역경도")
SCHOOL_COLUMNS = ("학교ID", "학교명", "학교급구분", "운영상태", "위도", "경도")

COORD_SCALE = Decimal("0.0000001")  # place의 lat, lon은 numeric(10,7)
# place의 범위 제약과 같은 값
LAT_RANGE = (Decimal(33), Decimal(39))
LON_RANGE = (Decimal(124), Decimal(132))
# 서울과 그 둘레만 남김
#   - 시 경계의 단지는 경기도의 역이나 학교가 더 가까울 수 있음
BOX_LAT = (Decimal("37.2"), Decimal("37.9"))
BOX_LON = (Decimal("126.5"), Decimal("127.5"))

# 원본 좌표가 이웃 역의 자리에 찍힌 행
#   - 키는 원본의 (노선명, 역사명), 값은 (위도, 경도)
#   - 값의 출처는 서울교통공사 1-8호선 역사 좌표 파일
STATION_FIXES = {
    ("4호선", "이촌(국립중앙박물관)"): (Decimal("37.522525"), Decimal("126.97335")),
    ("5호선", "마곡"): (Decimal("37.562182"), Decimal("126.82693")),
}
# 같은 노선의 같은 역이 다른 이름으로 한번 더 실린 행
STATION_DROPS = {("7호선", "총신대입구(이수)")}
# 같은 노선의 다른 역이 이보다 가까우면 한쪽 좌표가 틀린 것
MIN_STATION_GAP_M = 200
EARTH_RADIUS_M = 6371000

SHEET_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def distance_m(lat1, lon1, lat2, lon2) -> float:
    """두 점 사이의 구면 거리(m)"""
    phi1, phi2 = math.radians(float(lat1)), math.radians(float(lat2))
    half_dphi = (phi2 - phi1) / 2
    half_dlambda = math.radians(float(lon2) - float(lon1)) / 2
    a = math.sin(half_dphi) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(half_dlambda) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def _coordinate(text: str, label: str, bounds: tuple[Decimal, Decimal]) -> Decimal:
    try:
        number = Decimal(text.strip())
    except InvalidOperation:
        raise InputError(f"{label}: 수가 아닙니다: {text!r}") from None
    # 위도와 경도가 뒤바뀐 원본은 여기서 전부 걸림
    if not number.is_finite() or not bounds[0] <= number <= bounds[1]:
        raise InputError(f"{label}: 범위 {bounds[0]} - {bounds[1]} 밖입니다: {text!r}")
    return number.quantize(COORD_SCALE, rounding=ROUND_HALF_UP)


def _in_box(lat: Decimal, lon: Decimal) -> bool:
    return BOX_LAT[0] <= lat <= BOX_LAT[1] and BOX_LON[0] <= lon <= BOX_LON[1]


def _read_checked(path: pathlib.Path, expected_sha: str) -> bytes:
    try:
        raw = path.read_bytes()
    except OSError as error:
        raise InputError(f"원본 읽기 실패: {path.name}: {error}") from error
    actual = hashlib.sha256(raw).hexdigest()
    if actual != expected_sha:
        raise InputError(
            f"{path.name}: SHA-256이 다릅니다. 새 판이면 좌표 고침과 제외 목록을 다시 확인하세요: {actual}"
        )
    return raw


def _column_number(reference: str) -> int:
    number = 0
    for letter in re.match(r"[A-Z]+", reference).group():
        number = number * 26 + ord(letter) - 64
    return number - 1


def _xlsx_rows(raw: bytes) -> list[list[str]]:
    """xlsx 첫 시트의 행

    값은 전부 문자열
    """
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            names = archive.namelist()
            shared = []
            if "xl/sharedStrings.xml" in names:
                for item in ET.fromstring(archive.read("xl/sharedStrings.xml")):
                    shared.append("".join(node.text or "" for node in item.iter(f"{SHEET_NS}t")))
            sheets = sorted(name for name in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name))
            if not sheets:
                raise InputError("xlsx에 시트가 없습니다")
            sheet = ET.fromstring(archive.read(sheets[0]))
    except (zipfile.BadZipFile, ET.ParseError, KeyError) as error:
        raise InputError(f"xlsx 읽기 실패: {error}") from error
    rows = []
    for row in sheet.iter(f"{SHEET_NS}row"):
        cells: dict[int, str] = {}
        for cell in row.iter(f"{SHEET_NS}c"):
            value = cell.find(f"{SHEET_NS}v")
            text = "" if value is None else value.text or ""
            # 빈 칸은 셀 자체가 없으므로 위치는 r 속성으로만 알 수 있음
            if cell.get("t") == "s":
                text = shared[int(text)]
            elif cell.get("t") == "inlineStr":
                text = "".join(node.text or "" for node in cell.iter(f"{SHEET_NS}t"))
            cells[_column_number(cell.get("r"))] = text
        if cells:
            rows.append([cells.get(index, "") for index in range(max(cells) + 1)])
    return rows


def _records(rows: list[list[str]], required: tuple[str, ...], source: str) -> list[dict]:
    if not rows:
        raise InputError(f"{source}: 빈 파일입니다")
    header = rows[0]
    for column in required:
        if header.count(column) != 1:
            raise InputError(f"{source}: 헤더 {column}이 {header.count(column)}개입니다")
    records = []
    for line, row in enumerate(rows[1:], start=2):
        if len(row) > len(header):
            raise InputError(f"{source} {line}행: 헤더보다 값이 많습니다")
        padded = row + [""] * (len(header) - len(row))
        record = {column: padded[header.index(column)].strip() for column in required}
        record["_line"] = line
        records.append(record)
    if not records:
        raise InputError(f"{source}: 행이 없습니다")
    return records


def station_name(raw_name: str) -> str:
    """괄호 설명을 떼고 '역'으로 끝나게 맞춘 역 이름"""
    name = re.sub(r"\([^)]*\)", "", raw_name).strip()
    if name == "":
        raise InputError(f"역 이름이 비었습니다: {raw_name!r}")
    return name if name.endswith("역") else name + "역"


def station_places(rows: list[list[str]]) -> list[dict]:
    """역 원본의 행을 place 행으로 변환"""
    records = _records(rows, STATION_COLUMNS, "역 원본")
    places: dict[str, dict] = {}
    fixed = set()
    for record in records:
        raw_name = record["역사명"]
        line_name = " ".join(record["노선명"].split())
        label = f"역 원본 {record['_line']}행"
        if raw_name == "" or line_name == "":
            raise InputError(f"{label}: 역사명이나 노선명이 비었습니다")
        key = (line_name, raw_name)
        if key in STATION_DROPS:
            continue
        lat = _coordinate(record["역위도"], f"{label} 역위도", LAT_RANGE)
        lon = _coordinate(record["역경도"], f"{label} 역경도", LON_RANGE)
        if key in STATION_FIXES:
            lat, lon = (value.quantize(COORD_SCALE) for value in STATION_FIXES[key])
            fixed.add(key)
        # 역번호는 노선끼리 겹치고 노선번호와 묶어도 겹침
        place_id = f"{line_name}:{raw_name}"
        place = {
            "place_id": place_id, "kind": KIND_STATION, "name": station_name(raw_name),
            "line": line_name, "lat": lat, "lon": lon,
        }
        # 원본에 같은 행이 두번 실린 역이 있음
        #   - 좌표까지 같을 때만 하나로 취급
        if place_id in places and places[place_id] != place:
            raise InputError(f"{label}: 같은 노선과 이름인데 좌표가 다릅니다: {place_id}")
        places[place_id] = place
    missing = set(STATION_FIXES) - fixed
    if missing:
        raise InputError(f"좌표를 고칠 역이 원본에 없습니다: {sorted(missing)}")
    # 범위는 중복 검사 뒤에 적용
    #   - 먼저 거르면 한쪽이 범위 밖인 좌표 충돌을 놓침
    return [place for place in places.values() if _in_box(place["lat"], place["lon"])]


def check_station_gaps(places: list[dict]) -> None:
    """같은 노선의 다른 역이 너무 가까우면 중단"""
    by_line: dict[str, list[dict]] = {}
    for place in places:
        if place["kind"] == KIND_STATION:
            by_line.setdefault(place["line"], []).append(place)
    for line_name, stations in by_line.items():
        for index, first in enumerate(stations):
            for second in stations[index + 1:]:
                gap = distance_m(first["lat"], first["lon"], second["lat"], second["lon"])
                if gap < MIN_STATION_GAP_M:
                    raise InputError(
                        f"{line_name} {first['name']}과 {second['name']}의 간격이 {gap:.0f}m입니다. "
                        "한쪽 좌표가 틀렸습니다"
                    )


def school_places(rows: list[list[str]]) -> list[dict]:
    """학교 원본에서 운영 중인 초등학교만 place 행으로 변환"""
    records = _records(rows, SCHOOL_COLUMNS, "학교 원본")
    places: dict[str, dict] = {}
    for record in records:
        label = f"학교 원본 {record['_line']}행"
        if record["학교급구분"] != KIND_SCHOOL or record["운영상태"] != "운영":
            continue
        if record["학교ID"] == "" or record["학교명"] == "":
            raise InputError(f"{label}: 학교ID나 학교명이 비었습니다")
        lat = _coordinate(record["위도"], f"{label} 위도", LAT_RANGE)
        lon = _coordinate(record["경도"], f"{label} 경도", LON_RANGE)
        if not _in_box(lat, lon):
            continue
        if record["학교ID"] in places:
            raise InputError(f"{label}: 학교ID 중복: {record['학교ID']}")
        places[record["학교ID"]] = {
            "place_id": record["학교ID"], "kind": KIND_SCHOOL, "name": record["학교명"],
            "line": None, "lat": lat, "lon": lon,
        }
    return list(places.values())


def build(stations_path: pathlib.Path, schools_path: pathlib.Path,
          output_path: pathlib.Path = PLACES_PATH) -> Counter:
    """두 원본에서 places.csv 생성

    검사에 실패하면 기존 파일을 바꾸지 않음
    """
    station_rows = _xlsx_rows(_read_checked(stations_path, STATIONS_SHA256))
    try:
        school_text = _read_checked(schools_path, SCHOOLS_SHA256).decode("utf-8-sig")
    except UnicodeError as error:
        raise InputError(f"{schools_path.name}: UTF-8이 아닙니다") from error
    school_rows = list(csv.reader(io.StringIO(school_text, newline="")))

    places = station_places(station_rows) + school_places(school_rows)
    check_station_gaps(places)
    ids = Counter(place["place_id"] for place in places)
    duplicated = sorted(place_id for place_id, count in ids.items() if count > 1)
    if duplicated:
        raise InputError(f"place_id 중복: {duplicated[:5]}")
    counts = Counter(place["kind"] for place in places)
    if counts[KIND_STATION] == 0 or counts[KIND_SCHOOL] == 0:
        raise InputError("역이나 초등학교가 하나도 없습니다")

    # 정렬과 줄바꿈을 고정해 다시 만들어도 같은 파일이 나오게 함
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(COLUMNS)
    for place in sorted(places, key=lambda item: item["place_id"]):
        writer.writerow([
            place["place_id"], place["kind"], place["name"], place["line"] or "",
            format(place["lat"], "f"), format(place["lon"], "f"),
        ])
    temporary = output_path.with_suffix(".csv.tmp")
    temporary.write_text(buffer.getvalue(), encoding="utf-8", newline="")
    os.replace(temporary, output_path)
    return counts


def load_places(path: pathlib.Path = PLACES_PATH) -> dict[str, dict]:
    """places.csv의 행

    키는 place_id
    """
    try:
        with path.open(encoding="utf-8", newline="") as source:
            rows = list(csv.reader(source))
    except (OSError, UnicodeError, csv.Error) as error:
        raise InputError(f"{path.name} 읽기 실패: {error}") from error
    if not rows or tuple(rows[0]) != COLUMNS:
        raise InputError(f"{path.name}: 헤더가 {', '.join(COLUMNS)}가 아닙니다")
    places: dict[str, dict] = {}
    for line, row in enumerate(rows[1:], start=2):
        if len(row) != len(COLUMNS):
            raise InputError(f"{path.name} {line}행: 칸 수가 다릅니다")
        place = dict(zip(COLUMNS, row))
        if place["place_id"] == "" or place["name"] == "":
            raise InputError(f"{path.name} {line}행: place_id나 name이 비었습니다")
        if place["place_id"] in places:
            raise InputError(f"{path.name} {line}행: place_id 중복: {place['place_id']}")
        if place["kind"] not in (KIND_STATION, KIND_SCHOOL):
            raise InputError(f"{path.name} {line}행: 모르는 kind: {place['kind']!r}")
        # 역은 노선이 있어야 하고 학교는 없어야 함
        #   - place의 제약과 같은 규칙
        if (place["kind"] == KIND_STATION) != (place["line"] != ""):
            raise InputError(f"{path.name} {line}행: kind와 line이 맞지 않습니다")
        place["line"] = place["line"] or None
        place["lat"] = _coordinate(place["lat"], f"{path.name} {line}행 lat", LAT_RANGE)
        place["lon"] = _coordinate(place["lon"], f"{path.name} {line}행 lon", LON_RANGE)
        places[place["place_id"]] = place
    counts = Counter(place["kind"] for place in places.values())
    # 한 종류가 통째로 빠진 파일을 적재하면 그 거리가 전부 사라짐
    if counts[KIND_STATION] == 0 or counts[KIND_SCHOOL] == 0:
        raise InputError(f"{path.name}: 역이나 초등학교가 하나도 없습니다")
    return places


def _stored(row: dict) -> dict:
    """DB 행을 파일 행과 비교할 수 있는 꼴로 변환"""
    for column in ("lat", "lon"):
        # bool은 int의 하위 타입
        if isinstance(row[column], bool) or not isinstance(row[column], (int, Decimal)):
            raise InputError(f"{row['place_id']} {column}: DB 값이 정확한 수가 아닙니다")
    return {
        "place_id": row["place_id"], "kind": row["kind"], "name": row["name"],
        "line": row["line"],
        "lat": Decimal(row["lat"]).quantize(COORD_SCALE),
        "lon": Decimal(row["lon"]).quantize(COORD_SCALE),
    }


def _fetch(sb_url: str, sb_key: str) -> dict[str, dict]:
    rows = load_complex.fetch_rows(sb_url, sb_key, "place", COLUMNS, "place_id", "place_id")
    return {row["place_id"]: _stored(row) for row in rows}


def changed_rows(places: dict[str, dict], stored: dict[str, dict]) -> list[dict]:
    """DB에 없거나 값이 다른 행

    DB에만 있는 place_id가 있으면 중단
    """
    # 쓰기 전에 검사
    #   - 지우는 일은 complex_nearest가 참조하고 있어 사람이 순서를 정해야 함
    db_only = sorted(set(stored) - set(places))
    if db_only:
        raise InputError(
            f"DB에만 있는 place_id {len(db_only)}개: {', '.join(db_only[:5])}. "
            "아무것도 쓰지 않았습니다"
        )
    return [place for place_id, place in places.items() if stored.get(place_id) != place]


def _payload(place: dict) -> dict:
    # 수는 소수 7자리 문자열로 전송
    #   - JSON 수로 보내려면 float를 거쳐야 함
    # geog는 DB가 lat, lon에서 만드는 칸이라 보내지 않음
    return {**place, "lat": format(place["lat"], "f"), "lon": format(place["lon"], "f")}


def load(*, dry_run: bool = False) -> int:
    try:
        places = load_places()
        sb_url, sb_key = collect._sb_config()
        todo = changed_rows(places, _fetch(sb_url, sb_key))
        counts = Counter(place["kind"] for place in places.values())
        print(f"역 {counts[KIND_STATION]} / 초등학교 {counts[KIND_SCHOOL]}")
        print(f"보낼 행 {len(todo)}")
        if dry_run:
            print("DB 쓰기 없음")
            return 0
        for start in range(0, len(todo), collect.UPSERT_CHUNK):
            chunk = [_payload(place) for place in todo[start:start + collect.UPSERT_CHUNK]]
            collect._sb_request(
                "POST", "place?on_conflict=place_id", sb_url, sb_key, body=chunk,
                prefer="resolution=merge-duplicates,return=minimal",
            )
        if _fetch(sb_url, sb_key) != places:
            raise InputError("쓴 뒤 대조 불일치. 다시 실행하세요")
        print(f"place 행 {len(places)}")
    except (InputError, collect.SupabaseError) as error:
        print(f"[중단] {error}", file=sys.stderr)
        return 1
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", action="store_true", help="두 원본에서 data/places.csv 생성")
    parser.add_argument("--stations", type=pathlib.Path, help="도시철도역사정보 xlsx")
    parser.add_argument("--schools", type=pathlib.Path, help="초중등학교위치 csv")
    parser.add_argument("--dry-run", action="store_true", help="적재 계획만 출력")
    args = parser.parse_args(argv)
    if not args.build:
        return load(dry_run=args.dry_run)
    if args.stations is None or args.schools is None:
        parser.error("--build에는 --stations와 --schools가 필요합니다")
    try:
        counts = build(args.stations, args.schools)
    except InputError as error:
        print(f"[중단] {error}", file=sys.stderr)
        return 1
    print(f"역 {counts[KIND_STATION]} / 초등학교 {counts[KIND_SCHOOL]}")
    print(f"출력 {PLACES_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
