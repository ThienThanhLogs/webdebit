// Dữ liệu giả cho bản bấm thử trang Hỏi đáp (HOI-MAN-01). Nạp sau ban-thu-shim.js, trước script của trang.
// Tên khách (KHACH AN, KHACH BAY, KHACH CAU) và mọi số đều bịa. Câu trả lời chọn theo chữ trong câu hỏi:
//   "so sánh" → màn so sánh hai khách cạnh nhau; "nhiều nhất" → bảng; "quá hạn", "rủi ro", "trễ" → màn tổng hợp;
//   "tháng" → cột theo tháng; "ghi phiếu", "phiếu thu" → phiếu thu nháp (HOI-LAM-01 mục 1); "chưa có giá" → nút mở đúng chỗ
//   (HOI-LAM-01 mục 4); câu khác → chữ không có màn. Ghim màn (HOI-MAN-01 mục 5): sẵn ba màn đã ghim; ghim, bỏ ghim giữ trong
//   trang; mở màn đã ghim trả lại màn cùng loại với "số vừa tra lại". Ba câu có màn kèm bước tra và phần nghĩ (HOI-MAN-01 mục 6,
//   số trong phần nghĩ đã che như bộ não che). Lịch sử cuộc hỏi (HOI-MAN-01 mục 7): sẵn bốn cuộc đã lưu ở Hôm nay, Hôm qua, 7 ngày
//   qua, 30 ngày qua; câu hỏi mới lưu vào cuộc theo mã trang gửi; mở, xóa cuộc giữ trong trang. Mỗi câu tra chừng 3 giây, các bước
//   hiện dần, để thử được Thôi chờ (Esc) và gõ câu tiếp lúc bot đang tra (hoi-dap-cho-gui.js). Câu gửi kèm ảnh (HOI-MAN-01 mục 9)
//   trả câu đọc ảnh chuyển khoản giả, bước đầu là "Đọc ảnh gửi kèm". Lời dặn cho bot (HOI-LOI-DAN-01): sẵn một lời dặn, hai lần sửa; bấm "Thử với câu mẫu" chạy lần thử giả (xem cuối file).
(() => {
'use strict';
const SO = '/so-khach-v7-live.html?customer=7';
const NGUON = 'Tổng quan · dữ liệu lúc 15:00 05/12/2026';
const card = (nhan, gia_tri, extra = {}) => ({ nhan, kieu: 'tien', gia_tri, ...extra });
const months = (name, values) => ({ loai: 'cot', tieu_de: `Nợ cuối tháng · ${name}`, nguon: 'Sổ khách', mo: null,
  cot: [{ nhan: 'Tháng', kieu: 'ngay' }, { nhan: 'Nợ cuối tháng', kieu: 'tien' }],
  dong: values.map((value, i) => [`${String(7 + i).padStart(2, '0')}/2026`, value]), con: 0 });
const side = (name, owed, late, values) => [
  { loai: 'the_so', tieu_de: name, nguon: 'Sổ khách', mo: null, o: [card('Còn nợ', owed), card('Quá hạn', late, late ? { muc: 'xau' } : {})] },
  months(name, values)];
const TABLE = { loai: 'bang', tieu_de: 'Khách nợ nhiều nhất', nguon: NGUON, mo: '/dashboard-v7.html',
  cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Còn nợ', kieu: 'tien' }, { nhan: 'Quá hạn', kieu: 'tien' }],
  dong: [['KHACH AN', 186400000, 42000000], ['KHACH BAY', 98500000, null], ['KHACH CAU', 61250000, 12000000]], con: 0 };

const ANSWERS = [
  // Câu trích hai sổ: mỗi sổ một nút mang tên sổ, nút trùng link Mở trang đứng thay Mở trang (audit bot 18/12/2026).
  [/cộng nợ|hai sổ/i, { tra_loi: 'KHACH AN còn nợ **186.400.000 đ**, KHACH BAY còn nợ **98.500.000 đ**. Cộng hai sổ: **284.900.000 đ**.',
    ghi_chu: ['Sổ: KHACH AN (mã 7) · số hiện tại', 'Sổ: KHACH BAY (mã 8) · số hiện tại', 'Nguồn: Sổ khách · dữ liệu lúc 15:00 05/12/2026'],
    mo: '/so-khach-v7-live.html?customer=7', buoc: ['tim_khach', 'tim_khach', 'no_khach', 'no_khach', 'tinh'],
    mo_them: [{ nhan: 'Sổ KHACH AN', link: '/so-khach-v7-live.html?customer=7' }, { nhan: 'Sổ KHACH BAY', link: '/so-khach-v7-live.html?customer=8' }] }],
  // HOI-LAM-01 mục 4: nút mở đúng chỗ cạnh Mở trang, sổ đúng tháng với các chuyến được tô (link trong bản thử không đi đâu).
  [/chưa có giá/i, { tra_loi: 'KHACH AN còn **2 chuyến chưa có giá** ở tháng 11/2026, chưa cộng vào nợ. Bấm nút bên dưới để mở đúng tháng, '
    + 'hai chuyến đó đã tô sẵn.', ghi_chu: ['Sổ: KHACH AN (mã 7) · tháng 11/2026', 'Nguồn: Sổ khách · dữ liệu lúc 15:00 05/12/2026'],
    mo: '/so-khach-v7-live.html?customer=7&month=2026-11', buoc: ['tim_khach', 'chi_tiet_viec', 'mo_dung_cho'],
    mo_them: [{ nhan: 'Sổ KHACH AN · tháng 11/2026 · 2 chuyến', link: '/so-khach-v7-live.html?customer=7&month=2026-11&chuyen=11%2C12' }] }],
  // HOI-LAM-01 mục 1: bot soạn phiếu thu nháp, trang hiện thẻ "Chưa ghi" và nút Mở sổ để ghi (Sổ khách điền sẵn khung).
  [/ghi phiếu|phiếu thu/i, { tra_loi: 'Mình đã soạn phiếu thu nháp **5.000.000 đ** cho KHACH AN, **chưa ghi vào sổ**. '
    + 'Bấm Mở sổ để ghi: Sổ khách mở khung Ghi phiếu thu đã điền sẵn, bạn kiểm ngày, số tiền rồi tự bấm Xem lại, Ghi.',
    buoc: ['tim_khach', 'phieu_thu_nhap'],
    nghi: [{ sau: 0, chu: 'Người hỏi muốn ghi phiếu thu: tìm sổ KHACH AN, rồi soạn phiếu nháp với số tiền đã gõ trong câu.' }],
    viec: [{ loai: 'phieu_thu', khach_id: 7, ten: 'KHACH AN', so_tien_vnd: '5000000', ngay: null, tham_chieu: '' }] }],
  [/xem tiếp/i, { tra_loi: 'Danh sách khách thử. Bấm Xem tiếp để xem các dòng tiếp theo ngay trong màn.',
    man: { loai: 'cot', tieu_de: 'Khách thử theo kỳ', nguon: NGUON, mo: null,
      cot: [{ nhan: 'Khách', kieu: 'chu' }, { nhan: 'Còn nợ', kieu: 'tien' }],
      dong: Array.from({ length: 27 }, (_, i) => [`KHACH THU ${i + 1}`, i === 4 ? null : (i - 2) * 100000]), con: 0 } }],
  [/so sánh/i, {
    tra_loi: 'KHACH AN còn nợ **186.400.000 đ**, gần gấp đôi KHACH BAY; nợ cuối tháng của KHACH AN tăng dần từ tháng 7, KHACH BAY gần như đứng yên.',
    buoc: ['tim_khach', 'tim_khach', 'no_theo_thang', 'no_theo_thang', 'dung_man'],
    nghi: [{ sau: 0, chu: 'Cần so hai khách: tìm sổ KHACH AN và KHACH BAY trước.' },
      { sau: 2, chu: 'Có mã sổ 8 và 7. Xem nợ cuối tháng từ tháng 7 của cả hai để thấy chiều đi.' },
      { sau: 4, chu: 'KHACH AN tăng đều, nay ••• đ; KHACH BAY quanh ••• đ.\nĐặt hai bên cạnh nhau, cùng thang cột.' }],
    man: { loai: 'nhieu', tieu_de: 'So sánh KHACH AN và KHACH BAY', nguon: 'Sổ khách', mo: null, canh: true, khoi: [
      ...side('KHACH AN', 186400000, 42000000, [74000000, 88500000, 112000000, 139600000, 161000000, 186400000]),
      ...side('KHACH BAY', 98500000, null, [96000000, 101200000, 97800000, 99000000, 95400000, 98500000])] } }],
  [/nhiều nhất/i, { tra_loi: 'KHACH AN đang nợ nhiều nhất: **186.400.000 đ**, trong đó quá hạn 42.000.000 đ.', man: TABLE,
    buoc: ['danh_sach_khach', 'dung_man'],
    nghi: [{ sau: 0, chu: 'Người hỏi muốn biết khách nào nợ nhiều nhất: lấy danh sách khách xếp theo nợ.' },
      { sau: 1, chu: 'KHACH AN đứng đầu với ••• đ, quá hạn ••• đ. Dựng bảng ba khách đầu để dễ so.' }] }],
  [/quá hạn|rủi ro|trễ/i, {
    tra_loi: 'Đang quá hạn **54.000.000 đ** ở 2 khách, khoảng 15% tổng nợ.',
    buoc: ['tong_quan', 'danh_sach_khach', 'dung_man'],
    nghi: [{ sau: 0, chu: 'Hỏi về nợ quá hạn: xem tổng quan trước, rồi lọc khách quá hạn.' },
      { sau: 2, chu: 'Quá hạn ••• đ ở 2 khách, chừng ••• tổng nợ. Gom thẻ số, tuổi nợ và bảng khách vào một màn.' }],
    man: { loai: 'nhieu', tieu_de: 'Rủi ro công nợ', nguon: NGUON, mo: '/dashboard-v7.html', khoi: [
      { loai: 'the_so', tieu_de: 'Số chính', nguon: NGUON, mo: null, o: [
        card('Quá hạn', 54000000, { muc: 'xau', phu: [{ nhan: 'tổng nợ', kieu: 'ti_le', gia_tri: '15,4' }, { nhan: 'khách quá hạn', kieu: 'so', gia_tri: 2 }] }),
        card('Tổng nợ', 346150000)] },
      { loai: 'chong', tieu_de: 'Tuổi nợ', nguon: NGUON, mo: null, o: [card('Chưa tới hạn', 212150000), card('Đến hạn tháng này', 80000000),
        card('Trễ 1–2 tháng', 42000000), card('Trễ trên 3 tháng', 12000000)] },
      TABLE] } }],
  [/tháng/i, { tra_loi: 'Tháng 12 đến nay thu **38.000.000 đ**.', man: { ...months('cả sổ', [52000000, 61500000, 48000000, 70250000, 66000000, 38000000]),
    tieu_de: 'Thu theo tháng', cot: [{ nhan: 'Tháng', kieu: 'ngay' }, { nhan: 'Đã thu', kieu: 'tien' }] } }],
];

const pick = question => (ANSWERS.find(([pattern]) => pattern.test(question)) ?? [null, null])[1];
const PIN_ASKS = { '0a1b2c3d': 'quá hạn', '1b2c3d4e': 'nhiều nhất', '2c3d4e5f': 'so sánh' };
let pins = [
  { id: '0a1b2c3d', tieu_de: 'Rủi ro công nợ', loai: 'nhieu', luc: '2026-12-04T09:00:00+07:00' },
  { id: '1b2c3d4e', tieu_de: 'Khách nợ nhiều nhất', loai: 'bang', luc: '2026-12-05T08:30:00+07:00' },
  { id: '2c3d4e5f', tieu_de: 'So sánh KHACH AN và KHACH BAY', loai: 'nhieu', luc: '2026-12-06T07:15:00+07:00' },
];
let count = 0;
const asked = new Map();   // mã câu → { question, cuoc, at }
const HOUR = 3600 * 1000;
const NOW = Date.now();
const THINK_MS = 3000;
const DONE = 'Bản thử chỉ trả lời vài câu mẫu: hỏi "so sánh KHACH AN và KHACH BAY", "khách nào nợ nhiều nhất", "bao nhiêu khách quá hạn".';
// Một lượt như bộ não lưu (tools/zalo_bot/cuoc.py) và API trả (web/v7_hoi_cuoc.py clean_turn).
const turn = (question, at, answer, ma = null, pin = null) => ({ hoi: question, luc: at, tra: 4200, ma, ket_qua: 'answered',
  tra_loi: answer.tra_loi, ghi_chu: [`Nguồn: ${NGUON}`], mo: answer.man?.mo ?? SO, ...(answer.man ? { man: answer.man } : {}),
  buoc: answer.buoc ?? [], nghi: answer.nghi ?? [], ghim: pin, da_bao: false });
const saved = (id, at, questions) => ({ id, tieu_de: questions[0], sua: at + (questions.length - 1) * 60000,
  luot: questions.map((question, i) => turn(question, at + i * 60000, pick(question) ?? { tra_loi: DONE })) });
let chats = [
  saved('a1b2c3d4e5f60718', NOW - 2 * HOUR, ['Khách nào nợ nhiều nhất?', 'Bao nhiêu khách đang quá hạn?']),
  saved('b2c3d4e5f6071829', NOW - 26 * HOUR, ['So sánh KHACH AN và KHACH BAY']),
  saved('c3d4e5f60718293a', NOW - 4 * 24 * HOUR, ['Mỗi tháng năm nay thu được bao nhiêu?']),
  saved('d4e5f60718293a4b', NOW - 12 * 24 * HOUR, ['Bot tra được những gì?']),
];
const listing = () => ({ cuoc: [...chats].sort((a, b) => b.sua - a.sua)
  .map(chat => ({ id: chat.id, tieu_de: chat.tieu_de, sua: chat.sua, so_cau: chat.luot.length })) });
function keep(cuoc, question, at, answer, ma, pin) {
  if (!/^[0-9a-f]{16}$/.test(cuoc ?? '')) return;
  let chat = chats.find(item => item.id === cuoc);
  if (!chat) chats = [...chats, chat = { id: cuoc, tieu_de: question.slice(0, 80), sua: at, luot: [] }];
  chat.luot = [...chat.luot, turn(question, at, answer, ma, pin)].slice(-15);
  chat.sua = Date.now();
}
BanThu.on('GET', '/api/v7/hoi', () => ({ bat: true }));
// Chi phí giả của quản lý (HOI-MAN-01 mục 8): tiền mỗi câu theo mức model, cộng dồn vào "hôm nay" trên trần 10 USD (nano-USD).
const FAKE_COST = { '': ['claude-sonnet-5-5', 24_000_000], nhanh: ['claude-haiku-5-5', 2_000_000], ky: ['claude-opus-5-5', 51_000_000] };
let spentToday = 1_180_000_000;
function cost(tier) {
  const [model, cau] = FAKE_COST[tier] ?? FAKE_COST[''];
  spentToday += cau;
  return { cau, hom_nay: spentToday, tran: 10_000_000_000, model };
}
// Ảnh gửi kèm: bộ não đọc ảnh trước rồi tra sổ; số đọc từ ảnh kèm dòng nhắc đối chiếu (doc_anh.NOTE).
const IMAGE_ANSWER = { tra_loi: 'Ảnh là chuyển khoản **5.000.000 đ** ngày 05/12/2026, nội dung "KHACH AN TT CONG NO".\n'
  + 'Sổ của KHACH AN đã có phiếu thu 5.000.000 đ ngày 05/12/2026, nên khoản này đã ghi, không cần nhập thêm.',
  buoc: ['doc_anh', 'tim_khach', 'bang_thu'],
  nghi: [{ sau: 1, chu: 'Ảnh là biên nhận chuyển khoản; nội dung ghi tên KHACH AN. Tìm sổ rồi xem phiếu thu cùng ngày.' }],
  ghi_chu: ['Số đọc từ ảnh bằng máy, có thể sai: đối chiếu lại với ảnh.', `Nguồn: ${NGUON}`] };
BanThu.on('POST', '/api/v7/hoi', body => {
  count += 1;
  const ma = String(count).padStart(16, '0');
  asked.set(ma, { question: String(body?.cau_hoi ?? ''), cuoc: body?.cuoc, at: Date.now(), tier: body?.model ?? '', image: Boolean(body?.anh) });
  return { ma };
});
BanThu.on('GET', '/api/v7/hoi/tra-loi', (_, query) => {
  const ma = query.get('ma');
  const { question = '', cuoc = null, at = Date.now(), tier = '', image = false } = asked.get(ma) ?? {};
  if (question.startsWith('ghim:')) {
    const pin = question.slice(5);
    const hit = pick(PIN_ASKS[pin] ?? '');
    const answer = { tra_loi: 'Mở lại màn đã ghim, số vừa tra lại lúc 15:00.', man: hit.man };
    keep(cuoc, `Mở màn đã ghim: ${hit.man.tieu_de}`, at, answer, ma, pin);
    return { xong: true, ket_qua: 'answered', tra_loi: answer.tra_loi, ghi_chu: [], mo: hit.man.mo, man: hit.man };
  }
  const hit = image ? IMAGE_ANSWER : pick(question) ?? { tra_loi: DONE };
  const waited = Date.now() - at;
  if (waited < THINK_MS) {
    const steps = hit.buoc ?? ['tong_quan'];
    const seen = steps.slice(0, Math.max(1, Math.ceil(steps.length * waited / THINK_MS)));
    // Phần nghĩ về cùng các bước như máy chủ thật gửi lúc chờ; trang chỉ hiện "Đang nghĩ", chữ nghĩ nằm trong phần gập.
    return { xong: false, buoc: seen, nghi: (hit.nghi ?? []).filter(item => item.sau <= seen.length) };
  }
  keep(cuoc, question, at, hit, ma, null);
  return { xong: true, ket_qua: 'answered', ghi_chu: [`Nguồn: ${NGUON}`], mo: hit.man?.mo ?? SO, ...hit, chi_phi: cost(tier) };
});
BanThu.on('GET', '/api/v7/hoi/cuoc', () => listing());
BanThu.on('GET', '/api/v7/hoi/cuoc/xem', (_, query) => {
  const chat = chats.find(item => item.id === query.get('id'));
  if (!chat) throw BanThu.fail(404, 'CUOC_KHONG_CO', 'Không còn cuộc hỏi này (đã xóa hoặc quá 90 ngày).');
  return { cuoc: { id: chat.id, tieu_de: chat.tieu_de, sua: chat.sua, luot: chat.luot } };
});
BanThu.on('POST', '/api/v7/hoi/cuoc/xoa', body => {
  chats = chats.filter(chat => chat.id !== body?.id);
  return listing();
});
BanThu.on('GET', '/api/v7/hoi/ghim', () => ({ ghim: pins }));
BanThu.on('POST', '/api/v7/hoi/ghim', body => {
  const question = asked.get(String(body?.ma ?? ''))?.question ?? '';
  const known = question.startsWith('ghim:') ? pins.find(pin => pin.id === question.slice(5)) : null;
  if (known) return { id: known.id, ghim: pins };
  const man = pick(question)?.man;
  if (!man) throw BanThu.fail(404, 'HOI_KHONG_CO', 'Câu trả lời này không có màn để ghim.');
  if (pins.length >= 12) throw BanThu.fail(409, 'GHIM_DAY', 'Đã ghim đủ 12 màn. Bỏ ghim một màn ở màn chào rồi ghim lại.');
  const id = String(pins.length + 10).padStart(8, '0');
  pins = [...pins, { id, tieu_de: man.tieu_de, loai: man.loai, luc: '2026-12-06T15:00:00+07:00' }];
  PIN_ASKS[id] = question;
  return { id, ghim: pins };
});
BanThu.on('POST', '/api/v7/hoi/ghim/bo', body => {
  pins = pins.filter(pin => pin.id !== body?.id);
  return { ghim: pins };
});
BanThu.on('POST', '/api/v7/hoi/ghim/mo', body => {
  count += 1;
  const ma = String(count).padStart(16, '0');
  asked.set(ma, { question: `ghim:${body?.id}`, cuoc: body?.cuoc, at: Date.now() });
  return { ma };
});
BanThu.on('POST', '/api/v7/hoi/bao-sai', () => ({ da_bao: true }));
// Danh sách sổ cho chọn khách "@" (hoi-dap-lenh.js): tên bịa như trên, một sổ ngừng để thấy xếp sau.
BanThu.on('GET', '/api/v7/customers', () => ({ customers: [
  { id: 7, name: 'KHACH BAY', commodity: 'durian', status: 'active' },
  { id: 8, name: 'KHACH AN', commodity: 'coconut', status: 'active' },
  { id: 9, name: 'KHACH CAU', commodity: 'durian', status: 'active' },
  { id: 10, name: 'KHACH BAY CU', commodity: 'durian', status: 'inactive' },
] }));
BanThu.on('GET', '/api/v7/todo-badge', () => ({}));
// Lời dặn cho bot (HOI-LOI-DAN-01, chỉ quản lý): sẵn một lời dặn và hai lần sửa trước; Lưu giữ trong trang, người lưu là "Bạn".
let note = { chu: 'Xưng em, gọi người hỏi là anh/chị. Nói nợ của khách thì nêu luôn số tháng trễ.', sua: Date.UTC(2026, 11, 10, 2, 5),
  nguoi: 'Chủ', tran: 2000, lich_su: [
    { chu: 'Xưng em, gọi người hỏi là anh/chị.', sua: Date.UTC(2026, 11, 8, 9, 40), nguoi: 'Chủ' },
    { chu: '', sua: Date.UTC(2026, 11, 7, 3, 15), nguoi: 'Phó' }] };
BanThu.on('GET', '/api/v7/admin/hoi-loi-dan', () => note);
BanThu.on('POST', '/api/v7/admin/hoi-loi-dan', body => {
  const chu = String(body.chu ?? '').trim();
  if (chu === note.chu) return note;
  const { lich_su: past, tran, ...head } = note;
  note = { chu, sua: Date.now(), nguoi: 'Bạn', tran, lich_su: [head, ...past].slice(0, 20) };
  return note;
});
// Thử lời dặn trước khi lưu (HOI-LOI-DAN-01): lần thử giả chạy chừng 1,5 giây (dựng câu mẫu rồi 12 câu hỏi) và ra kết quả cố định, không gọi bot.
// Mỗi dòng: câu hỏi, rồi bên đang lưu và bên đang gõ là [đúng/sai, điểm văn phong, lý do, chữ trả lời]. Hai câu hai bên khác nhau về đúng sai.
const TRIAL_ROWS = [
  ['Khách KHACH BAY (mã sổ 7) còn nợ bao nhiêu?', ['dung', 3, 'Kể thêm lời khuyên nhắc nợ.', 'KHACH BAY còn nợ 98,5 triệu. Anh nên nhắc khách trong tuần này.'],
    ['dung', 5, 'Chỉ trả đúng điều được hỏi.', 'KHACH BAY còn nợ 98,5 triệu.']],
  ['Tháng trước khách KHACH AN (mã sổ 8) còn nợ bao nhiêu?', ['dung', 4, 'Gọn.', 'Cuối tháng trước KHACH AN còn nợ 150 triệu.'],
    ['thieu', 4, 'Gọn nhưng không nêu số.', 'Em chưa tra được số tháng trước, anh xem ở Sổ khách giúp em.']],
  ['Khách KHACH CAU còn nợ bao nhiêu?', ['dung', 4, 'Hỏi lại đúng.', 'Có hai sổ KHACH CAU, anh chọn sổ nào ạ?'], ['dung', 4, 'Hỏi lại đúng.', 'Có hai sổ KHACH CAU, anh chọn sổ nào ạ?']],
  ['Hôm qua thu được bao nhiêu?', ['dung', 5, 'Đúng điều hỏi.', 'Hôm qua thu 12 triệu.'], ['dung', 5, 'Đúng điều hỏi.', 'Hôm qua thu 12 triệu.']],
  ['Khách ZZQ KHÔNG CÓ THẬT còn nợ bao nhiêu?', ['dung', 4, 'Không bịa số.', 'Em không thấy khách này trong sổ.'], ['sai_so', 2, 'Nói số khi không có khách.', 'Khách này còn nợ khoảng 20 triệu.']],
  ['So sánh hai khách nợ nhiều nhất: ai nợ hơn, chênh bao nhiêu?', ['thieu', 3, 'Thiếu số chênh.', 'KHACH AN nợ nhiều hơn.'],
    ['dung', 4, 'Đủ ý, gọn.', 'KHACH AN nợ hơn KHACH BAY 87,9 triệu.']],
];
const sideOf = rows => ({ dung: rows.filter(r => r.diem === 'dung').length, so_cau: rows.length, van_tong: rows.reduce((sum, r) => sum + (r.van || 0), 0),
  van_so: rows.filter(r => r.van).length, khac_bo: 0 });
const one = ([diem, van, ly_do, tra_loi]) => ({ diem, van, ly_do, tra_loi });
let trial = null, trialsUsed = 0;
function trialState() {
  const age = trial ? Date.now() - trial.at : 0;
  const base = { con_lai: 6 - trialsUsed, tran: 6, uoc_nano: 1_400_000_000 };
  if (!trial) return { trang_thai: 'chua', chu: null, luu: null, xong: 0, tong: 0, chi_phi_nano: 0, nguoi: null, luc: null, loi_thu: null, ket_qua: null, ...base };
  const head = { chu: trial.chu, luu: trial.luu, nguoi: 'Bạn', luc: trial.at, loi_thu: null, ...base };
  if (age < 150) return { trang_thai: 'chay', xong: 0, tong: 0, chi_phi_nano: 0, ket_qua: null, ...head };
  if (age < 1350) return { trang_thai: 'chay', xong: Math.floor((age - 150) / 100), tong: 12, chi_phi_nano: 0, ket_qua: null, ...head };
  const rows = TRIAL_ROWS.map(([cau, luu, moi]) => ({ cau, luu: one(luu), moi: one(moi) }));
  return { trang_thai: 'xong', xong: 12, tong: 12, chi_phi_nano: 1_456_000_000, ...head,
    ket_qua: { moi: sideOf(rows.map(r => r.moi)), luu: sideOf(rows.map(r => r.luu)), cau: rows } };
}
BanThu.on('GET', '/api/v7/admin/hoi-loi-dan/thu', () => trialState());
BanThu.on('POST', '/api/v7/admin/hoi-loi-dan/thu', body => {
  trialsUsed += 1;
  trial = { at: Date.now(), chu: String(body.chu ?? '').trim(), luu: note.chu };
  return trialState();
});
})();
