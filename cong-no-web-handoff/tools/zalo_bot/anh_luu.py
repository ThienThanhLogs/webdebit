"""Ảnh của tin đi qua bot, lưu cho trang Bot Zalo (ZALO-BOT-01, mục "Lưu ảnh trên hao, hiện trên trang Bot Zalo" 11/12/2026).

Đường đi: tin ảnh của cuộc trong danh sách (chat riêng của người ở mục `users`, nhóm được bật) tới bộ não → bộ não ghi dòng hộp thư
kèm mã ảnh và xin kênh tải ngay (`request`: lệnh `fetch_image` của kênh 0.5.0, cùng ràng buộc tải: https tới CDN Zalo, không chuyển
hướng, tối đa 1,5 MB, 15 giây, trong hộp cát mạng của kênh) → kênh trả base64 (dòng `image`) → bộ não kiểm loại bằng byte đầu và ghi
`<state>/anh/<mã>.<đuôi>` (`on_image`). Lượt bot đọc ảnh (`anh_zalo.fetch`) lấy file này, không xin kênh tải lần hai. Ảnh được lưu
dù bộ lọc tin nhóm cho là không liên quan (ảnh vẫn là tin trong hộp thư), nhưng chỉ ảnh qua luật đọc mới đi tới model. Nhóm ngoài
danh sách và người lạ không vào hộp thư nên không tải, không lưu. Kênh không tự ghi được chỗ của bộ não (user khác): ảnh đi qua
socket như dòng `image` sẵn có.

Mã ảnh là sha256 của "<tên file hộp thư>/<mã tin Zalo>", không phải băm nội dung: dòng hộp thư ghi ngay lúc tin tới (giữ thứ tự với
câu bot trả lời ngay sau), khi chưa có byte ảnh. Trình duyệt chỉ thấy mã này và mã cuộc 16 hex, không thấy mã Zalo.

Thư mục 0700, file 0600 (chỉ bộ não). Giữ 90 ngày theo giờ ghi file (như hộp thư, Q6), xóa mỗi ngày (`prune`); tổng quá
`MAX_TOTAL` thì xóa file cũ nhất trước, để ảnh không làm đầy đĩa của `hao`. Tải lỗi thì ghi file rỗng `<mã>.loi`, để trang báo
"không tải được" thay vì "đã quá hạn". Không ghi ảnh hay chữ vào nhật ký, chỉ đếm (`anh_<mã lỗi>`, `anh_luu_loi`).
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import os
import re
from pathlib import Path

from . import doc_anh, protocol

DIR_NAME = "anh"
KEEP_SECONDS = 90 * 86_400
MAX_TOTAL = 2_000_000_000     # 2 GB: chừng 6000 ảnh 300 KB; quá thì xóa ảnh cũ nhất trước khi ghi ảnh mới
PENDING_SECONDS = 60          # kênh không trả trong chừng này thì coi là tải lỗi
MAX_PENDING = 200             # ảnh đang chờ kênh tải cùng lúc; quá thì không lưu ảnh đó (trang hiện "[ảnh]")
REF = re.compile(r"^[0-9a-f]{64}$")
EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
FAILED = ".loi"
STATES = ("co", "dang_tai", "loi", "het")   # có file; kênh đang tải; tải lỗi; không còn (quá hạn, bị xóa, bộ não chạy lại giữa lúc tải)


def ref_of(key: str, msg_id: str) -> str:
    """Mã ảnh của một tin: sha256 hex của tên file hộp thư và mã tin Zalo."""
    return hashlib.sha256(f"{key}/{msg_id}".encode()).hexdigest()


class Store:
    def __init__(self, folder: Path):
        self.folder = folder
        self.pending: dict[str, tuple[str, float]] = {}   # mã tin Zalo → (mã ảnh, lúc xin kênh)

    def _target(self, ref: str, suffix: str) -> str:
        """Đường file của một mã ảnh, chốt nằm thẳng trong thư mục ảnh (mã do trình duyệt gửi qua API)."""
        if not REF.fullmatch(ref) or suffix not in (*EXTENSIONS.values(), FAILED):
            raise ValueError("bad ref")
        base = os.path.realpath(self.folder)
        target = os.path.realpath(os.path.join(base, ref + suffix))
        if not target.startswith(base):
            raise ValueError("bad path")
        return target

    def _find(self, ref: str) -> tuple[str, str] | None:
        for kind, suffix in EXTENSIONS.items():
            path = self._target(ref, suffix)
            if os.path.isfile(path) and not os.path.islink(path):
                return kind, path
        return None

    def state(self, ref: str) -> str:
        """Tình trạng ảnh cho trang: một trong `STATES`."""
        if self._find(ref):
            return "co"
        if any(item[0] == ref for item in self.pending.values()):
            return "dang_tai"
        return "loi" if os.path.isfile(self._target(ref, FAILED)) else "het"

    def failed(self, ref: str) -> bool:
        return os.path.isfile(self._target(ref, FAILED))

    def load(self, ref: str) -> doc_anh.Image | None:
        """Ảnh đã lưu → `Image` (base64), kiểm lại byte đầu và cỡ; không có hay sai thì None."""
        found = self._find(ref)
        if found is None:
            return None
        kind, path = found
        with open(path, "rb") as handle:
            body = handle.read(doc_anh.MAX_BYTES + 1)
        if len(body) > doc_anh.MAX_BYTES or doc_anh.kind_of(body) != kind:
            return None
        return doc_anh.Image(kind, base64.b64encode(body).decode("ascii"))

    def begin(self, msg_id: str, ref: str, now: float) -> bool:
        """Nhận một ảnh chờ kênh tải; đã quá `MAX_PENDING` ảnh đang chờ thì False (không lưu ảnh này)."""
        if len(self.pending) >= MAX_PENDING and msg_id not in self.pending:
            return False
        self.pending[msg_id] = (ref, now)
        return True

    def _write(self, path: str, body: bytes) -> None:
        tmp = path + ".tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(body)
        os.replace(tmp, path)

    def save(self, ref: str, image: doc_anh.Image, now: float) -> None:
        body = base64.b64decode(image.data)
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.prune(now, reserve=len(body))
        self._write(self._target(ref, EXTENSIONS[image.kind]), body)

    def fail(self, ref: str) -> None:
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._write(self._target(ref, FAILED), b"")

    def expire(self, now: float) -> int:
        """Ảnh chờ kênh quá `PENDING_SECONDS` → tải lỗi. Trả số ảnh đã bỏ."""
        late = [msg_id for msg_id, (_ref, at) in self.pending.items() if now - at > PENDING_SECONDS]
        for msg_id in late:
            ref, _at = self.pending.pop(msg_id)
            self.fail(ref)
        return len(late)

    def prune(self, now: float, reserve: int = 0) -> int:
        """Xóa ảnh (và dấu tải lỗi) quá 90 ngày; tổng cộng `reserve` còn quá `MAX_TOTAL` thì xóa tiếp từ ảnh cũ nhất. Trả số file đã xóa."""
        try:
            names = os.listdir(self.folder)
        except FileNotFoundError:
            return 0
        files = []
        for name in names:
            path = os.path.join(self.folder, name)
            try:
                info = os.lstat(path)
            except FileNotFoundError:
                continue
            files.append((info.st_mtime, info.st_size, path))
        files.sort()
        total = sum(size for _at, size, _path in files) + reserve
        removed = 0
        for at, size, path in files:
            if now - at <= KEEP_SECONDS and total <= MAX_TOTAL:
                break
            with contextlib.suppress(FileNotFoundError):
                os.unlink(path)
            total -= size
            removed += 1
        return removed


def request(service, key: str, msg: protocol.Message, now: float, *, fetches: bool) -> str | None:
    """Tin ảnh của cuộc trong danh sách: xin kênh tải ngay để lưu. Trả mã ảnh ghi vào dòng hộp thư; kênh đứt, kênh cũ (`fetches`
    sai: chưa có `fetch_image`) hay quá nhiều ảnh đang chờ thì None (trang hiện "[ảnh]" như tin cũ)."""
    if service.writer is None or not fetches:
        return None
    ref = ref_of(key, msg.msg_id)
    if not service.photos.begin(msg.msg_id, ref, now):
        service.counters.add("anh_luu_bo", now)
        return None
    service.writer.write(protocol.fetch_image(msg.msg_id))
    return ref


def on_image(service, event: protocol.ImageData, now: float) -> None:
    """Dòng `image` của một ảnh xin lúc tin tới: kiểm loại, ghi file; lỗi thì ghi dấu tải lỗi. Ảnh do lượt đọc xin thì bỏ qua."""
    entry = service.photos.pending.pop(event.msg_id, None)
    if entry is None:
        return
    ref = entry[0]
    image = doc_anh.from_zalo(event.data or "") if event.ok else None
    if not event.ok:
        service.counters.add(f"anh_{event.code or 'loi'}", now)
    elif image is None:
        service.counters.add("anh_sai_loai", now)
    try:
        if image is None:
            service.photos.fail(ref)
        else:
            service.photos.save(ref, image, now)
    except OSError:
        service.counters.add("anh_luu_loi", now)
