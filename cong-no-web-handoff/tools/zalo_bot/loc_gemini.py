"""Bộ lọc tin nhóm bằng Gemini Decision 2, Haiku làm dự phòng (ZALO-BOT-01, mục "Bộ lọc nhóm dùng Gemini" 16/12/2026).

Gemini Decision 2 không viết chữ: một lượt gọi trả xác suất cho câu hỏi đóng. Mỗi tin hỏi hai câu trên cùng đầu vào với Haiku
(`loc_nhom.prompt`): tin có nói với bot không (xác suất 0–1), và lý do (một trong `loc_nhom.REASONS`). Từ `RELATED_FROM` trở lên là
liên quan. Người gửi chỉ bị nhận là bot khác khi lý do đó chắc từ `BOT_FROM`, vì nhận nhầm thì người ta bị bỏ tin 24 giờ.

Gemini lỗi, quá giờ, trả sai khuôn: hỏi Haiku (`loc_nhom.LocNhom`) như trước, nhật ký ghi mã lỗi (`loi_gemini`). Không có khóa
`GEMINI_API_KEY` thì bộ não dùng thẳng Haiku. Khóa phải thuộc dự án Google trả phí: gói miễn phí cho Google dùng nội dung để cải thiện
sản phẩm. Gọi bằng thư viện chuẩn, không thêm gói vào venv. Dữ liệu gửi Google: đúng phần đã gửi Haiku (chữ tin nhóm, tối đa 3 tin
ngay trước, không tên người gửi). Tin trước là câu bot vừa trả lời thì có thể có tên khách và số tiền.

Chi phí: chừng 1.000 token × 0,10 USD mỗi triệu token → chừng 0,0001 USD một tin, tính vào hạn mức ngày chung của bot.
"""

from __future__ import annotations

import dataclasses
import json
import time
import urllib.error
import urllib.request
from collections.abc import Callable

from . import loc_nhom
from .budget import Budget

MODEL = "gemini-decision-2"
URL = "https://generativelanguage.googleapis.com/v1beta/decisions"
TIMEOUT_SECONDS = 4.0      # thường dưới nửa giây; chậm hơn thì hỏi Haiku, người hỏi không chờ lâu
MAX_REPLY = 100_000        # byte
RELATED_FROM = 0.5
BOT_FROM = 0.8
RELATED_REASONS = ("hoi_bot", "hoi_ve_bot")
OTHER_REASONS = tuple(reason for reason in loc_nhom.REASONS if reason not in RELATED_REASONS)
SCENE = ("Nhóm Zalo nội bộ của một công ty vận tải Việt Nam, nhiều người nói chuyện với nhau và có cả bot khác. Bot hỏi đáp (dòng "
         "\"Bot:\") tra số trên web công nợ: công nợ khách, phiếu thu, chuyến xe, booking, container, bảng giá, đội xe, thu chi, ai ghi hay "
         "sửa sổ. Người hỏi bot thường không gọi tên bot, hay viết tắt và không dấu. ")
QUESTIONS = {
    "lien_quan": {
        "type": "noul",
        "instructions": SCENE + "Chỉ xét phần sau \"Tin cần xét:\". Tin đó có phải là câu hỏi hay yêu cầu mà bot hỏi đáp trả lời được không?",
        "criteria": {
            "true_description": (
                "Hỏi hay nhờ tra dữ liệu trong sổ: nợ, tiền đã thu hay đã ghi chưa, phiếu, chuyến, khách, booking, container, giá, xe, ai "
                "ghi hay sửa sổ; không cần gọi tên bot, và tin @nhắc chủ nick mà nhờ tra những thứ đó cũng tính; hỏi bot làm được gì, dùng "
                "thế nào; hoặc "
                "người gửi vừa được bot trả lời mà hỏi lại, hỏi tiếp, chê sai, hỏi nghĩa một chữ hay một số trong câu bot vừa trả lời, "
                "kể cả viết đùa, viết tắt, tiếng lóng."),
            "false_description": (
                "Chuyện phiếm, chào hỏi, cảm ơn, báo việc giữa người với người, tin báo tự động của bot khác, tin trả lời một người khác, "
                "hỏi hay nhờ một người được gọi tên làm việc gì hoặc về việc người đó đang làm ngoài hiện trường, tin không rõ hỏi gì."),
        },
    },
    "ly_do": {
        "type": "choice",
        "instructions": SCENE + "Chỉ xét phần sau \"Tin cần xét:\". Tin đó thuộc loại nào?",
        "criteria": {
            "hoi_bot": "Hỏi hay nhờ tra dữ liệu trong sổ, kể cả không gọi tên bot, và kể cả hỏi tiếp câu bot vừa trả lời.",
            "hoi_ve_bot": "Câu hỏi về chính bot: bot làm được gì, dùng thế nào.",
            "chuyen_phiem": "Chuyện phiếm, chào hỏi, cảm ơn, đùa giữa người với người.",
            "bot_khac": ("Tin máy tự gửi của một bot khác, ví dụ có biểu tượng 🔁 kèm \"Thay đổi so với lần báo\", hay \"Em chỉ hỗ trợ tra "
                         "booking\". Người thật nhắn thì không phải loại này."),
            "tra_loi_nguoi_khac": "Người này trả lời, hỏi hay nhờ một người khác trong nhóm, hoặc báo việc cho nhau.",
            "khac": "Không thuộc loại nào ở trên, hoặc không rõ hỏi ai.",
        },
    },
}


class AskError(Exception):
    """`str(error)` là mã ngắn, không bao giờ chứa khóa, chữ tin hay nội dung Google trả về."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Không đi theo chuyển hướng: khóa và chữ tin chỉ tới đúng `URL`."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def post(key: str, body: dict) -> object:
    """Điểm duy nhất gọi Google. Khóa đi ở header, không nằm trong URL. Lỗi nào cũng thành `AskError` có mã ngắn."""
    request = urllib.request.Request(URL, data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                     headers={"Content-Type": "application/json", "x-goog-api-key": key})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)
    try:
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            return json.loads(response.read(MAX_REPLY))
    except urllib.error.HTTPError as error:
        error.close()
        raise AskError(f"http_{error.code}") from None
    except ValueError:
        raise AskError("sai_khuon") from None
    except Exception as error:  # noqa: BLE001 - mạng, TLS, quá giờ: hỏi Haiku thay
        late = isinstance(error, TimeoutError) or isinstance(getattr(error, "reason", None), TimeoutError)
        raise AskError("qua_gio" if late else "mang") from None


def _share(value: object) -> float:
    """Xác suất 0–1; không phải thì `AskError`."""
    if isinstance(value, bool) or not isinstance(value, int | float) or not 0 <= value <= 1:
        raise AskError("sai_khuon")
    return value


def read(data: object) -> tuple[float, dict[str, float], int]:
    """(xác suất liên quan, xác suất từng lý do, số token vào) từ câu trả lời của Google; thiếu hay sai kiểu: `AskError`."""
    try:
        answers, usage = data["answers"], data["usage"]   # type: ignore[index]
        related = _share(answers["lien_quan"]["noul"])
        reasons = {reason: _share(answers["ly_do"]["probabilities"][reason]) for reason in loc_nhom.REASONS}
        tokens = usage["total_input_tokens"]
    except (KeyError, TypeError, IndexError):
        raise AskError("sai_khuon") from None
    if isinstance(tokens, bool) or not isinstance(tokens, int) or tokens <= 0:
        raise AskError("sai_khuon")   # không biết tiền thì không dùng: hạn mức ngày phải đếm đủ
    return related, reasons, tokens


def label(related: float, reasons: dict[str, float]) -> tuple[bool, str]:
    """Nhãn và lý do khớp nhau: liên quan thì chỉ lấy lý do hỏi bot, không thì chỉ lấy lý do còn lại."""
    if related >= RELATED_FROM:
        return True, max(RELATED_REASONS, key=reasons.__getitem__)
    reason = max(OTHER_REASONS, key=reasons.__getitem__)
    return False, "khac" if reason == "bot_khac" and reasons[reason] < BOT_FROM else reason


class LocGemini:
    """Cùng cách gọi với `loc_nhom.LocNhom`. `fallback` (Haiku) trả lời khi Gemini lỗi; không có thì im như bộ lọc lỗi."""

    def __init__(self, key: str, budget: Budget, fallback: loc_nhom.LocNhom | None = None,
                 clock: Callable[[], float] = time.time, send: Callable[[str, dict], object] = post):
        self._key, self.budget, self.fallback, self.clock, self.send = key, budget, fallback, clock, send

    def __call__(self, question: str, context: list[tuple[str, str]], owner_named: bool = False, followed: bool = False) -> loc_nhom.Verdict:
        if not self.budget.allows(self.clock()):
            return loc_nhom.Verdict(False, "het_han_muc", model=MODEL)
        body = {"model": MODEL, "input": loc_nhom.prompt(question, context, owner_named, followed), "questions": QUESTIONS}
        try:
            related, reasons, tokens = read(self.send(self._key, body))
        except AskError as error:
            return self._instead(str(error), question, context, owner_named, followed)
        spent = self.budget.add(MODEL, {"input_tokens": tokens}, self.clock())
        found, reason = label(related, reasons)
        return loc_nhom.Verdict(found, reason, spent, MODEL, round(related, 3))

    def _instead(self, code: str, *asked) -> loc_nhom.Verdict:
        if self.fallback is None:
            return loc_nhom.Verdict(False, "qua_gio" if code == "qua_gio" else "loi", model=MODEL, gemini_error=code)
        return dataclasses.replace(self.fallback(*asked), gemini_error=code)


def make(key: str, client: object, budget: Budget) -> loc_nhom.LocNhom | LocGemini:
    """Bộ lọc của bộ não: có khóa Gemini thì Gemini quyết, Haiku dự phòng; không có thì Haiku. Cùng hạn mức ngày với bộ trả lời."""
    haiku = loc_nhom.LocNhom(client, budget)
    return LocGemini(key, budget, haiku) if key else haiku
