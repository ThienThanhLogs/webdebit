"""THEO-DOI-01 mục 9 (3/12/2026 tối): nội dung PR làm "Chi tiết kỹ thuật" của thẻ việc.

Người dùng chọn "Đọc từ PR": thẻ chưa có chữ kỹ thuật do người hay Claude gõ thì màn ghép nội dung các PR của thẻ (PR do phiên
Claude viết, phần kỹ thuật vốn ở đó). Máy giữ tên và nội dung các PR đang gắn thẻ trong `state["bodies"]` (số → {t, b}): PR
đang mở lấy từ danh
sách PR mở (không tốn lượt thêm), PR chưa có nội dung (đã merge, hay bảng vừa nâng cấp mà danh sách trả 304) thì hỏi từng PR,
tối đa `FETCH_PER_SYNC` mỗi nhịp. PR không còn gắn thẻ nào thì bỏ khỏi bộ nhớ.

Lớp trộn vào `v7_theo_doi.Board`: dùng chung `state`, `lock`, `_get`, `_save`.
"""

from __future__ import annotations

from urllib.error import HTTPError

import v7_nhat_ky as nk

MAX_BODY = 6000          # ký tự giữ cho mỗi PR
FETCH_PER_SYNC = 10      # số PR hỏi riêng mỗi nhịp 5 phút
EXCERPT = 600            # ký tự đầu nội dung PR gửi kèm khi nhờ Claude viết mô tả một dòng


def clean_body(text) -> str:
    """Nội dung PR gọn để lưu: xuống dòng kiểu Windows thành một ký tự, cắt ở MAX_BODY ký tự (có dấu … khi bị cắt)."""
    body = str(text or "").replace("\r\n", "\n").strip()
    return body if len(body) <= MAX_BODY else body[:MAX_BODY].rstrip() + "\n…"


def excerpt(text: str) -> str:
    """Một dòng ngắn từ nội dung PR cho lời hỏi Claude: gộp khoảng trắng, bỏ ký hiệu `|` (dấu tách cột của lời hỏi)."""
    return " ".join(text.replace("|", "/").split())[:EXCERPT]


class PrText:
    def keep_open_bodies(self, listing: list) -> None:
        """Danh sách PR mở vừa đổi (không phải 304): cập nhật nội dung các PR đang mở. Gọi trong `lock`."""
        bodies = self.state.setdefault("bodies", {})
        for pr in listing:
            if isinstance(pr, dict) and isinstance(pr.get("number"), int) and not nk.NOISE.search(str(pr.get("title", ""))):
                bodies[str(pr["number"])] = {"t": nk._title(pr), "b": clean_body(pr.get("body"))}

    def _card_prs(self) -> set[str]:
        return {str(n) for card in self.state["cards"].values() for n in card["prs"]}

    def fetch_bodies(self) -> None:
        """PR gắn thẻ mà chưa có nội dung: hỏi `GET /pulls/<số>`, tối đa FETCH_PER_SYNC mỗi nhịp. PR không còn (404) thì giữ
        nội dung rỗng để không hỏi lại; lỗi khác (hết lượt, mạng) để luồng nền báo như mọi nhịp."""
        with self.lock:
            bodies = self.state.setdefault("bodies", {})
            for gone in set(bodies) - self._card_prs():
                del bodies[gone]
            # PR mới nhất trước: việc vừa xong có chi tiết kỹ thuật ngay nhịp đầu, PR cũ trên bảng lấp dần các nhịp sau.
            todo = sorted(self._card_prs() - set(bodies), key=int, reverse=True)[:FETCH_PER_SYNC]
        for number in todo:
            try:
                _, _, detail = self._get(f"{nk.API}/pulls/{int(number)}")
                detail = detail if isinstance(detail, dict) else {}
                entry = {"t": nk._title(detail), "b": clean_body(detail.get("body"))}
            except HTTPError as exc:
                if exc.code != 404:
                    raise
                entry = {"t": "", "b": ""}
            with self.lock:
                self.state["bodies"][number] = entry
        if todo:
            with self.lock:
                self._save()

    def has_bodies(self, card: dict) -> bool:
        """Đã có (hoặc đã hỏi xong) nội dung mọi PR của thẻ: lúc đó mới nhờ Claude viết mô tả."""
        bodies = self.state.get("bodies", {})
        return all(str(n) in bodies for n in card["prs"])

    def body_of(self, number: int) -> str:
        return self.state.get("bodies", {}).get(str(number), {}).get("b", "")

    def pr_title(self, number: int) -> str:
        """Tên PR: từ danh sách PR mở, không có thì từ nội dung đã giữ."""
        opened = self.state["open"].get(str(number))
        return opened["t"] if opened else self.state.get("bodies", {}).get(str(number), {}).get("t", "")

    def tech_of(self, card: dict) -> tuple[str, bool]:
        """(chữ kỹ thuật, có phải máy ghép không). Người/Claude đã gõ thì dùng chữ đó; không thì ghép nội dung các PR."""
        if card.get("tech"):
            return card["tech"], False
        parts = []
        for n in card["prs"]:
            body = self.body_of(n)
            if body:
                # Tiêu đề chỉ số PR: tên và trạng thái PR đã ở dòng PR đầu khối Chi tiết kỹ thuật trên màn.
                parts.append(f"## PR #{n}\n{body}")
        return "\n\n".join(parts), bool(parts)
