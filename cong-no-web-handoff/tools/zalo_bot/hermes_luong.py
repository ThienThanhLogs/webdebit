"""Đọc câu trả lời của Hermes web theo luồng SSE (specs/hermes-web.md, HOI-MAN-01 mục 6): bộ não gọi `/v1/chat/completions` với
`"stream": true` để thấy phần nghĩ (`delta.reasoning_content`) trong lúc Hermes còn tra, trang Hỏi đáp hiện dần như bước tra.

Luồng của Hermes v0.23.6 (`gateway/platforms/api_server_openai_routes.py`, `_write_sse_chat_completion`):

- `data: {"choices":[{"delta":{"role"|"content"|"reasoning_content": …}}]}` từng mẩu;
- `event: hermes.tool.progress` khi Hermes bắt đầu và xong một lần gọi công cụ; `event: hermes.status` (chờ nhà cung cấp, đổi model
  dự phòng…); dòng chú thích `: keepalive` mỗi 10 giây khi im;
- chunk cuối có `finish_reason` và `usage` (khác `stop` thì kèm `error`, `hermes`), rồi `data: [DONE]`.

Chữ Hermes viết trước khi gọi công cụ cũng đi qua `delta.content`, còn `message.content` khi không theo luồng chỉ là lượt cuối. Nên
bản nháp là phần chữ sau sự kiện công cụ cuối cùng. `read` trả cùng khuôn với câu trả lời không theo luồng để `hermes._draft` và phần
tính tiền dùng như cũ.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterable

from . import nghi

MAX_STREAM = 4 << 20        # cả luồng (chữ nghĩ, câu trả lời, sự kiện công cụ); quá thì bỏ câu
TOOL_EVENT = "hermes.tool.progress"


class StreamCut(ConnectionError):
    """Luồng dừng trước chunk cuối (Hermes khởi động lại giữa chừng): câu lỗi, không chuyển bộ trả lời cũ."""


def events(lines: Iterable[bytes]):
    """Các sự kiện SSE → (tên sự kiện hay "", dữ liệu). Dòng chú thích (`: keepalive`) và trường khác (`id:`) bỏ qua."""
    name, data = "", []
    for raw in lines:
        line = raw.decode("utf-8").rstrip("\r\n")
        if not line:
            if data:
                yield name, "\n".join(data)
            name, data = "", []
        elif line.startswith(":"):
            continue
        elif line.startswith("event:"):
            name = line[6:].strip()
        elif line.startswith("data:"):
            data.append(line[5:].removeprefix(" "))
    if data:
        yield name, "\n".join(data)


def read(lines: Iterable[bytes], think: Callable[[str], None] | None = None, deadline: float | None = None,
         clock: Callable[[], float] = time.monotonic) -> dict:
    """Đọc hết luồng → `{"choices": [{"message": {"content": bản nháp}, "finish_reason": …}], "usage": …}`. Chữ nghĩ gom thành đoạn
    gửi `think` khi Hermes bắt đầu gọi công cụ, bắt đầu viết câu trả lời, đoạn đã dài hay hết luồng. Quá `deadline` (giờ của `clock`)
    thì `TimeoutError`; thân hỏng `ValueError`; luồng đứt trước chunk cuối `StreamCut`."""
    gom = nghi.Gom(think) if think is not None else None
    segment: list[str] = []     # chữ câu trả lời từ sau lần gọi công cụ cuối
    usage, finish, error, ended, total = None, None, None, False, 0

    def counted():
        nonlocal total
        for line in lines:
            total += len(line)
            if total > MAX_STREAM:
                raise ValueError("stream too large")
            if deadline is not None and clock() > deadline:
                raise TimeoutError("hermes")
            yield line

    for name, data in events(counted()):
        if name == TOOL_EVENT:
            segment.clear()
            if gom is not None:
                gom.flush()
            continue
        if name and name != "message":
            continue
        if data == "[DONE]":
            ended = True
            break
        chunk = json.loads(data)
        if not isinstance(chunk, dict):
            raise ValueError("chunk shape")
        choices = chunk.get("choices")
        first = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else {}
        delta = first.get("delta") if isinstance(first.get("delta"), dict) else {}
        reasoning, content = delta.get("reasoning_content"), delta.get("content")
        if gom is not None and isinstance(reasoning, str):
            gom.add(reasoning)
        if isinstance(content, str) and content:
            if gom is not None:
                gom.flush()
            segment.append(content)
        finish = first.get("finish_reason") or finish
        usage = chunk["usage"] if isinstance(chunk.get("usage"), dict) else usage
        error = chunk["error"] if "error" in chunk else error
    if gom is not None:
        gom.flush()
    if not ended and finish is None:
        raise StreamCut("hermes_stream_cut")
    reply = {"choices": [{"message": {"role": "assistant", "content": "".join(segment)}, "finish_reason": finish}], "usage": usage}
    return {**reply, "error": error} if error is not None else reply
