// Chọn file test Python cần chạy ở máy theo file đã đổi (LUOT-TEST-01), dùng cho `npm run check:may`.
//
// Bộ unittest đủ mất khoảng 4 phút, mà GitHub chạy lại nó trên bốn máy ở mọi PR. Nhánh chỉ đổi giao diện hay tài liệu thì
// ở máy chỉ chạy các file test có đọc file vừa đổi:
//   - file test có nhắc tên file đó, hoặc
//   - file test quét theo loại file (`glob("*.html")`, `git ls-files`) hay hỏi máy chủ đang có trang nào (`api.PAGES`,
//     `api.ASSETS`): không nhắc tên từng file nên không đoán được, hoặc
//   - hai file luôn chạy (ALWAYS): một file dựng cả máy chủ nên nạp mọi trang, một file đối chiếu danh sách file lên `hao`.
// Đổi bất kỳ loại file nào khác (Python, SQL, script, cấu hình…) thì chạy đủ bộ. Không chắc thì chạy đủ.
//
// Thử ngày 25/12/2026: với từng file test, làm rỗng mọi file web và tài liệu mà luật này nói nó không đọc rồi chạy nó. Trong
// 184 file chỉ hai file đỏ, đều vì hỏi `api.PAGES`, `api.ASSETS`; vế đó thêm vào sau lần thử này.

const NO_PYTHON = /\.(js|css|html|md)$/;
const SCANS = /glob\([^)\n]*\.(?:js|css|html|md)\b|ls-files|\.(?:PAGES|ASSETS)\b/;
const ALWAYS = ["test_v7_ledger_api.py", "test_release_paths.py"];

const baseName = (file) => file.slice(file.lastIndexOf("/") + 1);

// `changed`: file đã đổi so với origin/main, null khi không biết. `tests`: [{ name, text }]. Trả tên các file test cần
// chạy, hoặc null khi phải chạy đủ bộ.
function relatedPythonTests(changed, tests) {
  if (!changed || !changed.every((file) => NO_PYTHON.test(file))) return null;
  const names = [...new Set(changed.map(baseName))];
  return tests
    .filter(({ name, text }) => ALWAYS.includes(name) || SCANS.test(text) || names.some((changedName) => text.includes(changedName)))
    .map(({ name }) => name);
}

module.exports = { ALWAYS, relatedPythonTests };
