import contextlib
import io
import os
import sys
import unittest
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from decimal import localcontext
from unittest import mock

from scripts import collect


class AreaPrecisionTest(unittest.TestCase):
    def _root(self, kind):
        amount = "<dealAmount>110,000</dealAmount>" if kind == "trade" else "<deposit>50,000</deposit>"
        items = []
        for apt_seq, area in (("APT-NORMAL", "84.98000"), ("APT-LOSS", "84.98765")):
            items.append(
                f"""
                <item>
                  <aptSeq>{apt_seq}</aptSeq>
                  <aptNm>테스트아파트</aptNm>
                  <dealYear>2026</dealYear>
                  <dealMonth>7</dealMonth>
                  <dealDay>1</dealDay>
                  <excluUseAr>{area}</excluUseAr>
                  <floor>10</floor>
                  {amount}
                </item>
                """
            )
        return ET.fromstring(f"<response><body><items>{''.join(items)}</items></body></response>")

    def test_area_accepts_value_preserving_inputs(self):
        self.assertEqual(collect._area("84.9800"), "84.9800")
        self.assertEqual(collect._area("84.98000"), "84.9800")
        self.assertEqual(collect._area("8.498E+1"), "84.9800")
        self.assertEqual(collect._area("+084.9800"), "84.9800")

    def test_area_rejects_precision_loss(self):
        for value in ("84.98765", "1E+30"):
            with self.subTest(value=value), self.assertRaises(collect.ApiError) as raised:
                collect._area(value, "APT-LOSS")
            self.assertEqual(raised.exception.code, "AREA_PRECISION")
            self.assertIn(value, str(raised.exception))
            self.assertIn("APT-LOSS", str(raised.exception))

        with localcontext() as decimal_context:
            decimal_context.prec = 100
            with self.assertRaises(collect.ApiError) as raised:
                collect._area("1E+30", "APT-LOSS")
        self.assertEqual(raised.exception.code, "AREA_PRECISION")

    def test_area_rejects_nonfinite_values(self):
        for value in ("NaN", "sNaN", "Infinity", "-Infinity"):
            with self.subTest(value=value), self.assertRaises(collect.ApiError) as raised:
                collect._area(value, "APT-NONFINITE")
            self.assertEqual(raised.exception.code, "AREA_NONFINITE")
            self.assertNotIsInstance(raised.exception, ValueError)

    def test_area_keeps_conversion_failure_as_value_error(self):
        with self.assertRaises(ValueError):
            collect._area("not-a-number")

    def test_parse_trade_propagates(self):
        with self.assertRaises(collect.ApiError) as raised:
            collect.parse_trade(self._root("trade"), "11680", "2026-07-01T00:00:00+00:00")
        self.assertEqual(raised.exception.code, "AREA_PRECISION")
        self.assertIn("APT-LOSS", str(raised.exception))

    def test_parse_rent_propagates(self):
        with self.assertRaises(collect.ApiError) as raised:
            collect.parse_rent(self._root("rent"), "11680", "2026-07-01T00:00:00+00:00")
        self.assertEqual(raised.exception.code, "AREA_PRECISION")
        self.assertIn("APT-LOSS", str(raised.exception))

    def test_main_records_failure_and_exits_one(self):
        success = {
            "total_count": 1,
            "fetched_rows": 1,
            "page_count": 1,
            "inserted_count": 0,
            "updated_count": 0,
            "unchanged_count": 0,
            "parsed_rows": 1,
            "merged_rows": 1,
            "rows": [],
        }
        argv = [
            "collect.py", "--kind", "both", "--months", "202607",
            "--districts", "11680", "--dry-run",
        ]
        failure = collect.ApiError("AREA_PRECISION", "면적 원문='84.98765' apt_seq='APT-LOSS'")
        stdout = io.StringIO()

        with (
            mock.patch.object(sys, "argv", argv),
            mock.patch.dict(os.environ, {"DATA_GO_KR_KEY": "test-key"}),
            mock.patch.object(collect, "collect_one", side_effect=[failure, success]) as collect_one,
            mock.patch.object(collect, "finish_run") as finish_run,
            mock.patch.object(collect.time, "sleep"),
            contextlib.redirect_stdout(stdout),
            self.assertRaises(SystemExit) as raised,
        ):
            collect.main()

        self.assertEqual(raised.exception.code, 1)
        self.assertEqual(collect_one.call_count, 2)

        failure_calls = [call for call in finish_run.call_args_list if call.args[1] == "error"]
        self.assertEqual(len(failure_calls), 1)
        failure_call = failure_calls[0]
        self.assertEqual(failure_call.args[1], "error")
        self.assertEqual(failure_call.kwargs["error_code"], "AREA_PRECISION")
        self.assertEqual(
            (failure_call.kwargs["kind"], failure_call.kwargs["lawd_cd"], failure_call.kwargs["deal_ym"]),
            ("trade", "11680", "202607"),
        )

        ok_calls = [call for call in finish_run.call_args_list if call.args[1] == "ok"]
        self.assertEqual(len(ok_calls), 1)
        self.assertEqual(
            (ok_calls[0].kwargs["kind"], ok_calls[0].kwargs["lawd_cd"], ok_calls[0].kwargs["deal_ym"]),
            ("rent", "11680", "202607"),
        )

        output = stdout.getvalue()
        for expected in ("84.98765", "APT-LOSS", "trade", "11680", "202607"):
            self.assertIn(expected, output)
        for leaked in ("test-key", "serviceKey", "<response", "https://apis"):
            self.assertNotIn(leaked, output)


class TotalCountTest(unittest.TestCase):
    """totalCount 를 읽지 못한 것과 0 건을 구분해 기록하는지 본다."""

    def setUp(self):
        self.stdout = io.StringIO()
        self.enterContext(contextlib.redirect_stdout(self.stdout))
        # 실제 네트워크 진입 금지
        #   - 통과시키면 테스트가 조용히 외부 API 를 두드림
        self.enterContext(mock.patch.object(
            collect, "urlopen", side_effect=AssertionError("Unexpected network request")))
        self.enterContext(mock.patch.object(collect.time, "sleep"))
        self.count   = self.enterContext(mock.patch.object(collect, "_sb_count", return_value=0))
        self.max_log = self.enterContext(mock.patch.object(collect, "_max_log_id", return_value=0))
        self.upsert  = self.enterContext(mock.patch.object(collect, "upsert", return_value=0))
        self.mark    = self.enterContext(mock.patch.object(collect, "mark_stale", return_value=0))
        self.cfg = collect.CollectConfig(key="", dry_run=False)

    def root(self, total, item=""):
        """total 이 None 이면 totalCount 태그 자체가 없는 응답."""
        tag = "" if total is None else f"<totalCount>{total}</totalCount>"
        return ET.fromstring(f"<response><body>{tag}<items>{item}</items></body></response>")

    def item(self, kind, apt_seq="APT-TEST"):
        amount = "<dealAmount>110,000</dealAmount>" if kind == "trade" else "<deposit>50,000</deposit>"
        return (f"<item><aptSeq>{apt_seq}</aptSeq><aptNm>테스트아파트</aptNm>"
                "<dealYear>2026</dealYear><dealMonth>7</dealMonth><dealDay>1</dealDay>"
                "<excluUseAr>84.98000</excluUseAr><floor>10</floor>" + amount + "</item>")

    def collect_empty(self, total):
        """item 이 없는 1페이지 응답 하나로 collect_one 을 끝까지 돌린다."""
        with mock.patch.object(collect, "_fetch_page", return_value=self.root(total)) as fetch:
            result = collect.collect_one("trade", "11680", "202607", self.cfg)
        fetch.assert_called_once_with("trade", "11680", "202607", 1, "", False)
        self.mark.assert_not_called()
        self.assertEqual(result["page_count"], 0)
        return result

    def assert_unreadable(self, kind, total, item):
        """모순 응답이 ApiError 로 끝나고 그 앞에서 아무것도 건드리지 않았는지 본다."""
        with mock.patch.object(collect, "_fetch_page", return_value=self.root(total, item)) as fetch:
            with self.assertRaises(collect.ApiError) as raised:
                collect.collect_one(kind, "11680", "202607", self.cfg)
        self.assertEqual(raised.exception.code, "TOTALCOUNT_UNREADABLE")
        fetch.assert_called_once()
        # 예외 발생만 확인하면 "예외는 났지만 데이터는 이미 뒤집힌 뒤" 가 통과함
        #   - mark_stale 은 응답에서 사라진 행을 is_current=false 로 PATCH 함
        self.mark.assert_not_called()
        self.upsert.assert_not_called()
        self.count.assert_not_called()
        self.max_log.assert_not_called()

    # -------- totalCount 를 못 읽으면 None, 0 은 0 --------
    # 다섯 모두 is None 판정
    #   - == 0 이나 falsy 로 재면 None 과 0 이 같은 값이 되어 이 테스트의 목적이 사라짐

    def test_missing_tag_no_rows_becomes_none(self):
        self.assertIsNone(self.collect_empty(None)["total_count"])

    def test_empty_tag_no_rows_becomes_none(self):
        self.assertIsNone(self.collect_empty("")["total_count"])

    def test_whitespace_tag_no_rows_becomes_none(self):
        self.assertIsNone(self.collect_empty("   ")["total_count"])

    def test_non_numeric_tag_no_rows_becomes_none(self):
        self.assertIsNone(self.collect_empty("abc")["total_count"])

    def test_zero_stays_zero(self):
        self.assertEqual(self.collect_empty("0")["total_count"], 0)
        self.assertIsNotNone(self.collect_empty("0")["total_count"])

    def test_log_line_survives_none(self):
        self.collect_empty(None)
        self.assertIn("totalCount= NULL", self.stdout.getvalue())

    # -------- 모순 검사 --------

    def test_unreadable_with_rows_raises(self):
        for kind in ("trade", "rent"):
            for total in (None, "", "   ", "abc"):
                with self.subTest(kind=kind, total=total):
                    self.assert_unreadable(kind, total, self.item(kind))

    def test_unreadable_when_parser_drops_all_rows(self):
        """행 존재 판정을 all_rows 로 재는 구현을 걸러내는 음성 테스트."""
        for kind, parser in (("trade", collect.parse_trade), ("rent", collect.parse_rent)):
            with self.subTest(kind=kind):
                item = self.item(kind, apt_seq="")
                # 전제 확인: aptSeq 가 비어 자연키를 못 만들므로 파서가 이 행을 버림
                self.assertEqual(parser(self.root(None, item), "11680", "2026-07-01T00:00:00+00:00"), [])
                self.assert_unreadable(kind, None, item)

    # -------- main 경로: 기록까지 도달하는지 --------

    def run_main(self, roots, kind="trade"):
        """외부 IO 만 막고 main -> collect_one -> finish_run 경로를 실제로 돌린다."""
        argv = ["collect.py", "--kind", kind, "--months", "202607", "--districts", "11680", "--no-resume"]
        requests = []

        def request(method, path, *args, **kwargs):
            requests.append((method, path, kwargs["body"]))
            if method == "POST" and path == "collect_run":
                return [{"id": len(requests)}]
            self.assertEqual(method, "PATCH")
            self.assertTrue(path.startswith("collect_run?id=eq."))

        with (
            mock.patch.object(sys, "argv", argv),
            mock.patch.object(collect, "_get_key", return_value=""),
            mock.patch.object(collect, "_sb_config", return_value=("", "")),
            mock.patch.object(collect, "done_today", side_effect=AssertionError("Resume must be disabled")),
            mock.patch.object(collect, "_fetch_page", side_effect=roots) as fetch,
            mock.patch.object(collect, "_sb_request", side_effect=request),
        ):
            exit_code = 0
            try:
                for _ in range(len(roots) if kind == "trade" else 1):
                    collect.main()
            except SystemExit as error:
                exit_code = error.code
        return requests, fetch.call_count, exit_code

    def test_unreadable_without_items_is_ok(self):
        """진짜 빈 응답은 예외 없이 total_count=NULL 로 남는다. 이 로그의 부수 목적."""
        requests, calls, code = self.run_main([self.root(None)])
        self.assertEqual((len(requests), calls, code), (2, 1, 0))
        self.assertEqual(requests[1][2]["status"], "ok")
        # 키를 빼면 PATCH 가 그 칸을 안 건드려 이전 값이 남음. None 이 그대로 실려야 함
        self.assertIn("total_count", requests[1][2])
        self.assertIsNone(requests[1][2]["total_count"])

    def test_observations_reach_finish_without_extra_requests(self):
        totals = [148, 148, 150, None, None, 0, 154]
        requests, calls, code = self.run_main([self.root(total) for total in totals])
        self.assertEqual(code, 0)
        # 직전 값을 알아내려고 부르는 조회가 하나도 없음
        self.assertEqual(calls, len(totals))
        self.assertEqual(len(requests), 2 * len(totals))
        starts   = [body for method, _, body in requests if method == "POST"]
        finished = [body for method, _, body in requests if method == "PATCH"]
        self.assertEqual(len(starts), len(totals))
        self.assertEqual([body["total_count"] for body in finished], totals)
        self.assertTrue(all(body["status"] == "ok" for body in finished))
        self.assertTrue(all((body["kind"], body["lawd_cd"], body["deal_ym"]) == ("trade", "11680", "202607")
                            for body in finished))

    def test_unreadable_failure_records_error_and_continues(self):
        requests, calls, code = self.run_main(
            [self.root("abc", self.item("trade")), self.root(None)], kind="both")
        self.assertEqual((len(requests), calls, code), (4, 2, 1))
        failure, success = requests[1][2], requests[3][2]
        self.assertEqual((failure["status"], failure["error_code"], failure["kind"]),
                         ("error", "TOTALCOUNT_UNREADABLE", "trade"))
        self.assertEqual((failure["lawd_cd"], failure["deal_ym"]), ("11680", "202607"))
        self.assertEqual((success["status"], success["kind"]), ("ok", "rent"))
        self.assertIsNone(success["total_count"])
        self.upsert.assert_called_once()
        self.assertEqual(self.upsert.call_args.args[1], [])
        self.mark.assert_not_called()
        # 값이 새는 자리는 stdout 이 아니라 collect_run.error_msg
        #   - stdout 만 보면 예외 메시지에 total 원문이 애초에 안 실려 항상 통과
        self.assertNotIn("abc", failure["error_msg"])
        self.assertNotIn("<", failure["error_msg"])
        for token in ("trade", "11680", "202607"):
            self.assertIn(token, failure["error_msg"])
        self.assertNotIn("<response", self.stdout.getvalue())

    def test_page_fetches_unchanged(self):
        for kind in ("trade", "rent"):
            with self.subTest(kind=kind):
                root = self.root(collect.NUM_OF_ROWS + 1, self.item(kind))
                with mock.patch.object(collect, "_fetch_page", return_value=root) as fetch:
                    result = collect.collect_one(kind, "11680", "202607", self.cfg)
                self.assertEqual(result["total_count"], collect.NUM_OF_ROWS + 1)
                self.assertEqual(result["page_count"], 2)
                self.assertEqual([call.args[3] for call in fetch.call_args_list], [1, 2])


class ConnectFailStreakTest(unittest.TestCase):
    OK = {
        "total_count": 1, "fetched_rows": 1, "page_count": 1,
        "inserted_count": 0, "updated_count": 0, "unchanged_count": 0,
        "parsed_rows": 1, "merged_rows": 1, "rows": [],
    }

    def run_main(self, outcomes):
        """구 4개의 매매와 전월세 8구간에 outcomes를 순서대로 돌려줌"""
        argv = [
            "collect.py", "--kind", "both", "--months", "202607",
            "--districts", "11110,11140,11170,11200", "--dry-run",
        ]
        stdout, stderr = io.StringIO(), io.StringIO()
        with (
            mock.patch.object(sys, "argv", argv),
            mock.patch.dict(os.environ, {"DATA_GO_KR_KEY": "test-key"}),
            mock.patch.object(collect, "collect_one", side_effect=outcomes) as collect_one,
            mock.patch.object(collect, "finish_run") as finish_run,
            mock.patch.object(collect.time, "sleep"),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            code = 0
            try:
                collect.main()
            except SystemExit as error:
                code = error.code
        statuses = [call.args[1] for call in finish_run.call_args_list]
        return collect_one.call_count, statuses, code, stdout.getvalue()

    @staticmethod
    def connect():
        return collect.ConnectError("CONNECT", "3회 다시 시도했지만 실패: timed out")

    def test_stops_after_streak_and_skips_the_rest(self):
        calls, statuses, code, _ = self.run_main([self.connect() for _ in range(8)])

        self.assertEqual(calls, collect.MAX_CONNECT_FAIL_STREAK)
        self.assertEqual(statuses, ["error"] * collect.MAX_CONNECT_FAIL_STREAK)
        self.assertIn("연달아", str(code))

    def test_streak_continues_from_trade_into_rent(self):
        outcomes = [self.OK, self.OK, self.connect(), self.connect(), self.connect(),
                    self.OK, self.OK, self.OK]
        calls, _, code, _ = self.run_main(outcomes)

        self.assertEqual(calls, 5)
        self.assertIn("연달아", str(code))

    def test_success_between_failures_resets_the_streak(self):
        outcomes = [self.connect(), self.connect(), self.OK,
                    self.connect(), self.connect(), self.OK, self.OK, self.OK]
        calls, statuses, code, _ = self.run_main(outcomes)

        self.assertEqual(calls, 8)
        self.assertEqual(statuses.count("error"), 4)
        self.assertEqual(code, 1)

    def test_result_code_error_resets_the_streak(self):
        answered = collect.ApiError("04", "HTTP ROUTING ERROR")
        outcomes = [self.connect(), self.connect(), answered,
                    self.connect(), self.connect(), answered, answered, answered]
        calls, _, code, _ = self.run_main(outcomes)

        self.assertEqual(calls, 8)
        self.assertEqual(code, 1)

    def test_fetch_page_raises_connect_error_when_retries_run_out(self):
        with (
            mock.patch.object(collect, "fetch", side_effect=TimeoutError("timed out")) as fetch,
            mock.patch.object(collect.time, "sleep"),
            self.assertRaises(collect.ConnectError) as raised,
        ):
            collect._fetch_page("trade", "11110", "202607", 1, "test-key")

        self.assertEqual(fetch.call_count, collect.MAX_RETRY)
        self.assertEqual(raised.exception.code, "CONNECT")
        self.assertNotIn("test-key", str(raised.exception))


    def test_http_error_status_is_not_a_connect_error(self):
        answered = collect.HTTPError("https://example.invalid/", 500, "Server Error", None, None)
        with (
            mock.patch.object(collect, "fetch", side_effect=answered) as fetch,
            mock.patch.object(collect.time, "sleep"),
            self.assertRaises(collect.ApiError) as raised,
        ):
            collect._fetch_page("trade", "11110", "202607", 1, "test-key")

        self.assertEqual(fetch.call_count, collect.MAX_RETRY)
        self.assertNotIsInstance(raised.exception, collect.ConnectError)
        self.assertEqual(raised.exception.code, "500")
        self.assertNotIn("example.invalid", str(raised.exception))


class RunSummaryTest(unittest.TestCase):
    @staticmethod
    def run_row(status="ok", total=10, ins=0, upd=0, same=10, code=None):
        return {
            "kind": "trade", "lawd_cd": "11680", "deal_ym": "202607", "status": status,
            "total_count": total, "inserted_count": ins, "updated_count": upd,
            "unchanged_count": same, "error_code": code,
            "started_at": "2026-09-24T20:17:00+00:00",
            "finished_at": "2026-09-24T20:17:30+00:00",
        }

    def test_zero_unknown_and_rerun_are_counted_apart(self):
        rows = [
            self.run_row(total=0, same=0),
            self.run_row(total=None, same=0),
            self.run_row(total=10, same=10),
            self.run_row(total=5, ins=2, upd=1, same=2),
        ]
        text = collect.summarize_runs(rows, total=len(rows))
        self.assertIn("| trade | 4 | 0 | 0 | 1 | 1 | 2 | 1 | 12 | 30 |", text)

    def test_failure_table_hides_unsafe_codes(self):
        rows = [
            self.run_row(status="running"),
            self.run_row(status="error", code=""),
            self.run_row(status="error", code="22"),
            self.run_row(status="error", code="x\n::error::y | https://example.com/?k=1"),
            self.run_row(status="error", code="AREA_PRECISION"),
            self.run_row(status="error", code="aB3" * 10 + "xY"),
        ]
        text = collect.failed_runs_table(rows, total=len(rows))
        for expected in ("(끝나지 않음)", "(코드 없음)", "| 22 |", "| AREA_PRECISION |", "(형식 밖 코드)"):
            self.assertIn(expected, text)
        for leaked in ("example.com", "::error", "\nx", "aB3"):
            self.assertNotIn(leaked, text)

    def test_error_msg_is_never_selected(self):
        self.assertNotIn("error_msg", collect.RUN_SUMMARY_SELECT)

    def test_empty_and_partial_reads_are_reported(self):
        self.assertIn("기록된 구간이 없다", collect.summarize_runs([], total=0))
        self.assertIn("전체 2, 읽은 0", collect.summarize_runs([], total=2))
        self.assertIn("전체 3, 읽은 1", collect.summarize_runs([self.run_row()], total=3))
        failures = collect.failed_runs_table([self.run_row()], total=4)
        self.assertIn("기록된 실패 구간이 없다", failures)
        self.assertIn("전체 4, 읽은 1", failures)

    def test_missing_counts_are_not_shown_as_zero(self):
        row = self.run_row()
        row["inserted_count"] = None
        self.assertIn("행 수 기록이 비어 있는 성공 구간 1개", collect.summarize_runs([row], total=1))

    def test_non_list_response_is_a_read_error(self):
        cfg = collect.CollectConfig(key="", dry_run=False)
        with mock.patch.object(collect, "_sb_request", return_value=None):
            with self.assertRaises(ValueError):
                collect.fetch_runs_since("2026-09-24T20:17:00Z", cfg)

    def test_summary_mode_survives_db_error_without_service_key(self):
        env = {"SUPABASE_URL": "http://localhost", "SUPABASE_SERVICE_ROLE_KEY": "test"}
        argv = ["collect.py", "--summary-since", "2026-09-24T20:17:00Z"]
        stdout = io.StringIO()
        with (
            mock.patch.dict(os.environ, env, clear=True),
            mock.patch.object(sys, "argv", argv),
            mock.patch.object(collect, "_sb_request", side_effect=collect.SupabaseError(500, "x")),
            contextlib.redirect_stdout(stdout),
        ):
            collect.main()
        self.assertIn("status=500", stdout.getvalue())

    def test_empty_since_does_not_start_collection(self):
        stdout = io.StringIO()
        with (
            mock.patch.object(sys, "argv", ["collect.py", "--summary-since", ""]),
            mock.patch.object(collect, "_get_key", side_effect=AssertionError("수집 모드로 넘어감")),
            contextlib.redirect_stdout(stdout),
        ):
            collect.main()
        self.assertIn("시작 시각이 비어 있거나", stdout.getvalue())


class MonthsBackTest(unittest.TestCase):
    def test_this_month_follows_kst_when_runner_clock_is_still_last_month(self):
        # UTC 2026-11-30 20:17 = KST 2026-12-01 05:17
        runner_now = datetime(2026, 11, 30, 20, 17, tzinfo=timezone.utc)

        class FixedDatetime(datetime):
            @classmethod
            def now(cls, tz=None):
                # 시간대 없이 부르면 러너 시계를 쓰는 옛 동작. 테스트가 호스트 시간대에 기대지 않게 거부
                if tz is None:
                    raise AssertionError("시간대 없이 now() 호출")
                return runner_now.astimezone(tz)

        with mock.patch.object(collect, "datetime", FixedDatetime):
            self.assertEqual(collect.months_back(3), ["202611", "202610", "202609"])

    def test_january_rolls_back_to_previous_year(self):
        runner_now = datetime(2027, 1, 15, 3, 0, tzinfo=timezone.utc)

        class FixedDatetime(datetime):
            @classmethod
            def now(cls, tz=None):
                # 시간대 없이 부르면 러너 시계를 쓰는 옛 동작. 테스트가 호스트 시간대에 기대지 않게 거부
                if tz is None:
                    raise AssertionError("시간대 없이 now() 호출")
                return runner_now.astimezone(tz)

        with mock.patch.object(collect, "datetime", FixedDatetime):
            self.assertEqual(collect.months_back(2), ["202612", "202611"])


if __name__ == "__main__":
    unittest.main()
