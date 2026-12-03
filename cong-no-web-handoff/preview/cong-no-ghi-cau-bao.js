/* Ghi câu báo chặn về máy chủ (GHI-CAU-BAO-01, docs/decisions/ghi-cau-bao-01.md).
 *
 * Sổ khách gửi một dòng khi hiện câu báo không phải "đã xong" (khung nổi: notice, dòng trạng thái đầu sổ: status), khi người
 * dùng trả lời hộp hỏi trước khi ghi phụ phí (ask) và khi trang gặp lỗi JS chưa bắt (js). API chỉ in dòng đó vào log
 * (journalctl -u v7-ledger-api, tìm "CAU-BAO:"), không ghi DB. Mục đích: người nhập báo "sửa không được" thì tra ra ngay.
 *
 *   CongNoGhiCauBao.report('notice', 'Phím Delete chỉ xóa khoản phụ phí. …')
 *
 * Dãy từ 5 chữ số trở lên (số tiền, số container) thành "#" trước khi gửi. Cùng một câu tối đa một lần trong 10 giây, tối đa
 * 20 dòng một phút. Gửi lỗi (mất mạng, API đang khởi động lại) thì bỏ qua, không bao giờ báo lại cho người dùng. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CongNoGhiCauBao = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const PATH = '/api/v7/client-log';
  const KINDS = ['notice', 'status', 'ask', 'js'];
  const MAX_TEXT = 300;
  const REPEAT_MS = 10000;
  const PER_MINUTE = 20;
  const recent = new Map();   // "loại|câu" → lần gửi cuối
  let sent = [];               // giờ các lần gửi trong một phút qua

  function mask(text) {
    const flat = String(text ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
    return flat.replace(/\d[\d.,]*/g, run => run.replace(/[.,]/g, '').length >= 5 ? '#' : run).slice(0, MAX_TEXT);
  }
  function customerId() {
    const value = new URLSearchParams(root.location?.search ?? '').get('customer') ?? '';
    return /^[1-9][0-9]{0,9}$/.test(value) ? Number(value) : null;
  }
  // Trả true khi đã gửi (để test), false khi bỏ: loại lạ, câu trống, lặp trong 10 giây, quá trần một phút.
  function report(kind, text, now = Date.now()) {
    const clean = mask(text);
    if (!KINDS.includes(kind) || !clean) return false;
    const key = `${kind}|${clean}`;
    if (now - (recent.get(key) ?? -Infinity) < REPEAT_MS) return false;
    sent = sent.filter(at => now - at < 60000);
    if (sent.length >= PER_MINUTE) return false;
    if (recent.size > 100) recent.clear();
    recent.set(key, now);
    sent.push(now);
    const body = JSON.stringify({ kind, page: root.location?.pathname || '/', customer_id: customerId(), text: clean });
    try {
      const pending = root.fetch?.(PATH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        credentials: 'same-origin', keepalive: true });
      pending?.catch?.(() => {});
    } catch { /* không gửi được thì thôi */ }
    return true;
  }

  // Lỗi JS chưa bắt: câu lỗi, file, dòng. Lỗi tải ảnh/script (không có message) bỏ qua.
  if (typeof root.addEventListener === 'function' && root.document) {
    const fileOf = url => String(url ?? '').split(/[?#]/)[0].split('/').pop() || '-';
    root.addEventListener('error', event => {
      if (event?.message) report('js', `${event.message} @ ${fileOf(event.filename)}:${event.lineno ?? 0}`);
    });
    root.addEventListener('unhandledrejection', event => {
      const reason = event?.reason;
      report('js', `Promise: ${reason?.message ?? String(reason)}`);
    });
  }

  return { report, mask, PATH };
});
