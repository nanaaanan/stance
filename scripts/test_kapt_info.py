import csv
import io
import pathlib
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from scripts import kapt_info
from scripts.load_complex import InputError

HEADER = ["k-아파트코드", "k-아파트명", "k-복도유형", "k-난방방식", "k-전체세대수", "주차대수"]
FIRST = ("A1", "첫단지", "계단식", "개별난방", "390", "480")


def write_kapt(directory, rows, header=HEADER):
    path = pathlib.Path(directory) / "kapt.csv"
    with path.open("w", encoding="cp949", newline="") as source:
        writer = csv.writer(source)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def db_row(code, name="첫단지", corridor="계단식", heating="개별난방", parking=480, households=390):
    return {
        "kapt_code": code, "kapt_name": name, "corridor_type": corridor,
        "heating_type": heating, "parking_count": parking, "households": households,
    }


class LoadKaptInfoTest(unittest.TestCase):
    def load(self, rows, header=HEADER):
        with tempfile.TemporaryDirectory() as directory:
            return kapt_info.load_kapt_info(write_kapt(directory, rows, header))

    def test_파일의_값을_DB_행으로_옮긴다(self):
        self.assertEqual(self.load([FIRST]), {"A1": db_row("A1")})

    def test_빈_값은_None(self):
        loaded = self.load([("A1", "첫단지", "", "", "", "")])
        self.assertEqual(loaded["A1"], db_row("A1", corridor=None, heating=None, parking=None, households=None))

    def test_주차대수와_세대수의_0은_None(self):
        loaded = self.load([("A1", "첫단지", "계단식", "개별난방", "0", "0")])
        self.assertIsNone(loaded["A1"]["parking_count"])
        self.assertIsNone(loaded["A1"]["households"])

    def test_값과_이름의_앞뒤_공백을_뗀다(self):
        loaded = self.load([("A1", " 첫단지 ", " 복도식", "지역난방 ", " 10", "20 ")])
        self.assertEqual(
            loaded["A1"], db_row("A1", corridor="복도식", heating="지역난방", parking=20, households=10)
        )

    def test_기타는_값_그대로(self):
        loaded = self.load([("A1", "첫단지", "기타", "기타", "1", "1")])
        self.assertEqual((loaded["A1"]["corridor_type"], loaded["A1"]["heating_type"]), ("기타", "기타"))

    def test_허용하지_않는_복도와_난방은_중단(self):
        for row in (
            ("A1", "첫단지", "복도", "개별난방", "1", "1"),
            ("A1", "첫단지", "계단식", "개별", "1", "1"),
        ):
            with self.assertRaisesRegex(InputError, "허용하지 않는 값"):
                self.load([row])

    def test_정수가_아닌_수는_중단(self):
        for value in ("1.5", "-3", "열", "１２", "1e3"):
            with self.assertRaisesRegex(InputError, "정수가 아닙니다"):
                self.load([("A1", "첫단지", "계단식", "개별난방", value, "1")])
            with self.assertRaisesRegex(InputError, "정수가 아닙니다"):
                self.load([("A1", "첫단지", "계단식", "개별난방", "1", value)])

    def test_int4를_넘는_수는_중단(self):
        self.assertEqual(
            self.load([("A1", "첫단지", "", "", "2147483647", "")])["A1"]["households"], 2147483647
        )
        with self.assertRaisesRegex(InputError, "너무 큰 수"):
            self.load([("A1", "첫단지", "", "", "2147483648", "")])

    def test_코드가_비었거나_형식이_다르면_중단(self):
        for code in ("", " A1", "A-1", "A1,A2", "가1"):
            with self.assertRaisesRegex(InputError, "형식이 다릅니다"):
                self.load([(code, "첫단지", "", "", "", "")])

    def test_코드가_겹치면_중단(self):
        with self.assertRaisesRegex(InputError, "중복: A1"):
            self.load([FIRST, FIRST])

    def test_이름이_비면_중단(self):
        with self.assertRaisesRegex(InputError, "비었습니다"):
            self.load([("A1", "  ", "", "", "", "")])

    def test_헤더가_없거나_둘이면_중단(self):
        with self.assertRaisesRegex(InputError, "주차대수이 0개"):
            self.load([FIRST[:5]], HEADER[:5])
        with self.assertRaisesRegex(InputError, "주차대수이 2개"):
            self.load([FIRST + ("1",)], HEADER + ["주차대수"])

    def test_값_개수가_헤더와_다르면_중단(self):
        with self.assertRaisesRegex(InputError, "헤더와 값 개수가 다릅니다"):
            self.load([FIRST[:5]])

    def test_빈_파일과_행_없는_파일은_중단(self):
        with tempfile.TemporaryDirectory() as directory:
            empty = pathlib.Path(directory) / "empty.csv"
            empty.write_bytes(b"")
            with self.assertRaisesRegex(InputError, "빈 파일"):
                kapt_info.load_kapt_info(empty)
        with self.assertRaisesRegex(InputError, "행이 없습니다"):
            self.load([])

    def test_없는_파일과_다른_인코딩은_중단(self):
        with self.assertRaisesRegex(InputError, "읽기 실패"):
            kapt_info.load_kapt_info(pathlib.Path("/없는/경로.csv"))
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "utf8.csv"
            path.write_text(",".join(HEADER) + "\n", encoding="utf-8")
            with self.assertRaisesRegex(InputError, "읽기 실패"):
                kapt_info.load_kapt_info(path)

    def test_레포의_파일을_전부_읽는다(self):
        loaded = kapt_info.load_kapt_info()
        self.assertGreater(len(loaded), 0)
        self.assertTrue(all(row["parking_count"] != 0 for row in loaded.values()))
        self.assertTrue(all(row["households"] != 0 for row in loaded.values()))


class PlanTest(unittest.TestCase):
    def test_DB가_비었으면_전부_올린다(self):
        desired = {"A2": db_row("A2"), "A1": db_row("A1")}
        changed, removed = kapt_info.plan(desired, [])
        self.assertEqual([row["kapt_code"] for row in changed], ["A1", "A2"])
        self.assertEqual(removed, [])

    def test_값이_같은_행은_올리지_않는다(self):
        desired = {"A1": db_row("A1"), "A2": db_row("A2")}
        self.assertEqual(kapt_info.plan(desired, [db_row("A1"), db_row("A2")]), ([], []))

    def test_값이_하나라도_다르면_그_행만_올린다(self):
        desired = {"A1": db_row("A1"), "A2": db_row("A2", parking=None)}
        changed, removed = kapt_info.plan(desired, [db_row("A1"), db_row("A2")])
        self.assertEqual(changed, [db_row("A2", parking=None)])
        self.assertEqual(removed, [])

    def test_파일에_없는_코드는_지운다(self):
        changed, removed = kapt_info.plan({"A1": db_row("A1")}, [db_row("A1"), db_row("B9"), db_row("A0")])
        self.assertEqual((changed, removed), ([], ["A0", "B9"]))

    def test_DB의_코드_형식이_다르면_중단(self):
        for code in (None, 3, "A-1"):
            with self.assertRaisesRegex(InputError, "kapt_code 형식"):
                kapt_info.plan({}, [db_row(code)])

    def test_DB의_다른_칸은_비교하지_않는다(self):
        stored = {**db_row("A1"), "loaded_at": "2026-01-01T00:00:00+00:00"}
        self.assertEqual(kapt_info.plan({"A1": db_row("A1")}, [stored]), ([], []))


class WriteTest(unittest.TestCase):
    def test_올릴_행은_요청_하나로_보낸다(self):
        changed = [db_row(f"A{number}") for number in range(1200)]
        with patch.object(kapt_info.collect, "_sb_request") as request:
            kapt_info.write("https://db", "key", changed, [])
        request.assert_called_once_with(
            "POST", "kapt_info?on_conflict=kapt_code", "https://db", "key", body=changed,
            prefer="resolution=merge-duplicates,return=minimal",
        )

    def test_지울_코드는_100개씩_보낸다(self):
        removed = [f"A{number}" for number in range(150)]
        with patch.object(kapt_info.collect, "_sb_request") as request:
            kapt_info.write("https://db", "key", [], removed)
        paths = [call.args[1] for call in request.call_args_list]
        self.assertEqual([call.args[0] for call in request.call_args_list], ["DELETE", "DELETE"])
        self.assertEqual(paths[0], f"kapt_info?kapt_code=in.({','.join(removed[:100])})")
        self.assertEqual(paths[1], f"kapt_info?kapt_code=in.({','.join(removed[100:])})")

    def test_바뀐_것이_없으면_요청하지_않는다(self):
        with patch.object(kapt_info.collect, "_sb_request") as request:
            kapt_info.write("https://db", "key", [], [])
        request.assert_not_called()


class VerifyTest(unittest.TestCase):
    def test_같으면_통과(self):
        for prune in (False, True):
            self.assertEqual(
                kapt_info.verify({"A1": db_row("A1")}, [db_row("A1")], prune=prune), 0
            )

    def test_값이_다르거나_행이_모자라면_중단(self):
        desired = {"A1": db_row("A1")}
        for rows in ([db_row("A1", parking=1)], []):
            for prune in (False, True):
                with self.assertRaisesRegex(InputError, "쓴 뒤 대조 불일치 1"):
                    kapt_info.verify(desired, rows, prune=prune)

    def test_파일에_없는_행은_지우기로_했을_때만_불일치(self):
        desired = {"A1": db_row("A1")}
        rows = [db_row("A1"), db_row("A2")]
        self.assertEqual(kapt_info.verify(desired, rows, prune=False), 1)
        with self.assertRaisesRegex(InputError, "쓴 뒤 대조 불일치 1: A2"):
            kapt_info.verify(desired, rows, prune=True)


class MainTest(unittest.TestCase):
    def run_main(self, fetched, dry_run=False, desired=None, prune=False):
        desired = desired or {"A1": db_row("A1")}
        out, err = io.StringIO(), io.StringIO()
        with (
            patch.object(kapt_info, "load_kapt_info", return_value=desired),
            patch.object(kapt_info.collect, "_sb_config", return_value=("https://db", "key")),
            patch.object(kapt_info, "_fetch", side_effect=fetched) as fetch,
            patch.object(kapt_info, "write") as write,
            redirect_stdout(out), redirect_stderr(err),
        ):
            code = kapt_info.main(dry_run=dry_run, prune=prune)
        return code, out.getvalue(), err.getvalue(), write, fetch

    def test_dry_run은_쓰지_않는다(self):
        code, out, _, write, fetch = self.run_main([[]], dry_run=True)
        self.assertEqual(code, 0)
        self.assertIn("올릴 행 1 / 파일에 없는 행 0", out)
        self.assertIn("DB 쓰기 없음", out)
        write.assert_not_called()
        self.assertEqual(fetch.call_count, 1)

    def test_쓰고_다시_읽어_대조한다(self):
        code, out, _, write, fetch = self.run_main(
            [[db_row("B1")], [db_row("A1")]], prune=True
        )
        self.assertEqual(code, 0)
        write.assert_called_once_with("https://db", "key", [db_row("A1")], ["B1"])
        self.assertEqual(fetch.call_count, 2)
        self.assertIn("적재 뒤 행 수 1", out)

    def test_prune이_없으면_파일에_없는_행을_지우지_않는다(self):
        code, out, _, write, _ = self.run_main(
            [[db_row("B1")], [db_row("A1"), db_row("B1")]]
        )
        self.assertEqual(code, 0)
        write.assert_called_once_with("https://db", "key", [db_row("A1")], [])
        self.assertIn("올릴 행 1 / 파일에 없는 행 1", out)
        self.assertIn("지우려면 --prune", out)
        self.assertIn("적재 뒤 행 수 2", out)

    def test_대조가_어긋나면_실패로_끝난다(self):
        code, _, err, _, _ = self.run_main([[], []])
        self.assertEqual(code, 1)
        self.assertIn("[중단] 쓴 뒤 대조 불일치", err)

    def test_파일_오류는_DB에_닿기_전에_실패로_끝난다(self):
        out, err = io.StringIO(), io.StringIO()
        with (
            patch.object(kapt_info, "load_kapt_info", side_effect=InputError("나쁜 파일")),
            patch.object(kapt_info.collect, "_sb_config") as config,
            redirect_stdout(out), redirect_stderr(err),
        ):
            code = kapt_info.main()
        self.assertEqual(code, 1)
        self.assertIn("[중단] 나쁜 파일", err.getvalue())
        config.assert_not_called()


if __name__ == "__main__":
    unittest.main()
