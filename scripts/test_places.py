import hashlib
import io
import pathlib
import tempfile
import unittest
import zipfile
from contextlib import redirect_stderr, redirect_stdout
from decimal import Decimal
from unittest.mock import patch
from xml.sax.saxutils import escape

from scripts import places
from scripts.load_complex import InputError

STATION_HEADER = ["역번호", "역사명", "노선번호", "노선명", "역위도", "역경도"]
SCHOOL_HEADER = ["학교ID", "학교명", "학교급구분", "운영상태", "위도", "경도"]
STATIONS = [
    ["2515", "마곡", "S1105", "5호선", "37.55865", "126.83769"],
    ["2516", "발산", "S1105", "5호선", "37.55869", "126.83763"],
    ["430", "이촌(국립중앙박물관)", "I1104", "4호선", "37.52919", "126.96798"],
    ["429", "신용산", "I1104", "4호선", "37.52909", "126.96788"],
]
SCHOOLS = [
    ["B1", "서울가곡초등학교", "초등학교", "운영", "37.5615", "126.8400"],
    ["B2", "봉은중학교", "중학교", "운영", "37.5189", "127.0623"],
]


def station_rows(rows=STATIONS, header=STATION_HEADER):
    return [header, *rows]


def school_rows(rows=SCHOOLS, header=SCHOOL_HEADER):
    return [header, *rows]


def xlsx_bytes(rows):
    """문자열 셀만 가진 시트 하나짜리 xlsx. 빈 값은 셀을 만들지 않음"""
    lines = []
    for row_number, row in enumerate(rows, start=1):
        cells = "".join(
            f'<c r="{chr(65 + index)}{row_number}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'
            for index, value in enumerate(row) if value != ""
        )
        lines.append(f'<row r="{row_number}">{cells}</row>')
    sheet = (
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(lines)}</sheetData></worksheet>'
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("xl/worksheets/sheet1.xml", sheet)
    return buffer.getvalue()


def csv_bytes(rows):
    return ("\ufeff" + "\n".join(",".join(row) for row in rows) + "\n").encode("utf-8")


def by_id(rows):
    return {row["place_id"]: row for row in rows}


def place(place_id="B1", kind="초등학교", name="서울가곡초등학교", line=None,
          lat="37.5615000", lon="126.8400000"):
    return {
        "place_id": place_id, "kind": kind, "name": name, "line": line,
        "lat": Decimal(lat), "lon": Decimal(lon),
    }


class DistanceTest(unittest.TestCase):
    def test_same_point_is_zero(self):
        self.assertEqual(places.distance_m(37.5, 127, 37.5, 127), 0)

    def test_longitude_step_is_shorter_than_latitude_step_in_seoul(self):
        self.assertAlmostEqual(places.distance_m(37.5, 127, 37.51, 127), 1112, delta=1)
        self.assertAlmostEqual(places.distance_m(37.5, 127, 37.5, 127.01), 882, delta=1)

    def test_accepts_decimal(self):
        self.assertAlmostEqual(
            places.distance_m(Decimal("37.5"), Decimal("127"), Decimal("37.51"), Decimal("127")),
            1112, delta=1,
        )


class StationNameTest(unittest.TestCase):
    def test_strips_parentheses_and_ends_with_station_suffix(self):
        cases = {
            "마곡": "마곡역",
            "이촌(국립중앙박물관)": "이촌역",
            "서울역(경의선)": "서울역",
            "신촌역": "신촌역",
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(places.station_name(raw), expected)

    def test_rejects_name_that_is_only_parentheses(self):
        with self.assertRaisesRegex(InputError, "역 이름이 비었습니다"):
            places.station_name("(임시)")


class StationPlacesTest(unittest.TestCase):
    def test_replaces_known_wrong_coordinates(self):
        result = by_id(places.station_places(station_rows()))
        self.assertEqual(
            (result["5호선:마곡"]["lat"], result["5호선:마곡"]["lon"]),
            (Decimal("37.5621820"), Decimal("126.8269300")),
        )
        self.assertEqual(
            (result["4호선:이촌(국립중앙박물관)"]["lat"], result["4호선:이촌(국립중앙박물관)"]["lon"]),
            (Decimal("37.5225250"), Decimal("126.9733500")),
        )
        self.assertEqual(result["5호선:발산"]["lat"], Decimal("37.5586900"))
        self.assertEqual(result["5호선:마곡"]["name"], "마곡역")
        self.assertEqual(result["5호선:마곡"]["kind"], "역")

    def test_fails_when_a_station_to_fix_is_missing(self):
        with self.assertRaisesRegex(InputError, "좌표를 고칠 역이 원본에 없습니다"):
            places.station_places(station_rows(STATIONS[:2]))

    def test_drops_listed_duplicate_station(self):
        rows = STATIONS + [
            ["0736", "이수", "S1107", "7호선", "37.48526", "126.98177"],
            ["0736", "총신대입구(이수)", "S1107", "7호선", "37.48526", "126.98177"],
        ]
        result = by_id(places.station_places(station_rows(rows)))
        self.assertIn("7호선:이수", result)
        self.assertNotIn("7호선:총신대입구(이수)", result)

    def test_collapses_identical_rows_and_rejects_same_id_with_other_coordinates(self):
        same = STATIONS + [["1", "주안역", "I1101", "경인선", "37.46504", "126.68070"]] * 2
        self.assertEqual(len(places.station_places(station_rows(same))), len(STATIONS) + 1)
        moved = STATIONS + [
            ["1", "주안역", "I1101", "경인선", "37.46504", "126.68070"],
            ["1", "주안역", "I1101", "경인선", "37.46604", "126.68070"],
        ]
        with self.assertRaisesRegex(InputError, "좌표가 다릅니다"):
            places.station_places(station_rows(moved))

    def test_rejects_same_id_even_when_one_row_is_outside_the_box(self):
        moved = STATIONS + [
            ["1", "주안역", "I1101", "경인선", "37.46504", "126.68070"],
            ["1", "주안역", "I1101", "경인선", "35.46504", "126.68070"],
        ]
        with self.assertRaisesRegex(InputError, "좌표가 다릅니다"):
            places.station_places(station_rows(moved))

    def test_collapses_spaces_in_line_name(self):
        rows = STATIONS + [["1", "올림픽공원", "S1109", "수도권  도시철도 9호선", "37.5161", "127.1303"]]
        result = by_id(places.station_places(station_rows(rows)))
        self.assertEqual(result["수도권 도시철도 9호선:올림픽공원"]["line"], "수도권 도시철도 9호선")

    def test_keeps_only_stations_inside_the_box(self):
        rows = STATIONS + [["1", "부산", "X", "부산 도시철도 1호선", "35.1151", "129.0422"]]
        self.assertNotIn("부산 도시철도 1호선:부산", by_id(places.station_places(station_rows(rows))))

    def test_rejects_swapped_latitude_and_longitude(self):
        rows = STATIONS + [["1", "시청", "X", "1호선", "126.9754", "37.5635"]]
        with self.assertRaisesRegex(InputError, "역위도: 범위"):
            places.station_places(station_rows(rows))

    def test_rejects_non_number_and_missing_header(self):
        with self.assertRaisesRegex(InputError, "수가 아닙니다"):
            places.station_places(station_rows(STATIONS + [["1", "시청", "X", "1호선", "", "126.97"]]))
        with self.assertRaisesRegex(InputError, "헤더 역경도이 0개"):
            places.station_places(station_rows(header=STATION_HEADER[:-1] + ["경도"]))


class StationGapTest(unittest.TestCase):
    def test_rejects_two_stations_of_one_line_at_the_same_spot(self):
        rows = [
            place("5호선:마곡", "역", "마곡역", "5호선", "37.5586500", "126.8376900"),
            place("5호선:발산", "역", "발산역", "5호선", "37.5586900", "126.8376300"),
        ]
        with self.assertRaisesRegex(InputError, "5호선 마곡역과 발산역의 간격이 7m"):
            places.check_station_gaps(rows)

    def test_allows_close_stations_of_different_lines_and_far_stations_of_one_line(self):
        places.check_station_gaps([
            place("경부선:용산역", "역", "용산역", "경부선", "37.5298900", "126.9647800"),
            place("경원선:용산역", "역", "용산역", "경원선", "37.5298900", "126.9647800"),
            place("5호선:마곡", "역", "마곡역", "5호선", "37.5621820", "126.8269300"),
            place("5호선:발산", "역", "발산역", "5호선", "37.5586900", "126.8376300"),
        ])


class SchoolPlacesTest(unittest.TestCase):
    def test_keeps_only_operating_elementary_schools(self):
        rows = SCHOOLS + [["B3", "폐교초등학교", "초등학교", "폐교", "37.56", "126.84"]]
        self.assertEqual(places.school_places(school_rows(rows)), [place()])

    def test_keeps_schools_just_outside_seoul_and_drops_far_ones(self):
        rows = SCHOOLS + [
            ["B4", "구리초등학교", "초등학교", "운영", "37.6000", "127.1400"],
            ["B5", "대전대화초등학교", "초등학교", "운영", "36.3627", "127.4113"],
        ]
        self.assertEqual(set(by_id(places.school_places(school_rows(rows)))), {"B1", "B4"})

    def test_rejects_duplicate_id_and_swapped_coordinates(self):
        with self.assertRaisesRegex(InputError, "학교ID 중복: B1"):
            places.school_places(school_rows(SCHOOLS + [SCHOOLS[0]]))
        swapped = [["B6", "뒤바뀐초등학교", "초등학교", "운영", "126.84", "37.56"]]
        with self.assertRaisesRegex(InputError, "위도: 범위"):
            places.school_places(school_rows(swapped))


class BuildTest(unittest.TestCase):
    def build(self, directory, station_data, school_data, pinned=True):
        root = pathlib.Path(directory)
        (root / "stations.xlsx").write_bytes(station_data)
        (root / "schools.csv").write_bytes(school_data)
        station_sha = hashlib.sha256(station_data).hexdigest() if pinned else "0" * 64
        with (
            patch.object(places, "STATIONS_SHA256", station_sha),
            patch.object(places, "SCHOOLS_SHA256", hashlib.sha256(school_data).hexdigest()),
        ):
            return places.build(root / "stations.xlsx", root / "schools.csv", root / "places.csv")

    def test_writes_sorted_file_and_is_reproducible(self):
        with tempfile.TemporaryDirectory() as directory:
            output = pathlib.Path(directory) / "places.csv"
            counts = self.build(directory, xlsx_bytes(station_rows()), csv_bytes(school_rows()))
            first = output.read_bytes()
            self.build(directory, xlsx_bytes(station_rows()), csv_bytes(school_rows()))
            self.assertEqual(output.read_bytes(), first)
            self.assertEqual((counts["역"], counts["초등학교"]), (4, 1))
            lines = first.decode("utf-8").splitlines()
            self.assertEqual(lines[0], "place_id,kind,name,line,lat,lon")
            self.assertEqual(lines[1:], sorted(lines[1:]))
            self.assertIn("5호선:마곡,역,마곡역,5호선,37.5621820,126.8269300", lines)
            self.assertIn("B1,초등학교,서울가곡초등학교,,37.5615000,126.8400000", lines)
            self.assertEqual(set(places.load_places(output)), {row.split(",")[0] for row in lines[1:]})

    def test_stops_on_changed_source_and_keeps_existing_output(self):
        with tempfile.TemporaryDirectory() as directory:
            output = pathlib.Path(directory) / "places.csv"
            output.write_text("기존", encoding="utf-8")
            with self.assertRaisesRegex(InputError, "SHA-256이 다릅니다"):
                self.build(directory, xlsx_bytes(station_rows()), csv_bytes(school_rows()), pinned=False)
            self.assertEqual(output.read_text(encoding="utf-8"), "기존")

    def test_stops_when_one_kind_is_empty(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(InputError, "하나도 없습니다"):
                self.build(directory, xlsx_bytes(station_rows()), csv_bytes(school_rows(SCHOOLS[1:])))


class LoadPlacesTest(unittest.TestCase):
    def load(self, text):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "places.csv"
            path.write_text(text, encoding="utf-8", newline="")
            return places.load_places(path)

    HEADER = "place_id,kind,name,line,lat,lon\n"
    STATION = "5호선:발산,역,발산역,5호선,37.5586900,126.8376300\n"
    SCHOOL = "B1,초등학교,서울가곡초등학교,,37.5615000,126.8400000\n"

    def test_reads_rows_with_decimal_coordinates(self):
        result = self.load(self.HEADER + self.STATION + self.SCHOOL)
        self.assertEqual(result["B1"], place())
        self.assertEqual(result["5호선:발산"]["line"], "5호선")

    def test_rejects_bad_files(self):
        cases = {
            "헤더가": "place_id,kind,name\n",
            "place_id 중복": self.HEADER + self.STATION + self.SCHOOL + self.SCHOOL,
            "모르는 kind": self.HEADER + self.STATION + self.SCHOOL.replace("초등학교,서울", "중학교,서울"),
            "kind와 line이 맞지 않습니다": self.HEADER + self.STATION + self.SCHOOL.replace(",,", ",5호선,"),
            "범위": self.HEADER + self.STATION + "B1,초등학교,뒤바뀜,,126.84,37.56\n",
            "하나도 없습니다": self.HEADER + self.STATION,
        }
        for message, text in cases.items():
            with self.subTest(message=message), self.assertRaisesRegex(InputError, message):
                self.load(text)


class LoadTest(unittest.TestCase):
    FILE = {
        "B1": place(),
        "5호선:발산": place("5호선:발산", "역", "발산역", "5호선", "37.5586900", "126.8376300"),
    }

    def db_row(self, row):
        return {**row, "lat": Decimal(str(float(row["lat"]))), "lon": Decimal(str(float(row["lon"])))}

    def run_load(self, fetched, dry_run=False):
        with (
            patch.object(places, "load_places", return_value=self.FILE),
            patch.object(places.collect, "_sb_config", return_value=("url", "key")),
            patch.object(places.load_complex, "fetch_rows", side_effect=fetched),
            patch.object(places.collect, "_sb_request") as request,
            redirect_stdout(io.StringIO()) as output,
            redirect_stderr(io.StringIO()) as errors,
        ):
            code = places.load(dry_run=dry_run)
        return code, request, output.getvalue(), errors.getvalue()

    def test_sends_only_changed_rows_as_strings_without_geog(self):
        moved = {**self.FILE["B1"], "lat": Decimal("37.5")}
        after = [self.db_row(row) for row in self.FILE.values()]
        code, request, output, errors = self.run_load(
            [[self.db_row(moved), self.db_row(self.FILE["5호선:발산"])], after]
        )
        self.assertEqual((code, errors), (0, ""))
        request.assert_called_once_with(
            "POST", "place?on_conflict=place_id", "url", "key",
            body=[{
                "place_id": "B1", "kind": "초등학교", "name": "서울가곡초등학교", "line": None,
                "lat": "37.5615000", "lon": "126.8400000",
            }],
            prefer="resolution=merge-duplicates,return=minimal",
        )
        self.assertIn("보낼 행 1", output)

    def test_second_run_sends_nothing(self):
        same = [self.db_row(row) for row in self.FILE.values()]
        code, request, output, _ = self.run_load([same, same])
        self.assertEqual(code, 0)
        request.assert_not_called()
        self.assertIn("보낼 행 0", output)

    def test_dry_run_does_not_write(self):
        code, request, output, _ = self.run_load([[]], dry_run=True)
        self.assertEqual(code, 0)
        request.assert_not_called()
        self.assertIn("보낼 행 2", output)
        self.assertIn("DB 쓰기 없음", output)

    def test_stops_before_writing_when_database_has_unknown_id(self):
        extra = self.db_row(place("B9", name="사라진초등학교"))
        code, request, _, errors = self.run_load([[extra]])
        self.assertEqual(code, 1)
        request.assert_not_called()
        self.assertIn("DB에만 있는 place_id 1개: B9", errors)

    def test_fails_when_reread_differs(self):
        code, _, _, errors = self.run_load([[], [self.db_row(self.FILE["B1"])]])
        self.assertEqual(code, 1)
        self.assertIn("쓴 뒤 대조 불일치", errors)

    def test_rejects_float_coordinate_from_database(self):
        code, request, _, errors = self.run_load([[{**self.FILE["B1"], "lat": 37.5615}]])
        self.assertEqual(code, 1)
        request.assert_not_called()
        self.assertIn("DB 값이 정확한 수가 아닙니다", errors)


if __name__ == "__main__":
    unittest.main()
