import csv
import io
import pathlib
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from decimal import Decimal
from unittest.mock import patch

from scripts import coords
from scripts.load_complex import InputError

HEADER = ["k-아파트코드", "k-아파트명", "좌표X", "좌표Y"]
SEOUL = ("K-1", "첫단지", "126.9596386", "37.5006676")


def write_kapt(directory, rows, header=HEADER):
    path = pathlib.Path(directory) / "kapt.csv"
    with path.open("w", encoding="cp949", newline="") as source:
        writer = csv.writer(source)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def db_row(apt_seq, kapt_code=None, lat=None, lon=None, coord_source=None):
    return {
        "apt_seq": apt_seq, "kapt_code": kapt_code,
        "lat": lat, "lon": lon, "coord_source": coord_source,
    }


def filled(apt_seq, kapt_code, lat, lon):
    return db_row(apt_seq, kapt_code, Decimal(lat), Decimal(lon), "관리정보")


class LoadKaptCoordsTest(unittest.TestCase):
    def load(self, rows, header=HEADER):
        with tempfile.TemporaryDirectory() as directory:
            return coords.load_kapt_coords(write_kapt(directory, rows, header))

    def test_reads_x_as_lon_and_y_as_lat(self):
        self.assertEqual(
            self.load([SEOUL]),
            {"K-1": (Decimal("37.5006676"), Decimal("126.9596386"))},
        )

    def test_blank_pair_is_none(self):
        self.assertEqual(self.load([("K-1", "첫단지", "", "")]), {"K-1": None})

    def test_rounds_half_up_to_seven_places(self):
        result = self.load([("K-1", "첫단지", "126.95963865", "37.50066764")])
        self.assertEqual(result["K-1"], (Decimal("37.5006676"), Decimal("126.9596387")))

    def test_swapped_coordinates_stop(self):
        with self.assertRaisesRegex(InputError, "범위"):
            self.load([("K-1", "첫단지", "37.5006676", "126.9596386")])

    def test_range_is_checked_before_rounding(self):
        with self.assertRaisesRegex(InputError, "범위"):
            self.load([("K-1", "첫단지", "126.9596386", "39.00000004")])
        with self.assertRaisesRegex(InputError, "범위"):
            self.load([("K-1", "첫단지", "123.99999996", "37.5006676")])

    def test_range_ends_pass(self):
        result = self.load([("K-1", "a", "124", "33"), ("K-2", "b", "132", "39")])
        self.assertEqual(result["K-1"], (Decimal(33), Decimal(124)))
        self.assertEqual(result["K-2"], (Decimal(39), Decimal(132)))

    def test_one_sided_blank_stops(self):
        for row in (("K-1", "a", "126.9596386", ""), ("K-1", "a", "", "37.5006676")):
            with self.subTest(row=row), self.assertRaisesRegex(InputError, "한쪽"):
                self.load([row])

    def test_not_a_finite_number_stops(self):
        for text in ("abc", "NaN", "Infinity"):
            with self.subTest(text=text), self.assertRaises(InputError):
                self.load([("K-1", "a", text, "37.5006676")])

    def test_blank_or_padded_code_stops(self):
        for code in ("", " K-1"):
            with self.subTest(code=code), self.assertRaisesRegex(InputError, "공백"):
                self.load([(code, "a", "126.9596386", "37.5006676")])

    def test_duplicate_code_stops(self):
        with self.assertRaisesRegex(InputError, "중복"):
            self.load([SEOUL, SEOUL])

    def test_missing_or_repeated_header_stops(self):
        with self.assertRaisesRegex(InputError, "0개"):
            self.load([("K-1", "a", "37.5")], ["k-아파트코드", "k-아파트명", "좌표X"])
        with self.assertRaisesRegex(InputError, "2개"):
            self.load([], ["k-아파트코드", "좌표X", "좌표X", "좌표Y"])

    def test_row_width_mismatch_stops(self):
        with self.assertRaisesRegex(InputError, "개수"):
            self.load([("K-1", "a", "126.9596386")])

    def test_header_only_file_stops(self):
        with self.assertRaisesRegex(InputError, "행이 없습니다"):
            self.load([])

    def test_non_cp949_file_stops(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "kapt.csv"
            path.write_text("k-아파트코드,좌표X,좌표Y\nK-1,126.9,37.5\n", encoding="utf-8")
            with self.assertRaisesRegex(InputError, "읽기 실패"):
                coords.load_kapt_coords(path)


class PlanTest(unittest.TestCase):
    COORDS = {
        "K-1": (Decimal("37.5006676"), Decimal("126.9596386")),
        "K-2": (Decimal("37.6000000"), Decimal("127.0000000")),
        "K-3": None,
    }

    def test_single_code_gets_coordinates(self):
        desired, counts = coords.plan([db_row("11110-1", "K-1")], self.COORDS)
        self.assertEqual(
            desired,
            {"11110-1": (Decimal("37.5006676"), Decimal("126.9596386"), "관리정보")},
        )
        self.assertEqual(counts, {"shared": 0, "blank": 0})

    def test_shared_code_and_blank_and_no_code_get_none(self):
        rows = [
            db_row("11110-1", "K-1"), db_row("11110-2", "K-1"),
            db_row("11110-3", "K-3"), db_row("11110-4"),
        ]
        desired, counts = coords.plan(rows, self.COORDS)
        self.assertEqual(set(desired.values()), {None})
        self.assertEqual(counts, {"shared": 2, "blank": 1})

    def test_db_code_missing_from_file_stops(self):
        with self.assertRaisesRegex(InputError, "1개가 관리정보 파일에 없습니다"):
            coords.plan([db_row("11110-1", "K-9")], self.COORDS)

    def test_unexpected_apt_seq_stops(self):
        for apt_seq in ("11110-1&lat=is.null", "1111-1", None):
            with self.subTest(apt_seq=apt_seq), self.assertRaisesRegex(InputError, "형식"):
                coords.plan([db_row(apt_seq)], self.COORDS)


class ChangesTest(unittest.TestCase):
    TARGET = (Decimal("37.5006676"), Decimal("126.9596386"), "관리정보")

    def kinds(self, row, target):
        return [kind for _, _, kind in coords.changes([row], {row["apt_seq"]: target})]

    def test_same_value_is_not_a_change(self):
        self.assertEqual(self.kinds(filled("11110-1", "K-1", "37.5006676", "126.9596386"), self.TARGET), [])
        self.assertEqual(self.kinds(db_row("11110-1"), None), [])

    def test_trailing_zeros_and_integers_compare_as_numbers(self):
        target = (Decimal("37.5000000"), Decimal("127.0000000"), "관리정보")
        row = db_row("11110-1", "K-1", Decimal("37.5"), 127, "관리정보")
        self.assertEqual(self.kinds(row, target), [])

    def test_fill_change_clear(self):
        self.assertEqual(self.kinds(db_row("11110-1", "K-1"), self.TARGET), ["채움"])
        self.assertEqual(
            self.kinds(filled("11110-1", "K-1", "37.5006677", "126.9596386"), self.TARGET),
            ["바뀜"],
        )
        self.assertEqual(
            self.kinds(filled("11110-1", "K-1", "37.5006676", "126.9596386"), None), ["비움"]
        )

    def test_float_or_partial_db_value_stops(self):
        with self.assertRaisesRegex(InputError, "정확한 수"):
            coords.changes([db_row("11110-1", "K-1", 37.5, Decimal("127"), "관리정보")], {"11110-1": None})
        with self.assertRaisesRegex(InputError, "일부만"):
            coords.changes([db_row("11110-1", "K-1", Decimal("37.5"))], {"11110-1": None})


class PatchRowTest(unittest.TestCase):
    TARGET = (Decimal("37.5000000"), Decimal("126.9596386"), "관리정보")

    def patch_row(self, row, target, response):
        with patch.object(coords.collect, "_sb_request", return_value=response) as request:
            coords.patch_row("url", "key", row, target)
        return request

    def test_sends_fixed_scale_text_with_read_code_as_condition(self):
        request = self.patch_row(db_row("11110-1", "K 1"), self.TARGET, [{"apt_seq": "11110-1"}])
        request.assert_called_once_with(
            "PATCH",
            "complex?apt_seq=eq.11110-1&kapt_code=eq.K%201&select=apt_seq",
            "url", "key",
            body={"lat": "37.5000000", "lon": "126.9596386", "coord_source": "관리정보"},
            prefer="return=representation",
        )

    def test_clear_sends_nulls_and_null_code_condition(self):
        request = self.patch_row(db_row("11110-1"), None, [{"apt_seq": "11110-1"}])
        request.assert_called_once_with(
            "PATCH",
            "complex?apt_seq=eq.11110-1&kapt_code=is.null&select=apt_seq",
            "url", "key",
            body={"lat": None, "lon": None, "coord_source": None},
            prefer="return=representation",
        )

    def test_zero_rows_means_code_changed(self):
        with self.assertRaisesRegex(InputError, "다시 실행"):
            self.patch_row(db_row("11110-1", "K-1"), self.TARGET, [])

    def test_non_json_response_stops(self):
        with (
            patch.object(coords.collect, "_sb_request", side_effect=ValueError("not json")),
            self.assertRaisesRegex(InputError, "JSON"),
        ):
            coords.patch_row("url", "key", db_row("11110-1", "K-1"), self.TARGET)

    def test_unexpected_response_stops(self):
        for response in (None, {"apt_seq": "11110-1"}, [{"apt_seq": "11110-2"}],
                         [{"apt_seq": "11110-1"}, {"apt_seq": "11110-1"}]):
            with self.subTest(response=response), self.assertRaisesRegex(InputError, "한 행"):
                self.patch_row(db_row("11110-1", "K-1"), self.TARGET, response)


class VerifyTest(unittest.TestCase):
    TARGET = (Decimal("37.5006676"), Decimal("126.9596386"), "관리정보")

    def test_counts_filled_rows_when_all_match(self):
        rows = [filled("11110-1", "K-1", "37.5006676", "126.9596386"), db_row("11110-2")]
        self.assertEqual(coords.verify(rows, {"11110-1": self.TARGET, "11110-2": None}), 1)

    def test_new_row_without_coordinates_is_fine(self):
        self.assertEqual(coords.verify([db_row("11110-9")], {}), 0)

    def test_mismatch_or_vanished_row_stops(self):
        with self.assertRaisesRegex(InputError, "불일치 1"):
            coords.verify([db_row("11110-1", "K-1")], {"11110-1": self.TARGET})
        with self.assertRaisesRegex(InputError, "사라진 단지 1"):
            coords.verify([], {"11110-1": None})


class MainTest(unittest.TestCase):
    COORDS = {"K-1": (Decimal("37.5006676"), Decimal("126.9596386")), "K-2": None}
    PATCH_OK = [{"apt_seq": "11110-1"}]

    def run_main(self, fetches, responses, dry_run=False):
        with (
            patch.object(coords, "load_kapt_coords", return_value=self.COORDS),
            patch.object(coords.collect, "_sb_config", return_value=("url", "key")),
            patch.object(coords.load_complex, "fetch_rows", side_effect=fetches) as fetch,
            patch.object(coords.collect, "_sb_request", side_effect=responses) as request,
            patch.object(coords.time, "monotonic", side_effect=[10.0, 13.26]),
            redirect_stdout(io.StringIO()) as output,
            redirect_stderr(io.StringIO()) as errors,
        ):
            code = coords.main(dry_run=dry_run)
        return code, fetch, request, output.getvalue().splitlines(), errors.getvalue()

    def test_first_run_patches_only_rows_that_differ(self):
        before = [db_row("11110-1", "K-1"), db_row("11110-2", "K-2"), db_row("11110-3")]
        after = [filled("11110-1", "K-1", "37.5006676", "126.9596386"), *before[1:]]
        code, fetch, request, output, errors = self.run_main([before, after], [self.PATCH_OK])
        self.assertEqual(code, 0)
        self.assertEqual(request.call_count, 1)
        fetch.assert_called_with(
            "url", "key", "complex",
            ("apt_seq", "kapt_code", "lat", "lon", "coord_source"), "apt_seq",
        )
        self.assertEqual(output, [
            "단지 수 3",
            "있어야 할 좌표 1",
            "코드 공유로 제외 0",
            "파일에 좌표 없음 1",
            "채움 1 / 바뀜 0 / 비움 0",
            "좌표 있는 단지 1",
            "elapsed_sec 3.3",
        ])
        self.assertEqual(errors, "")

    def test_second_run_sends_no_patch(self):
        rows = [filled("11110-1", "K-1", "37.5006676", "126.9596386"), db_row("11110-2", "K-2")]
        code, _, request, output, _ = self.run_main([rows, rows], [])
        self.assertEqual(code, 0)
        request.assert_not_called()
        self.assertIn("채움 0 / 바뀜 0 / 비움 0", output)

    def test_code_became_shared_clears_coordinates(self):
        before = [filled("11110-1", "K-1", "37.5006676", "126.9596386"), db_row("11110-2", "K-1")]
        after = [db_row("11110-1", "K-1"), db_row("11110-2", "K-1")]
        code, _, request, output, _ = self.run_main([before, after], [self.PATCH_OK])
        self.assertEqual(code, 0)
        self.assertEqual(request.call_args.kwargs["body"],
                         {"lat": None, "lon": None, "coord_source": None})
        self.assertIn("채움 0 / 바뀜 0 / 비움 1", output)
        self.assertIn("좌표 있는 단지 0", output)

    def test_dry_run_reads_but_does_not_write(self):
        code, fetch, request, output, _ = self.run_main([[db_row("11110-1", "K-1")]], [], dry_run=True)
        self.assertEqual(code, 0)
        self.assertEqual(fetch.call_count, 1)
        request.assert_not_called()
        self.assertEqual(output[-2:], ["DB 쓰기 없음", "elapsed_sec 3.3"])

    def test_request_failure_reports_progress_and_exits_with_one(self):
        before = [db_row("11110-1", "K-1"), db_row("11110-2", "K-2", Decimal("37.5"), Decimal("127"), "관리정보")]
        failure = coords.collect.SupabaseError(0, "timed out")
        code, fetch, _, _, errors = self.run_main([before], [self.PATCH_OK, failure])
        self.assertEqual(code, 1)
        self.assertEqual(fetch.call_count, 1)
        self.assertIn("[중단] status=0 timed out", errors)
        self.assertIn("고친 단지 1", errors)

    def test_verification_mismatch_exits_with_one(self):
        before = [db_row("11110-1", "K-1")]
        code, _, _, _, errors = self.run_main([before, before], [self.PATCH_OK])
        self.assertEqual(code, 1)
        self.assertIn("대조 불일치 1", errors)


if __name__ == "__main__":
    unittest.main()
