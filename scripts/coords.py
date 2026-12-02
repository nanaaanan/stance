#!/usr/bin/env python3
"""K-apt 관리정보 파일의 좌표를 complex의 lat, lon, coord_source에 채움.

실행
    python3 scripts/coords.py            DB의 값과 다른 단지만 고침
    python3 scripts/coords.py --dry-run  계획만 출력하고 DB에 쓰지 않음

수집 워크플로의 갱신 job과 동시에 실행하지 말 것
  - 대응표가 바뀌는 도중에 읽으면 코드 공유 여부를 잘못 판단
  - 잘못 넣은 값은 다음 실행에서 고쳐짐
"""

import argparse
import csv
import pathlib
import re
import sys
import time
from collections import Counter
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from urllib.parse import quote

if __package__:
    from . import collect, load_complex
else:
    import collect
    import load_complex

InputError = load_complex.InputError

ROOT = pathlib.Path(__file__).resolve().parents[1]
KAPT_PATH = ROOT / "data" / "seoul-apt-info.csv"
CODE_COLUMN = "k-아파트코드"
# 좌표X가 경도, 좌표Y가 위도
LON_COLUMN = "좌표X"
LAT_COLUMN = "좌표Y"
SOURCE_KAPT = "관리정보"
COORD_SCALE = Decimal("0.0000001")  # complex의 lat, lon은 numeric(10,7)
# complex의 범위 제약과 같은 값
LAT_RANGE = (Decimal(33), Decimal(39))
LON_RANGE = (Decimal(124), Decimal(132))
DB_COLUMNS = ("apt_seq", "kapt_code", "lat", "lon", "coord_source")
APT_SEQ_PATTERN = re.compile(r"[0-9]{5}-[0-9]+")
PROGRESS_EVERY = 500

Coord = tuple[Decimal, Decimal, str]


def _coordinate(text: str, column: str, line: int, bounds: tuple[Decimal, Decimal]) -> Decimal:
    """좌표 문자열을 소수 7자리 Decimal로 변환."""
    try:
        number = Decimal(text)
    except InvalidOperation:
        raise InputError(f"{line}행 {column}: 수가 아닙니다: {text!r}") from None
    if not number.is_finite():
        raise InputError(f"{line}행 {column}: 유한한 수가 아닙니다: {text!r}")
    # 범위 검사는 반올림 전의 값으로
    #   - 39.00000004는 반올림하면 39.0000000이 되어 통과
    if not bounds[0] <= number <= bounds[1]:
        raise InputError(
            f"{line}행 {column}: 범위 {bounds[0]} - {bounds[1]} 밖입니다: {text!r}"
        )
    return number.quantize(COORD_SCALE, rounding=ROUND_HALF_UP)


def load_kapt_coords(path: pathlib.Path = KAPT_PATH) -> dict[str, tuple[Decimal, Decimal] | None]:
    """관리정보 파일의 코드별 (위도, 경도). 좌표가 빈 코드는 None."""
    coords: dict[str, tuple[Decimal, Decimal] | None] = {}
    try:
        with path.open(encoding="cp949", newline="") as source:
            reader = csv.reader(source)
            header = next(reader, None)
            if header is None:
                raise InputError(f"{path.name}: 빈 파일입니다")
            # DictReader는 같은 이름의 헤더가 둘이면 뒤의 값으로 조용히 덮음
            for column in (CODE_COLUMN, LON_COLUMN, LAT_COLUMN):
                if header.count(column) != 1:
                    raise InputError(
                        f"{path.name}: 헤더 {column}이 {header.count(column)}개입니다"
                    )
            code_at = header.index(CODE_COLUMN)
            lon_at = header.index(LON_COLUMN)
            lat_at = header.index(LAT_COLUMN)
            for line, row in enumerate(reader, start=2):
                if len(row) != len(header):
                    raise InputError(f"{path.name} {line}행: 헤더와 값 개수가 다릅니다")
                code = row[code_at]
                if code == "" or code != code.strip():
                    raise InputError(f"{line}행 {CODE_COLUMN}: 비었거나 앞뒤에 공백이 있습니다")
                if code in coords:
                    raise InputError(f"{line}행 {CODE_COLUMN}: 중복: {code}")
                lon_text = row[lon_at].strip()
                lat_text = row[lat_at].strip()
                if lon_text == "" and lat_text == "":
                    coords[code] = None
                    continue
                if lon_text == "" or lat_text == "":
                    raise InputError(f"{line}행: 좌표가 한쪽만 있습니다")
                coords[code] = (
                    _coordinate(lat_text, LAT_COLUMN, line, LAT_RANGE),
                    _coordinate(lon_text, LON_COLUMN, line, LON_RANGE),
                )
    except (OSError, UnicodeError, csv.Error) as error:
        raise InputError(f"관리정보 파일 읽기 실패: {path.name}: {error}") from error
    if not coords:
        raise InputError(f"{path.name}: 행이 없습니다")
    return coords


def _stored_number(value, column: str, apt_seq: str) -> Decimal:
    # bool은 int의 하위 타입
    if isinstance(value, bool) or not isinstance(value, (int, Decimal)):
        raise InputError(f"{apt_seq} {column}: DB 값이 정확한 수가 아닙니다")
    return Decimal(value)


def stored_coord(row: dict) -> Coord | None:
    """DB 행의 좌표 세 칸. 전부 NULL이면 None."""
    values = (row["lat"], row["lon"], row["coord_source"])
    if all(value is None for value in values):
        return None
    if any(value is None for value in values):
        raise InputError(f"{row['apt_seq']}: 좌표 세 칸 중 일부만 채워져 있습니다")
    if not isinstance(row["coord_source"], str):
        raise InputError(f"{row['apt_seq']} coord_source: DB 값이 문자열이 아닙니다")
    return (
        _stored_number(row["lat"], "lat", row["apt_seq"]),
        _stored_number(row["lon"], "lon", row["apt_seq"]),
        row["coord_source"],
    )


def plan(
    rows: list[dict], coords: dict[str, tuple[Decimal, Decimal] | None]
) -> tuple[dict[str, Coord | None], dict[str, int]]:
    """단지마다 있어야 할 좌표와 제외 건수."""
    for row in rows:
        if not isinstance(row["apt_seq"], str) or APT_SEQ_PATTERN.fullmatch(row["apt_seq"]) is None:
            raise InputError(f"apt_seq 형식이 다릅니다: {row['apt_seq']!r}")
    # 대응표가 이 파일에서 코드를 가져오므로 DB의 코드는 전부 파일에 있어야 함
    #   - 없으면 잘린 파일이거나 대응표와 어긋난 파일
    #   - 그대로 진행하면 그 단지들의 좌표를 전부 비움
    unknown = sorted(
        {row["kapt_code"] for row in rows if row["kapt_code"] is not None} - set(coords)
    )
    if unknown:
        raise InputError(
            f"DB의 kapt_code {len(unknown)}개가 관리정보 파일에 없습니다: {', '.join(unknown[:5])}"
        )
    shared = Counter(row["kapt_code"] for row in rows if row["kapt_code"] is not None)
    desired: dict[str, Coord | None] = {}
    counts = {"shared": 0, "blank": 0}
    for row in rows:
        code = row["kapt_code"]
        target = None
        if code is not None:
            if coords[code] is None:
                counts["blank"] += 1
            # 여러 단지가 같은 코드를 쓰면 떨어져 있는 단지들이 같은 좌표로 저장됨
            elif shared[code] > 1:
                counts["shared"] += 1
            else:
                target = (*coords[code], SOURCE_KAPT)
        desired[row["apt_seq"]] = target
    return desired, counts


def changes(rows: list[dict], desired: dict[str, Coord | None]) -> list[tuple[dict, Coord | None, str]]:
    """DB의 값이 있어야 할 값과 다른 단지만."""
    result = []
    for row in rows:
        current = stored_coord(row)
        target = desired[row["apt_seq"]]
        if current == target:
            continue
        kind = "채움" if current is None else "비움" if target is None else "바뀜"
        result.append((row, target, kind))
    return result


def patch_row(sb_url: str, sb_key: str, row: dict, target: Coord | None) -> None:
    """한 단지의 좌표 세 칸을 고침."""
    apt_seq = row["apt_seq"]
    # 읽은 kapt_code를 조건에 넣음
    #   - 읽은 뒤 적재기가 코드를 바꾼 단지에 옛 코드의 좌표를 쓰지 않음
    code_filter = (
        "is.null" if row["kapt_code"] is None else f"eq.{quote(row['kapt_code'], safe='')}"
    )
    path = (
        f"complex?apt_seq=eq.{quote(apt_seq, safe='')}"
        f"&kapt_code={code_filter}&select=apt_seq"
    )
    # 수는 소수 7자리 문자열로 전송
    #   - JSON 수로 보내려면 float를 거쳐야 함
    body = (
        {"lat": None, "lon": None, "coord_source": None}
        if target is None
        else {
            "lat": format(target[0], "f"),
            "lon": format(target[1], "f"),
            "coord_source": target[2],
        }
    )
    # PATCH는 조건에 맞는 행이 없어도 성공으로 응답
    #   - 고친 행을 돌려받아 한 행인지 확인
    try:
        updated = collect._sb_request(
            "PATCH", path, sb_url, sb_key, body=body, prefer="return=representation"
        )
    except ValueError:
        raise InputError(f"{apt_seq}: PATCH 응답이 JSON이 아닙니다") from None
    if updated == []:
        raise InputError(f"{apt_seq}: 읽은 뒤 kapt_code가 바뀌었습니다. 다시 실행하세요")
    if not isinstance(updated, list) or updated != [{"apt_seq": apt_seq}]:
        raise InputError(f"{apt_seq}: PATCH 응답이 그 단지 한 행이 아닙니다")


def verify(rows: list[dict], desired: dict[str, Coord | None]) -> int:
    """다시 읽은 DB가 있어야 할 값과 같은지 확인하고 좌표가 있는 단지 수를 반환."""
    mismatched = []
    filled = 0
    for row in rows:
        current = stored_coord(row)
        filled += current is not None
        # 읽은 뒤 새로 들어온 단지는 좌표가 없어야 함
        if current != desired.get(row["apt_seq"]):
            mismatched.append(row["apt_seq"])
    missing = set(desired) - {row["apt_seq"] for row in rows}
    if mismatched or missing:
        raise InputError(
            f"쓴 뒤 대조 불일치 {len(mismatched)} / 사라진 단지 {len(missing)}: "
            f"{', '.join(sorted(mismatched)[:5])}"
        )
    return filled


def _fetch(sb_url: str, sb_key: str) -> list[dict]:
    # 전체를 읽고 행 수를 대조하는 함수 사용
    #   - 일부만 읽으면 같이 쓰는 코드를 혼자 쓰는 코드로 잘못 봄
    #   - numeric은 Decimal로 받음
    return load_complex.fetch_rows(sb_url, sb_key, "complex", DB_COLUMNS, "apt_seq")


def main(*, dry_run: bool = False) -> int:
    started = time.monotonic()
    done = 0
    try:
        coords = load_kapt_coords()
        sb_url, sb_key = collect._sb_config()
        rows = _fetch(sb_url, sb_key)
        desired, counts = plan(rows, coords)
        todo = changes(rows, desired)
        kinds = Counter(kind for _, _, kind in todo)
        print(f"단지 수 {len(rows)}")
        print(f"있어야 할 좌표 {sum(target is not None for target in desired.values())}")
        print(f"코드 공유로 제외 {counts['shared']}")
        print(f"파일에 좌표 없음 {counts['blank']}")
        print(f"채움 {kinds['채움']} / 바뀜 {kinds['바뀜']} / 비움 {kinds['비움']}")
        if dry_run:
            print("DB 쓰기 없음")
        else:
            for row, target, _ in todo:
                patch_row(sb_url, sb_key, row, target)
                done += 1
                if done % PROGRESS_EVERY == 0:
                    print(f"진행 {done} / {len(todo)}", flush=True)
            filled = verify(_fetch(sb_url, sb_key), desired)
            print(f"좌표 있는 단지 {filled}")
    except (InputError, collect.SupabaseError) as error:
        print(f"[중단] {error}", file=sys.stderr)
        if done:
            print(f"고친 단지 {done}. 다시 실행하면 남은 것만 고칩니다", file=sys.stderr)
        return 1
    print(f"elapsed_sec {time.monotonic() - started:.1f}")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="계획만 출력하고 DB에 쓰지 않음")
    sys.exit(main(dry_run=parser.parse_args().dry_run))
