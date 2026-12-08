"""Tách một file migration thành các câu SQL ở mức ngoài cùng, như psql đọc (MIGRATION-GHI, 8/12/2026).

Chỉ để `v7_migrate.py` biết file có phải đúng một khối `BEGIN; … COMMIT;` không: nếu phải thì dòng ghi bảng
`sokhach.schema_migration` chèn ngay trước `COMMIT` cuối và rơi vào cùng giao dịch với migration. Bỏ qua chú thích (`--`,
`/* */` lồng nhau), chuỗi `'…'` (kể cả `E'…'`), tên `"…"`, thân `$tag$…$tag$` và dấu `;` trong ngoặc. Gặp lệnh psql
(`\\…`), `BEGIN ATOMIC` hay chuỗi không đóng thì báo lý do, không đoán: file đó chạy nguyên văn và ghi bảng sau.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_DOLLAR = re.compile(r"\$([A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$")
_WORD = re.compile(r"[A-Za-z_]+")


@dataclass(frozen=True)
class Statement:
    start: int  # chữ đầu tiên của câu (sau khoảng trắng và chú thích)
    end: int  # ngay sau dấu `;` kết thúc câu
    words: tuple[str, ...]  # tối đa bốn từ khóa đầu, viết hoa, không tính chữ trong chuỗi/thân hàm


@dataclass(frozen=True)
class Script:
    statements: tuple[Statement, ...]
    problem: str | None  # lý do không tách chắc được; None là tách được


def _ident(ch: str) -> bool:
    return ch.isalnum() or ch in "_$"


def parse(text: str) -> Script:
    statements: list[Statement] = []
    start: int | None = None
    skeleton: list[str] = []
    depth = 0
    i, n = 0, len(text)

    def problem(reason: str) -> Script:
        return Script(tuple(statements), reason)

    while i < n:
        ch = text[i]
        if text.startswith("--", i):
            newline = text.find("\n", i)
            i = n if newline < 0 else newline
            continue
        if text.startswith("/*", i):
            level, i = 1, i + 2
            while i < n and level:
                if text.startswith("/*", i):
                    level, i = level + 1, i + 2
                elif text.startswith("*/", i):
                    level, i = level - 1, i + 2
                else:
                    i += 1
            if level:
                return problem("chú thích /* không đóng")
            skeleton.append(" ")
            continue
        if ch.isspace():
            skeleton.append(" ")
            i += 1
            continue
        if start is None:
            start = i
        if ch == "\\":
            return problem("có lệnh psql (\\…)")
        if ch == "'":
            escaped = i > 0 and text[i - 1] in "eE" and (i < 2 or not _ident(text[i - 2]))
            i += 1
            while True:
                if i >= n:
                    return problem("chuỗi ' không đóng")
                if escaped and text[i] == "\\":
                    i += 2
                elif text[i] == "'":
                    if text.startswith("''", i):
                        i += 2
                    else:
                        i += 1
                        break
                else:
                    i += 1
            skeleton.append(" '' ")
            continue
        if ch == '"':
            close = i + 1
            while True:
                close = text.find('"', close)
                if close < 0:
                    return problem('tên " không đóng')
                if text.startswith('""', close):
                    close += 2
                    continue
                break
            skeleton.append(' "" ')
            i = close + 1
            continue
        if ch == "$" and not (i > 0 and _ident(text[i - 1])):
            tag = _DOLLAR.match(text, i)
            if tag:
                close = text.find(tag.group(0), tag.end())
                if close < 0:
                    return problem("thân $…$ không đóng")
                skeleton.append(" $$ ")
                i = close + len(tag.group(0))
                continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == ";" and depth == 0:
            words = tuple(w.upper() for w in _WORD.findall("".join(skeleton))[:4])
            if words[:1] == ("CREATE",) and "ATOMIC" in _WORD.findall("".join(skeleton).upper()):
                return problem("có BEGIN ATOMIC")
            statements.append(Statement(start, i + 1, words))
            start, skeleton = None, []
            i += 1
            continue
        skeleton.append(ch)
        i += 1
    if start is not None:
        return problem("câu cuối không có dấu ;")
    if depth:
        return problem("ngoặc ( ) không khớp")
    return Script(tuple(statements), None)


def _opens(words: tuple[str, ...]) -> bool:
    return words[:1] == ("BEGIN",) or words[:2] == ("START", "TRANSACTION")


def _closes(words: tuple[str, ...]) -> bool:
    return words[:1] in (("COMMIT",), ("END",)) and "PREPARED" not in words


def _controls(words: tuple[str, ...]) -> bool:
    if words[:1] == ("ROLLBACK",):
        return "TO" not in words[1:3] or "PREPARED" in words
    return (_opens(words) or words[:1] in (("COMMIT",), ("END",), ("ABORT",))
            or words[:2] == ("PREPARE", "TRANSACTION"))


def single_block(text: str) -> tuple[int | None, str]:
    """Vị trí câu `COMMIT` cuối nếu file đúng một khối BEGIN … COMMIT, kèm lý do khi không phải."""
    script = parse(text)
    if script.problem:
        return None, script.problem
    body = script.statements
    if not body:
        return None, "file không có câu SQL"
    if not _opens(body[0].words):
        return None, "câu đầu không phải BEGIN"
    if not _closes(body[-1].words):
        return None, "câu cuối không phải COMMIT"
    inner = [s for s in body[1:-1] if _controls(s.words)]
    if inner:
        return None, f"có lệnh giao dịch giữa file ({' '.join(inner[0].words[:2])})"
    return body[-1].start, ""
