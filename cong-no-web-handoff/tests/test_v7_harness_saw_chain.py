"""SK-001: hàm trong harness chạy lại migration cũ thì phải áp 2027-01-01-v7-so-da-thay.sql sau đó, ngay trong hàm đó.

Migration cũ tạo lại chữ ký cũ cạnh chữ ký có saw mặc định, nên lệnh không saw sau đó báo "function is not unique" (42725).
Chỉ đọc mã (ast), không cần DB. Đọc được hằng đường dẫn, tên file trong tuple/list, biến cục bộ và vòng for; đường dẫn ghép kiểu
khác thì không thấy."""
from __future__ import annotations

import ast
import re
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1] / "tools"
NEW = "2027-01-01-v7-so-da-thay.sql"
UNDO = "2027-01-01-v7-so-da-thay.rollback.sql"
CREATES = re.compile(r"FUNCTION sokhach\.(?:edit_trip_price|edit_trip_info|edit_legacy_trip|set_trip_fee_type|replace_trip_fee"
                     r"|void_trip_fee|add_trip_fees|set_trip_domestic|_change_trip_fees|_change_legacy)\s*\(")
SQL_NAME = re.compile(r"\d{4}-\d\d-\d\d-[\w-]+(?:\.rollback)?\.sql")
Names = dict[str, list[str]]


def old_files() -> set[str]:
    """Mọi file trước 1/1/2027 tạo một trong mười hàm (chữ ký cũ), cộng file hoàn tác của chính migration saw."""
    older = {path.name for path in (TOOLS / "migrations").glob("*.sql")
             if path.name < "2027-01-01" and CREATES.search(path.read_text(encoding="utf-8"))}
    return older | {UNDO}


def parts(node: ast.expr, names: Names) -> list[list[str]] | None:
    """File của từng phần tử khi biết số phần tử: tuple, list, hay comprehension chạy trên tuple/list viết sẵn."""
    if isinstance(node, (ast.Tuple, ast.List)):
        return [mentions(item, names) for item in node.elts]
    if isinstance(node, (ast.ListComp, ast.GeneratorExp)):
        loop = node.generators[0]
        if isinstance(loop.target, ast.Name) and isinstance(loop.iter, (ast.Tuple, ast.List)):
            return [mentions(node.elt, {**names, loop.target.id: mentions(item, names)}) for item in loop.iter.elts]
    return None


def mentions(node: ast.AST, names: Names) -> list[str]:
    """Tên file SQL mà biểu thức trỏ tới, giữ thứ tự."""
    if isinstance(node, ast.Constant):
        return SQL_NAME.findall(node.value) if isinstance(node.value, str) else []
    if isinstance(node, ast.JoinedStr):
        return SQL_NAME.findall("".join(v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str)))
    if isinstance(node, ast.Name):
        return names.get(node.id, [])
    split = parts(node, names) if isinstance(node, ast.expr) else None
    if split is not None:
        return [name for part in split for name in part]
    return [name for child in ast.iter_child_nodes(node) for name in mentions(child, names)]


def bind(target: ast.expr, value: ast.expr, names: Names) -> None:
    if isinstance(target, ast.Name):
        names[target.id] = mentions(value, names)
    elif isinstance(target, ast.Tuple):
        split = parts(value, names)
        if split is None or len(split) != len(target.elts):
            split = [mentions(value, names)] * len(target.elts)
        for item, found in zip(target.elts, split, strict=True):
            if isinstance(item, ast.Name):
                names[item.id] = found


def applied(function: ast.FunctionDef, names: Names) -> list[str]:
    """File được đưa vào .sql(...) theo thứ tự trong mã; .rejects(...) cuộn lại nên không tính."""
    local, found = dict(names), []

    def visit(node: ast.AST) -> None:
        if isinstance(node, ast.Assign):
            visit(node.value)
            for target in node.targets:
                bind(target, node.value, local)
            return
        if isinstance(node, ast.For):
            bind(node.target, node.iter, local)
            for statement in node.body + node.orelse:
                visit(statement)
            return
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "sql" and node.args:
            found.extend(mentions(node.args[0], local))
        for child in ast.iter_child_nodes(node):
            visit(child)

    visit(function)
    return found


def constants(tree: ast.Module, base: Names) -> Names:
    names = dict(base)
    for statement in tree.body:
        if isinstance(statement, ast.Assign):
            for target in statement.targets:
                bind(target, statement.value, names)
    return names


def chains(source: str, base: Names, old: set[str]) -> dict[str, bool]:
    """Hàm (kể cả phương thức) có chạy file cũ -> sau file cũ cuối cùng có áp lại file saw không."""
    tree = ast.parse(source)
    names = constants(tree, base)
    owners = [tree, *(node for node in tree.body if isinstance(node, ast.ClassDef))]
    result = {}
    for function in (node for owner in owners for node in owner.body if isinstance(node, ast.FunctionDef)):
        run = applied(function, names)
        last_old = max((index for index, name in enumerate(run) if name in old), default=None)
        if last_old is not None:
            result[function.name] = NEW in run[last_old + 1:]
    return result


def harness_constants() -> Names:
    return constants(ast.parse((TOOLS / "pg_v7_harness.py").read_text(encoding="utf-8")), {})


class SawChainTest(unittest.TestCase):
    def test_every_replayed_old_migration_is_followed_by_the_saw_file(self):
        old, base = old_files(), harness_constants()
        files = [*sorted(TOOLS.glob("test_pg_v7_*.py")), TOOLS / "rehearse_v7_deploy.py", TOOLS / "test_v7_backup.py",
                 TOOLS / "pg_v7_harness.py"]
        seen = {f"{path.name}:{name}": ok for path in files
                for name, ok in chains(path.read_text(encoding="utf-8"), base, old).items()}
        self.assertEqual([where for where, ok in seen.items() if not ok], [], f"apply {NEW} after the last old migration")
        # Bộ đọc mù thì danh sách lỗi cũng rỗng: phải thấy đủ các kiểu chuỗi đang có (hằng, vòng for tên file, list tên file).
        for where in ("test_pg_v7_backend.py:check_migration", "test_pg_v7_backend_khoa_chu.py:check_khoa_chu",
                      "test_pg_v7_backend_locks.py:check_csm_migration", "test_pg_v7_backend_sheet_keep.py:check_sheet_keep",
                      "test_pg_v7_backend_vat.py:check_vat_so_goc_migration",
                      "test_pg_v7_backend_audit_sql.py:_check_catalog"):
            self.assertIn(where, seen)

    def test_the_old_set_is_read_from_the_migrations(self):
        old = old_files()
        for name in ("2026-10-22-v7-nhap-sheet.sql", "2026-10-29-v7-phu-phi-b.sql", "2026-10-28-v7-phu-phi-core-a.rollback.sql",
                     "2026-12-23-v7-giu-ghi-chu-phi.rollback.sql", UNDO):
            self.assertIn(name, old)
        self.assertNotIn(NEW, old)

    def test_a_planted_violation_is_reported(self):
        base = {"OLD": ["2026-11-01-v7-khoa-chu.sql"], "NEW_FILE": [NEW], "UNDO_FILE": [UNDO]}
        source = '''
def missing(pg):
    pg.sql(OLD.read_text())
def too_early(pg):
    pg.sql(NEW_FILE.read_text())
    pg.sql(OLD.read_text())
def undone_only(pg):
    pg.sql(UNDO_FILE.read_text())
def listed_before(pg):
    for name in ("2027-01-01-v7-so-da-thay.sql", "2026-11-01-v7-khoa-chu.sql"):
        pg.sql((ROOT / name).read_text())
def followed(pg):
    forward, back = (path.read_text() for path in (NEW_FILE, UNDO_FILE))
    pg.sql(back)
    pg.sql(OLD.read_text())
    pg.sql(forward)
'''
        self.assertEqual(chains(source, base, old_files()), {
            "missing": False, "too_early": False, "undone_only": False, "listed_before": False, "followed": True})


if __name__ == "__main__":
    unittest.main()
