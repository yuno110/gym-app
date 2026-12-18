"""DB를 사용하지 않는 B1 시험 생성기 및 SQL 허용 범위 검사."""
import re
import unittest
from unittest.mock import patch

from suite_b1 import COLUMNS, HERE, probes, script


class CalendarTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql = next((HERE.parents[1] / "migrations").glob("*_b1_calendar_roster.sql")).read_text(
            encoding="utf8"
        )

    def test_read_only(self):
        self.assertNotRegex(self.sql.lower(), r"\b(insert|update|delete|truncate|replace|drop|bypassrls)\b")
        self.assertEqual(set(re.findall(r"\bapp\.(\w+)", self.sql)), {"classes", "bookings"})
        self.assertEqual(self.sql.count("stable security definer set search_path=''"), 2)
        self.assertEqual(self.sql.count("stable security invoker set search_path=''"), 2)
        self.assertEqual(self.sql.count("for select to gym_"), 4)

    def test_probes_match_grants(self):
        expected = {(role, table, col) for role, tables in COLUMNS.items()
                    for table, names in tables.items() for col in names.split()}
        actual = {(role, table, col)
                  for names, table, roles in re.findall(r"grant select\((.*?)\) on app\.(\w+) to (.*?);", self.sql)
                  for role in roles.split(",") for col in names.split(",")}
        self.assertEqual(actual, expected)
        checks = list(probes())
        self.assertEqual(len(checks), len(expected))
        for role, table, col in expected:
            needle = f"revoke select({col}) on app.{table} from {role};"
            self.assertEqual(sum(needle in check and ":'denied'='42501'" in check for check in checks), 1)

    @patch("subprocess.run", side_effect=AssertionError("외부 실행"))
    def test_rollback_scripts(self, blocked):
        for cloud in (False, True):
            sql = script(cloud)
            self.assertEqual(sql.count("\nbegin;"), 1)
            self.assertEqual(sql.count("\nrollback;"), 1)
            self.assertTrue(sql.endswith("rollback;\n\\echo ROLLED_BACK\n"))
            self.assertNotRegex(sql, r"(?im)^\s*commit\s*;")
            self.assertEqual(sql.count("select pg_temp.boundary("), 3)
            self.assertEqual(sql.count("savepoint col;"), 23)
            self.assertEqual(sql.count("release col;"), 23)
            self.assertIn("api.get_calendar(", sql)
            self.assertIn("api.get_class_roster(", sql)
        blocked.assert_not_called()


if __name__ == "__main__":
    unittest.main()
