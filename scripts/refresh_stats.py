#!/usr/bin/env python3
"""매매와 전월세 파생값, 가장 가까운 역과 초등학교를 DB 함수로 한 번씩 갱신한다.

인자로 함수 이름을 주면 그 함수만 호출
"""

import sys
import time

from collect import SupabaseError, _sb_config, _sb_request

# 매매를 먼저 갱신
#   - 전세가율 뷰는 창이 같은 두 표만 이음
#   - 앞이 실패하면 뒤를 부르지 않아 둘이 같은 창에 머묾
# 거리는 마지막
#   - 앞의 두 표와 무관해 거리 갱신이 실패해도 파생값은 이미 갱신된 상태
#   - 워크플로에서 이 스크립트보다 coords.py가 먼저 돌아야 그날 바뀐 좌표로 계산
FUNCTIONS = ("refresh_trade_stats", "refresh_rent_stats", "refresh_complex_nearest")
# 인자로만 부르는 함수
#   - 기본 목록에 넣지 않음
#     - 앞 함수가 실패하면 뒤를 부르지 않는 구조라 서로를 막음
#   - 원장 확인 시각은 파생값 갱신이 실패한 날에도 갱신되어야 함
EXTRA_FUNCTIONS = ("refresh_data_as_of",)


def main(argv=()) -> int:
    names = tuple(argv) or FUNCTIONS
    unknown = [name for name in names if name not in FUNCTIONS + EXTRA_FUNCTIONS]
    if unknown:
        print(f"모르는 함수: {unknown}", file=sys.stderr)
        return 2

    sb_url, sb_key = _sb_config()

    for name in names:
        # 요청 한 번의 왕복 시간
        #   - 비교 대상은 각 함수의 DB 문장 제한 25초 (마이그레이션에서 함수 단위로 지정)
        started = time.monotonic()
        try:
            result = _sb_request("POST", f"rpc/{name}", sb_url, sb_key, body={})
        except SupabaseError as error:
            elapsed = time.monotonic() - started
            print(f"{name} status={error.status} {error.detail[:300]}", file=sys.stderr)
            print(f"elapsed_sec {elapsed:.1f}", file=sys.stderr)
            return 1
        elapsed = time.monotonic() - started

        print(name)
        for key, value in result.items():
            print(f"{key} {value}")
        print(f"elapsed_sec {elapsed:.1f}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
