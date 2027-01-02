"""Tin "Có gì mới" trên WeChat (WECHAT-BOT-01 mục 11): mỗi người nhận một lần, ngay sau câu trả lời kế tiếp của bot.

WeChat chỉ cho bot nhắn người vừa nhắn nó, nên tin đi kèm câu trả lời chứ không gửi đồng loạt lúc lên bản mới. Chữ nằm ở
`co-gi-moi.txt`, gửi nguyên văn; dòng thứ hai là ngày của bản tin, cũng là mã để biết ai đã nhận. Chỉ có bản mới nhất: ai lỡ bản trước
thì thôi. File hỏng thì không gửi gì, bot vẫn trả lời như thường.
"""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

from . import protocol, state

NOTE_FILE = Path(__file__).with_name("co-gi-moi.txt")
FILE_NAME = "co-gi-moi.json"   # trong state_dir (0600): mã người → ngày bản tin đã nhận
KEEP_DAYS = 30                 # bản tin cũ hơn thì thôi: người mới nối không nhận tin của mấy tháng trước
# Mã lỗi kênh chắc chắn chưa gửi (kenh_wechat/ilink.js): lần sau gửi lại. Mã khác (quá giờ, đứt mạng) có thể đã tới, nên coi như đã nhận.
NOT_SENT = ("refused", "no_thread", "session_expired", "ilink_error")


def load(path: Path) -> tuple[dt.date, str] | None:
    """(ngày, chữ gửi đi) của bản tin; không có file, thiếu ngày ở dòng hai hay dài quá một tin thì None."""
    try:
        text = path.read_text(encoding="utf-8").strip()
        day = dt.datetime.strptime(text.split("\n")[1].strip(), "%d/%m/%Y").date()
    except (OSError, ValueError, IndexError):
        return None
    return (day, text) if len(text) <= protocol.MAX_TEXT_OUT else None


class CoGiMoi:
    """`service` là `brain.Service`. Mọi thứ chạy trên vòng sự kiện của bộ não, không chờ kênh báo nên không giữ câu hỏi sau."""

    def __init__(self, service, note_file: Path = NOTE_FILE):
        self.service = service
        self.note = load(note_file)
        self.path = service.cfg.state_dir / FILE_NAME
        self.told = self._read()
        self.waiting: dict[str, str] = {}   # ref lệnh gửi → mã người, chờ kênh báo

    def _read(self) -> dict[str, str]:
        """File hỏng thì coi như chưa ai nhận: tệ nhất là một người nhận lại bản tin một lần."""
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return {who: day for who, day in data.items() if isinstance(day, str)} if isinstance(data, dict) else {}

    async def after_answer(self, msg: protocol.Message) -> None:
        """Gọi khi `msg` vừa được trả lời xong. Chỉ kênh WeChat (kênh khai `noi`), chỉ chat riêng."""
        service, now, who = self.service, self.service.clock(), msg.from_id
        if self.note is None or msg.group or not service.noi.supported or service.writer is None or who in self.waiting.values():
            return
        day, text = self.note
        age = (dt.datetime.fromtimestamp(now, state.VN).date() - day).days
        if not 0 <= age <= KEEP_DAYS or self.told.get(who, "") >= day.isoformat():
            return
        command = service.brain.note(msg.thread_id, text, now)
        if command is None:
            return   # hết lượt gửi trong phút này: để câu trả lời sau
        ref, line = command
        self.waiting[ref] = who
        await service.send([line])

    def on_sent(self, event: protocol.Sent) -> bool:
        """Kênh báo kết quả gửi. True: là bản tin này, bộ não không đếm vào câu trả lời (máy canh báo email khi câu trả lời gửi hỏng)."""
        who = self.waiting.pop(event.ref, None)
        if who is None:
            return False
        self.service.counters.add("co_gi_moi" if event.ok else "co_gi_moi_loi", self.service.clock())
        if self.note is not None and (event.ok or event.code not in NOT_SENT):
            self.told[who] = self.note[0].isoformat()
            try:
                state.write_atomic(self.path, json.dumps(self.told, sort_keys=True).encode("utf-8"), 0o600)
            except OSError:
                self.service.error = "co_gi_moi_write_failed"
        return True

    def on_attach(self) -> None:
        """Kênh vừa nối lại: lệnh gửi qua kết nối cũ không còn ai báo kết quả."""
        self.waiting.clear()
