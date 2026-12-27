#!/usr/bin/env python3
"""K-apt 관리정보 파일의 복도, 난방, 주차대수, 세대수를 kapt_info에 적재

실행
    python3 scripts/kapt_info.py            DB와 다른 행만 고침
    python3 scripts/kapt_info.py --prune    파일에 없는 코드의 행도 지움
    python3 scripts/kapt_info.py --dry-run  계획만 출력하고 DB에 쓰지 않음

--prune은 사람이 파일을 확인한 뒤에만 붙일 것
  - 파일이 잘려 있어도 형식만 맞으면 정상 입력으로 읽힘
  - 매일 도는 워크플로에는 붙이지 않음

단지와 잇는 일은 하지 않음
  - complex_kapt_view가 complex.kapt_code로 읽을 때 이음
  - 대응표가 바뀌어도 다시 실행할 필요 없음
"""

import argparse
import csv
import pathlib
import re
import sys
import time

if __package__:
    from . import collect, load_complex
else:
    import collect
    import load_complex

InputError = load_complex.InputError

ROOT = pathlib.Path(__file__).resolve().parents[1]
KAPT_PATH = ROOT / "data" / "seoul-apt-info.csv"
TABLE = "kapt_info"
CODE_COLUMN = "k-아파트코드"
NAME_COLUMN = "k-아파트명"
CORRIDOR_COLUMN = "k-복도유형"
HEATING_COLUMN = "k-난방방식"
PARKING_COLUMN = "주차대수"
HOUSEHOLDS_COLUMN = "k-전체세대수"
# kapt_info의 CHECK 제약과 같은 값
CORRIDOR_TYPES = frozenset({"계단식", "혼합식", "복도식", "기타"})
HEATING_TYPES = frozenset({"개별난방", "지역난방", "중앙난방", "기타"})
DB_COLUMNS = (
    "kapt_code", "kapt_name", "corridor_type", "heating_type", "parking_count", "households",
)
# 삭제 요청의 주소에 그대로 넣으므로 글자를 제한
CODE_PATTERN = re.compile(r"[A-Za-z0-9]+")
INT4_MAX = 2_147_483_647
DELETE_CHUNK = 100


def _choice(text: str, allowed: frozenset[str], column: str, line: int) -> str | None:
    if text == "":
        return None
    if text not in allowed:
        raise InputError(f"{line}행 {column}: 허용하지 않는 값입니다: {text!r}")
    return text


def _count(text: str, column: str, line: int) -> int | None:
    """빈 값과 0은 None

    원본의 0은 값이 없다는 뜻으로 쓰임
      - 세대수 0인 단지에 주차대수가 적힌 행이 있음
    """
    if text == "":
        return None
    if not text.isascii() or not text.isdigit():
        raise InputError(f"{line}행 {column}: 0 이상의 정수가 아닙니다: {text!r}")
    number = int(text)
    if number > INT4_MAX:
        raise InputError(f"{line}행 {column}: 너무 큰 수입니다: {text!r}")
    return number or None


def load_kapt_info(path: pathlib.Path = KAPT_PATH) -> dict[str, dict]:
    """관리정보 파일을 코드별 DB 행으로

    한 행이라도 틀리면 아무것도 돌려주지 않음
    """
    columns = (
        CODE_COLUMN, NAME_COLUMN, CORRIDOR_COLUMN, HEATING_COLUMN,
        PARKING_COLUMN, HOUSEHOLDS_COLUMN,
    )
    rows: dict[str, dict] = {}
    try:
        with path.open(encoding="cp949", newline="") as source:
            reader = csv.reader(source)
            header = next(reader, None)
            if header is None:
                raise InputError(f"{path.name}: 빈 파일입니다")
            # DictReader는 같은 이름의 헤더가 둘이면 뒤의 값으로 조용히 덮음
            for column in columns:
                if header.count(column) != 1:
                    raise InputError(
                        f"{path.name}: 헤더 {column}이 {header.count(column)}개입니다"
                    )
            at = {column: header.index(column) for column in columns}
            for line, row in enumerate(reader, start=2):
                if len(row) != len(header):
                    raise InputError(f"{path.name} {line}행: 헤더와 값 개수가 다릅니다")
                code = row[at[CODE_COLUMN]]
                if CODE_PATTERN.fullmatch(code) is None:
                    raise InputError(f"{line}행 {CODE_COLUMN}: 형식이 다릅니다: {code!r}")
                if code in rows:
                    raise InputError(f"{line}행 {CODE_COLUMN}: 중복: {code}")
                name = row[at[NAME_COLUMN]].strip()
                if name == "":
                    raise InputError(f"{line}행 {NAME_COLUMN}: 비었습니다")
                rows[code] = {
                    "kapt_code": code,
                    "kapt_name": name,
                    "corridor_type": _choice(
                        row[at[CORRIDOR_COLUMN]].strip(), CORRIDOR_TYPES, CORRIDOR_COLUMN, line
                    ),
                    "heating_type": _choice(
                        row[at[HEATING_COLUMN]].strip(), HEATING_TYPES, HEATING_COLUMN, line
                    ),
                    "parking_count": _count(
                        row[at[PARKING_COLUMN]].strip(), PARKING_COLUMN, line
                    ),
                    "households": _count(
                        row[at[HOUSEHOLDS_COLUMN]].strip(), HOUSEHOLDS_COLUMN, line
                    ),
                }
    except (OSError, UnicodeError, csv.Error) as error:
        raise InputError(f"관리정보 파일 읽기 실패: {path.name}: {error}") from error
    if not rows:
        raise InputError(f"{path.name}: 행이 없습니다")
    return rows


def _stored(rows: list[dict]) -> dict[str, dict]:
    stored: dict[str, dict] = {}
    for row in rows:
        code = row["kapt_code"]
        if not isinstance(code, str) or CODE_PATTERN.fullmatch(code) is None:
            raise InputError(f"kapt_code 형식이 다릅니다: {code!r}")
        stored[code] = {column: row[column] for column in DB_COLUMNS}
    return stored


def plan(desired: dict[str, dict], rows: list[dict]) -> tuple[list[dict], list[str]]:
    """올릴 행과 지울 코드

    값이 같은 행은 올리지 않음
    """
    stored = _stored(rows)
    changed = [row for code, row in sorted(desired.items()) if stored.get(code) != row]
    removed = sorted(set(stored) - set(desired))
    return changed, removed


def write(sb_url: str, sb_key: str, changed: list[dict], removed: list[str]) -> None:
    # 올릴 행 전부를 요청 하나로 보냄
    #   - 나눠 보내면 중간에 실패했을 때 일부만 새 값인 상태가 공개됨
    if changed:
        collect._sb_request(
            "POST", f"{TABLE}?on_conflict=kapt_code", sb_url, sb_key, body=changed,
            prefer="resolution=merge-duplicates,return=minimal",
        )
    for start in range(0, len(removed), DELETE_CHUNK):
        codes = ",".join(removed[start:start + DELETE_CHUNK])
        collect._sb_request(
            "DELETE", f"{TABLE}?kapt_code=in.({codes})", sb_url, sb_key,
            prefer="return=minimal",
        )


def verify(desired: dict[str, dict], rows: list[dict], *, prune: bool) -> int:
    """다시 읽은 DB가 파일과 같은지 확인하고 파일에 없는 행의 수를 반환

    prune이면 파일에 없는 행이 남아 있어도 불일치
    """
    stored = _stored(rows)
    extra = set(stored) - set(desired)
    differing = sorted(
        code for code in set(desired) | (extra if prune else set())
        if stored.get(code) != desired.get(code)
    )
    if differing:
        raise InputError(
            f"쓴 뒤 대조 불일치 {len(differing)}: {', '.join(differing[:5])}"
        )
    return len(extra)


def _fetch(sb_url: str, sb_key: str) -> list[dict]:
    return load_complex.fetch_rows(
        sb_url, sb_key, TABLE, DB_COLUMNS, "kapt_code", pk_column="kapt_code"
    )


def main(*, dry_run: bool = False, prune: bool = False) -> int:
    started = time.monotonic()
    try:
        desired = load_kapt_info()
        sb_url, sb_key = collect._sb_config()
        changed, removed = plan(desired, _fetch(sb_url, sb_key))
        print(f"파일의 단지 {len(desired)}")
        for column in ("corridor_type", "heating_type", "parking_count", "households"):
            filled = sum(row[column] is not None for row in desired.values())
            print(f"{column} 있음 {filled}")
        print(f"올릴 행 {len(changed)} / 파일에 없는 행 {len(removed)}")
        if removed and not prune:
            print("파일에 없는 행은 그대로 둠. 지우려면 --prune")
        if dry_run:
            print("DB 쓰기 없음")
        else:
            write(sb_url, sb_key, changed, removed if prune else [])
            left = verify(desired, _fetch(sb_url, sb_key), prune=prune)
            print(f"적재 뒤 행 수 {len(desired) + left}")
    except (InputError, collect.SupabaseError) as error:
        print(f"[중단] {error}", file=sys.stderr)
        return 1
    print(f"elapsed_sec {time.monotonic() - started:.1f}")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="계획만 출력하고 DB에 쓰지 않음")
    parser.add_argument("--prune", action="store_true", help="파일에 없는 코드의 행을 지움")
    args = parser.parse_args()
    sys.exit(main(dry_run=args.dry_run, prune=args.prune))
