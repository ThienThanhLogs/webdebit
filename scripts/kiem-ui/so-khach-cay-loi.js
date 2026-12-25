'use strict';
// Lỗi cấy vào bản thử Sổ khách để thử chính bộ kiểm: `npm run check:ui:so-khach -- --tu-kiem`.
// `phai`: { mã phép kiểm: /câu nó phải nói ra/ }. Bản sạch phải đạt mã đó; cấy lỗi vào thì mã đó phải đo ra đúng lỗi này và nói đúng câu này.
// Gãy giữa chừng, hết giờ chờ, không chạy, hay đỏ vì chuyện khác đều không tính là bắt được (K.ketCay). Lượt chạy mà việc không tới cuối, trang ném lỗi
// JavaScript hay một phép kiểm đi không hết luồng cũng không tính: lỗi cấy cố ý làm trang ném lỗi thì khai thêm `'loi-js': /câu lỗi/` trong `phai`. Lỗi chỉ sống trong trang đang mở,
// không đụng file. "Có thật" là lỗi đã lọt qua mắt người và máy trong bản 20/12 hoặc 22/12/2026. `trangThai`: chỉ xem các trạng thái này;
// `chay`: tên khối kiểm phải chạy để có số đo, khi khác `phai`.
// Thêm phép kiểm mới thì thêm một lỗi cấy ở đây: phép kiểm chưa từng đỏ thì chưa biết nó có đo gì không.
const MAN_THAT = [1265, 560], VUA = [1280, 800], DIEN_THOAI = [390, 844];
/** Chặn phím trước khi trang kịp xử lý. `o`: chỉ khi tiêu điểm nằm trong khối này. */
const chanPhim = (phim, o, them = '') => `document.addEventListener('keydown', e => { if (e.key === '${phim}' && e.target.closest?.('${o}')) { e.stopImmediatePropagation(); ${them} } }, true);`;
/** Bọc một hàm toàn cục của bản thử: `g` là hàm gốc. */
const boc = (ten, than) => `${ten} = (g => ${than})(${ten});`;

/** Bấm Sửa lại mà vẫn giữ các lời xác nhận đã tích. */
const GIU_LOI = "act.step1 = (g => () => { const ok = rt.panel.ok; g(); rt.panel.ok = ok; })(act.step1);";

const CAY = [
  // ---- Đọc số và chữ như web ----
  { ten: 'Số tiền gõ lẫn dấu chấm và dấu phẩy vẫn vào sổ (có thật)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-tien-nhu-web': /ô Đơn giá, gõ "1\.234,567": đáp án lỗi, bản thử (ghi|hỏi) 1234567/ }, js: boc('money', "s => { const x = String(s ?? '').replace(/[\\s.,]/g, ''); return /^\\d+$/.test(x) ? { v: Number(x) } : g(s); }") },
  { ten: 'Gõ tắt "tr" ra tiền dù web không nhận (có thật)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-tien-nhu-web': /ô Phiếu thu, gõ "12tr": đáp án lỗi, bản thử (ghi|hỏi) 12000000/ }, js: boc('money', "s => { const m = /^(\\d+)tr$/.exec(String(s).trim()); return m ? { v: Number(m[1]) * 1e6 } : g(s); }") },
  { ten: 'Đọc sai một kiểu gõ không có trong danh sách chuỗi viết sẵn', viec: 'như web', kho: MAN_THAT, phai: { 'doc-tien-nhu-web': /lần đọc chuỗi hiểm và chuỗi ngẫu nhiên lệch đáp án/ }, js: boc('money', "s => (/^9\\d+$/.test(String(s).trim()) ? { v: 9 } : g(s))") },
  { ten: 'Ô phụ phí bỏ hết khoảng trắng rồi mới đọc số (web làm vậy tới 25/12/2026)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-tien-nhu-web': /ô Lưu bãi, gõ "12 34 567": đáp án lỗi, bản thử ghi 1234567/ }, js: boc('fee', "(s, k) => g(String(s ?? '').replace(/\\s/g, ''), k)") },
  { ten: 'Giá 0 vào sổ luôn, không hỏi (có thật)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-tien-nhu-web': /ô Đơn giá, gõ "0": đáp án hỏi 0, bản thử ghi 0/ }, js: boc('commit', "(huong, enter, chac) => g(huong, enter, chac || document.querySelector('.edit input')?.value.trim() === '0')") },
  { ten: 'Bấm vào ô số container không gõ được (có thật)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-chu-nhu-web': /ô Số container, .*bản thử không mở được ô/ }, js: boc('startEdit', "(at, o) => (at.k === 'cont' ? undefined : g(at, o))") },
  { ten: 'Chuyến ghi ngày sau hôm nay vẫn vào sổ (có thật)', viec: 'như web', kho: MAN_THAT, phai: { 'doc-chu-nhu-web': /ô Ngày, gõ "20\/12": đáp án lỗi, bản thử ghi 2026-12-20/ }, js: 'late = () => false;' },

  // ---- Ghi tiền ----
  { ten: 'Ghi trùng phiếu mà không hỏi (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-trung': /mà không hỏi gì/, 'trung-dung-luat': /cách đúng 31 ngày, khác tháng, mà không hỏi/, 'hoi-don-vi': /mà không hỏi "Đúng số này"/ }, js: 'doubts = () => [];' },
  { ten: 'Bấm Sửa lại mà ô "Vẫn ghi" còn tích từ lần trước (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'trung-dung-luat': /ô "Vẫn ghi" còn tích từ lần trước/ }, js: GIU_LOI },
  { ten: 'Lời xác nhận "Đúng số này" dùng được cho cả số khác', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-don-vi': /sửa thành 77 đồng mà không hỏi lại/ }, js: GIU_LOI + boc('doubts', "(led, v) => g(led, v).map(x => (x.k === 'unit' ? { ...x, key: 'unit' } : x))") },
  { ten: 'Câu hỏi trùng không nói mã phiếu đã có (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-trung': /không nói mã của phiếu đã có/ }, js: boc('doubts', "(led, v) => g(led, v).map(x => ({ ...x, why: x.why.replace(/PH-\\d+ /, '') }))") },
  { ten: 'Nghi trùng chỉ xét trong cùng một tháng', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'trung-dung-luat': /cách đúng 31 ngày, khác tháng, mà không hỏi/ }, js: 'nearPay = (led, v) => led.recs.find(r => r.amount === money(v.amount).v && r.m === dayOf(v)[1]) || null;' },
  { ten: 'Câu báo "tích ô này" chìm màu xám (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-trung': /cùng màu với chữ phụ/ }, css: '.sk .confirm-pay .doubt p.er{color:#55606c!important}' },
  { ten: 'Bước xác nhận chỉ có nợ sau thu (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'no-truoc-sau': /không có đủ nợ trước .* và nợ sau/ }, css: '.confirm-pay .kv :is(s,.ar){display:none}' },
  { ten: 'Nợ sau thu hiện sai số', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'no-truoc-sau': /không có đủ nợ trước .* và nợ sau/ }, js: boc('payPanel', "(led, p) => g(led, p).replace(/<b>[\\d.]+<\\/b>/, '<b>1</b>')") },
  { ten: 'Ghi thẳng, bỏ qua bước xác nhận', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'xac-nhan-truoc': /phải sang bước xác nhận mà chưa ghi/ }, js: boc('payPanel', '(led, p) => { if (p.step === 2) setTimeout(() => act.writepay()); return g(led, p); }') },
  { ten: 'Một lần ghi ra hai phiếu', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'khong-ghi-doi': /bấm đúp nút Ghi ra 2 phiếu/ }, js: boc('act.writepay', "() => { const { v } = rt.panel; g(); save(b => addPay(b, v), 'lần nữa'); }") },
  { ten: 'Ghi chú không vào phiếu đã ghi', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'bao-toan': /phiếu đã ghi khác nội dung đã điền/ }, js: boc('act.writepay', "() => { rt.panel.v.note = ''; return g(); }") },
  { ten: 'Sửa lại làm mất ghi chú', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'sua-lai': /Sửa lại làm mất ghi chú/ }, js: boc('act.step1', "() => { rt.panel.v.note = ''; g(); }") },
  { ten: 'Hộp phiếu nhảy chỗ giữa hai bước (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hop-dung-yen': /mép hộp ở \d+px/ }, css: '.sk .dr:has(#pt){inset:0!important;margin:auto!important;min-height:0!important;height:fit-content;max-height:calc(100% - 32px)!important}' },   // min-height:0: hộp mới giữ sẵn một chiều cao, không bỏ đi thì lỗi cấy vào không làm hộp nhảy
  { ten: 'Đóng hộp làm mất thứ đang gõ', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'giu-nhap': /mất số tiền hoặc ghi chú đã gõ/ }, js: 'act.shutpay = () => { rt.panel = rt.draft = null; draw(); };' },
  { ten: 'Mở lại phiếu gõ dở mà không nói là nháp (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'giu-nhap': /không nói đây là nháp chưa ghi/ }, css: '.dr header small b{display:none}' },
  { ten: 'Gõ "38500" vào ô giá là ghi luôn 38.500 đồng (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-gia': /gõ 38\.500 vào ô Đơn giá: ghi luôn/ }, js: boc('commit', "(huong, enter, chac) => g(huong, enter, chac || document.querySelector('.edit input')?.value.trim() !== '0')") },
  { ten: 'Đang hỏi giá 0 mà ghi luôn (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-gia': /gõ 0 vào ô Đơn giá: ghi luôn/ }, js: boc('commit', "(huong, enter, chac) => g(huong, enter, chac || document.querySelector('.edit input')?.value.trim() === '0')") },
  { ten: 'Đổi ngày sang tháng khác mà chuyến chạy đi luôn (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'doi-thang': /gõ ngày 15\/11 ở tháng 12: ghi luôn, không hỏi/ }, js: boc('POP.dayto', 'C => { setTimeout(() => act.dayyes()); return g(C); }') },
  { ten: 'Chuyến đi khỏi tháng, lời báo trùng còn trỏ vào nó rồi bấm Xem thì gãy (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'doi-thang': /booking còn báo nghi trùng với nó/, 'loi-js': /reading 'no'/ }, js: boc('act.dayyes', "() => { const cu = rt.led.book?.find(x => x.dup), giu = cu && { ...cu }; g(); if (giu) { Object.assign(rt.led.book.find(x => x.id === giu.id), giu); draw(); } }") },
  { ten: 'Phụ phí gõ sai bị bỏ lặng lẽ mà vẫn báo đã lưu (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'phi-sai-bao': /hộp đóng lại, khoản đó mất/ }, js: "act.saveol = i => { const ol = rt.form.ol.map(x => ({ ...x, v: money(x.v).v })).filter(x => x.v); save(b => { const t = tIn(b, i); t.ol = ol; sumOl(t); }, 'Đã lưu phụ phí'); closePop(); };" },
  { ten: 'Hộp VAT chỉ nói tổng nợ, không nói tháng nào đổi (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'vat-tung-thang': /mà không nói tháng \d+ đổi từ/ }, js: boc('place', "giu => { g(giu); for (const e of document.querySelectorAll('.p-vat dl>*')) if (/Phát sinh/.test(e.textContent)) e.style.display = 'none'; }") },
  { ten: 'Phiếu thu trên một nghìn tỷ vẫn đi tiếp (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'chan-nhap-sai': /trên một nghìn tỷ rồi Enter ngay: vẫn cho đi tiếp/ }, js: boc('money', "s => { const r = g(s); return /nghìn tỷ/.test(r.e || '') ? { v: Number(String(s).replace(/[.,]/g, '')) } : r; }") },
  { ten: 'Hủy phiếu không cần lý do', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'huy-ly-do': /chưa ghi lý do mà vẫn hủy được/ }, js: 'ASK.void.why = false;' },
  { ten: 'Hai phiếu giống hệt, hủy nhầm phiếu kia (có thật)', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'huy-dung-phieu': /chọn phiếu "Lần hai" để hủy mà còn lại: Lần hai/ }, js: 'ASK.void.fn = (b, a) => { const r = b.recs.find(x => x.id === a.rec); b.recs.splice(b.recs.findIndex(x => x.date === r.date && x.amount === r.amount), 1); };' },
  { ten: 'Phiếu vừa ghi bỏ được bằng một chạm, không cần lý do (có thật)', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'bao-da-ghi': /bấm một cái là mất phiếu/ }, js: 'act.voidnew = () => act.undo();' },
  { ten: 'Ghi xong, câu báo cụt và mất nút Hủy phiếu vừa ghi trên điện thoại (có thật)', viec: 'hộp thoại', kho: DIEN_THOAI, phai: { 'bao-da-ghi': /câu báo bị cắt|không thấy nút Hủy phiếu vừa ghi/ }, css: '.sk.ph .toast{display:block!important;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis}' },

  // ---- Bố cục ----
  { ten: 'Ghi chú trong hộp bị luật .note khác kéo đi (có thật)', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'trong-hop': /"UNC 9001 trả nốt/, 'tuong-phan': /"UNC 9001 trả nốt/ }, chay: ['nut-chinh-thay'], css: '.note{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#2b2e33;color:#fff;padding:7px 14px;z-index:90}' },
  { ten: 'Danh sách khách dài tràn khỏi màn (có thật)', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'trong-hop': /cả hộp .* vượt ra ngoài màn/ }, css: '.m-find{max-height:none!important}' },
  { ten: 'Nút chính nằm dưới mép màn', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'nut-chinh-thay': /nút chính không nằm trong màn/ }, css: '.sk .dr:has(#pt){max-height:none!important;margin:8px auto!important}.sk .dr:has(#pt) .bd{flex:none!important;min-height:520px}' },
  { ten: 'Số nợ chạm viền khung (có thật)', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'sat-vien': /"[\d.]+" ở .* chạm viền/ }, chay: ['trong-hop'], css: '.kv .r{padding-inline:1px!important}' },
  { ten: 'Số tiền ở tổng kết bị cắt', viec: 'bố cục', kho: MAN_THAT, phai: { 'tien-nguyen': /(chỉ thấy một phần|bị che hoặc nằm ngoài màn): "[\d.]+"/ }, trangThai: ['kiem-p2'], css: '.sum dd{width:60px!important;overflow:hidden}' },
  { ten: 'Kéo ngang dừng giữa cột thì thấy nửa con số (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'tien-nguyen': /chỉ thấy một phần: "[\d.]+"/ }, trangThai: ['cot'], js: 'cutNum = () => {};' },
  { ten: 'Số nợ co xuống 22px ở màn thấp (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'so-no-to': /số nợ 22px/ }, trangThai: ['kiem-p2'], css: '.sk.sh .big{font-size:22px}' },
  { ten: 'Số nợ đè lên tên khách', viec: 'bố cục', kho: MAN_THAT, phai: { 'bi-che': /"Cty Nông sản/ }, trangThai: ['kiem-p2'], css: '.top .bal{position:relative;left:-190px;background:#fff}' },
  { ten: 'Khối rộng hơn màn', viec: 'bố cục', kho: DIEN_THOAI, phai: { 'khung-tran': /dai-bi-cat \d+px: div\.(months|ms)/ }, trangThai: ['kiem-p2'], css: '.sk .strip{width:560px}' },   // các nút tháng nay nằm trong div.ms, thanh trượt của dải
  { ten: 'Nút Ghi phiếu thu rớt hai dòng', viec: 'bố cục', kho: MAN_THAT, phai: { 'rot-dong': /"Ghi phiếu thu"/ }, trangThai: ['kiem-p2'], css: '.sk .pays .pay-new{white-space:normal;width:84px}' },
  { ten: 'Số cuối tổng kết lệch khỏi cột', viec: 'bố cục', kho: MAN_THAT, phai: { 'lech-mep': /mép .* lệch 4px/ }, trangThai: ['kiem-p2'], css: '.sum .res{padding-right:4px}' },
  { ten: 'Danh sách phiếu có thanh cuộn riêng (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'cuon-long': /vùng cuộn dọc: .+, .+/ }, trangThai: ['kiem-p3'], css: '.pays [role=list]{max-height:60px;overflow-y:auto}' },
  { ten: 'Chữ nhạt khó đọc', viec: 'bố cục', kho: MAN_THAT, phai: { 'tuong-phan': /:1 "(Nợ đầu tháng|Phát sinh|Đã thu)"/ }, trangThai: ['kiem-p2'], css: '.sum dt{color:#c3cad2!important}' },
  { ten: 'Nút ghi tiền thấp', viec: 'bố cục', kho: MAN_THAT, phai: { 'vung-bam': /"Ghi phiếu thu"/ }, trangThai: ['kiem-p2'], css: '.pay-new::after{display:none}' },
  { ten: 'Lỗi JavaScript khi vẽ', viec: 'bố cục', kho: MAN_THAT, phai: { 'loi-js': /lỗi cấy/ }, trangThai: ['ba'], js: boc('draw', "o => { g(o); setTimeout(() => { throw Error('lỗi cấy'); }); }") },

  // ---- Mật độ ----
  { ten: 'Khối tháng ghim trên đầu bảng (có thật)', viec: 'cuộn bảng', kho: MAN_THAT, phai: { 'so-dong-cuon': /thấy [0-7] dòng, mục tiêu 8/, 'vung-ghim': /% chiều cao màn không dành cho dòng chuyến/ }, css: '.scroller>.month{top:0;z-index:7}.scroller>.bar{top:134px!important}.grid thead{top:170px!important}' },
  { ten: 'Khối phía trên cao thêm 60px', viec: 'cuộn bảng', kho: VUA, phai: { 'so-dong-mo': /thấy 1[0-2] dòng, mục tiêu 13/ }, css: '.scroller>.month{margin-bottom:66px!important}' },
  { ten: 'Lấy thêm dòng bằng cách thu nhỏ chữ', viec: 'bố cục', kho: MAN_THAT, phai: { 'khong-thu-nho': /chữ 12px/, 'co-chu': /12px/ }, trangThai: ['dong'], css: '.sk .grid tbody td{height:26px!important;font-size:12px!important;line-height:16px!important}' },
  { ten: 'Khoảng trống giữa phiếu cuối và nút Ghi (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'khoang-trong': /trên nút Ghi phiếu thu [1-9]\dpx/ }, trangThai: ['kiem-p1'], css: '.pays [role=list]{min-height:96px;align-content:start}' },
  { ten: 'Cuộn xuống thì mất nút Ghi phiếu thu (có thật)', viec: 'cuộn bảng', kho: MAN_THAT, phai: { 'ghi-phieu-gan': /phải cuộn ngược lên mới thấy nút Ghi phiếu thu/ }, css: '.sk .recap{visibility:hidden!important}' },
  { ten: 'Cuộn xuống thì mất tên khách và số nợ (có thật)', viec: 'cuộn bảng', kho: MAN_THAT, phai: { 'ngu-canh': /mất tên khách, số nợ/ }, css: '.sk.away .top{visibility:hidden}' },

  // ---- Ổn định ----
  { ten: 'Nhiều phiếu thì bảng chuyến tụt xuống (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'bang-dung-yen': /bảng bắt đầu từ \d+px tới \d+px/ }, trangThai: ['kiem-p0', 'kiem-p1', 'kiem-p3', 'kiem-p9', 'kiem-p20'], css: '.month{--pay-row:52px!important}' },
  { ten: 'Thanh bảng dời lên dải tháng, bảng vẫn tụt xuống', viec: 'bố cục', kho: MAN_THAT, phai: { 'bang-dung-yen': /bảng bắt đầu từ \d+px tới \d+px/ }, trangThai: ['kiem-p0', 'kiem-p1', 'kiem-p3', 'kiem-p9', 'kiem-p20'], css: '.month{--pay-row:52px!important}', js: boc('draw', "o => { g(o); const b = document.querySelector('.sk-root .scroller>.bar'); if (b) document.querySelector('.sk-root .strip').append(b); }") },
  { ten: 'Đổi tháng thì cột tiền chạy chỗ khác (có thật)', viec: 'bố cục', kho: MAN_THAT, phai: { 'cot-dung-yen': /mép phải cột Đơn giá lệch \d{2,}px/ }, trangThai: ['đổi tháng'], js: 'steadyCols = planCols;' },
  { ten: 'Ghi phiếu xong cả bảng xê dịch', viec: 'ổn định', kho: MAN_THAT, phai: { 'cot-khi-ghi': /ghi phiếu làm cột .* xê dịch/ }, js: boc('draw', "o => { g(o); if (document.querySelector('.pr0.fresh')) document.querySelector('.sk-root .grid').style.marginLeft = '12px'; }") },
  { ten: 'Tab tới dòng Cộng làm bảng nhảy (có thật)', viec: 'ổn định', kho: MAN_THAT, phai: { 'giu-cho-cuon': /Tab tới nút ở dòng Cộng làm bảng nhảy/ }, css: '.scroller{scroll-padding:74px 0 40px}' },
  { ten: 'Chuyến chưa có giá hiện thành 0', viec: 'ổn định', kho: MAN_THAT, phai: { 'khong-khac-0': /chưa có giá mà vẫn hiện thành tiền/ }, js: boc('draw', "o => { g(o); for (const td of document.querySelectorAll('.sk-root td.c-total')) if (td.innerText.trim() === '—') td.textContent = '0'; }") },
  { ten: 'Mất chữ tạm tính', viec: 'ổn định', kho: MAN_THAT, phai: { 'tam-tinh': /đầu sổ không nói tạm tính/ }, css: '.tt{display:none!important}' },
  { ten: 'Khách trả dư mà ghi nợ âm (có thật)', viec: 'hộp thoại', kho: MAN_THAT, phai: { 'khach-du': /đầu sổ ghi "Còn nợ" kèm số âm/ }, js: boc('P.bal', "C => (C.now < 0 ? g(C).replace('Khách dư', 'Còn nợ hiện tại').replace('class=\"big\">', 'class=\"big\">−') : g(C))") },

  // ---- Bàn phím ----
  { ten: 'Khung gõ nằm lệch khỏi ô đang sửa (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'o-go-dung-cho': /khung gõ ô Số container lệch \d{2}px/ }, css: '.grid td.edit{position:relative!important}' },
  { ten: 'Tab kẹt ở cuối dòng (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'tab-xuoi': /kẹt ở "/, 'tab-nguoc': /kẹt ở "/ }, js: chanPhim('Tab', '.grid td.c-total', 'e.preventDefault();') },
  { ten: 'Esc không ra khỏi bảng (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'esc-ra-bang': /Esc rồi Tab vẫn ở trong bảng/ }, js: chanPhim('Escape', '.grid td') },
  { ten: 'Tab lọt ra sau hộp đang mở (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'tab-trong-hop': /ở ngoài hộp/, 'menu-tab': /Tab ra ngoài mà menu còn mở/ }, js: chanPhim('Tab', '.dr,.dlg,.pp') },
  { ten: 'Đóng hộp xong mất tiêu điểm', viec: 'bàn phím', kho: MAN_THAT, phai: { 'tra-tieu-diem': /không trả tiêu điểm về nút/ }, js: "document.addEventListener('keydown', e => { if (e.key === 'Escape') Promise.resolve().then(() => document.activeElement.blur()); });" },
  { ten: 'Hủy phiếu, xóa chuyến xong tiêu điểm rơi về đầu trang (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'xong-con-cho': /hủy phiếu: tiêu điểm rơi về đầu trang/ }, js: "document.addEventListener('click', e => { if (!e.target.isConnected) document.activeElement.blur(); });" },
  { ten: 'Cuộn bảng làm ô nổi mất tiêu điểm (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'cuon-giu-o-noi': /chữ gõ tiếp bị mất|tiêu điểm rơi ra ngoài/ }, js: "document.addEventListener('scroll', () => { if (rt.pop) place(true); }, true);" },
  { ten: 'Không còn viền tiêu điểm', viec: 'bàn phím', kho: MAN_THAT, phai: { 'vien-tieu-diem': /không có viền/ }, css: '.sk :focus,.sk :focus-visible{outline:none!important;box-shadow:none!important}' },
  { ten: 'Enter sau khi gõ giá không sang ô kế', viec: 'bàn phím', kho: MAN_THAT, phai: { 'nhap-nhanh': /Enter không sang ô thiếu giá kế tiếp/ }, js: chanPhim('Enter', 'td.edit', 'e.preventDefault(); e.target.blur();') },
  { ten: 'Esc bỏ luôn phụ phí đang gõ (có thật)', viec: 'bàn phím', kho: MAN_THAT, phai: { 'giu-nhap-phi': /bấm Esc thì mất luôn, không báo/ }, js: chanPhim('Escape', '.pp', 'e.preventDefault(); closePop();') },
];

/* Đối chứng: thử chính cách chấm. `phai` là phép kiểm bị nhắm, `ra` là câu bộ tự kiểm phải kết luận, `loiChay` là lỗi thực thi lượt chạy phải gặp
   (không khai là không được có). Cái nào ở đây mà bị tính là "bắt được" thì con số "bắt được đủ" ở trên không còn đáng tin: hết giờ chờ hay lỗi
   không liên quan đã được tính công. */
const KHONG_HOI = { 'hoi-trung': /mà không hỏi gì/ };
const DOI_CHUNG = [
  { ten: 'Đổi vô hại: thêm một biến không ai dùng', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'hoi-trung': /./, 'no-truoc-sau': /./, 'bao-toan': /./, 'hoi-gia': /./, 'khong-ghi-doi': /./ }, ra: 'vẫn xanh', js: 'window.khongAiDung = 1;' },
  { ten: 'Lỗi thật ở chỗ khác: giá 0 không hỏi, mà nhắm phép kiểm phiếu trùng', viec: 'phiếu thu', kho: MAN_THAT, phai: KHONG_HOI, ra: 'vẫn xanh', js: boc('commit', "(huong, enter, chac) => g(huong, enter, chac || document.querySelector('.edit input')?.value.trim() === '0')") },
  { ten: 'Lỗi JavaScript không liên quan', viec: 'phiếu thu', kho: MAN_THAT, phai: KHONG_HOI, ra: 'vẫn xanh', loiChay: 'báo lỗi JavaScript: không liên quan', js: "setTimeout(() => { throw new Error('không liên quan'); }, 0);" },
  { ten: 'Nút Ghi phiếu thu không bấm được', viec: 'phiếu thu', kho: MAN_THAT, phai: KHONG_HOI, ra: 'gãy giữa chừng', css: '.sk [data-act=pay]{pointer-events:none!important}' },
  { ten: 'Ngăn phiếu đổi tên lớp, bộ kiểm tìm không ra', viec: 'phiếu thu', kho: MAN_THAT, phai: { 'no-truoc-sau': /không nằm trên cùng một dòng/ }, ra: 'gãy giữa chừng', js: "new MutationObserver(() => document.querySelectorAll('.sk .dr').forEach(e => e.classList.replace('dr', 'dr2'))).observe(document.documentElement, { subtree: true, childList: true });" },
];

module.exports = { CAY, DOI_CHUNG };
