"""Tìm đoạn tài liệu dự án cho công cụ `tra_tai_lieu`: quy tắc, quyết định, spec, cách dùng từng màn (PR-3b, tách khỏi `tools.py` 16/12/2026)."""

from __future__ import annotations

import re
from pathlib import Path

from .lookup import fold

DOC_STOP = frozenset({"la", "cua", "va", "co", "khong", "gi", "nao", "the", "nhu", "cho", "de", "duoc", "trong", "khi", "thi", "mot",
                      "cac", "nhung", "voi", "ve", "tai", "sao", "bao", "nhieu", "minh", "ban", "toi", "dung", "lam", "can"})
DOC_CHARS = 800
# Cách dùng từng màn (6/12/2026): bản đồ tính năng của skill kiem-chung-web chỉ lấy hai mục cho người dùng; mục ảnh chụp và
# "Chỗ hay lừa" là chữ cho máy lái thử, không đưa bot. Trang ghi tạm khi web dừng là hướng dẫn người nhập (GHI-TAM-01).
MAP_DIR = Path(".claude/skills/kiem-chung-web/man")
MAP_SECTIONS = frozenset({"Có gì", "Vào bằng đường nào"})
GUIDES = ("docs/ghi-tam-khi-web-dung.md",)
_cache: dict[str, list[tuple[str, str, str, str, str]]] = {}


def _chunks(root: Path) -> list[tuple[str, str, str, str, str]]:
    """Đoạn văn của `docs/business-rules.md`, `docs/decisions.md`, `docs/decisions/*.md`, `specs/*.md`, hướng dẫn người dùng
    (`GUIDES`) và hai mục cho người dùng của bản đồ màn (`MAP_DIR`, mục `MAP_SECTIONS`, tên mục ghi kèm tên màn) trong bản phát
    hành: (đường dẫn, mục gần nhất, mã quyết định, chữ, chữ đã bỏ dấu). Đọc một lần mỗi tiến trình (bản phát hành đổi thì bộ não
    chạy lại)."""
    key = str(root)
    if key in _cache:
        return _cache[key]
    files = [root / "docs" / "business-rules.md", root / "docs" / "decisions.md",
             *sorted((root / "docs" / "decisions").glob("*.md")), *sorted((root / "specs").glob("*.md")),
             *(root / guide for guide in GUIDES), *sorted(path for path in (root / MAP_DIR).glob("*.md") if path.name != "README.md")]
    chunks = []
    for path in files:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        rel = path.relative_to(root).as_posix()
        code = path.stem.upper() if path.parent.name == "decisions" else ""
        is_map = path.parent == root / MAP_DIR
        screen = heading = ""
        for raw in re.split(r"\n\s*\n", text):
            body = raw.strip()
            if body.startswith("#"):
                heading = body.splitlines()[0].lstrip("#").strip()
                body = "\n".join(body.splitlines()[1:]).strip()
                if is_map and raw.lstrip().startswith("# "):
                    screen = heading
            if is_map and heading not in MAP_SECTIONS:
                continue
            shown = f"Màn {screen}: {heading}" if is_map else heading
            if len(body) >= 40:
                chunks.append((rel, shown, code, body, fold(f"{shown} {body}")))
    _cache[key] = chunks
    return chunks


def _is_guide(rel: str) -> bool:
    """Đoạn hướng dẫn người dùng: trang trong `GUIDES` hay mục của bản đồ màn."""
    return rel in GUIDES or rel.startswith(MAP_DIR.as_posix() + "/")


def search(query: str, root: Path | None) -> tuple[int, list[dict]]:
    """(số đoạn khớp, năm đoạn khớp nhất). Không có từ nào để tìm hay không có tài liệu thì ValueError mang mã lỗi."""
    words = sorted({word for word in re.split(r"[^a-z0-9-]+", fold(query)) if len(word) >= 2 and word not in DOC_STOP})
    if not words:
        raise ValueError("tu_khoa_sai")
    chunks = _chunks(root) if root else []
    if not chunks:
        raise ValueError("khong_co_tai_lieu")
    scored = []
    for rel, heading, code, text, folded in chunks:
        hits = sum(1 for word in words if word in folded)
        if hits:
            scored.append((hits, -len(text), rel, heading, code, text))
    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    picked = scored[:5]
    # Câu "làm sao, bấm ở đâu": đoạn hướng dẫn dùng màn thường dài hơn đoạn spec cùng số từ khớp nên bị đẩy khỏi năm đoạn đầu.
    # Giữ tối đa 2 chỗ cho đoạn hướng dẫn khớp gần bằng đoạn tốt nhất (thiếu tối đa một từ), thay các đoạn cuối.
    top = scored[0][0] if scored else 0
    room = 2 - sum(1 for item in picked if _is_guide(item[2]))
    extra = [item for item in scored[5:] if _is_guide(item[2]) and item[0] >= top - 1][:max(room, 0)]
    if extra:
        picked = picked[:5 - len(extra)] + extra
    best = [{"nguon": rel, "muc": heading, "ma_quyet_dinh": code or None,
             "chu": text if len(text) <= DOC_CHARS else text[:DOC_CHARS].rstrip() + "…"}
            for _hits, _size, rel, heading, code, text in picked]
    return len(scored), best
