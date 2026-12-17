/* Gói JS Sổ khách. Sinh bởi scripts/build-so-khach-pack.js. */
// @ts-check
/* Định dạng tiền và chuỗi dùng chung cho mọi trang V7 (Tổng quan, Việc cần làm, Công nợ theo tháng, sổ khách, Đòi nợ,
   Chat Zalo, hàng chờ Sheet). Tiền từ API là chuỗi số nguyên VND; mọi phép tính ở đây dùng BigInt, không qua số thực
   (ARCH-03: trang chỉ gọi hàm, không tự cộng trừ tiền). Trang nạp file này trước mọi script khác rồi destructure hàm
   cần dùng; không chép lại helper trong file trang (gom 31/10/2026). */
const CongNoFormat = (() => {
  'use strict';
  const BILLION = 1000000000n;
  const MILLION = 1000000n;

  function toBig(value) {
    if (typeof value === 'bigint') return value;
    if (typeof value !== 'string' || !/^-?[0-9]+$/.test(value)) throw Error('Dữ liệu tiền từ API không hợp lệ.');
    return BigInt(value);
  }

  const abs = value => (value < 0n ? -value : value);
  const sign = value => (value < 0n ? '−' : '');

  // Làm tròn nửa lên |value| / unit tới `digits` chữ số thập phân, bỏ số 0 thừa: "6,42", "11,8", "9".
  function scaled(value, unit, digits) {
    const factor = 10n ** BigInt(digits);
    const rounded = (value * factor * 2n + unit) / (unit * 2n);
    const whole = (rounded / factor).toLocaleString('vi-VN');
    const fraction = (rounded % factor).toString().padStart(digits, '0').replace(/0+$/, '');
    return fraction ? `${whole},${fraction}` : whole;
  }

  /** Số đồng đầy đủ: "21.790.000.000 đ"; số âm dùng dấu trừ "−". */
  function full(value) {
    const amount = toBig(value);
    return `${sign(amount)}${abs(amount).toLocaleString('vi-VN')} đ`;
  }

  /** Rút gọn để đọc nhanh: "63,91 tỷ", "350 triệu", "950.000 đ". `unit` là chữ cho triệu ("triệu" hoặc "tr"). */
  function short(value, unit = 'triệu') {
    const amount = toBig(value);
    const size = abs(amount);
    // 999,95 triệu trở lên làm tròn ra "1.000 triệu" — đọc là tỷ cho tự nhiên.
    if (size >= BILLION - 50000n) return `${sign(amount)}${scaled(size, BILLION, 2)} tỷ`;
    if (size >= MILLION) return `${sign(amount)}${scaled(size, MILLION, 1)} ${unit}`;
    return full(amount);
  }

  /** Cột tiền theo tỷ, luôn 2 số lẻ để mắt so được theo cột: "21,79", "0,97", "0,07". */
  function billions(value) {
    const amount = toBig(value);
    const rounded = (abs(amount) * 200n + BILLION) / (BILLION * 2n);
    return `${sign(amount)}${(rounded / 100n).toLocaleString('vi-VN')},${(rounded % 100n).toString().padStart(2, '0')}`;
  }

  /** Số triệu đồng không kèm đơn vị, cho bảng đã ghi "Đơn vị: triệu đồng" một lần ở tiêu đề (ma trận Công nợ theo tháng):
   *  từ 1 tỷ làm tròn tới triệu "1.250", từ 1 triệu một số lẻ "412,5", dưới 1 triệu hai số lẻ "0,05"; khác 0 mà quá nhỏ
   *  ghi "<0,01" để ô không thành "0"; số âm dùng dấu trừ "−". */
  function millions(value) {
    const amount = toBig(value);
    const size = abs(amount);
    if (size === 0n) return '0';
    const text = scaled(size, MILLION, size >= BILLION ? 0 : size >= MILLION ? 1 : 2);
    return `${sign(amount)}${text === '0' ? '<0,01' : text}`;
  }

  /** Tỉ lệ phần trăm một chữ số thập phân: "34,1%". Tổng không dương thì không có tỉ lệ. */
  function percent(part, total) {
    const whole = toBig(total);
    if (whole <= 0n) return '—';
    const amount = toBig(part);
    return `${sign(amount)}${scaled(abs(amount) * 100n, whole, 1)}%`;
  }

  /** Tỉ lệ dùng cho độ rộng thanh (CSS %), làm tròn 0,1; không âm, tối đa 100. */
  function barWidth(part, total) {
    const whole = toBig(total);
    const amount = toBig(part);
    if (whole <= 0n || amount <= 0n) return 0;
    const perMille = (amount * 2000n + whole) / (whole * 2n);
    return Number(perMille > 1000n ? 1000n : perMille) / 10;
  }

  /** Cộng một danh sách tiền (chuỗi hoặc BigInt). */
  function sum(values) {
    return values.reduce((total, value) => total + toBig(value), 0n);
  }

  /** Bậc màu 1–6 theo số tiền tuyệt đối (200 triệu, 500 triệu, 1 tỷ, 2 tỷ, 4 tỷ) để màu không đổi khi lọc. */
  function heatStep(value) {
    const amount = toBig(value);
    return [200n * MILLION, 500n * MILLION, BILLION, 2n * BILLION, 4n * BILLION].filter(step => amount >= step).length + 1;
  }

  // ---- Chuỗi dùng chung (31/10/2026): trước đó mỗi trang chép một bản esc/fold/nhãn; gom về đây, trang chỉ destructure. ----
  const UNSORTED = 'Chưa phân loại';

  /** Thoát HTML cho chuỗi chèn vào innerHTML (& < > " '); null/undefined thành chuỗi rỗng. */
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  /** Bỏ dấu tiếng Việt và hạ chữ thường, giữ nguyên dấu câu, khoảng trắng và độ dài ("Hoàng" → "hoang", "đ" → "d");
   *  cùng quy tắc với `fold` của web/v7_zalo_chat.py nên tô đúng vị trí khớp trong tin nhắn. */
  const foldText = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

  /** Khóa tìm kiếm (MH-01): như foldText, rồi gộp mọi ký tự ngoài a–z/0–9 thành một khoảng trắng và cắt hai đầu —
   *  gõ "sau rieng bo" khớp "Sầu riêng · bộ". */
  const fold = value => foldText(value).replace(/[^a-z0-9]+/g, ' ').trim();

  /** Khóa so tên khách: như fold nhưng giữ chữ Hán, để "安富" không thành chuỗi rỗng rồi khớp mọi khách. */
  const nameKey = value => foldText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** Hạng khớp của một khách với chữ đang gõ, nhỏ là gần hơn; null là không khớp. Đúng tên, rồi bắt đầu bằng chữ gõ, rồi đầu
   *  một từ, rồi nằm giữa tên, rồi đúng mặt hàng, cuối cùng là đủ mọi từ ở tên cộng mặt hàng. Cùng hạng thì tên ngắn hơn (chữ gõ
   *  chiếm phần lớn hơn của tên) đứng trước. */
  function customerRank(query, names, group = '') {
    const wanted = nameKey(query);
    if (!wanted) return null;
    const keys = names.map(nameKey).filter(Boolean), kind = nameKey(group);
    let best = /** @type {number | null} */ (null);
    for (const key of keys) {
      const at = ` ${key}`.indexOf(` ${wanted}`);
      const step = key === wanted ? 0 : at === 0 ? 1 : at > 0 ? 2 : key.includes(wanted) ? 3 : null;
      if (step !== null) best = Math.min(best ?? Infinity, step * 1000 + Math.min(key.length, 999));
    }
    if (best === null && kind.includes(wanted)) best = 4000;
    if (best === null && wanted.split(' ').every(word => [...keys, kind].some(key => key.includes(word)))) best = 5000;
    return best;
  }

  /** Phương thức vận chuyển: CANG → "cảng", BO → "bộ" (DB chỉ có hai mã này); mã lạ hạ chữ thường, trống → "". */
  const transportText = mode => ({ CANG: 'cảng', 'CẢNG': 'cảng', BO: 'bộ', 'BỘ': 'bộ' })[mode] ?? (mode ? String(mode).toLowerCase() : '');

  /** Nhãn mặt hàng kèm phương thức "Sầu riêng · bộ"; không có phương thức thì chỉ mặt hàng; thiếu mặt hàng → "Chưa phân loại". */
  const commodityText = (commodity, mode) => commodity ? `${commodity}${transportText(mode) ? ` · ${transportText(mode)}` : ''}` : UNSORTED;

  /** Tên sổ khách: `label` server đặt sẵn nếu có; không thì tên Sheet (display_name, rồi name) kèm " · mặt hàng · phương thức" khi sổ có mặt hàng. */
  const customerLabel = row => row.label || `${row.display_name ?? row.name}${row.commodity ? ` · ${commodityText(row.commodity, row.transport_mode)}` : ''}`;

  /** Map String(id) → nhãn duy nhất trong danh sách: sổ trùng nhãn thêm " · sổ <id>". Khóa là chuỗi để tra được từ URL lẫn JSON. */
  function customerLabels(rows) {
    const counts = new Map();
    for (const row of rows) counts.set(customerLabel(row), (counts.get(customerLabel(row)) ?? 0) + 1);
    return new Map(rows.map(row => {
      const label = customerLabel(row);
      return [String(row.id), counts.get(label) > 1 ? `${label} · sổ ${row.id}` : label];
    }));
  }

  // Ba cách ghi tháng đang dùng trên các trang; `iso` là khóa "YYYY-MM" hoặc ngày "YYYY-MM-DD", chỉ đọc 7 ký tự đầu.
  /** Dạng ngắn "7/2026" (sổ khách, Tổng quan). */
  const monthLabel = iso => `${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;
  /** Dạng đầy đủ "Tháng 07/2026" (tab Đòi nợ). */
  const monthTitle = iso => `Tháng ${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  /** Thẻ "T7", kèm năm "T12/2025" khi khác `year` (Công nợ theo tháng). */
  const monthTag = (iso, year) => `T${Number(iso.slice(5, 7))}${Number(iso.slice(0, 4)) === year ? '' : `/${iso.slice(0, 4)}`}`;

  /** Ngày "dd/mm/yyyy" từ ngày ISO "2026-10-22" (phần giờ phía sau, nếu có, bỏ qua; không đổi múi giờ); trống → "";
   *  chuỗi khác giữ nguyên để không mất chữ người dùng đã gõ (audit UX 31/10/2026: một kiểu ngày cho mọi trang). */
  function dateText(value) {
    const text = String(value ?? '').trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(text);
    return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : text;
  }

  /**
   * KHACH-MOI-01: dữ kiện sổ mới từ một dòng của dashboard/debt (tên trường API) và ngày `asOf` (giờ VN); không phải sổ mới
   * hoặc API cũ chưa có trường → null. `flag` 'no_pay' | 'slow' | null; `text` câu cho Tổng quan.
   */
  function newCustomer(item, asOf) {
    if (!item?.is_new || !item.first_trip_day || !asOf) return null;
    const utc = iso => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    const days = iso => Math.round((utc(asOf) - utc(iso)) / 864e5);
    const dm = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    const flag = item.new_flag ?? null;
    const unpaid = item.oldest_unpaid_trip_day ?? null;
    const text = flag === 'no_pay' ? `Chưa trả lần nào · chuyến đầu ${days(item.first_trip_day)} ngày trước`
      : flag === 'slow' && unpaid ? `Chuyến ${dm(unpaid)} chưa trả đủ · ${days(unpaid)} ngày` : `Khách mới · chuyến đầu ${days(item.first_trip_day)} ngày trước`;
    return { flag, text };
  }

  /** Ngày "YYYY-MM-DD" theo giờ Việt Nam của một mốc tính bằng ms (giờ tin Zalo trong bản xuất chat). */
  const vnDay = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

  /** Câu báo không tải được trang theo mẫu "chuyện gì · cần làm gì"; trang đặt kèm nút "Thử lại".
   *  Không bao giờ hiện chữ của trình duyệt ("Failed to fetch") hay mã lỗi (audit UX 31/10/2026). */
  const loadError = what => `Không tải được ${what}. Kiểm tra mạng rồi bấm Thử lại.`;

  /** Đọc ngày trong ô chữ của Sheet, cùng luật với pay_date (web/v7_receipt_queue.py) và sokhach._legacy_pay_date: số ngày Excel
   *  cả ô, ISO ở đầu, dd/mm/yyyy ở đầu hoặc giữa chữ. Trả { day: "dd/mm/yyyy", rest: chữ còn lại, serial: ô là số ngày Excel };
   *  ngày không có thật hoặc không đọc được thì day rỗng và rest là nguyên chữ: không đoán, không mất chữ người gõ. */
  function sheetDate(value) {
    const text = String(value ?? '').trim();
    const pad = number => String(number).padStart(2, '0');
    const read = (year, month, day, rest, serial = false) => {
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return { day: '', rest: text, serial: false };
      return { day: pad(day) + '/' + pad(month) + '/' + year, rest: rest.replace(/\s+/g, ' ').replace(/^[\s\-–:,·]+|[\s\-–:,·]+$/g, ''), serial };
    };
    const whole = /^(\d{5})(?:\.0+)?$/.exec(text);
    if (whole && Number(whole[1]) >= 20000 && Number(whole[1]) <= 80000) {
      const date = new Date(Date.UTC(1899, 11, 30) + Number(whole[1]) * 86400000);
      return read(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), '', true);
    }
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?/.exec(text);
    if (iso) return read(Number(iso[1]), Number(iso[2]), Number(iso[3]), text.slice(iso[0].length));
    const dmy = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/.exec(text);
    if (dmy) return read(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]), text.slice(0, dmy.index) + ' ' + text.slice(dmy.index + dmy[0].length));
    return { day: '', rest: text, serial: false };
  }

  // Tiền tố và đuôi máy ghi vào tham chiếu phiếu (reference, review_reference, NO_DATE_NOTE ở web/; "ngày tượng trưng" ghi tay),
  // cùng chuỗi với get_receipt_book của Bảng thu.
  const MACHINE_PREFIX = /^Sheet( #[^:]*)?(: ?|$)/;
  const SYMBOLIC_TAIL = /( \(ngày tượng trưng\)| · ngày theo cuối tháng khối Sheet)$/;

  /** Tham chiếu phiếu thu để đọc: bỏ tiền tố và mã kỹ thuật, không lặp lại ngày của phiếu, số ngày Excel đổi ra ngày. Phiếu máy đặt ngày
   *  giữ chữ "ngày tượng trưng" vì ngày đó không phải ngày tiền về. Chỉ đổi cách hiện: giá trị lưu giữ nguyên, máy so mã để biết dòng
   *  Sheet đã ghi rồi. Trả { prefix, tail, text: chữ người sửa được, label: chữ lên màn }. */
  function receiptNote(reference, date) {
    const raw = String(reference ?? '');
    const prefix = MACHINE_PREFIX.exec(raw)?.[0] ?? '';
    const tail = SYMBOLIC_TAIL.exec(raw)?.[0] ?? '';
    const text = raw.slice(prefix.length, raw.length - tail.length).trim();
    const read = sheetDate(text);
    // Số 5 chữ số người tự gõ có thể là số ủy nhiệm chi: chỉ coi là ngày khi chữ chép từ Sheet.
    const dated = read.day && (prefix || !read.serial);
    const note = !dated ? text : read.day === dateText(date) ? read.rest : read.serial ? read.day : text;
    return { prefix, tail, text, label: [note, tail ? 'ngày tượng trưng' : ''].filter(Boolean).join(' · ') };
  }

  /** Phiếu không rõ ngày (PHIEU-WEB-01, chủ sổ chốt 4/11/2026): ngày cuối tháng khách trả, không sau hôm nay. `month` dạng
   *  yyyy-mm(-dd), `todayIso` yyyy-mm-dd. Ca thử ở tests/golden/ngay-tuong-trung.json. */
  function symbolicDate(month, todayIso) {
    const match = /^(\d{4})-(0[1-9]|1[0-2])/.exec(String(month ?? ''));
    if (!match || !/^\d{4}-\d\d-\d\d$/.test(String(todayIso ?? ''))) throw new Error('Tháng không hợp lệ.');
    const last = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
    const end = `${match[1]}-${match[2]}-${String(last).padStart(2, '0')}`;
    return end > todayIso ? todayIso : end;
  }
  const SYMBOLIC_MARK = ' (ngày tượng trưng)';
  /** Tham chiếu của phiếu không rõ ngày: chữ người gõ + đuôi " (ngày tượng trưng)" mà Bảng thu, ngày trả thật và receiptNote
   *  nhận ra. Server cắt khoảng trắng hai đầu nên chữ trống phải có chữ đứng trước đuôi, không thì đuôi mất dấu cách và thôi khớp. */
  function symbolicReference(text) {
    const body = String(text ?? '').trim().replace(SYMBOLIC_TAIL, '') || 'Không rõ ngày';
    return body.slice(0, 500 - SYMBOLIC_MARK.length).trimEnd() + SYMBOLIC_MARK;
  }

  /** Giá trị lưu khi người dùng sửa tham chiếu: giữ tiền tố và đuôi của máy quanh chữ mới. Server cắt khoảng trắng cuối nên
   *  "Sheet #mã: " trơ không còn khớp tiền tố máy tìm và dòng Sheet sẽ bị đề nghị ghi lại: xóa hết chữ của phiếu đó thì giữ giá trị cũ. */
  function receiptReference(reference, text) {
    const { prefix, tail } = receiptNote(reference);
    const next = String(text ?? '').trim();
    if (!prefix && !tail) return next;
    if (prefix.includes('#') && !next && !tail) return reference;
    return (prefix ? prefix.replace(/:? ?$/, ': ') : '') + next + tail;
  }

  /** Tin nhắc nợ để dán vào Zalo (NHAC-NO-01) ở tab Đòi nợ: tổng nợ, phần quá hạn,
   *  nợ từng tháng còn lại, số đồng chính xác. `row` là dòng của khách ở Tổng quan (`GET /api/v7/dashboard/debt`). */
  function reminderText(name, row) {
    const lines = [`Kính gửi ${name},`, `Tổng công nợ còn lại: ${full(row.outstanding_vnd)}`, `Trong đó quá hạn: ${full(row.overdue_vnd)}`];
    const months = (row.months ?? []).filter(item => toBig(item.outstanding_vnd) > 0n);
    if (months.length) lines.push('Chi tiết nợ theo tháng:', ...months.map(item => `- ${monthTitle(item.month)}: ${full(item.outstanding_vnd)}`));
    lines.push('Kính nhờ anh/chị sắp xếp thanh toán giúp. Xin cảm ơn!');
    return lines.join('\n');
  }

  /** Tuổi dữ liệu Zalo (ZALO-THU-CHI-01 "Bị chặn"), dùng chung cho trang Thu chi và Chat Zalo để hai trang nói cùng một câu.
   *  `zalo`: nhịp tim máy Zalo của máy chủ ({state, at, identity, quiet_minutes, idle_minutes}); `fallbackAt`: giờ dựng gói khi chưa có máy Zalo báo về;
   *  `stamp(iso)`: định dạng giờ theo trang. Máy im, hoặc từ 5 phút Zalo chưa mở hay đã mở mà máy chưa đọc được tin (`reprobing`;
   *  lúc Zalo vừa mở thì chỉ thoáng qua, 22/11/2026 kẹt hơn 18 giờ ở cỡ màn đăng nhập), thì "lần cuối" kèm một câu cảnh báo: không giả
   *  là đang mới. `idle_minutes`: vẫn nối mà đứng tin lâu bất thường (máy chủ tính, null khi chưa quá ngưỡng). Các trạng thái Zalo chỉ chặn tin Zalo (WeChat đọc kho riêng); máy im thì mọi tin. */
  function zaloFreshness(zalo, fallbackAt, stamp) {
    const beat = zalo ?? {};
    const at = beat.state === 'ok' || beat.state === 'silent' ? beat.at : fallbackAt;
    const long = (beat.quiet_minutes ?? 0) >= 5;
    const closed = beat.identity === 'waiting_for_zalo' && long, unread = beat.identity === 'reprobing' && long;
    const idle = Number.isInteger(beat.idle_minutes);
    const stale = beat.state === 'silent' || closed || unread || idle;
    const label = at ? `Zalo cập nhật ${stale ? 'lần cuối ' : ''}lúc ${stamp(at)}` : 'Zalo: chưa có tin';
    const minutes = Number(beat.quiet_minutes).toLocaleString('vi-VN');
    const warn = beat.state === 'silent' ? 'Máy Zalo không báo về. Tin mới có thể chưa lên.'
      : closed ? `Zalo chưa mở trên máy Zalo (${minutes} phút). Tin Zalo mới chưa lên.`
        : unread ? `Zalo đã mở trên máy Zalo nhưng chưa đọc được tin (${minutes} phút), có thể đang chờ đăng nhập lại. Tin Zalo mới chưa lên.`
          : idle ? `Zalo trên máy Zalo không có tin mới nào ${beat.idle_minutes.toLocaleString('vi-VN')} phút, có thể đang ở màn đăng nhập. Tin Zalo mới có thể chưa lên.` : '';
    return { label, stale, warn };
  }

  /** Đọc số tiền VND người gõ, một luật chung cho mọi ô nhập: chỉ chữ số, hoặc nhóm ngăn nghìn đều (dấu chấm hay phẩy, một loại
      duy nhất, mỗi nhóm đúng 3 chữ số). Không đoán số lẻ ("1,5", "45.000.000,50"), "tr", "k" hay dấu âm: gặp thì trả null để
      trang hỏi lại, không đọc thành số khác 10–100 lần. `space: true` nhận thêm khoảng trắng làm dấu ngăn nghìn; `unit: true`
      nhận thêm hậu tố đ/₫/vnđ/vnd. Trả chuỗi chữ số (người gọi tự chặn số 0 nếu cần) hoặc null. */
  function readVnd(text, { space = false, unit = false } = {}) {
    let value = String(text ?? '').trim();
    if (unit) value = value.replace(/\s*(?:đ|₫|vnđ|vnd)$/iu, '');
    if (/^[0-9]+$/.test(value)) return value;
    const grouped = (space ? /^[1-9][0-9]{0,2}([.,\s])[0-9]{3}(?:\1[0-9]{3})*$/ : /^[1-9][0-9]{0,2}([.,])[0-9]{3}(?:\1[0-9]{3})*$/).exec(value);
    return grouped ? value.replace(/[.,\s]/g, '') : null;
  }

  return { toBig, readVnd, full, short, billions, millions, percent, barWidth, sum, heatStep,
    UNSORTED, esc, foldText, fold, customerRank, transportText, commodityText, customerLabel, customerLabels, monthLabel, monthTitle, monthTag,
    dateText, sheetDate, receiptNote, receiptReference, symbolicDate, symbolicReference, vnDay, loadError, reminderText, newCustomer, zaloFreshness };
})();
if (typeof module !== 'undefined') module.exports = CongNoFormat;
;
/* Đọc và gửi JSON tới API, lỗi luôn là câu tiếng Việt (audit giao diện 23/11/2026, F3).
 *
 * Trước đây mỗi trang tự gọi fetch rồi in `error.message` khi hỏng: mất mạng thì người dùng thấy "Failed to fetch"
 * (Chrome) hay "Load failed" (Safari trên iPhone), proxy trả trang HTML 502 thì thấy "Unexpected token '<' … is not
 * valid JSON". Mục 4.6 của docs/ux-audit-2026-10-31.md cấm đúng điều này: câu lỗi theo mẫu "chuyện gì đã xảy ra · cần
 * làm gì", không bao giờ hiện chuỗi của trình duyệt hay mã lỗi.
 *
 *   CongNoNet.fetchJson(url, { what: 'bảng giá' })          → dữ liệu JSON, hoặc ném Error có câu tiếng Việt
 *   CongNoNet.postJson(url, body, { what: 'quyết định' })    → như trên, gửi POST body JSON
 *   CongNoNet.messageOf(error, 'Không lưu được.')           → câu hiện cho người dùng từ một lỗi bất kỳ
 *   CongNoNet.customers()                                   → thân GET /api/v7/customers, mỗi trang đọc một lần (dùng chung)
 *   CongNoNet.fetchResponse(url, { what, fetcher })         → Response như fetch, chỉ đổi lỗi mạng thành câu tiếng Việt
 *   CongNoNet.readJson(response, what)                      → response.json(), thân hỏng thành câu tiếng Việt
 *   (hai hàm cuối cho chỗ tự xét response.ok với câu riêng của mình)
 *
 * Lỗi ném ra có `code`: 'NETWORK' (không tới được máy chủ, kể cả quá hạn), 'BAD_BODY' (máy chủ trả thứ không đọc được),
 * hoặc mã `error` của API (ví dụ 'STALE_LEDGER'); có `status` khi máy chủ đã trả lời. Lỗi API giữ `message` của máy chủ
 * (đã là tiếng Việt) và `data` là cả thân trả về.
 *
 * Không dùng cho lệnh ghi tiền có khóa chống trùng: các đường đó (so-khach-v7-api.js, viec-can-lam.js, doi-xe-chung.js)
 * phân biệt "chưa rõ đã ghi" với "chưa ghi" và giữ khóa để Thử lại; hàm ở đây chỉ báo lỗi, không biết khóa nào. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CongNoNet = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const OFFLINE = 'mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm lại.';

  // Chuỗi của trình duyệt khi fetch hỏng hoặc bị ngắt (Chrome, Safari, Firefox, Node).
  const BROWSER_TEXT = /Failed to fetch|Load failed|NetworkError|network error|fetch failed|The operation was aborted|signal timed out|signal is aborted/i;

  function fail(message, extra) {
    return Object.assign(Error(message), extra);
  }

  async function fetchResponse(url, options = {}) {
    const { what = 'dữ liệu', fetcher = globalThis.fetch, timeoutMs, ...init } = options;
    if (timeoutMs && !init.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(timeoutMs);
    try {
      return await fetcher(url, { cache: 'no-store', ...init });
    } catch {
      throw fail(`Không tải được ${what}: ${OFFLINE}`, { code: 'NETWORK' });
    }
  }

  // Thân không phải JSON (trang HTML 502 của proxy) là SyntaxError; lỗi khác khi đọc thân là đứt mạng giữa chừng.
  async function readJson(response, what = 'dữ liệu') {
    try {
      return await response.json();
    } catch (error) {
      if (error?.name === 'SyntaxError') {
        throw fail(`Không đọc được ${what} máy chủ trả về. Bấm lại sau ít phút.`, { code: 'BAD_BODY', status: response.status });
      }
      throw fail(`Không tải được ${what}: ${OFFLINE}`, { code: 'NETWORK', status: response.status });
    }
  }

  async function fetchJson(url, options = {}) {
    const what = options.what ?? 'dữ liệu';
    const response = await fetchResponse(url, options);
    let data = null;
    let readable = true;
    try { data = await readJson(response, what); } catch (error) {
      if (error.code === 'NETWORK' || response.ok) throw error;
      readable = false;
    }
    if (!response.ok) {
      if (readable && data && typeof data.message === 'string' && data.message) {
        throw fail(data.message, { code: data.error ?? 'HTTP', status: response.status, data });
      }
      const why = response.status === 401 || response.status === 403
        ? 'tài khoản này chưa được cấp quyền.'
        : response.status >= 500 ? 'máy chủ đang bận hoặc đang khởi động lại. Chờ ít phút rồi bấm lại.' : 'máy chủ từ chối yêu cầu.';
      throw fail(`Không tải được ${what}: ${why}`, { code: readable && data?.error ? data.error : 'HTTP', status: response.status, data });
    }
    return data;
  }

  function postJson(url, body, options = {}) {
    const { headers, ...rest } = options;
    return fetchJson(url, { ...rest, method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  }

  // Câu cho người dùng từ một lỗi bất kỳ: lỗi đã qua fetchJson giữ nguyên; lỗi gốc của trình duyệt (TypeError của fetch,
  // SyntaxError của response.json(), AbortError) đổi thành câu mất kết nối; lỗi khác giữ câu của nó hoặc lấy `fallback`.
  function messageOf(error, fallback = 'Có lỗi, chưa làm được. Bấm lại.') {
    if (!error) return fallback;
    // Mã chữ là lỗi đã qua module này hoặc lỗi API; DOMException (AbortError) cũng có `code` nhưng là số.
    if (typeof error.code === 'string') return error.message || fallback;
    const text = String(error.message ?? '');
    if (error.name === 'SyntaxError' || /is not valid JSON|Unexpected (token|end of JSON)|JSON\.parse/i.test(text)) {
      return 'Máy chủ trả về dữ liệu không đọc được. Bấm lại sau ít phút.';
    }
    if (error.name === 'AbortError' || error.name === 'TimeoutError' || (error.name === 'TypeError' && !text) || BROWSER_TEXT.test(text)) {
      return `Không làm được: ${OFFLINE}`;
    }
    return text || fallback;
  }

  // Danh sách khách: trước 23/11/2026 mỗi trang gọi /api/v7/customers 2–4 lần lúc mở (menu, presence, sổ; Máy chạy bốn lần,
  // audit giao diện F7). Các phần cùng trang dùng chung một lần đọc: lời gọi đang chạy hoặc kết quả chưa quá 60 giây thì trả lại
  // đúng promise đó; lỗi thì bỏ để lần sau đọc lại. `fresh: true` khi vừa đổi danh sách (gán mặt hàng, tạo sổ).
  let customersCache = null;
  function customers({ fresh = false, fetcher } = {}) {
    const now = Date.now();
    if (!fresh && customersCache && now - customersCache.at < 60_000) return customersCache.promise;
    // Sổ khách bắt đầu đọc từ head; vẫn qua cùng đường kiểm HTTP/JSON và chỉ dùng phản hồi một lần.
    const early = globalThis.SoKhachV7Prefetch;
    let prefetched = null;
    if (!fetcher && early?.customers) {
      if (!fresh && now - early.startedAt < 60_000) prefetched = early.customers;
      early.customers = null;
    }
    const promise = fetchJson('/api/v7/customers', { what: 'danh sách khách', fetcher: prefetched ? () => prefetched : fetcher });
    customersCache = { at: now, promise };
    promise.catch(() => { if (customersCache?.promise === promise) customersCache = null; });
    return promise;
  }

  return { fetchJson, postJson, fetchResponse, readJson, messageOf, customers };
});
;
/* Báo tab đang chạy giao diện cũ (BAN-MOI-01, specs/v7-ban-moi.md).
 * Máy chủ gắn mã bản giao diện vào <html data-ban="…"> lúc trả trang và vào header X-Ban-Web của mọi phản hồi
 * (web/v7_ban_web.py). File này bọc fetch: phản hồi nào mang mã khác mã của trang, tức đã có lượt deploy đổi giao diện sau
 * khi tab mở, thì hiện băng nhỏ ở góc dưới bên trái kèm nút "Tải lại trang". Trang có nhịp gửi "ai đang xem" 10 giây một
 * lần nên băng hiện trong vòng chừng ấy; trang không có nhịp đó thì hiện ở lần gọi máy chủ kế tiếp.
 * Không tự tải lại (mất chữ đang gõ), không lấy tiêu điểm. Bấm × thì ẩn tới khi có bản mới nữa.
 * Trang không có data-ban (bản thử, file tĩnh, máy chủ cũ) thì file không làm gì.
 * Nạp ngay sau cong-no-net.js, trước script của trang, để mọi lần gọi sau đó đều đi qua bản bọc. */
(() => {
  'use strict';
  const page = typeof document === 'object' ? document.documentElement?.dataset?.ban : '';
  const original = globalThis.fetch;
  if (!page || typeof original !== 'function') return;
  const HEADER = 'X-Ban-Web';
  // Mũi tên vòng theo bộ Lucide "refresh-cw" và dấu ×, giấy phép ISC.
  const svg = paths => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICON = svg('<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>');
  let bar = null, closed = '';

  function show(server) {
    if (!document.body) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'ban-moi';
      bar.setAttribute('role', 'status');
      bar.innerHTML = `<span class="ban-moi-icon">${ICON}</span>`
        + '<p class="ban-moi-text">Web vừa có bản mới. Lưu việc đang làm rồi tải lại trang.</p>'
        + '<button type="button" class="ban-moi-tai">Tải lại trang</button>'
        + `<button type="button" class="ban-moi-dong" aria-label="Để sau" title="Để sau">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
      bar.querySelector('.ban-moi-tai').addEventListener('click', () => location.reload());
      bar.querySelector('.ban-moi-dong').addEventListener('click', () => { closed = bar.dataset.server; bar.hidden = true; });
      document.body.append(bar);
    }
    bar.dataset.server = server;
    bar.hidden = false;
  }

  function check(response) {
    const server = response?.headers?.get?.(HEADER);
    if (!server || server === page || server === closed) return;
    show(server);
  }

  globalThis.fetch = function fetch(...args) {
    return original.apply(globalThis, args).then(response => {
      try { check(response); } catch { /* chỉ là báo, không làm hỏng lời gọi */ }
      return response;
    });
  };
})();
;
/* Thông báo nổi dùng chung (THONG-BAO-01, specs/v7-thong-bao.md): thay băng vàng ở đầu sổ.
 * Một thông báo một lúc, góc dưới bên trái vùng trang, nằm ngoài #app nên vẽ lại sổ không làm nó nháy hay mất.
 * Loại theo câu: "Đã …" không kèm lưu ý → xong, tự tắt sau 5–12 giây theo độ dài (rê chuột hoặc tab vào thì dừng đếm);
 * "Đã …" kèm lưu ý (chưa, không tải được, trùng, chờ kiểm…) → cần xem; câu "Không … được", "Chưa rõ …" → lỗi; câu khác
 * (bị chặn, sổ vừa đổi) → cần xem. Cần xem và lỗi giữ tới khi bấm × hoặc Esc. Không lấy tiêu điểm khi hiện để không cắt ngang ô đang gõ.
 * Chữ nằm ở .live-notice (giữ tên cũ cho test và trình đọc màn hình); tắt chỉ ẩn, chữ còn tới lần báo sau.
 * COT-PHU-PHI-02 (4/12/2026): show(text, { action: { label, run }, onHide }) thêm một nút việc (Hoàn tác) trước nút ×; bấm nút
 * thì tắt rồi chạy run. onHide chạy một lần khi thông báo này tắt (hết giờ, ×, Esc, nút việc, hay bị câu khác thay). */
(() => {
  'use strict';
  const ERROR = /^(Không|Chưa rõ|Lỗi)|không (lưu|tải|ghi|duyệt|đọc|giữ|đính|tách)[^.]* được|không hợp lệ/i;
  const CAVEAT = /chưa|không (lưu|tải|ghi|duyệt|đọc|giữ|đính|tách)|trùng|chờ kiểm|tải lại|lệch|thiếu/i;
  const kindOf = text => /^Đã\s/.test(text) ? (CAVEAT.test(text) ? 'warn' : 'ok') : ERROR.test(text) ? 'error' : 'warn';
  const ICONS = {
    ok: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="m8 12.5 2.7 2.7L16.2 9.6"/>',
    warn: '<path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
    error: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  };
  const svg = paths => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  let host = null, box = null, timer = 0, left = 0, started = 0, paused = false, action = null, onHide = null;

  function build() {
    if (host || typeof document.createElement !== 'function' || !document.body) return host;
    host = document.createElement('div');
    host.className = 'cn-toast-host';
    host.setAttribute('aria-live', 'polite');
    host.hidden = true;
    host.innerHTML = '<div class="cn-toast" role="status"><span class="cn-toast-icon"></span><p class="cn-toast-text live-notice"></p>'
      + '<button type="button" class="cn-toast-action" hidden></button>'
      + `<button type="button" class="cn-toast-close" aria-label="Đóng thông báo" title="Đóng">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`
      + '<span class="cn-toast-timer" aria-hidden="true"></span></div>';
    document.body.append(host);
    box = host.firstElementChild;
    box.querySelector('.cn-toast-close').addEventListener('click', hide);
    box.querySelector('.cn-toast-action').addEventListener('click', () => { const run = action; hide(); run?.(); });
    box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); hide(); } });
    box.addEventListener('mouseenter', pause);
    box.addEventListener('mouseleave', resume);
    box.addEventListener('focusin', pause);
    box.addEventListener('focusout', event => { if (!box.contains(event.relatedTarget)) resume(); });
    return host;
  }
  function count(ms) {
    clearTimeout(timer);
    left = ms; started = Date.now();
    timer = setTimeout(hide, ms);
  }
  function pause() {
    if (paused || !left) return;
    paused = true;
    clearTimeout(timer);
    left = Math.max(1500, left - (Date.now() - started));
    box.classList.add('paused');
  }
  function resume() {
    if (!paused) return;
    paused = false;
    box.classList.remove('paused');
    count(left);
  }
  // Hiện một câu (thay câu đang hiện). Câu trống thì tắt.
  function show(text, options = {}) {
    const value = String(text ?? '').trim();
    if (!value) { hide(); return; }
    if (!build()) return;
    const kind = options.kind || kindOf(value);
    clearTimeout(timer);
    left = 0; paused = false;
    ended();
    action = typeof options.action?.run === 'function' ? options.action.run : null;
    onHide = typeof options.onHide === 'function' ? options.onHide : null;
    const button = box.querySelector('.cn-toast-action');
    button.hidden = !action;
    button.textContent = action ? String(options.action.label ?? 'Hoàn tác') : '';
    box.className = `cn-toast is-${kind}`;
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    box.querySelector('.cn-toast-icon').innerHTML = svg(ICONS[kind]);
    box.querySelector('.live-notice').textContent = value;
    // Hiện lại từ đầu để hiệu ứng vào và thanh đếm chạy lại cả khi câu mới giống câu cũ.
    host.hidden = false;
    box.classList.remove('entering');
    void box.offsetWidth;
    box.classList.add('entering');
    if (kind === 'ok') {
      // Có nút việc thì để lâu hơn (ít nhất 10 giây) cho người kịp bấm Hoàn tác.
      const ms = Math.min(12000, Math.max(action ? 10000 : 5000, 3000 + value.length * 60));
      box.style.setProperty('--cn-toast-ms', `${ms}ms`);
      count(ms);
    }
  }
  // Báo cho người gọi của thông báo đang hiện (một lần) rằng nó đã tắt hoặc bị thay.
  function ended() {
    const done = onHide;
    onHide = null; action = null;
    done?.();
  }
  function hide() {
    clearTimeout(timer);
    left = 0; paused = false;
    if (host) host.hidden = true;
    ended();
  }
  window.CongNoThongBao = { show, hide, kindOf };
})();
;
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
;
/* Hộp thoại tự viết thành hộp chặn thật: khi có phần tử [aria-modal="true"] đang hiện, phần còn lại của trang là `inert`
 * (audit giao diện 23/11/2026, F4).
 *
 * Trước đây các hộp của Sổ khách (debit note, hỏi lại phụ phí, cài đặt phụ phí, bảng giá, cấn trừ, khung chi tiết trên điện
 * thoại) khai aria-modal nhưng không bẫy tiêu điểm: Tab đi xuyên xuống sổ phía sau lớp nền mờ, Enter bấm được một nút người
 * dùng không thấy. Sửa từng hộp sang <dialog>.showModal() phải viết lại cả cách vẽ và đóng của sáu hộp; module này làm một
 * việc chung: theo dõi DOM, thấy hộp chặn nào đang hiện thì đặt `inert` cho mọi phần tử anh em trên đường từ hộp đó lên
 * <body>, hộp đóng thì gỡ đúng những chỗ mình đã đặt. Esc và trả tiêu điểm vẫn do từng hộp lo như trước.
 *
 * Lớp nền mờ (phần tử anh em không có gì bấm hay focus được, ví dụ .ph-veil, .dx-mask) không bị `inert`: bấm nền vẫn đóng
 * hộp. Hộp nằm trong phần tử bị `hidden` không tính là đang hiện. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;

  const MARK = 'data-modal-inert';
  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"],iframe';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'META']);

  const shown = element => element.isConnected && !element.closest('[hidden]');
  const interactive = element => element.matches(FOCUSABLE) || Boolean(element.querySelector(FOCUSABLE));

  function sync() {
    const open = [...document.querySelectorAll('[aria-modal="true"]')].filter(shown);
    const top = open.at(-1) ?? null;
    const want = new Set();
    for (let node = top; node && node !== document.body && node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || SKIP.has(sibling.tagName) || !interactive(sibling)) continue;
        want.add(sibling);
      }
    }
    for (const element of document.querySelectorAll(`[${MARK}]`)) {
      if (want.has(element)) continue;
      element.inert = false;
      element.removeAttribute(MARK);
    }
    for (const element of want) {
      if (element.inert) continue;   // trang đã tự đặt inert: không đánh dấu để khỏi gỡ nhầm
      element.inert = true;
      element.setAttribute(MARK, '');
    }
  }

  // Hộp đóng (hidden = true) rồi trang gọi ngay opener.focus() trong cùng lượt: lúc đó MutationObserver chưa chạy nên opener vẫn
  // inert và focus() không có tác dụng. Phần tử nằm trong vùng mình đã inert mà được gọi focus() thì đồng bộ ngay trước.
  if (typeof HTMLElement !== 'undefined') {
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...args) {
      if (this.closest?.(`[${MARK}]`)) sync();
      return focus.apply(this, args);
    };
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sync(); });
  };
  const start = () => {
    new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'aria-modal'] });
    sync();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
  globalThis.CongNoModal = { sync };
})();
;
/* Ô chú thích khi rê chuột hoặc focus bàn phím, dùng chung cho Tổng quan, Bảng thu, Sổ khách (gom từ dashboard-v7.js 4/11/2026): phần tử có
   data-tip nằm trong `scope`, dòng đầu đậm, các dòng sau là chi tiết; data-tip-side="below" để không che phần phía trên, data-tip-align="end" để mép phải thẳng mép phải phần tử. Trang đặt sẵn <div class="tip" id="tip" role="tooltip" hidden></div>. */
globalThis.DataTip = (() => {
  'use strict';
  function mount(scope) {
    const tip = document.getElementById('tip');
    const hide = () => { tip.hidden = true; };
    function show(el) {
      if (el.disabled || !el.dataset.tip) return hide();
      tip.replaceChildren(...el.dataset.tip.split('\n').map((line, index) => {
        const node = document.createElement(index === 0 ? 'b' : 'span');
        node.textContent = line;
        return node;
      }));
      tip.hidden = false;
      const box = el.getBoundingClientRect();
      const start = el.dataset.tipAlign === 'end' ? box.right - tip.offsetWidth : box.left + box.width / 2 - tip.offsetWidth / 2;
      const left = Math.min(Math.max(8, start), innerWidth - tip.offsetWidth - 8);
      const above = box.top - tip.offsetHeight - 8;
      tip.style.left = `${left}px`;
      tip.style.top = `${above > 8 && el.dataset.tipSide !== 'below' ? above : box.bottom + 8}px`;
    }
    const tipOf = target => target.closest?.(`${scope} [data-tip]`);
    document.addEventListener('pointerover', event => { const el = tipOf(event.target); if (el) show(el); else hide(); });
    document.addEventListener('focusin', event => { const el = tipOf(event.target); if (el) show(el); else hide(); });
    document.addEventListener('focusout', hide);
    addEventListener('scroll', hide, { passive: true });
  }
  return { mount };
})();
;
/* Tìm chuyến theo số cont trong ô Tìm khách (TIM-CONT-01, 28/11/2026). Dùng chung cho menu trái (app-nav.js) và hộp đổi khách
 * của Sổ khách (so-khach-v7-api.js): gõ chuỗi có chữ số, 4–20 ký tự sau khi bỏ khoảng trắng, thì sau 250 ms ngừng gõ hỏi
 * GET /api/v7/containers/find (chuyến web và dòng chuyến sổ gốc của mọi sổ, khớp một phần). Mỗi kết quả mở Sổ khách đúng tháng
 * nợ, tô dòng có số cont đó (?cont=, so-khach-v7-loc-ui.js). Chỉ đọc; không lưu gì trên máy. */
globalThis.TimCont = (() => {
  'use strict';
  const F = CongNoFormat;
  const squash = raw => String(raw ?? '').replace(/\s/g, '');
  // Tên khách hiếm khi có chữ số, số cont luôn có: chỉ chuỗi có số mới hỏi máy chủ, gõ tên thì không tốn lượt gọi.
  const wants = raw => { const key = squash(raw); return key.length >= 4 && key.length <= 20 && /\d/.test(key); };
  const href = item => `/so-khach-v7-live.html?customer=${encodeURIComponent(item.customer_id)}`
    + `&month=${encodeURIComponent(String(item.debt_month ?? '').slice(0, 7))}&cont=${encodeURIComponent(squash(item.container))}`;
  const when = item => (item.date ? F.dateText(item.date) : `T${F.monthLabel(item.debt_month)}`);
  const NOTE = { pending: 'chờ kiểm', legacy: 'sổ gốc' };

  // Hỏi máy chủ cho chuỗi đang gõ; onState nhận { query, loading } rồi { query, body } hoặc { query, error }; chuỗi không giống
  // số cont thì nhận null ngay. Lượt cũ về muộn hơn lượt mới thì bỏ.
  function searcher(onState) {
    let turn = 0, timer = null;
    return raw => {
      clearTimeout(timer);
      const mine = ++turn;
      const query = String(raw ?? '').trim();
      if (!wants(query)) { onState(null); return; }
      onState({ query, loading: true });
      timer = setTimeout(async () => {
        try {
          const body = await CongNoNet.fetchJson(`/api/v7/containers/find?q=${encodeURIComponent(query)}`, { what: 'kết quả tìm số cont' });
          if (mine === turn) onState({ query, body });
        } catch (error) {
          if (mine === turn) onState({ query, error: CongNoNet.messageOf(error, 'Không tìm được số cont.') });
        }
      }, 250);
    };
  }

  // Khối "Số cont" của danh sách: tiêu đề rồi mỗi chuyến một link "SỐ CONT · khách · ngày"; names: Map id → tên sổ.
  function html(state, names, headClass) {
    if (!state) return '';
    const head = text => `<div class="${headClass}" role="presentation">${F.esc(text)}</div>`;
    if (state.loading) return head('Số cont · đang tìm…');
    if (state.error) return head(state.error);
    const items = state.body?.items ?? [];
    if (!items.length) return head(`Không có chuyến nào có số cont “${state.query}”`);
    const rows = items.map(item => {
      const name = names.get(String(item.customer_id)) ?? `Sổ ${item.customer_id}`;
      const route = [item.origin, item.destination].filter(Boolean).join(' → ');
      const note = NOTE[item.source] ? ` · ${NOTE[item.source]}` : '';
      return `<a role="option" class="cont-hit" href="${F.esc(href(item))}"${route ? ` title="${F.esc(route)}"` : ''}>`
        + `<b>${F.esc(item.container)}</b> · ${F.esc(name)} · ${F.esc(when(item))}${F.esc(note)}</a>`;
    });
    return head(`Số cont (${items.length}${state.body.more ? '+' : ''})`) + rows.join('')
      + (state.body.more ? head('Còn nữa · gõ thêm số để lọc') : '');
  }

  return { wants, href, searcher, html };
})();
;
/* Menu trái dùng chung (3/11/2026): mọi trang đặt <aside class="app-nav" data-active="…"></aside> rồi nạp file này trước
 * script của trang. File vẽ nút ☰ (chỉ hiện ở điện thoại, app-nav.css), ô Tìm kiếm (khách, mặt hàng, số cont), các mục điều hướng và số "sổ còn việc" trên mục Quản trị — cùng cách đếm
 * với trang Việc cần làm (InboxTable.books: việc từ Sheet + chuyến thiếu giá, chờ kiểm, số dư đầu, sổ chưa gán mặt hàng).
 * Trang đã có số liệu thì báo qua AppNav.setCustomers / AppNav.setTodoCount (data-count="page") để khỏi đọc API hai lần;
 * trang khác thì file tự đọc. Không ghi gì lên server; chỉ lưu số đếm gần nhất trên máy (localStorage) và bản số liệu Việc cần
 * làm gần nhất trong tab (sessionStorage, đóng tab là hết) để bấm sang trang đó thấy bảng ngay.
 * QUYEN-02: mục Quản trị và dải thẻ (xem ADMIN_TABS).
 * QUYEN-01 (20/11/2026): máy chủ gắn data-role="user" vào <html> cho login không phải quản lý; khi đó menu chỉ còn các
 * trang làm sổ, không có số Việc cần làm, và mọi link tới trang quản lý trên trang (cả menu viết sẵn của Sổ khách) bị bỏ. */
globalThis.AppNav = (() => {
  'use strict';
  // cong-no-format.js khai báo CongNoFormat bằng const ở tầm script: dùng tên trực tiếp, không có trên globalThis.
  const F = CongNoFormat;
  const svg = paths => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
  // Chỉ máy chủ quyết vai trò; thiếu thuộc tính là quản lý (dev, test, bản cài chưa đặt danh sách quản lý).
  const isAdmin = () => document.documentElement.dataset.role !== 'user';
  const ADMIN_PAGES = ['/viec-can-lam.html', '/may-chay.html', '/doi-xe.html', '/doi-xe-bang-ke.html', '/thong-tin-cty.html',
    '/nhat-ky-cong-viec.html', '/theo-doi-viec.html', '/nguoi-dung.html', '/thu-chi.html', '/doi-no.html', '/sheet-trip-queue.html', '/khach.html',
    '/loai-phu-phi.html', '/bot-zalo.html'];
  // Bánh răng (25/11/2026, nét theo bộ Lucide, giấy phép ISC): hình mặt trời cũ khó nhận ra là Quản trị.
  const ICON_QUAN_TRI = '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle>';
  const ICON_LICH_SU = '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path>';
  const ICON_GIA = '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"></path><circle cx="7.5" cy="7.5" r="1"></circle>';
  const ICON_HOI_DAP = '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path>';
  // QUYEN-02 (20/11/2026): các trang làm sổ cho mọi người (năm trang, thêm Lịch sử ghi sổ từ 4/12/2026, Hỏi đáp từ 6/12/2026, Chưa giá từ 18/12/2026); quản lý có thêm một mục Quản trị (vào thẳng Việc cần làm, mang số
  // "sổ còn việc"), các màn quản lý chuyển nhau bằng dải thẻ ở đầu trang.
  // MENU-NHAN-NGAN-01 (11/12/2026): nhãn trên dải một dòng; tên đủ của trang ở phần tử thứ năm, hiện khi rê chuột (title).
  const PAGES = [
    ['tong-quan', '/dashboard-v7.html', 'Tổng quan', '<rect x="4" y="4" width="7" height="7" rx="1"></rect><rect x="13" y="4" width="7" height="7" rx="1"></rect><rect x="4" y="13" width="7" height="7" rx="1"></rect><rect x="13" y="13" width="7" height="7" rx="1"></rect>'],
    ['theo-thang', '/cong-no-theo-thang.html', 'Nợ tháng', '<rect x="4" y="5" width="16" height="15" rx="2"></rect><path d="M4 10h16M9 3v4M15 3v4"></path>', 'Công nợ theo tháng'],
    ['so-khach', '/so-khach-v7-live.html', 'Sổ khách', '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"></path><path d="M5 17a3 3 0 0 1 3-3h11"></path>'],
    // CHUA-GIA-01 (18/12/2026): gõ giá mọi sổ ở một chỗ, cho mọi người. Nhãn giá theo bộ Lucide "tag" (giấy phép ISC).
    ['chua-gia', '/chua-gia.html', 'Chưa giá', ICON_GIA],
    ['bang-thu', '/bang-thu.html', 'Bảng thu', '<rect x="3" y="6" width="18" height="12" rx="2"></rect><circle cx="12" cy="12" r="2.5"></circle><path d="M6.5 9.5v.01M17.5 14.5v.01"></path>'],
    ['bao-cao-thang', '/bao-cao-thang.html', 'Báo cáo', '<path d="M5 3h10l4 4v14H5z"></path><path d="M15 3v4h4M8 17v-3M12 17v-6M16 17v-4"></path>', 'Báo cáo tháng'],
    // LICH-SU-GHI-SO-01 (4/12/2026): mọi lần ghi vào sổ theo ngày, cho mọi người; trước là tab Đã làm trong Việc cần làm (chỉ quản lý).
    // Đồng hồ quay ngược theo bộ Lucide "history" (giấy phép ISC).
    ['lich-su-ghi-so', '/lich-su-ghi-so.html', 'Lịch sử', ICON_LICH_SU],
    // HOI-MAN-01 mục 3 (6/12/2026, người dùng chốt "thêm vào menu"): trang Hỏi đáp, mọi login; từ 17/12/2026 là lối vào duy nhất (bỏ khung chat nổi, AUDIT-UX-1217).
    // Bong bóng chat theo bộ Lucide "message-circle" (giấy phép ISC).
    ['hoi-dap', '/hoi-dap.html', 'Hỏi đáp', ICON_HOI_DAP],
    ...(isAdmin() ? [['quan-tri', '/viec-can-lam.html', 'Quản trị', ICON_QUAN_TRI]] : []),
  ];
  const ADMIN_TABS = [
    ['viec-can-lam', '/viec-can-lam.html', 'Việc cần làm'], ['may-chay', '/may-chay.html', 'Máy chạy'], ['doi-xe', '/doi-xe.html', 'Đội xe'],
    ['thong-tin-cty', '/thong-tin-cty.html', 'Thông tin cty'], ['thu-chi', '/thu-chi.html', 'Thu chi'],
    // THEO-DOI-01/02: hôm nay đã làm gì, việc đang làm, cần sếp quyết; Nhật ký là tab Lịch sử của màn này từ 4/12/2026
    ['theo-doi', '/theo-doi-viec.html', 'Theo dõi việc'], ['nguoi-dung', '/nguoi-dung.html', 'Người dùng'],
    ['khach', '/khach.html', 'Khách'],   // KHACH-WEB-01: tạo sổ, gán tên chủ hàng booking
    ['loai-phu-phi', '/loai-phu-phi.html', 'Loại phụ phí'],   // COT-PHU-PHI-02: danh mục phụ phí, lịch sử bộ cột chung
    ['bot-zalo', '/bot-zalo.html', 'Bot Zalo'],   // ZALO-BOT-01: tình trạng bot, tin đi qua bot, nhắn qua nick phụ
  ];
  const UNDER_ADMIN = new Set(ADMIN_TABS.map(([id]) => id));   // trang ẩn (Đòi nợ, Chuyến từ Sheet) không sáng mục nào
  const ledgerHref = id => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}`;
  const root = document.querySelector('aside.app-nav');
  let customers = null, loadingCustomers = null;

  // Quản trị mang lớp nav-admin để xuống đáy dải menu (app-nav.css), tách khỏi các trang làm sổ.
  const navClass = (id, active) => {
    const names = [id === active && 'active', id === 'quan-tri' && 'nav-admin'].filter(Boolean);
    return (names.length ? ` class="${names.join(' ')}"` : '') + (id === active ? ' aria-current="page"' : '');
  };

  function mount() {
    const active = UNDER_ADMIN.has(root.dataset.active) ? 'quan-tri' : root.dataset.active;
    root.innerHTML = `<button type="button" id="nav-toggle" aria-label="Mở menu" aria-expanded="false">${svg('<path d="M4 6h16M4 12h16M4 18h16"></path>')}</button>`
      + `<label class="search">${svg('<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4.5 4.5"></path>')}<span class="search-label">Tìm kiếm</span>`
      + '<input id="customer-search" type="search" aria-label="Tìm khách, mặt hàng hoặc số cont" placeholder="Khách, mặt hàng, số cont" autocomplete="off">'
      + '<div id="customer-results" role="listbox" hidden></div></label>'
      + `<nav aria-label="Điều hướng chính">${PAGES.map(([id, href, label, paths, full]) => `<a${navClass(id, active)} href="${href}"${full ? ` title="${full}"` : ''}>`
        + `${svg(paths)}${label}${id === 'quan-tri' ? '<span class="badge" id="todo-badge" data-todo-badge hidden></span>' : ''}</a>`).join('')}</nav>`;
    mountTabs(root.dataset.active);
    root.querySelector('#nav-toggle').addEventListener('click', event => {
      const expanded = event.currentTarget.getAttribute('aria-expanded') !== 'true';
      event.currentTarget.setAttribute('aria-expanded', String(expanded));
      event.currentTarget.setAttribute('aria-label', expanded ? 'Thu gọn menu' : 'Mở menu');
      root.classList.toggle('menu-open', expanded);
    });
    // Điện thoại: phần trang tối cạnh menu là ::after của dải menu, nên chạm vào đó tính là chạm đúng dải (root).
    root.addEventListener('click', event => {
      if (event.target === root && event.clientX > 240 && root.classList.contains('menu-open')) root.querySelector('#nav-toggle').click();
    });
    setupSearch();
  }

  // QUYEN-02: dải thẻ Quản trị ngay trước <main>, ngoài thanh đầu trang của từng màn (trang tự vẽ lại thanh đó).
  function mountTabs(current) {
    const main = document.querySelector('main');
    if (!isAdmin() || !UNDER_ADMIN.has(current) || !main || document.querySelector('.admin-tabs')) return;
    const tabs = document.createElement('nav');
    tabs.className = 'admin-tabs';
    tabs.setAttribute('aria-label', 'Quản trị');
    tabs.innerHTML = ADMIN_TABS.map(([id, href, label]) => `<a href="${href}"${id === current ? ' class="active" aria-current="page"' : ''}>${label}`
      + `${id === 'viec-can-lam' ? '<span class="tab-badge" data-todo-badge hidden></span>' : ''}</a>`).join('');
    main.before(tabs);
  }

  // Ô tìm khách: tên Sheet, tên hiển thị, nhãn, mặt hàng, tên gọi khác; bỏ dấu (MH-01), chữ Hán so nguyên chữ.
  // TIM-CONT-01: chuỗi có chữ số thì thêm khối "Số cont" bên dưới (tim-cont.js), mỗi chuyến mở sổ đúng tháng, tô dòng.
  function setupSearch() {
    const input = root.querySelector('#customer-search');
    const results = root.querySelector('#customer-results');
    let cont = null;
    const draw = () => {
      const raw = input.value.trim();
      if (!raw) { results.hidden = true; return; }
      const labels = customers ? F.customerLabels(customers) : new Map();
      const ranked = (customers ?? []).map(item => ({ item, rank: F.customerRank(raw, [item.name, item.display_name, labels.get(String(item.id)),
        ...(item.aliases ?? [])], F.commodityText(item.commodity, item.transport_mode)) })).filter(row => row.rank !== null).sort((a, b) => a.rank - b.rank);
      const found = ranked.slice(0, 20).map(row => row.item);
      const contPart = cont?.query === raw ? globalThis.TimCont.html(cont, labels, 'search-head') : '';
      // Dòng đầu tô sẵn là dòng Enter sẽ mở.
      results.innerHTML = found.map((item, index) => {
        const label = labels.get(String(item.id)), kind = ` · ${F.commodityText(item.commodity, item.transport_mode)}`;
        const text = kind.length > 3 && label.endsWith(kind) ? `<span>${F.esc(label.slice(0, -kind.length))}</span> <small>${F.esc(kind.slice(3))}</small>` : `<span>${F.esc(label)}</span>`;
        return `<a role="option"${index ? '' : ' class="is-first"'} href="${ledgerHref(item.id)}">${text}</a>`;
      }).join('') + (customers && !found.length ? '<p class="search-none">Không tìm thấy khách</p>' : '')
        + (ranked.length > found.length ? `<p class="search-none">+${ranked.length - found.length} khách</p>` : '') + contPart;
      results.hidden = !results.innerHTML;
    };
    const findCont = globalThis.TimCont ? globalThis.TimCont.searcher(state => { cont = state; draw(); }) : () => {};
    const ready = () => {
      if (customers || loadingCustomers) return loadingCustomers;
      loadingCustomers = CongNoNet.customers()
        .then(body => { customers ??= body.customers ?? []; draw(); }).catch(() => { loadingCustomers = null; });
      return loadingCustomers;
    };
    input.addEventListener('focus', () => { ready(); draw(); });
    input.addEventListener('input', () => { ready(); findCont(input.value); draw(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { results.hidden = true; input.blur(); return; }
      if (event.key === 'ArrowDown' && !results.hidden) { event.preventDefault(); results.querySelector('a')?.focus(); }
      if (event.key === 'Enter' && !event.isComposing && !results.hidden) results.querySelector('a')?.click();
    });
    results.addEventListener('keydown', event => {
      if (event.key === 'Escape') { results.hidden = true; input.focus(); }
      // Chỉ đi qua các link: dòng tiêu đề "Số cont" nằm giữa không nhận tiêu điểm.
      const links = [...results.querySelectorAll('a')], at = links.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') { event.preventDefault(); links[at + 1]?.focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); (links[at - 1] ?? input).focus(); }
    });
    document.addEventListener('click', event => { if (!event.target.closest('.app-nav .search')) results.hidden = true; });
  }

  function setCustomers(list) {
    if (!Array.isArray(list)) return;
    customers = list;
  }

  // Số vừa đếm được lưu trên máy để trang không tự đếm (Sổ khách không gọi thêm API) vẫn hiện cùng số.
  const CACHE = 'webdebit.todoCount';
  function paint(count) {
    for (const badge of document.querySelectorAll('#todo-badge, [data-todo-badge]')) {
      badge.textContent = count ? String(count) : '';
      badge.hidden = !count;
      badge.setAttribute('aria-label', `${count} sổ còn việc`);
    }
  }
  function setTodoCount(n) {
    const count = Number.isInteger(n) && n > 0 ? n : 0;
    paint(count);
    try { localStorage.setItem(CACHE, JSON.stringify({ n: count, at: Date.now() })); } catch { /* chế độ riêng tư: chỉ mất số đệm */ }
  }
  function paintCached() {
    try {
      const saved = JSON.parse(localStorage.getItem(CACHE) ?? 'null');
      if (saved && Number.isInteger(saved.n) && Date.now() - saved.at < 30 * 60_000) paint(saved.n);
    } catch { /* không có số đệm thì để trống */ }
  }

  // Bản số liệu Việc cần làm gần nhất trong tab. Trang đó vẽ bản này ngay rồi đọc lại; bản cũ quá 8 tiếng (một ngày làm việc) thì bỏ. Bản cũ chỉ hiện tới khi đọc xong và nút ghi khóa trong lúc đó.
  const SNAPSHOT = 'webdebit.todoSnapshot.v1';
  function saveTodoSnapshot({ inbox, dashboard, unsorted, customers: list }) {
    if (!inbox || !dashboard || !unsorted || !list?.length || ['computing', 'unavailable'].includes(inbox.state) || inbox.failed?.length) return;
    try { sessionStorage.setItem(SNAPSHOT, JSON.stringify({ inbox, dashboard, unsorted, customers: list, at: Date.now() })); } catch { /* đầy hoặc bị chặn: lần sau đợi tải như thường */ }
  }
  function readTodoSnapshot() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SNAPSHOT) ?? 'null');
      return saved && Date.now() - saved.at < 8 * 3_600_000 ? saved : null;
    } catch { return null; }
  }

  // Trang không tự đếm: một lần đọc /api/v7/todo-badge (audit giao diện 23/11, F7) gộp ba nguồn của Việc cần làm (danh sách
  // nợ đã cắt chỉ còn mặt hàng), rồi đếm bằng chính InboxTable.books để số trên menu bằng số trên trang. Trước đây ba lượt gọi
  // (~87 KB mỗi lượt, mỗi 2 phút). Lỗi thì giữ số cũ, không báo lỗi trên menu.
  async function loadTodoCount() {
    if (!globalThis.InboxTable) return;
    const body = await fetch('/api/v7/todo-badge', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!body) return;
    const { inbox, dashboard, debt } = body;
    const key = typeof DashboardModel === 'undefined' ? null : DashboardModel.commodityKey;
    const unsorted = (debt?.customers ?? []).filter(row => (key ? key(row.commodity, row.transport_mode) === F.UNSORTED : !row.commodity))
      .map(row => ({ customer_id: row.customer_id, name: row.name, commodity: row.commodity }));
    setTodoCount(globalThis.InboxTable.books(inbox, dashboard, unsorted).length);
    // Sẵn ba nguồn rồi thì giữ lại: lần đầu bấm sang Việc cần làm cũng khỏi đợi (#342).
    if (inbox && dashboard && debt) {
      customers ??= await CongNoNet.customers().then(data => data?.customers ?? null, () => null);
      saveTodoSnapshot({ inbox, dashboard, unsorted, customers });
    }
  }

  // Người dùng: bỏ link tới trang quản lý đã có sẵn trong HTML (menu riêng của Sổ khách). Link vẽ sau lúc chạy thì
  // trang tự hỏi AppNav.isAdmin().
  function dropAdminLinks() {
    for (const link of document.querySelectorAll('a[href]')) {
      if (ADMIN_PAGES.includes(new URL(link.href, location.href).pathname)) link.remove();
    }
  }

  // Sổ khách còn menu riêng (cùng số đo): không có <aside class="app-nav"> thì chỉ hiện số đệm, không đọc API.
  if (root) mount();
  if (!isAdmin()) dropAdminLinks();
  else paintCached();
  addEventListener('storage', event => { if (event.key === CACHE && isAdmin()) paintCached(); });
  if (root && root.dataset.count !== 'page' && isAdmin()) {
    loadTodoCount();
    setInterval(() => { if (!document.hidden) loadTodoCount(); }, 120_000);
  }
  return { isAdmin, setCustomers, setTodoCount, loadTodoCount, saveTodoSnapshot, readTodoSnapshot };
})();
;
// @ts-check
/* Pure V7 customer ledger money model. Plans describe changes; caller applies them. */
const SoKhachV7Model = (() => {
  function vnd(value, signed = false) {
    if (typeof value !== "string" || !(signed ? /^-?\d+$/ : /^\d+$/).test(value)) {
      throw new Error("Invalid VND amount");
    }
    return BigInt(value);
  }

  // Luật đọc số tiền là của bộ đọc chung CongNoFormat.readVnd (cùng luật với Thu chi, Chat Zalo); hậu tố đơn vị do trang tự cắt.
  const Fmt = typeof CongNoFormat !== "undefined" ? CongNoFormat : require("./cong-no-format.js");
  function parseVnd(text) {
    if (typeof text !== "string") throw new Error("Invalid VND amount");
    const digits = Fmt.readVnd(text);
    if (digits === null) throw new Error("Invalid VND amount");
    return vnd(digits);
  }

  // Đơn giá chuyến hợp lý nằm trong [1.000.000 đ, 1 tỷ đ]. Ngoài khoảng đó thường là nhầm đơn vị (gõ "45" ở ô đồng thay vì triệu,
  // hay "45000000" ở ô triệu): mọi đường nhập giá hỏi lại tại chỗ trước khi gửi. Chỉ là câu hỏi; máy chủ không đổi luật tiền.
  const PRICE_LOW = 1000000n;
  const PRICE_HIGH = 1000000000n;
  /** "small" | "large" | null cho một đơn giá (BigInt hoặc chuỗi chữ số). */
  function priceDoubt(value) {
    const amount = typeof value === "bigint" ? value : vnd(String(value));
    if (amount < PRICE_LOW) return "small";
    return amount > PRICE_HIGH ? "large" : null;
  }
  /** Câu hỏi hiện tại ô: nêu số đã đọc ra đồng và gợi ý đơn vị đúng. */
  function priceDoubtText(value) {
    const kind = priceDoubt(value);
    if (!kind) return "";
    const shown = formatVnd(typeof value === "bigint" ? value : vnd(String(value)));
    return kind === "small"
      ? `${shown} đ là dưới 1.000.000 đ: có thể gõ thiếu đơn vị (ô này tính bằng đồng, 45 triệu gõ 45.000.000).`
      : `${shown} đ là trên 1 tỷ đ một chuyến: có thể gõ thừa số 0.`;
  }

  // Phiếu thu hợp lý từ 100.000 đ tới 1 tỷ đ (review #676 lần 2: khoản trả lẻ dưới 1 triệu là thật). Ngoài khoảng đó thường là
  // nhầm đơn vị ("50" thay vì 50 triệu) hay thừa số 0. Dùng chung cho khung một phiếu và dán nhiều phiếu; chỉ hỏi, máy chủ không chặn.
  const RECEIPT_LOW = 100000n;
  function receiptDoubt(value) {
    const amount = typeof value === "bigint" ? value : vnd(String(value));
    if (amount < RECEIPT_LOW) return "small";
    return amount > PRICE_HIGH ? "large" : null;
  }
  function receiptDoubtText(value) {
    const kind = receiptDoubt(value);
    if (!kind) return "";
    const shown = formatVnd(typeof value === "bigint" ? value : vnd(String(value)));
    return kind === "small"
      ? `${shown} đ là dưới 100.000 đ: có thể gõ thiếu đơn vị (số tiền tính bằng đồng, 45 triệu gõ 45.000.000).`
      : `${shown} đ là trên 1 tỷ đ một phiếu: có thể gõ thừa số 0.`;
  }

  // Phụ phí một loại của một chuyến hợp lý từ 10.000 đ tới 100 triệu đ (trị tuyệt đối). Ngoài khoảng đó thường là nhầm đơn vị
  // ("1,5" triệu gõ "15", hay thừa số 0). Như priceDoubt: chỉ hỏi (dán lô ghi cờ ở dòng xem lại), máy chủ không chặn.
  const FEE_LOW = 10000n;
  const FEE_HIGH = 100000000n;
  function feeDoubt(value) {
    const amount = typeof value === "bigint" ? value : BigInt(String(value));
    const size = amount < 0n ? -amount : amount;
    if (size < FEE_LOW) return "small";
    return size > FEE_HIGH ? "large" : null;
  }

  function formatVnd(amount) {
    if (typeof amount !== "bigint") throw new Error("Invalid VND amount");
    const digits = (amount < 0n ? -amount : amount).toString();
    return (amount < 0n ? "-" : "") + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function formatOutstanding(amount) {
    return amount === 0n ? "–" : formatVnd(amount);
  }

  function parsePositiveVnd(text) {
    const amount = parseVnd(text);
    if (amount === 0n) throw new Error("Receipt must be positive");
    return amount;
  }

  function tripAmount(trip) {
    const price = trip.unitPriceVnd === null ? null : vnd(trip.unitPriceVnd);
    const fee = trip.otherFeeVnd === null ? null : vnd(trip.otherFeeVnd);
    const isFeeOnly = price === null && fee !== null && !trip.container;
    const isMissingPrice = price === null && !isFeeOnly;
    return { amountVnd: isMissingPrice || trip.status === "pending_review" ? null : (price ?? 0n) + (fee ?? 0n), isFeeOnly, isMissingPrice };
  }

  function amountWith(trip, values) {
    const amount = tripAmount({ ...trip, ...values }).amountVnd;
    if (amount === null) throw new Error("Trip has no price");
    return amount;
  }

  function parsePastedTrips(text) {
    if (typeof text !== "string") return { errors: ["Dữ liệu dán không hợp lệ"] };
    const trips = [];
    const errors = [];
    text.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const fields = line.split("\t").map(field => field.trim());
      if (fields.length !== 7) {
        errors.push(`Dòng ${index + 1}: cần đúng 7 cột`);
        return;
      }
      const [container, carrier, date, from, to, price, fee] = fields;
      if (!container || !carrier || !from || !to) errors.push(`Dòng ${index + 1}: thiếu thông tin chuyến`);
      const match = /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/(\d{4})$/.exec(date);
      const parsed = match && new Date(Date.UTC(+match[3], +match[2] - 1, +match[1]));
      if (!parsed || parsed.getUTCFullYear() !== +match[3] || parsed.getUTCMonth() + 1 !== +match[2]
        || parsed.getUTCDate() !== +match[1]) errors.push(`Dòng ${index + 1}: ngày chuyến không hợp lệ`);
      let unitPriceVnd = /** @type {string | null} */ (null);
      let otherFeeVnd = /** @type {string | null} */ (null);
      try { if (price) unitPriceVnd = parseVnd(price).toString(); }
      catch { errors.push(`Dòng ${index + 1}: đơn giá không hợp lệ`); }
      try { if (fee) otherFeeVnd = parseVnd(fee).toString(); }
      catch { errors.push(`Dòng ${index + 1}: phụ phí không hợp lệ`); }
      trips.push({ container, carrier, date, from, to, unitPriceVnd, otherFeeVnd, note: "", src: "" });
    });
    return errors.length ? { errors } : { trips };
  }

  function monthsOf(book) {
    if (!book || !Array.isArray(book.months)) throw new Error("Invalid book");
    const keys = new Set();
    for (const month of book.months) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month.key) || keys.has(month.key)
        || !Array.isArray(month.trips) || !Array.isArray(month.receipts)) throw new Error("Invalid month");
      keys.add(month.key);
    }
    return [...book.months].sort((a, b) => a.key.localeCompare(b.key));
  }

  // Same Unicode White_Space set and ALT key as sokhach._normalize_key/_booking_key.
  function normalizeTripKey(value) {
    // eslint-disable-next-line no-control-regex -- matches SQL Unicode White_Space, including tabs/newlines.
    return (value ?? "").replace(/[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, "").toUpperCase();
  }

  function tripKey(trip) {
    const container = normalizeTripKey(trip.container);
    const booking = normalizeTripKey(trip.booking);
    if (!container) return null;
    const day = validDate(trip.date) ? trip.date.slice(6) + trip.date.slice(3, 5) + trip.date.slice(0, 2) : "UNKNOWN";
    return `${/[\p{L}\p{N}]/u.test(booking) ? booking : `ALT:${container}:${day}`}|${container}`;
  }

  function sameTrip(left, right) {
    const key = tripKey(left);
    if (!key || normalizeTripKey(left.container) !== normalizeTripKey(right.container)) return false;
    if (key === tripKey(right)) return true;
    const day = trip => validDate(trip.date) ? Date.UTC(+trip.date.slice(6), +trip.date.slice(3, 5) - 1, +trip.date.slice(0, 2)) : NaN;
    return Math.abs(day(left) - day(right)) <= 3 * 86400000;
  }

  function classifyPastedTrips(trips, existing = [], references = []) {
    const seen = [];
    return trips.map(trip => {
      const reason = references.some(row => sameTrip(trip, row)) ? "BASELINE_DUPLICATE"
        : existing.some(row => sameTrip(trip, row)) ? "WEB_DUPLICATE"
        : seen.some(row => sameTrip(trip, row)) ? "BATCH_DUPLICATE" : null;
      seen.push(trip);
      return { ...trip, trip_key: tripKey(trip), status: reason ? "pending_review" : "confirmed", reviewReason: reason };
    });
  }

  function lineId(month, index) {
    return month.trips[index].id ?? `${month.key}#${index}`;
  }

  function monthChain(book) {
    let carryVnd = 0n;
    const months = monthsOf(book).map(month => {
      let chargesVnd = 0n;
      let adjustmentsVnd = 0n;
      let receivedVnd = 0n;
      let tripCount = 0;
      const missingPriceIds = [];
      month.trips.forEach((trip, index) => {
        const result = tripAmount(trip);
        if (result.isMissingPrice) missingPriceIds.push(lineId(month, index));
        if (result.amountVnd !== null) chargesVnd += result.amountVnd;
        if (!result.isFeeOnly) tripCount++;
      });
      for (const adjustment of month.adjustments ?? []) {
        adjustmentsVnd += vnd(adjustment.amountVnd, true);
      }
      for (const receipt of month.receipts) {
        if (receipt.voided === null) receivedVnd += vnd(receipt.amountVnd);
      }
      const endOfMonthVnd = carryVnd + chargesVnd + adjustmentsVnd - receivedVnd;
      const row = { key: month.key, carryVnd, chargesVnd, adjustmentsVnd, totalChargesVnd: chargesVnd + adjustmentsVnd, receivedVnd,
        endOfMonthVnd, tripCount, lineCount: month.trips.length, missingPriceIds };
      carryVnd = endOfMonthVnd;
      return row;
    });
    return { months, totalOutstandingVnd: carryVnd };
  }

  function outstandingByMonth(book) {
    return monthsOf(book).map(month => {
      const chargesVnd = month.trips.reduce((sum, trip) => sum + (tripAmount(trip).amountVnd ?? 0n), 0n);
      const adjustmentsVnd = (month.adjustments ?? []).reduce((sum, item) =>
        sum + vnd(item.amountVnd, true), 0n);
      const receivedVnd = month.receipts.reduce((sum, receipt) =>
        sum + (receipt.voided === null ? vnd(receipt.amountVnd) : 0n), 0n);
      return { monthKey: month.key, outstandingVnd: chargesVnd + adjustmentsVnd - receivedVnd };
    });
  }

  function validDate(date) {
    if (typeof date !== "string" || !/^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/.test(date)) return false;
    const [day, month, year] = date.split("/");
    const parsed = new Date(Date.UTC(+year, +month - 1, +day));
    return parsed.getUTCFullYear() === +year && parsed.getUTCMonth() + 1 === +month && parsed.getUTCDate() === +day;
  }

  // NHAP-SHEET-01: one typed cell → the string the server takes. Throws a Vietnamese message.
  // Dates accept d/m/yyyy like the Sheet; money "" means unknown (NULL), never 0.
  // Blank text goes to the server as-is: only it knows whether the row needs the cell (fee-only rows do not).
  const CELL_FIELDS = ["container", "carrier", "shipper", "event_date", "origin", "destination", "unit_price_vnd", "other_fee_vnd"];
  function parseCellEdit(field, text, todayIso) {
    if (!CELL_FIELDS.includes(field)) throw new Error("Ô không được sửa.");
    const value = String(text ?? "").trim();
    if (field === "event_date") {
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
      const padded = match ? `${match[1].padStart(2, "0")}/${match[2].padStart(2, "0")}/${match[3]}` : "";
      if (!match || !validDate(padded)) throw new Error("Ngày phải dạng dd/mm/yyyy.");
      const iso = `${match[3]}-${padded.slice(3, 5)}-${padded.slice(0, 2)}`;
      if (todayIso && iso > todayIso) throw new Error("Ngày không được sau hôm nay.");
      return iso;
    }
    if (field === "unit_price_vnd" || field === "other_fee_vnd") {
      if (!value) return "";
      try { return parseVnd(value).toString(); } catch { throw new Error("Số tiền không hợp lệ."); }
    }
    return field === "container" ? value.replace(/\s+/g, "").toUpperCase() : value;
  }

  // SK-N10: ô Số tiền của khung Ghi phiếu thu. Câu lỗi nói dạng đúng; số đã hiểu hiện có nhóm nghìn khi gõ và khi rời ô.
  // Cùng luật đọc với parseVnd (readVnd), không đoán thêm; chỉ trình bày, số ghi đi vẫn do moneyText của trang quyết.
  const MONEY_INPUT_HELP = "Số tiền không hợp lệ. Chỉ gõ chữ số, có hoặc không có dấu chấm ngăn nghìn (45.000.000); không gõ chữ như tr, k, không gõ số lẻ.";
  /** Số đã hiểu có nhóm nghìn ("1234567" → "1.234.567"); null khi chưa đọc được, bằng 0 hay vượt giới hạn bigint của sổ. */
  function readMoneyInput(text) {
    try {
      const amount = parseVnd(String(text ?? ""));
      return amount > 0n && amount <= 9223372036854775807n ? formatVnd(amount) : null;
    } catch { return null; }
  }

  // NUT-XOA-DONG-02: tổng số tiền các dòng đang tích, chỉ để hiện trên thanh việc làm ("cộng X đ"). Chuỗi VND có dấu;
  // dòng chưa có số (null, "chưa có giá") bỏ qua. null khi không dòng nào có số.
  function sumVnd(values) {
    const known = values.filter(value => typeof value === "string" && /^-?\d+$/.test(value));
    return known.length ? known.reduce((sum, value) => sum + vnd(value, true), 0n) : null;
  }

  // Total of server adjustment rows (digit strings, signed) shown as one line per month; null when none.
  function sumAdjustments(rows) {
    if (!rows.length) return null;
    return rows.reduce((sum, row) => sum + vnd(row.amount_vnd, true), 0n);
  }

  function receiptInput({ pid, date, method, amountVnd }) {
    if (typeof pid !== "string" || !pid.trim() || !["THU TIỀN", "CẤN TRỪ", "ỨNG TRƯỚC", "KHÁC"].includes(method) || !validDate(date)) throw new Error("Invalid receipt");
    const amount = vnd(amountVnd);
    if (amount === 0n) throw new Error("Receipt must be positive");
    return amount;
  }

  function planReceipt(book, receipt) {
    const amount = receiptInput(receipt);
    const months = monthsOf(book);
    if (!months.length) throw new Error("No month for receipt");
    if (months.some(month => month.receipts.some(item => item.pid === receipt.pid))) throw new Error("Duplicate receipt pid");
    let left = amount;
    const lines = [];
    for (const row of outstandingByMonth(book)) {
      if (left === 0n) break;
      const applied = row.outstandingVnd > 0n
        ? (left < row.outstandingVnd ? left : row.outstandingVnd) : 0n;
      if (applied > 0n) {
        lines.push({ monthKey: row.monthKey, amountVnd: applied.toString(), kind: "debt" });
        left -= /** @type {bigint} */ (applied);
      }
    }
    if (left > 0n) {
      const lastKey = months.at(-1).key;
      lines.push({ monthKey: lastKey, amountVnd: left.toString(), kind: "advance" });
    }
    return { lines, overpaymentVnd: left, totalVnd: amount };
  }

  function planReallocation(book) {
    const months = monthsOf(book);
    if (!months.length) throw new Error("No month for receipt");
    const debts = outstandingByMonth({ months: months.map(month => ({ ...month, receipts: [] })) })
      .map(row => ({ key: row.monthKey, left: row.outstandingVnd }));
    const receipts = new Map();
    for (const month of months) for (const item of month.receipts) {
      if (item.voided !== null) continue;
      const amount = receiptInput(item);
      let receipt = receipts.get(item.pid);
      if (!receipt) {
        receipt = { pid: item.pid, date: item.date, method: item.kind === "advance" ? item.receiptMethod ?? item.method : item.method, reference: item.reference ?? null, totalVnd: 0n, oldKeys: new Set() };
        receipts.set(item.pid, receipt);
      } else if (receipt.date !== item.date || (item.kind !== "advance" && receipt.method !== item.method)) {
        throw new Error("Conflicting receipt lines");
      }
      if (item.kind !== "advance") receipt.method = item.method;
      receipt.totalVnd += amount;
      receipt.oldKeys.add(month.key);
    }
    const ordered = [...receipts.values()].sort((a, b) => {
      const dateA = a.date.slice(6) + a.date.slice(3, 5) + a.date.slice(0, 2);
      const dateB = b.date.slice(6) + b.date.slice(3, 5) + b.date.slice(0, 2);
      return dateA < dateB ? -1 : dateA > dateB ? 1 : a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0;
    });
    const lines = [];
    const changedPids = [];
    for (const receipt of ordered) {
      let left = receipt.totalVnd;
      const newKeys = new Set();
      for (const debt of debts) {
        if (left === 0n) break;
        const applied = debt.left > 0n ? (left < debt.left ? left : debt.left) : 0n;
        if (applied === 0n) continue;
        lines.push({ monthKey: debt.key, receipt: { pid: receipt.pid, reference: receipt.reference, date: receipt.date, method: receipt.method,
          amountVnd: applied.toString(), kind: "debt", voided: null } });
        newKeys.add(debt.key);
        debt.left -= applied;
        left -= applied;
      }
      if (left > 0n) {
        const key = months.at(-1).key;
        lines.push({ monthKey: key, receipt: { pid: receipt.pid, reference: receipt.reference, date: receipt.date, method: "ỨNG TRƯỚC",
          amountVnd: left.toString(), kind: "advance", receiptMethod: receipt.method, voided: null } });
        newKeys.add(key);
      }
      if (newKeys.size !== receipt.oldKeys.size || [...newKeys].some(key => !receipt.oldKeys.has(key))) changedPids.push(receipt.pid);
    }
    return { lines, changedPids };
  }

  function nextReceiptPid(book) {
    const largest = monthsOf(book).flatMap(month => month.receipts).reduce((max, receipt) => {
      const match = /^PH-(\d+)$/.exec(receipt.pid);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `PH-${String(largest + 1).padStart(3, "0")}`;
  }

  function receiptNotice(pid, plan) {
    const debt = plan.lines.filter(line => line.kind === "debt")
      .map(line => `tháng ${Number(line.monthKey.slice(5))}/${line.monthKey.slice(0, 4)} ${formatVnd(vnd(line.amountVnd))}`);
    const advance = plan.overpaymentVnd > 0n ? [`ỨNG TRƯỚC ${formatVnd(plan.overpaymentVnd)}`] : [];
    return `${pid} đã trừ: ${[...debt, ...advance].join(" · ")}`;
  }

  function receiptDetails(book, pid) {
    const lines = monthsOf(book).flatMap(month => month.receipts.filter(receipt => receipt.pid === pid && receipt.voided === null)
      .map(receipt => ({ monthKey: month.key, receipt })));
    if (!lines.length) throw new Error("Receipt not found");
    return { totalVnd: lines.reduce((sum, line) => sum + vnd(line.receipt.amountVnd), 0n),
      monthKeys: [...new Set(lines.map(line => line.monthKey))] };
  }

  function voidedLines(book, monthKey) {
    const month = monthsOf(book).find(item => item.key === monthKey);
    if (!month) throw new Error("Month not found");
    return month.receipts.filter(receipt => receipt.voided !== null).map(receipt => ({
      amountVnd: vnd(receipt.amountVnd), date: receipt.date, voidedOn: receipt.voidedOn, reason: receipt.voided,
    }));
  }

  function planVoid(book, pid, reason, voidedOn) {
    if (typeof reason !== "string" || !reason.trim()) throw new Error("Void reason required");
    if (!validDate(voidedOn)) throw new Error("Invalid void date");
    const lines = [];
    let totalVnd = 0n;
    for (const month of monthsOf(book)) {
      month.receipts.forEach((receipt, index) => {
        if (receipt.pid !== pid) return;
        if (receipt.voided !== null) throw new Error("Receipt already voided");
        totalVnd += vnd(receipt.amountVnd);
        lines.push({ monthKey: month.key, index, receipt: { ...receipt, voided: reason.trim(), voidedOn } });
      });
    }
    if (!lines.length) throw new Error("Receipt not found");
    return { lines, totalVnd, monthKeys: [...new Set(lines.map(line => line.monthKey))] };
  }

  function planReceiptEdit(book, pid, changes) {
    if (!changes || !Object.keys(changes).length || Object.keys(changes).some(key => !["date", "method", "reference"].includes(key))) throw new Error("Invalid receipt edit");
    if (changes.reference != null && (typeof changes.reference !== "string" || changes.reference.length > 500)) throw new Error("Invalid reference");
    const draft = structuredClone(book);
    const lines = [];
    for (const month of monthsOf(draft)) month.receipts.forEach((receipt, index) => {
      if (receipt.pid !== pid) return;
      if (receipt.voided !== null) throw new Error("Receipt already voided");
      const updated = { ...receipt, reference: changes.reference == null ? receipt.reference ?? null : changes.reference.trim() || null, date: changes.date ?? receipt.date,
        method: receipt.kind === "advance" ? "ỨNG TRƯỚC" : changes.method ?? receipt.method };
      if (receipt.kind === "advance") updated.receiptMethod = changes.method ?? receipt.receiptMethod ?? receipt.method;
      receiptInput(updated);
      if (receipt.kind === "advance") receiptInput({ ...updated, method: updated.receiptMethod });
      month.receipts[index] = updated;
      lines.push({ monthKey: month.key, index, receipt: updated });
    });
    if (!lines.length) throw new Error("Receipt not found");
    if (changes.date === undefined) return { lines, reallocation: null };
    return { lines, reallocation: planReallocation(draft) };
  }

  function isMonthOpen(locks, monthKey) {
    if (typeof monthKey !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) throw new Error("Invalid month key");
    if (!locks || typeof locks !== "object" || typeof locks[monthKey] !== "boolean") throw new Error("Missing month lock");
    return !locks[monthKey];
  }

  function parseSignedVnd(text) {
    if (typeof text !== "string") throw new Error("Invalid VND amount");
    const match = /^([+-]?)(.+)$/.exec(text.trim());
    if (!match) throw new Error("Invalid VND amount");
    const amount = parseVnd(match[2]);
    if (amount === 0n) throw new Error("Adjustment must be nonzero");
    return match[1] === "-" ? -amount : amount;
  }

  function planMonthAdjustment(book, { monthKey, amount, reason }) {
    const month = monthsOf(book).find(item => item.key === monthKey);
    if (!month) throw new Error("Month not found");
    const amountVnd = parseSignedVnd(amount);
    const ids = new Set((month.adjustments ?? []).map(item => item.adjId));
    let sequence = 1;
    while (ids.has(`${monthKey}:month:${sequence}`)) sequence++;
    return { monthKey, adjId: `${monthKey}:month:${sequence}`, amountVnd: amountVnd.toString(),
      reason: typeof reason === "string" ? reason.trim() : "", counted: true };
  }

  function planAdjustment(book, locks, { monthKey, lineId: id, newAmountVnd, reason }) {
    const editable = isMonthOpen(locks, monthKey);
    const month = monthsOf(book).find(item => item.key === monthKey);
    if (!month) throw new Error("Month not found");
    if (editable) {
      throw new Error("Open month: edit trip directly");
    }
    const index = month.trips.findIndex((trip, i) => lineId(month, i) === id);
    if (index < 0) throw new Error("Trip not found");
    const originalAmountVnd = tripAmount(month.trips[index]).amountVnd;
    if (originalAmountVnd === null) throw new Error("Trip has no price");
    const existing = (month.adjustments ?? []).filter(item => item.lineId === id);
    const oldAmountVnd = existing.reduce((sum, item) =>
      sum + vnd(item.amountVnd, true), originalAmountVnd);
    const proposedAmountVnd = vnd(newAmountVnd);
    const amountVnd = proposedAmountVnd - oldAmountVnd;
    if (amountVnd === 0n) return null;
    const usedIds = new Set(existing.map(item => item.adjId));
    let sequence = 1;
    while (usedIds.has(`${id}:adj:${sequence}`)) sequence++;
    return { monthKey, lineId: id, adjId: `${id}:adj:${sequence}`,
      oldAmountVnd, newAmountVnd: proposedAmountVnd,
      amountVnd: amountVnd.toString(), reason: typeof reason === "string" ? reason.trim() : "",
      counted: true };
  }

  function pendingCounts(book) {
    let missingPrice = 0;
    for (const month of monthsOf(book)) {
      missingPrice += month.trips.filter(trip => tripAmount(trip).isMissingPrice).length;
    }
    return { missingPrice, uncertainReceipts: 0 };
  }

  function adjustmentAmount(item) {
    return vnd(item.amountVnd, true);
  }

  /* Cấn trừ hai sổ (CT-2SO). Số tiền do server trả (chuỗi nguyên) đọc bằng vnd(); số gõ tay đọc bằng parsePositiveVnd.
     Hàm ở đây chỉ đọc/kiểm hợp đồng JSON và dựng dữ liệu hiển thị; server mới là nơi chặn và ghi. */
  const OFFSET_OUTSIDE = "OUTSIDE";
  const OFFSET_MESSAGES = {
    SOURCE_REQUIRED: "Chọn sổ lấy tiền, hoặc chọn Ngoài sổ",
    INVALID_VND: "Số tiền không hợp lệ",
    OFFSET_SAME_BOOK: "Không cấn trừ trong cùng một sổ",
    FUTURE_DATE: "Ngày trả không được sau hôm nay",
    INVALID_DATE: "Ngày trả không hợp lệ",
    STALE_LEDGER: "Số dư đã đổi, tải lại số rồi xác nhận lại",
    NO_BASELINE: "Sổ chưa có số dư mở đầu",
    OFFSET_SOURCE_ARCHIVED: "Sổ lấy tiền đã lưu trữ",
    OFFSET_NOT_FOUND: "Không tìm thấy cặp cấn trừ",
    OFFSET_ALREADY_VOID: "Cặp cấn trừ này đã hủy",
    VOID_REASON_REQUIRED: "Nhập lý do hủy",
    OFFSET_PAIR_REQUIRED: "Phiếu này thuộc cặp cấn trừ, hủy hoặc đổi ngày ở cả cặp",
    IDEMPOTENCY_CONFLICT: "Lệnh trùng khóa nhưng khác nội dung",
    NO_CHANGE: "Không có gì thay đổi",
  };

  function idText(value) {
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
    if (typeof value === "string" && /^[1-9]\d*$/.test(value)) return value;
    throw new Error("Invalid id");
  }

  function parseOffsetSources(list) {
    if (!Array.isArray(list)) throw new Error("Invalid offset sources");
    return list.map(item => {
      const outstandingVnd = vnd(item.outstanding_vnd, true);
      const availableCreditVnd = vnd(item.available_credit_vnd);
      if (outstandingVnd >= 0n || availableCreditVnd !== -outstandingVnd) throw new Error("Invalid offset source");
      if (typeof item.name !== "string" || !item.name.trim()) throw new Error("Invalid offset source");
      const commodity = typeof item.commodity === "string" && item.commodity.trim() ? item.commodity.trim() : null;
      return { customerId: idText(item.customer_id), name: item.name.trim(), commodity, version: idText(item.version),
        outstandingVnd, availableCreditVnd, label: commodity ? `${item.name.trim()} · ${commodity}` : item.name.trim() };
    });
  }

  function filterOffsetSources(sources, query) {
    const norm = text => String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
    const needle = norm(query ?? "").trim();
    return sources.filter(source => norm(source.label).includes(needle));
  }

  function planOffsetEntry({ source, amountText }) {
    if (source === null || source === undefined) return { ok: false, code: "SOURCE_REQUIRED", message: OFFSET_MESSAGES.SOURCE_REQUIRED };
    let amountVnd;
    try { amountVnd = parsePositiveVnd(amountText); }
    catch { return { ok: false, code: "INVALID_VND", message: OFFSET_MESSAGES.INVALID_VND }; }
    if (source === OFFSET_OUTSIDE) return { ok: true, outside: true, amountVnd };
    if (amountVnd > source.availableCreditVnd) {
      return { ok: false, code: "OFFSET_EXCEEDS_CREDIT", amountVnd,
        message: `Sổ ${source.label} chỉ còn dư ${formatVnd(source.availableCreditVnd)}` };
    }
    return { ok: true, outside: false, amountVnd };
  }

  /* Chỉ để hiện khung xác nhận; server kiểm lại dưới khóa với version đã xem. */
  function planOffsetPreview({ source, targetOutstandingVnd, amountVnd }) {
    if (typeof targetOutstandingVnd !== "bigint" || typeof amountVnd !== "bigint" || amountVnd <= 0n) throw new Error("Invalid offset preview");
    const targetAfterVnd = targetOutstandingVnd - amountVnd;
    return {
      source: { beforeVnd: source.outstandingVnd, afterVnd: source.outstandingVnd + amountVnd },
      target: { beforeVnd: targetOutstandingVnd, afterVnd: targetAfterVnd },
      targetNegativeVnd: targetAfterVnd < 0n ? targetAfterVnd : null,
    };
  }

  // Bước xem lại bảng giá (BANG-GIA-05): giá một ô trước → sau, chỉ để hiển thị. Thiếu một bên (NULL ≠ 0) thì không có mức đổi.
  function priceTableChange(beforeVnd, afterVnd) {
    if (beforeVnd == null || afterVnd == null) return null;
    return vnd(afterVnd) - vnd(beforeVnd);
  }

  // Bước xem lại trước khi ghi một phiếu thu tay (SO-GON-04 H5): tổng còn nợ trước → sau; sau âm là khách dư (creditVnd).
  // Phần trừ nợ từng tháng do server quyết định (record_receipt rồi phân bổ lại mọi phiếu), trang không tính trước.
  function planReceiptPreview(totalOutstandingVnd, amountVnd) {
    const beforeVnd = vnd(totalOutstandingVnd, true);
    const afterVnd = beforeVnd - vnd(amountVnd);
    return { beforeVnd, afterVnd, creditVnd: afterVnd < 0n ? -afterVnd : 0n };
  }

  /** Một lần chuyển chia cho nhiều sổ (PHIEU-WEB-01 mục 2). `totalText` là tổng tiền chuyển gõ vào; `parts` là
   *  [{ customerId, amountText }]. Luôn trả tổng đã chia và phần còn lệch (để hiện khi gõ); ok chỉ khi mọi phần đọc được, lớn
   *  hơn 0, không sổ nào hai lần, ít nhất hai sổ và tổng các phần đúng bằng tổng chuyển. Lỗi trả code, message và index của phần. */
  function planReceiptSplit(totalText, parts) {
    const read = text => { try { const amount = parseVnd(String(text ?? "")); return amount > 0n ? amount : null; } catch { return null; } };
    const totalVnd = String(totalText ?? "").trim() ? read(totalText) : null;
    const amounts = (parts ?? []).map(part => String(part.amountText ?? "").trim() ? read(part.amountText) : null);
    const sumVnd = amounts.reduce((sum, amount) => sum + (amount ?? 0n), 0n);
    const base = { totalVnd, sumVnd, restVnd: totalVnd === null ? null : totalVnd - sumVnd };
    const fail = (code, message, index = null) => ({ ...base, ok: false, code, message, index });
    if (!String(totalText ?? "").trim()) return fail("TOTAL_REQUIRED", "Nhập tổng tiền khách chuyển.");
    if (totalVnd === null) return fail("TOTAL_INVALID", MONEY_INPUT_HELP);
    if ((parts ?? []).length < 2) return fail("TOO_FEW", "Chọn ít nhất hai sổ. Một sổ thì ghi phiếu thường.");
    const seen = new Set();
    for (const [index, part] of parts.entries()) {
      if (seen.has(String(part.customerId))) return fail("DUPLICATE_BOOK", "Sổ này đã có ở dòng trên.", index);
      seen.add(String(part.customerId));
      if (!String(part.amountText ?? "").trim()) return fail("PART_REQUIRED", "Nhập số tiền cho sổ này.", index);
      if (amounts[index] === null) return fail("PART_INVALID", MONEY_INPUT_HELP, index);
    }
    if (sumVnd !== totalVnd) {
      const gap = totalVnd - sumVnd;
      return fail("SUM_MISMATCH", `Tổng các phần ${formatVnd(sumVnd)} đ khác tổng chuyển ${formatVnd(totalVnd)} đ: ${gap > 0n ? "còn thiếu" : "thừa"} ${formatVnd(gap > 0n ? gap : -gap)} đ.`);
    }
    return { ...base, ok: true, parts: parts.map((part, index) => ({ customerId: part.customerId, amountVnd: amounts[index] })) };
  }

  /** Dán nhiều phiếu thu vào một sổ (PHIEU-WEB-01 mục 3), cùng cách đọc bảng dán Tab của cột giá: mỗi dòng một phiếu. Cột cố
   *  định theo Tab, ô trống giữ chỗ: 1 ngày trả (d/m/yyyy), 2 số tiền, 3 hình thức (trống là THU TIỀN; THU TIỀN, ỨNG TRƯỚC, KHÁC),
   *  4 trở đi tham chiếu (nối bằng " · "). Dòng đầu không có chữ số ở ô ngày là dòng tiêu đề. CẤN TRỪ không dán được.
   *  `receipts`: phiếu đang có trong sổ (bản GET), để đánh dấu dòng có thể đã ghi (nearReceipt: cùng số tiền, ngày cách ≤ 31 ngày).
   *  Trả { rows: [{ line, date, method, amountVnd, reference, doubt, doubtText, maybeSwapped, duplicate }], errors, warnings }.
   *  `doubt` theo luật hỏi lại của phiếu thu (receiptDoubt, như khung một phiếu): dưới 100.000 đ hay trên 1 tỷ đ thì người xác nhận.
   *  `duplicate`: { pid, date } khi sổ đã có phiếu giống, { line, date } khi một dòng trước trong cùng bảng giống (cùng số tiền,
   *  ngày cách ≤ 31 ngày, cùng tham chiếu); nhiều phiếu giống thì lấy phiếu ngày gần nhất. */
  const PASTE_METHODS = ["THU TIỀN", "ỨNG TRƯỚC", "KHÁC"];
  /** Phiếu nghi trùng (PHIEU-TRUNG-01, M4 của UX-NEN-01): phiếu chưa hủy cùng số tiền, ngày trả cách không quá 31 ngày. Ca thật
   *  1/12/2026: người nhập ghi lại một lần trả đã ghi từ trước, ngày lệch 21 ngày, hủy sau 3 phút. Khung một phiếu (bước xem lại) và
   *  dán nhiều phiếu dùng chung luật này. */
  const RECEIPT_DUPLICATE_DAYS = 31;
  const daysApart = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000;
  /** Phiếu của sổ (bản GET) nghi trùng với phiếu sắp ghi `amountVnd` ngày `dateIso`: phiếu ngày gần nhất, hoặc null. @returns {{ pid?: unknown, date: string } | null} */
  function nearReceipt(receipts, amountVnd, dateIso) {
    const amount = String(amountVnd);
    let best = /** @type {any} */ (null), bestGap = Infinity;
    for (const item of receipts ?? []) {
      if (item.voided != null || item.voided_on != null || item.voided_by_event != null) continue;
      if (!item.date || String(item.amount_vnd) !== amount) continue;
      const gap = daysApart(item.date, dateIso);
      if (gap <= RECEIPT_DUPLICATE_DAYS && gap < bestGap) { best = item; bestGap = gap; }
    }
    return best;
  }
  function parseReceiptPaste(text, todayIso, { receipts = [] } = {}) {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const rows = [], errors = [], warnings = [];
    let monthFirst = /** @type {number | null} */ (null);   // dòng ghi ngày kiểu tháng/ngày (phần sau > 12): dấu hiệu cả bảng có thể đảo
    for (const [index, raw] of lines.entries()) {
      const line = index + 1;
      const cells = raw.split("\t").map(cell => cell.trim());
      if (!cells.some(Boolean)) continue;
      const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cells[0]);
      let date;
      try { date = parseCellEdit("event_date", cells[0], null); } catch {
        if (!rows.length && !errors.length && !/\d/.test(cells[0])) continue;   // dòng tiêu đề
        if (parts && Number(parts[1]) <= 12 && Number(parts[2]) > 12) monthFirst ??= line;
        errors.push(`Dòng ${line}: ngày “${cells[0]}” phải dạng dd/mm/yyyy.`);
        continue;
      }
      if (todayIso && date > todayIso) { errors.push(`Dòng ${line}: ngày ${cells[0]} sau hôm nay.`); continue; }
      let amount;
      try { amount = parseVnd(String(cells[1] ?? "").replace(/\s*(đ|₫|vnđ|vnd)$/i, "")); } catch { amount = null; }
      if (amount === null || amount <= 0n || amount > 9223372036854775807n) { errors.push(`Dòng ${line}: “${cells[1] ?? ""}” không đọc được thành số tiền.`); continue; }
      const kind = cells[2] ?? "";
      const method = kind ? PASTE_METHODS.find(name => name.localeCompare(kind, "vi", { sensitivity: "base" }) === 0) : "THU TIỀN";
      if (!method && kind.localeCompare("CẤN TRỪ", "vi", { sensitivity: "base" }) === 0) { errors.push(`Dòng ${line}: cấn trừ phải ghi từng phiếu (chọn sổ lấy tiền).`); continue; }
      if (!method) { errors.push(`Dòng ${line}: hình thức “${kind}” không hiểu. Cột 3 để trống (THU TIỀN) hoặc ghi THU TIỀN, ỨNG TRƯỚC, KHÁC.`); continue; }
      const reference = cells.slice(3).filter(Boolean).join(" · ").slice(0, 500) || null;
      const day = Number(parts?.[1] ?? 0), month = Number(parts?.[2] ?? 0);
      const near = nearReceipt(receipts, amount, date);
      const twin = rows.filter(row => row.amountVnd === amount && row.reference === reference && daysApart(row.date, date) <= RECEIPT_DUPLICATE_DAYS)
        .sort((a, b) => daysApart(a.date, date) - daysApart(b.date, date))[0];
      rows.push({ line, date, method, amountVnd: amount, reference, doubt: receiptDoubt(amount), doubtText: receiptDoubtText(amount),
        maybeSwapped: day <= 12 && month <= 12 && day !== month,
        duplicate: near ? { pid: near.pid ?? null, date: near.date } : twin ? { line: twin.line, date: twin.date } : null });
    }
    if (!rows.length && !errors.length) errors.push("Chưa có dòng nào. Chép các cột ngày, số tiền (và hình thức, tham chiếu nếu có) rồi dán.");
    const swapped = rows.filter(row => row.maybeSwapped);
    if (monthFirst && swapped.length) {
      warnings.push(`Dòng ${monthFirst} ghi ngày kiểu tháng/ngày: bảng có thể đang ghi tháng trước ngày. Kiểm ngày của dòng ${swapped.map(row => row.line).join(", ")} (cả ngày và tháng đều ≤ 12, máy đọc là ngày/tháng).`);
    }
    const months = [...new Set(rows.map(row => row.date.slice(0, 7)))].sort();
    if (months.length > 1) warnings.push(`Các phiếu nằm ở ${months.length} tháng: ${months.map(key => `${Number(key.slice(5))}/${key.slice(0, 4)}`).join(", ")}. Kiểm lại nếu đây là một lần chép.`);
    return { rows, errors, warnings };
  }

  function offsetErrorMessage(code, detail) {
    if (code === "OFFSET_EXCEEDS_CREDIT") {
      const credit = detail && typeof detail.available_credit_vnd === "string" ? vnd(detail.available_credit_vnd) : null;
      return credit === null ? "Sổ lấy tiền không đủ dư" : `Sổ lấy tiền chỉ còn dư ${formatVnd(credit)}`;
    }
    return OFFSET_MESSAGES[code] ?? "Không ghi được cấn trừ";
  }

  function parseOffsetResult(result) {
    if (!result || typeof result !== "object") throw new Error("Invalid offset result");
    const receipt = result.target_receipt ?? {};
    return { pairId: idText(result.offset_pair_id), sourceCustomerId: idText(result.source_customer_id),
      targetCustomerId: idText(result.target_customer_id), sourceVersion: idText(result.source_version),
      targetVersion: idText(result.target_version), sourcePid: String(result.source_pid), targetPid: String(result.target_pid),
      overpaymentVnd: receipt.overpayment_vnd === undefined ? 0n : vnd(receipt.overpayment_vnd) };
  }

  function parseOffsetLink(receipt) {
    if (receipt.offset_pair_id === null || receipt.offset_pair_id === undefined) return null;
    return { pairId: idText(receipt.offset_pair_id), counterpartyCustomerId: idText(receipt.counterparty_customer_id),
      counterpartyName: String(receipt.counterparty_name) };
  }

  // PHU-PHI-01: cụm cột phụ phí của một chuyến/dòng sổ gốc, từ fee_lines của server (chỉ để hiện).
  // own[i] = tổng các khoản của cột riêng thứ i (null khi không có khoản); other = các khoản còn lại (cột Khác).
  const feeSum = lines => lines.length ? lines.reduce((sum, line) => sum + vnd(String(line.amount_vnd), true), 0n) : null;
  function feeCells(lines, columnIds) {
    const list = Array.isArray(lines) ? lines : [];
    const ids = columnIds.map(Number);
    const other = list.filter(line => !ids.includes(Number(line.fee_type_id)));
    return { own: ids.map(id => feeSum(list.filter(line => Number(line.fee_type_id) === id))),
      otherVnd: feeSum(other), otherCount: other.length, totalVnd: feeSum(list) };
  }
  // Dòng Tổng tháng: tổng từng cột phụ phí của mọi chuyến trong tháng (null khi cột trống cả tháng).
  function feeColumnTotals(lineLists, columnIds) {
    const cells = lineLists.map(lines => feeCells(lines, columnIds));
    const total = pick => { const values = cells.map(pick).filter(value => value !== null);
      return values.length ? values.reduce((sum, value) => sum + value, 0n) : null; };
    return { own: columnIds.map((_, index) => total(cell => cell.own[index])), otherVnd: total(cell => cell.otherVnd) };
  }
  // Tổng cột đơn giá đã biết; không tính chuyến chờ kiểm, đã loại hoặc đã xóa. Trống cả cột vẫn là null.
  // VAT-SO-01: cơ sở VAT của sổ ở một tháng ("yyyy-mm") theo danh sách mốc của GET (cũ → mới): mốc cuối có from_month ≤ tháng.
  // Không mốc nào hay mốc "none" thì null (sổ không VAT ở tháng đó).
  function vatAt(settings, monthKey) {
    let best = /** @type {{ from: string, base: unknown } | null} */ (null);
    for (const row of Array.isArray(settings) ? settings : []) {
      const from = String(row.from_month ?? '').slice(0, 7);
      if (from <= monthKey && (best === null || from >= best.from)) best = { from, base: row.base };
    }
    return best?.base === 'price' || best?.base === 'row' ? best.base : null;
  }
  // Khung xem trước giá/phụ phí của tháng có VAT: số trước → sau chỉ cộng phần trước thuế; VAT do máy chủ tính khi ghi.
  const VAT_PREVIEW_NOTE = "(chưa gồm VAT của phần đổi, máy chủ cộng khi ghi)";
  const hasVat = settings => (Array.isArray(settings) ? settings : []).some(row => row.base === 'price' || row.base === 'row');
  // Tổng cột VAT của tháng: cộng vat_vnd máy chủ trả cho chuyến web đã tính tiền và dòng sổ gốc (VAT-SO-02); không dòng nào
  // có VAT thì null (ô trống). Trang không tự tính VAT.
  function vatTotal(trips, legacyRows = []) {
    const values = [...trips.filter(row => row.status === 'confirmed' && !row.deleted),
      ...legacyRows.filter(row => row.kind === 'trip' && !row.current?.deleted)]
      .filter(row => row.vat_vnd != null).map(row => row.vat_vnd);
    return values.length ? values.reduce((sum, value) => sum + vnd(String(value), true), 0n) : null;
  }
  // Thành tiền hiện trên sổ của một dòng sổ gốc: số đang tính nợ (hay số chép từ Sheet) cộng VAT của tháng, giữ dạng chuỗi VND.
  function legacyShown(baseVnd, row) {
    if (baseVnd == null || row?.vat_vnd == null || !/^-?\d+$/.test(String(baseVnd))) return baseVnd;
    return (BigInt(baseVnd) + BigInt(row.vat_vnd)).toString();
  }
  function unitPriceTotal(trips, legacyRows) {
    const prices = [...trips.filter(row => row.status === 'confirmed' && !row.deleted).map(row => row.unit_price_vnd),
      ...legacyRows.filter(row => row.kind === 'trip' && !row.current?.deleted).map(row =>
        row.editable && row.current ? row.current.unit_price_vnd
          : /^-?\d+$/.test(row.display?.unit_price ?? '') ? row.display.unit_price : null)]
      .filter(value => value != null && value !== '');
    return prices.length ? prices.reduce((sum, value) => sum + vnd(String(value), true), 0n) : null;
  }
  // Tách phụ phí theo bảng PS (specs/v7-phu-phi-tu-ps.md): chỉ đổi loại. Trang chỉ ghi "Tổng tiền không đổi"
  // khi mọi chuyến có tổng trước = sau; lệch một chuyến thì same = false và không cho tách.
  function planPsFees(ready) {
    const list = Array.isArray(ready) ? ready : [];
    let totalVnd = 0n;
    let fills = 0;
    for (const item of list) {
      const before = feeSum(item.before ?? []);
      const after = feeSum(item.after ?? []);
      // MAY-PS-01: dòng sổ gốc chỉ ghi đủ khoản đã tính sẵn trong TOTAL, server giữ nguyên TOTAL.
      if (item.fill === true && after !== null) { fills += 1; totalVnd += after; continue; }
      if (before === null || before !== after) return { count: list.length, totalVnd: null, same: false, fills: 0 };
      totalVnd += before;
    }
    return { count: list.length, totalVnd, same: list.length > 0, fills };
  }
  // Ô PS số lẻ (PS_BAD_AMOUNT), ví dụ =631579/2 = "315789.5": Sheet định dạng #,##0 hiện tròn 315.790 nên chỉ số thô thì
  // người dùng không tìm được ô. Chỉ để hiện chữ; không bao giờ thành tiền (specs/v7-phu-phi-tu-ps.md: không tự làm tròn).
  function psOddText(raw) {
    const parts = /^(\d+)\.(\d+)$/.exec(String(raw ?? "").trim());
    if (!parts) return null;
    const whole = BigInt(parts[1]);
    return { exact: `${formatVnd(whole)},${parts[2]}`, shown: formatVnd(parts[2][0] >= "5" ? whole + 1n : whole) };
  }
  // Hộp trả lời phụ phí phát sinh: Thành tiền trước → sau nếu phụ phí của chuyến bằng số bảng chi phí ghi. Chỉ tính khi Thành tiền
  // đúng bằng đơn giá + phụ phí đang tính; thiếu số, sổ cộng VAT hay dòng sổ gốc tính khác thì null, không đoán.
  function psFeePreview(amount, unitPrice, webFee, psFee) {
    const [beforeVnd, unit, web, ps] = [amount, unitPrice, webFee ?? "0", psFee].map(value => value == null || value === "" ? null : BigInt(value));
    return beforeVnd === null || unit === null || web === null || ps === null || beforeVnd !== unit + web ? null : { beforeVnd, afterVnd: unit + ps };
  }
  const feeLinesText = (lines, nameOf) => (lines ?? []).map(line => `${nameOf(line.fee_type_id)} ${formatVnd(vnd(String(line.amount_vnd), true))}`).join(" + ");
  // Số phụ phí gõ tay: trống → null (chỉ ô cột riêng: xóa trắng); khác 0; dấu theo loại (feeSign ở so-khach-v7-phi-model.js); "domestic" là ô Nội địa.
  function parseFeeInput(text, sign, { allowBlank = false } = {}) {
    const value = String(text ?? "").trim().replace(/\s+/g, "");
    if (!value) { if (allowBlank) return null; throw new Error("Nhập số tiền khác 0"); }
    let amount;
    try { amount = value.startsWith("-") ? -parseVnd(value.slice(1)) : parseVnd(value.replace(/^\+/, "")); }
    catch { throw new Error("Số tiền không đọc được"); }
    if (amount === 0n) throw new Error("Nhập số tiền khác 0");
    if (sign === "subtract") return amount > 0n ? -amount : amount;
    if (sign === "domestic" && amount < 0n) throw new Error("Nội địa nhập số dương");
    if (sign === "negative" && amount > 0n) throw new Error("Giảm trừ nhập số âm");
    if (sign === "positive" && amount < 0n) throw new Error("Loại này nhập số dương — số âm chọn loại Giảm trừ");
    return amount;
  }

  // DEBIT-NOTE-01 + DEBIT-NOTE-02 (mẫu Debit Note v3 sếp duyệt 30/10/2026, specs/v7-debit-note.md): chứng từ của một
  // tháng công nợ — chỉ các chuyến của tháng. Mọi con số trên chứng từ tính ở đây từ dòng chi tiết, không nhập tay.
  // Danh mục loại phí in trên chứng từ, đúng thứ tự cột. Tám loại đầu theo đặc tả v3; bốn loại sau là loại phụ phí sổ web
  // đang có mà danh mục v3 chưa có, chỉ thành cột khi phát sinh (CÒN MỞ: sếp gán vào tám loại hay giữ).
  const DN_FEES = [
    { code: "LUMP_SUM", en: "UNIT PRICE", cn: "单价" }, { code: "STORAGE", en: "STORAGE", cn: "早装产生费用" },
    { code: "TRUCKING", en: "TRUCKING", cn: "拼柜" }, { code: "GENSET", en: "GENERATOR / ELECTRICITY FEE", cn: "发电机/电费" },
    { code: "OVERSTAY", en: "OVERSTAY", cn: "押车" }, { code: "HC_FEE", en: "HC FEE", cn: "卫生证" },
    { code: "CANCELLATION", en: "CANCELLATION FEE", cn: "取消订柜费" }, { code: "AMENDMENT", en: "AMD FEE", cn: "改单费" },
    { code: "INSURANCE", en: "INSURANCE", cn: "保险", extra: true }, { code: "INSPECTION", en: "INSPECTION (O+CD+VS)", cn: "检验费", extra: true },
    { code: "OTHER", en: "OTHER FEES", cn: "其他费用", extra: true }, { code: "DISCOUNT", en: "DISCOUNT", cn: "折扣", extra: true },
    { code: "OCEAN_FREIGHT", en: "OCEAN FREIGHT (PAID BY CUSTOMER)", cn: "海运费(客户自付)", extra: true },   // COT-CUOC-TAU-01: khoản trừ
    { code: "OCEAN_PAID", en: "OCEAN FREIGHT (PAID ON BEHALF)", cn: "代付海运费", extra: true },   // CUOC-TAU-TRA-HO-01: công ty trả, thu lại
  ];
  const dnFold = text => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
  // Tên loại phụ phí trên sổ web → mã loại phí trên chứng từ. Neo = 押车 (OVERSTAY), Điện = GENSET, Ghép = 拼柜 (TRUCKING).
  const FEE_RULES = /** @type {[RegExp, string][]} */ ([[/^(neo|overstay|epxe)/, "OVERSTAY"], [/^(dien|phidien|genset|generator|electric)/, "GENSET"],
    [/^(ghep|dongghep|trucking)/, "TRUCKING"], [/^(health|hc|vesinh)/, "HC_FEE"], [/^(storage|luukho|luubai|dongsom)/, "STORAGE"],
    [/^(huy|phihuy|cancel)/, "CANCELLATION"], [/^(amd|amend|suabill|suadon|doibill)/, "AMENDMENT"], [/^(baohiem|insurance)/, "INSURANCE"],
    [/^(kiemdinh|inspection)/, "INSPECTION"], [/^(giamtru|discount)/, "DISCOUNT"], [/^cuoctautraho/, "OCEAN_PAID"], [/^cuoctau/, "OCEAN_FREIGHT"]]);
  const dnFeeCode = name => FEE_RULES.find(([pattern]) => pattern.test(dnFold(name)))?.[1] ?? "OTHER";

  // Số container theo ISO 6346: 3 chữ chủ, 1 chữ loại (U/J/Z/R), 6 số, 1 chữ số kiểm tra.
  function containerCheck(value) {
    const id = String(value ?? "").toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z]{3}[UJZR]\d{7}$/.test(id)) return { id, valid: false, reason: "format" };
    let sum = 0;
    for (let index = 0; index < 10; index++) {
      let value = index < 4 ? id.charCodeAt(index) - 55 : Number(id[index]);
      if (index < 4) value += Math.floor((value - 1) / 10);   // bảng chữ ISO bỏ 11, 22, 33
      sum += value * 2 ** index;
    }
    const expected = sum % 11 % 10;
    return { id, valid: expected === Number(id[10]), reason: expected === Number(id[10]) ? null : "check", expected };
  }

  // Số tiền bằng chữ tiếng Anh: SAY VIETNAM DONG … ONLY; nhóm tỷ/triệu/nghìn, 21–99 có gạch nối, không dùng AND.
  const WORD_ONES = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE",
    "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
  const WORD_TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
  function wordsBelowThousand(number) {
    const parts = [];
    if (number >= 100) parts.push(WORD_ONES[Math.floor(number / 100)], "HUNDRED");
    const rest = number % 100;
    if (rest >= 20) parts.push(WORD_TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${WORD_ONES[rest % 10]}` : ""));
    else if (rest > 0) parts.push(WORD_ONES[rest]);
    return parts.join(" ");
  }
  function vndInWords(amountVnd) {
    if (typeof amountVnd !== "bigint" || amountVnd < 0n || amountVnd >= 10n ** 15n) return null;
    if (amountVnd === 0n) return "SAY VIETNAM DONG ZERO ONLY";
    const parts = [];
    let rest = amountVnd;
    for (const [size, label] of /** @type {[bigint, string][]} */ ([[10n ** 12n, "TRILLION"], [10n ** 9n, "BILLION"], [10n ** 6n, "MILLION"], [1000n, "THOUSAND"], [1n, ""]])) {
      const group = rest / size;
      rest %= size;
      if (group > 0n) parts.push(wordsBelowThousand(Number(group)), label);
    }
    return `SAY VIETNAM DONG ${parts.filter(Boolean).join(" ")} ONLY`;
  }

  // Tỷ giá VND/USD: số nguyên dương, cho phép dấu phẩy ngăn nghìn.
  function parseRate(text) {
    const value = String(text ?? "").trim();
    if (!/^(\d{1,3}(,\d{3})+|\d+)$/.test(value)) return null;
    const rate = BigInt(value.replace(/,/g, ""));
    return rate > 0n ? rate : null;
  }
  // Quy đổi một lần trên tổng: tổng VND ÷ tỷ giá, làm tròn nửa lên 2 số lẻ. Trả về số cent (BigInt).
  function usdCents(totalVnd, rate) {
    if (typeof totalVnd !== "bigint" || typeof rate !== "bigint" || rate <= 0n || totalVnd < 0n) return null;
    return (totalVnd * 200n + rate) / (2n * rate);
  }
  const usdText = cents => typeof cents !== "bigint" ? "" : `${(cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${String(cents % 100n).padStart(2, "0")}`;

  // Ngày trên chứng từ: "01 Dec 2025" — tháng tiếng Anh, không theo ngôn ngữ máy.
  const DN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const isIsoDay = iso => {
    const text = String(iso ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const date = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
  };
  const validDay = isIsoDay;
  const dnDate = iso => isIsoDay(iso) ? `${iso.slice(8, 10)} ${DN_MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : "";
  const dnPeriod = monthKey => `${DN_MONTHS[Number(monthKey.slice(5, 7)) - 1]} ${monthKey.slice(0, 4)}`;
  function addDays(iso, days) {
    if (!isIsoDay(iso) || !Number.isInteger(days)) return null;
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  // Danh mục nơi đóng hàng và cảng đến (DIA-DIEM-01): tên chuẩn chữ Latin kèm tên tiếng Trung đã đối chiếu nguồn bên Trung
  // (Bộ Thương mại TQ, Baidu Baike, chính quyền Quảng Tây). Tỉnh theo ranh giới trước 7/2025 cho khớp Sheet. Huyện chưa có
  // nguồn Trung hoặc tên Nôm hiếm (Chợ Gạo, Cái Bè) chỉ in tên tỉnh. Chuẩn chính tả: "Dak Lak", không "DAKLAK".
  const DN_PLACES = [
    { en: "Dak Lak", cn: "多乐省", aliases: ["Daklak"] }, { en: "Dak Nong", cn: "得农省", aliases: ["Daknong"] }, { en: "Gia Lai", cn: "嘉莱省" }, { en: "Kon Tum", cn: "昆嵩省", aliases: ["Kontum"] },
    { en: "Lam Dong", cn: "林同省" }, { en: "Binh Phuoc", cn: "平福省" }, { en: "Binh Duong", cn: "平阳省" }, { en: "Dong Nai", cn: "同奈省" },
    { en: "Tay Ninh", cn: "西宁省" }, { en: "Ho Chi Minh", cn: "胡志明市", aliases: ["TP HCM", "HCM"] }, { en: "Long An", cn: "隆安省" },
    { en: "Tien Giang", cn: "前江省" }, { en: "Ben Tre", cn: "槟椥省" }, { en: "Vinh Long", cn: "永隆省" }, { en: "Tra Vinh", cn: "茶荣省" },
    { en: "Dong Thap", cn: "同塔省" }, { en: "An Giang", cn: "安江省" }, { en: "Can Tho", cn: "芹苴市" }, { en: "Hau Giang", cn: "后江省" },
    { en: "Soc Trang", cn: "朔庄省" }, { en: "Kien Giang", cn: "坚江省" }, { en: "Bac Lieu", cn: "薄辽省" }, { en: "Ca Mau", cn: "金瓯省" },
    { en: "Khanh Hoa", cn: "庆和省" }, { en: "Phu Yen", cn: "富安省" }, { en: "Binh Dinh", cn: "平定省" }, { en: "Quang Nam", cn: "广南省" },
    { en: "Quang Ngai", cn: "广义省" }, { en: "Binh Thuan", cn: "平顺省" }, { en: "Ninh Thuan", cn: "宁顺省" },
    { en: "Ba Ria - Vung Tau", cn: "巴地头顿省", aliases: ["Vung Tau", "V Tau"] },
    { en: "Phan Thiet", cn: "平顺省潘切市" }, { en: "Tanh Linh", cn: "平顺省性灵县" }, { en: "Bac Binh", cn: "平顺省北平县" },
    { en: "Trang Bom", cn: "同奈省壮奔县", aliases: ["Bau Ham"] }, { en: "Dinh Quan", cn: "同奈省定贯县", aliases: ["D Quan"] }, { en: "Tan Phu", cn: "同奈省新富县" },
    { en: "Cam My", cn: "同奈省锦美县" }, { en: "Long Thanh", cn: "同奈省隆城县" }, { en: "Long Khanh", cn: "同奈省隆庆市" },
    { en: "Dong Xoai", cn: "平福省同帅市" }, { en: "Hon Quan", cn: "平福省" }, { en: "Tan Uyen", cn: "平阳省新渊市" },
    { en: "Phu Giao", cn: "平阳省富教县" }, { en: "Dau Tieng", cn: "平阳省油汀县" }, { en: "Cu Chi", cn: "胡志明市古芝县" },
    { en: "Hoc Mon", cn: "胡志明市福门县" }, { en: "Chau Duc", cn: "巴地头顿省周德县" }, { en: "Bao Loc", cn: "林同省保禄市" },
    { en: "Buon Ho", cn: "多乐省" }, { en: "Krong Pac", cn: "多乐省克容帕县", aliases: ["Krong Pak"] }, { en: "Tan An", cn: "隆安省新安市" }, { en: "Tam Vu", cn: "隆安省" },
    { en: "Cao Lanh", cn: "同塔省" }, { en: "Tan Chau", cn: "西宁省" }, { en: "Cho Gao", cn: "前江省" }, { en: "Cai Be", cn: "前江省" },
  ];
  // Viết tắt tỉnh/huyện ở cuối tên kho trên Sheet ("KIM CƯƠNG TB"). BT bỏ ngoài vì vừa là Bến Tre vừa là Bình Thuận.
  const DN_PLACE_ABBR = { tb: "Trang Bom", dq: "Dinh Quan", bp: "Binh Phuoc", vt: "Ba Ria - Vung Tau", tg: "Tien Giang", pt: "Phan Thiet",
    bd: "Binh Duong", dn: "Dong Nai", tn: "Tay Ninh", la: "Long An", dt: "Dong Thap" };
  // Cảng đến của chuyến cảng và cửa khẩu của chuyến bộ. Cửa khẩu in theo cặp tên Trung "bên Trung—bên Việt" như văn bản bên Trung.
  const DN_PORTS = [
    { en: "Shanghai", cn: "上海港" }, { en: "Shekou", cn: "深圳蛇口港" }, { en: "Zhapu", cn: "嘉兴乍浦港" }, { en: "Qingdao", cn: "青岛港" },
    { en: "Dalian", cn: "大连港" }, { en: "Xiamen", cn: "厦门港" }, { en: "Hong Kong", cn: "香港" },
    { en: "Kaohsiung", cn: "高雄港", aliases: ["Kaohsiung - Taiwan"] }, { en: "Tianjin", cn: "天津港" }, { en: "Nansha", cn: "广州南沙港" },
    { en: "Port Klang", cn: "巴生港" }, { en: "Port Klang North Port", cn: "巴生北港", aliases: ["N-Port Klang"] },
    { en: "Port Klang Westport", cn: "巴生西港", aliases: ["W-Port Klang"] }, { en: "Singapore", cn: "新加坡港" }, { en: "Qinzhou", cn: "钦州港" },
    { en: "Ningbo", cn: "宁波港" }, { en: "Qinhuangdao", cn: "秦皇岛港" }, { en: "Lianyungang", cn: "连云港" }, { en: "Taicang", cn: "太仓港" },
    { en: "Humen", cn: "东莞虎门港" }, { en: "Shenzhen", cn: "深圳港" }, { en: "Yantian", cn: "深圳盐田港" }, { en: "Guangzhou", cn: "广州港" },
    { en: "Huangpu", cn: "广州黄埔港" }, { en: "Fangcheng", cn: "防城港" }, { en: "Haikou", cn: "海口港" },
    { en: "Pingxiang", cn: "凭祥" }, { en: "Dongxing", cn: "东兴" }, { en: "Hekou", cn: "河口" },
    { en: "Lao Cai", cn: "河口—老街口岸" }, { en: "Thanh Thuy", cn: "天保—清水口岸" }, { en: "Huu Nghi", cn: "友谊关—友谊口岸" },
    { en: "Chi Ma", cn: "爱店—支码口岸" }, { en: "Ta Lung", cn: "水口—驮隆口岸" }, { en: "Coc Nam", cn: "弄尧—谷南口岸" },
    { en: "Mong Cai", cn: "东兴—芒街口岸", aliases: ["Mong Cai - Dong Hung"] }, { en: "Tan Thanh", cn: "浦寨—新清口岸" },
  ];
  const titleCase = text => String(text ?? "").trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s(\-/])([a-z])/g, (_, lead, char) => lead + char.toUpperCase());
  const dnWords = text => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean);
  const entryOf = item => typeof item === "string" ? { en: item, cn: "" } : item;
  // Tên kho có địa danh ở đầu hoặc cuối ("CỬU LONG - BẾN TRE", "KIM CƯƠNG TB") → mục danh mục của địa danh đó. Địa danh nằm giữa
  // tên ("KHO BÌNH THUẬN PHÁT") không tính: đó là tên công ty.
  function placeInside(words, entries) {
    const phrases = entries.flatMap(entry => [entry.en, ...(entry.aliases ?? [])].map(name => ({ words: dnWords(name), entry })))
      .sort((a, b) => b.words.length - a.words.length);
    const same = (list, at, words) => words.every((word, index) => list[at + index] === word);
    const core = words.slice();
    while (core.length > 1 && /^\d+$/.test(core.at(-1))) core.pop();
    const abbr = core.length > 1 ? DN_PLACE_ABBR[core.at(-1)] : undefined;
    for (const list of abbr ? [core, core.slice(0, -1)] : [core]) {
      const fits = phrase => phrase.words.length <= list.length;
      const found = [phrases.find(phrase => fits(phrase) && same(list, list.length - phrase.words.length, phrase.words)),
        phrases.find(phrase => fits(phrase) && same(list, 0, phrase.words))].filter(Boolean);
      // Có cả hai đầu ("KRÔNG PẮC-DAK LAK") thì lấy địa danh cụ thể hơn: tên Trung dài hơn là có cả huyện.
      if (found.length) return found.map(phrase => phrase.entry).sort((a, b) => b.cn.length - a.cn.length)[0];
    }
    return abbr ? entries.find(entry => entry.en === abbr) ?? null : null;
  }
  // Một tên nơi (có thể "GIA LAI + DAK LAK") → chữ chuẩn, tên tiếng Trung và cờ có trong danh mục. Ngoài danh mục thì giữ chữ
  // gốc; nếu đọc được địa danh trong tên kho thì vẫn kèm tên Trung của địa danh đó.
  function dnPlace(raw, list) {
    const entries = list.map(entryOf);
    const catalog = new Map(entries.flatMap(entry => [entry.en, ...(entry.aliases ?? [])].map(name => [dnFold(name), entry])));
    const parts = String(raw ?? "").split("+").map(part => part.trim()).filter(Boolean);
    const named = parts.map(part => catalog.get(dnFold(part)) ?? null);
    const cn = parts.map((part, index) => named[index]?.cn || (list === DN_PLACES ? placeInside(dnWords(part), entries)?.cn ?? "" : ""));
    return { text: parts.map((part, index) => named[index]?.en ?? titleCase(part)).join(" + "), cn: cn.filter(Boolean).join(" + "),
      known: parts.length > 0 && named.every(Boolean) };
  }
  // Chữ in trên chứng từ: tên chuẩn rồi tên Trung ("Shanghai  上海港").
  const dnPlaceText = place => [place.text, place.cn].filter(Boolean).join("  ");

  // Ô tiền của một dòng ở cột loại phí `code`: dòng container có LUMP-SUM và phí theo loại; dòng phí không gắn container
  // chỉ có số tiền ở đúng cột loại của nó. null = không có khoản.
  const dnCell = (code, item) => item.fees ? (code === "LUMP_SUM" ? item.lumpSumVnd : item.fees[code] ?? null) : item.code === code ? item.amountVnd : null;
  const sumOrNull = list => list.some(value => value === null) ? null : list.reduce((sum, value) => sum + value, 0n);

  function debitNote(ledger, monthKey, feeTypes = []) {
    const month = row => String(row.month ?? "").slice(0, 7);
    const names = new Map(feeTypes.map(type => [Number(type.id), type.name]));
    const money = value => value === null || value === undefined ? null : vnd(String(value), true);
    const containers = [], extras = [];
    const add = (info, lines, lumpSumVnd, sourceVnd, feeOnly) => {
      const list = Array.isArray(lines) ? lines : [];
      if (feeOnly) {   // dòng phí không gắn container (phí lẻ): mỗi khoản một dòng ADDITIONAL CHARGES
        if (list.length) for (const line of list) extras.push({ date: info.date, code: dnFeeCode(names.get(Number(line.fee_type_id))),
          note: String(line.note ?? "").trim(), amountVnd: vnd(String(line.amount_vnd), true) });
        else extras.push({ date: info.date, code: "OTHER", note: "", amountVnd: sourceVnd });
        return;
      }
      const fees = {};
      for (const line of list) {
        const code = dnFeeCode(names.get(Number(line.fee_type_id)));
        fees[code] = (fees[code] ?? 0n) + vnd(String(line.amount_vnd), true);
      }
      const feesVnd = Object.values(fees).reduce((sum, value) => sum + value, 0n);
      const amountVnd = lumpSumVnd === null ? null : lumpSumVnd + feesVnd;   // thành tiền = LUMP-SUM + phí của dòng
      containers.push({ ...info, container: containerCheck(info.container).id, place: dnPlace(info.origin, DN_PLACES),
        port: dnPlace(info.destination, DN_PORTS), lumpSumVnd, fees, feesVnd, amountVnd,
        mismatch: amountVnd !== null && sourceVnd !== null && amountVnd !== sourceVnd });
    };
    for (const row of ledger.legacy_rows ?? []) {
      if (row.kind !== "trip" || month(row) !== monthKey || row.current?.deleted) continue;
      const cur = row.editable && row.current ? row.current : null, d = row.display ?? {};
      const lumpSumVnd = cur ? money(cur.unit_price_vnd) : /^\d+$/.test(d.unit_price ?? "") ? vnd(d.unit_price) : null;
      const sourceVnd = cur ? (cur.unit_price_vnd == null && cur.counted_vnd === "0" ? null : money(cur.counted_vnd))
        : (d.flags ?? []).includes("MISSING_PRICE") ? null : money(row.source_total_vnd);
      const info = cur ? { container: cur.container, carrier: cur.carrier, shipper: cur.shipper, date: cur.event_date, origin: cur.origin, destination: cur.destination }
        : { container: d.container, carrier: d.carrier, shipper: d.shipper, date: d.date, origin: d.from, destination: d.to };
      add(info, row.fee_lines, lumpSumVnd, sourceVnd, !info.container);
    }
    let pendingCount = 0;
    for (const trip of ledger.trips ?? []) {
      if (month(trip) !== monthKey || trip.deleted) continue;
      if (trip.status !== "confirmed") { if (trip.status === "pending_review") pendingCount++; continue; }
      const info = { container: trip.container, carrier: trip.carrier, shipper: trip.shipper, date: trip.event_date, origin: trip.origin, destination: trip.destination };
      add(info, trip.fee_lines, trip.is_missing_price ? null : money(trip.unit_price_vnd), trip.is_missing_price ? null : money(trip.amount_vnd), trip.is_fee_only === true);
    }
    const day = row => validDay(row.date) ? String(row.date).slice(0, 10) : "9999";
    const byDay = list => list.map((row, index) => ({ row, index })).sort((a, b) => day(a.row).localeCompare(day(b.row)) || a.index - b.index).map(item => item.row);
    const rows = byDay(containers).map((row, index) => ({ ...row, no: index + 1 }));
    const charges = byDay(extras);
    const all = [...rows, ...charges];
    // LUMP-SUM luôn là cột; loại khác thành cột khi có ô khác 0 (kể cả dòng phí không gắn container).
    const columnTotal = code => code === "LUMP_SUM" ? sumOrNull(rows.map(row => row.lumpSumVnd))
      : sumOrNull(all.filter(item => item.fees || item.code === code).map(item => item.fees ? item.fees[code] ?? 0n : item.amountVnd));
    const used = DN_FEES.filter(fee => fee.code === "LUMP_SUM" || all.some(item => { const value = dnCell(fee.code, item); return value !== null && value !== 0n; }));
    const lumpSumVnd = columnTotal("LUMP_SUM");
    const containerFeesVnd = rows.reduce((sum, row) => sum + row.feesVnd, 0n);
    const additionalVnd = sumOrNull(charges.map(item => item.amountVnd));
    const totalVnd = sumOrNull([...rows.map(row => row.amountVnd), additionalVnd]);
    const groups = new Map();
    for (const row of rows) {
      const item = groups.get(row.port.text) ?? { port: row.port.text, portCn: row.port.cn, containers: 0, lumps: [], otherVnd: 0n };
      item.containers++; item.lumps.push(row.lumpSumVnd); item.otherVnd += row.feesVnd;
      groups.set(row.port.text, item);
    }
    const summary = [...groups.values()].map(item => ({ port: item.port, portCn: item.portCn, containers: item.containers,
      lumpSumVnd: sumOrNull(item.lumps), otherVnd: item.otherVnd }))
      .sort((a, b) => b.containers - a.containers || a.port.localeCompare(b.port));
    const otherVnd = additionalVnd === null ? null : containerFeesVnd + additionalVnd;
    const subtotalVnd = lumpSumVnd === null || otherVnd === null ? null : lumpSumVnd + otherVnd;
    const adjustmentCount = (ledger.adjustments ?? []).filter(row => month(row) === monthKey && row.legacy_row_id == null).length;
    const missingCount = rows.filter(row => row.lumpSumVnd === null).length + charges.filter(item => item.amountVnd === null).length;
    const column = fee => ({ ...fee, totalVnd: columnTotal(fee.code) });
    return { monthKey, period: dnPeriod(monthKey), rows, charges, feeColumns: used.map(column),
      excelColumns: DN_FEES.filter(fee => !fee.extra || used.includes(fee)).map(column),
      summary, additionalVnd: charges.length ? additionalVnd : null, lumpSumVnd, otherVnd, subtotalVnd, totalVnd, containerCount: rows.length,
      complete: all.length > 0 && missingCount === 0, missingCount, pendingCount, adjustmentCount,
      lastLoadingDate: rows.map(day).filter(value => value !== "9999").sort().at(-1) ?? null };
  }

  // Kiểm tra trước khi phát hành: "block" thì chỉ xuất được bản nháp; "warn" cần người lập xác nhận; "info" chỉ báo.
  const PHONE = /(^|\D)0\d{9}(?!\d)/;
  function debitNoteChecks(note, doc) {
    const out = [];
    const push = level => text => out.push({ level, text });
    const block = push("block"), warn = push("warn"), info = push("info");
    const blank = value => !String(value ?? "").trim();
    if (!note.rows.length && !note.charges.length) block("Tháng này không có chuyến nào để lập chứng từ.");
    if (note.missingCount) block(`${note.missingCount} dòng chưa có giá hoặc số tiền.`);
    const bad = note.rows.filter(row => !containerCheck(row.container).valid);
    if (bad.length) block(`Số container sai theo ISO 6346: ${bad.map(row => row.container || "(trống)").join(", ")}.`);
    const seen = new Map();
    for (const row of note.rows) if (row.container) seen.set(row.container, (seen.get(row.container) ?? 0) + 1);
    const twice = [...seen].filter(([, count]) => count > 1).map(([id]) => id);
    if (twice.length) block(`Container trùng trong chứng từ: ${twice.join(", ")}.`);
    const off = note.rows.filter(row => row.mismatch);
    if (off.length) block(`Thành tiền đơn giá + phí khác số trên sổ ở container: ${off.map(row => row.container).join(", ")}.`);
    if (note.subtotalVnd !== null && note.totalVnd !== null && note.subtotalVnd !== note.totalVnd) block("Subtotal trang 1 khác TOTAL DUE.");
    const missing = [["Số debit note", doc.number], ["Dịch vụ", doc.service], ["Tên bên phát hành", doc.issuer?.name], ["MST bên phát hành", doc.issuer?.taxId],
      ["Tên pháp lý của khách", doc.buyer?.legal], ["Địa chỉ của khách", doc.buyer?.address], ["Người nhận tiền", doc.payment?.beneficiary],
      ["Ngân hàng", doc.payment?.bank], ["Số tài khoản", doc.payment?.account], ["SWIFT", doc.payment?.swift]].filter(([, value]) => blank(value)).map(([label]) => label);
    if (missing.length) block(`Còn thiếu: ${missing.join(", ")}.`);
    if (!validDay(doc.issueDate)) block("Ngày phát hành chưa đúng.");
    if (!Number.isInteger(doc.paymentDays) || doc.paymentDays < 0 || doc.paymentDays > 365) block("Số ngày thanh toán phải là số nguyên từ 0 đến 365.");
    if (doc.usd?.on && (parseRate(doc.usd.rate) === null || blank(doc.usd.source) || !validDay(doc.usd.date))) block("Bật quy đổi USD nhưng thiếu tỷ giá, nguồn hoặc ngày lấy tỷ giá.");
    const texts = note.charges.map(item => item.note).concat(doc.extraTexts ?? []);
    if (texts.some(text => PHONE.test(String(text).replace(/(?<=\d)[ .-](?=\d)/g, "")))) block("Mô tả hoặc ghi chú có chuỗi giống số điện thoại.");
    if (!blank(doc.payment?.beneficiary) && !blank(doc.issuer?.name) && dnFold(doc.payment.beneficiary) !== dnFold(doc.issuer.name))
      warn("Chủ tài khoản nhận tiền khác bên phát hành.");
    if (validDay(doc.issueDate) && note.lastLoadingDate && doc.issueDate < note.lastLoadingDate)
      warn(`Ngày phát hành sớm hơn ngày đóng hàng cuối cùng (${dnDate(note.lastLoadingDate)}).`);
    const places = [...new Set(note.rows.filter(row => !row.place.known).map(row => row.place.text || "(trống)"))];
    const ports = [...new Set(note.rows.filter(row => !row.port.known).map(row => row.port.text || "(trống)"))];
    if (places.length) warn(`Nơi đóng hàng ngoài danh mục: ${places.join(", ")}.`);
    if (ports.length) warn(`Cảng đến ngoài danh mục: ${ports.join(", ")}.`);
    const zero = note.rows.filter(row => row.lumpSumVnd === 0n);
    if (zero.length) warn(`${zero.length} container có đơn giá bằng 0.`);
    const thin = note.rows.filter(row => blank(row.carrier) || blank(row.shipper) || !validDay(row.date));
    if (thin.length) warn(`${thin.length} container thiếu hãng tàu, shipper hoặc ngày đóng hàng.`);
    if (note.pendingCount) info(`${note.pendingCount} chuyến đang CHỜ KIỂM không lên chứng từ.`);
    if (note.adjustmentCount) info(`Tháng có ${note.adjustmentCount} dòng điều chỉnh, không lên chứng từ.`);
    return out;
  }
  // Số debit note gợi ý: <mã bên phát hành>-<yymm của kỳ>-001 (CÒN MỞ: quy tắc đánh số chính thức).
  // Đuôi số debit = số cuối tên sổ ("... 324" → HTH-2611-324, VAT-DEBIT-01); tên sổ không tận cùng bằng số thì 001.
  const suggestNumber = (code, monthKey, book = '') =>
    `${code}-${monthKey.slice(2, 4)}${monthKey.slice(5, 7)}-${(/(\d+)\s*$/.exec(String(book))?.[1] ?? '1').padStart(3, '0')}`;

  function parseOutgoingOffsets(list) {
    if (!Array.isArray(list)) throw new Error("Invalid outgoing offsets");
    return list.map(item => {
      const amountVnd = vnd(item.amount_vnd, true);
      if (amountVnd >= 0n) throw new Error("Outgoing offset must be negative");
      return { pairId: idText(item.offset_pair_id), pid: String(item.pid), date: item.date, amountVnd,
        voided: item.void_reason !== null && item.void_reason !== undefined, voidReason: item.void_reason ?? null,
        counterpartyCustomerId: idText(item.counterparty_customer_id), counterpartyName: String(item.counterparty_name) };
    });
  }

  // GIA-O-01 (B): chữ dán vào ô Đơn giá (chép từ Sheet/Excel: dòng cách bằng xuống dòng, cột bằng Tab) → giá từng dòng.
  // Một cột: mỗi dòng một giá, theo thứ tự. Hai cột có số container: ghép theo container (cột nào trước cũng được).
  // Dòng trống là bỏ qua (null), không phải 0; dòng cuối trống do Sheet thêm thì bỏ. Ô không đọc được thành số tiền > 0 thì lỗi kèm số dòng.
  const PASTE_CONTAINER = /^[A-Z]{4}\d{7}$/;
  // `read(raw)`: chữ một ô → chuỗi VND; null khi không đọc được; ném Error khi có câu riêng cho ô đó (ví dụ sai dấu phụ phí).
  function parsePaste(text, read) {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const rows = lines.map((line, index) => {
      const cells = line.split("\t").map(cell => cell.trim());
      return { line: index + 1, cells, containerAt: cells.findIndex(cell => PASTE_CONTAINER.test(cell.replace(/\s+/g, "").toUpperCase())) };
    });
    const filled = rows.filter(row => row.cells.some(Boolean));
    const withContainer = filled.filter(row => row.containerAt >= 0).length;
    const mode = withContainer ? "container" : "order";
    const errors = [];
    if (withContainer && withContainer !== filled.length) errors.push("Có dòng có số container, có dòng không. Chép cả cột container cho mọi dòng, hoặc chỉ cột giá.");
    const out = [];
    for (const row of rows) {
      const others = row.cells.filter((cell, index) => cell && index !== row.containerAt);
      if (others.length > 1) { errors.push(`Dòng ${row.line}: có nhiều cột. Chép một cột giá, hoặc hai cột container và giá.`); continue; }
      const container = mode === "container" && row.containerAt >= 0 ? row.cells[row.containerAt].replace(/\s+/g, "").toUpperCase() : null;
      const raw = others[0] ?? "";
      if (!raw) { out.push({ line: row.line, container, priceVnd: null }); continue; }
      let value;
      try { value = read(raw.replace(/\s*(đ|₫|vnđ|vnd)$/i, "")); }
      catch (problem) { errors.push(`Dòng ${row.line}: “${raw}”: ${problem.message}.`); continue; }
      if (value === null) { errors.push(`Dòng ${row.line}: “${raw}” không đọc được thành số tiền.`); continue; }
      out.push({ line: row.line, container, priceVnd: value });
    }
    return { mode, rows: out, errors };
  }
  function parsePricePaste(text) {
    return parsePaste(text, raw => {
      let value;
      try { value = parseVnd(raw); } catch { return null; }
      return value <= 0n || value > 9223372036854775807n ? null : value.toString();
    });
  }
  // Dán cột phụ phí riêng (PHU-PHI-01): như dán giá, đọc theo dấu của loại phí (Giảm trừ số âm). Ô 0 hay sai dấu là lỗi kèm số dòng.
  function parseFeePaste(text, sign) {
    return parsePaste(text, raw => {
      let value;
      try { value = parseFeeInput(raw, sign); }
      catch (problem) { if (/nhập số (âm|dương)/.test(problem.message)) throw problem; return null; }   // sai dấu: nói đúng lỗi
      return value < -9223372036854775807n || value > 9223372036854775807n ? null : value.toString();
    });
  }

  // Kế hoạch ghi từ chữ đã đọc. `order`: khóa dòng của bảng tháng từ dòng đang đứng trở xuống ("trip-11", "legacy-21").
  // Chỉ ghi chuyến web đã duyệt, có container, sửa được (tháng mở), chưa có giá hoặc giá khác. Dòng sổ gốc, chờ kiểm, đã loại,
  // phí lẻ, tháng khóa, container không có hoặc trùng, dòng dán thừa: nêu lý do, không ghi. Nợ trước → sau cộng đúng tiền từng
  // chuyến (đơn giá mới + phụ phí đang có, trừ Thành tiền đang tính).
  function planPricePaste(parsed, snapshot, order = []) {
    const trips = (snapshot?.trips ?? []).filter(trip => !trip.deleted);
    const legacy = (snapshot?.legacy_rows ?? []).filter(row => row.kind !== "receipt");
    const byKey = key => {
      const [kind, id] = [key.slice(0, key.indexOf("-")), key.slice(key.indexOf("-") + 1)];
      return kind === "trip" ? { kind, row: trips.find(trip => String(trip.id) === id) } : { kind, row: legacy.find(row => String(row.id) === id) };
    };
    const box = value => String(value ?? "").replace(/\s+/g, "").toUpperCase();
    const items = parsed.rows.map((pasted, index) => {
      const base = { line: pasted.line, priceVnd: pasted.priceVnd, container: pasted.container };
      if (pasted.priceVnd === null) return { ...base, status: "empty" };   // dòng trống là bỏ qua, kể cả sau chuyến cuối
      let target;
      if (parsed.mode === "container") {
        const hits = [...trips.filter(trip => box(trip.container) === pasted.container).map(row => ({ kind: "trip", row })),
          ...legacy.filter(row => box(row.current?.container ?? row.display?.container) === pasted.container).map(row => ({ kind: "legacy", row }))];
        if (hits.length !== 1) return { ...base, status: "skip", reason: hits.length ? "container có nhiều dòng trong sổ" : "không có trong sổ" };
        target = hits[0];
      } else {
        if (index >= order.length) return { ...base, status: "skip", reason: "thừa, hết chuyến trong bảng tháng" };
        target = byKey(order[index]);
      }
      const { kind, row } = target;
      const container = kind === "trip" ? row?.container : row?.current?.container ?? row?.display?.container;
      const info = { ...base, container: container || base.container, date: kind === "trip" ? row?.event_date : row?.current?.event_date };
      if (!row) return { ...info, status: "skip", reason: "không có trong sổ" };
      if (kind === "legacy") return { ...info, status: "skip", reason: "dòng sổ gốc: sửa từng ô" };
      if (row.status === "pending_review") return { ...info, status: "skip", reason: "chờ kiểm" };
      if (row.status !== "confirmed") return { ...info, status: "skip", reason: "đã loại" };
      if (row.is_fee_only || !row.container) return { ...info, status: "skip", reason: "dòng phí lẻ" };
      const oldPriceVnd = row.unit_price_vnd ?? null;
      if (oldPriceVnd === pasted.priceVnd) return { ...info, status: "same", tripId: row.id, oldPriceVnd };
      const fee = row.other_fee_vnd == null ? 0n : vnd(row.other_fee_vnd, true);
      // amount_vnd của máy chủ đã gồm VAT (VAT-SO-02): so trước thuế với trước thuế, phần VAT đổi theo giá do máy chủ tính.
      const oldAmountVnd = oldPriceVnd === null ? 0n : vnd(row.amount_vnd ?? "0", true) - (row.vat_vnd == null ? 0n : vnd(String(row.vat_vnd), true));
      const newAmountVnd = vnd(pasted.priceVnd) + fee;
      return { ...info, status: "write", tripId: row.id, oldPriceVnd, otherFeeVnd: row.other_fee_vnd ?? null, deltaVnd: newAmountVnd - oldAmountVnd,
        vat: vatAt(snapshot?.vat, String(row.month ?? "").slice(0, 7)) !== null,
        doubt: priceDoubt(pasted.priceVnd), small: priceDoubt(pasted.priceVnd) === "small", overwrite: oldPriceVnd !== null };
    });
    // Hai dòng dán cùng một chuyến (ghép container), kể cả một dòng trùng giá đang có: nguồn có hai giá, không đoán dòng nào đúng, bỏ cả hai.
    const matched = items.filter(item => item.status === "write" || item.status === "same");
    const seen = new Map();
    for (const item of matched) seen.set(item.tripId, (seen.get(item.tripId) ?? 0) + 1);
    for (const item of matched) if (seen.get(item.tripId) > 1) Object.assign(item, { status: "skip", reason: "dán hai lần cho cùng chuyến" });
    const finalWrites = items.filter(item => item.status === "write");
    const beforeVnd = vnd(snapshot?.total_outstanding_vnd ?? "0", true);
    const deltaVnd = finalWrites.reduce((sum, item) => sum + item.deltaVnd, 0n);
    return { items, writes: finalWrites, beforeVnd, afterVnd: beforeVnd + deltaVnd, deltaVnd, vatExcluded: finalWrites.some(item => item.vat) };
  }

  // Kế hoạch dán cột phụ phí riêng `typeId`: cùng cách chọn dòng và cùng luật bỏ qua như dán giá (chỉ chuyến web đã duyệt, có container,
  // tháng mở). Mỗi chuyến một lệnh "đặt loại = số" (feeSet): mọi khoản cùng loại thay bằng số dán. Chuyến chưa có đơn giá chưa tính nợ
  // nên nợ không đổi; chuyến có giá thì nợ đổi đúng phần chênh của loại đó. `typeId` "domestic" (COT-CUOC-TAU-01): ô Nội địa, nợ không đổi.
  function planFeePaste(parsed, snapshot, order = [], typeId) {
    const trips = (snapshot?.trips ?? []).filter(trip => !trip.deleted);
    const legacy = (snapshot?.legacy_rows ?? []).filter(row => row.kind !== "receipt");
    const box = value => String(value ?? "").replace(/\s+/g, "").toUpperCase();
    const items = parsed.rows.map((pasted, index) => {
      const base = { line: pasted.line, amountVnd: pasted.priceVnd, container: pasted.container };
      if (pasted.priceVnd === null) return { ...base, status: "empty" };
      let kind, row;
      if (parsed.mode === "container") {
        const hits = [...trips.filter(trip => box(trip.container) === pasted.container).map(item => ["trip", item]),
          ...legacy.filter(item => box(item.current?.container ?? item.display?.container) === pasted.container).map(item => ["legacy", item])];
        if (hits.length !== 1) return { ...base, status: "skip", reason: hits.length ? "container có nhiều dòng trong sổ" : "không có trong sổ" };
        [kind, row] = hits[0];
      } else {
        if (index >= order.length) return { ...base, status: "skip", reason: "thừa, hết chuyến trong bảng tháng" };
        const key = order[index], dash = key.indexOf("-"), id = key.slice(dash + 1);
        kind = key.slice(0, dash);
        row = kind === "trip" ? trips.find(trip => String(trip.id) === id) : legacy.find(item => String(item.id) === id);
      }
      const info = { ...base, container: (kind === "trip" ? row?.container : row?.current?.container ?? row?.display?.container) || base.container,
        date: kind === "trip" ? row?.event_date : row?.current?.event_date };
      if (!row) return { ...info, status: "skip", reason: "không có trong sổ" };
      if (kind === "legacy") return { ...info, status: "skip", reason: "dòng sổ gốc: sửa từng ô" };
      if (row.status === "pending_review") return { ...info, status: "skip", reason: "chờ kiểm" };
      if (row.status !== "confirmed") return { ...info, status: "skip", reason: "đã loại" };
      if (row.is_fee_only || !row.container) return { ...info, status: "skip", reason: "dòng phí lẻ" };
      const domestic = typeId === "domestic";
      const oldVnd = domestic ? (row.domestic_vnd == null ? null : vnd(String(row.domestic_vnd))) : feeCells(row.fee_lines, [typeId]).own[0];
      const amount = vnd(pasted.priceVnd, true);
      if (oldVnd === amount) return { ...info, status: "same", tripId: row.id };
      if (domestic) return { ...info, status: "write", tripId: row.id, oldVnd, counted: true, deltaVnd: 0n, vat: false, doubt: feeDoubt(amount), overwrite: oldVnd !== null };
      const counted = row.unit_price_vnd != null;
      // VAT tính trên cả dòng ('row') đổi theo phụ phí; VAT theo đơn giá thì không. Phần VAT đó do máy chủ tính.
      return { ...info, status: "write", tripId: row.id, oldVnd, counted, deltaVnd: counted ? amount - (oldVnd ?? 0n) : 0n,
        vat: counted && vatAt(snapshot?.vat, String(row.month ?? "").slice(0, 7)) === "row",
        doubt: feeDoubt(amount), overwrite: oldVnd !== null };
    });
    const matched = items.filter(item => item.status === "write" || item.status === "same");
    const seen = new Map();
    for (const item of matched) seen.set(item.tripId, (seen.get(item.tripId) ?? 0) + 1);
    for (const item of matched) if (seen.get(item.tripId) > 1) Object.assign(item, { status: "skip", reason: "dán hai lần cho cùng chuyến" });
    const writes = items.filter(item => item.status === "write");
    const beforeVnd = vnd(snapshot?.total_outstanding_vnd ?? "0", true);
    const deltaVnd = writes.reduce((sum, item) => sum + item.deltaVnd, 0n);
    return { items, writes, beforeVnd, afterVnd: beforeVnd + deltaVnd, deltaVnd, vatExcluded: writes.some(item => item.vat) };
  }

  // GIA-BOOKING-01: gợi ý giá booking của một chuyến (`sheet_sync.booking_prices` của GET sổ). `unit` là đơn giá (đồng) khi máy
  // đọc chắc được chữ; `fee` là phụ phí booking sẽ điền, chỉ khi chuyến chưa có phụ phí (đã có thì giữ). Chữ không đọc được: chỉ `text`.
  // Dùng chung cho Việc cần làm và ô giá Sổ khách: chỉ là gợi ý, người bấm mới điền, vẫn phải lưu.
  function bookingHint(ledger, row) {
    const hint = ledger?.sheet_sync?.booking_prices?.[String(row?.id)];
    const text = typeof hint?.text === "string" ? hint.text.trim() : "";
    if (!text) return null;
    const digits = value => typeof value === "string" && /^\d+$/.test(value);
    if (!digits(hint.unit_price_vnd) || BigInt(hint.unit_price_vnd) <= 0n || !(hint.other_fee_vnd == null || digits(hint.other_fee_vnd))) return { text, unit: null, fee: null };
    return { text, unit: hint.unit_price_vnd, fee: row.other_fee_vnd == null ? hint.other_fee_vnd ?? null : null };
  }

  // NHAP-NHANH-01 (specs/nhap-nhanh-01.md): bản sổ đã vá theo một lệnh vừa gõ, để ô hiện ngay trong lúc lệnh còn ghi nền.
  // Không đổi bản gốc; lệnh có thể đổi tiền (đơn giá, phụ phí, ô *_vnd) thì dòng mang `saving: true` (ô Thành tiền hiện "…");
  // sửa chữ, ngày thì không. Không tính tiền: Thành tiền, số tổng tháng
  // và còn nợ giữ nguyên số máy chủ tới lần đọc lại. Lệnh không vá được (không thấy dòng, loại lệnh khác) thì trả null.
  const QUICK_ACTIONS = ["tripInfo", "legacyEdit", "price", "tripDelete", "legacyDelete", "rowsDelete", "feeSet", "feeVoid", "tripDomestic"];
  function patchLedger(ledger, action, fields) {
    if (!ledger || !QUICK_ACTIONS.includes(action)) return null;
    const copy = { ...ledger, trips: [...(ledger.trips ?? [])], legacy_rows: [...(ledger.legacy_rows ?? [])] };
    const same = (a, b) => a != null && b != null && String(a) === String(b);
    const tripAt = id => copy.trips.findIndex(row => same(row.id, id));
    const legacyAt = id => copy.legacy_rows.findIndex(row => same(row.id, id));
    const domestic = fields?.field === "domestic_vnd";   // cước nội địa chỉ để tách giá, Thành tiền không đổi
    const money = action === "price" || action === "feeSet" || action === "feeVoid" || (!domestic && String(fields?.field ?? "").endsWith("_vnd"));
    const mark = row => (money ? { saving: true } : row.saving ? { saving: true } : {});
    const editTrip = (id, change) => {
      const at = tripAt(id);
      if (at < 0) return false;
      copy.trips[at] = { ...copy.trips[at], ...change, ...mark(copy.trips[at]) };
      return true;
    };
    const editLegacy = (id, current, top = {}) => {
      const at = legacyAt(id);
      if (at < 0 || !copy.legacy_rows[at].current) return false;
      copy.legacy_rows[at] = { ...copy.legacy_rows[at], ...top, current: { ...copy.legacy_rows[at].current, ...current }, ...mark(copy.legacy_rows[at]) };
      return true;
    };
    // "Đặt loại = số" (feeSet): bỏ mọi khoản cùng loại, thêm một khoản bằng số đó; số trống thì chỉ bỏ.
    const setFee = (lines, typeId, amount) => [...(lines ?? []).filter(line => Number(line.fee_type_id) !== Number(typeId)),
      ...(amount == null ? [] : [{ id: null, fee_type_id: Number(typeId), amount_vnd: String(amount), note: null }])];
    // Phụ phí của chuyến sau khi đổi khoản, như máy chủ ghi (_sync_trip_fee): tổng các khoản còn lại, hết khoản thì null. Lệnh sửa
    // giá gửi kèm số này; để số cũ thì máy chủ dựng lại khoản vừa xóa (_compat_trip_fee). Khoản có số không đọc được thì không vá
    // (null): bản vá không được ném lỗi giữa lúc xếp lệnh, sổ đọc lại sau lệnh sẽ có số đúng.
    const feeChange = lines => {
      try { return { fee_lines: lines, other_fee_vnd: lines.length ? String(lines.reduce((sum, line) => sum + vnd(line.amount_vnd, true), 0n)) : null }; }
      catch { return null; }
    };
    const editTripFees = (id, change) => change !== null && editTrip(id, change);
    let done = false;
    if (action === "tripInfo") done = editTrip(fields.trip_id, { [fields.field]: fields.value });
    else if (action === "tripDomestic") done = editTrip(fields.trip_id, { domestic_vnd: fields.domestic_vnd ?? null });
    else if (action === "price") done = editTrip(fields.trip_id, { unit_price_vnd: fields.unit_price_vnd ?? null,
      other_fee_vnd: fields.other_fee_vnd ?? null, is_missing_price: fields.unit_price_vnd == null });
    else if (action === "legacyEdit" && domestic) done = editLegacy(fields.legacy_row_id, {}, { domestic_vnd: fields.value || null });
    else if (action === "legacyEdit") done = editLegacy(fields.legacy_row_id, { [fields.field]: fields.value });
    else if (action === "tripDelete") { done = tripAt(fields.trip_id) >= 0; copy.trips = copy.trips.filter(row => !same(row.id, fields.trip_id)); }
    else if (action === "legacyDelete") { done = legacyAt(fields.legacy_row_id) >= 0; copy.legacy_rows = copy.legacy_rows.filter(row => !same(row.id, fields.legacy_row_id)); }
    // NUT-XOA-DONG-02: xóa cả lô (rowsDelete, {rows: [{kind, id}]}) — mọi dòng của lệnh mất cùng lúc; thiếu một dòng thì không vá
    // (máy chủ sẽ từ chối cả lô, sổ đọc lại).
    else if (action === "rowsDelete") {
      const rows = fields?.rows ?? [];
      const ids = kind => new Set(rows.filter(row => row.kind === kind).map(row => String(row.id)));
      const trips = ids("trip"), legacy = ids("legacy"), adjustments = ids("adjustment");
      const has = { trip: id => tripAt(id) >= 0, legacy: id => legacyAt(id) >= 0,
        adjustment: id => (ledger.adjustments ?? []).some(row => same(row.id, id)) };
      done = rows.length > 0 && rows.every(row => has[row.kind]?.(row.id) === true);
      copy.trips = copy.trips.filter(row => !trips.has(String(row.id)));
      copy.legacy_rows = copy.legacy_rows.filter(row => !legacy.has(String(row.id)));
      copy.adjustments = (ledger.adjustments ?? []).filter(row => !adjustments.has(String(row.id)));
    }
    else if (action === "feeSet") {
      const target = fields.target ?? {};
      if (target.trip_id != null) {
        const at = tripAt(target.trip_id);
        done = at >= 0 && editTripFees(target.trip_id, feeChange(setFee(copy.trips[at].fee_lines, fields.fee_type_id, fields.amount_vnd)));
      } else if (target.legacy_row_id != null) {
        const at = legacyAt(target.legacy_row_id);
        done = at >= 0 && editLegacy(target.legacy_row_id, {}, { fee_lines: setFee(copy.legacy_rows[at].fee_lines, fields.fee_type_id, fields.amount_vnd) });
      }
    }
    // Xóa một khoản (feeVoid): lệnh chỉ mang id khoản, tìm chuyến hay dòng sổ gốc đang giữ khoản đó.
    else if (action === "feeVoid") {
      const holds = row => (row.fee_lines ?? []).some(line => same(line.id, fields.fee_line_id));
      const without = row => ({ fee_lines: row.fee_lines.filter(line => !same(line.id, fields.fee_line_id)) });
      const trip = copy.trips.find(holds), legacy = trip ? null : copy.legacy_rows.find(holds);
      done = trip ? editTripFees(trip.id, feeChange(without(trip).fee_lines)) : Boolean(legacy) && editLegacy(legacy.id, {}, without(legacy));
    }
    return done ? copy : null;
  }

  // Tên các ô booking ghi khác sổ (changed_fields của hàng chờ Sheet): Sổ khách và Việc cần làm cùng dùng.
  const BOOKING_FIELDS = { event_date: 'ngày', carrier: 'hãng tàu', shipper: 'shipper', shipper_unavailable: 'thiếu shipper Sheet', origin: 'nơi đi',
    destination: 'nơi đến', booking: 'booking', container: 'booking sửa số container' };

  return { patchLedger, QUICK_ACTIONS, BOOKING_FIELDS, tripAmount, amountWith, parsePastedTrips, tripKey, sameTrip, classifyPastedTrips, parseVnd, MONEY_INPUT_HELP, readMoneyInput, sumVnd, priceDoubt, priceDoubtText, PRICE_LOW, PRICE_HIGH, receiptDoubt, receiptDoubtText, RECEIPT_LOW, nearReceipt, RECEIPT_DUPLICATE_DAYS, feeDoubt, FEE_LOW, FEE_HIGH, parsePricePaste, planPricePaste, parseFeePaste, planFeePaste, bookingHint, parsePositiveVnd, formatVnd, formatOutstanding, monthChain, outstandingByMonth, planReceipt, planReallocation,
    nextReceiptPid, receiptNotice, receiptDetails, voidedLines, planVoid, planReceiptEdit, planAdjustment, planMonthAdjustment,
    parseSignedVnd, adjustmentAmount, isMonthOpen, pendingCounts, parseCellEdit, sumAdjustments,
    OFFSET_OUTSIDE, parseOffsetSources, filterOffsetSources, planOffsetEntry, planOffsetPreview, offsetErrorMessage,
    priceTableChange, planReceiptPreview, planReceiptSplit, parseReceiptPaste, feeCells, feeColumnTotals, unitPriceTotal, vatAt, VAT_PREVIEW_NOTE, hasVat, vatTotal, legacyShown, planPsFees, psOddText, psFeePreview, feeLinesText, parseFeeInput,
    parseOffsetResult, parseOffsetLink, parseOutgoingOffsets, DN_FEES, DN_PLACES, DN_PORTS, dnFeeCode, containerCheck, vndInWords,
    parseRate, usdCents, usdText, dnDate, dnPeriod, addDays, dnPlace, dnPlaceText, dnCell, debitNote, debitNoteChecks, suggestNumber };
})();
if (typeof module !== "undefined") module.exports = SoKhachV7Model;
;
// @ts-check
/* Phép tính cho các cột phí của Sổ khách, ngoài model chung: cột nào vẽ ra (COT-PHU-PHI-02/03, SO-GON-07), tách giá trọn gói ở sổ có
   cột Cước tàu (COT-CUOC-TAU-01), Thành tiền trước → sau khi tính lại dòng sổ gốc (PHU-PHI-01). Hàm thuần, tiền là BigInt. */
const SoKhachV7PhiModel = (() => {
  'use strict';
  const M = typeof SoKhachV7Model !== 'undefined' ? SoKhachV7Model : require('./so-khach-v7-model.js');
  const big = value => (value == null ? null : BigInt(String(value)));
  const total = values => { const known = values.filter(value => value !== null); return known.length ? known.reduce((sum, value) => sum + value, 0n) : null; };

  // Sổ có cột Cước tàu (khách tự trả hãng tàu, luôn trừ) thì tách Đơn giá trọn gói như file Excel của người lập sổ. Cước tàu là
  // khoản phụ phí âm; Nội địa (domestic_vnd của chuyến) chỉ để tách, không cộng vào nợ; DV hải quan là phần còn lại = Đơn giá −
  // Cước tàu − Nội địa. Thiếu một trong ba số thì chưa tính được (null), không coi là 0.
  const PART_NAMES = { customs: 'DV hải quan', domestic: 'Nội địa' };
  const PART_TITLES = { customs: 'Giá trọn gói − Cước tàu − Nội địa, máy tính', domestic: 'Phần nội địa trong Giá trọn gói; sửa số này không đổi Thành tiền' };
  // Tên cột Đơn giá khi tháng đang xem có cột Cước tàu: giá đã gồm cước tàu, không phải khoản cộng vào nợ.
  const PACKAGE_PRICE = 'Giá trọn gói';
  function priceParts(row, oceanId) {
    const ocean = M.feeCells(row?.fee_lines, [oceanId]).own[0];
    // Dòng sổ gốc để đơn giá đang tính ở `current` (CUOC-TAU-TRA-HO-01).
    const domestic = big(row?.domestic_vnd), price = big(row?.unit_price_vnd ?? row?.current?.unit_price_vnd);
    return { domestic, customs: price === null || ocean === null || domestic === null ? null : price + ocean - domestic };
  }
  // Dòng Cộng: tổng hai cột tách giá của các chuyến đã tính tiền; chỉ cộng chuyến có số (null khi cả tháng chưa có).
  function pricePartTotals(trips, oceanId) {
    const parts = trips.map(trip => priceParts(trip, oceanId));
    return { customs: total(parts.map(part => part.customs)), domestic: total(parts.map(part => part.domestic)) };
  }
  /** Chuyến đã có giá mà chưa có cước tàu: nợ đang tính cả phần khách tự trả, cao hơn thật. @param {any} row @param {number | null} oceanId */
  const oceanMissing = (row, oceanId) => Boolean(oceanId) && row?.unit_price_vnd != null && M.feeCells(row.fee_lines, [oceanId]).own[0] === null;
  // CONG-THUC-O-01: công thức của một ô máy tính ('customs', 'vat', 'amount') như thanh công thức của Excel: các số cộng ra ô đó, mỗi số
  // mang `key` của ô cùng hàng mà nó lấy từ đó ('price', mã loại, 'customs', 'domestic', 'other', 'vat'). Chỉ trả khi cộng lại đúng bằng
  // số máy chủ trả; khác (dòng sổ gốc ghi số riêng, thiếu số) thì null, không bịa phép tính. Phép nhân VAT ở đây chỉ để đối chiếu,
  // không hiện ra: VAT trên màn luôn là vat_vnd của máy chủ (VAT-SO-02).
  const VAT_RATE = 8n;
  const sumOf = terms => terms.reduce((sum, term) => sum + term.vnd, 0n);
  const vatOf = value => (value < 0n ? -1n : 1n) * (((value < 0n ? -value : value) * VAT_RATE + 50n) / 100n);
  // Bảo hiểm (VAT-SO-01 điểm 4) và cước tàu công ty trả hộ (CUOC-TAU-TRA-HO-01) không chịu VAT: cùng điều kiện với sokhach._vat_exempt.
  const typeKey = type => (type?.system_key ? '' : String(type?.name ?? '').trim().toLowerCase());
  const paidOcean = type => typeKey(type) === 'cước tàu trả hộ';
  const vatExempt = type => typeKey(type) === 'bảo hiểm' || paidOcean(type);
  // Phần trước VAT của Thành tiền, theo đúng các ô đang vẽ: đủ số tách giá thì DV hải quan + Nội địa như Excel, không thì Đơn giá và Cước tàu.
  function preTaxTerms(info, view) {
    const { own, otherVnd } = M.feeCells(info.lines, view.shownFeeIds);
    const parts = view.shownCols.includes('customs') ? priceParts(info.row, view.oceanId) : { customs: null, domestic: null };
    const split = parts.customs !== null;
    const fees = view.shownCols.filter(id => view.shownFeeIds.includes(id) && !(split && id === view.oceanId));
    return [...(split ? [{ key: 'customs', vnd: parts.customs }, { key: 'domestic', vnd: parts.domestic }] : [{ key: 'price', vnd: big(info.unitPrice) }]),
      ...fees.map(id => ({ key: id, vnd: own[view.shownFeeIds.indexOf(id)] })), { key: 'other', vnd: otherVnd }].filter(term => term.vnd !== null);
  }
  /**
   * @param {string} cell @param {any} info chuyến hay dòng sổ gốc theo ctx.feeTarget: row, unitPrice, amount, lines
   * @param {{ shownFeeIds: number[], shownCols: any[], oceanId: number | null, vatBase: 'price' | 'row' | null, feeTypes: any[] }} view
   * @returns {{ terms: { key: any, vnd: bigint }[], rate: number | null } | null}
   */
  function cellFormula(cell, info, view) {
    const vat = big(info.row.vat_vnd);
    if (cell === 'customs') {
      const { customs, domestic } = priceParts(info.row, view.oceanId);
      const price = big(info.unitPrice);
      if (customs === null || domestic === null || price === null) return null;
      return { terms: [{ key: 'price', vnd: price }, { key: view.oceanId, vnd: customs + domestic - price }, { key: 'domestic', vnd: -domestic }], rate: null };
    }
    const pre = preTaxTerms(info, view);
    if (cell === 'amount') {
      const terms = vat ? [...pre, { key: 'vat', vnd: vat }] : pre;
      return terms.length && sumOf(terms) === big(info.amount) ? { terms, rate: null } : null;
    }
    const exempt = (view.feeTypes ?? []).filter(vatExempt).map(type => Number(type.id));
    const hidden = M.feeCells(info.lines.filter(line => exempt.includes(Number(line.fee_type_id))), view.shownFeeIds).otherVnd;
    const terms = view.vatBase === 'price' ? [{ key: 'price', vnd: big(info.unitPrice) }]
      : [...pre.filter(term => !exempt.includes(term.key)), ...(hidden ? [{ key: 'other', vnd: -hidden }] : [])];
    return view.vatBase && terms.length && terms.every(term => term.vnd !== null) && vatOf(sumOf(terms)) === vat ? { terms, rate: Number(VAT_RATE) } : null;
  }
  // Dấu khi gõ số: Cước tàu gõ số dương như trong Excel, máy ghi thành khoản trừ.
  const feeSign = type => (type?.system_key === 'ocean' ? 'subtract' : type?.sign);

  /**
   * Cột phí của tháng đang xem. `rows` là chuyến và dòng sổ gốc của tháng; `open` là tháng hiện tại; `showAll` lựa chọn vừa bấm (null: mặc định).
   * Tháng hiện tại hiện đủ cột riêng, tháng cũ ẩn cột trống. Sổ có cột Cước tàu nhiều cột tiền nên tháng hiện tại cũng ẩn cột chung còn trống,
   * chỉ giữ cột riêng của sổ, trừ cột Cước tàu trả hộ (`feeTypes` để nhận ra loại đó): chỉ vài cont có, còn trống thì ẩn. shownCols: cột vẽ ra theo thứ tự. Sổ có cột Cước tàu: Cước tàu đứng ngay sau Đơn giá, rồi 'customs', 'domestic' và
   * các cột phí, để từ DV hải quan trở đi cộng ngang với VAT ra Thành tiền như file Excel của người lập sổ.
   * @param {any[]} columns @param {any[]} rows @param {boolean} open @param {boolean | null} showAll @param {any[]} [feeTypes]
   */
  function feeView(columns, rows, open, showAll, feeTypes = []) {
    const ids = columns.map(column => Number(column.fee_type_id));
    const bookFeeIds = columns.filter(column => column.book === true).map(column => Number(column.fee_type_id));
    const oceanId = Number(columns.find(column => column.ocean === true)?.fee_type_id ?? 0) || null;
    const usedTypes = new Set(rows.flatMap(row => row.fee_lines ?? []).map(line => Number(line.fee_type_id)));
    if (oceanId && (open || rows.some(row => row.domestic_vnd != null))) usedTypes.add(oceanId);
    const rare = feeTypes.filter(paidOcean).map(type => Number(type.id));
    const used = ids.filter(id => usedTypes.has(id) || (oceanId && open && bookFeeIds.includes(id) && !rare.includes(id)));
    const feeShowAll = showAll ?? (open && !oceanId);
    const shownFeeIds = feeShowAll ? ids : used;
    return { feeColumnIds: ids, bookFeeIds, oceanId, usedTypes, feeEmpty: ids.length - used.length, feeShowAll, shownFeeIds,
      shownCols: oceanId && shownFeeIds.includes(oceanId) ? [oceanId, 'customs', 'domestic', ...shownFeeIds.filter(id => id !== oceanId)] : shownFeeIds };
  }

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí (counted_differs): lần sửa phí đầu tiên tính lại
  // Thành tiền = đơn giá + tổng khoản sau lệnh. change: {set:{typeId, amountVnd|null}} | {add} | {replace:{lineId,…}} | {void:{lineId}}.
  function feeTotalAfter(unitPriceVnd, lines, change) {
    let next = /** @type {{ id?: number, type: number, amount: bigint }[]} */ ((Array.isArray(lines) ? lines : []).map(line => ({ id: Number(line.id), type: Number(line.fee_type_id), amount: BigInt(String(line.amount_vnd)) })));
    if (change.set) {
      next = next.filter(line => line.type !== Number(change.set.typeId));
      if (change.set.amountVnd !== null) next.push({ type: Number(change.set.typeId), amount: change.set.amountVnd });
    }
    if (change.add) next.push({ type: Number(change.add.typeId), amount: change.add.amountVnd });
    if (change.replace) next = next.map(line => line.id === Number(change.replace.lineId) ? { ...line, amount: change.replace.amountVnd } : line);
    if (change.void) next = next.filter(line => line.id !== Number(change.void.lineId));
    return BigInt(String(unitPriceVnd)) + next.reduce((sum, line) => sum + line.amount, 0n);
  }
  // Hộp hỏi lại: Thành tiền trước → sau và phần chênh, khi lần sửa phí đầu tiên tính lại dòng sổ gốc.
  function recountPreview(countedVnd, unitPriceVnd, lines, change) {
    const beforeVnd = BigInt(String(countedVnd));
    const afterVnd = feeTotalAfter(unitPriceVnd, lines, change);
    return { beforeVnd, afterVnd, deltaVnd: afterVnd - beforeVnd };
  }

  return { PART_NAMES, PART_TITLES, PACKAGE_PRICE, priceParts, pricePartTotals, oceanMissing, cellFormula, feeSign, feeView, feeTotalAfter, recountPreview };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7PhiModel;
;
/* Client V7: server giữ số dư và phân bổ; key giữ nguyên khi chưa rõ kết quả. */
(() => {
  'use strict';
  // CHO-GHI-01: việc ghi/đọc sổ đang chạy trên trang (hàng đợi ghi nền, lệnh thường, chuỗi giá, đọc lại sổ, lệnh các phần
  // gửi thẳng). Chỉ đếm, không đổi luồng: test trình duyệt chờ idle() — mọi lệnh đã có phản hồi và sổ đã đọc lại — thay vì
  // chờ chữ trên màn hay hẹn giờ. Lệnh kẹt vì mất mạng không còn chạy nên không giữ idle() chờ mãi.
  // Đọc phụ của sổ (sổ bên kia, danh mục, debit note): mất mạng hay thân hỏng thành câu tiếng
  // Việt thay cho "Failed to fetch" của trình duyệt (cong-no-net.js, audit giao diện 23/11/2026 F3). Lệnh ghi giữ đường riêng.
  const net = () => globalThis.CongNoNet ?? (typeof require === 'function' ? require('./cong-no-net.js') : null);
  const work = new Set();
  const track = promise => {
    work.add(promise);
    const drop = () => { work.delete(promise); };
    promise.then(drop, drop);
    return promise;
  };
  // Việc xong có thể mở việc khác ngay (lệnh chờ hàng đợi xong rồi mới gửi): hỏi lại tới khi trống thật.
  const idle = async () => { while (work.size) await Promise.allSettled([...work]); };
  const routes = {
    paste: ['/api/v7/trips/paste', ['debt_month', 'trips']],
    price: ['/api/v7/trips/price', ['trip_id', 'unit_price_vnd', 'other_fee_vnd']],
    monthAdjust: ['/api/v7/months/adjust', ['debt_month', 'amount_vnd', 'note']],
    monthAdjustDelete: ['/api/v7/months/adjust/delete', ['adjustment_id']],
    monthAdjustEdit: ['/api/v7/months/adjust/edit', ['adjustment_id', 'amount_vnd', 'note']],   // SUA-DC-THANG-01
    receipt: ['/api/v7/receipts', ['date', 'method', 'amount_vnd', 'reference']],
    receiptMeta: ['/api/v7/receipts/meta', ['pid', 'date', 'method', 'reference']],
    receiptVoid: ['/api/v7/receipts/void', ['pid', 'reason']],
    // CHUNG-TU-01: ảnh chứng từ gắn phiếu đã ghi; ảnh gửi base64, không đổi số tiền.
    imageAttach: ['/api/v7/receipts/images', ['pid', 'content_type', 'data_base64']],
    imageRemove: ['/api/v7/receipts/images/remove', ['image_id', 'reason']],
    tripReview: ['/api/v7/trips/review', ['trip_id', 'decision', 'reason']],
    // NHAP-SHEET-01: sửa một ô / xóa hẳn, ở mọi tháng; value luôn là chuỗi.
    tripInfo: ['/api/v7/trips/info', ['trip_id', 'field', 'value']],
    tripDelete: ['/api/v7/trips/delete', ['trip_id']],
    tripDomestic: ['/api/v7/trips/domestic', ['trip_id', 'domestic_vnd']],   // COT-CUOC-TAU-01: cước nội địa, không tính nợ
    legacyEdit: ['/api/v7/legacy/edit', ['legacy_row_id', 'field', 'value']],
    legacyDelete: ['/api/v7/legacy/delete', ['legacy_row_id']],
    // NUT-XOA-DONG-02: xóa nhiều dòng (chuyến, dòng sổ gốc, điều chỉnh cả tháng) trong một lệnh, tất cả hoặc không dòng nào.
    rowsDelete: ['/api/v7/rows/delete', ['rows']],
    // PHU-PHI-01: khoản phụ phí theo chuyến ({trip_id}) hoặc dòng sổ gốc ({legacy_row_id}).
    feeAdd: ['/api/v7/trips/fees/add', ['targets', 'fee_type_id', 'amount_vnd', 'note']],
    feeSet: ['/api/v7/trips/fees/set', ['target', 'fee_type_id', 'amount_vnd']],
    feeReplace: ['/api/v7/trips/fees/replace', ['fee_line_id', 'fee_type_id', 'amount_vnd', 'note']],
    feeVoid: ['/api/v7/trips/fees/void', ['fee_line_id']],
    bookVat: ['/api/v7/books/vat', ['month', 'base', 'confirm_typed']],   // VAT-SO-01/02
    bookFeeColumns: ['/api/v7/books/fee-columns', ['fee_type_ids']],     // COT-PHU-PHI-03: cột riêng của sổ
  };
  // Danh mục loại phụ phí và bộ cột phụ phí dùng chung mọi sổ: không gắn khách, không version sổ. Bộ cột (COT-PHU-PHI-02) mang
  // bộ người gửi đang thấy; máy chủ có bộ khác thì từ chối FEE_COLUMNS_CHANGED.
  const catalogRoutes = {
    feeTypeAdd: ['/api/v7/fee-types', ['name', 'kind']],
    feeTypeUpdate: ['/api/v7/fee-types/update', ['command', 'fee_type_id', 'name', 'kind', 'active']],
    feeColumns: ['/api/v7/fee-columns', ['expected_fee_type_ids', 'fee_type_ids']],
  };
  // Cấn trừ hai sổ (CT-2SO): một lệnh ghi cả hai sổ, cần version của cả hai. 'target' = sổ đang mở là sổ nhận.
  const offsetRoutes = {
    offset: ['/api/v7/offsets', ['source_customer_id', 'source_version', 'date', 'amount_vnd', 'reference'], 'target'],
    offsetVoid: ['/api/v7/offsets/void', ['other_version', 'offset_pair_id', 'reason'], 'self'],
    offsetDate: ['/api/v7/offsets/date', ['other_version', 'offset_pair_id', 'date'], 'self'],
  };
  const idFields = ['source_customer_id', 'source_version', 'other_version', 'offset_pair_id'];
  const stale = 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.';
  const busyText = 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.';
  const unknown = 'Chưa rõ lệnh đã lưu. Thử lại bằng cùng yêu cầu.';
  const tripFields = ['date', 'booking', 'container', 'carrier', 'shipper', 'from', 'to', 'note', 'src', 'unitPriceVnd', 'otherFeeVnd'];
  const customerNames = new Map();
  const customerRows = new Map();   // DEBIT-NOTE-02: tên, mặt hàng, phương thức để điền sẵn debit note

  // Danh sách khách tải sau sổ: vẽ lại qua renderer để tên khách vào đúng tiêu đề, không chép đè DOM.
  let redraw = null;
  // Nút "Đổi khách" ở đầu sổ: mở danh sách khách và đặt con trỏ vào ô tìm.
  let showCustomers = () => document.querySelector('#customer-search')?.focus();
  const realCopyText = 'Dữ liệu thật · bản sao cô lập, chưa phải prod';

  const F = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  // MH-01: fold hạ chữ thường, bỏ dấu, gộp ký tự lạ thành khoảng trắng — gõ "sau rieng bo" khớp "Sầu riêng · bộ".
  const { customerRank, commodityText, customerLabel, customerLabels } = F;
  const unclassified = F.UNSORTED;
  const groupLabel = row => commodityText(row.commodity, row.transport_mode);

  // Nhóm theo mặt hàng + phương thức, nhóm xếp theo tên, "Chưa phân loại" cuối; trong nhóm giữ thứ tự server.
  // Đang gõ thì khách khớp nhất đứng đầu (customerRank): nhóm có khách khớp nhất lên trước, trong nhóm cũng vậy.
  // found theo đúng thứ tự hiển thị để Enter mở dòng đầu tiên người dùng thấy.
  function groupCustomers(customers, query = '') {
    const typed = Boolean(query.trim());
    const ranks = new Map();
    const groups = new Map();
    for (const row of customers) {
      const label = groupLabel(row);
      if (typed) {
        const rank = customerRank(query, [row.name, row.display_name, customerLabel(row), ...(row.aliases ?? [])], label);
        if (rank === null) continue;
        ranks.set(row, rank);
      }
      if (!groups.has(label)) groups.set(label, { label, rows: [] });
      groups.get(label).rows.push(row);
    }
    const byRank = (a, b) => (ranks.get(a) ?? 0) - (ranks.get(b) ?? 0);
    if (typed) for (const group of groups.values()) group.rows.sort(byRank);
    const ordered = [...groups.values()].sort((a, b) => (typed && byRank(a.rows[0], b.rows[0]))
      || (a.label === unclassified) - (b.label === unclassified) || a.label.localeCompare(b.label, 'vi'));
    // Chưa khách nào có mặt hàng (DB chưa gán): danh sách phẳng như cũ, không hiện một nhóm "Chưa phân loại" thừa.
    return { groups: ordered, found: ordered.flatMap(group => group.rows),
      labelled: customers.some(row => row.commodity) };
  }

  // SK-N7 (audit Sổ khách 25/11/2026): dòng nằm dưới tiêu đề nhóm bỏ phần mặt hàng cho gọn, nhưng cùng một tên ở hai nhóm
  // ("X" dưới Bán cước và dưới Chuối) thì hai dòng giống hệt, không biết là một sổ hay hai. Tên rút gọn trùng thì giữ nhãn đủ
  // "X · Chuối". Trả Map String(id) → chữ hiện trong danh sách (không gồm đuôi "(chưa có số dư đầu)").
  function listLabels(customers) {
    const names = customerLabels(customers);
    const labelled = customers.some(row => row.commodity);
    const short = row => (labelled ? names.get(String(row.id)).replace(` · ${groupLabel(row)}`, '') : names.get(String(row.id)));
    const counts = new Map();
    for (const row of customers) counts.set(short(row), (counts.get(short(row)) ?? 0) + 1);
    return new Map(customers.map(row => [String(row.id), counts.get(short(row)) > 1 ? names.get(String(row.id)) : short(row)]));
  }

  // SK-N7: "Gần đây" ở đầu danh sách — khách vừa mở, mới nhất trước, bỏ khách đang mở và id không còn trong danh sách.
  const RECENT_KEY = 'webdebit.recentCustomers.v1';
  const RECENT_SHOWN = 5;
  function recentRows(customers, ids, currentId) {
    const byId = new Map(customers.map(row => [String(row.id), row]));
    return [...new Set(ids.map(String))].filter(id => id !== String(currentId) && byId.has(id)).slice(0, RECENT_SHOWN).map(id => byId.get(id));
  }
  const readRecent = () => {
    try {
      const saved = JSON.parse(globalThis.localStorage?.getItem(RECENT_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter(id => Number.isSafeInteger(id)) : [];
    } catch { return []; }   // chế độ riêng tư hoặc dữ liệu hỏng: coi như chưa có khách gần đây
  };
  function noteRecent(id) {
    try { globalThis.localStorage?.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter(other => other !== id)].slice(0, 10))); } catch { /* không lưu được thì thôi */ }
  }

  async function loadCustomers(fetcher = fetch) {
    const search = document.querySelector('#customer-search');
    const list = document.querySelector('#customer-list');
    if (!search || !list) return;
    try {
      // Một lần đọc chung cả trang (menu, presence, sổ); test truyền fetcher riêng thì đọc thẳng như trước.
      const data = fetcher === fetch && globalThis.CongNoNet ? await CongNoNet.customers() : await (async () => {
        const response = await fetcher('/api/v7/customers', { cache: 'no-store' });
        if (!response.ok) throw Error();
        return response.json();
      })();
      const customers = data.customers ?? [];
      // Show the real-copy/demo banner already on the picker page, before any ledger opens.
      const banner = document.querySelector('#demo-banner');
      if (banner && (data.real_copy === true || data.demo === true)) {
        if (data.real_copy === true) banner.textContent = realCopyText;
        banner.hidden = false;
      }
      customerNames.clear();
      customerRows.clear();
      for (const [id, label] of customerLabels(customers)) customerNames.set(id, label);
      for (const row of customers) customerRows.set(row.id, row);
      // Plain links, not a <select>: the embedded app browser does not open native select popups.
      const current = new URLSearchParams(location.search).get('customer');
      const href = row => `/so-khach-v7-live.html?customer=${encodeURIComponent(row.id)}`;
      const labels = listLabels(customers);
      if (customerRows.has(Number(current))) noteRecent(Number(current));
      let listAll = !current;
      const makeLink = (row, text) => {
        const link = document.createElement('a');
        link.href = href(row);
        link.textContent = row.status === 'active' ? text : `${text} (chưa có số dư đầu)`;
        if (String(row.id) === current) link.setAttribute('aria-current', 'page');
        return link;
      };
      const makeHead = text => {
        const head = document.createElement('div');
        head.className = 'customer-group';
        head.textContent = text;
        return head;
      };
      // SK-N6: một dòng được tô tại một lúc (is-active) — con trỏ ở lại ô tìm nên gõ tiếp được; ↓ ↑ dời dòng, Enter mở dòng tô.
      const links = () => [...list.querySelectorAll('a')];
      const setActive = link => {
        for (const other of list.querySelectorAll('a.is-active')) other.classList.remove('is-active');
        if (!link) return;
        link.classList.add('is-active');
        link.scrollIntoView?.({ block: 'nearest' });
      };
      // TIM-CONT-01: gõ chuỗi có chữ số thì thêm khối "Số cont" dưới các khách khớp (tim-cont.js, dùng chung với menu).
      let cont = null;
      const findCont = globalThis.TimCont ? globalThis.TimCont.searcher(state => { cont = state; render(); }) : () => {};
      const render = () => {
        const query = search.value.trim();
        const grouped = groupCustomers(customers, query);
        const { found } = grouped;
        // Before typing, list everyone only when no customer is open yet or the search box is in use.
        // Trang chọn khách (chưa mở sổ) đủ chỗ nên hiện mọi sổ; hộp đổi khách nhỏ chỉ hiện 50 dòng đầu.
        const shown = new Set(query || listAll ? (current ? found.slice(0, 50) : found) : []);
        const items = [];
        // SK-N7: chưa gõ thì năm khách mở gần nhất ở đầu (nhãn đủ mặt hàng, vì nằm ngoài nhóm).
        if (!query && listAll) {
          const recent = recentRows(customers, readRecent(), current);
          if (recent.length) items.push(makeHead('Gần đây'), ...recent.map(row => makeLink(row, customerNames.get(String(row.id)))));
        }
        for (const group of grouped.groups) {
          const rows = group.rows.filter(row => shown.has(row));
          if (!rows.length) continue;
          if (grouped.labelled) items.push(makeHead(`${group.label} (${group.rows.length})`));
          // Dòng đã nằm dưới nhóm mặt hàng: bỏ phần mặt hàng lặp lại (listLabels giữ lại khi tên trùng ở nhóm khác).
          for (const row of rows) items.push(makeLink(row, labels.get(String(row.id))));
        }
        list.replaceChildren(...items);
        if (cont?.query === query) list.insertAdjacentHTML('beforeend', globalThis.TimCont.html(cont, customerNames, 'customer-group'));
        // Có gõ thì dòng đầu là dòng Enter sẽ mở; chưa gõ thì chưa dòng nào được tô.
        setActive(query ? links()[0] : null);
        document.querySelector('#customer-count').textContent = query && !found.length
          ? 'Không tìm thấy khách'
          : query || listAll
            ? `${found.length} khách${found.length > shown.size ? ` · hiện ${shown.size}, gõ thêm để lọc` : ''}`
            : `${customers.length} khách · gõ tên để đổi khách`;
      };
      search.addEventListener('input', () => { findCont(search.value); render(); });
      search.addEventListener('focus', () => { listAll = true; render(); });
      showCustomers = () => { listAll = true; render(); search.focus(); };
      const inPopover = () => document.querySelector('#customer-picker')?.hasAttribute('popover');
      search.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const all = links(), at = all.findIndex(link => link.classList.contains('is-active'));
          setActive(all[at < 0 ? 0 : Math.min(all.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))]);
        } else if (event.key === 'Enter' && !event.isComposing) {
          const target = list.querySelector('a.is-active');
          if (target) target.click();
        } else if (event.key === 'Escape' && !inPopover() && search.value) {   // trong hộp đổi khách, Esc đóng hộp (trình duyệt lo)
          search.value = '';
          render();
        }
      });
      // Tab hay chuột tới một dòng thì dòng đó thành dòng tô duy nhất (hết cảnh hai dòng cùng tô); ↓ ↑ khi đang ở dòng thì dời tiêu điểm.
      list.addEventListener('focusin', event => { const link = event.target.closest?.('a'); if (link) setActive(link); });
      list.addEventListener('mousemove', event => { const link = event.target.closest?.('a'); if (link && !link.classList.contains('is-active')) setActive(link); });
      list.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !inPopover()) { search.focus(); return; }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const all = links(), next = all[all.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) next.focus(); else if (event.key === 'ArrowUp') search.focus();
      });
      render();
      redraw?.();
    } catch {
      document.querySelector('#customer-count').textContent = 'Không tải được danh sách khách';
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => { loadCustomers(); });

  // onRedraw: trang vẽ lại từ bản đang có mà giữ ô đang gõ; thiếu thì vẽ lại bằng onSnapshot.
  // NHAP-NHANH-01: onPatched nhận bản sổ đã vá (ô vừa gõ) hay bản đọc lại trong lúc hàng đợi ghi nền chạy — trang vẽ khi rảnh,
  // không thay #app lúc đang gõ; thiếu thì vẽ bằng onSnapshot. onSaving: hàng đợi bắt đầu/xong (dòng "Đang lưu…" đầu sổ).
  function create({ customerId, fetcher = fetch, key = () => crypto.randomUUID(), onSnapshot = () => {}, onRedraw = null, onNotice = () => {},
    onPatched = null, onSaving = () => {}, onUnchanged = () => {}, isBusy = () => false }) {
    let snapshot = null;
    let pending = null;
    let outcome = null;
    // NHAP-NHANH-01: hàng đợi ghi nền { items, index, version }; items[index..] là lệnh chưa ghi xong, bản sổ hiện ra luôn vá
    // thêm các lệnh đó để lần đọc lại xen vào không làm ô vừa gõ nháy về số cũ.
    // settling: một lệnh ghi nền vừa bị từ chối, sổ đang đọc lại. Ô gõ lúc này bị chặn ngay tại ô (xem quick()).
    let queue = null, queueRun = null, settling = false;
    const queueActive = () => !!queueRun && outcome?.status !== 'unknown';
    const overlay = data => (queue ? queue.items.slice(queue.index).reduce((acc, item) => item.patch?.(acc) ?? acc, data) : data);
    // MO-SO-NHANH-01: so-khach-v7-prefetch.js (đầu <head>) đã bắt đầu GET sổ của ?customer= lúc trang mở; lần đọc đầu
    // lấy phản hồi đó (một lần, đúng mã khách) thay vì gọi lại. Lỗi hay đổi khách thì fetch như thường.
    const prefetched = () => {
      const early = typeof window !== 'undefined' ? window.SoKhachV7Prefetch : null;
      if (!early?.response || String(early.customerId) !== String(customerId)) return null;
      const { response } = early;
      early.response = null;
      return response;
    };
    // gentle (hàng đợi ghi nền): vẽ qua onPatched để không thay #app giữa lúc người dùng đang gõ ô kế tiếp.
    const read = options => track(readLedger(options));
    // Audit 19/11/2026 (A05): lần đọc bắt đầu trước một lần đọc đã cài (thường là lần đọc lại ngay sau lệnh ghi) mà trả về sau
    // thì không cài, kể cả cùng version — phần chiếu (chuyến Sheet, PS…) đổi được khi version sổ không đổi. Bản có version nhỏ hơn bản
    // đang giữ cũng không cài. Lần đọc bị bỏ vẫn trả về (bản sổ đang giữ) để người chờ không treo, và không vẽ lại.
    let readStarted = 0, readInstalled = 0, seenRaw = null;
    // Phần chiếu không phải số dư. Lượt `book` giữ màu đang có cho tới lượt đọc đầy đủ.
    // `background` (màu Sheet sau khi ghi, tự cập nhật 60 giây): trong lúc chờ mà người dùng đã gõ, mở câu hỏi hay gửi lệnh
    // (isBusy) thì bỏ bản này. Không đổi cả bản đang giữ, để lệnh gửi từ màn cũ vẫn mang phiên bản của màn cũ.
    const projectionKeys = ['sheet_sync', 'ps_fees', 'insurance', 'sheet_road', 'booking_missing'];
    async function readLedger({ gentle = false, book = false, paint = false, background = false } = {}) {
      const generation = ++readStarted;
      const early = book ? null : prefetched();
      const response = await (early ?? fetcher(`/api/v7/ledger?customer=${encodeURIComponent(customerId)}${book ? '&book=1' : ''}`, { cache: 'no-store' }));
      if (!response.ok) throw Error('Không đọc được sổ khách.');
      const next = await response.json();
      if (!next || next.customer_id !== customerId || !Number.isSafeInteger(next.version)) throw Error('Dữ liệu sổ không hợp lệ.');
      if (snapshot && (generation < readInstalled || (snapshot.customer_id === next.customer_id && next.version < snapshot.version))) return snapshot;
      if (background && snapshot && isBusy()) return snapshot;
      readInstalled = generation;
      const banner = typeof document !== 'undefined' && document.querySelector('#demo-banner');
      if (banner) {
        if (next.real_copy === true) banner.textContent = realCopyText;
        banner.hidden = next.demo !== true && next.real_copy !== true;
      }
      const held = book && snapshot ? Object.fromEntries(projectionKeys.filter(key => snapshot[key] !== undefined && next[key] === undefined).map(key => [key, snapshot[key]])) : {};
      const merged = Object.keys(held).length ? { ...next, ...held } : next;
      // Nhịp 60 giây: thân giống hệt (kể cả phần chiếu) và đúng bản đang hiện thì không dựng lại cả sổ.
      // Bản đang giữ đã vá (ô vừa gõ, lệnh vừa bị từ chối) thì vẫn cài lại thân máy chủ. `paint`: người dùng bấm Làm mới
      // hoặc Tải lại — dựng lại dù thân không đổi, để đóng khung lỗi và trả tiêu điểm.
      const packed = JSON.stringify(merged);
      const shown = overlay(merged);
      if (!paint && snapshot && packed === seenRaw && JSON.stringify(snapshot) === JSON.stringify(shown)) { onUnchanged(); return snapshot; }
      seenRaw = packed;
      snapshot = shown;
      if (gentle && onPatched) onPatched(snapshot); else onSnapshot(snapshot);
      return next;
    }
    // Sau khi ghi: lệnh chỉ xong khi số sổ đã về và đã vẽ (`book=1`, không chiếu Sheet nên nhanh). Tới lúc đó lệnh khác vẫn bị
    // chặn, nên màn còn số cũ không gửi thêm được (Enter lần nữa ghi hai dòng điều chỉnh) và ô gõ dở bị vẽ đè không tự ghi.
    // Màu Sheet, phí và booking đọc sau ở nền. Trả false khi không đọc được số sổ: bản giữ vẫn mang phiên bản cũ.
    let reloading = null;
    async function reloadAfterSave({ gentle = false } = {}) {
      try { await readLedger({ book: true, gentle }); } catch { return false; }
      const rest = track(readLedger({ background: true }).catch(() => { /* số sổ đã về; màu Sheet giữ nhịp trước */ }));
      reloading = Promise.allSettled([reloading, rest]).then(() => {});
      return true;
    }
    // MO-SO-NHANH-02: Lịch sử của sổ đọc riêng khi mở khung; không đụng bản sổ đang giữ, không cần lệnh đang chờ.
    async function readEvents() {
      const response = await fetcher(`/api/v7/ledger/events?customer=${encodeURIComponent(customerId)}`, { cache: 'no-store' });
      if (!response.ok) throw Error('Không đọc được lịch sử.');
      const body = await response.json();
      if (!body || body.customer_id !== customerId || !Array.isArray(body.events)) throw Error('Dữ liệu lịch sử không hợp lệ.');
      return body;
    }
    // Kết quả cuối theo khóa lệnh (lưu, sổ đổi, lỗi): phần giao diện hỏi đúng lệnh của mình (khung Ghi phiếu thu với phiếu
    // "chưa rõ" đã Thử lại ở đầu sổ), không dựa vào kết quả dùng chung của lệnh gần nhất.
    const settled = new Map();
    const remember = (key, value) => { settled.set(key, value); if (settled.size > 500) settled.delete(settled.keys().next().value); return value; };
    // Sửa 13/11/2026: lệnh đang gửi (tới khi sổ đọc lại xong). Ai dựng số từ sổ (hộp Debit note) chờ settle() trước, để
    // bấm thẳng nút từ ô vừa gõ (ô lưu lúc mất tiêu điểm) vẫn thấy số vừa ghi.
    let inflight = null;
    function send() {
      // Còn `pending` sau khi gửi xong = chưa rõ kết quả: vẽ lại băng đầu sổ để hiện nút Thử lại (sending() đã tắt).
      const run = track(sendOnce().finally(() => { if (inflight === run) inflight = null; if (pending) onSaving(); }));
      inflight = run;
      return run;
    }
    async function sendOnce() {
      const sentKey = pending.body.idempotency_key;
      try {
        const response = await fetcher(pending.path, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body),
        });
        const result = await response.json();
        if (!response.ok) {
          if (result.error === 'STALE_LEDGER') {
            outcome = remember(sentKey, { status: 'stale' });
            pending = null;
            snapshot = null;
            try { await read(); } catch { onNotice('Không tải được sổ mới. Tải lại trang rồi kiểm tra.'); return; }
            onNotice(stale);
            return;
          }
          if (result.error === 'RESULT_UNKNOWN') { outcome = { status: 'unknown' }; onNotice(unknown); return; }
          outcome = remember(sentKey, { status: 'error', result });
          pending = null;
          onNotice(result.message || 'Không lưu được thao tác.');
          return result;
        }
        outcome = remember(sentKey, { status: 'saved', result });
        // Vẽ ngay (không chờ rảnh): dòng hỏi vừa xong phải đóng. Ô đang gõ thuộc hàng đợi, không đi lối này.
        const readBack = await reloadAfterSave();
        // Lệnh khác bị từ chối trong lúc đọc lại sổ đã xóa kết quả dùng chung: gán lại cho đúng lệnh này trước khi nó trả về.
        outcome = settled.get(sentKey);
        pending = null;
        onNotice(!readBack ? 'Đã lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.'
          : result.duplicate_reference ? 'Đã lưu. Tham chiếu trùng với phiếu khác trong sổ.' : 'Đã lưu.');
      } catch {
        outcome = { status: 'unknown' };
        onNotice(unknown);
      }
    }
    // Hợp đồng kết quả của submit (audit 19/11/2026, A02): giá trị trả về KHÔNG cho biết đã lưu — chỉ là thân lỗi khi máy chủ từ
    // chối (để hiện result.message, xét result.error), còn lại undefined (đã lưu, sổ đổi, chưa rõ). Đã lưu hay chưa: đọc
    // lastOutcome().status ('saved' | 'error' | 'stale' | 'unknown', null khi submit ném lỗi) ngay sau await, như mọi chỗ gọi.
    async function submit(action, fields) {
      outcome = null;   // trước mọi lần từ chối: kết quả của lệnh trước (hay chuỗi giá) không được đọc nhầm là của lệnh này
      if (queueRun) { await queueRun; outcome = null; }   // NHAP-NHANH-01: lệnh khác chờ hàng đợi ghi nền xong
      if (running) throw Error(busyText);
      if (pending) throw Error('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.');
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      const [path, intent] = intentOf(action, fields);
      pending = { path, body: { customer_id: customerId, expected_version: snapshot.version,
        idempotency_key: key(), ...intent } };
      return await send();
    }
    // Lệnh sổ đã lọc trường và kiểm kiểu (chung cho submit và hàng đợi ghi nền).
    function intentOf(action, fields) {
      const route = routes[action];
      if (!route) throw Error('Thao tác không hợp lệ.');
      const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
      if (Array.isArray(intent.trips)) intent.trips = intent.trips.map(trip =>
        Object.fromEntries(tripFields.filter(name => Object.hasOwn(trip, name)).map(name => [name, trip[name]])));
      for (const name of ['amount_vnd', 'new_amount_vnd', 'new_value_vnd', 'unit_price_vnd', 'other_fee_vnd']) {
        if (Object.hasOwn(intent, name) && intent[name] !== null && typeof intent[name] !== 'string') throw Error('Số tiền phải là chuỗi VND.');
      }
      if (Object.hasOwn(intent, 'value') && typeof intent.value !== 'string') throw Error('Giá trị ô phải là chuỗi.');
      for (const trip of intent.trips ?? []) {
        if (['unitPriceVnd', 'otherFeeVnd'].some(name => trip[name] !== null && trip[name] !== undefined && typeof trip[name] !== 'string')) throw Error('Số tiền phải là chuỗi VND.');
      }
      return [route[0], intent];
    }
    // ---- NHAP-NHANH-01 (specs/nhap-nhanh-01.md): gõ xong hiện ngay, ghi nền như Sheet ----
    // quick() vá bản sổ ngay (patch: bản sổ → bản đã vá, hoặc null) rồi xếp lệnh vào hàng đợi; các lệnh đi lần lượt, lệnh sau
    // dùng `version` lệnh trước trả về; hết lệnh thì đọc lại sổ một lần. Lệnh bị từ chối: dừng, bỏ các lệnh sau (báo số ô),
    // đọc lại sổ cho ô về số thật. Mất mạng: giữ lệnh đó với cùng khóa (`pending`), Thử lại ghi nốt. Trả Promise xong khi sổ
    // đã đọc lại: {status: saved|error|stale|dropped, result}.
    function quick(action, fields, { patch = null, label = '' } = {}) {
      // Nhận ô này thì câu "Chưa lưu …" của ô vừa bị từ chối sẽ bị câu "Đã lưu." của ô này che mất; chữ đang gõ vẫn ở trong ô.
      // Kiểm trước khi xóa `outcome`: vòng đang dọn còn dùng nó để trả kết quả cho ô bị từ chối.
      if (settling) throw Error('Một ô vừa không lưu được, sổ đang đọc lại. Chờ giây lát rồi nhấn Enter lại.');
      outcome = null;
      if (running) throw Error(busyText);
      if (pending && !queue) throw Error('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.');
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      const [path, intent] = intentOf(action, fields);
      let resolve;
      const done = new Promise(ready => { resolve = ready; });
      queue ??= { items: [], index: 0, version: snapshot.version };
      queue.items.push({ path, intent, key: key(), patch, label, resolve, result: null });
      const patched = patch?.(snapshot);
      if (patched) { snapshot = patched; (onPatched ?? onSnapshot)(patched); }
      if (!queueRun && !pending) runQueue();   // còn lệnh chưa rõ kết quả: chờ người dùng bấm Thử lại
      return done;
    }
    const runQueue = () => {
      queueRun ??= track(loopQuick().finally(() => {
        queueRun = null;
        // Lệnh xếp vào đúng lúc vòng trước vừa bỏ hàng đợi của nó (chưa kịp tới đây) nằm ở hàng đợi mới chưa ai chạy: chạy tiếp.
        if (queue && !pending && queue.index < queue.items.length) runQueue();
        onSaving();
      }));
      onSaving();
      return queueRun;
    };
    // Audit 19/11/2026 (A07): hàng đợi dừng hẳn (lệnh bị từ chối, đã lưu mà không đọc lại được sổ) thì các lệnh đã ghi xong
    // trước đó cũng trả kết quả ngay — người gọi chờ để báo CHỜ KIỂM — không treo tới lượt hàng đợi sau.
    const settleSaved = run => { for (const item of run.items.slice(0, run.index)) item.resolve({ status: 'saved', result: item.result }); };
    async function loopQuick() {
      const run = queue;
      for (;;) {
        while (run.index < run.items.length) {
          const item = run.items[run.index];
          pending ??= { path: item.path, body: { customer_id: customerId, expected_version: run.version, idempotency_key: item.key, ...item.intent } };
          let response, result;
          try {
            response = await fetcher(pending.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body) });
            result = await response.json();
          } catch {
            outcome = { status: 'unknown' };
            onNotice(unknown);
            return;
          }
          if (!response.ok && result?.error === 'RESULT_UNKNOWN') { outcome = { status: 'unknown' }; onNotice(unknown); return; }
          if (!response.ok && result?.error !== 'NO_CHANGE') {
            pending = null;
            const later = run.items.slice(run.index + 1);
            queue = null;
            outcome = remember(item.key, { status: result?.error === 'STALE_LEDGER' ? 'stale' : 'error', result });
            settling = true;
            try { await read({ gentle: true }); } catch { /* câu báo dưới đây vẫn nói ô nào chưa lưu */ } finally { settling = false; }
            const why = result?.error === 'STALE_LEDGER' ? stale : result?.message || 'Không lưu được thao tác.';
            onNotice(`Chưa lưu ${item.label || 'ô vừa sửa'}: ${why}${later.length ? ` ${later.length} ô sửa sau đó cũng chưa lưu, nhập lại các ô đó.` : ''}`);
            settleSaved(run);
            item.resolve(outcome);
            for (const other of later) other.resolve({ status: 'dropped' });
            return;
          }
          pending = null;
          item.result = response.ok ? result : null;
          remember(item.key, { status: 'saved', result: item.result });
          run.index += 1;
          if (response.ok && Number.isSafeInteger(result?.version)) run.version = result.version;
          else if (response.ok) {
            // Lệnh không trả version: đọc lại sổ lấy version trước khi gửi lệnh sau.
            try { run.version = (await read({ book: true, gentle: true })).version; }
            catch {
              const later = run.items.slice(run.index);
              queue = null;
              outcome = { status: 'unknown' };
              onNotice(`Đã lưu nhưng không tải lại được sổ.${later.length ? ` ${later.length} ô sửa sau đó chưa lưu.` : ''} Tải lại trang rồi kiểm tra.`);
              settleSaved(run);
              for (const other of later) other.resolve({ status: 'dropped' });
              return;
            }
          }
        }
        const readBack = await reloadAfterSave({ gentle: true });
        if (run.index < run.items.length) continue;   // gõ thêm trong lúc đọc lại: ghi nốt rồi đọc lại lần nữa
        queue = null;
        outcome = { status: 'saved' };
        for (const item of run.items) item.resolve({ status: 'saved', result: item.result });
        onNotice(readBack ? 'Đã lưu.' : 'Đã lưu nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.');
        return;
      }
    }
    // GIA-O-01 (B): chuỗi lệnh cùng loại trên sổ đang mở (dán cột giá). Lệnh sau dùng phiên bản lệnh trước trả về; đọc lại sổ
    // một lần ở cuối. Mất mạng: `pending` giữ đúng lệnh chưa rõ (cùng khóa), `series` giữ phần còn lại; retry() gửi lại lệnh đó
    // rồi đi tiếp. Lệnh lỗi (sổ vừa đổi…): dừng, đọc lại sổ. Trả {status: saved|stopped|unknown, done, total}.
    let series = null, running = null;
    // Một vòng ghi một lúc: Thử lại (hay bấm đúp) trong lúc vòng đang chạy chỉ chờ vòng đó, không chạy vòng thứ hai trên cùng
    // `series` (hai vòng cùng tăng chỉ số sẽ bỏ sót một chuyến mà vẫn báo đã ghi đủ).
    // Câu báo vẽ sau khi vòng đã xong (running = null): chưa rõ kết quả thì đầu sổ hiện nút Thử lại, không còn "đang ghi".
    const runSeries = () => (running ??= track(loopSeries().then(({ notice }) => { running = null; onNotice(notice); return outcome; },
      error => { running = null; throw error; })));
    async function loopSeries() {
      const run = series, total = run.items.length;
      while (run.index < total) {
        pending ??= { path: run.path, body: { customer_id: customerId, expected_version: run.version, idempotency_key: key(), ...run.items[run.index] } };
        let response, result;
        try {
          response = await fetcher(pending.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending.body) });
          result = await response.json();
        } catch {
          outcome = { status: 'unknown', done: run.index, total };
          return { notice: unknown };
        }
        if (!response.ok && result?.error === 'RESULT_UNKNOWN') { outcome = { status: 'unknown', done: run.index, total }; return { notice: unknown }; }
        if (!response.ok || !Number.isSafeInteger(result?.version)) {
          pending = null;
          try { await read(); } catch { /* sổ không đọc lại được: câu báo dưới đây vẫn nói rõ đã ghi bao nhiêu */ }
          series = null;
          outcome = { status: 'stopped', done: run.index, total, result };
          return { notice: `Ghi được ${run.index}/${total} ${run.noun} rồi dừng: ${result?.message || 'không lưu được thao tác.'} ${run.noun === 'phiếu' ? 'Các dòng chưa ghi còn trong khung.' : 'Kiểm tra các chuyến còn lại.'}` };
        }
        run.version = result.version; run.index += 1; pending = null;
      }
      // Chuỗi còn giữ (đang chạy) tới khi số sổ về: lệnh khác gửi vào lúc đó vẫn bị chặn, không đọc nhầm kết quả.
      const readBack = await reloadAfterSave();
      series = null;
      outcome = { status: 'saved', done: total, total };
      return { notice: readBack ? `Đã ghi ${total} ${run.noun}.` : `Đã ghi ${total} ${run.noun} nhưng không tải lại được sổ. Tải lại trang rồi kiểm tra.` };
    }
    // `what`: chữ trong câu báo ("phiếu" cho dán phiếu thu, PHIEU-WEB-01 mục 3); không truyền thì "giá" hay "ô phụ phí" theo lệnh.
    async function submitSeries(action, list, what) {
      if (queueRun) await queueRun;
      if (running) throw Error(busyText);
      if (pending || series) throw Error('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.');
      outcome = null;
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      const route = routes[action];
      if (!route || !Array.isArray(list) || !list.length) throw Error('Thao tác không hợp lệ.');
      const items = list.map(fields => Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]])));
      for (const intent of items) for (const name of ['unit_price_vnd', 'other_fee_vnd']) {
        if (Object.hasOwn(intent, name) && intent[name] !== null && typeof intent[name] !== 'string') throw Error('Số tiền phải là chuỗi VND.');
      }
      series = { path: route[0], items, index: 0, version: snapshot.version, noun: what ?? (action === 'feeSet' ? 'ô phụ phí' : 'giá') };
      return await runSeries();
    }
    // Lệnh cấn trừ: trả {status: saved|error|stale|unknown, result} để giao diện biết đóng khung hay giữ lại.
    async function submitOffset(action, fields) {
      if (queueRun) await queueRun;
      outcome = null;
      if (running) throw Error(busyText);
      if (pending) throw Error('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.');
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      const route = offsetRoutes[action];
      if (!route) throw Error('Thao tác không hợp lệ.');
      const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
      if (route[1].some(name => name !== 'reference' && !Object.hasOwn(intent, name))) throw Error('Thiếu thông tin cấn trừ.');
      for (const name of idFields) {
        if (!Object.hasOwn(intent, name)) continue;
        const number = Number(intent[name]);
        if (!Number.isSafeInteger(number) || number < 0) throw Error('Mã sổ hoặc phiên bản không hợp lệ.');
        intent[name] = number;
      }
      if (Object.hasOwn(intent, 'amount_vnd') && typeof intent.amount_vnd !== 'string') throw Error('Số tiền phải là chuỗi VND.');
      const head = route[2] === 'target'
        ? { target_customer_id: customerId, target_version: snapshot.version }
        : { customer_id: customerId, expected_version: snapshot.version };
      pending = { path: route[0], body: { ...head, idempotency_key: key(), ...intent } };
      outcome = null;
      await send();
      return outcome ?? { status: 'unknown' };
    }
    // Đọc sổ khách khác chỉ để lấy version và mã phiếu phía bên kia của cặp; không đổi snapshot của sổ đang mở.
    async function readOther(otherId) {
      const response = await net().fetchResponse(`/api/v7/ledger?customer=${encodeURIComponent(otherId)}`, { fetcher, what: 'sổ bên kia của cấn trừ' });
      if (!response.ok) throw Error('Không đọc được sổ bên kia của cấn trừ.');
      const data = await net().readJson(response, 'sổ bên kia của cấn trừ');
      if (!data || Number(data.customer_id) !== Number(otherId) || !Number.isSafeInteger(data.version)) throw Error('Dữ liệu sổ bên kia không hợp lệ.');
      return data;
    }
    async function loadOffsetSources() {
      const response = await net().fetchResponse(`/api/v7/offset-sources?customer=${encodeURIComponent(customerId)}`, { fetcher, what: 'danh sách sổ đang dư tiền' });
      if (!response.ok) throw Error('Không đọc được danh sách sổ đang dư tiền.');
      const data = await net().readJson(response, 'danh sách sổ đang dư tiền');
      if (!data || !Array.isArray(data.sources)) throw Error('Danh sách sổ đang dư tiền không hợp lệ.');
      return data.sources;
    }
    // Lệnh danh mục: trả {status, result} như cấn trừ; xong thì đọc lại sổ (send) để vẽ lại.
    async function submitCatalog(action, fields) {
      if (queueRun) await queueRun;
      outcome = null;
      if (running) throw Error(busyText);
      if (pending) throw Error('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.');
      const route = catalogRoutes[action];
      if (!route) throw Error('Thao tác không hợp lệ.');
      const intent = Object.fromEntries(route[1].filter(name => Object.hasOwn(fields, name)).map(name => [name, fields[name]]));
      pending = { path: route[0], body: { idempotency_key: key(), ...intent } };
      outcome = null;
      await send();
      return outcome ?? { status: 'unknown' };
    }
    async function loadFeeTypes() {
      const response = await net().fetchResponse('/api/v7/fee-types', { fetcher, what: 'danh mục phụ phí' });
      if (!response.ok) throw Error('Không đọc được danh mục phụ phí.');
      const data = await net().readJson(response, 'danh mục phụ phí');
      if (!data || !Array.isArray(data.fee_types)) throw Error('Danh mục phụ phí không hợp lệ.');
      return data.fee_types;
    }
    // VAT-SO-02: số trước → sau của một mốc VAT do máy chủ tính (cùng phép với lệnh ghi), chỉ đọc.
    async function readVatPreview(month, base) {
      const query = new URLSearchParams({ customer: customerId, month, base });
      const response = await net().fetchResponse(`/api/v7/books/vat/preview?${query}`, { fetcher, what: 'xem trước VAT' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.months)) throw Error(data?.message || 'Không xem trước được VAT.');
      return data;
    }
    // NUT-XOA-DONG-02: số tháng trước → sau khi xóa các dòng `rows` (hoặc hủy một phiếu: [{kind:'receipt', pid}]). Máy chủ chạy
    // đúng lệnh xóa/hủy rồi hoàn tác, không ghi gì: không đổi phiên bản sổ, không cần giữ khóa. Lỗi của lệnh thật (sổ vừa đổi)
    // ném ra với `code` của máy chủ để hộp hỏi hiện trước khi bấm.
    async function previewDelete(rows) {
      if (queueRun) await queueRun;   // lệnh ghi nền chưa xong thì phiên bản sổ chưa phải bản mới
      if (snapshot?.status !== 'active') throw Error('Khách chưa có số dư đầu hiệu lực.');
      const data = await net().postJson('/api/v7/rows/delete/preview', { customer_id: customerId, expected_version: snapshot.version,
        idempotency_key: key(), rows }, { fetcher, what: 'số nợ sau khi xóa' });
      if (!Array.isArray(data?.months)) throw Object.assign(Error('Không đọc được số nợ sau khi xóa. Bấm Tính lại.'), { code: 'BAD_BODY' });
      return data;
    }
    // Debit note (DEBIT-NOTE-03): mẫu đang dùng (v3/v4), thông tin công ty, ngân hàng, tên phí Anh/Trung; file cấu hình máy chủ.
    async function readDebitConfig() {
      const response = await net().fetchResponse('/api/v7/debit-note/config', { fetcher, what: 'cấu hình debit note' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.config || !['v3', 'v4'].includes(data.config.template)) throw Error(data?.message || 'Không đọc được cấu hình debit note.');
      return data.config;
    }
    // THONG-TIN-CTY-01: danh bạ cho hộp debit note v4; chưa bật job thì available: false.
    async function readCompanyInfo() {
      const response = await net().fetchResponse('/api/v7/company-info', { fetcher, what: 'Thông tin cty' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.available !== 'boolean') throw Error(data?.message || 'Không đọc được Thông tin cty.');
      return data;
    }
    redraw = () => { if (snapshot) (onRedraw ? onRedraw() : onSnapshot(snapshot)); };
    return { read, readEvents, submit, submitSeries, submitOffset, submitCatalog, loadFeeTypes, readOther, loadOffsetSources, readVatPreview, previewDelete,
      readDebitConfig, readCompanyInfo,
      lastOutcome: () => outcome, retry: async () => { if (series) await runSeries(); else if (queue) await runQueue(); else if (pending) await send(); },
      // NHAP-NHANH-01: hàng đợi đang ghi bình thường là saving(), không phải "còn lệnh chưa rõ" — các nút khác vẫn bấm được
      // (submit chờ hàng đợi xong); kẹt vì mất mạng thì hasPending() như lệnh thường.
      hasPending: () => !!series || !!running || (!queueActive() && (!!pending || !!queue)), snapshot: () => snapshot, quick, saving: () => queueActive(),
      settle: () => Promise.allSettled([inflight, running, queueRun, reloading]).then(() => {}),
      sending: () => !!inflight,   // lệnh thường đang gửi (chưa trả lời): chưa phải "chưa rõ kết quả"
      pendingKey: () => pending?.body?.idempotency_key ?? null, outcomeOf: key => settled.get(key) ?? null,   // khóa của lệnh đang chờ: khung phiếu thu biết lệnh chờ có phải phiếu của mình
      // Chuỗi đang ghi (không phải chưa rõ kết quả): đầu sổ báo tiến độ thay cho nút Thử lại.
      progress: () => (series ? { done: series.index, total: series.items.length, running: !!running } : null),
      // CHO-GHI-01: phần gửi lệnh thẳng (không qua submit) đăng ký việc của mình; tracked bọc trình nghe sự kiện async.
      track, tracked: handler => (...args) => track(handler(...args)) };
  }
  const api = { create, stale, unknown, groupCustomers, listLabels, recentRows, customerLabel, customerLabels, customerName: id => customerNames.get(String(id)), customerRow: id => customerRows.get(id),
    showCustomers: () => showCustomers(), track, idle, busyCount: () => work.size };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.SoKhachV7Api = api;
})();
;
/* Nút "↻ Làm mới" đọc Sheet ngay (specs/v7-sheet-refresh.md). Dùng chung cho sổ khách và Tổng quan.
   Chỉ hỏi/gửi yêu cầu; server không trả số tiền ở đây. Server chưa bật tính năng thì trang giữ chữ cũ. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SheetRefresh = api;
}(typeof self !== 'undefined' ? self : this, function () {
  const POLL_MS = 2000;
  const clock = iso => new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });

  // Chữ cạnh nút cho từng trạng thái; null nghĩa là để trang tự ghi như cũ.
  function label(status, justDone = false) {
    if (!status || status.state === 'unavailable') return null;
    const at = status.sheet_at ? clock(status.sheet_at) : null;
    if (status.state === 'running') return { text: 'Đang lấy từ Sheet… (khoảng 1 phút)', busy: true };
    if (status.state === 'failed') return { text: at ? `Chưa lấy được từ Sheet, đang dùng bản lúc ${at}` : 'Chưa lấy được từ Sheet', error: true };
    if (!at) return null;
    if (justDone) return { text: `Sheet vừa lấy lúc ${at}` };
    return { text: `Sheet lúc ${at} · tự tải mỗi 60 giây` };
  }

  function create({ node, button, onDone = () => {}, fetcher = fetch, timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id) } }) {
    let status = null;
    let timer = null;
    let doneAt = null;   // giờ bản chụp của lượt bấm tay vừa xong: báo "vừa lấy" tới khi có bản khác

    function paint() {
      const view = label(status, !!doneAt && status?.state === 'idle' && status.sheet_at === doneAt);
      if (!view || !node) return;
      node.replaceChildren();
      if (view.busy) {
        const spin = document.createElement('span');
        spin.className = 'sheet-spin';
        spin.setAttribute('aria-hidden', 'true');
        node.append(spin);
      }
      node.append(view.text);
      node.classList.toggle('sheet-busy', !!view.busy);
      node.classList.toggle('sheet-error', !!view.error);
      button?.setAttribute('aria-busy', view.busy ? 'true' : 'false');
    }

    async function call(method) {
      try {
        const response = await fetcher('/api/v7/sheet/refresh', method === 'POST'
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', cache: 'no-store' }
          : { cache: 'no-store' });
        return response.ok ? await response.json() : null;
      } catch { return null; }
    }

    async function apply(next) {
      const wasRunning = status?.state === 'running';
      if (wasRunning && next?.state === 'idle') doneAt = next.sheet_at;
      if (next) status = next;
      else if (wasRunning) status = { ...status, state: 'failed' };
      timers.clearTimeout(timer);
      timer = null;
      if (status?.state === 'running') timer = timers.setTimeout(() => { load(); }, POLL_MS);
      else if (wasRunning && status?.state === 'idle') await onDone();
      paint();
    }

    async function load() { await apply(await call('GET')); }

    // Bấm tay: gửi yêu cầu, rồi hỏi lại 2 giây một lần tới khi xong.
    async function trigger() {
      if (status?.state === 'running') { paint(); return; }
      const next = await call('POST');
      if (!next && status && status.state !== 'unavailable') status = { ...status, state: 'failed' };
      await apply(next);
    }

    return { load, trigger, paint, status: () => status };
  }

  return { create, label };
}));
;
/* Sổ khách V7 bản live — hợp đồng ctx giữa lõi (initLive trong so-khach-v7-ui.js) và các phần so-khach-v7-*-ui.js.
 *
 * FIELDS: mỗi trường của ctx → [ai ghi, kiểu, ai đọc, ý nghĩa]. "core" là lõi; tên khác là tên phần trong PARTS.
 *   Ai ghi "core+fee": lõi tạo trường, phần fee được gán qua setter. Kiểu: giá trị | hàm | đọc (getter, luôn là giá trị mới
 *   nhất) | đọc/ghi (getter + setter) | danh sách (phần đẩy thêm) | móc (phần có thể không ghi, ví dụ trang thiếu
 *   Presence; nơi đọc gọi bằng ?.).
 * PARTS: thứ tự cài các phần — cũng là thứ tự trình nghe sự kiện của chúng trên #app, trước trình nghe của lõi —
 *   kèm file và các trường của phần khác mà phần đó đọc ngay lúc cài (phải do phần đứng trước ghi).
 *
 * install() cài theo PARTS, không theo thứ tự thẻ <script>, và dừng ngay (lỗi nêu tên trường/phần) khi lõi đưa thiếu
 * hoặc thừa trường, thiếu phần, phần đọc lúc cài trường chưa có, hay phần ghi trường không khai.
 * test-so-khach-v7-ctx.js đối chiếu hợp đồng này với mã từng file (đọc, ghi, thứ tự gói). Thêm phần mới: khai trường nó
 * ghi/đọc ở FIELDS, thêm một dòng ở PARTS, thêm file vào so-khach-v7-live.pack.json rồi chạy
 * `node scripts/build-so-khach-pack.js`. */
const SoKhachV7Ctx = (() => {
  'use strict';
  const FIELDS = {
    // Lõi: dữ liệu và hàm dùng chung.
    root: ['core', 'giá trị', 'act ask cols copy debit edit entry fee formula head history loc month offset pay phone presence price ps sheet split trips vat', 'phần tử #app chứa cả sổ'],
    model: ['core', 'giá trị', 'act ask cols debit edit entry fee formula history month offset phone price ps split trips vat', 'SoKhachV7Model — mọi phép tính tiền (ARCH-03)'],
    api: ['core', 'giá trị', 'ask cols debit edit entry fee history images offset price ps sheet split vat', 'phiên API của sổ (đọc, gửi lệnh, giữ phiên bản)'],
    live: ['core', 'giá trị', 'debit edit entry head offset presence price split', 'SoKhachV7Api (tên khách, câu báo dùng chung)'],
    customerId: ['core', 'giá trị', 'debit entry head images offset presence price ps sheet split', 'mã khách của sổ đang mở'],
    escape: ['core', 'hàm', 'act ask cols debit edit entry fee formula head history images loc month offset pay phone price ps sheet split trips vat', 'thoát HTML (CongNoFormat.esc)'],
    fmt: ['core', 'hàm', 'ask edit entry history month pay price trips', 'chuỗi VND nguyên → "1.234.567"; trống → "–"'],
    cell: ['core', 'hàm', 'pay trips', 'ô <td> chữ đã thoát'],
    num: ['core', 'hàm', 'month pay trips', 'ô <td> số, căn phải'],
    empty: ['core', 'hàm', 'trips', 'ô <td> trống'],
    spanOf: ['core', 'hàm', 'edit offset sheet', 'số cột của bảng chứa một hàng (để chèn hàng trải hết bảng)'],
    dateText: ['core', 'hàm', 'ask edit entry fee history images month offset pay price ps sheet split trips', 'yyyy-mm-dd → dd/mm/yyyy'],
    sheetDay: ['core', 'hàm', 'trips', 'ngày trong ô Sheet (số ngày Excel, ISO có giờ) → dd/mm/yyyy'],
    dateInput: ['core', 'hàm', 'edit offset', 'dd/mm/yyyy gõ vào → yyyy-mm-dd'],
    monthKey: ['core', 'hàm', 'ask cols edit entry history loc month pay price ps sheet', 'ngày/tháng → "yyyy-mm"'],
    monthLabel: ['core', 'hàm', 'ask debit edit entry history loc month pay price ps sheet split vat', '"yyyy-mm" → "7/2026"'],
    liveOpenMonth: ['core', 'giá trị', 'month', 'tháng hiện tại theo đồng hồ máy (giờ VN), khi server chưa trả today_month'],
    methods: ['core', 'giá trị', 'edit entry split', 'các hình thức thu'],
    fieldNames: ['core', 'giá trị', 'edit trips', 'tên ô chuyến cho nhãn đọc màn hình'],
    moved: ['core', 'giá trị', 'edit trips', 'Map dòng vừa đổi ngày sang tháng khác → tháng cũ (edit ghi nội dung)'],
    ghosts: ['core', 'giá trị', 'edit month', 'dòng mờ "đã chuyển sang tháng" ở tháng cũ (edit ghi nội dung)'],
    sheetFieldLabel: ['core', 'hàm', 'sheet', 'tên cột Sheet trong khung đối chiếu'],
    resolvableSheetFields: ['core', 'giá trị', 'sheet', 'cột lệch Sheet được lấy theo Sheet'],
    moneyText: ['core', 'hàm', 'edit entry', 'chữ gõ vào → chuỗi VND nguyên (qua model)'],
    referenceFields: ['core', 'hàm', 'entry offset', 'ô Tham chiếu của khung Ghi phiếu thu → { reference }'],
    showNotice: ['core', 'hàm', 'ask cols copy edit entry fee images month offset price ps sheet split', 'băng thông báo trên sổ'],
    renderSnapshot: ['core', 'hàm', 'ps sheet', 'vẽ cả sổ từ một bản GET'],
    redraw: ['core', 'hàm', 'edit fee images loc month pay price', 'vẽ lại từ bản đang có (không tải lại)'],
    redrawWhenFree: ['core', 'hàm', 'fee images price', 'vẽ lại vì dữ liệu về muộn: trong #app đang có dòng hỏi hay ô đang gõ thì hoãn tới khi hết'],
    submit: ['core', 'hàm', 'ask edit entry fee images vat', 'gửi lệnh; lỗi thì hiện ở băng thông báo'],
    columns: ['core', 'giá trị', 'edit month price trips', 'khung cột hiện tại: count, trip, feeStart, unitPrice, tags, all, shipper, shipperCell, consignee, consigneeCell'],
    feeTypeName: ['core', 'hàm', 'cols edit fee formula history ps trips', 'mã loại phụ phí → tên'],
    feeTypes: ['core+fee', 'đọc/ghi', 'core cols debit edit fee formula', 'danh mục loại phụ phí (fee nạp)'],
    feeColumnIds: ['core', 'đọc', 'cols debit fee', 'cột phụ phí của sổ theo bản GET đang vẽ: bộ chung mọi sổ (COT-PHU-PHI-02) rồi cột riêng của sổ'],
    bookFeeIds: ['core', 'đọc', 'cols', 'cột riêng của sổ (sau bộ chung, chỉ sổ này; COT-PHU-PHI-03), theo thứ tự'],
    shownFeeIds: ['core', 'đọc', 'cols fee formula month ps trips', 'cột riêng đang hiện: có khoản trong tháng đang xem, hoặc mọi cột khi đã bấm Hiện (SO-GON-07)'],
    shownCols: ['core', 'đọc', 'formula month trips', 'cột phí vẽ ra theo thứ tự: Cước tàu, customs, domestic rồi các loại còn lại của shownFeeIds (COT-CUOC-TAU-01)'],
    oceanId: ['core', 'đọc', 'cols fee formula month trips', 'mã loại Cước tàu khi sổ có cột riêng đó, không thì null (COT-CUOC-TAU-01)'],
    feeEmpty: ['core', 'đọc', 'month', 'số cột riêng trống cả tháng đang xem (SO-GON-07)'],
    feeShowAll: ['core', 'đọc', 'month', 'đang hiện cả cột phí trống: tháng mở, hoặc đã bấm nút (SO-GON-07 sửa đổi 25/11 và 17/12/2026)'],
    toggleFeeColumns: ['core', 'hàm', 'month', 'đổi hiện/ẩn cột phí trống cho mọi tháng của lần mở sổ này rồi vẽ lại (SO-GON-07)'],
    snapshot: ['core', 'đọc', 'ask cols debit edit entry fee formula history images offset price ps sheet split trips vat', 'bản GET đang vẽ'],
    historyOpen: ['core+edit', 'đọc/ghi', 'edit history', 'khung Lịch sử đang mở'],
    busyChecks: ['core', 'danh sách', 'act ask cols core debit entry fee images price split', 'hàm báo đang mở khung/nhập dở → tạm dừng tự cập nhật'],
    // Phần vẽ vùng màn hình.
    pageHead: ['head', 'hàm', 'core', 'phần trái đầu trang: tên khách ▾, mặt hàng của sổ'],
    historyList: ['history', 'hàm', 'core', 'phần thân khung Lịch sử từ bản GET đang vẽ; thân GET không có events thì nạp riêng khi khung mở, theo version (MO-SO-NHANH-02)'],
    legacyTripRow: ['trips', 'hàm', 'month', 'hàng chuyến của dòng sổ gốc'],
    webTripRow: ['trips', 'hàm', 'month', 'hàng chuyến web'],
    sheetPendingRows: ['trips', 'hàm', 'month', 'hàng chuyến Sheet chờ duyệt/lệch chưa nối'],
    bookingMissingRows: ['trips', 'hàm', 'month', 'dòng mờ chuyến booking có mà sổ chưa có (DONG-MO-BOOKING-01)'],
    conflictsAfterRender: ['trips', 'hàm', 'core', 'tô dòng khác Sheet, nhãn nói tiền có đổi không và nút Xem, sau khi vẽ'],
    payRows: ['pay', 'hàm', 'month', 'các hàng của danh sách phiếu thu một tháng'],
    monthSections: ['month', 'hàm', 'core', 'các bảng tháng và thanh chip tháng'],
    shownMonthKey: ['month', 'hàm', 'cols core loc vat', 'tháng sẽ vẽ của một bản GET, để dựng khung cột trước khi vẽ (SO-GON-07)'],
    shownMonthCurrent: ['month', 'hàm', 'core', 'tháng sẽ vẽ có phải tháng hiện tại không: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống (SO-GON-07)'],
    monthsAfterRender: ['month', 'hàm', 'core', 'cuộn tới tháng của ?month= và tô chip tháng đang xem sau khi vẽ'],
    showMonth: ['month', 'hàm', 'edit entry phone ps sheet', 'hiện chi tiết một tháng đang thu gọn (vẽ lại) trước khi tìm dòng của tháng đó'],
    goMonth: ['month', 'hàm', 'loc', 'người bấm sang tháng khác: như showMonth nhưng tháng đang xem còn ô gõ dở thì báo và trả về false'],
    locAfterRender: ['loc', 'hàm', 'core', 'tô dòng và thanh ?loc= sau khi vẽ'],
    locMonths: ['loc', 'hàm', 'month', 'tháng có dòng ?loc= cần xử lý (để tự hiện chi tiết)'],
    // Phần tính năng: hàm cho phần khác.
    missingPrice: ['loc', 'hàm', 'month', 'các chuyến chưa có đơn giá của cả sổ: [{ key, month, counted }], chung cho nhãn "n chưa giá" và ?loc=thieu-gia'],
    missingPriceNote: ['loc', 'hàm', 'month', 'câu nói Phát sinh đang gồm gì khi có chuyến chưa có giá'],
    showLoc: ['loc', 'hàm', 'month', 'mở ?loc= ngay trong trang, không tải lại ("n chưa có giá" trên thanh tháng)'],
    reviewReasonText: ['history', 'giá trị', 'edit', 'lý do CHỜ KIỂM → câu tiếng Việt'],
    todayIso: ['offset', 'hàm', 'edit entry split', 'hôm nay (giờ VN) dạng yyyy-mm-dd'],
    startOffset: ['offset', 'hàm', 'entry', 'kiểm phiếu CẤN TRỪ của khung Ghi phiếu thu và mở hộp xác nhận cấn trừ'],
    openOffsetReceipt: ['offset', 'hàm', 'act edit', 'mở hỏi hủy/sửa khoản cấn trừ'],
    // NUT-XOA-DONG-02: việc làm với dòng — ⋯ cuối dòng, ô tích ở cột STT, thanh việc làm, hộp hỏi giữa màn.
    askRows: ['ask', 'hàm', 'act entry sheet', 'hộp hỏi giữa màn trước khi xóa/hủy dòng: các dòng, số nợ tháng trước → sau do máy chủ tính thử'],
    rowInfo: ['ask', 'hàm', 'act', 'tên, ngày, số tiền một dòng của bản GET đang vẽ ("trip:12", "legacy:5", "adjustment:3", "receipt:pid")'],
    rowPick: ['act', 'hàm', 'month trips', 'ô tích chọn dòng ở cột STT (dòng xóa được của tháng mở)'],
    rowMore: ['act', 'hàm', 'month pay trips', 'nút ⋯ cuối dòng mở danh sách việc của dòng'],
    rowPicks: ['act', 'hàm', 'fee', 'các dòng đang tích; { fee: true } chỉ các chuyến thêm phụ phí được'],
    rowPicksClear: ['act', 'hàm', 'fee', 'bỏ tích mọi dòng (thêm phụ phí nhiều chuyến xong)'],
    openInfoEdit: ['edit', 'hàm', 'sheet', 'mở sửa một ô chuyến'],
    editAdjustment: ['edit', 'hàm', 'act', 'mở dòng sửa số/ghi chú của một điều chỉnh cả tháng tại chỗ (SUA-DC-THANG-01)'],
    markOf: ['edit', 'hàm', 'fee', 'nhận dạng một ô/nút (thẻ, lớp đầu, data-*) để tìm lại sau khi sổ vẽ lại'],
    findMark: ['edit', 'hàm', 'fee', 'tìm lại ô/nút của markOf trong bảng đang hiện'],
    stepRow: ['edit', 'hàm', 'fee', 'tiêu điểm sang ô cùng cột ở hàng chuyến trên/dưới (SO-GON-04 L5)'],
    focusMark: ['edit', 'hàm', 'core', 'ghi ô đang có tiêu điểm trước khi vẽ lại'],
    focusBack: ['edit', 'hàm', 'core', 'trả tiêu điểm về ô đó sau khi vẽ lại (không rơi về BODY)'],
    entryButton: ['entry', 'hàm', 'core', 'nút "Ghi phiếu thu" ở đầu sổ (SO-GON-04)'],
    entryAfterRender: ['entry', 'hàm', 'core', 'băng kết quả phiếu vừa ghi và chỗ dán ảnh của khung Ghi phiếu thu, sau khi vẽ'],
    entryImageKey: ['entry', 'hàm', 'images', 'khóa nháp ảnh của khung Ghi phiếu thu (mở khung nếu đang đóng); null khi chưa ghi được'],
    afterOffsetSaved: ['entry', 'hàm', 'offset', 'cấn trừ ghi xong: khung Ghi phiếu thu về trống và đóng'],
    openSplit: ['split', 'hàm', 'entry', 'mở khung Một lần chuyển cho nhiều sổ, điền sẵn chữ đang gõ ở khung Ghi phiếu thu (PHIEU-WEB-01)'],
    // Móc: lõi/phần khác gọi bằng ?. — phần không cài được (thiếu DOM, thiếu Presence) thì không có.
    newTripsAfterRender: ['sheet', 'móc', 'core', 'dải "n chuyến mới từ Sheet chờ duyệt" trên thanh việc, sau khi vẽ'],
    removedAfterRender: ['sheet', 'móc', 'core', 'báo dòng Sheet không còn, sau khi vẽ'],
    roadChoicesAfterRender: ['sheet', 'móc', 'core', 'chuyến bộ chờ chọn sổ (WEB-CHINH-01): dải và khung chọn sổ, sau khi vẽ'],
    feeTarget: ['fee', 'hàm', 'formula ps', 'chuyến hay dòng sổ gốc của một đích phụ phí ("trip:12", "legacy:5"): đơn giá, Thành tiền, các khoản; null khi không có'],
    feeAfterRender: ['fee', 'móc', 'core', 'khôi phục khung phụ phí sau khi vẽ'],
    colsAfterRender: ['cols', 'móc', 'core', 'cột phí vừa đổi sáng lại và menu cột bám lại nút của nó sau khi vẽ (COT-PHU-PHI-02)'],
    feeColumnAdd: ['cols', 'móc', 'month', 'nút "+ Cột phí" trên thanh bảng chuyến: thêm cột phụ phí cho sổ này (COT-PHU-PHI-03)'],
    rowActAfterRender: ['act', 'móc', 'ask core', 'tích lại dòng đã chọn còn trên màn và vẽ thanh việc làm sau khi vẽ'],
    rowPicksChanged: ['fee', 'móc', 'act', 'vừa đổi dòng tích: khung thêm phụ phí nhiều chuyến vẽ lại'],
    presenceStale: ['presence', 'móc', 'core', 'thêm tên người cùng mở sổ vào câu "Sổ vừa thay đổi"'],
    imagesOnSnapshot: ['images', 'móc', 'core', 'nạp danh sách ảnh chứng từ khi có bản GET mới'],
    imageClip: ['images', 'móc', 'pay', 'nút 📎 cạnh số tiền phiếu'],
    imageEntryBox: ['images', 'móc', 'entry', 'chỗ dán ảnh trong khung Ghi phiếu thu'],
    afterReceiptSaved: ['images', 'móc', 'entry', 'đính ảnh đã dán sau khi ghi phiếu; trả một câu cho băng kết quả'],
    priceOnSnapshot: ['price', 'móc', 'core', 'nạp trạng thái bảng giá khi có bản GET mới'],
    vatSetting: ['vat', 'móc', 'core', 'nút VAT trên thanh chuyến (cài đặt sổ), chữ trên nút ghi trạng thái của tháng đang xem (VAT-SO-01)'],
    priceButtons: ['price', 'móc', 'core', 'nút của bảng giá ở đầu sổ: { task: Điền giá theo bảng (thanh việc), setting: nút Bảng giá trên thanh chuyến }'],
    priceAfterRender: ['price', 'móc', 'core', 'chữ nhỏ giá theo bảng ở ô Đơn giá sau khi vẽ'],
    priceTableOn: ['price', 'móc', 'core', 'sổ có bảng giá: ô Đơn giá có thể in nhãn "≠ bảng" hay lý do thiếu giá nên cột rộng 136px (SO-GON-08 gói 8)'],
    psAfterRender: ['ps', 'móc', 'core', 'nút và khung tách phụ phí theo PS sau khi vẽ'],
    psOpen: ['ps', 'móc', 'loc', 'mở hộp phụ phí phát sinh của một dòng ("trip-12", "legacy-5"), khi mở từ Việc cần làm (QT-01)'],
    formulaAfterRender: ['formula', 'móc', 'core', 'ô máy tính của hàng chuyến bấm được để xem công thức, sau khi vẽ (CONG-THUC-O-01)'],
    phoneAsks: ['phone', 'hàm', 'ps', 'điện thoại: mở lần lượt khung chi tiết của các cont có phụ phí cần xem; màn rộng trả false'],
    phoneAfterRender: ['phone', 'móc', 'core', 'bảng chuyến ba cột và khung chi tiết trên điện thoại, sau khi vẽ (DIEN-THOAI-CHUYEN-01)'],
  };
  const PARTS = [
    // phone đứng đầu: trình nghe pha capture của nó chặn sửa ô trên điện thoại trước mọi phần khác.
    ['phone', 'so-khach-v7-phone-ui.js', []],
    ['head', 'so-khach-v7-head-ui.js', []],
    ['history', 'so-khach-v7-history-ui.js', []],
    ['sheet', 'so-khach-v7-sheet-ui.js', []],
    ['offset', 'so-khach-v7-offset-ui.js', []],
    ['ask', 'so-khach-v7-row-ask-ui.js', []],
    ['act', 'so-khach-v7-row-act-ui.js', []],
    ['edit', 'so-khach-v7-edit-ui.js', ['reviewReasonText', 'todayIso', 'openOffsetReceipt']],
    ['fee', 'so-khach-v7-fee-ui.js', []],
    ['cols', 'so-khach-v7-cot-phi-ui.js', []],
    ['copy', 'so-khach-v7-copy-ui.js', []],
    ['presence', 'so-khach-v7-presence-ui.js', []],
    ['images', 'so-khach-v7-images-ui.js', []],
    ['debit', 'so-khach-v7-debit-ui.js', []],
    ['price', 'so-khach-v7-price-ui.js', []],
    ['vat', 'so-khach-v7-vat-ui.js', []],
    ['ps', 'so-khach-v7-ps-ui.js', []],
    ['split', 'so-khach-v7-split-ui.js', []],
    ['entry', 'so-khach-v7-entry-ui.js', []],
    ['trips', 'so-khach-v7-trips-ui.js', ['rowPick', 'rowMore']],
    ['pay', 'so-khach-v7-pay-ui.js', ['rowMore']],
    ['month', 'so-khach-v7-month-ui.js', ['legacyTripRow', 'webTripRow', 'sheetPendingRows', 'bookingMissingRows', 'payRows', 'rowPick', 'rowMore']],
    ['loc', 'so-khach-v7-loc-ui.js', []],
    ['formula', 'so-khach-v7-cong-thuc-ui.js', []],
  ];
  const KINDS = ['giá trị', 'hàm', 'đọc', 'đọc/ghi', 'danh sách', 'móc'];
  const writer = name => FIELDS[name][0].split('+')[0];
  const setters = name => FIELDS[name][0].split('+').slice(1);
  const readers = name => FIELDS[name][2].split(' ').filter(Boolean);

  function install(ctx, registry) {
    const fail = text => { throw Error(`Hợp đồng ctx sổ khách (so-khach-v7-ctx.js): ${text}`); };
    const core = Object.keys(FIELDS).filter(name => writer(name) === 'core');
    const given = Object.keys(ctx);
    const missing = core.filter(name => !given.includes(name)), extra = given.filter(name => !core.includes(name));
    if (missing.length || extra.length) fail(`lõi thiếu ${missing.join(', ') || '–'}; thừa ${extra.join(', ') || '–'}`);
    for (const name of Object.keys(registry)) if (!PARTS.some(([part]) => part === name)) fail(`phần "${name}" chưa khai trong PARTS`);
    for (const [name, file, needs] of PARTS) {
      if (typeof registry[name] !== 'function') fail(`thiếu phần "${name}" (thẻ <script src="${file}">)`);
      const absent = needs.filter(field => ctx[field] === undefined);
      if (absent.length) fail(`phần "${name}" cần ${absent.join(', ')} ngay lúc cài nhưng chưa có`);
      const before = new Set(Object.keys(ctx));
      registry[name](ctx);
      const stray = Object.keys(ctx).filter(field => !before.has(field) && (!Object.hasOwn(FIELDS, field) || writer(field) !== name));
      if (stray.length) fail(`phần "${name}" ghi trường không khai: ${stray.join(', ')}`);
    }
    const lacking = Object.keys(FIELDS).filter(name => writer(name) !== 'core' && FIELDS[name][1] !== 'móc' && ctx[name] === undefined);
    if (lacking.length) fail(`chưa phần nào ghi ${lacking.join(', ')}`);
    return ctx;
  }

  return { FIELDS, PARTS, KINDS, writer, setters, readers, install };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7Ctx;
;
/* Câu chữ của Lịch sử: mỗi sự kiện một nhãn và một câu "trước → sau", ghi chú, giờ, tên ngắn người làm.
 * Dùng chung cho khung Lịch sử của sổ (so-khach-v7-history-ui.js) và trang Lịch sử ghi sổ (LICH-SU-GHI-SO-01), để hai nơi
 * nói cùng một câu. Container của chuyến và số phiếu tra theo id trong `snapshot()` ({ trips, receipts, legacy_rows }). */
globalThis.LichSuCau = (() => {
  'use strict';
  function create({ fmt, dateText, monthKey, monthLabel, model, feeTypeName, snapshot }) {
    const ctx = { get snapshot() { return snapshot(); }, feeTypeName };
    const eventLabels = { paste: 'Dán lô chuyến', price_edit: 'Sửa giá', adjust_trip: 'Điều chỉnh chuyến',
      adjust_month: 'Điều chỉnh cả tháng', receipt: 'Ghi phiếu thu', receipt_edit: 'Sửa thông tin phiếu', month_lock: 'Mở/khóa tháng',
      void: 'Hủy phiếu', reallocation: 'Phân bổ lại', import: 'Nhập số dư đầu', trip_review: 'Kết luận CHỜ KIỂM',
      trip_edit: 'Sửa ô chuyến', trip_delete: 'Xóa chuyến', legacy_edit: 'Sửa dòng sổ gốc', legacy_delete: 'Xóa dòng sổ gốc',
      sheet_conflict_resolved: 'Đối chiếu Sheet', fee_migration: 'Tách phụ phí', customer_attr: 'Gán mặt hàng',
      add_trip_fees: 'Thêm phụ phí', set_trip_fee_type: 'Sửa phụ phí', replace_trip_fee: 'Sửa khoản phụ phí',
      void_trip_fee: 'Xóa khoản phụ phí', set_book_fee_columns: 'Đổi cột phụ phí riêng', rewrite_trip_fees: 'Tách phụ phí theo PS',
      receipt_image: 'Đính ảnh chứng từ', receipt_image_remove: 'Gỡ ảnh chứng từ',
      price_table_edit: 'Sửa bảng giá', price_table_apply: 'Điền giá theo bảng',
      adjust_month_delete: 'Xóa điều chỉnh cả tháng' };
    const counterparty = event => event.counterparty_name ?? event.after?.counterparty_name;
    const labelOf = event => event.kind === 'month_lock' && typeof event.after?.locked === 'boolean' ? event.after.locked ? 'Khóa tháng' : 'Mở khóa tháng'
      : event.kind === 'receipt' && counterparty(event) != null ? 'Cấn trừ'
        : event.kind === 'rewrite_trip_fees' && event.after?.source?.kind === 'sheet_total' ? 'Bù phụ phí theo Sheet'
        // KHACH-WEB-01: gán/bỏ tên chủ hàng booking cũng là customer_attr (đổi thông tin sổ, không đụng tiền).
        : event.kind === 'customer_attr' && (event.after?.booking_name_added || event.after?.booking_name_removed) ? 'Tên trên booking'
        // VAT-SO-01: đặt VAT 8% của sổ cũng là customer_attr, nhưng đổi tiền nên nằm ở nhóm Giá/phụ phí.
        : event.kind === 'customer_attr' && event.after?.vat ? 'VAT 8%'
        : Object.hasOwn(eventLabels, event.kind) ? eventLabels[event.kind] : 'Thao tác khác';
    // Lọc theo loại: Thu · Chuyến · Giá/phụ phí · Khóa tháng · Tất cả. Nhập số dư đầu và thao tác lạ chỉ ở Tất cả.
    const GROUPS = [['thu', 'Thu'], ['chuyen', 'Chuyến'], ['gia', 'Giá/phụ phí'], ['khoa', 'Khóa tháng'], ['all', 'Tất cả']];
    const FEE_KINDS = ['add_trip_fees', 'set_trip_fee_type', 'replace_trip_fee', 'void_trip_fee', 'set_book_fee_columns', 'rewrite_trip_fees'];
    const kindGroups = { thu: ['receipt', 'receipt_edit', 'void', 'reallocation', 'receipt_image', 'receipt_image_remove'],
      chuyen: ['paste', 'trip_edit', 'trip_delete', 'legacy_edit', 'legacy_delete', 'trip_review', 'sheet_conflict_resolved'],
      gia: ['price_edit', 'adjust_trip', 'adjust_month', 'adjust_month_delete', 'price_table_edit', 'price_table_apply', 'fee_migration', ...FEE_KINDS],
      khoa: ['month_lock'] };
    function groupOf(event) {
      // Dòng sổ gốc: khoản thu thuộc Thu, sửa đơn giá/phụ phí thuộc Giá/phụ phí.
      const legacy = event.before?.legacy;
      if (['legacy_edit', 'legacy_delete'].includes(event.kind) && legacy?.kind === 'receipt') return 'thu';
      if (event.kind === 'customer_attr' && event.after?.vat) return 'gia';
      if (event.kind === 'legacy_edit' && ['unit_price_vnd', 'other_fee_vnd'].includes(legacy?.field)) return 'gia';
      return Object.keys(kindGroups).find(group => kindGroups[group].includes(event.kind)) ?? '';
    }
    const containerOf = id => id == null ? '' : (ctx.snapshot?.trips ?? []).find(trip => String(trip.id) === String(id))?.container || `#${id}`;
    const receiptOf = id => (ctx.snapshot?.receipts ?? []).find(item => String(item.id) === String(id));
    const day = value => dateText(value) || '–';
    const signed = value => { const text = fmt(value); return /^[0-9]/.test(text) ? `+${text}` : text; };
    // Phân bổ của phiếu: "trừ T8 1.000.000 · T9 199.000.000; ứng trước T10 5.000.000" (tháng khác năm của phiếu ghi thêm năm).
    const monthShort = (value, year) => { const key = monthKey(value); return key ? `T${Number(key.slice(5))}${key.slice(0, 4) === year ? '' : `/${key.slice(0, 4)}`}` : '–'; };
    function allocText(lines, year) {
      const list = Array.isArray(lines) ? lines : [];
      const part = (advance, word) => {
        const items = list.filter(line => (line?.kind === 'advance') === advance).map(line => `${monthShort(line.month, year)} ${fmt(line.amount_vnd)}`);
        return items.length ? `${word} ${items.join(' · ')}` : '';
      };
      return [part(false, 'trừ'), part(true, 'ứng trước')].filter(Boolean).join('; ');
    }
    // PHU-PHI-01: lệnh phụ phí ghi {targets: [{trip_id|legacy_row_id, fee_lines, counted_vnd}], batch_count} trước → sau.
    const feeTargetName = target => {
      const snapshot = ctx.snapshot;
      const row = target.trip_id != null ? (snapshot?.trips ?? []).find(trip => trip.id === Number(target.trip_id))
        : (snapshot?.legacy_rows ?? []).find(item => item.id === Number(target.legacy_row_id));
      return (target.trip_id != null ? row?.container : row?.current?.container) || `#${target.trip_id ?? target.legacy_row_id}`;
    };
    const feeTotalText = lines => { const total = model.feeCells(lines ?? [], []).totalVnd; return total === null ? '–' : model.formatVnd(total); };
    function describeFeeEvent(event) {
      if (event.kind === 'set_book_fee_columns') {
        // COT-PHU-PHI-03: trước → sau là cột chỉ của sổ này (sau bộ chung); rỗng là sổ không có cột riêng.
        const names = list => (list ?? []).map(item => ctx.feeTypeName(item?.fee_type_id ?? item)).join(', ') || 'không có';
        return `Cột riêng: ${names(event.before?.fee_columns)} → ${names(event.after?.fee_columns)}`;
      }
      const before = event.before?.targets ?? [], after = event.after?.targets ?? [];
      const parts = after.slice(0, 5).map((target, index) => {
        const old = before[index] ?? {};
        const added = (target.fee_lines ?? []).filter(line => line.id == null)
          .map(line => `${ctx.feeTypeName(line.fee_type_id)} ${fmt(line.amount_vnd)}${line.note ? ` (${line.note})` : ''}`);
        const counted = target.legacy_row_id != null && old.counted_vnd != null && old.counted_vnd !== target.counted_vnd
          ? ` · Thành tiền: ${fmt(old.counted_vnd)} → ${fmt(target.counted_vnd)}` : '';
        return `${feeTargetName(target)}: phụ phí ${feeTotalText(old.fee_lines)} → ${feeTotalText(target.fee_lines)}${added.length ? ` (${added.join(', ')})` : ''}${counted}`;
      });
      const count = event.after?.batch_count ?? after.length;
      return `${count > 1 ? `${count} chuyến · ` : ''}${parts.join(' · ')}${after.length > 5 ? ` · và ${after.length - 5} chuyến khác` : ''}`;
    }
    const reviewReasonText = { BASELINE_CODE_MATCH: 'Trùng mã với dòng sổ gốc', BASELINE_DATE_WINDOW: 'Cùng container, lệch ngày ≤3 ngày với dòng sổ gốc',
      BASELINE_UNDATED_MONTH: 'Cùng container, cùng tháng với dòng sổ gốc không có ngày',
      WEB_DUPLICATE: 'Trùng chuyến đã nhập trên web', BATCH_DUPLICATE: 'Trùng trong cùng lô dán' };
    const fieldLabels = { container: 'Container', carrier: 'Hãng tàu', shipper: 'Shipper', event_date: 'Ngày chuyến', origin: 'Nơi đi',
      destination: 'Nơi đến', unit_price_vnd: 'Đơn giá', other_fee_vnd: 'Phụ phí', domestic_vnd: 'Nội địa' };
    const cellText = (field, value) => value === null || value === undefined || value === '' ? '–'
      : field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value);
    // Một ô trước → sau, kèm chuyển tháng và số tính của dòng sổ gốc nếu đổi.
    function describeCellEvent(event) {
      const legacy = event.kind.startsWith('legacy');
      const before = (legacy ? event.before?.legacy : event.before?.trip) ?? {};
      const after = (legacy ? event.after?.legacy : event.after?.trip) ?? {};
      // Sự kiện sửa ô chuyến web chỉ mang id: lấy container từ sổ đang xem (chuyến đã xóa có ảnh đủ ở `before`).
      const known = legacy ? null : (ctx.snapshot?.trips ?? []).find(row => String(row.id) === String(before.id ?? after.id));
      const paid = before.kind === 'receipt';
      const who = `${paid ? 'Khoản thu sổ gốc' : legacy ? 'Dòng sổ gốc' : 'Chuyến'} ${before.container || after.container || known?.container || '–'}`;
      if (event.kind.endsWith('_delete')) {
        const amount = legacy ? before.counted_vnd : before.amount_vnd;
        if (paid) return `${who} · tháng ${monthLabel(monthKey(before.month ?? before.debt_month))} · Số đã trừ nợ: ${fmt(amount)}`;
        return `${who} · ${cellText('event_date', before.event_date)} · tháng ${monthLabel(monthKey(before.month ?? before.debt_month))} · ${legacy ? 'Số đang tính' : 'Thành tiền'}: ${fmt(amount)}`;
      }
      const field = after.field ?? before.field;
      // NGAY-THU-GOC-01: khoản thu sổ gốc chỉ sửa được ngày thu; nhận ra khoản bằng số tiền, vì khối phiếu thu không hiện container.
      if (paid) return `Khoản thu sổ gốc ${fmt(before.counted_vnd)} · Ngày thu: ${cellText(field, before.value)} → ${cellText(field, after.value)}`;
      const parts = [`${who} · ${fieldLabels[field] ?? 'Ô'}: ${cellText(field, before.value)} → ${cellText(field, after.value)}`];
      const from = legacy ? before.month : event.after?.moved_from_month, to = legacy ? after.month : event.after?.moved_to_month;
      if (from && to && monthKey(from) !== monthKey(to)) parts.push(`Chuyển tháng ${monthLabel(monthKey(from))} → ${monthLabel(monthKey(to))}`);
      if (legacy && before.counted_vnd !== after.counted_vnd) parts.push(`Số tính: ${fmt(before.counted_vnd)} → ${fmt(after.counted_vnd)}`);
      if (event.after?.review_reason) parts.push(`CHỜ KIỂM: ${reviewReasonText[event.after.review_reason] ?? 'Nghi trùng'}`);
      return parts.join(' · ');
    }
    // Phiếu thu: "PH-012: 200.000.000 đ ngày 15/10/2026 · THU TIỀN (trừ T8 1.000.000 · T9 199.000.000)".
    function receiptText(event) {
      const after = event.after ?? {};
      const head = [after.pid, `${fmt(after.amount_vnd)} đ ngày ${day(after.date)}`].filter(Boolean).join(': ');
      if (counterparty(event) != null) return `${head} · sổ bên kia ${counterparty(event)}`;
      const alloc = allocText(after.allocations, String(after.date ?? '').slice(0, 4));
      return `${head}${after.method ? ` · ${after.method}` : ''}${after.reference ? ` · tham chiếu ${CongNoFormat.receiptNote(after.reference, after.date).label}` : ''}${alloc ? ` (${alloc})` : ''}`;
    }
    const metaFields = [['date', 'ngày', day], ['method', 'hình thức', String], ['reference', 'tham chiếu', value => CongNoFormat.receiptNote(value).label || '–']];
    function receiptEditText(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      const show = (value, format) => value === null || value === undefined || value === '' ? '–' : format(value);
      const changes = metaFields.filter(([field]) => Object.hasOwn(after, field) && (before[field] ?? '') !== (after[field] ?? ''))
        .map(([field, word, format]) => `${word} ${show(before[field], format)} → ${show(after[field], format)}`);
      return `${after.pid ?? before.pid ?? ''}: ${changes.join(' · ') || 'không đổi'}`;
    }
    function priceText(event) {
      const before = event.before?.price ?? {}, after = event.after?.price ?? {};
      const name = containerOf(after.trip_id ?? before.trip_id);
      const parts = [['unit_price_vnd', 'Đơn giá'], ['other_fee_vnd', 'Phụ phí']].filter(([field]) => (before[field] ?? null) !== (after[field] ?? null))
        .map(([field, label]) => `${label}: ${fmt(before[field])} → ${fmt(after[field])}`);
      return `${name ? `Chuyến ${name} · ` : ''}${parts.join(' · ') || `Đơn giá: ${fmt(after.unit_price_vnd)}`}`;
    }
    function pasteText(event) {
      const trips = Array.isArray(event.after?.trips) ? event.after.trips : [];
      const items = trips.slice(0, 5).map(trip => `${trip.container || 'phí lẻ'} (${trip.event_date ? dateText(trip.event_date) : trip.date || 'không ngày'}`
        + `${trip.unitPriceVnd ? `, ${fmt(trip.unitPriceVnd)}` : ''})`);
      const review = trips.filter(trip => trip.status === 'pending_review').length;
      return `${trips.length} chuyến: ${items.join(' · ')}${trips.length > 5 ? ` · và ${trips.length - 5} chuyến khác` : ''}${review ? ` · ${review} chuyến chờ kiểm` : ''}`;
    }
    function adjustTripText(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      const field = after.field ?? before.field;
      const fieldLabel = field === 'unit_price_vnd' ? 'Đơn giá' : field === 'other_fee_vnd' ? 'Phụ phí' : null;
      const parts = [`Chuyến ${containerOf(before.trip ?? after.trip_id) || '–'}`];
      if (fieldLabel) parts.push(`${fieldLabel}: ${fmt(before.new_value_vnd)} → ${fmt(after.new_value_vnd)}`);
      parts.push(`Thành tiền: ${fmt(before.amount_vnd ?? after.old_amount_vnd)} → ${fmt(after.new_amount_vnd)}`, `Điều chỉnh: ${signed(after.delta_vnd)}`);
      return parts.join(' · ');
    }
    // Câu đi sau tên thao tác; thao tác lạ không có câu (không lộ mã hay khóa JSON).
    function describeEvent(event) {
      const before = event.before ?? {}, after = event.after ?? {};
      if (event.kind === 'customer_attr' && after.vat) {
        const name = base => ({ none: 'Không', price: 'Trên đơn giá', row: 'Trên cả chuyến' })[base] ?? '—';
        return `${name(before.vat?.base)} → ${name(after.vat.base)} · từ tháng ${monthLabel(monthKey(after.vat.from_month))}`;
      }
      if (event.kind === 'customer_attr' && after.commodity_name) return `Mặt hàng: ${after.commodity_name} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.transport_mode) return `Cảng/bộ: ${{ CANG: 'Cảng', BO: 'Bộ' }[after.transport_mode] ?? '—'} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.booking_name_added) return `thêm ${after.booking_name_added} · nợ không đổi`;
      if (event.kind === 'customer_attr' && after.booking_name_removed) return `bỏ ${after.booking_name_removed} · nợ không đổi`;
      if (event.kind === 'sheet_conflict_resolved') {
        if (after.field === 'task_assignment') return `Chọn sổ nhận chuyến · chưa giá, nợ không đổi`;
        if (after.field === 'task_price') return after.decision === 'use_sheet'
          ? `Lấy giá Sheet: đơn giá ${fmt(before.value?.unit_price_vnd)} → ${fmt(after.target_value?.unit_price_vnd)}, phụ phí ${fmt(before.value?.other_fee_vnd)} → ${fmt(after.target_value?.other_fee_vnd)}`
          : `Giữ giá web: đơn giá ${fmt(after.target_value?.unit_price_vnd)}, phụ phí ${fmt(after.target_value?.other_fee_vnd)} · nợ không đổi`;
        if (after.field === 'task_removed') return `Giữ chuyến ${after.target_value?.container || ''} · nợ không đổi`;
        if (after.field === 'task_ps') return `Phụ phí PS: trả lời hết báo, giữ phụ phí web ${fmt(after.target_value?.other_fee_vnd)} · nợ không đổi`;

        if (after.field === 'task_source') return `Bỏ qua một dòng Sheet${{ price: ' (giá)', ps: ' (phụ phí)', trip: ' (chuyến)' }[after.target_value?.scope] ?? ''} · nợ không đổi`;
        // LS-01 (audit 17/12/2026): nói rõ ô nào; giữ web mà giá trị như cũ thì ghi một lần, không vẽ mũi tên giữa hai giá trị giống nhau.
        const label = fieldLabels[after.field] ?? 'Ô', was = cellText(after.field, before.value), now = cellText(after.field, after.target_value);
        if (after.decision !== 'use_sheet' && was === now) return `${label}: giữ giá trị web ${now} · không đổi`;
        return `${label}: ${was} → ${now} · ${after.decision === 'use_sheet' ? 'Lấy Sheet' : 'Giữ web'}`;
      }
      // BANG-GIA-01: sửa bảng giá ghi cả bảng trước → sau; áp giá ghi từng chuyến {container, unit_price_vnd} trước → sau.
      if (event.kind === 'price_table_edit') {
        const size = table => `${(table?.periods ?? []).length} đợt, ${(table?.locations ?? []).length} kho, ${(table?.tt_shippers ?? []).length} shipper TT`;
        return `Bảng giá: ${size(before.price_table)} → ${size(after.price_table)}`;
      }
      if (event.kind === 'price_table_apply') {
        const old = before.trips ?? [], trips = after.trips ?? [];
        const parts = trips.slice(0, 5).map((trip, index) => `${trip.container || `#${trip.trip_id}`}: ${fmt(old[index]?.unit_price_vnd)} → ${fmt(trip.unit_price_vnd)}`);
        return `${trips.length} chuyến · ${parts.join(' · ')}${trips.length > 5 ? ` · và ${trips.length - 5} chuyến khác` : ''}`;
      }
      // CHUNG-TU-01: ảnh không đổi tiền, chỉ ghi phiếu nào (lý do gỡ ở dòng lý do).
      if (event.kind === 'receipt_image' || event.kind === 'receipt_image_remove') return `phiếu ${after.image?.pid ?? '–'}`;
      if (event.kind === 'adjust_month_delete') {
        const old = before.adjustment ?? {};
        return `${monthLabel(monthKey(old.month))}: ${fmt(old.amount_vnd)}${old.note ? ` (${old.note})` : ''} → 0`;
      }
      if (FEE_KINDS.includes(event.kind)) return describeFeeEvent(event);
      if (event.kind === 'month_lock') return monthLabel(monthKey(after.month));
      if (event.kind === 'trip_review') return `chuyến ${after.container || '–'}: ${after.status === 'confirmed' ? 'tính vào sổ' : 'loại, không tính'}`;
      if (['trip_edit', 'trip_delete', 'legacy_edit', 'legacy_delete'].includes(event.kind)) return describeCellEvent(event);
      if (event.kind === 'receipt') return receiptText(event);
      if (event.kind === 'receipt_edit') return receiptEditText(event);
      if (event.kind === 'void') return [before.pid ?? after.pid, before.amount_vnd == null ? '' : `${fmt(before.amount_vnd)} đ`].filter(Boolean).join(': ');
      if (event.kind === 'reallocation') {
        const id = after.receipt ?? before.receipt, year = String(receiptOf(id)?.date ?? '').slice(0, 4);
        return `phiếu ${receiptOf(id)?.pid ?? `#${id ?? '–'}`}: ${allocText(before.allocations, year) || 'chưa trừ'} → ${allocText(after.allocations, year) || 'chưa trừ'}`;
      }
      if (event.kind === 'import') return `${after.openings ?? 0} kỳ số dư đầu, ${after.legacy ?? 0} dòng sổ gốc`;
      if (event.kind === 'adjust_month') return `${monthLabel(monthKey(after.month))}: ${signed(after.amount_vnd)}`;
      if (event.kind === 'adjust_trip') return adjustTripText(event);
      if (event.kind === 'price_edit') return priceText(event);
      if (event.kind === 'paste') return pasteText(event);
      return '';
    }
    // Ghi chú hoặc lý do người làm gõ; không có thì không hiện dòng nào.
    function noteOf(event) {
      const after = event.after ?? {};
      if (event.kind === 'void' && after.void_reason) return `Lý do hủy: ${after.void_reason}`;
      if (event.kind === 'trip_review' && after.review_reason) return `Lý do: ${after.review_reason}`;
      if (event.kind === 'receipt_image_remove' && after.image?.reason) return `Lý do gỡ: ${after.image.reason}`;
      const tripNotes = Array.isArray(after.trips) ? after.trips.map(trip => trip?.note).filter(Boolean).join('; ') : '';
      const note = after.note || tripNotes || event.before?.note;
      return note ? `Ghi chú: ${note}` : '';
    }
    function eventTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return 'Chưa rõ thời điểm';
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
      const part = name => parts.find(item => item.type === name).value;
      return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
    }
    // PRESENCE-01: tên ngắn server gắn; sổ đọc từ bản API cũ chưa có `actor_name` thì lấy phần trước @ như server.
    const actorName = event => String(event.actor_name || String(event.actor ?? '').split('@')[0] || 'Chưa rõ người làm').slice(0, 40);
    return { eventLabels, labelOf, GROUPS, groupOf, describeEvent, noteOf, eventTime, actorName, reviewReasonText };
  }
  return { create };
})();
;
/* Sổ khách V7 bản live — bảng chuyến trên điện thoại (DIEN-THOAI-CHUYEN-01, specs/v7-so-khach-dien-thoai.md).
 * Dưới 760px bảng chuyến chỉ hiện Ngày chuyến · Số container · Thành tiền (so-khach-v7-phone.css); bấm một hàng mở khung chi
 * tiết từ dưới lên. Khung đọc nguyên chữ đang hiện trong các ô của hàng đó, nhãn lấy từ hàng tiêu đề cột: không tính lại
 * tiền (ARCH-03). Trên điện thoại bảng chuyến chỉ để xem: bấm hàng không mở sửa ô, không xóa, không duyệt (trình nghe bắt
 * ở pha capture của #app, chặn trước mọi phần khác). Màn rộng không đổi: lớp đánh dấu chỉ có tác dụng trong @media. */
(window.SoKhachV7LiveParts ??= {}).phone = ctx => {
  'use strict';
  const { root, escape } = ctx;
  const QUERY = '(max-width: 760px)';
  const media = typeof matchMedia === 'function' ? matchMedia(QUERY) : null;
  const narrow = () => Boolean(media?.matches);
  // Hàng chuyến của bảng (sổ gốc, web, lệch Sheet đã nối) và hàng Sheet chưa vào sổ (chờ duyệt, lệch chưa nối).
  const ROWS = '.trip-card .trip-list tr[data-row], .trip-card tr.sheet-new, .trip-card tr.sheet-conflict:not([data-row])';
  const TAGS = { chua: 'Chưa có giá', duyet: 'Chờ duyệt', khac: 'Sheet khác' };

  let sheet = null;
  let openKey = null;
  let returnFocus = null;
  // Đang xem lần lượt các cont có phụ phí cần xem (nút ở dải việc): { rows: [{ key, month }], at }. Null là đi theo từng chuyến như thường.
  let asks = null;

  const card = () => root.querySelector?.('#the-so .trip-card') ?? null;
  const labelsOf = box => [...box.querySelectorAll('.ledger-head th')].map(th => th.textContent.trim());
  const keyOf = row => row.dataset.row ? `row:${row.dataset.row}` : row.dataset.sheetNew ? `sheet:${row.dataset.sheetNew}` : null;
  const findRow = key => [...(card()?.querySelectorAll('tr.ph-row') ?? [])].find(row => keyOf(row) === key) ?? null;
  const statusOf = row => row.classList.contains('sheet-new') ? 'duyet'
    : row.classList.contains('sheet-conflict') && !row.dataset.row ? 'khac'
      : row.querySelector('td.missing') ? 'chua' : null;
  // Chữ của một ô như đang hiện, bỏ nhãn phụ (gợi ý giá, nhãn Sheet), nút và ô chọn.
  const textOf = td => {
    if (!td) return '–';
    const sum = td.querySelector('.fee-sum');
    if (sum) return sum.textContent.trim();
    const copy = td.cloneNode(true);
    for (const node of copy.querySelectorAll('small, button, input, .fee-plus, .fee-dash, .ph-tag')) node.remove();
    return copy.textContent.replace(/\s+/g, ' ').trim() || '–';
  };

  // Sau mỗi lần vẽ: đánh dấu ba ô của mỗi hàng chuyến, nhãn trạng thái ở cột Thành tiền, nhãn dòng cộng; khung đang mở thì đọc lại.
  function phoneAfterRender() {
    const box = card();
    if (!box) { close(false); return; }
    const labels = labelsOf(box);
    const marks = [['ph-date', labels.indexOf('Ngày chuyến')], ['ph-cont', labels.indexOf('Số container')], ['ph-amt', labels.length - 1]];
    if (marks.some(([, index]) => index < 0)) return;
    const heads = box.querySelectorAll('.ledger-head th');
    for (const [name, index] of marks) heads[index]?.classList.add(name);
    for (const row of box.querySelectorAll(ROWS)) {
      if (row.cells.length !== labels.length) continue;
      row.classList.add('ph-row');
      for (const [name, index] of marks) row.cells[index].classList.add(name);
      const status = statusOf(row);
      if (status) {
        // Nội dung cũ của ô (dấu –, nút Duyệt) bọc lại để chỉ ẩn trên điện thoại; trình đọc màn hình chỉ đọc nhãn. Nút ⋯
        // (NUT-XOA-DONG-02) ở lại làm con trực tiếp của ô: CSS đặt nó tuyệt đối theo ô, bọc vào span thì lệch khỏi cột.
        const amount = row.cells[labels.length - 1];
        const original = document.createElement('span');
        original.className = 'ph-orig';
        original.append(...[...amount.childNodes].filter(node => !node.classList?.contains('row-more')));
        amount.append(original);
        row.classList.add('ph-tagged');
        amount.insertAdjacentHTML('beforeend', `<span class="ph-tag ${status}">${TAGS[status]}</span>`);
      }
    }
    box.querySelector('tr.subtotal > td')?.insertAdjacentHTML('afterbegin', '<span class="ph-only">Cộng tháng</span>');
    if (openKey) {
      const row = findRow(openKey);
      if (row) fill(row); else close(false);
    }
  }

  function detail(row) {
    const labels = labelsOf(card());
    const at = name => labels.indexOf(name);
    const cells = [...row.cells];
    const unit = labels.findIndex(label => label === 'Đơn giá' || label === ctx.model.PACKAGE_PRICE);
    // Thông tin chuyến (hãng tàu, shipper, tuyến): ô trống không chiếm dòng, nơi đi và nơi đến gộp một dòng.
    const info = labels.map((label, index) => [label, index > 1 && index < unit && label !== 'Ngày chuyến' ? textOf(cells[index]) : '–'])
      .filter(([, value]) => value !== '–');
    const [from, to] = ['Nơi đi', 'Nơi đến'].map(name => info.find(([label]) => label === name)?.[1]);
    const infos = (from && to ? [['Tuyến', `${from} → ${to}`], ...info.filter(([label]) => !/^Nơi đ/.test(label))] : info)
      .map(([label, value]) => `<div class="ph-line"><span>${escape(label)}</span><span>${escape(value)}</span></div>`).join('');
    const status = statusOf(row);
    const last = labels.length - 1;
    // COT-CUOC-TAU-01: DV hải quan, Nội địa nằm trong Đơn giá: đứng ngay dưới Đơn giá, không có dấu cộng.
    const inPrice = index => Boolean(cells[index]?.classList.contains('price-part'));
    const lines = labels.map((label, index) => [label, index]).filter(([, index]) => index >= unit);
    const money = [lines[0], ...lines.filter(([, index]) => inPrice(index)), ...lines.slice(1).filter(([, index]) => !inPrice(index))].map(([label, index]) => {
      const value = index === last && status ? TAGS[status] : textOf(cells[index]);
      if (index === last) return `<div class="ph-line total"><span>${escape(label)}</span><span>${escape(value)}${/\d$/.test(value) ? ' đ' : ''}</span></div>`;
      if (index !== unit && value === '–') return '';   // phí trống: không chiếm dòng
      if (inPrice(index)) return `<div class="ph-line part"><span>trong đó ${escape(label)}</span><span>${escape(value)}</span></div>`;
      return `<div class="ph-line"><span>${escape(label)}</span><span>${escape(value.replace(/^-(?=\d)/, '−'))}</span></div>`;
    }).join('');
    const why = row.querySelector('.sheet-why')?.textContent.trim();
    const sheetTag = row.querySelector('.sheet-tag')?.textContent.replace(/^KHÁC:\s*/, '').trim();
    const rowTag = row.querySelector('.row-tag');
    const note = status === 'duyet' ? `Chuyến mới từ Sheet, chưa tính vào nợ cho tới khi duyệt${why ? ` (${why})` : ''}.`
      : status === 'khac' ? `Sheet có chuyến này nhưng chưa nối được vào sổ (${sheetTag || 'chưa rõ'}).`
        : status === 'chua' ? 'Chưa có giá nên chưa tính vào nợ.'
          : sheetTag ? row.querySelector('.sheet-tag').dataset.note ?? ''
            : rowTag?.classList.contains('review') ? 'Đang chờ kiểm, chưa tính vào nợ.'
              : rowTag?.classList.contains('rejected') ? 'Đã loại, không tính vào nợ.' : '';
    // Phụ phí phát sinh chưa có trong Thành tiền: màn hẹp không vẽ ô Khác nên có một dòng cam ngay dưới Thành tiền.
    const ask = row.querySelector('.ps-mark')?.dataset;
    const stt = textOf(cells[0]);
    return { infos, ask: ask ? `<span>${escape(ask.ask)}${ask.sub ? `<small>${escape(ask.sub)}</small>` : ''}</span><b>${escape(ask.sum)}</b>` : '', title: textOf(cells[at('Số container')]),
      sub: `${stt === '–' ? 'Phí lẻ · ' : ''}${textOf(cells[at('Ngày chuyến')])}`, money, note };
  }

  function ensureSheet() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'ph-sheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="ph-veil" data-ph="close"></div><div class="ph-panel" role="dialog" aria-modal="true" aria-labelledby="ph-title">'
      + '<div class="ph-grip" aria-hidden="true"></div><div class="ph-head"><h2 id="ph-title" class="ph-title"></h2><button type="button" class="ph-close" data-ph="close" aria-label="Đóng">'
      + '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
      + '</button></div><div class="ph-sub"></div><div class="ph-money"></div><div class="ph-ask" hidden></div><p class="ph-note"></p><div class="ph-info"></div>'
      + '<div class="ph-nav"><button type="button" data-ph="prev" aria-label="Chuyến trước"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>'
      + '<span class="ph-at" aria-live="polite"></span><button type="button" data-ph="next" aria-label="Chuyến sau"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div></div>';
    sheet.addEventListener('click', event => {
      const act = event.target.closest('[data-ph]')?.dataset.ph;
      if (act === 'close') close(true);
      else if (act === 'prev' || act === 'next') (asks ? openAsk(asks.at + (act === 'next' ? 1 : -1)) : step(act === 'next' ? 1 : -1));
    });
    // Esc đóng khung ở bất kỳ đâu khi khung đang mở (tiêu điểm có thể đã rơi về trang khi nút vừa bấm bị tắt).
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !sheet.hidden) { event.preventDefault(); event.stopPropagation(); close(true); }
    }, true);
    document.body.append(sheet);
    return sheet;
  }

  function fill(row) {
    const view = detail(row);
    const box = ensureSheet();
    box.querySelector('.ph-title').textContent = view.title;
    box.querySelector('.ph-sub').textContent = view.sub;
    box.querySelector('.ph-info').innerHTML = view.infos;
    box.querySelector('.ph-money').innerHTML = view.money;
    const note = box.querySelector('.ph-note');
    note.textContent = view.note;
    note.hidden = !view.note;
    const rows = [...card().querySelectorAll('tr.ph-row')];
    const index = rows.indexOf(row);
    const at = asks ? asks.at : index, count = asks ? asks.rows.length : rows.length;
    const ask = box.querySelector('.ph-ask');
    ask.hidden = !view.ask;
    ask.innerHTML = view.ask;
    box.querySelector('.ph-at').textContent = `${asks ? 'Cần xem' : 'Chuyến'} ${at + 1}/${count}`;
    box.querySelector('.ph-nav').hidden = count < 2;
    const [prev, next] = ['prev', 'next'].map(name => box.querySelector(`[data-ph="${name}"]`));
    prev.disabled = at <= 0;
    next.disabled = at < 0 || at >= count - 1;
    if (!box.hidden && document.activeElement?.disabled) box.querySelector('.ph-close').focus();
    openKey = keyOf(row) ?? `index:${index}`;
  }

  function open(row) {
    returnFocus = row;
    fill(row);
    sheet.hidden = false;
    document.documentElement.classList.add('ph-lock');
    sheet.querySelector('.ph-close').focus();
  }

  // Mở khung của cont thứ `at` trong các cont cần xem, sang đúng tháng của cont đó trước. Không thấy hàng thì đóng khung, trả false.
  function openAsk(at) {
    const item = asks?.rows[at];
    if (!item) return false;
    openKey = null;   // hàng đang mở thuộc tháng cũ: không để lần vẽ sang tháng mới coi là mất hàng mà đóng khung
    ctx.showMonth(item.month);
    const row = root.querySelector(`tr.ph-row[data-row="${CSS.escape(item.key)}"]`);
    if (!row) { close(false); return false; }
    asks.at = at;
    row.scrollIntoView({ block: 'center' });
    if (sheet && !sheet.hidden) { returnFocus = row; fill(row); } else open(row);
    return true;
  }
  function phoneAsks(rows) {
    if (!narrow()) return false;
    asks = { rows, at: 0 };
    return openAsk(0);
  }

  function close(back) {
    asks = null;
    if (!sheet || sheet.hidden) { openKey = null; return; }
    sheet.hidden = true;
    openKey = null;
    document.documentElement.classList.remove('ph-lock');
    if (back && returnFocus?.isConnected) returnFocus.querySelector('.ph-cont')?.focus?.();
    returnFocus = null;
  }

  function step(delta) {
    const rows = [...(card()?.querySelectorAll('tr.ph-row') ?? [])];
    const current = openKey?.startsWith('index:') ? Number(openKey.slice(6)) : rows.findIndex(row => keyOf(row) === openKey);
    const next = rows[current + delta];
    if (next) { returnFocus = next; fill(next); }
  }

  // Pha capture trên #app: chạy trước trình nghe sửa ô, xóa, duyệt của các phần khác và chặn hẳn chúng trên điện thoại.
  const intercept = event => {
    if (!narrow()) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    const row = event.target.closest?.('tr.ph-row');
    if (!row || !root.contains(row)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    open(row);
  };
  root.addEventListener('click', intercept, true);
  root.addEventListener('keydown', intercept, true);
  media?.addEventListener?.('change', () => { if (!narrow()) close(false); });

  Object.assign(ctx, { phoneAfterRender, phoneAsks });
};
;
/* Sổ khách V7 bản live — Lịch sử thay đổi: mỗi sự kiện một dòng "giờ · người làm · câu", ghi chú/lý do chỉ hiện khi có,
 * lọc theo loại (SO-GON-04, L6). Người làm là tên ngắn server gắn theo bảng tên của PRESENCE-01 (`actor_name`), không phải login.
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).history = ctx => {
  'use strict';
  const { root, api, escape, dateText, fmt, monthKey, monthLabel, model } = ctx;
    // Câu chữ dùng chung với trang Lịch sử ghi sổ (so-khach-v7-lich-su-cau.js, LICH-SU-GHI-SO-01).
    const { labelOf, GROUPS, groupOf, describeEvent, noteOf, eventTime, actorName, reviewReasonText } = globalThis.LichSuCau.create({
      fmt, dateText, monthKey, monthLabel, model, feeTypeName: id => ctx.feeTypeName(id), snapshot: () => ctx.snapshot });
    // Khung Lịch sử (nút "Lịch sử" ở đầu sổ). Bộ lọc giữ qua các lần vẽ lại; bấm lọc chỉ đổi thuộc tính, không vẽ lại sổ.
    let filter = 'all';
    function listHtml(events) {
      if (!events.length) return '<p>Chưa có thay đổi nào</p>';
      const groups = events.map(groupOf);
      const count = key => key === 'all' ? events.length : groups.filter(group => group === key).length;
      const buttons = GROUPS.map(([key, label]) => `<button type="button" data-filter="${key}" aria-pressed="${key === filter}">${label} (${count(key)})</button>`).join('');
      const items = events.map((event, index) => {
        const text = describeEvent(event), note = noteOf(event);
        return `<li data-group="${groups[index]}"><time>${escape(eventTime(event.at))}</time> · <span class="who">${escape(actorName(event))}</span> · `
          + `<strong>${escape(labelOf(event))}</strong>${text ? ` ${escape(text)}` : ''}${note ? `<small>${escape(note)}</small>` : ''}</li>`;
      }).join('');
      return `<div class="history-filter" role="group" aria-label="Lọc Lịch sử theo loại">${buttons}</div>`
        + `<ol class="history-items" data-filter="${filter}">${items}</ol><p class="history-none"${count(filter) ? ' hidden' : ''}>Không có thay đổi loại này.</p>`;
    }
    // MO-SO-NHANH-02: thân GET sổ không có events; khung mở mới nạp, giữ theo version của bản GET đang vẽ. Sổ đổi là nạp lại,
    // đóng rồi mở lại khi sổ chưa đổi thì không gọi nữa. Nhận về thì chỉ thay thân khung, không vẽ lại cả sổ.
    let held = null;      // { version, events } đã nạp
    let asked = null;     // version đang nạp
    let failed = null;    // version nạp lỗi; chỉ thử lại khi bấm Thử lại hoặc sổ đổi
    const body = html => `<div class="history-body">${html}</div>`;
    const waiting = () => '<p class="history-wait" role="status">Đang tải lịch sử…</p>';
    const failure = () => '<div class="load-error" role="alert"><p>Không tải được lịch sử.</p><button type="button" class="history-retry">Thử lại</button></div>';
    function paint(html) {
      const area = root.querySelector('.history-body');
      if (!area) return;
      const keepFocus = area.contains(document.activeElement);
      area.innerHTML = html;
      if (keepFocus) root.querySelector('.history-close')?.focus();
    }
    function load(version) {
      if (asked === version) return;
      asked = version;
      failed = null;
      api.readEvents().then(data => {
        if (asked !== version) return;
        asked = null;
        held = { version, events: data.events };
        paint(listHtml(data.events));
      }, () => {
        if (asked !== version) return;
        asked = null;
        failed = version;
        paint(failure());
      });
    }
    function historyList(data) {
      if (Array.isArray(data.events)) return body(listHtml(data.events));   // server chưa tách Lịch sử
      if (held?.version === data.version) return body(listHtml(held.events));
      if (!ctx.historyOpen) return body('');
      if (failed === data.version) return body(failure());
      load(data.version);
      return body(waiting());
    }
    root.addEventListener('click', event => {
      if (!event.target.closest('.history-retry') || !ctx.snapshot) return;
      paint(waiting());
      load(ctx.snapshot.version);
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('.history-filter button');
      if (!button) return;
      filter = button.dataset.filter;
      const panel = button.closest('.history-panel');
      panel.querySelector('.history-items').dataset.filter = filter;
      panel.querySelectorAll('.history-filter button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      panel.querySelector('.history-none').hidden = panel.querySelectorAll(filter === 'all' ? '.history-items > li' : `.history-items > li[data-group="${filter}"]`).length > 0;
    });
    Object.assign(ctx, { reviewReasonText, historyList });
};
;
/* Sổ khách V7 bản live — Đối chiếu chuyến theo Sheet: chuyến mới, ô khác Sheet, chuyến Sheet không còn, chuyến bộ chờ chọn sổ.
 * Khối giá từ Sheet sổ nợ ("Ghi … giá từ Sheet", "Lấy Sheet" cho giá) gỡ ở đợt 3 của specs/go-ma-theo-sheet-so-no.md (11/12/2026).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).sheet = ctx => {
  'use strict';
  const { root, api, customerId, escape, spanOf, dateText, monthKey, monthLabel, sheetFieldLabel, resolvableSheetFields, showNotice, renderSnapshot } = ctx;
    // DUYET-TAI-HANG-01 (9/11/2026): chuyến mới duyệt ngay ở hàng của nó; thanh việc chỉ báo số và nút "Đến chuyến".
    const newRows = data => (data.sheet_sync?.items ?? []).filter(item => item.sync_state === 'NEW' && item.source_row != null);
    function newStrip(data, active) {
      const count = active ? newRows(data).length : 0;
      return count ? `<div class="price-strip sheet-new-strip"><span><strong>${count}</strong> chuyến mới từ Sheet chờ duyệt</span><button type="button" class="sheet-new-next">Đến chuyến${count > 1 ? ' tiếp' : ''}</button></div>` : '';
    }
    // SO-GON-06: dải "cần xem" là một ô trong thanh việc.
    function decorateNew(data, active) {
      root.querySelector('.book-tasks')?.insertAdjacentHTML('afterbegin', newStrip(data, active));
    }
    const openSheetDetail = button => {
      const trip = ctx.snapshot.sheet_sync.items[Number(button.dataset.index)];
      const tableRow = button.closest('tr');
      if (tableRow.nextElementSibling?.classList.contains('sheet-detail')) {
        tableRow.nextElementSibling.remove();
        button.textContent = 'Xem';
        button.setAttribute('aria-expanded', 'false');
        return;
      }
      // Ô khác nhau đứng trước, mỗi ô đặt chữ trên web cạnh chữ trên Sheet; các ô giống nhau gom một dòng chữ nhạt bên dưới.
      const changedFields = [], sameFields = [];
      for (const field of ['carrier', 'shipper', 'event_date', 'origin', 'destination', 'booking']) {
        const value = field === 'event_date' ? dateText(trip.event_date) : trip[field] || '–';
        const changed = resolvableSheetFields.has(field) && (trip.changed_fields || []).includes(field);
        const webValue = field === 'event_date' ? dateText(trip.existing_values?.[field]) : trip.existing_values?.[field] || '–';
        // BOOKING-EDIT-01: booking đã ghi giữ nguyên, chỉ ghi nhận đã xem.
        const actions = !changed ? '' : field === 'booking'
          ? `<small class="sheet-choice-hint">Sheet sửa booking sau khi chuyến đã vào sổ. Sổ giữ booking cũ, tiền không đổi.</small><div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="booking">Đã xem, hết báo</button></div>`
          : `<div class="sheet-choice-actions"><button type="button" data-sheet-decision="keep_web" data-sheet-field="${escape(field)}">Giữ web</button><button type="button" data-sheet-decision="use_sheet" data-sheet-field="${escape(field)}">Lấy Sheet</button></div>`;
        if (changed) changedFields.push(`<div class="sheet-detail-field sheet-value-conflict"><span class="sheet-detail-label">${escape(sheetFieldLabel(field))}</span>`
          + `<div class="sheet-detail-pair"><span class="sheet-detail-web">Web: <b>${escape(webValue)}</b></span><span class="sheet-detail-new">Sheet: <b>${escape(value)}</b></span></div>${actions}</div>`);
        else sameFields.push(`<span>${escape(sheetFieldLabel(field))}: ${escape(value)}</span>`);
      }
      const info = tableRow.classList.contains('sheet-info');
      const heading = info ? 'Chỉ đổi thông tin, tiền không đổi' : 'Sheet ghi khác sổ, cần chọn';
      const detailRow = `<tr class="sheet-detail${info ? ' sheet-info' : ''}"><td colspan="${spanOf(tableRow)}"><div class="sheet-detail-content"><div class="sheet-detail-heading"><strong>↳ ${heading}</strong><span>${escape(trip.container)}</span></div>`
        + `<div class="sheet-detail-fields">${changedFields.join('')}</div>${sameFields.length ? `<p class="sheet-detail-same"><span>Các ô khác trên Sheet</span>${sameFields.join('')}</p>` : ''}<p class="sheet-detail-status" role="status" hidden></p></div></td></tr>`;
      tableRow.insertAdjacentHTML('afterend', detailRow);
      button.textContent = 'Đóng';
      button.setAttribute('aria-expanded', 'true');
    };
    root.addEventListener('click', event => {
      const button = event.target.closest('.sheet-diff');
      if (!button) return;
      event.stopImmediatePropagation();
      openSheetDetail(button);
    });
    root.addEventListener('click', api.tracked(async event => {
      const action = event.target.closest('[data-sheet-decision]');
      if (!action) return;
      const detail = action.closest('.sheet-detail');
      const row = detail?.previousElementSibling;
      const index = Number(row?.querySelector('.sheet-diff')?.dataset.index);
      const trip = ctx.snapshot.sheet_sync.items[index];
      if (!trip || action.disabled) return;
      const rowKey = `${trip.existing_kind}-${trip.existing_id}`;
      // Báo ngay trong khung: băng thông báo đầu trang thường nằm ngoài màn hình khi đang ở dòng dưới.
      const detailNotice = text => {
        showNotice(text);
        const status = detail.isConnected && detail.querySelector('.sheet-detail-status');
        if (status) { status.textContent = text; status.hidden = false; }
      };
      if (action.dataset.sheetField === 'event_date' && action.dataset.sheetDecision === 'use_sheet') {
        // Lấy ngày Sheet = sửa ô ngày như gõ tay: hỏi khi sang tháng khác.
        const dateCell = root.querySelector(`td.info-edit[data-kind="${CSS.escape(trip.existing_kind)}"][data-id="${CSS.escape(String(trip.existing_id))}"][data-field="event_date"]`);
        if (!dateCell) { detailNotice('Dòng này không sửa được ngày ở đây.'); return; }
        detail.remove();
        const diffButton = row.querySelector('.sheet-diff');
        if (diffButton) { diffButton.textContent = 'Xem'; diffButton.setAttribute('aria-expanded', 'false'); }
        ctx.openInfoEdit(dateCell);
        const input = dateCell.querySelector('input');
        input.value = dateText(trip.event_date);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return;
      }
      action.disabled = true;
      try {
        await CongNoNet.postJson('/api/v7/sheet/resolve', { customer_id: customerId, expected_version: ctx.snapshot.version,
          snapshot_sha256: ctx.snapshot.sheet_sync.snapshot_sha256, source_row: trip.source_row,
          target_kind: trip.existing_kind, target_id: trip.existing_id, field: action.dataset.sheetField,
          decision: action.dataset.sheetDecision, idempotency_key: crypto.randomUUID() }, { what: 'quyết định đối chiếu' });
        await api.read();
        const nextButton = root.querySelector(`[data-row="${CSS.escape(rowKey)}"] .sheet-diff`);
        if (nextButton) openSheetDetail(nextButton);
        showNotice('Đã xử lý đối chiếu.');
      } catch (error) { detailNotice(CongNoNet.messageOf(error, 'Không xử lý được dòng đối chiếu.')); action.disabled = false; }
    }));
    // Duyệt một chuyến tại hàng: cùng lệnh /api/v7/sheet/approve, chỉ dòng đó (source_rows). Chưa rõ kết quả thì bấm lại
    // gửi đúng khóa cũ để không dán trùng. Chuyến vào sổ chưa có giá nên tổng còn nợ không đổi lúc duyệt.
    const rowApprovals = new Map();
    let newJump = 0;
    const flash = row => { row.classList.remove('ps-flash'); void row.offsetWidth; row.classList.add('ps-flash'); };
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.sheet-row-approve,.sheet-new-next');
      if (!button || button.disabled || !ctx.snapshot) return;
      const items = newRows(ctx.snapshot);
      if (button.matches('.sheet-new-next')) {
        if (!items.length) return;
        const item = items[newJump++ % items.length];
        ctx.showMonth(monthKey(item.event_date));
        const row = root.querySelector(`tr[data-sheet-new="${CSS.escape(String(item.source_row))}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        flash(row);
        row.querySelector('.sheet-row-approve')?.focus();
        return;
      }
      if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
      const sourceRow = Number(button.dataset.sourceRow);
      const item = items.find(entry => entry.source_row === sourceRow);
      if (!item) return;
      let body = rowApprovals.get(sourceRow);
      if (!body) {
        body = { customer_id: customerId, expected_version: ctx.snapshot.version, snapshot_sha256: ctx.snapshot.sheet_sync.snapshot_sha256,
          idempotency_key: crypto.randomUUID(), source_rows: [sourceRow] };
        rowApprovals.set(sourceRow, body);
      }
      button.disabled = true;
      button.textContent = 'Đang duyệt…';
      const what = `chuyến ${item.container} ngày ${dateText(item.event_date)}`;
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        result = await response.json();
      } catch {
        button.disabled = false;
        button.textContent = 'Duyệt';
        showNotice(`Chưa rõ đã duyệt ${what} chưa. Bấm Duyệt lần nữa để thử lại đúng thao tác đó.`);
        return;
      }
      rowApprovals.delete(sourceRow);
      try { await api.read(); } catch { showNotice('Đã gửi lệnh duyệt; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
      const added = [...root.querySelectorAll('tr[data-row^="trip-"]')].find(row => row.children[1]?.textContent.startsWith(item.container));
      if (added) { added.scrollIntoView({ block: 'center' }); flash(added); }
      showNotice(!response.ok ? result.message || `Không duyệt được ${what}.`
        : result.review_count ? `Đã duyệt ${what}, nhưng nghi trùng với chuyến đã có nên thành "chờ kiểm": bấm nhãn chờ kiểm ở hàng đó để kết luận.`
          : `Đã duyệt ${what} vào tháng ${monthLabel(monthKey(item.event_date))}. Chưa có giá nên chưa tính tiền.`);
    }));
    // ---- Sheet không còn dòng này (specs/v7-sheet-removed-trips.md): xóa qua lệnh xóa chuyến có sẵn. MAY-XOA-CHUYEN-01: máy (cờ
    // `trips`) tự xóa sau REMOVE_AFTER_SECONDS của v7_inbox nếu booking vẫn không có; Giữ là cách người giữ chuyến có thật. ----
    const removedRows = data => data.sheet_sync?.removed_items ?? [];
    const keepRequests = new Map();
    let removedJump = 0;
    function decorateRemoved(data, active) {
      const items = active ? removedRows(data) : [];
      for (const item of items) {
        const row = root.querySelector(`[data-row="trip-${CSS.escape(String(item.trip_id))}"]`);
        if (!row) continue;
        row.classList.add('sheet-removed');
        row.title = 'Booking không còn dòng này. Máy tự xóa chuyến sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ.';
        row.insertAdjacentHTML('afterend', `<tr class="sheet-removed-notice" data-sheet-trip="${escape(item.trip_id)}"><td colspan="${spanOf(row)}"><div class="sheet-removed-content"><span class="sheet-removed-tag">Sheet không còn dòng này</span><span class="sheet-removed-actions"><button type="button" class="sheet-removed-delete" data-trip="${escape(item.trip_id)}">Xóa trên web</button><button type="button" class="sheet-removed-keep" data-trip="${escape(item.trip_id)}">Giữ</button></span></div></td></tr>`);
      }
      if (items.length) root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip sheet-removed-strip">Sheet không còn dòng của <strong>${items.length}</strong> chuyến đang tính trên web. Máy tự xóa sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ. <button type="button" class="sheet-removed-next">Xem</button></div>`);
    }
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.sheet-removed-delete,.sheet-removed-keep,.sheet-removed-next');
      if (!button || !ctx.snapshot) return;
      event.stopImmediatePropagation();
      const items = removedRows(ctx.snapshot);
      if (button.matches('.sheet-removed-next')) {
        if (!items.length) return;
        // SO-GON-04: chuyến nằm trong tháng đang thu gọn thì hiện chi tiết tháng đó trước.
        const item = items[removedJump++ % items.length];
        ctx.showMonth(monthKey(item.month));
        const row = root.querySelector(`[data-row="trip-${CSS.escape(String(item.trip_id))}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        row.nextElementSibling?.querySelector('.sheet-removed-delete')?.focus();
        return;
      }
      const item = items.find(entry => String(entry.trip_id) === button.dataset.trip);
      if (!item) return;
      if (button.matches('.sheet-removed-keep')) {
        let body = keepRequests.get(item.trip_id);
        if (!body) {
          body = { customer_id: customerId, expected_version: ctx.snapshot.version, idempotency_key: crypto.randomUUID(),
            task_kind: 'removed', target_kind: 'trip', target_id: item.trip_id, source_fingerprint: item.source_fingerprint };
          keepRequests.set(item.trip_id, body);
        }
        button.disabled = true;
        try {
          const response = await fetch('/api/v7/sheet/tasks/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const result = await response.json();
          keepRequests.delete(item.trip_id);
          if (!response.ok) { showNotice(result.message || 'Chưa giữ được chuyến. Tải lại sổ để đối chiếu.'); return; }
          await api.read();
          showNotice(`Đã giữ chuyến ${item.container}. Dòng Sheet liên quan đổi thì hỏi lại.`);
        } catch { showNotice('Chưa rõ kết quả giữ chuyến. Bấm Giữ để thử lại cùng thao tác.'); }
        finally { button.disabled = false; }
        return;
      }
      // Cùng hộp hỏi giữa màn với xóa dòng (NUT-XOA-DONG-02): số nợ trước → sau, rồi lệnh xóa nhiều dòng với một dòng.
      ctx.askRows({ rows: [`trip:${item.trip_id}`] }, { back: `.sheet-removed-delete[data-trip="${CSS.escape(String(item.trip_id))}"]` });
    }));
    // ---- Chuyến bộ chờ chọn sổ (WEB-CHINH-01): tab Sheet ghi container ở nhiều dòng/sổ hay lệch ngày nên máy không tự đưa vào.
    // Hiện ở sổ ứng viên đầu (server chọn), cùng lệnh với Việc cần làm (`/api/v7/sheet/road/assign`), để login người nhập cũng làm được.
    const roadRows = data => (data.sheet_road?.items ?? []).filter(item => item.sync_reason === 'NEEDS_BOOK' && item.source_fingerprint && item.candidate_books?.length);
    let roadView = false;
    let roadAsk = null;   // { fingerprint, target, version, body } khi đang hỏi xác nhận; giữ khóa để bấm lại không ghi trùng
    function decorateRoad(data, active) {
      const items = active ? roadRows(data) : [];
      if (!items.length) { roadView = false; roadAsk = null; return; }
      root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip road-choice-strip">Chuyến bộ chờ chọn sổ: <strong>${items.length}</strong> <button type="button" class="road-choice-toggle" aria-expanded="${roadView}">${roadView ? 'Đóng' : 'Xem'}</button></div>`);
      if (!roadView) return;
      const line = item => {
        const asked = roadAsk?.fingerprint === item.source_fingerprint ? item.candidate_books.find(book => book.id === roadAsk.target) : null;
        const options = item.candidate_books.map(book => `<option value="${escape(book.id)}"${asked?.id === book.id ? ' selected' : ''}>${escape(book.name)}</option>`).join('');
        const act = asked
          ? `<span class="road-choice-ask">Đưa vào sổ <strong>${escape(asked.name)}</strong>? Chưa có giá, nợ không đổi.</span><button type="button" class="road-choice-write primary" data-fp="${escape(item.source_fingerprint)}">Vào sổ</button><button type="button" class="road-choice-cancel">Thôi</button>`
          : `<select class="road-book" data-fp="${escape(item.source_fingerprint)}" aria-label="Sổ nhận chuyến ${escape(item.container)}"><option value="">Chọn sổ</option>${options}</select><button type="button" class="road-choice-pick" data-fp="${escape(item.source_fingerprint)}">Vào sổ</button>`;
        return `<li><div class="what">${escape(item.container)} · ${escape(dateText(item.event_date))}<small>${escape(item.message || 'Máy chưa chắc chuyến này vào sổ nào')}</small></div>${act}</li>`;
      };
      root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', `<div class="price-panel road-choice-panel" role="region" aria-label="Chuyến bộ chờ chọn sổ"><ul>${items.map(line).join('')}</ul></div>`);
    }
    root.addEventListener('click', api.tracked(async event => {
      const button = event.target.closest('.road-choice-toggle,.road-choice-pick,.road-choice-cancel,.road-choice-write');
      if (!button || button.disabled || !ctx.snapshot) return;
      event.stopImmediatePropagation();
      if (button.matches('.road-choice-toggle,.road-choice-cancel')) {
        if (button.matches('.road-choice-toggle')) roadView = !roadView;
        roadAsk = null;
        renderSnapshot(ctx.snapshot);
        root.querySelector('.road-choice-toggle')?.focus();
        return;
      }
      const item = roadRows(ctx.snapshot).find(entry => entry.source_fingerprint === button.dataset.fp);
      if (!item) return;
      if (button.matches('.road-choice-pick')) {
        const target = Number(root.querySelector(`.road-book[data-fp="${CSS.escape(item.source_fingerprint)}"]`)?.value);
        if (!item.candidate_books.some(book => book.id === target)) { showNotice('Chọn sổ nhận chuyến trước.'); return; }
        button.disabled = true;
        try {
          const other = target === customerId ? ctx.snapshot : await fetch(`/api/v7/ledger?customer=${target}`).then(response => response.ok ? response.json() : null);
          if (!Number.isInteger(other?.version)) throw Error();
          roadAsk = { fingerprint: item.source_fingerprint, target, body: { customer_id: customerId, expected_version: ctx.snapshot.version,
            idempotency_key: crypto.randomUUID(), target_customer_id: target, target_version: other.version, source_fingerprint: item.source_fingerprint } };
        } catch { showNotice('Chưa đọc được sổ được chọn. Thử lại.'); button.disabled = false; return; }
        renderSnapshot(ctx.snapshot);
        root.querySelector('.road-choice-write')?.focus();
        return;
      }
      if (roadAsk?.fingerprint !== item.source_fingerprint) return;
      if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
      const book = item.candidate_books.find(entry => entry.id === roadAsk.target);
      button.disabled = true;
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/road/assign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(roadAsk.body) });
        result = await response.json();
      } catch { button.disabled = false; showNotice('Chưa rõ kết quả. Bấm "Vào sổ" lần nữa để thử lại cùng thao tác.'); return; }
      roadAsk = null;
      if (!response.ok) { showNotice(result.message || 'Chưa đưa được chuyến vào sổ. Tải lại sổ rồi thử lại.'); await api.read().catch(() => {}); return; }
      try { await api.read(); } catch { showNotice('Đã đưa chuyến vào sổ; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
      showNotice(result.review_count ? `Đã đưa ${item.container} vào sổ ${book?.name ?? ''}, nhưng nghi trùng nên đang chờ kiểm ở sổ đó.`
        : `Đã đưa ${item.container} vào sổ ${book?.name ?? ''}. Chưa có giá; mở sổ đó để ghi giá.`);
    }));
    Object.assign(ctx, { newTripsAfterRender: decorateNew, removedAfterRender: decorateRemoved, roadChoicesAfterRender: decorateRoad });
};
;
/* Sổ khách V7 bản live — Cấn trừ hai sổ (CT-2SO).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).offset = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, spanOf, dateText, dateInput, referenceFields, showNotice } = ctx;
    // ---- Cấn trừ hai sổ (CT-2SO): server giữ số dư và chặn; trang chỉ chọn sổ, hiện số trước → sau và gửi lệnh ----
    const OUTSIDE = model.OFFSET_OUTSIDE;
    const offsetState = { sources: [], selected: null, open: false, query: '', error: '', row: null };
    // SO-GON-04: ô chọn sổ nguồn nằm trong khung Ghi phiếu thu (so-khach-v7-entry-ui.js, ngoài #app), ngay dưới ô Hình thức;
    // `row` là phần nhập của khung. Trình nghe đặt ở document vì khung không nằm trong #app.
    const sourceRowHtml = '<div class="offset-source-row"><div class="offset-source-cell"></div></div>';
    const scope = () => offsetState.row ?? root;
    const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const ownName = () => live.customerName(customerId) ?? `#${customerId}`;
    const validDate = value => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
    async function refreshSources() {
      try {
        offsetState.sources = model.parseOffsetSources(await api.loadOffsetSources()).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
        offsetState.error = '';
      } catch { offsetState.sources = []; offsetState.error = 'Không đọc được danh sách sổ đang dư tiền.'; }
      if (offsetState.selected && offsetState.selected !== OUTSIDE) {
        offsetState.selected = offsetState.sources.find(item => item.customerId === offsetState.selected.customerId) ?? null;
        if (!offsetState.selected) offsetState.error = 'Sổ đã chọn không còn dư tiền, chọn lại.';
      }
    }
    function renderOptions() {
      const holder = scope().querySelector('.offset-options');
      if (!holder) return;
      const found = model.filterOffsetSources(offsetState.sources, offsetState.query);
      holder.innerHTML = found.map(item => `<button type="button" role="option" class="offset-option" data-source="${escape(item.customerId)}"><span>${escape(item.label)}</span><strong>${model.formatVnd(item.outstandingVnd)}</strong></button>`).join('')
        + (found.length ? '' : `<p class="offset-none">${offsetState.sources.length ? 'Không tìm thấy sổ phù hợp' : 'Không có sổ nào đang dư tiền'}</p>`);
    }
    function renderSourceCell() {
      const holder = scope().querySelector('.offset-source-cell');
      if (!holder) return;
      const chosen = offsetState.selected;
      const text = chosen === OUTSIDE ? 'Ngoài sổ · chỉ trừ sổ này' : chosen ? `${chosen.label} · ${model.formatVnd(chosen.outstandingVnd)}` : 'Chọn sổ đang dư tiền…';
      holder.innerHTML = `<div class="offset-caption">Lấy từ sổ</div><button type="button" class="offset-source-select" aria-haspopup="listbox" aria-expanded="${offsetState.open}">${escape(text)}</button><span class="cell-error offset-source-error" role="alert">${escape(offsetState.error)}</span>${offsetState.open
        ? `<div class="offset-picker" role="listbox" aria-label="Chọn sổ lấy tiền"><input class="offset-search" aria-label="Lọc theo tên khách hoặc mặt hàng" placeholder="Gõ tên khách hoặc mặt hàng để lọc…" value="${escape(offsetState.query)}" autocomplete="off"><div class="offset-options"></div><button type="button" role="option" class="offset-option offset-outside" data-source="OUTSIDE">Ngoài sổ (khoản phải trả, USD…) · chỉ trừ sổ này</button></div>` : ''}`;
      renderOptions();
    }
    async function showSourceRow(entry) {
      const slot = entry.querySelector('.offset-slot');
      if (!slot || slot.querySelector('.offset-source-row')) return;
      slot.innerHTML = sourceRowHtml;
      Object.assign(offsetState, { selected: null, open: false, query: '', error: '', row: entry });
      renderSourceCell();
      await refreshSources();
      renderSourceCell();
    }
    function hideSourceRow(entry) {
      entry.querySelector('.offset-slot')?.replaceChildren();
      Object.assign(offsetState, { selected: null, open: false, query: '', error: '' });
    }
    function closeDialog() { root.querySelector('.offset-backdrop')?.remove(); }
    // Kết quả lệnh cấn trừ: thành công thì gọi done; lỗi thì ghi câu tiếng Việt từ bảng mã lỗi vào errorBox.
    function afterOffset(outcome, errorBox, done) {
      if (outcome.status === 'saved') { done(outcome.result); return; }
      if (outcome.status === 'error') {
        const code = outcome.result?.error;
        errorBox.textContent = model.offsetErrorMessage(code, outcome.result);
        if (code === 'OFFSET_EXCEEDS_CREDIT') refreshSources();
      }
    }
    function showOffsetDialog(entryRow, source, amountVnd, date) {
      const preview = model.planOffsetPreview({ source, targetOutstandingVnd: BigInt(ctx.snapshot.total_outstanding_vnd), amountVnd });
      const f = model.formatVnd;
      const card = (name, view) => `<div class="offset-card"><div class="offset-card-title">Sổ ${escape(name)}</div><div class="offset-card-values"><span>${f(view.beforeVnd)}</span><span aria-hidden="true">→</span><strong>${f(view.afterVnd)}</strong></div></div>`;
      root.insertAdjacentHTML('beforeend', `<div class="offset-backdrop"><section class="offset-dialog" role="dialog" aria-modal="true" aria-labelledby="offset-dialog-title">
        <h2 id="offset-dialog-title">Xác nhận cấn trừ giữa hai sổ</h2>
        <p class="offset-sentence">Cấn trừ <strong>${f(amountVnd)}</strong> từ sổ <strong>${escape(source.label)}</strong> sang sổ <strong>${escape(ownName())}</strong>.</p>
        <div class="offset-cards">${card(source.label, preview.source)}${card(ownName(), preview.target)}</div>
        ${preview.targetNegativeVnd === null ? '' : `<p class="offset-over">Sổ ${escape(ownName())} sẽ còn ${f(preview.targetNegativeVnd)}.</p>`}
        <p class="offset-date-note">Ngày phiếu: ${escape(dateText(date))} · Hai sổ được ghi cùng lúc.</p>
        <p class="offset-dialog-error cell-error" role="alert"></p>
        <div class="offset-actions"><button type="button" class="offset-back">Quay lại</button><button type="button" class="offset-confirm">Ghi cấn trừ</button></div></section></div>`);
      const box = root.querySelector('.offset-backdrop');
      // Giữ phím Enter không tự xác nhận khi vừa gõ số tiền xong.
      box.addEventListener('keydown', keyEvent => { if (keyEvent.repeat) keyEvent.preventDefault(); });
      box.querySelector('.offset-back').addEventListener('click', () => { closeDialog(); entryRow.querySelector('.receipt-amount')?.focus(); });
      box.querySelector('.offset-confirm').addEventListener('click', async clickEvent => {
        const button = clickEvent.currentTarget;
        button.disabled = true;
        try {
          const outcome = await api.submitOffset('offset', { source_customer_id: source.customerId, source_version: source.version, date, amount_vnd: amountVnd.toString(), ...referenceFields(entryRow) });
          afterOffset(outcome, box.querySelector('.offset-dialog-error'), result => {
            let text = 'Đã ghi cấn trừ.';
            try {
              const done = model.parseOffsetResult(result);
              text = `Đã ghi ${done.targetPid}: cấn trừ ${f(amountVnd)} từ sổ ${source.label} (phiếu ${done.sourcePid}). Sổ đó còn ${f(preview.source.afterVnd)}.`
                + (done.overpaymentVnd > 0n ? ` Phần thừa ${f(done.overpaymentVnd)} thành ứng trước.` : '');
            } catch { /* kết quả lạ: giữ câu chung, số liệu vẫn lấy từ sổ vừa tải */ }
            closeDialog();
            ctx.afterOffsetSaved?.();
            showNotice(text + (result.target_receipt?.duplicate_reference ? ' Tham chiếu trùng với phiếu khác trong sổ.' : ''));
          });
          if (outcome.status === 'stale' || outcome.status === 'unknown') closeDialog();
        } catch (error) { showNotice(CongNoNet.messageOf(error)); closeDialog(); }
        button.disabled = false;
      });
      box.querySelector('.offset-confirm').focus();
    }
    // Enter ở ô số tiền khi hình thức là CẤN TRỪ (`row`: phần nhập của khung Ghi phiếu thu). Trả true nếu đã xử lý; false để
    // ghi thu như thường (Ngoài sổ).
    async function startOffset(row) {
      const dateBox = row.querySelector('.receipt-date'), amountBox = row.querySelector('.receipt-amount');
      const dateError = row.querySelector('.receipt-date-error'), amountError = row.querySelector('.receipt-amount-error');
      const sourceRow = row.querySelector('.offset-source-row');
      dateError.textContent = ''; amountError.textContent = '';
      const date = dateInput(dateBox.value.trim());
      if (!validDate(date)) { dateError.textContent = model.offsetErrorMessage('INVALID_DATE'); dateBox.focus(); return true; }
      if (date > todayIso()) { dateError.textContent = model.offsetErrorMessage('FUTURE_DATE'); dateBox.focus(); return true; }
      const plan = model.planOffsetEntry({ source: offsetState.selected, amountText: amountBox.value });
      if (!plan.ok) {
        if (plan.code === 'SOURCE_REQUIRED') { offsetState.error = plan.message; renderSourceCell(); sourceRow?.querySelector('.offset-source-select')?.focus(); }
        else { amountError.textContent = plan.message; amountBox.focus(); }
        return true;
      }
      if (plan.outside) return false;
      offsetState.error = ''; renderSourceCell();
      showOffsetDialog(row, offsetState.selected, plan.amountVnd, date);
      return true;
    }
    // Bấm ngày trả hoặc số tiền của dòng cấn trừ (ở bên nào cũng được): đổi ngày hoặc hủy cả cặp.
    async function openOffsetReceipt(cellEl) {
      const { pid, pair, other, otherName, field } = cellEl.dataset;
      let otherLedger;
      try { otherLedger = await api.readOther(other); } catch (error) { showNotice(CongNoNet.messageOf(error)); return; }
      const rowEl = cellEl.closest('tr');
      if (field === 'date') {
        const original = cellEl.innerHTML;
        cellEl.innerHTML = `<input class="saved-receipt-input" aria-label="Sửa ngày trả cấn trừ ${escape(pid)}" value="${escape(cellEl.textContent)}" inputmode="numeric"><span class="cell-error receipt-date-error" role="status"></span>`;
        const input = cellEl.querySelector('input'); input.focus(); input.select();
        input.addEventListener('keydown', async keyEvent => {
          if (keyEvent.key === 'Escape') { cellEl.innerHTML = original; return; }
          if (keyEvent.key !== 'Enter') return;
          keyEvent.preventDefault();
          const box = cellEl.querySelector('.receipt-date-error');
          const date = dateInput(input.value.trim());
          if (!validDate(date)) { box.textContent = model.offsetErrorMessage('INVALID_DATE'); return; }
          if (date > todayIso()) { box.textContent = model.offsetErrorMessage('FUTURE_DATE'); return; }
          box.textContent = '';
          try {
            const outcome = await api.submitOffset('offsetDate', { other_version: otherLedger.version, offset_pair_id: pair, date });
            afterOffset(outcome, box, () => showNotice(`Đã đổi ngày cấn trừ ${pid} sang ${dateText(date)} ở cả hai sổ.`));
          } catch (error) { box.textContent = CongNoNet.messageOf(error); }
        });
        return;
      }
      root.querySelector('.void-prompt')?.remove();
      const theirs = [...(otherLedger.receipts ?? []), ...(otherLedger.outgoing_offsets ?? [])].find(item => String(item.offset_pair_id) === pair);
      const both = `<strong>${escape(pid)}</strong> ở sổ <strong>${escape(ownName())}</strong> và <strong>${escape(theirs?.pid ?? '–')}</strong> ở sổ <strong>${escape(otherName)}</strong>`;
      rowEl.insertAdjacentHTML('afterend', `<tr class="void-prompt offset-void-prompt" data-pair="${escape(pair)}" data-other-version="${otherLedger.version}"><td colspan="${spanOf(rowEl)}"><div class="offset-void-head">Hủy cấn trừ ở cả hai sổ: ${both} — <strong>${escape((rowEl.querySelector('.receipt-sum') ?? cellEl).textContent.replace('-', ''))}</strong></div><label>Lý do <input class="offset-void-reason" aria-label="Lý do hủy cấn trừ" aria-required="true" autocomplete="off"></label> <button type="button" class="cancel-void">Bỏ qua</button> <button type="button" class="confirm-offset-void">Hủy cả hai dòng</button><span class="cell-error offset-void-error" role="alert"></span></td></tr>`);
      rowEl.nextElementSibling.querySelector('input').focus();
    }
    async function confirmOffsetVoid(promptRow) {
      const reason = promptRow.querySelector('.offset-void-reason').value.trim();
      const box = promptRow.querySelector('.offset-void-error');
      if (!reason) { box.textContent = model.offsetErrorMessage('VOID_REASON_REQUIRED'); return; }
      try {
        const outcome = await api.submitOffset('offsetVoid', { other_version: promptRow.dataset.otherVersion, offset_pair_id: promptRow.dataset.pair, reason });
        afterOffset(outcome, box, () => showNotice('Đã hủy cấn trừ ở cả hai sổ.'));
      } catch (error) { box.textContent = CongNoNet.messageOf(error); }
    }
    // Ô chọn sổ nguồn nằm trong khung Ghi phiếu thu (ngoài #app): nghe ở document.
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('change', event => {
        if (!event.target.matches?.('.receipt-method')) return;
        const entry = event.target.closest('.entry-form');
        if (!entry) return;
        if (event.target.value === 'CẤN TRỪ') showSourceRow(entry); else hideSourceRow(entry);
      });
      document.addEventListener('input', event => {
        if (!event.target.matches?.('.offset-search')) return;
        offsetState.query = event.target.value;
        renderOptions();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && offsetState.open) { offsetState.open = false; renderSourceCell(); scope().querySelector('.offset-source-select')?.focus(); }
      });
      document.addEventListener('click', async event => {
        if (offsetState.open && !event.target.closest?.('.offset-picker,.offset-source-select')) { offsetState.open = false; renderSourceCell(); }
        if (event.target.closest?.('.offset-source-select')) {
          if (offsetState.open) { offsetState.open = false; renderSourceCell(); return; }
          await refreshSources();
          Object.assign(offsetState, { open: true, query: '' });
          renderSourceCell();
          scope().querySelector('.offset-search')?.focus();
          return;
        }
        const option = event.target.closest?.('.offset-option');
        if (option) {
          offsetState.selected = option.dataset.source === 'OUTSIDE' ? OUTSIDE : offsetState.sources.find(item => item.customerId === option.dataset.source) ?? null;
          Object.assign(offsetState, { open: false, error: '' });
          renderSourceCell();
          offsetState.row?.querySelector('.receipt-amount')?.focus();
        }
      });
    }
    // Hộp xác nhận cấn trừ và dòng hủy cấn trừ nằm trong sổ (#app).
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && root.querySelector('.offset-backdrop')) { closeDialog(); offsetState.row?.querySelector('.receipt-amount')?.focus(); return; }
      if (event.key === 'Enter' && event.target.matches('.offset-void-reason')) { event.preventDefault(); confirmOffsetVoid(event.target.closest('tr')); }
    });
    root.addEventListener('click', async event => {
      if (event.target.closest('.confirm-offset-void')) await confirmOffsetVoid(event.target.closest('tr'));
      if (event.target.closest('.offset-void-prompt .cancel-void')) event.target.closest('tr').remove();
    });
    Object.assign(ctx, { todayIso, startOffset, openOffsetReceipt });
};
;
/* Sổ khách V7 bản live — hộp hỏi giữa màn trước khi xóa/hủy dòng (NUT-XOA-DONG-02, specs/v7-xoa-dong-c.md): tên việc, các dòng,
 * và số nợ tháng trước → sau do máy chủ tính thử (api.previewDelete: chạy đúng lệnh xóa/hủy rồi hoàn tác, không ghi gì). Nút đỏ
 * chỉ bấm được khi đã có số tính thử; lỗi của lệnh thật (sổ vừa đổi, dòng không còn) hiện ngay trong hộp. Trang không
 * tự cộng trừ (ARCH-03). Hộp nằm ngoài #app nên sổ vẽ lại không làm mất hộp; cong-no-modal.js chặn phần còn lại của trang.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).ask = ctx => {
  'use strict';
  const { root, model, api, escape, fmt, dateText, monthKey, monthLabel, showNotice, submit } = ctx;
  let state = null;   // hộp đang mở: { keys | pid, infos, title, yes, preview, error, retry, saving, back, next, resolve }
  let layer = null;
  const attr = value => (typeof CSS !== 'undefined' ? CSS.escape(value) : String(value));
  const splitKey = key => { const at = String(key).indexOf(':'); return [key.slice(0, at), key.slice(at + 1)]; };
  const money = value => (value == null ? '–' : `${fmt(value)} đ`);
  const day = value => (value ? dateText(value) : '');

  // Một dòng của bản GET đang vẽ: tên, ngày (chữ để hiện), số tiền. Không tính gì; null khi dòng không còn.
  function rowInfo(key) {
    const [kind, id] = splitKey(key);
    const data = ctx.snapshot ?? {};
    const find = list => (list ?? []).find(row => String(kind === 'receipt' ? row.pid : row.id) === id);
    if (kind === 'trip') {
      const row = find(data.trips);
      if (!row) return null;
      const counted = row.status === 'confirmed';
      return { key, kind, what: `Chuyến ${row.container || 'phí lẻ'}`, day: day(row.event_date), amount: counted ? row.amount_vnd : null,
        note: !counted ? 'chưa tính vào nợ' : row.amount_vnd == null ? 'chưa có giá' : '' };
    }
    if (kind === 'legacy') {
      const row = find(data.legacy_rows);
      if (!row) return null;
      if (row.kind === 'receipt') {
        const shown = row.display ?? {}, paidOn = row.current?.event_date ?? shown.date;   // ngày đã sửa trên web đứng trước
        return { key, kind, paid: true, what: 'Khoản thu sổ gốc', amount: row.source_total_vnd, note: '',
          day: paidOn ? dateText(paidOn) : (window.CongNoFormat?.sheetDate(shown.raw_date).day || '') };
      }
      const cur = row.current ?? {};
      return { key, kind, what: `Dòng sổ gốc ${cur.container || 'phí lẻ'}`, day: day(cur.event_date),
        amount: model.legacyShown(cur.counted_vnd, row) ?? null, note: '' };
    }
    if (kind === 'adjustment') {
      const row = find(data.adjustments);
      return row ? { key, kind, what: `Điều chỉnh cả tháng${row.note ? ` · ${row.note}` : ''}`, day: '', amount: row.amount_vnd, note: '' } : null;
    }
    if (kind === 'receipt') {
      const row = find(data.receipts);
      return row ? { key, kind, what: `Phiếu ${row.pid}${row.method ? ` · ${row.method}` : ''}`, day: day(row.date), amount: row.amount_vnd, note: '' } : null;
    }
    return null;
  }

  // ---- Vẽ hộp ----
  const itemHtml = info => `<li><span>${escape(info.what)}${info.day ? ` · ${escape(info.day)}` : ''}</span>`
    + `<b>${info.note ? escape(info.note) : escape(money(info.amount))}</b></li>`;
  const change = (label, before, after, always = false) => (!always && String(before) === String(after) ? ''
    : `<div><dt>${label}</dt><dd>${escape(money(before))} → <b>${escape(money(after))}</b></dd></div>`);
  // Tháng có Phát sinh hoặc Khách trả đổi: ghi từng số; các tháng sau chỉ đổi số nợ chuyển sang, gom một câu và Tổng còn nợ.
  // Xóa/hủy dòng cuối của một tháng thì tháng đó thôi có trong sổ: máy chủ trả số "sau" là null. Phát sinh, Khách trả của tháng
  // không còn là 0; Còn nợ cuối tháng không còn, thay bằng câu nói tháng thôi hiện (không in "–" như thiếu số).
  const zero = value => value ?? '0';
  function afterHtml(preview) {
    const months = (preview.months ?? []).map(row => ({ ...row, gone: row.end_after == null,
      charges_before: zero(row.charges_before), charges_after: zero(row.charges_after),
      received_before: zero(row.received_before), received_after: zero(row.received_after) }));
    const moved = months.filter(row => String(row.charges_before) !== String(row.charges_after)
      || String(row.received_before) !== String(row.received_after) || row.gone);
    const shown = moved.length ? moved : months.slice(0, 1);
    if (!shown.length) return '<p class="row-ask-same">Số nợ không đổi: dòng này chưa tính vào nợ.</p>';
    const last = monthKey(shown.at(-1).month);
    const later = months.some(row => monthKey(row.month) > last);
    return shown.map(row => `<div class="row-ask-month"><h4>Tháng ${escape(monthLabel(monthKey(row.month)))}</h4><dl>`
      + change('Phát sinh', row.charges_before, row.charges_after) + change('Khách trả', row.received_before, row.received_after)
      + (row.gone ? '' : change('Còn nợ cuối tháng', row.end_before, row.end_after, true)) + '</dl>'
      + (row.gone ? '<p class="row-ask-gone">Tháng này không còn dòng nào nên thôi hiện trong sổ.</p>' : '') + '</div>').join('')
      + (later ? `<p class="row-ask-later">Tháng sau trở đi tính lại từ số mới. Tổng còn nợ <span class="row-ask-num">`
        + `${escape(money(preview.total_before))}</span> → <b class="row-ask-num">${escape(money(preview.total_after))}</b>.</p>` : '');
  }
  // Khung hộp vẽ một lần lúc mở; số tính thử, lỗi và nút đỏ cập nhật tại chỗ (update) để ô lý do đang gõ không bị vẽ đè.
  function paint() {
    const s = state;
    const reason = s.pid ? `<label class="row-ask-reason">Lý do hủy (bắt buộc)<input class="row-ask-reason-input" maxlength="500" `
      + `autocomplete="off" aria-required="true" placeholder="Ví dụ: ghi trùng, sai số tiền" value="${escape(s.reason)}"></label>`
      + '<p class="row-ask-reason-error" role="alert"></p>' : '';
    layer.innerHTML = `<div class="row-ask" role="dialog" aria-modal="true" aria-labelledby="row-ask-title">`
      + `<h2 id="row-ask-title">${escape(s.title)}</h2><ul class="row-ask-list">${s.infos.map(itemHtml).join('')}</ul>${reason}`
      + `<section class="row-ask-after" aria-live="polite"><h3>${s.pid ? 'Sau khi hủy' : 'Sau khi xóa'}</h3><div class="row-ask-numbers"></div></section>`
      + `<p class="row-ask-note">${escape(s.note)}</p>`
      + '<div class="row-ask-actions"><button type="button" class="row-ask-no">Thôi</button><button type="button" class="row-ask-yes" disabled></button></div></div>';
    update();
  }
  function update() {
    const s = state;
    const retryFocused = document.activeElement?.matches?.('.row-ask-retry');
    layer.querySelector('.row-ask-list').innerHTML = s.infos.map(itemHtml).join('');
    layer.querySelector('.row-ask-numbers').innerHTML = s.error ? `<p class="row-ask-error" role="alert">${escape(s.error)}</p>`
      + (s.retry ? '<button type="button" class="row-ask-retry">Tính lại</button>' : '')
      : s.preview ? afterHtml(s.preview) : `<p class="row-ask-wait">Đang tính số nợ sau khi ${s.pid ? 'hủy' : 'xóa'}…</p>`;
    const yes = layer.querySelector('.row-ask-yes');
    yes.disabled = !s.preview || Boolean(s.error) || s.saving;
    yes.textContent = s.saving ? 'Đang ghi…' : s.yes;
    const reasonError = layer.querySelector('.row-ask-reason-error');
    if (reasonError) reasonError.textContent = s.reasonError;
    // Nút Tính lại vừa bấm bị thay: tiêu điểm về Thôi, không rơi về trang.
    if (retryFocused) (layer.querySelector('.row-ask-retry') ?? layer.querySelector('.row-ask-no')).focus();
  }

  // ---- Tính thử ----
  const payload = s => (s.pid ? [{ kind: 'receipt', pid: s.pid }]
    : s.keys.map(key => { const [kind, id] = splitKey(key); return { kind, id: Number(id) }; }));
  // Sổ vừa đổi (người khác ghi, lệnh ghi nền vừa xong): đọc lại sổ rồi tính lại một lần, không bắt người dùng bấm.
  async function runPreview(again = true) {
    const s = state;
    Object.assign(s, { preview: null, error: '', retry: false });
    update();
    try {
      const preview = await api.previewDelete(payload(s));
      if (state !== s) return;
      s.preview = preview;
    } catch (error) {
      if (state !== s) return;
      if (error?.code === 'STALE_LEDGER' && again) {
        try { await api.read(); } catch { /* tính lại vẫn báo sổ đổi, có nút Tính lại */ }
        if (state !== s) return;
        const infos = (s.pid ? [`receipt:${s.pid}`] : s.keys).map(rowInfo);
        if (infos.some(info => !info)) {
          Object.assign(s, { error: 'Sổ vừa thay đổi và có dòng không còn trong sổ. Đóng hộp rồi xem lại.', retry: false });
          update();
          return;
        }
        s.infos = infos;
        runPreview(false);
        return;
      }
      const offline = error?.code === 'NETWORK' || error?.code === 'BAD_BODY';
      s.error = offline ? `Chưa tính được số nợ sau khi ${s.pid ? 'hủy' : 'xóa'}: mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm Tính lại.`
        : error?.code === 'STALE_LEDGER' ? 'Sổ vừa thay đổi. Bấm Tính lại để tính theo sổ mới.'
          : CongNoNet.messageOf(error, 'Máy chủ không cho xóa dòng này.');
      s.retry = offline || error?.code === 'STALE_LEDGER';
    }
    update();
  }

  // ---- Mở, trả lời, đóng ----
  // what: { rows: ["trip:12", …] } hoặc { receipt: pid, reason }. how.back: khóa dòng (nút ⋯ của dòng đó) hoặc bộ chọn để trả
  // tiêu điểm khi đóng. Trả Promise true khi đã xóa/hủy.
  function askRows(what, how = {}) {
    if (state) return Promise.resolve(false);
    if (typeof document.createElement !== 'function') return Promise.resolve(false);
    const pid = what.receipt ?? null;
    const keys = pid ? [] : [...new Set(what.rows ?? [])];
    const infos = (pid ? [`receipt:${pid}`] : keys).map(rowInfo).filter(Boolean);
    if (!infos.length) { showNotice('Dòng này không còn trong sổ. Sổ vừa thay đổi?'); return Promise.resolve(false); }
    const one = keys.length === 1 ? infos[0] : null;
    const yes = pid ? 'Hủy phiếu' : keys.length > 1 ? `Xóa ${keys.length} dòng`
      : one.kind === 'trip' ? 'Xóa chuyến' : one.kind === 'adjustment' ? 'Xóa điều chỉnh' : one.paid ? 'Xóa khoản thu' : 'Xóa dòng';
    const note = pid ? 'Số tiền phiếu không sửa được. Ghi sai thì hủy phiếu này rồi ghi phiếu mới. Lịch sử ghi lại người hủy và lý do.'
      : keys.some(key => key.startsWith('legacy:'))
        ? 'Số dư đầu không đổi; phần chênh ghi ở dòng điều chỉnh sổ gốc của tháng. Lịch sử ghi lại người xóa.'
        : 'Lịch sử ghi lại người xóa và số trước khi xóa.';
    // Xóa xong dòng mất: tiêu điểm sang ⋯ của dòng kế (hoặc dòng trên) trong cùng bảng.
    const button = how.back && !how.back.startsWith('.') ? root.querySelector(`.row-more[data-more="${attr(how.back)}"]`) : null;
    const near = [button?.closest('tr')?.nextElementSibling, button?.closest('tr')?.previousElementSibling]
      .map(row => row?.querySelector?.('.row-more')?.dataset.more).find(Boolean) ?? null;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'row-ask-layer';
      document.body.append(layer);
      layer.addEventListener('click', onClick);
      layer.addEventListener('keydown', onKey);
    }
    layer.hidden = false;
    return new Promise(resolve => {
      state = { keys, pid, infos, yes, note, title: pid ? `Hủy phiếu ${pid}?` : `${yes}?`, preview: null, error: '', retry: false,
        saving: false, reason: what.reason ?? '', reasonError: '', back: how.back ?? null, near, resolve };
      paint();
      // "Thôi" đứng trước và nhận tiêu điểm; hủy phiếu thì đứng ở ô lý do. Đặt sau một nhịp để phím vừa bấm không bấm luôn nút.
      setTimeout(() => {
        const input = layer.querySelector('.row-ask-reason-input');
        if (input) { input.focus(); input.select(); } else layer.querySelector('.row-ask-no')?.focus();
      }, 0);
      runPreview();
    });
  }
  function close(done, how) {
    const s = state;
    if (!s) return;
    window.CongNoGhiCauBao?.report('ask', `${s.title} → ${how}`);
    state = null;
    layer.hidden = true;
    layer.innerHTML = '';
    const target = done && s.near ? s.near : s.back;
    const spot = !target ? null : target.startsWith('.') ? root.querySelector(target) : root.querySelector(`.row-more[data-more="${attr(target)}"]`);
    (spot ?? root.querySelector('.row-more') ?? root.querySelector('.book-head h1, .book-head button'))?.focus();
    s.resolve(done);
  }
  async function confirm(how) {
    const s = state;
    if (!s.preview || s.error || s.saving) return;
    if (s.pid) {
      s.reason = layer.querySelector('.row-ask-reason-input')?.value.trim() ?? '';
      s.reasonError = s.reason ? '' : 'Cần nhập lý do hủy.';
      if (!s.reason) { update(); layer.querySelector('.row-ask-reason-input')?.focus(); return; }
    }
    // NHAP-NHANH-01: xóa dòng thì dòng mất ngay, lệnh đi hàng đợi ghi nền (api.quick) như sửa ô; lệnh bị từ chối (hiếm, vì vừa
    // tính thử bằng đúng lệnh đó) thì sổ đọc lại, dòng về và băng đầu sổ báo. Hủy phiếu không đi hàng đợi: chờ máy chủ, lỗi hiện
    // trong hộp.
    if (!s.pid) {
      const fields = { rows: payload(s) };
      const what = s.keys.length > 1 ? `${s.keys.length} dòng` : s.infos[0].what.replace(/^\S/, ch => ch.toLowerCase());
      try { api.quick('rowsDelete', fields, { patch: data => model.patchLedger(data, 'rowsDelete', fields), label: `lệnh xóa ${what}` }); }
      catch (error) { Object.assign(s, { error: error.message, retry: false }); update(); return; }
      // Bản vá vẽ cả sổ khi rảnh; dòng đã xóa thì bỏ khỏi bảng ngay (như NHAP-NHANH-01 làm với xóa chuyến), bỏ tích của nó.
      for (const key of s.keys) root.querySelector(`:is(.row-more[data-more="${attr(key)}"], .row-pick[data-row-target="${attr(key)}"])`)?.closest('tr')?.remove();
      close(true, `${s.yes} (${how})`);
      ctx.rowActAfterRender?.();
      return;
    }
    s.saving = true;
    update();
    const result = await submit('receiptVoid', { pid: s.pid, reason: s.reason });
    const outcome = api.lastOutcome();
    if (state !== s) return;
    if (outcome?.status === 'saved') {
      close(true, `${s.yes} (${how})`);
      showNotice(`Đã hủy phiếu ${s.pid}. Lịch sử đã ghi lại.`);
      return;
    }
    s.saving = false;
    // Sổ vừa đổi: api đã đọc lại sổ; tính thử lại theo bản mới để người dùng xem số rồi bấm lại.
    if (outcome?.status === 'stale') { runPreview(false); return; }
    s.error = result?.message || outcome?.result?.message
      || (outcome?.status === 'unknown' ? 'Chưa rõ đã ghi chưa. Đóng hộp rồi bấm Thử lại ở đầu sổ.' : 'Chưa ghi được. Thử lại.');
    s.retry = false;
    update();
  }
  function onClick(event) {
    if (!state) return;
    const by = event.detail === 0 ? 'phím' : 'chuột';
    if (event.target === layer) { if (!state.saving) close(false, 'Thôi (bấm ra nền)'); return; }
    if (event.target.closest('.row-ask-no')) { if (!state.saving) close(false, `Thôi (${by})`); return; }
    if (event.target.closest('.row-ask-retry')) { runPreview(); return; }
    if (event.target.closest('.row-ask-yes')) confirm(by);
  }
  function onKey(event) {
    if (!state) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!state.saving) close(false, 'Thôi (Esc)'); return; }
    if (event.key === 'Enter' && event.target.matches('.row-ask-reason-input')) { event.preventDefault(); confirm('phím'); }
    // Hộp modal: Tab / Shift+Tab đi vòng trong hộp, không lọt ra sổ phía sau.
    if (event.key === 'Tab') {
      const items = [...layer.querySelectorAll('input, button:not(:disabled)')];
      const edge = event.shiftKey ? items[0] : items.at(-1);
      if (items.length && document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0]).focus(); }
    }
  }

  // Hộp đang mở: tạm dừng tự tải lại sổ (số tính thử theo phiên bản sổ lúc mở).
  ctx.busyChecks.push(() => Boolean(state));
  Object.assign(ctx, { askRows, rowInfo });
};
;
/* Sổ khách V7 bản live — việc làm với dòng (NUT-XOA-DONG-02, specs/v7-xoa-dong-c.md; thay thùng rác hiện khi rê chuột của
 * NUT-XOA-DONG-01). Một dòng: nút ⋯ cuối dòng, luôn hiện, mở danh sách việc của dòng đó. Nhiều dòng: ô tích ở cột STT (dòng
 * xóa được) và thanh việc làm ở đầu sổ. Xóa/hủy luôn qua hộp hỏi giữa màn (ctx.askRows, so-khach-v7-row-ask-ui.js).
 * Danh sách việc nằm ngoài #app; sổ vẽ lại thì rowActAfterRender tích lại các dòng còn trên màn và bỏ dòng đã mất (đổi tháng
 * đang xem, dòng đã xóa). Số tiền lấy nguyên từ GET, tổng qua model (ARCH-03). Trường ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).act = ctx => {
  'use strict';
  const { root, model, escape } = ctx;
  const picked = new Set();   // dòng đang tích: "trip:12", "legacy:5", "adjustment:3", theo thứ tự tích
  let menu = null;            // danh sách việc đang mở: { el, button, items }
  let menuEl = null;
  const DOTS = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const TRASH = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const attr = value => (typeof CSS !== 'undefined' ? CSS.escape(value) : String(value));
  const splitKey = key => { const at = String(key).indexOf(':'); return [key.slice(0, at), key.slice(at + 1)]; };

  // Ô tích ở cột STT: chỉ dòng xóa được (phiếu thu không có: hủy phiếu cần lý do riêng từng phiếu).
  const rowPick = (kind, id, what) => `<input type="checkbox" class="row-pick" data-row-target="${kind}:${escape(id)}" `
    + `aria-label="Chọn ${escape(what)}">`;
  // Nút ⋯. flags: fee (thêm phụ phí được), attrs (thuộc tính đã thoát, ví dụ cặp cấn trừ).
  const rowMore = (kind, id, what, { fee = false, attrs = '' } = {}) => `<button type="button" class="row-more" `
    + `data-more="${kind}:${escape(id)}"${fee ? ' data-fee="1"' : ''}${attrs} aria-haspopup="menu" `
    + `aria-expanded="false" aria-label="Việc với ${escape(what)}" title="Việc với dòng này">${DOTS}</button>`;

  const moreOf = key => root.querySelector(`.row-more[data-more="${attr(key)}"]`);
  const boxOf = key => root.querySelector(`.row-pick[data-row-target="${attr(key)}"]`);
  const feeKeys = () => [...picked].filter(key => moreOf(key)?.dataset.fee === '1');
  const rowPicks = ({ fee = false } = {}) => (fee ? feeKeys() : [...picked]);
  const rowPicksClear = () => { picked.clear(); paint(); };

  // ---- Thanh việc làm: hiện khi có dòng tích, dính đầu sổ khi cuộn ----
  function paint() {
    root.querySelectorAll('.row-pick').forEach(box => { box.checked = picked.has(box.dataset.rowTarget); });
    root.querySelector('.row-bar')?.remove();
    ctx.rowPicksChanged?.();
    if (!picked.size) return;
    const sum = model.sumVnd([...picked].map(key => ctx.rowInfo(key)?.amount ?? null));
    const fee = feeKeys().length;
    const bar = document.createElement('div');
    bar.className = 'row-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Dòng đã chọn');
    bar.innerHTML = `<strong>Đã chọn ${picked.size} dòng</strong>${sum === null ? '' : `<span class="row-bar-sum">· cộng ${model.formatVnd(sum)} đ</span>`}`
      + '<span class="row-bar-gap"></span>'
      + (fee ? `<button type="button" class="fee-batch">Thêm phụ phí cho ${fee} chuyến</button>` : '')
      + `<button type="button" class="row-bar-delete">${TRASH}Xóa ${picked.size} dòng</button>`
      + '<button type="button" class="row-bar-clear">Bỏ chọn</button>';
    root.querySelector('.book-head')?.after(bar);
  }

  // ---- Danh sách việc của một dòng ----
  function menuItems(button) {
    const key = button.dataset.more;
    const [kind, id] = splitKey(key);
    const row = button.closest('tr');
    const click = selector => () => row?.querySelector(selector)?.click();
    if (kind === 'receipt') {
      const items = [];
      if (row?.querySelector('.receipt-ref.empty')) items.push({ label: 'Thêm tham chiếu', run: click('.receipt-ref.empty') });
      const clip = row?.querySelector('.image-clip');
      if (clip) items.push({ label: clip.classList.contains('none') ? 'Thêm ảnh chứng từ' : 'Xem ảnh chứng từ', run: click('.image-clip') });
      items.push(button.dataset.pair
        ? { label: 'Hủy cấn trừ…', danger: true, run: () => ctx.openOffsetReceipt(button) }
        : { label: 'Hủy phiếu…', danger: true, run: () => ctx.askRows({ receipt: id }, { back: key }) });
      return items;
    }
    const items = button.dataset.fee === '1' ? [{ label: 'Thêm phụ phí', run: click(`td.fee-other[data-fee-target="${attr(key)}"]`) }] : [];
    // SUA-DC-THANG-01: điều chỉnh cả tháng sửa số/ghi chú tại dòng (so-khach-v7-edit-ui.js).
    if (kind === 'adjustment') items.push({ label: 'Sửa điều chỉnh…', run: () => ctx.editAdjustment(id) });
    const label = kind === 'trip' ? 'Xóa chuyến…' : kind === 'adjustment' ? 'Xóa điều chỉnh…'
      : ctx.rowInfo(key)?.paid ? 'Xóa khoản thu…' : 'Xóa dòng…';
    items.push({ label, danger: true, run: () => ctx.askRows({ rows: [key] }, { back: key }) });
    return items;
  }
  function openMenu(button) {
    closeMenu(false);
    if (!menuEl) {
      menuEl = document.createElement('div');
      menuEl.className = 'row-menu';
      menuEl.setAttribute('role', 'menu');
      menuEl.hidden = true;
      document.body.append(menuEl);
      menuEl.addEventListener('click', event => {
        const item = event.target.closest('.row-menu-item');
        if (item && menu) pick(menu.items[Number(item.dataset.index)]);
      });
      menuEl.addEventListener('keydown', menuKeys);
    }
    const items = menuItems(button);
    menu = { el: menuEl, button, items };
    menuEl.setAttribute('aria-label', button.getAttribute('aria-label'));
    menuEl.innerHTML = items.map((item, index) => `<button type="button" role="menuitem" class="row-menu-item${item.danger ? ' danger' : ''}"`
      + ` data-index="${index}">${item.danger ? TRASH : ''}<span>${escape(item.label)}</span></button>`).join('');
    menuEl.hidden = false;
    // Mở dưới nút, mép phải thẳng mép phải nút; sát đáy màn thì mở lên trên.
    const at = button.getBoundingClientRect();
    const height = menuEl.offsetHeight, width = menuEl.offsetWidth;
    const below = at.bottom + 4 + height <= window.innerHeight || at.top - 4 - height < 0;
    menuEl.style.top = `${below ? at.bottom + 4 : at.top - 4 - height}px`;
    menuEl.style.left = `${Math.max(8, at.right - width)}px`;
    button.setAttribute('aria-expanded', 'true');
    menuEl.querySelector('.row-menu-item')?.focus();
  }
  function closeMenu(back = true) {
    if (!menu) return;
    const { button } = menu;
    menu = null;
    menuEl.hidden = true;
    menuEl.innerHTML = '';
    if (!button.isConnected) return;
    button.setAttribute('aria-expanded', 'false');
    if (back) button.focus();
  }
  function pick(item) {
    if (!item) return;
    closeMenu(false);
    item.run();
  }
  function menuKeys(event) {
    const items = [...menuEl.querySelectorAll('.row-menu-item')];
    const at = items.indexOf(document.activeElement);
    const move = index => { event.preventDefault(); items[(index + items.length) % items.length]?.focus(); };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); closeMenu(); }
  }

  root.addEventListener('click', event => {
    const more = event.target.closest('.row-more');
    if (more) { if (menu?.button === more) closeMenu(); else openMenu(more); return; }
    if (event.target.closest('.row-bar-clear')) { rowPicksClear(); return; }
    if (event.target.closest('.row-bar-delete')) ctx.askRows({ rows: [...picked] }, { back: '.row-bar-delete' });
  });
  root.addEventListener('change', event => {
    if (!event.target.matches?.('.row-pick')) return;
    const key = event.target.dataset.rowTarget;
    if (event.target.checked) picked.add(key); else picked.delete(key);
    paint();
  });
  if (typeof document.addEventListener === 'function') {
    // Bấm ra ngoài danh sách, cuộn hay đổi cỡ cửa sổ: đóng (danh sách nằm cố định trên màn, không đi theo dòng).
    document.addEventListener('pointerdown', event => {
      if (menu && !menuEl.contains(event.target) && !menu.button.contains(event.target)) closeMenu(false);
    }, true);
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('scroll', () => closeMenu(false), true);
    window.addEventListener('resize', () => closeMenu(false));
  }

  ctx.rowActAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    if (menu && !menu.button.isConnected) closeMenu(false);
    for (const key of [...picked]) if (!boxOf(key)) picked.delete(key);
    paint();
  };
  // Còn dòng tích hoặc danh sách việc đang mở: tạm dừng tự tải lại sổ.
  ctx.busyChecks.push(() => picked.size > 0 || Boolean(menu));
  Object.assign(ctx, { rowPick, rowMore, rowPicks, rowPicksClear });
};
;
/* Sổ khách V7 bản live — CHỜ KIỂM, sửa ô chuyến/phiếu, chuyển tháng.
 * Ghi phiếu thu mới ở so-khach-v7-entry-ui.js (SO-GON-04); xóa/hủy dòng ở so-khach-v7-row-act-ui.js và
 * so-khach-v7-row-ask-ui.js (NUT-XOA-DONG-02).
 * Tách từ so-khach-v7-ui.js (29/10/2026) để các PR ít đụng nhau; nạp trước so-khach-v7-ui.js,
 * dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).edit = ctx => {
  'use strict';
  const { root, model, api, live, escape, fmt, spanOf, dateText, dateInput, monthKey, monthLabel, methods, fieldNames, moved, ghosts, moneyText, reviewReasonText, todayIso, openOffsetReceipt, showNotice, redraw, submit } = ctx;
    // CHỜ KIỂM (NEWTRIP-01): mở dòng kết luận ngay dưới chuyến, khuôn như hỏi lý do hủy phiếu.
    const closeReview = () => {
      root.querySelectorAll('.review-prompt').forEach(item => item.remove());
      root.querySelectorAll('.review-open').forEach(item => item.setAttribute('aria-expanded', 'false'));
    };
    function openReview(button) {
      const row = button.closest('tr');
      const wasOpen = row.nextElementSibling?.classList.contains('review-prompt');
      closeReview();
      if (wasOpen) return;
      const trip = (ctx.snapshot?.trips ?? []).find(item => String(item.id) === button.dataset.trip);
      const why = Object.hasOwn(reviewReasonText, trip?.review_reason) ? reviewReasonText[trip.review_reason] : 'Nghi trùng';
      button.setAttribute('aria-expanded', 'true');
      row.insertAdjacentHTML('afterend', `<tr class="review-prompt" data-trip="${escape(button.dataset.trip)}"><td colspan="${spanOf(row)}"><div>Chuyến ${escape(trip?.container ?? '')} đang CHỜ KIỂM, chưa tính vào số dư — ${escape(why)}</div><label>Lý do kết luận <input class="review-reason" aria-label="Lý do kết luận" maxlength="500" autocomplete="off"></label> <button type="button" class="review-confirm">Tính vào sổ</button> <button type="button" class="review-reject">Loại, không tính</button> <button type="button" class="review-cancel">Thôi</button><span class="cell-error review-error" role="alert"></span></td></tr>`);
      row.nextElementSibling.querySelector('.review-reason').focus();
    }
    async function concludeReview(promptRow, decision) {
      const box = promptRow.querySelector('.review-error');
      const reason = promptRow.querySelector('.review-reason').value.trim();
      if (!reason) { box.textContent = 'Cần nhập lý do kết luận'; return; }
      if (reason.length > 500) { box.textContent = 'Lý do tối đa 500 ký tự'; return; }
      const result = await submit('tripReview', { trip_id: Number(promptRow.dataset.trip), decision, reason });
      if (result?.message) box.textContent = result.message;
    }
    // ---- NHAP-SHEET-01: một ô = một lệnh; Enter/Tab/rời ô là lưu, Esc trả lại. Server chọn kỳ nợ và phân bổ lại. ----
    const findRow = (kind, id) => kind === 'trip'
      ? (ctx.snapshot?.trips ?? []).find(row => String(row.id) === id)
      : (ctx.snapshot?.legacy_rows ?? []).find(row => String(row.id) === id);
    const rowValues = (kind, row) => kind === 'trip' ? row : row?.current ?? {};
    // ---- NHAP-NHANH-01 (specs/nhap-nhanh-01.md): gõ xong hiện ngay như Sheet, lệnh ghi nền theo hàng đợi (api.quick) ----
    // Ô vừa lưu đổi chữ tại chỗ (ô tiền: Thành tiền của dòng hiện "…" tới khi máy chủ tính); bản vá vẽ cả sổ khi rảnh.
    // Hàng đợi từ chối (đang ghi giá đã dán, lệnh trước chưa rõ kết quả…): báo như lệnh thường (băng đầu sổ vẽ lại) rồi ném tiếp.
    const quickSave = (action, fields, label) => {
      try { return api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label }); }
      catch (error) { showNotice(error.message); throw error; }
    };
    // Đơn giá ngoài [1.000.000 đ, 1 tỷ đ] (model.priceDoubt): hỏi tại chỗ, dưới dòng, trước khi gửi. Hỏi chứ không chặn; nút an toàn (Sửa lại) lấy tiêu điểm.
    // Ô tính bằng đồng nhưng trang Việc cần làm nhập triệu: "45" ở đây là 45 đồng, không phải 45 triệu.
    function askPrice(cell, value, onYes, onNo) {
      const row = cell.closest('tr');
      if (row.nextElementSibling?.classList.contains('price-ask')) row.nextElementSibling.remove();
      row.insertAdjacentHTML('afterend', `<tr class="move-ask price-ask"><td colspan="${spanOf(row)}">${escape(model.priceDoubtText(value))} `
        + `<button type="button" class="price-no">Sửa lại</button> <button type="button" class="price-yes">Ghi ${escape(fmt(value))} đ</button></td></tr>`);
      const ask = row.nextElementSibling;
      ask.querySelector('.price-yes').addEventListener('click', () => { ask.remove(); onYes(); });
      ask.querySelector('.price-no').addEventListener('click', () => { ask.remove(); onNo(); });
      ask.addEventListener('keydown', event => { if (event.key === 'Escape') { ask.remove(); onNo(); } });
      ask.querySelector('.price-no').focus();
    }
    const unitHint = field => (field === 'unit_price_vnd' ? '<span class="cell-unit">đồng, không phải triệu</span>' : '');
    const shownValue = (field, value) => (value === null || value === undefined ? ''
      : field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value));
    function savedInPlace(cell, text, money = cell.dataset?.field?.endsWith('_vnd')) {
      cell.textContent = text;
      cell.classList.add('is-saving');
      const amount = money ? cell.closest('tr[data-row]')?.lastElementChild : null;
      if (amount && !amount.contains(cell)) { amount.textContent = '…'; amount.classList.add('is-saving'); }
    }
    function startValue(kind, id, field) {
      const value = rowValues(kind, findRow(kind, id))[field];
      if (value === null || value === undefined) return '';
      return field === 'event_date' ? dateText(value) : field.endsWith('_vnd') ? fmt(value) : String(value);
    }
    function openInfoEdit(td) {
      if (td.querySelector('input')) return;
      const { kind, id, field } = td.dataset;
      const original = td.innerHTML, spot = markOf(td);
      const start = startValue(kind, id, field);
      const hint = field === 'event_date' ? ' placeholder="dd/mm/yyyy" inputmode="numeric"' : field.endsWith('_vnd') ? ' inputmode="numeric"' : '';
      td.innerHTML = `<input class="info-input${field.endsWith('_vnd') ? ' money-input' : ''}" aria-label="${escape(fieldNames[field][0].toUpperCase() + fieldNames[field].slice(1))} mới" value="${escape(start)}"${hint}><span class="cell-error" role="status"></span>${unitHint(field)}`;
      const input = td.querySelector('input');
      input.focus(); input.select();
      let state = 'editing';
      const askRow = () => td.closest('tr')?.nextElementSibling?.classList.contains('move-ask') ? td.closest('tr').nextElementSibling : null;
      const restore = () => { state = 'done'; askRow()?.remove(); td.innerHTML = original; };
      // Ngày mới thuộc tháng khác: chưa lưu, hỏi lại ngay dưới dòng (chặn gõ nhầm 10/09 thay 10/10). Hỏi, không chặn.
      function askMove(value, before) {
        state = 'asking';
        const to = monthKey(value);
        const what = `${kind === 'trip' ? 'chuyến' : 'dòng'} ${rowValues(kind, before).container || 'phí lẻ'}`;
        td.closest('tr').insertAdjacentHTML('afterend', `<tr class="move-ask"><td colspan="${spanOf(td.closest('tr'))}">Ngày ${escape(dateText(value))} thuộc tháng ${monthLabel(to)}. Chuyển ${escape(what)} sang tháng ${monthLabel(to)}? <button type="button" class="move-no">Giữ ngày cũ (${escape(start)})</button> <button type="button" class="move-yes">Chuyển sang tháng ${monthLabel(to)}</button></td></tr>`);
        const row = askRow();
        row.querySelector('.move-yes').addEventListener('click', () => { row.remove(); state = 'editing'; save(true); });
        row.querySelector('.move-no').addEventListener('click', () => { restore(); td.focus(); });
        row.querySelector('.move-yes').focus();
      }
      // down: lưu bằng Enter thì xong tiêu điểm xuống ô cùng cột ở hàng dưới (SO-GON-04, L5); Tab/rời ô thì tiêu điểm đã đi.
      const save = async (confirmedMove = false, down = false, sure = false) => {
        if (state !== 'editing') return;
        if (input.value.trim() === start.trim()) { restore(); if (down) goDown(td); return; }
        const box = td.querySelector('.cell-error');
        let value;
        try { value = model.parseCellEdit(field, input.value, todayIso()); } catch (error) { box.textContent = error.message; return; }
        if (field === 'unit_price_vnd' && value && !sure && model.priceDoubt(value)) {
          state = 'asking';
          askPrice(td, value, () => { state = 'editing'; save(false, down, true); }, () => { state = 'editing'; input.focus(); input.select(); });
          return;
        }
        const before = findRow(kind, id);
        if (field === 'event_date' && !confirmedMove && before && monthKey(value) !== monthKey(before.month)) { askMove(value, before); return; }
        // NHAP-NHANH-01: cùng tháng thì ô hiện ngay, lệnh ghi nền; chuyển tháng (đã hỏi) vẫn chờ máy chủ để dời dòng.
        if (!confirmedMove) {
          const action = kind === 'trip' ? 'tripInfo' : 'legacyEdit';
          const fields = kind === 'trip' ? { trip_id: Number(id), field, value } : { legacy_row_id: Number(id), field, value };
          const what = rowValues(kind, before).container || 'phí lẻ';
          let done;
          try { done = quickSave(action, fields, `ô ${fieldNames[field]} của ${kind === 'trip' ? 'chuyến' : 'dòng'} ${what}`); }
          catch (error) {
            // Đang ghi chuỗi giá: trả ô về chữ cũ. Để ô mở thì lúc sổ vẽ lại, rời ô sẽ gửi nhầm lệnh vừa bị chặn.
            if (error.message === 'Đang ghi các giá vừa dán. Chờ xong rồi làm tiếp.') restore();
            else box.textContent = error.message;
            return;
          }
          state = 'done';
          savedInPlace(td, shownValue(field, value));
          if (down) goDown(td);
          // Máy chủ đổi chuyến thành CHỜ KIỂM (trùng container…): báo khi lệnh đã ghi.
          done.then(outcome => {
            if (outcome?.status === 'saved' && outcome.result?.pending_review && before?.status !== 'pending_review')
              showNotice(`Đã lưu. Chuyến thành CHỜ KIỂM, chưa tính vào số dư — ${reviewReasonText[outcome.result.reason] ?? 'nghi trùng'}.`);
          });
          return;
        }
        const oldIso = rowValues(kind, before).event_date;
        state = 'saving'; input.readOnly = true;
        const result = kind === 'trip'
          ? await submit('tripInfo', { trip_id: Number(id), field, value })
          : await submit('legacyEdit', { legacy_row_id: Number(id), field, value });
        if (result?.error === 'NO_CHANGE') { if (td.isConnected) restore(); if (down) goDown(findMark(spot)); return; }
        if (result?.message) { state = 'editing'; input.readOnly = false; if (td.isConnected) { box.textContent = result.message; input.focus(); } return; }
        state = 'done';
        // Sau khi lưu, sổ đã tải lại: báo những gì người dùng không thấy ngay trên dòng đang sửa.
        const after = findRow(kind, id);
        if (kind === 'trip' && after?.status === 'pending_review' && before?.status !== 'pending_review')
          showNotice(`Đã lưu. Chuyến thành CHỜ KIỂM, chưa tính vào số dư — ${reviewReasonText[after.review_reason] ?? 'nghi trùng'}.`);
        if (before && after && monthKey(before.month) !== monthKey(after.month)) {
          const rowKey = `${kind}-${id}`;
          const back = ghosts.findIndex(ghost => `${ghost.kind}-${ghost.id}` === rowKey && ghost.month === monthKey(after.month));
          if (back >= 0) { ghosts.splice(back, 1); moved.delete(rowKey); }   // sửa ngày về tháng cũ = như Hoàn tác
          else {
            for (let index = ghosts.length - 1; index >= 0; index--) if (`${ghosts[index].kind}-${ghosts[index].id}` === rowKey) ghosts.splice(index, 1);
            ghosts.push({ kind, id, month: monthKey(before.month), to: monthKey(after.month), container: rowValues(kind, after).container, oldIso });
            moved.set(rowKey, monthKey(before.month));
          }
          redraw();
          showRow(rowKey);
        }
        if (down) goDown(findMark(spot));
      };
      input.addEventListener('keydown', keyEvent => {
        if (keyEvent.key === 'Escape') { keyEvent.stopPropagation(); restore(); td.focus(); return; }
        if (keyEvent.key === 'Enter') { keyEvent.preventDefault(); keyEvent.stopPropagation(); save(false, true); }
      });
      // Tab hoặc bấm ra ngoài: lưu như Sheet; ô lỗi giữ nguyên ô nhập kèm lý do.
      input.addEventListener('blur', () => { save(); });
    }
    // Bảng Lịch sử: mở/đóng vẽ lại sổ (giữ ô đang gõ). Chọn "Lịch sử" thì menu ⋯ đóng lại nên tiêu điểm về nút ⋯,
    // không về mục nằm trong menu đã đóng (trình duyệt sẽ bỏ qua lệnh focus). Esc đóng bảng (audit UX 31/10/2026),
    // trừ khi Esc thuộc ô đang sửa ngoài bảng hoặc một hộp khác đang mở (hộp đó tự đóng trước).
    const setHistory = open => {
      ctx.historyOpen = open;
      root.querySelector('.page-more')?.removeAttribute('open');
      if (ctx.snapshot) redraw();
      root.querySelector('.page-more > summary')?.focus();
    };
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !ctx.historyOpen || event.defaultPrevented) return;
      const inPanel = root.querySelector('.history-panel')?.contains(event.target);
      if (!inPanel && (event.target.matches?.('input,select,textarea') || event.target.closest?.('[role="dialog"],[aria-modal="true"],.fee-drawer,.image-viewer')
        || document.querySelector('[aria-modal="true"]:not([hidden]),.offset-backdrop'))) return;
      setHistory(false);
    });
    root.addEventListener('click', async event => {
      const infoEdit = event.target.closest('.info-edit');
      if (infoEdit) { openInfoEdit(infoEdit); return; }
      const reviewOpen = event.target.closest('.review-open');
      if (reviewOpen) { openReview(reviewOpen); return; }
      const reviewRow = event.target.closest('.review-prompt');
      if (reviewRow) {
        if (event.target.closest('.review-cancel')) { closeReview(); return; }
        if (event.target.closest('.review-confirm')) { await concludeReview(reviewRow, 'confirm'); return; }
        if (event.target.closest('.review-reject')) { await concludeReview(reviewRow, 'reject'); return; }
      }
      if (event.target.closest('.history-toggle')) { setHistory(!ctx.historyOpen); return; }
      if (event.target.closest('.history-close')) { setHistory(false); return; }
      if (event.target.closest('.retry-command')) { await api.retry(); return; }
      // Ô tìm khách nằm trên đầu trang, trôi mất khi cuộn: nút ở thanh tiêu đề đưa về đó và mở danh sách.
      if (event.target.closest('.change-customer')) { window.scrollTo(0, 0); live.showCustomers(); return; }
      const add = event.target.closest('.add-month-adjustment');
      if (add) {
        const row = add.closest('tr');
        // Dòng sửa điều chỉnh (data-edit) đứng sát trên không phải dòng thêm: vẫn chèn dòng thêm mới.
        if (!row.previousElementSibling?.matches('.month-adjustment-input:not([data-edit])')) row.insertAdjacentHTML('beforebegin',
          // Ô số tiền nằm dưới cột Thành tiền: số cột đổi theo sổ (cột phụ phí riêng, cột Shipper chỉ hiện khi có dữ liệu).
          `<tr class="month-adjustment-input" data-month="${escape(add.dataset.month)}"><td colspan="${ctx.columns.trip() - 1}">Điều chỉnh cả tháng · <label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng"></label></td><td><input class="month-amount" aria-label="Số điều chỉnh cả tháng" placeholder="+5.000.000"><span class="cell-error" role="status"></span></td></tr>`);
        row.previousElementSibling.querySelector('.month-amount').focus(); return;
      }
      const editable = event.target.closest('td.editable');
      if (editable && !editable.querySelector('input')) {
        const trip = ctx.snapshot.trips.find(row => row.id === Number(editable.dataset.trip));
        const field = editable.dataset.field;
        const original = editable.innerHTML;
        const start = trip[field] === null ? '' : fmt(trip[field]);
        // GIA-BOOKING-01: chuyến chưa giá có giá booking đọc chắc thì ô mở ra đã điền sẵn giá đó, chọn cả để gõ đè. Chỉ Enter mới ghi
        // (vẫn qua câu hỏi đơn vị); rời ô mà chưa sửa gì thì không ghi, vì người chưa xác nhận giá gợi ý.
        const booking = field === 'unit_price_vnd' && trip.is_missing_price ? model.bookingHint(ctx.snapshot, trip) : null;
        const suggested = booking?.unit ? fmt(booking.unit) : '';
        const note = suggested ? `<span class="cell-unit booking-note">giá booking, đồng · Enter để ghi${booking.fee != null ? ` · phụ phí ${escape(fmt(booking.fee))} gõ ở cột phụ phí` : ''}</span>` : unitHint(field);
        editable.innerHTML = `<input class="money-input" aria-label="${field === 'unit_price_vnd' ? 'Đơn giá mới' : 'Phụ phí mới'}" value="${escape(suggested || start)}">${note}<span class="cell-error" role="status"></span>`;
        const input = editable.querySelector('input'); input.focus(); input.select();
        // SO-GON-04 (L5): Enter lưu rồi xuống ô cùng cột hàng dưới; Tab rời ô cũng lưu như ô chữ. Không đổi gì thì chỉ đóng ô nhập — với Tab thì đóng sau khi tiêu điểm đã sang ô kế.
        // Sửa 13/11/2026 (NHAP-SHEET-01: rời ô là lưu): bấm chuột ra ngoài ô cũng lưu như ô chữ; trước đây số gõ nằm lại trong ô
        // nhập mà không gửi đi. `state` chặn lưu hai lần (Enter/Tab rồi tới lúc mất tiêu điểm) và lưu sau Esc.
        let state = 'editing';
        const commit = async ({ leaving, down, sure = false }) => {
          if (state !== 'editing') return;
          if (input.value.trim() === start || leaving && suggested && input.value.trim() === suggested) {
            state = 'done';
            if (leaving) setTimeout(() => { if (editable.contains(input)) editable.innerHTML = original; });
            else { editable.innerHTML = original; if (down) goDown(editable); }
            return;
          }
          if (field === 'unit_price_vnd' && !sure) {
            let probe = null;
            try { probe = moneyText(input.value, true); } catch { /* chữ sai: nhánh dưới báo lỗi như cũ */ }
            if (probe !== null && model.priceDoubt(probe)) {
              state = 'asking';
              askPrice(editable, probe, () => { state = 'editing'; commit({ leaving: false, down, sure: true }); }, () => { state = 'editing'; input.focus(); input.select(); });
              return;
            }
          }
          // NHAP-NHANH-01: giá hiện ngay, lệnh ghi nền.
          try {
            const value = moneyText(input.value, true);
            quickSave('price', { trip_id: trip.id, unit_price_vnd: field === 'unit_price_vnd' ? value : trip.unit_price_vnd,
              other_fee_vnd: field === 'other_fee_vnd' ? value : trip.other_fee_vnd }, `Đơn giá chuyến ${trip.container || 'phí lẻ'}`);
            state = 'done';
            savedInPlace(editable, value === null ? '' : fmt(value), true);
          } catch (error) { editable.querySelector('.cell-error').textContent = error.message; return; }
          if (down) goDown(editable);
        };
        const save = keyEvent => {
          if (keyEvent.key === 'Escape') { state = 'done'; editable.innerHTML = original; editable.focus(); return; }
          const leaving = keyEvent.key === 'Tab';
          if (keyEvent.key !== 'Enter' && !leaving) return;
          if (!leaving) keyEvent.preventDefault();
          commit({ leaving, down: !leaving });
        };
        input.addEventListener('keydown', save);
        input.addEventListener('blur', () => { if (editable.contains(input)) commit({ leaving: true, down: false }); });
        return;
      }
      // Ô ngày, hình thức, tham chiếu của phiếu: bấm để sửa tại chỗ. Hủy phiếu ở nút ⋯ cuối dòng (NUT-XOA-DONG-02, hộp giữa màn).
      const receipt = event.target.closest('small.receipt-ref') ?? event.target.closest('td.receipt[data-pid]');
      if (receipt && !receipt.classList.contains('voided') && !receipt.classList.contains('voided-method') && !receipt.querySelector('input,select')) {
        if (receipt.dataset.pair && receipt.dataset.field !== 'reference') { await openOffsetReceipt(receipt); return; }
        // Mỗi lần chỉ một ô sửa: đóng các ô sửa phiếu đang mở dở trước khi mở ô mới.
        root.querySelectorAll?.('.receipt-cancel-edit').forEach(open => open.dispatchEvent(new Event('cancel-edit')));
        const original = receipt.innerHTML, field = receipt.dataset.field, pid = receipt.dataset.pid;
        receipt.innerHTML = field === 'reference' ? `<input class="saved-receipt-input" aria-label="Sửa tham chiếu" maxlength="500" value="${escape(CongNoFormat.receiptNote(ctx.snapshot.receipts.find(item => item.pid === pid)?.reference).text)}">` : field === 'date' ? `<input class="saved-receipt-input" aria-label="Sửa ngày trả" value="${escape(receipt.textContent)}"><span class="cell-error receipt-date-error" role="status"></span>` :
          `<select class="saved-receipt-input" aria-label="Sửa hình thức">${methods.map(method => `<option${method === receipt.textContent ? ' selected' : ''}>${method}</option>`).join('')}</select>`;
        const input = receipt.querySelector('.saved-receipt-input'); input.focus();
        receipt.classList.add?.('receipt-cancel-edit');
        receipt.addEventListener?.('cancel-edit', () => { receipt.innerHTML = original; receipt.classList.remove('receipt-cancel-edit'); }, { once: true });
        input.addEventListener('keydown', async keyEvent => {
          if (keyEvent.key === 'Escape') { receipt.innerHTML = original; receipt.classList.remove?.('receipt-cancel-edit'); receipt.focus?.(); return; }
          if (keyEvent.key === 'Enter') {
            keyEvent.preventDefault();
            const value = field === 'date' ? dateInput(input.value)
              : field === 'reference' ? CongNoFormat.receiptReference(ctx.snapshot.receipts.find(item => item.pid === pid)?.reference, input.value) : input.value;
            const result = await submit('receiptMeta', { pid, [field]: value });
            if (field === 'date' && result?.message) receipt.querySelector('.receipt-date-error').textContent = result.message;
          }
        }); return;
      }
    });
    // GIA-O-01 (A): như Sheet, đứng ở ô Đơn giá gõ một chữ số là mở ô với chữ số đó, thay giá cũ. Enter vẫn mở với giá đang có.
    // Chỉ ô Đơn giá (ô chuyến lưu bằng Enter/Tab; ô sổ gốc như mọi ô chữ). Ô chữ khác lưu khi rời ô nên không mở bằng phím gõ.
    root.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !/^[0-9]$/.test(event.key)) return;
      const cell = event.target;
      if (!cell.matches?.('td.editable[data-field="unit_price_vnd"],.info-edit[data-field="unit_price_vnd"]') || cell.querySelector('input')) return;
      event.preventDefault();
      cell.click();
      const input = cell.querySelector('input.money-input');
      if (!input) return;
      input.value = event.key;
      input.setSelectionRange(1, 1);
    });
    // ---- GIA-O-01 (B): dán cả cột giá vào ô Đơn giá đang đứng (chép từ Sheet/Excel) ----
    // Chưa ghi gì: khung xem lại ngay dưới dòng (.price-panel nên sổ không tự vẽ lại khi đang xem). Ghi thì gửi lần lượt
    // (api.submitSeries), sổ đọc lại một lần ở cuối. Một cột: theo thứ tự dòng từ chuyến đang đứng; có cột container: ghép theo container.
    let pastePlan = null, pasteFrom = null, pasteWriting = false;
    const closePaste = (back = true) => {
      if (pasteWriting) return;   // đang ghi: đóng khung sẽ tưởng là đã hủy, mà lệnh vẫn chạy tới hết
      root.querySelectorAll('.paste-review').forEach(row => row.remove());
      pastePlan = null;
      if (back) (pasteFrom?.isConnected ? pasteFrom : findMark(pasteFrom && markOf(pasteFrom)))?.focus();
    };
    const priceText = value => (value === null ? 'chưa có giá' : `${fmt(value)} đ`);
    const feeText = value => (value === null ? 'trống' : `${fmt(String(value))} đ`);
    // `fee`: null khi dán cột Đơn giá; { typeId, name } khi dán cột phụ phí riêng (PHU-PHI-01). Cùng khung, cùng luật bỏ qua.
    function pasteHtml(plan, parsed, fee = null) {
      const noun = fee ? `${fee.name}` : 'giá';
      const errors = parsed.errors;
      const writes = plan?.writes ?? [];
      const skipped = (plan?.items ?? []).filter(item => item.status === 'skip');
      const same = (plan?.items ?? []).filter(item => item.status === 'same').length;
      const blank = (plan?.items ?? []).filter(item => item.status === 'empty').length;
      const rest = [same ? `${same} chuyến ${fee ? 'số' : 'giá'} như đang có` : '', blank ? `${blank} dòng trống` : ''].filter(Boolean).join(', ');
      const before = item => (fee ? feeText(item.oldVnd) : priceText(item.oldPriceVnd));
      const after = item => (fee ? feeText(item.amountVnd) : priceText(item.priceVnd));
      const doubtText = { small: fee ? 'dưới 10.000 đ: nghi sai đơn vị' : 'giá dưới 1.000.000 đ: nghi sai đơn vị',
        large: fee ? 'trên 100 triệu đ: nghi thừa số 0' : 'giá trên 1 tỷ đ: nghi thừa số 0' };
      const notes = item => [item.overwrite ? `ghi đè ${fee ? 'số' : 'giá'} đang có` : '', fee && !item.counted ? 'chuyến chưa có giá: chưa cộng vào nợ' : '',
        doubtText[item.doubt] ?? ''].filter(Boolean);
      // "Dòng N" theo dòng đã dán để đối chiếu với nguồn chép.
      const list = [...writes.map(item => `<li><div class="what">Dòng ${item.line} · ${escape(item.container)} · ${escape(dateText(item.date))} · ${escape(before(item))} → <strong>${escape(after(item))}</strong>`
          + `${notes(item).length ? `<small>${notes(item).map(escape).join(' · ')}</small>` : ''}</div></li>`),
        ...skipped.map(item => `<li class="paste-skip"><div class="what">Dòng ${item.line}${item.container ? ` · ${escape(item.container)}` : ''} · không ghi: ${escape(item.reason)}</div></li>`)].join('');
      if (errors.length) {
        return `<div class="price-panel err" role="alert" aria-label="Chưa dán được ${escape(noun)}"><p><strong>Chưa dán được: chưa ghi gì.</strong></p><ul>${errors.slice(0, 8).map(text => `<li><div class="what">${escape(text)}</div></li>`).join('')}</ul>`
          + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
      }
      if (!writes.length) {
        return `<div class="price-panel err" role="alert" aria-label="Không có ${escape(noun)} để ghi"><p><strong>Không có ${escape(noun)} nào để ghi.</strong>${rest ? ` ${escape(rest)}.` : ''}</p><ul class="paste-list">${list}</ul>`
          + '<div class="price-actions"><button type="button" class="paste-cancel">Đóng</button></div></div>';
      }
      const how = parsed.mode === 'container' ? 'Ghép theo số container.' : 'Theo thứ tự dòng, từ chuyến đang đứng trở xuống.';
      const overwrite = writes.filter(item => item.overwrite).length, doubt = writes.filter(item => item.doubt).length;
      const flags = [overwrite ? `${overwrite} chuyến ghi đè ${fee ? 'số' : 'giá'} đang có` : '',
        doubt ? `${doubt} ${fee ? 'số' : 'giá'} ngoài khoảng thường gặp, nghi sai đơn vị` : ''].filter(Boolean).join(', ');
      const label = fee ? `Ghi ${writes.length} ô ${fee.name}` : `Ghi ${writes.length} giá`;
      return `<div class="price-panel confirm" role="region" aria-label="Xem lại ${escape(noun)} dán"><p><strong>Ghi ${escape(noun)} cho ${writes.length} chuyến?</strong> ${how} Tổng còn nợ `
        + `${escape(model.formatVnd(plan.beforeVnd))} đ → <strong>${escape(model.formatVnd(plan.afterVnd))} đ</strong>${plan.vatExcluded ? ` ${model.VAT_PREVIEW_NOTE}` : ''}.${rest ? ` Bỏ qua ${escape(rest)}.` : ''} Mỗi chuyến ghi Lịch sử riêng.</p>${flags ? `<p class="paste-flags">Lưu ý: ${escape(flags)}.</p>` : ''}`
        + `<ul class="paste-list">${list}</ul><div class="price-actions"><button type="button" class="paste-write primary">${escape(label)}</button>`
        + '<button type="button" class="paste-cancel">Thôi</button></div></div>';
    }
    // Dán vào ô Đơn giá hoặc ô cột phụ phí riêng đang sửa được (chuyến đã duyệt).
    root.addEventListener('paste', event => {
      const cell = event.target.closest?.('td.editable[data-field="unit_price_vnd"],td.fee.own.fee-edit[data-fee-type]');
      if (!cell || cell.querySelector('input')) return;   // đang gõ trong ô: dán như chữ thường
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      event.preventDefault();
      // Excel trên Windows chép kèm ảnh các ô: không để ảnh đó đi tiếp tới phần ảnh chứng từ (nghe ở document).
      event.stopPropagation();
      if (pasteWriting) return;
      // COT-CUOC-TAU-01: ô Nội địa ("domestic") dán như cột phụ phí riêng, ghi bằng lệnh tripDomestic, nợ không đổi.
      const domestic = cell.dataset.feeType === 'domestic';
      const typeId = domestic ? 'domestic' : cell.dataset.feeType ? Number(cell.dataset.feeType) : null;
      const fee = typeId === null ? null : { typeId, name: domestic ? model.PART_NAMES.domestic : ctx.feeTypeName(typeId) };
      const sign = domestic ? 'domestic' : fee ? model.feeSign((ctx.feeTypes ?? []).find(type => Number(type.id) === typeId)) : null;
      const parsed = fee ? model.parseFeePaste(text, sign) : model.parsePricePaste(text);
      const rows = [...cell.closest('table.trip-list').querySelectorAll('tr[data-row]')];
      const order = rows.slice(rows.indexOf(cell.closest('tr'))).map(row => row.dataset.row);
      let plan = null;
      if (!parsed.errors.length) {
        try { plan = fee ? model.planFeePaste(parsed, ctx.snapshot, order, typeId) : model.planPricePaste(parsed, ctx.snapshot, order); }
        catch { parsed.errors.push('Chưa đọc được số tiền của sổ. Tải lại sổ rồi dán lại.'); }
      }
      closePaste(false);
      pasteFrom = cell;
      pastePlan = plan?.writes.length ? { ...plan, fee } : null;
      cell.closest('tr').insertAdjacentHTML('afterend', `<tr class="paste-review"><td colspan="${spanOf(cell.closest('tr'))}">${pasteHtml(plan, parsed, fee)}</td></tr>`);
      root.querySelector('.paste-review .paste-cancel')?.focus();
    });
    root.addEventListener('click', async event => {
      if (event.target.closest('.paste-cancel')) { closePaste(); return; }
      const write = event.target.closest('.paste-write');
      if (!write || !pastePlan) return;
      const plan = pastePlan, back = pasteFrom && markOf(pasteFrom), label = write.textContent;
      const cancel = write.closest('.price-actions')?.querySelector('.paste-cancel');
      write.disabled = true; write.textContent = 'Đang ghi…';
      if (cancel) cancel.disabled = true;
      pastePlan = null; pasteWriting = true;
      // Phụ phí: mỗi chuyến một lệnh "đặt loại = số" như gõ ô cột riêng (fee-ui), không đụng khoản loại khác.
      const action = !plan.fee ? 'price' : plan.fee.typeId === 'domestic' ? 'tripDomestic' : 'feeSet';
      const list = action === 'tripDomestic' ? plan.writes.map(item => ({ trip_id: item.tripId, domestic_vnd: item.amountVnd }))
        : plan.fee ? plan.writes.map(item => ({ target: { trip_id: item.tripId }, fee_type_id: plan.fee.typeId, amount_vnd: item.amountVnd }))
        : plan.writes.map(item => ({ trip_id: item.tripId, unit_price_vnd: item.priceVnd, other_fee_vnd: item.otherFeeVnd }));
      try { await api.submitSeries(action, list); }
      catch (error) {
        pasteWriting = false; pastePlan = plan;
        write.disabled = false; write.textContent = label;
        if (cancel) cancel.disabled = false;
        showNotice(error.message); return;
      } finally { pasteWriting = false; }
      // Xong, dừng hay chưa rõ: khung không còn việc gì (đọc lại sổ lỗi thì khung còn trong DOM, đóng nốt để không kẹt).
      // Chưa rõ kết quả: tiêu điểm tới "Thử lại thao tác vừa gửi" ở đầu sổ.
      closePaste(false);
      if (api.lastOutcome()?.status === 'unknown') { root.querySelector('.retry-command')?.focus(); return; }
      // Sổ đã đọc lại và vẽ lại (khung xem lại mất theo): tiêu điểm về ô đã dán vào.
      findMark(back)?.focus();
    });
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && event.target.closest?.('.paste-review')) { event.preventDefault(); closePaste(); }
    });
    // SUA-DC-THANG-01: ⋯ → "Sửa điều chỉnh…" mở dòng nhập như "+ Điều chỉnh cả tháng", điền sẵn số và ghi chú, thay chỗ dòng
    // (dòng gốc ẩn, Esc trả lại). Enter gửi một lệnh sửa; máy chủ ghi dòng mới rồi xóa dòng cũ, sổ đọc lại.
    function editAdjustment(id) {
      const adjustment = (ctx.snapshot?.adjustments ?? []).find(row => String(row.id) === String(id));
      const row = root.querySelector(`.row-more[data-more="adjustment:${CSS.escape(String(id))}"]`)?.closest('tr');
      if (!adjustment || !row) { showNotice('Dòng này không còn trong sổ. Sổ vừa thay đổi?'); return; }
      root.querySelectorAll('.month-adjustment-input[data-edit]').forEach(item => { item.previousElementSibling.hidden = false; item.remove(); });
      const amount = String(adjustment.amount_vnd);
      const shown = amount.startsWith('-') ? `-${fmt(amount.slice(1))}` : `+${fmt(amount)}`;
      row.hidden = true;
      row.insertAdjacentHTML('afterend', `<tr class="month-adjustment-input" data-edit="${escape(String(id))}" data-month="${escape(adjustment.month)}">`
        + `<td colspan="${ctx.columns.trip() - 1}">Sửa điều chỉnh cả tháng · <label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng" `
        + `value="${escape(adjustment.note ?? '')}"></label></td><td><input class="month-amount" aria-label="Số điều chỉnh cả tháng" `
        + `value="${escape(shown)}"><span class="cell-error" role="status"></span></td></tr>`);
      const input = row.nextElementSibling.querySelector('.month-amount');
      input.focus();
      input.select();
    }
    root.addEventListener('keydown', async event => {
      if (event.key !== 'Enter') return;
      if (event.target.matches('td.editable,td.receipt,.info-edit,small.receipt-ref')) { event.preventDefault(); event.target.click(); return; }
      if (event.target.matches('.month-amount,.month-note')) {
        event.preventDefault();
        const row = event.target.closest('tr');
        try {
          const amount = row.querySelector('.month-amount').value.trim();
          const negative = amount.startsWith('-');
          const digits = moneyText(negative || amount.startsWith('+') ? amount.slice(1) : amount);
          if (digits === '0') throw Error(row.dataset.edit ? 'Số điều chỉnh phải khác 0. Muốn bỏ dòng thì dùng Xóa điều chỉnh.' : 'Số điều chỉnh phải khác 0.');
          if (row.dataset.edit) {
            const old = (ctx.snapshot?.adjustments ?? []).find(item => String(item.id) === row.dataset.edit);
            const value = negative ? '-' + digits : digits, note = row.querySelector('.month-note').value.trim();
            // Không đổi gì: đóng dòng sửa, không gửi lệnh.
            if (old && String(old.amount_vnd) === value && (old.note ?? '') === note) {
              row.previousElementSibling.hidden = false;
              row.remove();
              root.querySelector(`.row-more[data-more="adjustment:${CSS.escape(row.dataset.edit)}"]`)?.focus();
              return;
            }
            await submit('monthAdjustEdit', { adjustment_id: Number(row.dataset.edit), amount_vnd: value, note });
            return;
          }
          await submit('monthAdjust', { debt_month: row.dataset.month,
            amount_vnd: negative ? '-' + digits : digits, note: row.querySelector('.month-note').value.trim() });
        }
        catch (error) { showNotice(error.message); }
      }
    });
    // ---- Chuyển tháng: Xem / Hoàn tác ở dòng mờ của tháng cũ ----
    const showRow = rowKey => {
      // SO-GON-04: dòng nằm trong tháng đang thu gọn thì hiện chi tiết tháng đó trước.
      const split = rowKey.indexOf('-');
      ctx.showMonth(monthKey(findRow(rowKey.slice(0, split), rowKey.slice(split + 1))?.month));
      const row = root.querySelector(`tr[data-row="${rowKey}"]`);
      row?.scrollIntoView({ block: 'center' });
      return row;
    };
    root.addEventListener('click', async event => {
      const go = event.target.closest('.ghost-go');
      if (go) { showRow(go.dataset.row); return; }
      const undo = event.target.closest('.ghost-undo');
      if (!undo) return;
      const ghost = ghosts[Number(undo.dataset.ghost)];
      if (!ghost) return;
      undo.disabled = true;
      const result = ghost.kind === 'trip'
        ? await submit('tripInfo', { trip_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso })
        : await submit('legacyEdit', { legacy_row_id: Number(ghost.id), field: 'event_date', value: ghost.oldIso });
      if (api.lastOutcome()?.status !== 'saved') { if (result?.message) showNotice(result.message); undo.disabled = false; return; }
      ghosts.splice(ghosts.indexOf(ghost), 1);
      moved.delete(`${ghost.kind}-${ghost.id}`);
      showNotice('');
      redraw();
      showRow(`${ghost.kind}-${ghost.id}`);
    });
    // ---- Bàn phím trong bảng chuyến (SO-GON-04, L5) ----
    // Một ô nhận ra bằng thẻ + lớp đầu + các thuộc tính data-*: sổ vẽ lại (thay cả #app) sau mỗi lệnh vẫn tìm lại đúng ô đó.
    // Ô chỉ đọc không có data-*: nhận ra bằng dòng (data-row) + vị trí cột.
    // Nút giống hệt nhau thì nhớ thêm thứ tự và số nút cùng dạng lúc ghi.
    function markOf(el) {
      const row = el.matches('td') && !Object.keys(el.dataset).length ? el.closest('tr[data-row]') : null;
      if (row) return { row: row.dataset.row, index: el.cellIndex };
      const mark = { tag: el.tagName.toLowerCase(), cls: el.classList[0] ?? '', data: Object.entries(el.dataset) };
      const same = sameAs(mark);
      return Object.assign(mark, { nth: same.indexOf(el), count: same.length });
    }
    function sameAs(mark) {
      if (!mark.cls && !mark.data.length) return [];
      const attr = name => `data-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;
      const selector = mark.tag + (mark.cls ? `.${CSS.escape(mark.cls)}` : '') + mark.data.map(([name, value]) => `[${attr(name)}="${CSS.escape(value)}"]`).join('');
      return [...root.querySelectorAll(selector)].filter(el => Object.keys(el.dataset).length === mark.data.length);
    }
    function findMark(mark) {
      if (mark?.row) {
        const cell = root.querySelector(`tr[data-row="${CSS.escape(mark.row)}"]`)?.children[mark.index];
        if (cell && !cell.hasAttribute('tabindex')) cell.tabIndex = -1;
        return cell ?? null;
      }
      if (!mark) return null;
      const found = sameAs(mark);   // không có gì để nhận ra thì rỗng: không đoán
      if (found.length === 1) return found[0];
      // Nhiều nút giống hệt: chỉ lấy theo thứ tự khi số nút cùng dạng không đổi, khác thì không đoán.
      return found.length > 1 && found.length === mark.count && mark.nth >= 0 ? found[mark.nth] : null;
    }
    // Ô cùng cột ở hàng chuyến trên/dưới, qua các tháng đang mở; ô chỉ đọc vẫn đứng được (tabindex -1) như ô Sheet.
    function stepRow(td, delta) {
      const row = td?.closest('tr[data-row]');
      if (!row) return null;
      const rows = [...root.querySelectorAll('table.trip-list tr[data-row]')], index = rows.indexOf(row);
      const nextRow = index < 0 ? null : rows[index + delta];
      const next = td.matches('.route-cell span') ? nextRow?.querySelector(`[data-field="${td.dataset.field}"]`) : nextRow?.children[td.cellIndex];
      if (!next) return null;
      if (!next.hasAttribute('tabindex')) next.tabIndex = -1;
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
      return next;
    }
    // Enter ở ô đang sửa: xuống ô cùng cột hàng dưới; hàng cuối thì đứng lại ở chính ô đó.
    function goDown(cell) {
      if (!stepRow(cell, 1)) cell?.focus();
    }
    // Lõi gọi quanh mỗi lần vẽ lại: Tab rời ô đang sửa thì tiêu điểm đã sang ô kế, lưu xong vẽ lại không để nó rơi về BODY.
    // Đang gõ trong ô thì giữ chính ô đó. Ô tìm khách và dải Làm mới được dời nguyên sang bảng mới nên để yên.
    // Ô sửa tại chỗ còn chữ chưa gửi mà bị vẽ đè thì chữ đó không được ghi: ô mới ghi "Chưa lưu …" và không nhận lại tiêu
    // điểm, kẻo phần gõ nốt mở ô mới chỉ với đuôi số rồi Enter ghi nhầm (GIA-O-01 A: gõ chữ số vào ô là mở ô).
    function focusMark() {
      const unsent = [...root.querySelectorAll?.('.info-input,td.editable input,.fee-own-input') ?? []]
        .filter(input => !input.readOnly && input.value !== input.defaultValue);
      const cells = unsent.map(input => input.closest('.info-edit,td.editable,td.fee'));
      const lost = unsent.map((input, index) => ({ spot: markOf(cells[index]), text: input.value.trim() }));
      let el = document.activeElement;
      if (!el || !root.contains(el) || el.closest('#customer-picker,#live-controls') || cells.some(cell => cell.contains(el))) return { lost };
      if (el.matches('input:not([type="checkbox"]),select,textarea')) el = el.closest('[tabindex]') ?? el;
      return { focus: markOf(el), lost };
    }
    function focusBack({ focus, lost }) {
      const now = document.activeElement;
      if (focus && !(now && now !== document.body && root.contains(now))) findMark(focus)?.focus({ preventScroll: true });
      for (const { spot, text } of lost) {
        const note = `Chưa lưu "${text}": sổ vừa vẽ lại. Bấm ô để nhập lại.`;
        const cell = findMark(spot);
        if (cell) cell.insertAdjacentHTML('beforeend', `<span class="cell-error" role="status">${escape(note)}</span>`);
        else showNotice(note);
      }
    }
    root.addEventListener('keydown', event => {
      if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target.matches('input:not([type="checkbox"]),select,textarea')) return;   // đang gõ: mũi tên thuộc ô nhập
      const td = event.target.closest('.route-cell .info-edit,table.trip-list td');
      if (td && stepRow(td, event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
    });
    // Esc đóng dòng hỏi trong bảng (hủy cấn trừ, chờ kiểm, chuyển tháng, điều chỉnh cả tháng; xóa/hủy dòng là hộp giữa màn của so-khach-v7-row-ask-ui.js) và trả tiêu điểm về
    // ô/nút đã mở nó. preventDefault để cùng lần Esc này không đóng luôn khung Lịch sử.
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const ask = event.target.closest?.('.move-ask,.review-prompt,.void-prompt,.month-adjustment-input');
      if (!ask) return;
      event.preventDefault();
      if (ask.matches('.move-ask')) { ask.querySelector('.move-no').click(); return; }
      const { trip, pair, month } = ask.dataset;
      const back = ask.matches('.review-prompt') ? `.review-open[data-trip="${CSS.escape(trip)}"]`
        : ask.matches('.offset-void-prompt') ? `.row-more[data-pair="${CSS.escape(pair)}"]`
          : ask.matches('.void-prompt') ? null
            : ask.dataset.edit ? `.row-more[data-more="adjustment:${CSS.escape(ask.dataset.edit)}"]`
              : `.add-month-adjustment[data-month="${CSS.escape(month)}"]`;
      const before = ask.previousElementSibling;
      if (ask.dataset.edit) before.hidden = false;
      if (ask.matches('.review-prompt')) closeReview(); else ask.remove();
      (back ? root.querySelector(back) : before?.querySelector('button'))?.focus();
    });
    Object.assign(ctx, { openInfoEdit, editAdjustment, markOf, findMark, stepRow, focusMark, focusBack });
};
;
/* Sổ khách V7 bản live — Phụ phí nhiều loại (PHU-PHI-01, specs/v7-phu-phi-nhieu-loai.md), theo mockup
 * preview/mockups/phu-phi-nhieu-loai đã duyệt 29/10/2026: ô cột riêng gõ số, khung Chi tiết phụ phí, thêm một khoản
 * cho nhiều chuyến. COT-PHU-PHI-02 (4/12/2026) bỏ hộp Cài đặt loại phụ phí: đổi cột ở tiêu đề cột (so-khach-v7-cot-phi-ui.js),
 * danh mục ở Quản trị › Loại phụ phí. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi initLive qua ctx (hợp đồng: so-khach-v7-ctx.js).
 * Mọi số tiền lấy từ server; model chỉ cộng các khoản để hiện và tính trước Thành tiền khi hỏi lại. */
(window.SoKhachV7LiveParts ??= {}).fee = ctx => {
  'use strict';
  const { root, model, api, escape, showNotice, redraw, submit } = ctx;
  const vndText = value => value === null || value === undefined ? '–' : model.formatVnd(BigInt(value));
  // Chuyến đang tích để thêm một khoản cho nhiều chuyến: ô tích và thanh việc làm chung của sổ (NUT-XOA-DONG-02,
  // so-khach-v7-row-act-ui.js); ở đây chỉ lấy các chuyến thêm phụ phí được.
  const selected = () => ctx.rowPicks({ fee: true });
  let drawer = null;                   // { target } | { batch: true }
  let drawerError = '';
  let editingLine = null;              // id khoản đang sửa số trong khung

  let typesError = '';
  // Khung và hộp hỏi nằm ngoài #app (sổ vẽ lại #app mỗi lần đọc); trang thử không có DOM thật thì dùng vỏ rỗng.
  const layer = (tag, className, attrs = []) => {
    if (typeof document.createElement !== 'function') {
      return { hidden: true, innerHTML: '', onclick: null, onkeydown: null, addEventListener() {}, setAttribute() {},
        querySelector: () => null, contains: () => false };
    }
    const element = document.createElement(tag);
    element.className = className;
    element.hidden = true;
    for (const [name, value] of attrs) element.setAttribute(name, value);
    document.body.append(element);
    return element;
  };
  const drawerEl = layer('aside', 'fee-drawer', [['aria-label', 'Chi tiết phụ phí']]);
  const confirmEl = layer('div', 'fee-confirm', [['role', 'dialog'], ['aria-modal', 'true'], ['aria-label', 'Hỏi lại trước khi ghi phụ phí']]);

  const types = () => ctx.feeTypes ?? [];
  const typeOf = id => types().find(type => Number(type.id) === Number(id));
  // Khoản mới chọn được: loại đang dùng, trừ "Phụ phí ban đầu" (chỉ migration tạo) và Cước tàu khi sổ không có cột đó hay khi đổi
  // loại một khoản có sẵn (COT-CUOC-TAU-01). Khoản cũ giữ được loại hiện có.
  const offered = (type, keep) => type.active && type.system_key !== 'initial'
    && (type.system_key !== 'ocean' || keep === undefined && Number(type.id) === ctx.oceanId);
  const usable = keep => types().filter(type => offered(type, keep) || Number(type.id) === Number(keep));
  const options = (selectedId, keep) => usable(keep).map(type =>
    `<option value="${type.id}"${Number(type.id) === Number(selectedId) ? ' selected' : ''}>${escape(type.name)}</option>`).join('');

  // Đích của một lệnh phụ phí: chuyến web hoặc dòng sổ gốc, kèm lý do không sửa được nếu có.
  function findTarget(target) {
    const [kind, idText] = String(target).split(':');
    const id = Number(idText);
    const snapshot = ctx.snapshot;
    if (kind === 'trip') {
      const row = (snapshot?.trips ?? []).find(trip => trip.id === id);
      if (!row) return null;
      const blocked = row.status === 'pending_review' ? 'Chuyến đang CHỜ KIỂM — kết luận chuyến trước rồi mới sửa phụ phí.'
        : row.status !== 'confirmed' ? 'Chuyến đã loại, không sửa phụ phí.' : '';
      return { target, payload: { trip_id: id }, row, lines: row.fee_lines ?? [], what: row.container || 'phí lẻ',
        date: row.event_date, unitPrice: row.unit_price_vnd, amount: row.amount_vnd, blocked, countedDiffers: false };
    }
    const row = (snapshot?.legacy_rows ?? []).find(item => item.id === id && item.kind !== 'receipt');
    if (!row) return null;
    const cur = row.current ?? {};
    const blocked = cur.unit_price_vnd == null ? 'Dòng này chưa có đơn giá — điền đơn giá trước rồi mới sửa phụ phí.' : '';
    return { target, payload: { legacy_row_id: id }, row, lines: row.fee_lines ?? [], what: cur.container || 'phí lẻ',
      date: cur.event_date, unitPrice: cur.unit_price_vnd, counted: cur.counted_vnd, amount: model.legacyShown(cur.counted_vnd, row), blocked,
      countedDiffers: row.counted_differs === true };
  }

  // Dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: lần sửa phí đầu tiên tính lại Thành tiền — hỏi trước khi ghi.
  function confirmRecount(items) {
    const changing = items.filter(item => item.info.countedDiffers);
    if (!changing.length) return Promise.resolve(true);
    const rows = changing.map(({ info, change }) => recountItem(info, model.recountPreview(info.counted, info.unitPrice, info.lines, change))).join('');
    return ask(`<h2>Thành tiền sẽ đổi</h2>
      <p>${changing.length > 1 ? `${changing.length} dòng có` : 'Dòng này có'} Thành tiền khác đơn giá + phụ phí. Sau lệnh này Thành tiền tính lại = đơn giá + các khoản phụ phí:</p>
      <ul>${rows}</ul><p class="fee-muted">Số dư đầu không đổi; phần chênh ghi ở Lịch sử.</p>`, 'Ghi', '.fee-yes');
  }
  const recountItem = (info, preview) => `<li><b>${escape(info.what)}</b>: Thành tiền đang là <b>${model.formatVnd(preview.beforeVnd)}</b> → <b>${model.formatVnd(preview.afterVnd)}</b>
    (${preview.deltaVnd >= 0n ? '+' : ''}${model.formatVnd(preview.deltaVnd)})</li>`;
  // Hộp hỏi một câu: trả true khi bấm nút ghi; Thôi, Esc hoặc bấm ra nền là false.
  function ask(body, yes, focus) {
    return new Promise(resolve => {
      confirmEl.innerHTML = `<div class="fee-confirm-box">${body}
        <div class="fee-actions"><button type="button" class="fee-no">Thôi</button><button type="button" class="fee-yes">${yes}</button></div></div>`;
      // cong-no-modal.js coi hộp aria-modal đứng sau cùng trong trang là hộp trên cùng, còn lại thành inert: đưa hộp hỏi xuống
      // cuối <body> trước khi hiện, để hộp mở sau nó (khung khác) không làm nó bị inert.
      if (confirmEl.isConnected) document.body.append(confirmEl);
      confirmEl.hidden = false;
      // Đặt con trỏ sau một nhịp: phím Enter vừa lưu ô không được bấm luôn nút ghi.
      setTimeout(() => confirmEl.querySelector(focus)?.focus(), 0);
      // GHI-CAU-BAO-01: ghi tiêu đề hộp và cách trả lời; click có detail 0 là do phím Enter/Space trên nút đang có tiêu điểm.
      const title = confirmEl.querySelector('h2')?.textContent ?? 'Hộp hỏi phụ phí';
      const close = (answer, how) => {
        window.CongNoGhiCauBao?.report('ask', `${title} → ${how}`);
        confirmEl.hidden = true; confirmEl.innerHTML = ''; confirmEl.onclick = null; confirmEl.onkeydown = null; resolve(answer);
      };
      const by = event => (event.detail === 0 ? 'phím' : 'chuột');
      confirmEl.onclick = event => {
        if (event.target.closest('.fee-yes')) close(true, `${yes} (${by(event)})`);
        else if (event.target.closest('.fee-no')) close(false, `Thôi (${by(event)})`);
        else if (event.target === confirmEl) close(false, 'Thôi (bấm ra nền)');
      };
      // Esc chỉ đóng hộp hỏi: không lan lên document, nơi Esc đóng tiếp khung chi tiết nằm dưới.
      confirmEl.onkeydown = event => { if (event.key === 'Escape') { event.stopPropagation(); close(false, 'Thôi (Esc)'); } };
    });
  }

  const waitText = 'Lệnh trước đang lưu. Đợi một chút rồi làm lại.';
  // Gửi một lệnh sổ; trả '' khi đã lưu, thông báo lỗi khi không.
  async function send(action, fields) {
    if (api.sending?.()) return waitText;   // gửi lúc này bị từ chối ngay, chưa tới máy chủ: đừng báo "Chưa lưu được"
    const result = await submit(action, fields);
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') return '';
    return result?.message || outcome?.result?.message
      || (outcome?.status === 'stale' ? 'Sổ vừa thay đổi. Kiểm tra dữ liệu mới rồi thực hiện lại.' : 'Chưa lưu được. Thử lại.');
  }

  // ---- Ô cột riêng: bấm → gõ số → Enter lưu (một lệnh "đặt loại = số"), Esc thôi; xóa trắng = bỏ mọi khoản loại đó. ----
  function openOwn(td) {
    const info = findTarget(td.dataset.feeTarget);
    if (!info) return;
    if (info.blocked) { showNotice(info.blocked); return; }
    // COT-CUOC-TAU-01: ô Nội địa gõ như ô cột riêng nhưng là lệnh khác (chuyến web: tripDomestic, dòng sổ gốc: legacyEdit) và không đổi Thành tiền.
    const domestic = td.dataset.feeType === 'domestic', typeId = Number(td.dataset.feeType), spot = ctx.markOf(td);
    const name = domestic ? model.PART_NAMES.domestic : ctx.feeTypeName(typeId);
    td.querySelector('.cell-error')?.remove();   // câu "Chưa lưu …" trong ô không phải số của ô
    td.innerHTML = `<input class="fee-own-input" inputmode="numeric" aria-label="${escape(name)} mới" value="${escape(td.textContent.trim())}"><span class="cell-error" role="status"></span>`;
    const input = td.querySelector('input');
    input.focus(); input.select();
    // SO-GON-04 (L5): Enter lưu rồi tiêu điểm xuống ô cùng cột hàng dưới; Esc/Thôi về lại chính ô này.
    const down = () => ctx.stepRow(ctx.findMark(spot), 1);
    // readOnly: ô đã đóng hay đã nhận số, lần vẽ lại sau đó không coi là chữ gõ dở (focusMark, so-khach-v7-edit-ui.js).
    const close = () => { input.readOnly = true; redraw(); };
    input.addEventListener('keydown', async event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const error = td.querySelector('.cell-error');
      let amount;
      try { amount = model.parseFeeInput(input.value, domestic ? 'domestic' : model.feeSign(typeOf(typeId)), { allowBlank: true }); }
      catch (problem) { error.textContent = problem.message; return; }
      const current = domestic ? model.priceParts(info.row).domestic : model.feeCells(info.lines, [typeId]).own[0];
      if (current === amount) { close(); down(); return; }
      input.readOnly = true;
      if (!domestic && !await confirmRecount([{ info, change: { set: { typeId, amountVnd: amount } } }])) { close(); ctx.findMark(spot)?.focus(); return; }
      // NHAP-NHANH-01: ô hiện số ngay, Thành tiền của dòng "…" tới khi máy chủ tính; lệnh "đặt loại = số" ghi nền.
      const sent = amount === null ? null : amount.toString(), old = info.payload.legacy_row_id != null;
      const action = !domestic ? 'feeSet' : old ? 'legacyEdit' : 'tripDomestic';
      const fields = !domestic ? { target: info.payload, fee_type_id: typeId, amount_vnd: sent }
        : { ...info.payload, ...(old ? { field: 'domestic_vnd', value: sent ?? '' } : { domestic_vnd: sent }) };
      try { api.quick(action, fields, { patch: data => model.patchLedger(data, action, fields), label: `${name} của ${info.what}` }); }
      catch (problem) { input.readOnly = false; showNotice(problem.message); if (td.isConnected) td.querySelector('.cell-error').textContent = problem.message; return; }
      if (!td.isConnected) { ctx.findMark(spot)?.focus(); return; }
      td.textContent = amount === null ? '' : model.formatVnd(amount);
      td.classList.add('is-saving');
      const total = td.closest('tr[data-row]')?.lastElementChild;
      if (total && total !== td && !domestic) { total.textContent = '…'; total.classList.add('is-saving'); }
      down();
    });
  }

  // ---- Xóa khoản: mất ngay trên sổ, lệnh đi lần lượt ở nền như ô cột riêng (NHAP-NHANH-01) ----
  // Trước 30/11/2026 mỗi lần xóa chờ gửi lệnh rồi đọc lại cả sổ (vài giây), bấm xóa tiếp trong lúc đó thì không gửi được.
  // Trả '' khi đã xếp hàng; máy chủ từ chối thì hàng đợi báo khoản nào chưa xóa và đọc lại sổ.
  function queueVoids(items) {
    if (api.sending?.()) return waitText;
    try {
      for (const { info, line } of items) {
        const fields = { fee_line_id: Number(line.id) };
        api.quick('feeVoid', fields, { patch: data => model.patchLedger(data, 'feeVoid', fields), label: `lệnh xóa ${ctx.feeTypeName(line.fee_type_id)} của ${info.what}` });
      }
    } catch (problem) { return problem.message; }
    return '';
  }
  // Delete/Backspace như Sheet: vùng ô đã chọn (CHEP-O-01) hoặc ô phụ phí đang đứng. Ô cột riêng gồm các khoản loại đó, ô Khác
  // gồm mọi khoản không có cột riêng đang hiện (như model.feeCells). Xóa tiền nên luôn hỏi một câu, tiêu điểm ở Thôi.
  async function deleteCells(cells) {
    if (cells.some(td => !td.matches('td.fee'))) { showNotice('Phím Delete chỉ xóa khoản phụ phí. Chọn vùng chỉ gồm ô phụ phí.'); return; }
    const items = [], blocked = new Map();
    let saving = false;
    for (const td of cells) {
      const info = td.dataset.feeTarget && findTarget(td.dataset.feeTarget);
      if (!info) continue;
      const own = td.dataset.feeType, shown = ctx.shownFeeIds.map(Number);
      const lines = info.lines.filter(line => own === undefined ? !shown.includes(Number(line.fee_type_id)) : Number(line.fee_type_id) === Number(own));
      if (!lines.length) continue;
      if (info.blocked) blocked.set(info.target, info.blocked);
      else if (lines.some(line => line.id == null)) saving = true;   // khoản vừa gõ, máy chủ chưa trả id
      else items.push(...lines.map(line => ({ info, line })));
    }
    if (saving) { showNotice('Ô vừa sửa còn đang lưu. Đợi lưu xong rồi xóa.'); return; }
    if (!items.length) {
      if (blocked.size) showNotice([...blocked.values()][0]);
      else if (cells.some(td => td.dataset.feeType === 'domestic' && td.textContent.trim())) showNotice('Ô Nội địa: Enter mở ô, xóa trắng rồi Enter.');
      return;
    }
    const spot = ctx.markOf(cells[0]);
    const rows = [...new Map(items.map(item => [item.info.target, item.info])).values()];   // một dòng sổ có thể chọn nhiều ô
    const list = items.map(({ info, line }) => `<li><b>${escape(info.what)}</b> · ${escape(ctx.feeTypeName(line.fee_type_id))} ${vndText(line.amount_vnd)}</li>`).join('');
    const recount = rows.filter(info => info.countedDiffers).map(info => {
      const kept = info.lines.filter(line => !items.some(item => item.line.id === line.id));
      return recountItem(info, model.recountPreview(info.counted, info.unitPrice, kept, {}));
    }).join('');
    const total = model.feeCells(items.map(item => item.line), []).totalVnd;
    const yes = await ask(`<h2>Xóa ${items.length} khoản phụ phí?</h2>
      <p>${rows.length} dòng, tổng <b>${model.formatVnd(total)}</b>. Lịch sử vẫn ghi.</p><ul class="fee-voidlist">${list}</ul>
      ${recount ? `<p>Thành tiền tính lại = đơn giá + các khoản còn lại:</p><ul>${recount}</ul>` : ''}
      ${blocked.size ? `<p class="fee-info">${blocked.size} dòng không xóa được: ${escape([...new Set(blocked.values())].join(' '))}</p>` : ''}`,
    `Xóa ${items.length} khoản`, '.fee-no');
    ctx.findMark(spot)?.focus();
    if (!yes) return;
    const error = queueVoids(items);
    if (error) showNotice(error);
  }
  document.addEventListener('keydown', event => {
    if ((event.key !== 'Delete' && event.key !== 'Backspace') || event.defaultPrevented || event.repeat) return;
    if (event.ctrlKey || event.metaKey || event.altKey || !confirmEl.hidden) return;
    if (event.target.matches?.('input:not([type="checkbox"]),select,textarea')) return;   // đang gõ: phím thuộc ô nhập
    if (event.target !== document.body && !root.contains(event.target)) return;   // khung, hộp ngoài sổ: không đụng
    let cells = [...(root.querySelectorAll?.('table.trip-list td.cell-range') ?? [])];
    if (!cells.length) {
      const here = event.target.closest?.('table.trip-list td.fee');
      if (!here) return;
      cells = [here];
    }
    event.preventDefault();
    deleteCells(cells);
  });

  // ---- Khung Chi tiết phụ phí ----
  function drawerHtml() {
    if (drawer.batch) {
      const targets = selected().map(findTarget).filter(Boolean);
      return `<header><h2>Thêm một khoản cho ${targets.length} chuyến<small>${targets.map(info => escape(info.what)).join(', ')}</small></h2><button type="button" class="fee-close">Đóng</button></header>
        <div class="fee-body"><p>Mỗi chuyến nhận một khoản giống nhau. Tất cả cùng vào, hoặc không chuyến nào vào.</p>${addForm(`Thêm cho ${targets.length} chuyến`)}</div>`;
    }
    const info = findTarget(drawer.target);
    const frozen = Boolean(info.blocked);
    const rows = info.lines.map(line => {
      const type = typeOf(line.fee_type_id);
      const tags = (ctx.feeColumnIds.includes(Number(line.fee_type_id)) ? '<span class="fee-tag">cột riêng</span>' : '')
        + (type?.kind === 'pass_through' ? '<span class="fee-tag pass">chi hộ</span>' : '');
      if (frozen || line.id == null) return `<tr><td>${escape(type?.name ?? ctx.feeTypeName(line.fee_type_id))}${tags ? `<br>${tags}` : ''}</td><td class="num"><b>${vndText(line.amount_vnd)}</b></td><td>${escape(line.note ?? '')}</td><td></td></tr>`;
      const amount = editingLine === line.id
        ? `<input class="fee-line-amount" data-line="${line.id}" inputmode="numeric" value="${vndText(line.amount_vnd)}" aria-label="Số tiền mới">`
        : vndText(line.amount_vnd);
      return `<tr><td><select class="fee-line-type" data-line="${line.id}" aria-label="Loại">${options(line.fee_type_id, line.fee_type_id)}</select>${tags}</td>
        <td class="num fee-amt" data-line="${line.id}" tabindex="0" role="button" aria-label="Sửa số tiền ${vndText(line.amount_vnd)}">${amount}</td>
        <td><input class="fee-line-note" data-line="${line.id}" value="${escape(line.note ?? '')}" placeholder="Ghi chú" aria-label="Ghi chú" maxlength="2000"></td>
        <td><button type="button" class="fee-del" data-line="${line.id}" aria-label="Xóa khoản ${escape(type?.name ?? '')} ${vndText(line.amount_vnd)}" title="Xóa khoản">🗑</button></td></tr>`;
    }).join('');
    const total = model.feeCells(info.lines, []).totalVnd;
    return `<header><h2>Chi tiết phụ phí<small>${escape(info.what)}${info.date ? ` · ${escape(ctx.dateText(info.date))}` : ''}${info.unitPrice != null ? ` · đơn giá ${vndText(info.unitPrice)}` : ''}</small></h2><button type="button" class="fee-close">Đóng</button></header>
      <div class="fee-body">${typesError ? `<p class="fee-error">${escape(typesError)}</p>` : ''}${info.blocked ? `<p class="fee-info">${escape(info.blocked)}</p>` : ''}
        ${info.lines.length ? `<table class="fee-lines"><thead><tr><th>Loại</th><th class="num">Số tiền</th><th>Ghi chú</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="fee-muted">Chưa có khoản phụ phí nào.</p>'}
        <div class="fee-sumline"><span>Tổng phụ phí</span><span>${total === null ? '–' : model.formatVnd(total)}</span></div>
        <div class="fee-sumline calc">${calcLine(info, total)}</div>
        ${frozen ? '' : addForm('Thêm')}</div>`;
  }
  // Thành tiền ngay trong khung (khung che cột Thành tiền của sổ): số server, phép tính chỉ để đọc.
  function calcLine(info, total) {
    const { amount } = info;
    if (info.row.saving) return '<span>Thành tiền</span><b title="Đang lưu, chờ máy chủ tính">…</b>';
    if (amount == null) return '<span>Thành tiền</span><b>chưa tính — thiếu đơn giá</b>';
    if (info.countedDiffers) return `<span>Thành tiền đang là</span><b>${vndText(amount)}</b>`;
    // VAT-SO-01: chuyến của sổ cộng VAT thì phép tính có cả số VAT máy chủ trả, cho khớp Thành tiền.
    const vat = info.row.vat_vnd != null && String(info.row.vat_vnd) !== '0' ? ` + VAT ${vndText(info.row.vat_vnd)}` : '';
    return `<span>Thành tiền${info.unitPrice != null ? ` = ${vndText(info.unitPrice)} + ${total === null ? '0' : model.formatVnd(total)}${vat}` : ''}</span><b>${vndText(amount)}</b>`;
  }
  function addForm(label) {
    const other = types().find(type => type.system_key === 'other');
    return `<form class="fee-add"><h3>Thêm khoản</h3><select class="fee-add-type" aria-label="Loại">${options(other?.id)}</select>
      <input class="fee-add-amount" inputmode="numeric" placeholder="Số tiền" aria-label="Số tiền"><input class="fee-add-note" placeholder="Ghi chú (tùy chọn)" aria-label="Ghi chú" maxlength="2000">
      <p class="fee-error" role="alert">${escape(drawerError)}</p><button type="submit">${label}</button></form>`;
  }
  function renderDrawer() {
    if (drawer && !drawer.batch && !findTarget(drawer.target)) drawer = null;
    if (drawer?.batch && !selected().length) drawer = null;
    drawerEl.hidden = !drawer;
    drawerEl.innerHTML = drawer ? drawerHtml() : '';
    root.querySelectorAll('.fee-other.open').forEach(cell => cell.classList.remove('open'));
    if (drawer?.target) root.querySelector(`.fee-other[data-fee-target="${drawer.target}"]`)?.classList.add('open');
  }
  function openDrawer(next) { drawer = next; drawerError = ''; editingLine = null; renderDrawer(); drawerEl.querySelector(next.batch ? '.fee-add-amount' : '.fee-close')?.focus(); }
  function closeDrawer() {
    const back = drawer?.target;
    drawer = null; renderDrawer();
    if (back) root.querySelector(`.fee-other[data-fee-target="${back}"]`)?.focus();
  }
  async function drawerCommand(action, fields, items) {
    if (!await confirmRecount(items)) return;
    drawerError = await send(action, fields);
    editingLine = null;
    renderDrawer();
    return drawerError === '';
  }
  const lineOf = id => findTarget(drawer.target)?.lines.find(line => line.id === Number(id));

  drawerEl.addEventListener('click', async event => {
    if (event.target.closest('.fee-close')) { closeDrawer(); return; }
    const amount = event.target.closest('.fee-amt');
    if (amount && !amount.querySelector('input')) {
      editingLine = Number(amount.dataset.line); renderDrawer();
      const input = drawerEl.querySelector('.fee-line-amount'); input.focus(); input.select(); return;
    }
    const remove = event.target.closest('.fee-del');
    if (remove) {
      const info = findTarget(drawer.target), line = lineOf(remove.dataset.line);
      if (!line || !await confirmRecount([{ info, change: { void: { lineId: line.id } } }])) return;
      drawerError = queueVoids([{ info, line }]);
      editingLine = null;
      renderDrawer();
      drawerEl.querySelector('.fee-close')?.focus();
    }
  });
  drawerEl.addEventListener('change', event => {
    const line = event.target.dataset.line && lineOf(event.target.dataset.line);
    if (!line) return;
    if (event.target.matches('.fee-line-type')) {
      const typeId = Number(event.target.value);
      try { model.parseFeeInput(String(line.amount_vnd), typeOf(typeId)?.sign); }
      catch (problem) { drawerError = problem.message; renderDrawer(); return; }
      // Đổi loại không đổi số tiền: Thành tiền giữ nguyên, không cần hỏi lại.
      drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: typeId, amount_vnd: String(line.amount_vnd), note: line.note ?? '' }, []);
    }
    if (event.target.matches('.fee-line-note') && event.target.value.trim() !== (line.note ?? '')) {
      drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: Number(line.fee_type_id), amount_vnd: String(line.amount_vnd),
        note: event.target.value.trim() }, []);
    }
  });
  drawerEl.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.target.matches('.fee-line-amount')) { event.preventDefault(); closeDrawer(); return; }
    if (event.target.matches('.fee-amt') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.target.click(); return; }
    if (!event.target.matches('.fee-line-amount')) return;
    if (event.key === 'Escape') { event.preventDefault(); editingLine = null; renderDrawer(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const line = lineOf(event.target.dataset.line), info = findTarget(drawer.target);
    let amount;
    try { amount = model.parseFeeInput(event.target.value, model.feeSign(typeOf(line.fee_type_id))); }
    catch (problem) { drawerError = `${problem.message}${problem.message.startsWith('Nhập số') ? ' — muốn bỏ khoản thì bấm thùng rác' : ''}`; renderDrawer(); return; }
    if (amount === BigInt(line.amount_vnd)) { editingLine = null; renderDrawer(); return; }
    drawerCommand('feeReplace', { fee_line_id: line.id, fee_type_id: Number(line.fee_type_id), amount_vnd: amount.toString(), note: line.note ?? '' },
      [{ info, change: { replace: { lineId: line.id, amountVnd: amount } } }]);
  });
  drawerEl.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const typeId = Number(form.querySelector('.fee-add-type').value), note = form.querySelector('.fee-add-note').value.trim();
    let amount;
    try { amount = model.parseFeeInput(form.querySelector('.fee-add-amount').value, model.feeSign(typeOf(typeId))); }
    catch (problem) { form.querySelector('.fee-error').textContent = problem.message; form.querySelector('.fee-add-amount').focus(); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;   // bấm lặp không gửi hai lệnh
    if (drawer.batch) {
      const infos = selected().map(findTarget).filter(Boolean);
      const ok = await drawerCommand('feeAdd', { targets: infos.map(info => info.payload), fee_type_id: typeId, amount_vnd: amount.toString(), ...(note ? { note } : {}) },
        infos.map(info => ({ info, change: { add: { typeId, amountVnd: amount } } })));
      if (ok) {
        showNotice(`Đã thêm ${ctx.feeTypeName(typeId)} ${model.formatVnd(amount)} cho ${infos.length} chuyến.`);
        drawer = null; renderDrawer(); ctx.rowPicksClear();
      } else if (button.isConnected) button.disabled = false;
      return;
    }
    const info = findTarget(drawer.target);
    const ok = await drawerCommand('feeAdd', { targets: [info.payload], fee_type_id: typeId, amount_vnd: amount.toString(), ...(note ? { note } : {}) },
      [{ info, change: { add: { typeId, amountVnd: amount } } }]);
    if (ok) drawerEl.querySelector('.fee-add-amount')?.focus();
    else if (button.isConnected) button.disabled = false;
  });

  root.addEventListener('click', event => {
    const own = event.target.closest('td.fee.own[data-fee-type]');
    if (own && !own.querySelector('input')) {
      const info = findTarget(own.dataset.feeTarget);
      if (info?.blocked) showNotice(info.blocked); else if (own.classList.contains('fee-edit')) openOwn(own);
      return;
    }
    const other = event.target.closest('td.fee-other');
    if (other) { openDrawer({ target: other.dataset.feeTarget }); return; }
    if (event.target.closest('.fee-batch')) openDrawer({ batch: true });
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('td.fee[role="button"]')) { event.preventDefault(); event.target.click(); }
  });
  // Như ô Đơn giá (GIA-O-01 A): đứng ở ô cột riêng gõ một chữ số (hoặc dấu trừ: Giảm trừ nhận số âm) là mở ô với đúng ký tự đó,
  // thay số cũ; Enter vẫn mở với số đang có. Đi đúng đường bấm chuột (click → openOwn): ô bị chặn thì báo như bấm, lệnh ghi
  // "đặt loại = số" không đổi. Ô Khác mở khung nhiều dòng nên không mở bằng phím gõ (diễn tập đường nhập tiền 29/11/2026).
  root.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !/^[0-9-]$/.test(event.key)) return;
    const cell = event.target;
    if (!cell.matches?.('td.fee.own.fee-edit[data-fee-type]') || cell.querySelector('input')) return;
    event.preventDefault();
    cell.click();
    const input = cell.querySelector('input.fee-own-input');
    if (!input) return;
    input.value = event.key;
    input.setSelectionRange(1, 1);
  });

  // ---- Gắn vào vòng vẽ của sổ ----
  ctx.feeTarget = findTarget;
  ctx.feeAfterRender = () => {
    if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
    renderDrawer();
  };
  // Đổi dòng tích: khung thêm một khoản cho nhiều chuyến vẽ lại (bỏ tích hết chuyến thì khung đóng).
  ctx.rowPicksChanged = () => {
    if (!drawer?.batch) return;
    if (selected().length) renderDrawer(); else closeDrawer();
  };
  // Đang mở khung, hộp hỏi lại: tạm dừng tự tải lại sổ (còn dòng tích thì phần việc làm với dòng tự báo).
  ctx.busyChecks.push(() => Boolean(drawer) || !confirmEl.hidden || Boolean(root.querySelector?.('.fee-own-input')));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !confirmEl.hidden || drawerEl.contains(event.target)) return;
    if (drawer) closeDrawer();
  });
  // Danh mục dùng tên cho cột riêng và ô chọn loại; đọc lỗi thì cột hiện "Loại #id" và khung báo lỗi, sổ vẫn dùng được.
  api.loadFeeTypes().then(list => { ctx.feeTypes = list; typesError = ''; ctx.redrawWhenFree(); })
    .catch(() => { typesError = 'Không đọc được danh mục phụ phí. Tải lại trang.'; });
};
;
/* Sổ khách V7 bản live — chữ và thứ tự của menu cột phụ phí (so-khach-v7-cot-phi-ui.js dùng). Hàm thuần: nhận số đã tính,
 * trả HTML đã thoát; không đọc ctx hay DOM.
 * Cột chung (COT-PHU-PHI-02): "Cột X · áp dụng cho mọi sổ" — dời, ẩn ở mọi sổ. Cột riêng của sổ (COT-PHU-PHI-03, sau bộ chung):
 * "Cột X · chỉ sổ này" — dời trong các cột riêng, Dùng cho mọi sổ, Bỏ khỏi sổ này. "+ Cột phí" thêm cột cho sổ đang mở. */
globalThis.SoKhachV7ColMenu = (() => {
  'use strict';
  // Dời một cột qua cột đang hiện kế bên trong cùng nhóm (tháng khóa ẩn cột trống: dời qua cột trống không thấy gì đổi).
  // list: cả nhóm theo thứ tự; shown: phần đang hiện của nhóm. null ở hai đầu.
  function moved(list, shown, id, step) {
    const at = shown.indexOf(id), near = shown[at + step];
    if (at < 0 || near === undefined) return null;
    const next = list.filter(other => other !== id);
    next.splice(next.indexOf(near) + (step > 0 ? 1 : 0), 0, id);
    return next;
  }
  const item = (escape, act, label, { disabled = false, note = '', typeId = '' } = {}) =>
    `<button type="button" role="menuitem" class="fee-col-item" data-act="${act}"${typeId === '' ? '' : ` data-fee-type="${typeId}"`}`
    + `${disabled ? ' disabled' : ''}><span>${label}</span>${note ? `<small>${escape(note)}</small>` : ''}</button>`;
  const footer = admin => `<p class="fee-col-pop-foot">${admin
    ? '<a href="/loai-phu-phi.html">Loại mới, đổi tên, chi hộ: Quản trị › Loại phụ phí</a>'
    : 'Loại mới, đổi tên, chi hộ: nhờ quản lý sửa ở Quản trị › Loại phụ phí.'}</p>`;
  const sumNote = (sum, money) => sum === undefined ? 'Tháng này cột trống' : `Tháng này ${money(sum)} → cột Khác`;

  // Menu một cột. book: cột riêng của sổ; at/count: chỗ của cột trong nhóm đang hiện; sum: tiền loại đó tháng đang xem.
  // ocean: cột Cước tàu (COT-CUOC-TAU-01) chỉ làm cột riêng của một sổ, luôn đứng ngay sau Đơn giá: không có mục dời hay Dùng cho mọi sổ.
  function column({ escape, money, name, book, at, count, sum, admin, ocean = false }) {
    const label = escape(name);
    return `<p class="fee-col-pop-head">Cột <b>${label}</b> · ${book ? 'chỉ sổ này' : 'áp dụng cho mọi sổ'}</p>`
      + (ocean ? '' : item(escape, 'left', '← Dời sang trái', { disabled: at <= 0 })
        + item(escape, 'right', 'Dời sang phải →', { disabled: at < 0 || at >= count - 1 })
        + '<div class="fee-col-pop-sep" role="separator"></div>')
      + (book
        ? (ocean ? '' : item(escape, 'share', 'Dùng cho mọi sổ', { note: 'Thêm vào bộ cột chung, hiện ở mọi sổ' }))
          + item(escape, 'drop', `Bỏ cột ${label} khỏi sổ này`, { note: sumNote(sum, money) })
        : item(escape, 'hide', `Ẩn cột ${label}`, { note: sumNote(sum, money) }))
      + footer(admin);
  }
  // Menu "+ Cột phí": loại đang dùng chưa có cột ở sổ này, loại có tiền trong tháng đang xem đứng đầu (nhiều tiền trước).
  function add({ escape, money, types, admin }) {
    const list = [...types].sort((a, b) => (a.sum === undefined) - (b.sum === undefined)
      || (a.sum !== undefined && b.sum !== a.sum ? (b.sum > a.sum ? 1 : -1) : 0) || a.name.localeCompare(b.name, 'vi'));
    const items = list.map(type => item(escape, 'add', escape(type.name),
      { typeId: type.id, note: type.sum !== undefined ? `trong Khác: ${money(type.sum)}`
        : type.ocean ? 'khách tự trả hãng tàu, trừ khỏi tiền; kèm cột Nội địa, DV hải quan' : 'tháng này chưa có' })).join('');
    return '<p class="fee-col-pop-head">Thêm cột cho sổ này<small>Muốn có ở mọi sổ: thêm rồi bấm tên cột › Dùng cho mọi sổ.</small></p>'
      + (items ? `<div class="fee-col-grid">${items}</div>` : '<p class="fee-col-pop-empty">Mọi loại đang dùng đã có cột.</p>') + footer(admin);
  }
  return { moved, column, add };
})();
if (typeof module !== 'undefined') module.exports = globalThis.SoKhachV7ColMenu;
;
/* Sổ khách V7 bản live — cột phụ phí: bộ chung mọi sổ (COT-PHU-PHI-02) rồi cột riêng của sổ (COT-PHU-PHI-03), spec
 * specs/v7-cot-phu-phi-chung.md. Tên cột phí trên tiêu đề là nút mở menu (chữ ở so-khach-v7-cot-phi-menu.js): cột chung dời, ẩn
 * ở mọi sổ (gửi bộ đang thấy và bộ mới; máy chủ đang có bộ khác thì FEE_COLUMNS_CHANGED, sổ tải bộ mới); cột riêng dời, bỏ chỉ ở
 * sổ này (lệnh sổ có version, ghi Lịch sử sổ) hay Dùng cho mọi sổ. "+ Cột phí" thêm cột cho sổ đang mở. Xong thì thông báo có
 * Hoàn tác, cột vừa đổi sáng lên tới khi thông báo tắt. Ẩn hay bỏ cột không xóa khoản nào: tiền loại đó cộng vào cột Khác.
 * Danh mục (loại mới, đổi tên, chi hộ, ngừng dùng) ở Quản trị › Loại phụ phí. Hợp đồng ctx: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).cols = ctx => {
  'use strict';
  const { root, model, api, escape, monthKey } = ctx;
  const menus = window.SoKhachV7ColMenu;
  let pop = null;        // menu đang mở: { el, kind: 'col' | 'add', typeId }
  let sending = false;
  let flash = null;      // mã loại vừa đổi, hoặc 'other' khi vừa ẩn/bỏ cột (tiền sang cột Khác)
  let focusTarget = null; // chọn nút nhận focus sau khi sổ vẽ lại (refocus)
  const isAdmin = () => document.documentElement?.dataset?.role !== 'user';
  const money = value => `${model.formatVnd(value)} đ`;
  const bookIds = () => [...ctx.bookFeeIds];
  const sharedIds = () => ctx.feeColumnIds.filter(id => !ctx.bookFeeIds.includes(id));
  const name = id => ctx.feeTypeName(id);

  // Tổng từng loại của tháng đang xem (chuyến tính tiền và dòng sổ gốc), để menu nói trước tiền nào đi đâu.
  function monthSums() {
    const data = ctx.snapshot;
    if (!data) return new Map();
    const key = ctx.shownMonthKey(data);
    const lists = [...(data.trips ?? []).filter(row => !row.deleted && row.status === 'confirmed' && monthKey(row.month) === key),
      ...(data.legacy_rows ?? []).filter(row => row.kind !== 'receipt' && !row.current?.deleted && monthKey(row.current?.month ?? row.month) === key)]
      .map(row => row.fee_lines ?? []);
    const ids = [...new Set(lists.flat().map(line => Number(line.fee_type_id)))];
    const own = model.feeColumnTotals(lists, ids).own;
    return new Map(ids.map((id, index) => [id, own[index]]).filter(([, sum]) => sum !== null));
  }
  const groupOf = id => ctx.bookFeeIds.includes(id) ? bookIds() : sharedIds();
  // Cột Cước tàu luôn đứng ngay sau Đơn giá (COT-CUOC-TAU-01) nên không tính vào hàng cột dời được.
  const shownIn = list => ctx.shownFeeIds.filter(id => id !== ctx.oceanId && list.includes(id));
  function columnMenu(id) {
    const shown = shownIn(groupOf(id));
    return menus.column({ escape, money, name: name(id), book: ctx.bookFeeIds.includes(id), at: shown.indexOf(id), ocean: id === ctx.oceanId,
      count: shown.length, sum: monthSums().get(id), admin: isAdmin() });
  }
  function addMenu() {
    const sums = monthSums(), have = new Set(ctx.feeColumnIds);
    const types = (ctx.feeTypes ?? []).filter(type => type.active && (!type.system_key || type.system_key === 'ocean') && !have.has(Number(type.id)))
      .map(type => ({ id: Number(type.id), name: String(type.name), sum: sums.get(Number(type.id)), ocean: type.system_key === 'ocean' }));
    return menus.add({ escape, money, types, admin: isAdmin() });
  }

  // ---- Menu nổi (ngoài #app: sổ vẽ lại #app không làm mất menu) ----
  const opener = () => !pop ? null : root.querySelector(pop.kind === 'add' ? '.fee-col-add' : columnButton(pop.typeId));
  const items = () => [...pop?.el.querySelectorAll('.fee-col-item:not([disabled]), .fee-col-pop-foot a') ?? []];
  function place() {
    const button = opener();
    if (!button) { close(false); return; }
    button.setAttribute('aria-expanded', 'true');
    const box = button.getBoundingClientRect(), width = pop.el.offsetWidth, height = pop.el.offsetHeight;
    pop.el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
    pop.el.style.top = `${box.bottom + 4 + height > window.innerHeight - 8 ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
  }
  function open(kind, typeId) {
    close(false);
    const el = document.createElement('div');
    el.className = `fee-col-pop${kind === 'add' ? ' is-add' : ''}`;
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', kind === 'add' ? 'Thêm cột phụ phí cho sổ này' : `Cột ${name(typeId)}`);
    el.innerHTML = kind === 'add' ? addMenu() : columnMenu(typeId);
    document.body.append(el);
    pop = { el, kind, typeId };
    el.addEventListener('click', choose);
    el.addEventListener('keydown', keys);
    place();
    items()[0]?.focus();
  }
  function close(refocus = true) {
    if (!pop) return;
    const button = opener();
    pop.el.remove();
    pop = null;
    button?.setAttribute('aria-expanded', 'false');
    if (refocus) button?.focus();
  }
  function keys(event) {
    const list = items(), at = list.indexOf(document.activeElement);
    const go = index => { event.preventDefault(); list[(index + list.length) % list.length]?.focus(); };
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === 'Tab') close(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') go(at + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') go(at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(list.length - 1);
  }
  const notShown = id => ctx.shownFeeIds.includes(id) ? ''
    : ` Tháng đang xem không có khoản loại này nên cột chưa hiện.`;
  function choose(event) {
    const button = event.target.closest('.fee-col-item');
    if (!button || button.disabled) return;
    const id = pop.typeId, act = button.dataset.act, shared = sharedIds(), book = bookIds();
    close();
    if (act === 'add') {
      const added = Number(button.dataset.feeType);
      change(bookStep([...book, added], book), added, sum => `Đã thêm cột ${name(added)} cho sổ này${sum === undefined
        ? '.' + notShown(added) : `: ${money(sum)} tách khỏi cột Khác.`}`, added, columnButton(added));
    } else if (act === 'hide' || act === 'drop') {
      const step = act === 'hide' ? sharedStep(shared.filter(other => other !== id), shared) : bookStep(book.filter(other => other !== id), book);
      change(step, 'other', sum => `Đã ${act === 'hide' ? `ẩn cột ${name(id)} ở mọi sổ` : `bỏ cột ${name(id)} khỏi sổ này`}.${sum === undefined
        ? '' : ` ${money(sum)} của ${name(id)} nay nằm trong cột Khác.`}`, id, '.fee-col-add');
    } else if (act === 'share') {
      // Dùng cho mọi sổ: cột vào cuối bộ chung (máy chủ thôi đọc nó là cột riêng). Hoàn tác: trả bộ chung rồi trả cột riêng.
      const step = { run: () => sendShared([...shared, id]), undo: async () => await sendShared(shared) && await sendBook(book) };
      change(step, id, () => `Đã dùng cột ${name(id)} cho mọi sổ.${notShown(id)}`, id, columnButton(id));
    } else {
      const inBook = book.includes(id), list = inBook ? book : shared;
      const next = menus.moved(list, shownIn(list), id, act === 'left' ? -1 : 1);
      const where = inBook ? 'ở sổ này' : 'ở mọi sổ';
      if (next) change(inBook ? bookStep(next, book) : sharedStep(next, shared), id,
        () => `Đã dời cột ${name(id)} sang ${act === 'left' ? 'trái' : 'phải'} ${where}.`, id, columnButton(id));
    }
  }
  const columnButton = id => `.fee-col-menu[data-fee-type="${id}"]`;
  // Sổ vẽ lại sau khi lưu nên nút vừa bấm mất: đưa focus về nút tiêu đề của cột vừa đổi (ẩn/bỏ cột thì nút + Cột phí), chỉ khi
  // focus đang không ở đâu (người dùng chưa bấm sang chỗ khác). Giữ tới khi đóng thông báo hay bấm chuột, vì sổ có thể vẽ lại hai lần.
  function refocus() {
    const now = document.activeElement;
    if (!focusTarget || (now && now !== document.body && now.isConnected)) return;
    (root.querySelector(focusTarget) ?? root.querySelector('.fee-col-add'))?.focus();
  }

  // ---- Gửi lệnh, Hoàn tác, làm sáng cột vừa đổi ----
  // Lỗi đã hiện ở thông báo (api); bộ chung đã đổi ở nơi khác thì tải lại sổ để thấy bộ mới. Trả true khi đã lưu.
  const reloadIfChanged = error => error === 'FEE_COLUMNS_CHANGED' ? api.read({ paint: true }).catch(() => {}) : null;
  async function sendShared(next) {
    const reply = await api.submitCatalog('feeColumns', { expected_fee_type_ids: sharedIds(), fee_type_ids: next });
    if (reply.status === 'error') await reloadIfChanged(reply.result?.error);
    return reply.status === 'saved';
  }
  async function sendBook(next) {
    const reply = await api.submit('bookFeeColumns', { fee_type_ids: next });
    const outcome = api.lastOutcome();
    if (outcome?.status === 'error') await reloadIfChanged(reply?.error ?? outcome.result?.error);
    return outcome?.status === 'saved';
  }
  const sharedStep = (next, before) => ({ run: () => sendShared(next), undo: () => sendShared(before) });
  const bookStep = (next, before) => ({ run: () => sendBook(next), undo: () => sendBook(before) });
  async function guarded(run) {
    if (sending) return false;
    sending = true;
    try { return await run(); } catch (error) { ctx.showNotice(error.message); return false; } finally { sending = false; }
  }
  async function change(step, lit, text, sumOf, target) {
    const sum = monthSums().get(sumOf);
    if (!await guarded(step.run)) return;
    light(lit);
    focusTarget = target;
    refocus();
    window.CongNoThongBao?.show(text(sum), { kind: 'ok', onHide: unlight, action: { label: 'Hoàn tác', run: async () => {
      if (!await guarded(step.undo)) return;
      focusTarget = target;
      refocus();
      window.CongNoThongBao?.show('Đã hoàn tác.', { kind: 'ok' });
    } } });
  }
  const litCells = () => {
    if (flash === null) return [];
    if (flash !== 'other') return [...root.querySelectorAll(`td.fee[data-fee-type="${flash}"]`),
      ...[...root.querySelectorAll(columnButton(flash))].map(button => button.closest('th'))];
    return [...root.querySelectorAll('td.fee-other'), ...[...root.querySelectorAll('th.fee-h')].filter(th => !th.querySelector('.fee-col-menu'))];
  };
  function light(lit) {
    unlight();
    flash = lit;
    const cells = litCells();
    for (const cell of cells) cell?.classList.add('fee-col-lit');
    // Bảng rộng hơn khung thì cuộn ngang tới cột vừa đổi (hai khung tiêu đề và thân cuộn theo nhau).
    const head = cells.find(cell => cell?.tagName === 'TH'), box = head?.closest('.trip-head-scroll');
    if (box && (head.offsetLeft < box.scrollLeft || head.offsetLeft + head.offsetWidth > box.scrollLeft + box.clientWidth)) {
      const left = Math.max(0, head.offsetLeft - (box.clientWidth - head.offsetWidth) / 2);
      box.scrollLeft = left;
      const body = box.parentElement?.querySelector('.trip-body-scroll');
      if (body) body.scrollLeft = left;
    }
  }
  function unlight() {
    for (const cell of root.querySelectorAll('.fee-col-lit')) cell.classList.remove('fee-col-lit');
    flash = null;
    focusTarget = null;
  }

  // ---- Gắn vào sổ ----
  // Nút "+ Cột phí" trên thanh bảng chuyến của bảng sổ (bảng chi tiết không có cột riêng nên không có nút).
  ctx.feeColumnAdd = () => '<button type="button" class="fee-col-add" aria-haspopup="menu" aria-expanded="false" '
    + 'title="Thêm cột phụ phí cho sổ này">+ Cột phí</button>';
  ctx.colsAfterRender = () => {
    if (flash !== null) for (const cell of litCells()) cell?.classList.add('fee-col-lit');
    if (pop) place();
    refocus();
  };
  ctx.busyChecks.push(() => Boolean(pop) || sending);
  root.addEventListener('click', event => {
    const head = event.target.closest('.fee-col-menu'), add = event.target.closest('.fee-col-add');
    if (!head && !add) return;
    const same = pop && (add ? pop.kind === 'add' : pop.kind === 'col' && pop.typeId === Number(head.dataset.feeType));
    if (same) close(); else open(add ? 'add' : 'col', add ? null : Number(head.dataset.feeType));
  });
  document.addEventListener('pointerdown', event => {
    focusTarget = null;
    if (pop && !pop.el.contains(event.target) && !event.target.closest?.('.fee-col-menu, .fee-col-add')) close(false);
  }, true);
  // Cuộn (người cuộn, hay sổ vẽ lại tự đặt lại chỗ cuộn của bảng): menu đi theo nút; nút ra khỏi màn thì đóng.
  window.addEventListener?.('scroll', event => {
    if (!pop || pop.el.contains(event.target)) return;
    const box = opener()?.getBoundingClientRect();
    if (!box || box.bottom < 0 || box.top > window.innerHeight || box.right < 0 || box.left > window.innerWidth) close(false);
    else place();
  }, true);
  window.addEventListener?.('resize', () => close(false));
};
;
/* Sổ khách V7 bản live — chọn vùng ô và chép như Sheet (CHEP-O-01, specs/v7-chep-vung-o.md).
 * Bảng chuyến (table.trip-list): kéo chuột qua các ô, hoặc Shift+bấm, Shift+mũi tên để chọn một vùng chữ nhật; Ctrl+C chép vùng
 * (không có vùng thì chép ô đang đứng) thành chữ cách bằng Tab, mỗi hàng một dòng: dán vào Google Sheet hay Excel ra đúng ô.
 * Chỉ đọc chữ đang hiện, không gửi lệnh. Số tiền chép liền không dấu chấm (Sheet nào cũng đọc ra số); "–", "chưa có giá" chép
 * thành ô trống; Tuyến tách hai cột nơi đi, nơi đến như Sheet; chữ nhỏ (theo bảng, KHÁC…), nút và ô tick không chép. */
(window.SoKhachV7LiveParts ??= {}).copy = ctx => {
  'use strict';
  const { root, showNotice } = ctx;
  let range = null;      // { table, a: [hàng, cột], b: [hàng, cột] }; hàng tính trong rowsOf(table), cột là cellIndex
  let drag = null;       // đang giữ chuột trái: { table, at } ô bắt đầu
  let swallowClick = false;
  const EDGES = ['range-top', 'range-bottom', 'range-left', 'range-right'];

  // Hàng có ô trải nhiều cột (dòng hỏi, dòng "vừa chuyển") không phải hàng chuyến: không chọn, không chép.
  const rowsOf = table => [...table.tBodies].flatMap(body => [...body.rows]).filter(row => !row.querySelector(':scope > td[colspan]'));
  const cellOf = target => {
    const td = target?.closest?.('td');
    const table = td?.closest('table');
    return td && table?.matches('table.trip-list') && root.contains(table) && !td.hasAttribute('colspan') ? td : null;
  };
  const posOf = td => {
    const table = td.closest('table');
    const row = rowsOf(table).indexOf(td.parentElement);
    return row < 0 ? null : { table, at: [row, td.cellIndex] };
  };
  const live = () => range && range.table.isConnected ? range : null;
  const bounds = ({ a, b }) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];

  function paint() {
    root.querySelectorAll('td.cell-range').forEach(td => td.classList.remove('cell-range', ...EDGES));
    const now = live();
    if (!now) return;
    const [top, bottom, left, right] = bounds(now);
    rowsOf(now.table).slice(top, bottom + 1).forEach((row, index) => {
      for (let col = left; col <= Math.min(right, row.cells.length - 1); col++) {
        const td = row.cells[col];
        td.classList.add('cell-range');
        if (index === 0) td.classList.add('range-top');
        if (index === bottom - top) td.classList.add('range-bottom');
        if (col === left) td.classList.add('range-left');
        if (col === right) td.classList.add('range-right');
      }
    });
  }
  const clear = () => { if (range) { range = null; paint(); } };
  const setRange = (table, a, b) => { range = { table, a, b }; paint(); };

  // Chữ chép của một ô: bỏ nút, ô nhập, chữ nhỏ, chữ ẩn; số tiền "85.000.000" → "85000000".
  function clean(el) {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('input,select,textarea,small,.fee-plus,.fee-dash,.cell-error,[aria-hidden="true"],button:not(.row-tag)').forEach(item => item.remove());
    const text = copy.textContent.replace(/\s+/g, ' ').trim();
    if (['–', '-', 'chưa có giá'].includes(text)) return '';
    return /^-?\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, '') : text;
  }
  function cellTexts(td) {
    if (td.matches('.route-cell')) {
      const parts = [...(td.querySelector('.route-in') ?? td).children].filter(item => !item.matches('.route-arrow'));
      if (parts.length === 2) return parts.map(clean);
    }
    return [clean(td)];
  }
  function textOf(table, [top, bottom, left, right]) {
    return rowsOf(table).slice(top, bottom + 1)
      .map(row => [...row.cells].slice(left, right + 1).flatMap(cellTexts).join('\t')).join('\n');
  }

  // ---- Chuột ----
  document.addEventListener('mousedown', event => {
    const td = event.button === 0 ? cellOf(event.target) : null;
    if (!td || event.target.closest('input,select,textarea,button,a')) { if (!event.shiftKey || !td) clear(); return; }
    const pos = posOf(td);
    if (!pos) { clear(); return; }
    if (event.shiftKey) {
      // Shift+bấm: mở rộng từ ô đầu vùng (hoặc ô đang đứng) tới ô bấm; không mở ô sửa, không bôi chữ.
      const now = live(), here = cellOf(document.activeElement), stand = here && posOf(here);
      const from = now?.table === pos.table ? now.a : stand?.table === pos.table ? stand.at : null;
      if (from) {
        event.preventDefault();
        swallowClick = true;
        setRange(pos.table, from, pos.at);
        return;
      }
    }
    clear();
    drag = pos;
  });
  root.addEventListener('mouseover', event => {
    if (!drag) return;
    if (!(event.buttons & 1)) { drag = null; return; }
    const td = cellOf(event.target);
    const pos = td && posOf(td);
    if (!pos || pos.table !== drag.table) return;
    const same = pos.at[0] === drag.at[0] && pos.at[1] === drag.at[1];
    if (same && !live()) return;
    drag.table.classList.add('range-dragging');
    window.getSelection?.()?.removeAllRanges();
    setRange(drag.table, drag.at, pos.at);
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    drag.table.classList.remove('range-dragging');
    const now = live();
    // Kéo rồi quay về đúng ô đầu: như bấm một ô, không giữ vùng.
    if (now && now.a[0] === now.b[0] && now.a[1] === now.b[1]) clear();
    drag = null;
  });
  // Shift+bấm đã chọn vùng: chặn lần bấm đó ở pha capture để ô không mở ô sửa (các phần khác nghe ở pha bubble).
  root.addEventListener('click', event => {
    if (!swallowClick) return;
    swallowClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  // ---- Bàn phím: Shift+mũi tên mở rộng vùng, Esc bỏ vùng ----
  const STEP = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  root.addEventListener('keydown', event => {
    if (event.target.matches?.('input:not([type="checkbox"]),select,textarea')) return;
    if (event.key === 'Escape' && live()) { event.preventDefault(); clear(); return; }
    if (!STEP[event.key] || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    const here = cellOf(event.target);
    const pos = here && posOf(here);
    if (!pos) return;
    const now = live()?.table === pos.table ? live() : { table: pos.table, a: pos.at, b: pos.at };
    const rows = rowsOf(pos.table);
    const row = Math.max(0, Math.min(rows.length - 1, now.b[0] + STEP[event.key][0]));
    const col = Math.max(0, Math.min(rows[row].cells.length - 1, now.b[1] + STEP[event.key][1]));
    event.preventDefault();
    setRange(pos.table, now.a, [row, col]);
    rows[row].cells[col]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  // ---- Ctrl+C ----
  document.addEventListener('copy', event => {
    if (event.target.matches?.('input,select,textarea')) return;   // đang gõ trong ô: chép chữ đã bôi như thường
    const now = live();
    let text;
    if (now) text = textOf(now.table, bounds(now));
    else {
      const td = cellOf(document.activeElement);
      const pos = td && posOf(td);
      if (!pos || !window.getSelection?.()?.isCollapsed) return;   // có chữ đang bôi ngoài vùng: để trình duyệt chép
      text = textOf(pos.table, [pos.at[0], pos.at[0], pos.at[1], pos.at[1]]);
    }
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
    const lines = text.split('\n'), cols = lines[0].split('\t').length;   // Tuyến chép thành hai cột
    showNotice(lines.length * cols > 1 ? `Đã chép ${lines.length} hàng × ${cols} cột. Dán vào Sheet bằng Ctrl+V.` : 'Đã chép 1 ô.');
  });
};
;
/* PRESENCE-01: ai đang online, đang ở đâu, ô đang chọn (mức 1), mũi tên chuột người khác (mức 2) — specs/v7-ai-dang-online.md.
 * Dùng chung cho mọi trang V7 có .topbar. Báo vị trí qua POST /api/v7/presence, nhận danh sách qua SSE
 * /api/v7/presence/stream; mất SSE thì hỏi định kỳ. Chỉ là chỉ báo: lỗi mạng không ảnh hưởng sổ.
 * MOT-DUONG-01: cả trình duyệt chỉ một luồng SSE: một tab đang hiện giữ luồng, chuyển gói cho các tab khác (BroadcastChannel). */
(() => {
  'use strict';
  const COLORS = ['#c2410c', '#15803d', '#7c3aed', '#0e7490', '#be185d', '#a16207', '#1d4ed8', '#4b5563'];
  const HEARTBEAT = 10000, POLL = 2000, RETRY_STREAM = 30000, LOST_AFTER = 30000, DEBOUNCE = 150, MOVE_GAP = 200;
  const HIDE_KEY = 'presence-hide-pointers';
  const LINE = 'v7-presence-line';   // MOT-DUONG-01: tên khóa (Web Locks) và kênh (BroadcastChannel) của luồng dùng chung
  const PAGE_NAMES = { dashboard: 'Tổng quan', 'cong-no-theo-thang': 'Công nợ theo tháng', 'sheet-queue': 'Chuyến từ Sheet', 'viec-can-lam': 'Việc cần làm', 'doi-no': 'Đòi nợ', 'bang-thu': 'Bảng thu', 'zalo-chat': 'Chat Zalo', 'may-chay': 'Máy chạy', 'thong-tin-cty': 'Thông tin cty', 'nguoi-dung': 'Người dùng', 'lich-su-ghi-so': 'Lịch sử ghi sổ', 'chua-gia': 'Chưa giá' };
  const BOOK_LINK = /so-khach-v7-live\.html\?customer=([1-9][0-9]*)/;
  const { esc } = CongNoFormat;

  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

  // Mã giữ trong `storage`: sessionStorage là mã tab, localStorage là mã trình duyệt (chung mọi tab).
  function savedId(storage, key) {
    const saved = storage.getItem(key);
    if (saved && /^[a-f0-9]{24}$/.test(saved)) return saved;
    const id = fresh();
    storage.setItem(key, id);
    return id;
  }

  function tabId() {
    try { return savedId(sessionStorage, 'presence-tab'); } catch { return fresh(); }
  }

  // Trình duyệt chia được một luồng cho mọi tab (Web Locks, BroadcastChannel, localStorage); không thì mỗi tab một luồng như trước.
  function browserId() {
    if (typeof EventSource !== 'function' || typeof BroadcastChannel !== 'function' || typeof navigator === 'undefined'
      || typeof navigator.locks?.request !== 'function') return null;
    try { return savedId(localStorage, 'presence-browser'); } catch { return null; }
  }

  function monthText(month) { return month ? `tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}` : ''; }

  // options: page, customerId?, position() -> {month, cell}, decorate(people)?, onJump(person)?,
  // pointer() -> {row, col, fx, fy} | null và locate(anchor) -> ô (mức 2, chỉ sổ khách),
  // toggleHost? — chỗ đặt nút Ẩn/Hiện con trỏ (mặc định thanh trên; sổ khách đặt ở dải dưới đầu sổ, SO-GON-04).
  function start(options) {
    const topbar = document.querySelector('.topbar');
    if (!topbar || typeof fetch !== 'function') return null;
    const tab = tabId();
    const browser = browserId();
    const channel = browser ? new BroadcastChannel(LINE) : null;
    const names = new Map();
    let people = [], lastOk = Date.now(), lost = false, stream = null, polling = null, pending = null, namesAsked = false;
    let avatarsKey = '', lastMove = 0, moveTimer = null, hidePointers = false;
    try { hidePointers = localStorage.getItem(HIDE_KEY) === '1'; } catch { /* trình duyệt chặn lưu: mặc định hiện */ }
    const bar = document.createElement('div');
    bar.className = 'presence';
    bar.setAttribute('aria-label', 'Người đang mở web');
    topbar.append(bar);
    const pointers = options.pointer ? document.createElement('div') : null;
    const toggle = options.pointer ? document.createElement('button') : null;
    if (pointers) {
      pointers.className = 'presence-pointers';
      pointers.setAttribute('aria-hidden', 'true');
      document.body.append(pointers);
      toggle.type = 'button';
      toggle.className = 'presence-toggle';
      (options.toggleHost ?? topbar).append(toggle);
    }

    const sameBook = person => options.customerId != null && person.page === 'so-khach' && person.customer_id === options.customerId;
    const where = person => {
      if (person.page !== 'so-khach') return `đang ở ${PAGE_NAMES[person.page] ?? 'trang khác'}`;
      const book = sameBook(person) ? 'sổ này' : `sổ ${names.get(person.customer_id) ?? `khách #${person.customer_id}`}`;
      return `đang mở ${book}${person.month ? `, ${monthText(person.month)}` : ''}${person.cell?.editing ? ' · đang sửa' : ''}`;
    };

    async function loadNames() {
      if (namesAsked) return;
      namesAsked = true;
      try {
        const data = await CongNoNet.customers();
        for (const row of data?.customers ?? []) names.set(row.id, row.name);
        render();
      } catch { /* thiếu tên thì hiện mã sổ */ }
    }

    function render() {
      lost = Date.now() - lastOk > LOST_AFTER;
      bar.classList.toggle('presence-off', lost);
      if (people.some(person => person.page === 'so-khach' && !sameBook(person))) loadNames();
      const sorted = [...people].sort((a, b) => sameBook(b) - sameBook(a));
      // Con trỏ đổi 5 lần/giây; chỉ vẽ lại vòng tròn khi thông tin trên đó đổi, để chú thích đang mở không chớp.
      const key = JSON.stringify([lost, hidePointers, [...names], sorted.map(person => [person.id, person.name, person.color, person.page, person.customer_id, person.month, Boolean(person.cell?.editing)])]);
      if (key === avatarsKey) { decorate(); return; }
      avatarsKey = key;
      if (toggle) {
        toggle.textContent = hidePointers ? 'Hiện con trỏ' : 'Ẩn con trỏ';
        toggle.title = hidePointers ? 'Hiện mũi tên chuột của người khác' : 'Ẩn mũi tên chuột của người khác (vẫn thấy ô họ đang chọn)';
        toggle.setAttribute('aria-pressed', String(hidePointers));
      }
      bar.innerHTML = (lost ? '<span class="presence-lost">Không thấy được người khác</span>' : '') + sorted.map(person => {
        const text = `${person.name} · ${where(person)}`;
        return `<button type="button" class="presence-avatar${sameBook(person) ? '' : ' away'}" data-person="${esc(person.id)}" style="--pc:${COLORS[person.color % COLORS.length]}" aria-label="${esc(text)}">${esc(person.name.slice(0, 1).toUpperCase())}<span class="presence-tip" aria-hidden="true">${esc(text)}</span></button>`;
      }).join('') + (sorted.length > 3 ? `<span class="presence-more" title="${esc(sorted.slice(3).map(person => person.name).join(', '))}">+${sorted.length - 3}</span>` : '');
      decorate();
    }

    const observer = new MutationObserver(() => requestAnimationFrame(decorate));
    function decorate() {
      observer.disconnect();
      try {
        const shown = lost ? [] : people;
        for (const node of document.querySelectorAll('.presence-dots')) node.remove();
        // Mọi chỗ trỏ tới một sổ khách: liên kết mở sổ, hàng khách trên Tổng quan (data-khach).
        for (const link of document.querySelectorAll('a[href*="so-khach-v7-live.html?customer="],[data-khach]')) {
          if (link.closest('.topbar,.presence')) continue;
          const id = Number(link.dataset.khach ?? link.getAttribute('href').match(BOOK_LINK)?.[1]);
          const here = shown.filter(person => person.page === 'so-khach' && person.customer_id === id);
          if (!here.length) continue;
          const dots = document.createElement('span');
          dots.className = 'presence-dots';
          dots.innerHTML = here.map(person => `<span class="presence-dot" style="--pc:${COLORS[person.color % COLORS.length]}" title="${esc(person.name)} đang mở sổ này" role="img" aria-label="${esc(person.name)} đang mở sổ này"></span>`).join('');
          (link.querySelector('.nm') ?? link).append(dots);
        }
        options.decorate?.(shown.filter(sameBook), COLORS);
        drawPointers();
      } finally {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    }

    // Mũi tên neo theo ô (dòng + cột + phần nghìn trong ô), nên đúng chỗ dù hai máy khác cỡ màn hình, zoom hay cuộn.
    function drawPointers() {
      if (!pointers) return;
      const keep = new Map([...pointers.children].map(node => [node.dataset.id, node]));
      const shown = lost || hidePointers ? [] : people.filter(person => sameBook(person) && person.pointer);
      for (const person of shown) {
        const cell = options.locate(person.pointer);
        const box = cell?.getBoundingClientRect();
        if (!box || !box.width) continue;
        let node = keep.get(person.id);
        keep.delete(person.id);
        if (!node) {
          node = document.createElement('div');
          node.className = 'presence-pointer';
          node.dataset.id = person.id;
          const color = COLORS[person.color % COLORS.length];
          node.style.setProperty('--pc', color);
          node.innerHTML = `<svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1l15 11-7 1-3 7z" fill="${color}" stroke="#fff" stroke-width="1.5"/></svg><b>${esc(person.name)}</b>`;
          pointers.append(node);
        }
        node.style.left = `${box.left + scrollX + box.width * person.pointer.fx / 1000}px`;
        node.style.top = `${box.top + scrollY + box.height * person.pointer.fy / 1000}px`;
      }
      for (const node of keep.values()) node.remove();
    }

    function update(list) {
      lastOk = Date.now();
      if (Array.isArray(list)) people = list.filter(person => person && typeof person.name === 'string' && Number.isInteger(person.color));
      render();
    }

    function body(page = options.page) {
      const position = page ? (options.position?.() ?? {}) : {};
      return JSON.stringify({ tab, ...(browser ? { browser } : {}), page, customer_id: page ? options.customerId ?? null : null,
        month: position.month ?? null, cell: position.cell ?? null,
        pointer: page && !document.hidden ? options.pointer?.() ?? null : null });
    }

    async function send() {
      try {
        const response = await fetch('/api/v7/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() });
        if (response.ok) update((await response.json()).people);
      } catch { /* mất mạng: nhịp sau gửi lại */ }
    }

    function report() {
      clearTimeout(pending);
      pending = setTimeout(send, DEBOUNCE);
    }

    // Chuột di: gửi ngay nhưng tối đa 5 lần/giây; lần cuối luôn được gửi.
    function move() {
      clearTimeout(moveTimer);
      const wait = lastMove + MOVE_GAP - Date.now();
      if (wait > 0) { moveTimer = setTimeout(move, wait); return; }
      lastMove = Date.now();
      clearTimeout(pending);
      send();
    }

    function poll(on) {
      if (on && !polling) polling = setInterval(send, POLL);
      if (!on && polling) { clearInterval(polling); polling = null; }
    }

    // Gói presence: luồng riêng của tab {people}, luồng chung của trình duyệt {tabs: {mã tab: people}} (MOT-DUONG-01).
    function onPresence(data) {
      if (!data || typeof data !== 'object') return;
      if (!data.tabs) update(data.people);
      else if (Object.hasOwn(data.tabs, tab)) update(data.tabs[tab]);
    }

    // SO-DOI-TUC-THI-01: máy chủ báo sổ vừa đổi (customers: mã sổ, null = mọi sổ). Trang nào cần thì nghe 'v7:books-changed'.
    function onBooks(customers) {
      if (customers !== null && !Array.isArray(customers)) return;
      window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers } }));
    }

    // Cổng 8445 là HTTP/1.0: mỗi luồng SSE chiếm hẳn một kết nối, mà Chrome chỉ mở 6 kết nối tới một địa chỉ. Đủ 6 tab mở web
    // (kể cả tab nền) là mọi yêu cầu khác của mọi tab phải chờ một luồng đóng (tới 10 phút): 3/12/2026 Báo cáo tháng đứng ở
    // "Đang xem máy giữ…" dù máy chủ trả trong 0,4 giây. Nên cả trình duyệt chỉ một luồng (MOT-DUONG-01): tab đang hiện xin
    // khóa LINE; tab giữ khóa mở luồng và chuyển mọi gói qua kênh LINE; tab ẩn trả khóa cho tab đang hiện khác (hoặc thôi
    // xin) và chỉ còn nhịp giữ chỗ 10 giây. Trình duyệt không chia được (browser null) thì mỗi tab đang hiện một luồng.
    let retry = null, leading = null;
    const share = message => { if (leading?.held) channel.postMessage(message); };

    function openStream() {
      clearTimeout(retry);
      retry = null;
      if (stream || document.hidden || (channel && !leading?.held)) return;
      if (typeof EventSource !== 'function') { poll(true); return; }
      const source = new EventSource(`/api/v7/presence/stream?tab=${tab}${browser ? `&browser=${browser}` : ''}`);
      stream = source;
      source.onopen = () => { poll(false); lastOk = Date.now(); share({ kind: 'line', ok: true }); };
      source.addEventListener('presence', event => {
        let data;
        try { data = JSON.parse(event.data); } catch { return; }   // gói hỏng: chờ gói sau
        onPresence(data);
        if (data?.tabs) share({ kind: 'presence', tabs: data.tabs });
      });
      source.addEventListener('books', event => {
        let customers;
        try { customers = JSON.parse(event.data).customers; } catch { return; }
        onBooks(customers);
        share({ kind: 'books', customers });
      });
      source.onerror = () => {
        if (source !== stream || source.readyState !== EventSource.CLOSED) return;   // luồng cũ, hoặc đang tự nối lại
        stream = null;
        poll(true);
        share({ kind: 'line', ok: false });   // các tab khác cũng hỏi định kỳ tới khi luồng mở lại
        retry = setTimeout(openStream, RETRY_STREAM);
      };
    }

    function closeStream() {
      clearTimeout(retry);
      retry = null;
      stream?.close();
      stream = null;
      poll(false);   // tab ẩn chỉ còn nhịp giữ chỗ 10 giây
    }

    function lead() {
      if (document.hidden) return;
      if (!channel) { openStream(); return; }
      if (leading) return;
      const me = { abort: new AbortController(), release: null, held: false };
      leading = me;
      navigator.locks.request(LINE, { signal: me.abort.signal }, () => new Promise(release => {
        if (leading !== me) { release(); return; }   // vừa thôi xin đúng lúc tới lượt
        me.release = release;
        me.held = true;
        openStream();
      })).catch(() => { /* thôi xin trước khi tới lượt (tab ẩn) */ }).finally(() => { if (leading === me) leading = null; });
      channel.postMessage({ kind: 'hello' });   // tab đang giữ luồng báo lại luồng có chạy không
    }

    function stepDown() {
      const me = leading;
      leading = null;
      closeStream();
      me?.abort.abort();   // chưa tới lượt: thôi xin
      me?.release?.();     // đang giữ: trả khóa, tab đang hiện kế tiếp mở luồng
    }

    channel?.addEventListener('message', ({ data }) => {
      if (!data) return;
      if (leading?.held) {
        if (data.kind === 'hello') share({ kind: 'line', ok: stream?.readyState === 1 });
        return;
      }
      if (document.hidden) return;   // tab ẩn không vẽ, không đọc sổ; hiện lại thì trang tự đọc lại
      if (data.kind === 'presence' && data.tabs) onPresence(data);
      else if (data.kind === 'books') onBooks(data.customers);
      else if (data.kind === 'line') {
        poll(!data.ok);
        if (data.ok) lastOk = Date.now();
      }
    });

    bar.addEventListener('click', event => {
      const button = event.target.closest('.presence-avatar');
      const person = button && people.find(item => item.id === button.dataset.person);
      if (person && sameBook(person)) options.onJump?.(person);
    });
    toggle?.addEventListener('click', () => {
      hidePointers = !hidePointers;
      try { localStorage.setItem(HIDE_KEY, hidePointers ? '1' : '0'); } catch { /* không nhớ được cũng không sao */ }
      render();
    });
    if (pointers) {
      let frame = 0;
      const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(drawPointers); };
      addEventListener('scroll', redraw, { capture: true, passive: true });
      addEventListener('resize', redraw);
    }
    document.addEventListener('focusin', report);
    document.addEventListener('focusout', report);
    // Rời tab: mũi tên biến ngay. Quay lại: báo ngay, không đợi nhịp; tab ẩn lâu bị trình duyệt làm chậm hẹn giờ nên đừng coi là mất kết nối.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stepDown();
      else {
        lastOk = Date.now();
        lead();
      }
      send();
    });
    addEventListener('pagehide', () => {
      try { fetch('/api/v7/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body(null), keepalive: true }).catch(() => {}); } catch { /* đóng tab */ }
    });
    setInterval(send, HEARTBEAT);
    setInterval(() => { if ((Date.now() - lastOk > LOST_AFTER) !== lost) render(); }, 5000);
    render();
    send();
    lead();
    return { report, move, people: () => people, sameBook };
  }

  window.Presence = { start, COLORS };
  // Trang không có phần riêng (Tổng quan, ma trận) tự bật qua <body data-presence="…">.
  const page = typeof document !== 'undefined' ? document.body?.dataset.presence : null;
  if (page) start({ page });
})();
;
/* Sổ khách: ô người khác đang chọn/đang sửa, câu báo sổ vừa đổi kèm tên (PRESENCE-01 mức 1), mũi tên chuột (mức 2). */
(() => {
  'use strict';
  window.SoKhachV7LiveParts = window.SoKhachV7LiveParts || {};
  window.SoKhachV7LiveParts.presence = ctx => {
    const { root, customerId, live } = ctx;
    if (!window.Presence) return;

    // Vị trí của mình: khóa dòng (trip:11, legacy:21) + cột theo thứ tự ô, không theo tọa độ màn hình.
    // Chưa bấm ô nào thì vẫn báo tháng đang xem: khác tháng thì không thấy mũi tên của nhau, chú thích vòng tròn nói rõ tháng.
    function position() {
      const active = document.activeElement;
      const inRoot = active && root.contains(active);
      const section = (inRoot && active.closest('section[id^="thang-"]')) || root.querySelector('section[id^="thang-"]');
      const month = section?.id.match(/^thang-(\d{4}-\d{2})/)?.[1] ?? null;
      const td = inRoot ? active.closest('td') : null;
      const row = td && rowKey(td);
      if (!row) return { month, cell: null };
      return { month, cell: { row, col: colKey(td), editing: active !== td && active.matches('input,textarea,select') } };
    }

    // Khóa dòng ổn định từ data-row của bảng sổ (trip-11 → trip:11). Hàng nháp, dòng cộng, phiếu rời không có khóa.
    function rowKey(td) {
      const key = td.closest('tr[data-row]')?.dataset.row?.match(/^([a-z]+)-([0-9]+)$/);
      return key ? `${key[1]}:${key[2]}` : null;
    }

    // Cột kèm chữ `c` (bảng sổ). Bảng chi tiết (g, d) gỡ 11/12/2026; tab chưa tải lại còn gửi g/d thì về ô container.
    const colKey = td => `c${td.cellIndex}`;

    // Mức 2: chuột của mình trên bảng sổ, quy về ô + phần nghìn trong ô.
    let mouse = null;
    const permille = (value, size) => Math.max(0, Math.min(1000, Math.round(value / size * 1000)));
    root.addEventListener('mousemove', event => {
      const td = event.target.closest?.('td');
      const row = td && root.contains(td) && rowKey(td);
      if (!row) {
        if (mouse) { mouse = null; presence?.move(); }
        return;
      }
      const box = td.getBoundingClientRect();
      mouse = { row, col: colKey(td), fx: permille(event.clientX - box.left, box.width), fy: permille(event.clientY - box.top, box.height) };
      presence?.move();
    });
    root.addEventListener('mouseleave', () => { if (mouse) { mouse = null; presence?.move(); } });

    function target(cell) {
      const [kind, id] = cell.row.split(':');
      const key = CSS.escape(`${kind}-${id}`);
      const row = root.querySelector(`tr[data-row="${key}"]`);
      if (!row) return null;
      return row.cells[cell.col[0] === 'c' ? Number(cell.col.slice(1)) : 1] ?? null;
    }

    function decorate(people, colors) {
      for (const node of root.querySelectorAll('.presence-cell,[data-presence]')) {
        node.classList.remove('presence-cell', 'editing');
        node.removeAttribute('data-presence');
        node.style.removeProperty('--pc');
      }
      for (const person of people) {
        const node = person.cell && target(person.cell);
        if (!node || node.dataset.presence) continue;
        const label = person.cell.editing ? `${person.name} đang sửa…` : person.name;
        node.classList.add('presence-cell');
        if (person.cell.editing) node.classList.add('editing');
        node.dataset.presence = label;
        node.style.setProperty('--pc', colors[person.color % colors.length]);
      }
    }

    function onJump(person) {
      const node = person.cell && target(person.cell);
      if (!node) return;
      node.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      node.classList.add('presence-flash');
      setTimeout(() => node.classList.remove('presence-flash'), 1000);
    }

    // Nút Ẩn/Hiện con trỏ ở cạnh "Làm mới" (dải dưới đầu sổ), không ở thanh xanh trên cùng (SO-GON-04, L7).
    const presence = window.Presence.start({ page: 'so-khach', customerId, position, decorate, onJump, pointer: () => mouse, locate: target,
      toggleHost: document.querySelector('#live-controls') ?? undefined });
    // Câu báo sổ vừa đổi kèm tên người cùng mở sổ, để biết ai vừa sửa (chống ghi đè vẫn do phiên bản sổ).
    ctx.presenceStale = message => {
      const others = presence?.people().filter(presence.sameBook).map(person => person.name) ?? [];
      // NHAP-NHANH-01: câu của hàng đợi ghi nền có thêm "Chưa lưu ô …:" ở đầu.
      if (!String(message).includes(live.stale) || !others.length) return message;
      return message.replace('Sổ vừa thay đổi.', `Sổ vừa thay đổi (${[...new Set(others)].join(', ')} cũng đang mở sổ này).`);
    };
  };
})();
;
/* Sổ khách V7 bản live — phóng to, kéo và tải ảnh trong khung xem ảnh chứng từ (CHUNG-TU-01, specs/v7-dan-chung-tu.md).
 * Không đụng ctx: so-khach-v7-images-ui.js đưa khung thân (.image-viewer-body), thẻ <img> đã nạp và thanh đáy chứa thanh phóng.
 * Mức gốc là "vừa khung" (100%): ảnh rộng bằng khung, ảnh dọc (chụp màn hình điện thoại) cuộn xuống để xem tiếp, vì thu cả ảnh
 * dọc vào khung cạnh sổ thì chữ quá nhỏ. Khi xem lớn, ảnh dọc rộng tối đa `portraitMax` px (rộng hơn chữ to vô ích, cuộn dài).
 * Nấc thấp nhất (khi ảnh cao hơn khung) thu cả ảnh vào khung, số % là so với vừa khung; các nấc phóng là bội của mức gốc.
 * Ảnh nhỏ hơn khung giữ cỡ thật, không phóng nhòe ở mức gốc.
 * Bấm vào ảnh: `onTap` nhận trước (khung nhỏ dùng để mở xem lớn); không nhận thì chưa phóng là phóng 200% quanh chỗ bấm,
 * đang phóng thì về mức gốc. Kéo ảnh để xem chỗ khác; Ctrl + lăn chuột phóng/thu quanh con trỏ như trình xem ảnh của
 * Windows; lăn thường vẫn cuộn ảnh. */
(() => {
  'use strict';
  const STEPS = [1, 1.5, 2, 3, 4, 6];   // chỉ số 0 là mức gốc; -1 là "thấy cả ảnh" khi ảnh cao hơn khung
  const GAP = 16;          // chừa quanh ảnh khi vừa khung
  const DRAG_PX = 4;       // nhấc chuột trong 4px coi là bấm, không phải kéo
  let current = null;      // bộ điều khiển của ảnh đang hiện; gắn ảnh mới thì bộ cũ thôi nghe

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // Gắn vào ảnh vừa nạp; trả { zoomBy(±1), zoomTo(nấc), fit(), dispose() }. `step` là mức đang giữ (-1, chỉ số trong STEPS),
  // `onStep` báo mức mới, `onTap()` trả true khi đã tự xử lý cú bấm vào ảnh.
  function bind({ body, img, bar = null, step = 0, portraitMax = 0, onStep = () => {}, onTap = () => false }) {
    current?.dispose();
    let width = 1, whole = 1;   // tỷ lệ so với cỡ thật: vừa khung, cả ảnh
    let drag = null;
    const lowest = () => (whole < width * 0.95 ? -1 : 0);
    const measure = () => {
      const room = body.clientWidth - GAP;
      const cap = portraitMax && img.naturalHeight > img.naturalWidth ? Math.min(room, portraitMax) : room;
      width = Math.min(1, cap / img.naturalWidth);
      if (!(width > 0)) width = 1;   // khung chưa có cỡ (đang ẩn): vẽ cỡ thật, đo lại khi khung hiện
      whole = Math.min(width, (body.clientHeight - GAP) / img.naturalHeight);
      if (!(whole > 0)) whole = width;
    };
    measure();
    let at = clamp(step, lowest(), STEPS.length - 1);
    const percent = level => `${Math.round((level < 0 ? whole / width : STEPS[level]) * 100)}%`;
    const tickLabel = level => (level < 0 ? `Thấy cả ảnh (${percent(level)})` : level ? `Phóng ${percent(level)}` : 'Vừa khung (100%)');
    // Thanh phóng ở đáy khung: nấc tô tới mức đang xem, số % (bấm để về vừa khung), − và + mờ ở hai đầu.
    function label() {
      const level = bar?.querySelector('.image-zoom-level');
      if (level) {
        level.textContent = percent(at);
        level.setAttribute('aria-label', `Đang ${percent(at)}. Bấm để về vừa khung`);
      }
      const ticks = bar?.querySelector('.image-zoom-ticks');
      if (ticks) {
        // Dựng nấc khi số nấc đổi; còn lại chỉ đổi tô và nhãn để nút đang được chọn bằng bàn phím không mất focus.
        const count = STEPS.length - lowest();
        if (ticks.children.length !== count) {
          ticks.innerHTML = Array.from({ length: count }, (_, i) => `<button type="button" class="image-zoom-tick" data-step="${i + lowest()}"></button>`).join('');
        }
        for (const tick of ticks.children) {
          const value = Number(tick.dataset.step);
          tick.classList.toggle('fill', value <= at);
          tick.classList.toggle('on', value === at);
          tick.title = tickLabel(value);
          tick.setAttribute('aria-label', tickLabel(value));
          if (value === at) tick.setAttribute('aria-current', 'true'); else tick.removeAttribute('aria-current');
        }
      }
      const out = bar?.querySelector('.image-zoom-out'), into = bar?.querySelector('.image-zoom-in');
      if (out) out.disabled = at <= lowest();
      if (into) into.disabled = at === STEPS.length - 1;
    }
    // Đổi cỡ mà giữ điểm ảnh dưới `anchor` (tọa độ trong khung; mặc định giữa khung) đứng yên. `top`: lần vẽ đầu, mép trên ảnh.
    function paint(anchor = null, top = false) {
      if (at < lowest()) at = 0;   // khung đổi cỡ, cả ảnh đã vừa khung
      const ax = anchor?.x ?? body.clientWidth / 2, ay = top ? 0 : anchor?.y ?? body.clientHeight / 2;
      const fx = top || !img.offsetWidth ? 0.5 : (body.scrollLeft + ax - img.offsetLeft) / img.offsetWidth;
      const fy = top || !img.offsetHeight ? 0 : (body.scrollTop + ay - img.offsetTop) / img.offsetHeight;
      img.style.width = `${Math.max(1, Math.round(img.naturalWidth * (at < 0 ? whole : width * STEPS[at])))}px`;
      body.classList.toggle('zoomed', at > 0);
      body.scrollLeft = img.offsetLeft + clamp(fx, 0, 1) * img.offsetWidth - ax;
      body.scrollTop = img.offsetTop + clamp(fy, 0, 1) * img.offsetHeight - ay;
      label();
    }
    function zoomTo(next, anchor) {
      next = clamp(next, lowest(), STEPS.length - 1);
      if (next === at) return;
      at = next;
      onStep(at);
      paint(anchor);
    }
    const inBody = event => {
      const box = body.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    const onDown = event => {
      if (event.button !== 0) return;
      event.preventDefault();   // không bôi đen, không kéo ảnh ra ngoài (kéo thả ảnh vào trang là đính ảnh)
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: body.scrollLeft, top: body.scrollTop, moved: false };
      img.setPointerCapture?.(event.pointerId);
    };
    const onMove = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
      drag.moved = true;
      body.classList.add('panning');
      body.scrollLeft = drag.left - dx;
      body.scrollTop = drag.top - dy;
    };
    const onUp = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      body.classList.remove('panning');
      if (moved || event.type !== 'pointerup' || onTap()) return;
      zoomTo(at > 0 ? 0 : STEPS.indexOf(2), inBody(event));
    };
    const onWheel = event => {
      if (!event.ctrlKey) return;
      event.preventDefault();   // Ctrl + lăn trong khung phóng ảnh, không phóng cả trang
      zoomTo(at + (event.deltaY < 0 ? 1 : -1), inBody(event));
    };
    const onDragStart = event => event.preventDefault();
    img.addEventListener('pointerdown', onDown);
    img.addEventListener('pointermove', onMove);
    img.addEventListener('pointerup', onUp);
    img.addEventListener('pointercancel', onUp);
    img.addEventListener('dragstart', onDragStart);
    body.addEventListener('wheel', onWheel, { passive: false });
    // Khung đổi cỡ (đổi cỡ cửa sổ): tính lại cỡ vừa khung, giữ mức đang phóng.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { measure(); paint(); }) : null;

    paint(null, true);
    observer?.observe(body);
    const control = {
      zoomBy: delta => zoomTo(at + delta),
      zoomTo: level => zoomTo(level),
      fit: () => zoomTo(0),
      dispose() {
        observer?.disconnect();
        img.removeEventListener('pointerdown', onDown);
        img.removeEventListener('pointermove', onMove);
        img.removeEventListener('pointerup', onUp);
        img.removeEventListener('pointercancel', onUp);
        img.removeEventListener('dragstart', onDragStart);
        body.removeEventListener('wheel', onWheel);
        if (current === control) current = null;
      },
    };
    current = control;
    return control;
  }

  // Tải ảnh về máy đúng tệp đã lưu (không nén lại): link tạm có thuộc tính download.
  function download(url, name) {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  }

  window.SoKhachV7ImageZoom = { STEPS, bind, download, release: () => current?.dispose() };
})();
;
/* Sổ khách V7 bản live — mảnh HTML của khung xem ảnh chứng từ (CHUNG-TU-01, specs/v7-dan-chung-tu.md; bản C chốt 4/12/2026).
 * Nút bằng hình (biểu tượng nét, chú thích hiện khi rê chuột), ảnh nhỏ, thanh phóng, cột "số đã ghi trên phiếu" và ô phiếu chưa
 * có ảnh. Hàm thuần: không đụng ctx hay DOM, so-khach-v7-images-ui.js ghép lại. Tiền, ngày, tháng định dạng bằng CongNoFormat
 * (ARCH-03: trang không tự cộng trừ tiền; độ rộng thanh trừ nợ dùng barWidth tính bằng số nguyên). */
const SoKhachV7ImageViewerHtml = (() => {
  'use strict';
  const { esc, full, barWidth, dateText, monthLabel, receiptNote } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');

  // Biểu tượng 24×24 nét 2px, vẽ theo bộ Lucide (giấy phép ISC); chỉ giữ các hình khung xem ảnh dùng.
  const PATHS = {
    close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    maximize: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
    minimize: '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    imagePlus: '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/><circle cx="9" cy="9" r="2"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    hash: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="m16 3-2 18"/>',
  };
  const icon = (name, size = 20) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ` stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
  // Nút chỉ có hình: chú thích là title (rê chuột) và aria-label (máy đọc màn hình) cùng một câu.
  const iconButton = (cls, name, label, size = 20) =>
    `<button type="button" class="icon-btn ${cls}" title="${esc(label)}" aria-label="${esc(label)}">${icon(name, size)}</button>`;

  // Thanh phóng kiểu Word: − nấc + và số %. Nấc do so-khach-v7-image-zoom.js vẽ khi biết ảnh có mức "thấy cả ảnh" hay không.
  const zoomControl = () => '<div class="image-zoom" role="group" aria-label="Phóng to, thu nhỏ ảnh">'
    + `<button type="button" class="icon-btn image-zoom-out" title="Thu nhỏ (Ctrl + lăn chuột)" aria-label="Thu nhỏ ảnh" disabled>${icon('minus')}</button>`
    + '<span class="image-zoom-ticks"></span>'
    + `<button type="button" class="icon-btn image-zoom-in" title="Phóng to (Ctrl + lăn chuột)" aria-label="Phóng to ảnh">${icon('plus')}</button>`
    + '<button type="button" class="image-zoom-level" title="Về vừa khung">100%</button></div>';

  // Ảnh nhỏ ở đáy khung (ảnh thật do khung xem nạp sau, trước đó hiện số thứ tự) và ô nét đứt đính thêm ảnh.
  function thumbs(count, index, canAdd) {
    const tiles = Array.from({ length: count }, (_, i) => `<button type="button" class="image-thumb-pick${i === index ? ' on' : ''}" data-index="${i}"`
      + ` title="Ảnh ${i + 1}/${count}" aria-label="Xem ảnh ${i + 1}/${count}"${i === index ? ' aria-current="true"' : ''}><span>${i + 1}</span></button>`).join('');
    return tiles + (canAdd ? iconButton('image-add', 'imagePlus', 'Đính thêm ảnh: chọn ảnh, Ctrl+V hoặc kéo thả', 22) : '');
  }

  // Phiếu chưa có ảnh: chỗ dán vẽ thành phím Ctrl + V, nút chọn ảnh trong máy. Phiếu đã hủy chỉ báo không đính được.
  const emptyBox = voided => voided
    ? `<div class="image-empty"><span class="image-empty-icon">${icon('imagePlus', 28)}</span><span>Phiếu đã hủy, không đính thêm ảnh.</span></div>`
    : `<div class="image-empty"><span class="image-empty-icon">${icon('imagePlus', 28)}</span>`
      + '<span class="image-empty-keys"><kbd>Ctrl</kbd>+<kbd>V</kbd> hoặc kéo thả ảnh vào đây</span>'
      + `<button type="button" class="image-add-file">${icon('folder', 18)}Chọn ảnh</button></div>`;

  const sentence = text => { const low = String(text ?? '').toLocaleLowerCase('vi'); return low.charAt(0).toLocaleUpperCase('vi') + low.slice(1); };
  const chip = (name, title, text, extra = '') => `<span class="image-fact-chip${extra}" title="${title}">${icon(name, 16)}${text}</span>`;
  // Phần trừ nợ của phiếu: còn hiệu lực; phiếu đã hủy thì phần bị hủy cùng lệnh hủy (như danh sách phiếu ở sổ, DA-THU-01).
  function liveLines(receipt) {
    const voided = receipt.voided_by_event != null;
    return (receipt.allocations ?? []).filter(line => (voided ? line.superseded_by_event === receipt.voided_by_event : line.superseded_by_event == null));
  }

  // Cột phải khi xem lớn: số đã ghi trên phiếu để so với ảnh — số tiền to, chip hình thức / ngày / tham chiếu, thanh màu trừ nợ.
  function facts(receipt) {
    if (!receipt) return '';
    const voided = receipt.voided_by_event != null;
    const sum = full(receipt.amount_vnd).replace(/ đ$/, '');
    const note = receiptNote(receipt.reference, receipt.date).label;
    const lines = liveLines(receipt);
    const tone = (line, i) => (line.kind === 'advance' ? 'advance' : `tone-${i % 3}`);
    const name = line => (line.kind === 'advance' ? 'Ứng trước' : `Nợ tháng ${monthLabel(String(line.month ?? ''))}`);
    const split = lines.length ? '<div class="image-facts-split"><span class="image-facts-label">Trừ vào nợ</span>'
      + `<span class="image-facts-bar" aria-hidden="true">${lines.map((line, i) => `<span class="${tone(line, i)}" style="width:${barWidth(line.amount_vnd, receipt.amount_vnd)}%"></span>`).join('')}</span>`
      + lines.map((line, i) => `<span class="image-facts-line"><i class="${tone(line, i)}"></i><span>${esc(name(line))}</span><b>${esc(full(line.amount_vnd))}</b></span>`).join('')
      + '</div>' : '';
    return '<aside class="image-facts" aria-label="Số đã ghi trên phiếu">'
      + `<div class="image-facts-sum"><span class="image-facts-label">Số tiền trên phiếu</span><strong>${voided ? `<s>${esc(sum)}</s>` : esc(sum)}<small> đ</small></strong></div>`
      + '<div class="image-facts-chips">'
      + chip('cash', 'Hình thức', esc(sentence(receipt.method)))
      + chip('calendar', 'Ngày trả', esc(dateText(receipt.date)))
      + chip('hash', 'Tham chiếu', note ? esc(note) : '—', note ? '' : ' none')
      + `</div>${split}</aside>`;
  }

  return { icon, iconButton, zoomControl, thumbs, emptyBox, facts };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ImageViewerHtml;
;
/* Sổ khách V7 bản live — ảnh chứng từ phiếu thu (CHUNG-TU-01, specs/v7-dan-chung-tu.md).
 * Dán (Ctrl+V), kéo thả hoặc chọn ảnh chuyển khoản; ảnh chỉ để đối chiếu, không đổi số tiền.
 * Nạp trước so-khach-v7-ui.js, dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).images = ctx => {
  'use strict';
  const { api, customerId, escape, dateText, showNotice, submit } = ctx;
  const { icon, iconButton, zoomControl, thumbs, emptyBox, facts } = SoKhachV7ImageViewerHtml;
  const MAX_IMAGES = 5, MAX_EDGE = 2400, MAX_BYTES = 2 * 1024 * 1024;
  const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  const PORTRAIT_MAX = 560;     // xem lớn: ảnh dọc rộng tối đa 560px (so-khach-v7-image-zoom.js)
  const HINT = 'Ảnh chỉ để đối chiếu, web không đọc số trên ảnh. Ảnh RMB: Số tiền ghi VND thực nhận, RMB và tỷ giá ghi ở Tham chiếu.';
  const drafts = new Map();     // khóa của khung nhập phiếu (so-khach-v7-entry-ui.js) → [{ url, b64, type, sha256, warning }]
  const problems = new Map();   // khóa → câu lỗi gần nhất của khung nhập đó
  let saved = new Map();        // mã phiếu → [{ id, sha256, content_type }]
  let loadedVersion = null;
  const blobs = new Map();      // mã ảnh → object URL đã tải
  let view = null;              // { pid } phiếu đã ghi | { month } phiếu đang nhập; kèm index, zoom (mức phóng), large (xem lớn), removing
  let panel = null;

  const receiptOf = pid => (ctx.snapshot?.receipts ?? []).find(row => row.pid === pid);
  const isVoided = receipt => receipt?.voided_by_event != null;

  // Danh sách ảnh tải lại khi phiên bản sổ đổi; server cũ chưa có đường này thì coi như chưa có ảnh.
  // MO-SO-NHANH-04: danh sách cho bản GET đầu đã đọc từ đầu trang (so-khach-v7-prefetch.js), song song với sổ, nên thường về
  // trước sổ và lần vẽ đầu đã có ảnh; bản GET đầu không đọc lại.
  const early = globalThis.SoKhachV7Prefetch?.take?.('images', customerId) ?? null;
  let fromEarly = Boolean(early);
  ctx.imagesOnSnapshot = data => {
    if (!data || data.version === loadedVersion) return;
    loadedVersion = data.version;
    if (fromEarly) { fromEarly = false; return; }
    loadList();
  };
  if (early) loadList(early);
  async function loadList(first = null) {
    try {
      const url = `/api/v7/receipt-images?customer=${encodeURIComponent(customerId)}`;
      // Bản đọc sớm lỗi mạng thì đọc lại một lần như thường.
      const response = await (first ? first.catch(() => fetch(url, { cache: 'no-store' })) : fetch(url, { cache: 'no-store' }));
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.images)) return;
      const next = new Map();
      for (const image of data.images) {
        if (!next.has(image.pid)) next.set(image.pid, []);
        next.get(image.pid).push(image);
      }
      // Chỉ vẽ lại khi ảnh thật sự đổi: vẽ lại cả sổ sẽ đóng các khung chi tiết đang mở (đối chiếu Sheet, CHỜ KIỂM).
      const ids = map => JSON.stringify([...map].map(([pid, list]) => [pid, list.map(image => image.id)]));
      if (ids(next) === ids(saved)) return;
      saved = next;
      ctx.redrawWhenFree();
      renderView();
    } catch { /* giữ danh sách cũ; lần đọc sổ sau thử lại */ }
  }

  // Nút kẹp giấy ở cột thao tác của phiếu đã ghi (không áp cho khoản cấn trừ đi và khoản thu sổ gốc).
  ctx.imageClip = receipt => {
    if (!receipt?.pid || receipt.outgoing) return '';
    const count = saved.get(receipt.pid)?.length ?? 0;
    if (!count && isVoided(receipt)) return '';
    return count
      ? `<button type="button" class="image-clip" data-pid="${escape(receipt.pid)}" aria-label="Xem ${count} ảnh chứng từ phiếu ${escape(receipt.pid)}" title="Xem ${count} ảnh chứng từ">${icon('clip', 16)}<span>${count}</span></button>`
      : `<button type="button" class="image-clip none" data-pid="${escape(receipt.pid)}" aria-label="Đính ảnh chứng từ cho phiếu ${escape(receipt.pid)}" title="Đính ảnh">${icon('clip', 16)}</button>`;
  };

  // Chỗ dán ảnh trong khung nhập phiếu (trên nút Ghi phiếu): ảnh vừa dán (bấm để xem lớn), ô nét đứt chọn ảnh, phím Ctrl + V,
  // cảnh báo/lỗi.
  ctx.imageEntryBox = month => {
    const list = drafts.get(month) ?? [];
    const tiles = list.map((item, index) => `<span class="image-thumb${view?.month === month && view.index === index ? ' on' : ''}"><button type="button" class="image-thumb-open" data-month="${escape(month)}" data-index="${index}" title="Xem lớn ảnh ${index + 1}" aria-label="Xem lớn ảnh ${index + 1}"><img src="${escape(item.url)}" alt=""></button><button type="button" class="image-thumb-drop" data-month="${escape(month)}" data-index="${index}" title="Bỏ ảnh ${index + 1}" aria-label="Bỏ ảnh ${index + 1} khỏi phiếu đang nhập">×</button></span>`).join('');
    const pick = list.length < MAX_IMAGES ? iconButton('image-pick', 'imagePlus', 'Chọn ảnh chuyển khoản trong máy', 22) : '';
    const hint = list.length ? `${list.length}/${MAX_IMAGES} ảnh` : '<b>Ảnh chuyển khoản:</b> <kbd>Ctrl</kbd>+<kbd>V</kbd> hoặc kéo thả vào đây';
    const warnings = list.filter(item => item.warning).map(item => `<p class="image-warn" role="status">⚠ ${escape(item.warning)}</p>`).join('');
    const problem = problems.get(month);
    return `<div class="image-entry" data-month="${escape(month)}"><div class="image-drop">${tiles}${pick}<span class="image-hint">${hint}</span><input type="file" class="image-file" accept="${TYPES.join(',')}" multiple hidden></div>${warnings}${problem ? `<p class="image-error" role="alert">${escape(problem)}</p>` : ''}</div>`;
  };

  // Tự cập nhật sổ tạm dừng khi còn ảnh chưa ghi hoặc khung xem đang mở.
  ctx.busyChecks.push(() => drafts.size > 0 || view !== null);

  function bytesToBase64(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }
  async function sha256(bytes) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Nén nhẹ trước khi gửi: cạnh dài ≤ 2400 px (ảnh chụp màn hình điện thoại giữ nguyên cỡ), WebP 0,9; trình duyệt không có WebP thì JPEG.
  async function compress(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
      const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const encode = type => new Promise(resolve => canvas.toBlob(resolve, type, 0.9));
      let blob = await encode('image/webp');
      if (blob?.type !== 'image/webp') blob = await encode('image/jpeg');
      if (!blob) throw Error('encode');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }
  async function prepare(file) {
    if (!TYPES.includes(file.type)) throw Error(`File "${file.name || 'vừa dán'}" không phải ảnh. Chỉ nhận ảnh PNG, JPG hoặc WebP.`);
    let blob;
    try { blob = await compress(file); } catch { throw Error('Không mở được ảnh này. Thử chụp màn hình lại rồi dán.'); }
    if (blob.size > MAX_BYTES) throw Error('Ảnh quá lớn kể cả sau khi nén (trên 2 MB). Cắt bớt phần thừa rồi dán lại.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { url: URL.createObjectURL(blob), b64: bytesToBase64(bytes), type: blob.type, sha256: await sha256(bytes) };
  }
  // Cảnh báo, không chặn: khách trả gộp hai sổ thì cùng một ảnh nằm ở hai phiếu.
  async function duplicateWarning(hash) {
    try {
      const response = await fetch(`/api/v7/receipt-images/find?sha256=${hash}`, { cache: 'no-store' });
      const matches = response.ok ? (await response.json())?.matches : null;
      if (!Array.isArray(matches) || !matches.length) return '';
      return matchText(matches);
    } catch { return ''; }
  }
  const matchText = matches => `Ảnh này đã đính vào ${matches.slice(0, 3).map(row =>
    `phiếu ${row.pid}${Number(row.customer_id) === customerId ? '' : ` của ${row.customer_name}`} ngày ${dateText(row.date)}${row.voided ? ' (đã hủy)' : ''}`).join(', ')}. Vẫn ghi được nếu khách trả gộp; kiểm lại để khỏi ghi trùng.`;

  async function addDrafts(month, files) {
    problems.delete(month);
    const list = drafts.get(month) ?? [];
    for (const file of files) {
      if (list.length >= MAX_IMAGES) { problems.set(month, `Mỗi phiếu tối đa ${MAX_IMAGES} ảnh. Bỏ bớt ảnh rồi dán lại.`); break; }
      try {
        const item = await prepare(file);
        if (list.some(other => other.sha256 === item.sha256)) { URL.revokeObjectURL(item.url); problems.set(month, 'Ảnh này đã có trong phiếu đang nhập.'); continue; }
        item.warning = await duplicateWarning(item.sha256);
        list.push(item);
      } catch (error) { problems.set(month, CongNoNet.messageOf(error)); }
    }
    if (list.length) drafts.set(month, list);
    if (list.length) view = { month, index: list.length - 1, zoom: 0 };
    ctx.redraw();
    renderView();
  }
  async function attachSaved(pid, files) {
    if (isVoided(receiptOf(pid))) { showNotice('Phiếu đã hủy, không đính thêm ảnh được.'); return; }
    for (const file of files) {
      if ((saved.get(pid)?.length ?? 0) >= MAX_IMAGES) { showNotice(`Phiếu ${pid} đã đủ ${MAX_IMAGES} ảnh.`); return; }
      let item;
      try { item = await prepare(file); } catch (error) { showNotice(CongNoNet.messageOf(error)); return; }
      URL.revokeObjectURL(item.url);
      const done = await send(pid, item);
      if (!done) return;
      showNotice(done.duplicates?.length ? `Đã đính ảnh vào phiếu ${pid}. ${matchText(done.duplicates)}` : `Đã đính ảnh vào phiếu ${pid}.`);
    }
  }
  // Một lệnh đính ảnh; trả kết quả server khi đã lưu, null khi lỗi (submit đã hiện câu lỗi).
  async function send(pid, item) {
    await submit('imageAttach', { pid, content_type: item.type, data_base64: item.b64 });
    const outcome = api.lastOutcome();
    return outcome?.status === 'saved' ? outcome.result : null;
  }

  // Ghi phiếu xong (so-khach-v7-entry-ui.js gọi): đính lần lượt các ảnh đã dán ở khung nhập; trả một câu cho băng kết quả.
  ctx.afterReceiptSaved = async (month, pid) => {
    const list = drafts.get(month);
    if (!list?.length || !pid) return '';
    drafts.delete(month);
    problems.delete(month);
    if (view?.month === month) view = null;
    let stored = 0;
    const warnings = [];
    for (const item of list) {
      const done = await send(pid, item);
      URL.revokeObjectURL(item.url);
      if (!done) break;
      stored += 1;
      if (done.duplicates?.length) warnings.push(matchText(done.duplicates));
    }
    renderView();
    const missing = list.length - stored;
    return missing ? `Phiếu đã ghi đúng số tiền, nhưng còn ${missing} ảnh chưa lưu: bấm nút kẹp giấy của phiếu ${pid} rồi dán lại ảnh.`
      : `Kèm ${stored} ảnh.${warnings.length ? ` ${warnings[0]}` : ''}`;
  };

  // ---- Khung xem ảnh: đè lên vùng chuyến, cạnh danh sách phiếu thu ----
  function images() {
    if (!view) return [];
    return view.pid ? saved.get(view.pid) ?? [] : drafts.get(view.month) ?? [];
  }
  async function imageUrl(image) {
    if (image.url) return image.url;
    if (blobs.has(image.id)) return blobs.get(image.id);
    const response = await fetch(`/api/v7/receipt-image?customer=${encodeURIComponent(customerId)}&id=${encodeURIComponent(image.id)}`, { cache: 'no-store' });
    const data = response.ok ? await response.json() : null;
    if (!data?.data_base64 || !TYPES.includes(data.content_type)) throw Error('image');
    const bytes = Uint8Array.from(atob(data.data_base64), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: data.content_type }));
    blobs.set(image.id, url);
    return url;
  }
  // Tên tệp khi tải ảnh về: mã phiếu, ngày phiếu, thứ tự ảnh; đuôi theo kiểu ảnh đã lưu (thường là WebP).
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  function fileName(image) {
    const date = view.pid ? receiptOf(view.pid)?.date : null;
    const head = view.pid ? `phieu-${view.pid}${date ? `-ngay-${dateText(date).replaceAll('/', '-')}` : ''}` : 'phieu-dang-nhap';
    return `${head}-anh-${view.index + 1}.${EXT[image.content_type ?? image.type] ?? 'webp'}`;
  }
  async function downloadImage() {
    const image = images()[view.index];
    if (!image) return;
    try { SoKhachV7ImageZoom.download(await imageUrl(image), fileName(image)); }
    catch { showNotice('Không tải được ảnh. Đóng khung rồi mở lại.'); }
  }
  // Hai cỡ của cùng một khung (bản C, 4/12/2026): khung nhỏ cạnh sổ để vừa nhìn vừa xem sổ; xem lớn phủ vùng sổ (chừa menu)
  // để đọc chữ nhỏ, cạnh là số đã ghi trên phiếu. Ảnh phiếu đang nhập luôn xem lớn, bên trái khung Ghi phiếu thu.
  function setLarge(large) {
    if (!view) return;
    view = { ...view, large, zoom: 0, removing: false };
    renderView();
  }
  // Bỏ một ảnh khỏi phiếu đang nhập (chưa lưu nên không hỏi lý do).
  function dropDraft(month, index) {
    const list = drafts.get(month) ?? [];
    const [item] = list.splice(index, 1);
    if (item) URL.revokeObjectURL(item.url);
    if (!list.length) drafts.delete(month);
    problems.delete(month);
    if (view?.month === month) view = list.length ? { ...view, index: Math.min(view.index, list.length - 1), zoom: 0 } : null;
    renderView();
    ctx.redraw();
  }

  let zoomer = null;   // bộ phóng/kéo của ảnh đang hiện (so-khach-v7-image-zoom.js)
  function renderView() {
    SoKhachV7ImageZoom.release();
    zoomer = null;
    if (!view) { if (panel) panel.hidden = true; return; }
    if (!panel) {
      panel = document.createElement('aside');
      panel.className = 'image-viewer';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Xem ảnh chứng từ');
      document.body.append(panel);
      panel.addEventListener('click', onPanelClick);
      panel.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('.image-reason')) { event.preventDefault(); confirmRemove(); } });
      // Ô chọn ảnh của khung xem (phiếu đã ghi): đính thẳng vào phiếu đang xem.
      panel.addEventListener('change', event => {
        if (!event.target.matches('.image-file-saved') || !event.target.files.length || !view?.pid) return;
        attachSaved(view.pid, [...event.target.files]);
        event.target.value = '';
      });
    }
    const list = images();
    if (view.index >= list.length) view.index = Math.max(0, list.length - 1);
    const draft = !view.pid;
    const receipt = draft ? null : receiptOf(view.pid);
    const voided = isVoided(receipt);
    const has = list.length > 0;
    const large = has && (draft || Boolean(view.large));
    const title = draft ? 'Phiếu đang nhập' : `Phiếu ${view.pid}`;
    // Đầu khung: nhãn phiếu, ngày, nút ⓘ (lưu ý); bên phải nút hình: tải về, gỡ (đỏ), đổi cỡ, đóng.
    const tags = draft ? '<span class="image-chip">Phiếu mới</span><span class="image-chip draft">Chưa lưu</span>'
      : `<span class="image-chip">${escape(view.pid)}</span>${voided ? '<span class="image-chip voided">Đã hủy</span>' : ''}`
        + (receipt?.date ? `<span class="image-date">${icon('calendar', 16)}${escape(dateText(receipt.date))}</span>` : '');
    const note = voided ? `Phiếu đã hủy: chỉ xem ảnh, không đính thêm. ${HINT}` : HINT;
    const actions = [
      has && !draft ? iconButton('image-download', 'download', 'Tải ảnh về máy') : '',
      has && draft ? iconButton('image-drop-draft danger', 'trash', 'Bỏ ảnh này khỏi phiếu đang nhập') : '',
      has && !draft && !voided ? iconButton('image-remove-open danger', 'trash', 'Gỡ ảnh khỏi phiếu') : '',
      has ? '<span class="image-sep" aria-hidden="true"></span>'
        + iconButton('image-size', large ? 'minimize' : 'maximize', draft ? 'Thu ảnh về khung Ghi phiếu thu' : large ? 'Thu về khung nhỏ cạnh sổ (Esc)' : 'Xem lớn') : '',
      draft ? '' : iconButton('image-close', 'close', 'Đóng (Esc)'),
    ].join('');
    const arrows = large && list.length > 1
      ? `<button type="button" class="image-prev" title="Ảnh trước" aria-label="Ảnh trước"${view.index > 0 ? '' : ' disabled'}>${icon('left', 24)}</button>`
        + `<button type="button" class="image-next" title="Ảnh sau" aria-label="Ảnh sau"${view.index < list.length - 1 ? '' : ' disabled'}>${icon('right', 24)}</button>` : '';
    // Thân: ảnh (bấm ở khung nhỏ để xem lớn), đáy là ảnh nhỏ, ô đính thêm và thanh phóng. Phiếu chưa có ảnh: ô dán ảnh.
    const column = has
      ? `<div class="image-viewer-col"><div class="image-stage"><div class="image-viewer-body"><p class="image-loading">Đang tải ảnh…</p>`
        + `<img alt="Ảnh chứng từ ${escape(title)}" draggable="false" hidden></div>${arrows}</div>`
        + `<div class="image-viewer-bar">${thumbs(list.length, view.index, !voided && list.length < MAX_IMAGES)}<span class="image-bar-gap"></span>${zoomControl()}</div></div>`
      : `<div class="image-viewer-col">${emptyBox(voided)}</div>`;
    panel.hidden = false;
    panel.classList.toggle('empty', !has);
    panel.classList.toggle('large', large);
    panel.classList.toggle('draft', draft);
    panel.innerHTML = `<div class="image-viewer-head">${tags}`
      + `<button type="button" class="icon-btn image-info" title="${escape(note)}" aria-label="Lưu ý khi xem ảnh">${icon('info', 18)}</button>`
      + `<span class="image-head-gap"></span>${actions}</div>`
      + `<div class="image-viewer-main">${column}${large && !draft ? facts(receipt) : ''}</div>`
      + (view.removing ? '<div class="image-remove"><label>Lý do gỡ ảnh (bắt buộc) <input class="image-reason" maxlength="200" placeholder="Ví dụ: đính nhầm ảnh của khách khác"></label><span class="image-reason-error" role="alert"></span><div class="image-remove-actions"><button type="button" class="image-remove-cancel">Thôi</button><button type="button" class="image-remove-confirm danger">Gỡ ảnh</button></div></div>' : '')
      + (draft || voided ? '' : `<input type="file" class="image-file-saved" accept="${TYPES.join(',')}" multiple hidden>`);
    if (view.removing) panel.querySelector('.image-reason').focus();
    const image = list[view.index];
    if (!image) return;
    const shown = view;
    const failed = () => {
      const loading = panel?.querySelector('.image-loading');
      if (loading && view === shown) loading.textContent = 'Không tải được ảnh. Đóng rồi mở lại.';
    };
    imageUrl(image).then(url => {
      if (view !== shown || !panel) return;
      const img = panel.querySelector('.image-viewer-body img');
      if (!img) return;
      img.addEventListener('error', failed, { once: true });
      img.addEventListener('load', () => {
        if (view !== shown || !img.isConnected) return;
        panel.querySelector('.image-loading')?.remove();
        img.hidden = false;
        img.title = large ? 'Bấm để phóng 200%, bấm lần nữa về vừa khung; kéo để dời' : 'Bấm để xem lớn';
        zoomer = SoKhachV7ImageZoom.bind({ body: img.parentElement, img, bar: panel.querySelector('.image-viewer-bar'),
          step: shown.zoom ?? 0, portraitMax: large ? PORTRAIT_MAX : 0, onStep: step => { shown.zoom = step; },
          onTap: () => { if (large) return false; setLarge(true); return true; } });
        fillThumbs(shown, list);
      }, { once: true });
      img.src = url;
    }).catch(failed);
  }
  // Ảnh nhỏ ở đáy khung nạp sau ảnh chính (ảnh đã tải giữ trong bộ nhớ, chuyển ảnh không tải lại); lỗi thì giữ số thứ tự.
  function fillThumbs(shown, list) {
    list.forEach((image, index) => imageUrl(image).then(url => {
      const tile = view === shown ? panel?.querySelector(`.image-thumb-pick[data-index="${index}"]`) : null;
      if (tile) tile.innerHTML = `<img src="${escape(url)}" alt="">`;
    }).catch(() => {}));
  }
  function closeView() { view = null; renderView(); ctx.redraw(); }
  async function confirmRemove() {
    const reason = panel.querySelector('.image-reason')?.value.trim();
    if (!reason) { panel.querySelector('.image-reason-error').textContent = 'Cần ghi lý do trước khi gỡ.'; panel.querySelector('.image-reason').focus(); return; }
    const image = images()[view.index];
    await submit('imageRemove', { image_id: image.id, reason });
    if (api.lastOutcome()?.status !== 'saved') return;
    view = { ...view, removing: false };
    showNotice(`Đã gỡ 1 ảnh khỏi phiếu ${view.pid}. Ảnh không bị xóa hẳn, xem lại trong Lịch sử.`);
  }
  // Chọn ảnh từ máy: phiếu đã ghi dùng ô chọn của khung xem, phiếu đang nhập dùng ô chọn của khung Ghi phiếu thu.
  function pickFile() {
    const input = view.pid ? panel.querySelector('.image-file-saved')
      : [...document.querySelectorAll('.image-entry')].find(box => box.dataset.month === view.month)?.querySelector('.image-file');
    input?.click();
  }
  function onPanelClick(event) {
    const button = event.target.closest('button');
    if (!button || !view) return;
    // Đổi ảnh; phiếu đang nhập thì vẽ lại sổ để ảnh nhỏ trong khung Ghi phiếu thu tô đúng ảnh đang xem.
    const go = index => { view = { ...view, index, removing: false, zoom: 0 }; renderView(); if (!view.pid) ctx.redraw(); };
    if (button.matches('.image-close')) closeView();
    else if (button.matches('.image-size')) { if (view.pid) setLarge(!view.large); else closeView(); }
    else if (button.matches('.image-prev')) go(view.index - 1);
    else if (button.matches('.image-next')) go(view.index + 1);
    else if (button.matches('.image-thumb-pick')) go(Number(button.dataset.index));
    else if (button.matches('.image-zoom-in')) zoomer?.zoomBy(1);
    else if (button.matches('.image-zoom-out')) zoomer?.zoomBy(-1);
    else if (button.matches('.image-zoom-level')) zoomer?.fit();
    else if (button.matches('.image-zoom-tick')) zoomer?.zoomTo(Number(button.dataset.step));
    else if (button.matches('.image-download')) downloadImage();
    else if (button.matches('.image-add, .image-add-file')) pickFile();
    else if (button.matches('.image-info')) showNotice(button.title);
    else if (button.matches('.image-drop-draft')) dropDraft(view.month, view.index);
    else if (button.matches('.image-remove-open')) { view = { ...view, removing: true }; renderView(); }
    else if (button.matches('.image-remove-cancel')) { view = { ...view, removing: false }; renderView(); }
    else if (button.matches('.image-remove-confirm')) confirmRemove();
  }

  // Ảnh dán vào đâu: khung xem của phiếu đã ghi đang mở thì vào phiếu đó; còn lại vào khung Ghi phiếu thu (SO-GON-04: một
  // khung duy nhất, đang đóng thì mở ra).
  function entryMonth(node) {
    const box = node?.closest?.('.image-entry');
    if (box) return box.dataset.month;
    if (view?.month) return view.month;
    return ctx.entryImageKey();
  }
  function take(files, node) {
    if (!files.length) return false;
    if (view?.pid && (!node || panel?.contains(node) || !node.closest?.('.image-entry'))) { attachSaved(view.pid, files); return true; }
    const month = entryMonth(node);
    if (!month) { showNotice('Khách chưa có số dư đầu hiệu lực. Chưa thể ghi.'); return true; }
    addDrafts(month, files);
    return true;
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('paste', event => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (!files.length) return;   // dán chữ vào ô nhập vẫn như thường
      event.preventDefault();
      take(files, document.activeElement);
    });
    document.addEventListener('dragover', event => {
      if (!event.dataTransfer?.types?.includes('Files')) return;
      event.preventDefault();
      event.target.closest?.('.image-drop')?.classList.add('over');
    });
    document.addEventListener('dragleave', event => event.target.closest?.('.image-drop')?.classList.remove('over'));
    document.addEventListener('drop', event => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      take(files, event.target);
    });
    document.addEventListener('keydown', event => {
      // Esc trong ô nhập ngoài khung xem giữ việc riêng của ô đó (bỏ sửa), không đóng khung. Phiếu đã ghi đang xem lớn thì Esc
      // thu về khung nhỏ cạnh sổ trước; ảnh phiếu đang nhập thì Esc thu về khung Ghi phiếu thu.
      if (event.key !== 'Escape' || !view || (event.target.matches?.('input,select,textarea') && !panel?.contains(event.target))) return;
      if (view.pid && view.large && panel?.classList.contains('large')) setLarge(false); else closeView();
    });
    // Nút 📎 nằm trong sổ, chỗ dán ảnh nằm trong khung Ghi phiếu thu (ngoài #app): nghe ở document.
    document.addEventListener('click', onClick);
    document.addEventListener('change', event => {
      if (!event.target.matches?.('.image-file') || !event.target.files.length) return;
      addDrafts(event.target.closest('.image-entry').dataset.month, [...event.target.files]);
    });
  }
  function onClick(event) {
    const button = event.target.closest?.('button');
    if (!button) return;
    if (button.matches('.image-clip')) { view = { pid: button.dataset.pid, index: 0, zoom: 0 }; renderView(); ctx.redraw(); }
    else if (button.matches('.image-thumb-open')) { view = { month: button.dataset.month, index: Number(button.dataset.index), zoom: 0 }; renderView(); ctx.redraw(); }
    else if (button.matches('.image-thumb-drop')) dropDraft(button.dataset.month, Number(button.dataset.index));
    else if (button.matches('.image-pick')) button.closest('.image-entry').querySelector('.image-file').click();
  }
};
;
/* DEBIT-NOTE-02: bản in Debit Note theo mẫu v3 sếp duyệt 30/10/2026 (specs/v7-debit-note.md). Trang 1 tóm tắt khổ A4 dọc,
 * các trang chi tiết container khổ A4 ngang, chung một file khi "Lưu dưới dạng PDF". Chỉ dựng HTML/CSS từ chứng từ do
 * SoKhachV7Model.debitNote dựng và thông tin chứng từ người lập điền; mọi con số lấy từ model, ở đây chỉ định dạng. */
const DebitNotePrint = (() => {
  const { esc: escape } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  // Tiền VND: dấu phẩy ngăn nghìn, 0 là "–", số âm trong ngoặc đơn, thiếu số để trống.
  function money(value) {
    if (value === null || value === undefined) return '';
    const text = value.toString();
    const digits = (text.startsWith('-') ? text.slice(1) : text).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (digits === '0') return '–';
    return text.startsWith('-') ? `(${digits})` : digits;
  }
  const containersText = count => `${count} container${count === 1 ? '' : 's'} · ${count}个柜`;
  const cssText = text => String(text ?? '').replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ');

  // Các giá trị suy ra từ chứng từ, dùng chung cho bản in và file Excel.
  function derive(note, doc, model) {
    const rate = doc.usd?.on ? model.parseRate(doc.usd.rate) : null;
    const cents = rate === null ? null : model.usdCents(note.totalVnd, rate);
    return { dueDate: model.addDays(doc.issueDate, doc.paymentDays), rate, cents, usd: model.usdText(cents),
      rateText: rate === null ? '' : `${money(rate)} VND/USD`, words: model.vndInWords(note.totalVnd) ?? '' };
  }

  function summaryPage(note, doc, d, model) {
    const issuer = doc.issuer ?? {}, buyer = doc.buyer ?? {}, pay = doc.payment ?? {};
    const contact = [issuer.taxId ? `Tax ID 税号: ${issuer.taxId}` : '', issuer.tel ? `Tel 电话: ${issuer.tel}` : '', issuer.email ? `Email 邮箱: ${issuer.email}` : '']
      .filter(Boolean).join('  ·  ');
    const info = [['Debit Note No.', '账单号', doc.number, true], ['Issue Date', '开单日期', model.dnDate(doc.issueDate)], ['Billing Period', '账单期间', note.period],
      ['Payment Terms', '付款条件', Number.isInteger(doc.paymentDays) ? `Net ${doc.paymentDays} days` : ''], ['Service', '服务', doc.service],
      ['VAT Invoice No.', '发票号码', doc.vatNo]];
    if (d.rate !== null) info.push(['Exchange Rate', '汇率', d.rateText]);
    const ports = note.summary.map(item => `<tr><td>${escape(item.port || '–')}${item.portCn ? `  <span class="dn-cn">${escape(item.portCn)}</span>` : ''}</td><td class="num">${item.containers}</td><td class="num">${money(item.lumpSumVnd)}</td><td class="num">${money(item.otherVnd)}</td></tr>`).join('');
    const extra = note.additionalVnd !== null || note.charges.length
      ? `<tr><td>Additional charges  附加费用</td><td class="num">–</td><td class="num">–</td><td class="num">${money(note.additionalVnd)}</td></tr>` : '';
    const account = pay.currency === 'VND' ? ['VND Account', '越南盾账号'] : ['USD Account', '美元账号'];
    // Nhãn cố định cũng qua escape (HTML không đổi): dòng tài khoản dựng bằng spread nên CodeQL không tách được nhãn khỏi số
    // tài khoản người dùng gõ (js/xss-through-dom #20, #21).
    const payRows = [['Beneficiary', '收款人', pay.beneficiary, true], ['Address', '地址', pay.address], ['Bank', '开户银行', pay.bank], ['Bank Address', '银行地址', pay.bankAddress],
      [...account, pay.account, true], ['SWIFT Code', 'SWIFT代码', pay.swift, true], ['Payment Ref.', '汇款附言', doc.number, true]];
    const email = issuer.email ? escape(issuer.email) : '';
    return `<section class="dn-page dn-summary">
      <div class="dn-bar"></div>
      <div class="dn-top"><div><div class="dn-issuer">${escape(issuer.name)}</div><div class="dn-muted">${escape(issuer.address)}</div><div class="dn-muted">${escape(contact)}</div></div>
        <div class="dn-docname"><div class="dn-title">DEBIT NOTE</div><div class="dn-muted">账单</div></div></div>
      <div class="dn-two">
        <div class="dn-billto"><div class="dn-sec">BILL TO  ·  客户</div><div class="dn-cust">${escape(buyer.display)}</div>
          <div>${escape(buyer.legal)}</div><div class="dn-pre">${escape(buyer.address)}</div>${buyer.attn ? `<div class="dn-attn">Attn 联系人: ${escape(buyer.attn)}</div>` : ''}</div>
        <div class="dn-docinfo"><div class="dn-sec">DOCUMENT  ·  单据信息</div><table>${info.map(([en, cn, value, bold]) =>
          `<tr><th>${en}  <span>${cn}</span></th><td${bold ? ' class="b"' : ''}>${escape(value)}</td></tr>`).join('')}</table></div>
      </div>
      <div class="dn-due"><div><div class="dn-sec">AMOUNT DUE  ·  应付金额</div><div class="dn-amount">${money(note.totalVnd) || '—'} VND</div>
          ${d.usd ? `<div class="dn-usd">≈ ${d.usd} USD</div>` : ''}<div class="dn-muted">${containersText(note.containerCount)}</div></div>
        <div class="dn-right"><div class="dn-sec">DUE DATE  ·  付款截止日</div><div class="dn-duedate">${escape(model.dnDate(d.dueDate))}</div>
          <div class="dn-muted">Please pay by this date  ·  请于此日期前付款</div></div></div>
      <div class="dn-sumhead"><span class="dn-sec">CHARGE SUMMARY  ·  费用汇总</span><span class="dn-unit">Amounts in VND  ·  金额单位：越南盾</span></div>
      <table class="dn-sum"><thead><tr><th>DESTINATION PORT<br><span>目的港</span></th><th class="num">CONTAINERS<br><span>柜数</span></th>
        <th class="num">UNIT PRICE<br><span>单价合计</span></th><th class="num">OTHER FEES<br><span>其他费用</span></th></tr></thead>
        <tbody>${ports}${extra}<tr class="dn-sub"><td>Subtotal  小计</td><td class="num">${note.containerCount}</td><td class="num">${money(note.lumpSumVnd)}</td><td class="num">${money(note.otherVnd)}</td></tr></tbody></table>
      <div class="dn-totalbar"><span>TOTAL DUE  ·  应付总额</span><span>${money(note.subtotalVnd) || '—'} VND</span></div>
      <div class="dn-words"><span>Amount in words  英文大写</span><b>${escape(d.words)}</b></div>
      ${d.usd ? `<div class="dn-words"><span>Equivalent  折合美元</span><b>${d.usd} USD at ${escape(d.rateText)}${doc.usd?.source ? `  ·  ${escape(doc.usd.source)}` : ''}${model.dnDate(doc.usd?.date) ? `  ·  ${escape(model.dnDate(doc.usd.date))}` : ''}</b></div>` : ''}
      <div class="dn-sec dn-paysec">PAYMENT INFORMATION  ·  付款信息</div>
      <table class="dn-pay">${payRows.map(([en, cn, value, bold]) => `<tr><th>${escape(en)}  <span>${escape(cn)}</span></th><td${bold ? ' class="b"' : ''}>${escape(value)}</td></tr>`).join('')}</table>
      <div class="dn-sign"><div class="dn-sec">FOR AND ON BEHALF OF  ·  代表</div><div class="dn-signname">${escape(issuer.name)}</div>
        <div class="dn-signline">Authorized Signature &amp; Stamp  ·  授权签字及盖章</div></div>
      <div class="dn-notes"><div>Container details on the following page(s)  ·  Please quote the debit note no. with your payment${email ? `  ·  Billing queries: ${email}` : ''}</div>
        <div>明细见后页  ·  付款时请注明账单号${email ? `  ·  账单查询：${email}` : ''}</div></div>
    </section>`;
  }

  // Ô nơi đóng hàng / cảng đến: tên chuẩn, tên tiếng Trung cùng dòng bên phải (DIA-DIEM-01).
  const placeCell = place => `${escape(place.text)}${place.cn ? ` <span class="dn-cn">${escape(place.cn)}</span>` : ''}`;

  function detailPage(note, doc, model) {
    const withBl = note.rows.some(row => row.bl);
    const fees = note.feeColumns;
    const textCols = [['NO.', '序号', 'no'], ['CONTAINER NO.', '柜号', 'cont'], ...(withBl ? [['B/L NO.', '提单号', 'bl']] : []), ['LINE', '船东', 'line'],
      ['SHIPPER', '发货人', 'ship'], ['LOADING DATE', '装柜日期', 'date'], ['LOADING PLACE', '装柜地点', 'place'], ['POD', '目的港', 'pod']];
    const span = textCols.length + fees.length + 1;
    // Độ rộng cột theo tỷ lệ, chia lại khi số cột phí thay đổi để không cắt số tiền.
    const units = { no: 3.5, cont: 10.5, bl: 8, line: 6.5, ship: 12, date: 8.5, place: 9, pod: 7 };
    const widths = [...textCols.map(([, , key]) => units[key]), ...fees.map(fee => fee.code === 'LUMP_SUM' ? 8.5 : 8), 9.5];
    const sum = widths.reduce((total, width) => total + width, 0);
    const colgroup = `<colgroup>${widths.map(width => `<col style="width:${Math.round(width * 10000 / sum) / 100}%">`).join('')}</colgroup>`;
    const head = `<tr class="dn-dhead"><th colspan="${span}"><div class="dn-dtop"><div><div class="dn-dissuer">${escape(doc.issuer?.name)}</div><div class="dn-sec">CONTAINER DETAILS  ·  柜明细</div></div>
        <div class="dn-right"><div class="dn-dissuer">DEBIT NOTE  ${escape(doc.number)}</div><div class="dn-muted">${escape(doc.buyer?.display)}  ·  ${escape(note.period)}</div></div></div>
        <div class="dn-unit">Amounts in VND  ·  金额单位：越南盾</div></th></tr>
      <tr class="dn-colhead">${textCols.map(([en, cn, key]) => `<th class="h-${key}">${en}<br><span>${cn}</span></th>`).join('')}${fees.map(fee =>
        `<th class="num">${escape(fee.en)}<br><span>${escape(fee.cn)}</span></th>`).join('')}<th class="num">AMOUNT<br><span>金额</span></th></tr>`;
    const containerRow = row => `<tr><td class="no">${row.no}</td><td class="b">${escape(row.container)}</td>${withBl ? `<td>${escape(row.bl ?? '')}</td>` : ''}
      <td>${escape(row.carrier ?? '')}</td><td>${escape(row.shipper ?? '')}</td><td>${escape(model.dnDate(row.date))}</td><td>${placeCell(row.place)}</td><td>${placeCell(row.port)}</td>
      ${fees.map(fee => `<td class="num">${money(model.dnCell(fee.code, row))}</td>`).join('')}<td class="num b">${money(row.amountVnd)}</td></tr>`;
    const label = code => { const fee = model.DN_FEES.find(item => item.code === code); return `${fee.en}  ·  ${fee.cn}`; };
    const chargeRow = item => `<tr class="dn-charge"><td></td><td colspan="${withBl ? 4 : 3}">${escape(label(item.code))}</td><td>${escape(model.dnDate(item.date))}</td>
      <td colspan="2">${escape(item.note)}</td>${fees.map(fee => `<td class="num">${money(model.dnCell(fee.code, item))}</td>`).join('')}<td class="num b">${money(item.amountVnd)}</td></tr>`;
    const lines = [...note.rows.map(containerRow)];
    const charges = note.charges.map(chargeRow);
    if (charges.length) lines.push(`<tr class="dn-group"><td colspan="${span}">ADDITIONAL CHARGES  ·  附加费用</td></tr>`, ...charges);
    const total = `<tr class="dn-total"><td colspan="2">TOTAL  ·  合计</td><td colspan="${textCols.length - 2}" class="dn-count">${containersText(note.containerCount)}</td>
      ${fees.map(fee => `<td class="num">${money(fee.totalVnd)}</td>`).join('')}<td class="num">${money(note.totalVnd)}</td></tr>`;
    // Dòng TOTAL đi cùng dòng cuối để không đứng một mình ở đầu trang mới.
    const tail = lines.splice(Math.max(0, lines.length - 1));
    return `<section class="dn-page dn-detail"><table class="dn-items${fees.length > 3 ? ' is-wide' : ''}">${colgroup}<thead>${head}</thead>
      ${lines.length ? `<tbody>${lines.join('')}</tbody>` : ''}<tbody class="dn-end">${tail.join('')}${total}</tbody></table></section>`;
  }

  function html(note, doc, { model, draft = false }) {
    const d = derive(note, doc, model);
    return `<div class="dn${draft ? ' is-draft' : ''}">${draft ? '<div class="dn-draft" aria-hidden="true">DRAFT · 草稿</div>' : ''}${summaryPage(note, doc, d, model)}${detailPage(note, doc, model)}</div>`;
  }

  // Kiểu chung cho hộp xem trước và bản in (cỡ chữ, màu theo đặc tả v3).
  const SHEET_CSS = `.dn{font:9pt/1.35 Arial,Helvetica,sans-serif;color:#1F2933;position:relative}.dn *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .dn table{border-collapse:collapse}.dn .num{text-align:right;font-variant-numeric:tabular-nums}.dn .b{font-weight:700}
    .dn-cn{color:#5F6B7A;font-size:7.5pt}.dn-sec{font-size:7.5pt;font-weight:700;color:#97A1AD;letter-spacing:.2px;text-transform:none}.dn-muted{color:#5F6B7A;font-size:8pt}.dn-right{text-align:right}
    .dn-summary{display:flex;flex-direction:column}.dn-summary>*{flex-shrink:0}.dn-bar{height:5px;background:#14304F;margin-bottom:16px}
    .dn-top{display:flex;justify-content:space-between;gap:16px;padding-bottom:10px;border-bottom:2px solid #14304F}
    .dn-issuer{font-size:13pt;font-weight:700;color:#14304F;margin-bottom:3px}.dn-docname{text-align:right}.dn-title{font-size:20pt;font-weight:700;color:#14304F;line-height:1.1}
    .dn-two{display:flex;justify-content:space-between;gap:24px;margin:12px 0 10px}.dn-billto{flex:1}.dn-cust{font-size:12pt;font-weight:700;color:#14304F;margin:3px 0 2px}
    .dn-pre{white-space:pre-line}.dn-attn{margin-top:6px}.dn-docinfo{width:47%}.dn-docinfo table{width:100%}
    .dn-docinfo th,.dn-pay th{font-weight:400;color:#5F6B7A;font-size:8pt;text-align:left;padding:3px 10px 3px 0;white-space:nowrap;vertical-align:top}
    .dn-docinfo td{text-align:right;padding:2px 0;vertical-align:top}.dn-pay td{padding:2px 0}.dn-docinfo th,.dn-pay th{padding-top:2px;padding-bottom:2px}
    .dn-due{display:flex;justify-content:space-between;align-items:flex-start;background:#EEF2F7;padding:10px 14px}
    .dn-amount{font-size:22pt;font-weight:700;color:#14304F;line-height:1.2;margin:4px 0 2px}.dn-usd{font-size:10pt;font-weight:700;color:#14304F}
    .dn-duedate{font-size:16pt;font-weight:700;color:#14304F;margin:8px 0 6px}
    .dn-sumhead{display:flex;justify-content:space-between;margin:14px 0 4px}.dn-unit{color:#97A1AD;font-size:7.5pt;font-weight:400}
    .dn-sum{width:100%}.dn-sum th{font-size:8pt;color:#5F6B7A;text-align:left;padding:2px 0 3px;border-bottom:1px solid #DDE2E8}.dn-sum th.num{text-align:right}.dn-sum th span{font-weight:400}
    .dn-sum td{padding:4px 0;border-bottom:1px solid #DDE2E8}.dn-sum td.num{width:16%}.dn-sum .dn-sub td{font-weight:700;border-bottom:0}
    .dn-totalbar{display:flex;justify-content:space-between;background:#14304F;color:#fff;font-weight:700;font-size:11pt;padding:8px 14px}
    .dn-words{display:flex;gap:12px;margin-top:6px;font-size:8.5pt}.dn-words span{color:#5F6B7A;font-size:8pt;white-space:nowrap}.dn-words b{font-weight:400}
    .dn-paysec{margin-top:16px;padding-bottom:3px;border-bottom:1px solid #DDE2E8}.dn-pay{margin-top:4px}.dn-pay th{width:140px}
    .dn-sign{margin:14px 0 10px auto;width:48%;text-align:center}.dn-signname{font-weight:700;color:#14304F;margin-top:4px}
    .dn-signline{margin-top:40px;border-top:1px solid #DDE2E8;padding-top:5px;color:#5F6B7A;font-size:8pt}
    .dn-notes{margin-top:auto;padding-top:8px;border-top:1px solid #DDE2E8;color:#5F6B7A;font-size:7.5pt;line-height:1.7}
    .dn-items{width:100%;table-layout:fixed}.dn-items th,.dn-items td{padding:4px 6px;overflow-wrap:break-word;vertical-align:top}.dn-items td.num{white-space:nowrap}
    .dn-items.is-wide th,.dn-items.is-wide td{padding:4px 3px}.dn-items.is-wide tbody td{font-size:8.5pt}.dn-items.is-wide .dn-colhead th{font-size:7pt}
    .dn-dhead th{padding:0 0 4px;font-weight:400;text-align:left}.dn-dtop{display:flex;justify-content:space-between;padding-bottom:6px;border-bottom:2px solid #14304F}
    .dn-dissuer{font-size:11pt;font-weight:700;color:#14304F}.dn-dhead .dn-unit{text-align:right;padding-top:4px}
    .dn-colhead th{background:#14304F;color:#fff;font-size:8pt;font-weight:700;text-align:left;vertical-align:bottom;line-height:1.25;overflow-wrap:normal}.dn-colhead th.num{text-align:right}
    .dn-items tbody td{border-bottom:1px solid #DDE2E8;font-size:9pt}.dn-items tbody tr:nth-child(even) td{background:#F4F6F9}.dn-items .no{text-align:center;color:#5F6B7A}
    .dn-group td{font-size:7.5pt;font-weight:700;color:#97A1AD;background:#fff!important;padding-top:10px}.dn-charge td{white-space:normal}
    .dn-items .dn-total td{border-top:2px solid #14304F;border-bottom:0;background:#fff!important;font-weight:700;color:#14304F;padding-top:7px}.dn-items .dn-total td.dn-count{font-weight:400;color:#5F6B7A}
    .dn-draft{position:absolute;top:120px;left:0;right:0;text-align:center;font:700 64pt Arial,sans-serif;color:#b4232a22;transform:rotate(-24deg);pointer-events:none;z-index:2}`;
  // Xem trước trên màn hình: mỗi trang một tờ giấy; trang chi tiết là một tờ dài (khi in mới chia trang).
  const SCREEN_CSS = `${SHEET_CSS}
    .dn-page{background:#fff;box-shadow:0 1px 6px #0003;margin:0 auto 18px;padding:.4in .45in .6in}.dn-summary{width:210mm;min-height:297mm}.dn-detail{width:297mm}`;
  // In: trang 1 khổ dọc, trang chi tiết khổ ngang; tiêu đề bảng lặp mỗi trang; chân trang "<bên phát hành> · Debit Note | Page x of y".
  function printCss(issuerName) {
    const box = `@bottom-left{content:"${cssText(issuerName)} · Debit Note";font:7pt Arial,sans-serif;color:#97A1AD}
      @bottom-right{content:"Page " counter(page) " of " counter(pages);font:7pt Arial,sans-serif;color:#97A1AD}`;
    return `@page summary{size:A4 portrait;margin:.4in .45in .6in;${box}}@page detail{size:A4 landscape;margin:.4in .45in .6in;${box}}
      html,body{margin:0;background:#fff}${SHEET_CSS}
      .dn-summary{page:summary;min-height:calc(297mm - 1in - 2mm);break-after:page}.dn-detail{page:detail}
      .dn-items thead{display:table-header-group}.dn-items tr,.dn-end{break-inside:avoid}.dn-group{break-after:avoid}
      .dn-draft{position:fixed;top:40%}`;
  }

  // Trang 1 luôn vừa một trang A4 dọc: đo ở bề rộng vùng in, nếu cao hơn vùng in thì thu nhỏ cả trang (nhiều cảng đến).
  // Gọi từ trang cha sau khi ghi tài liệu vào khung in (CSP của web không cho script nội tuyến trong khung).
  function fitSummary(target) {
    const summary = target.querySelector('.dn-summary');
    if (!summary) return 1;
    const probe = target.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:calc(297mm - 1in - 2mm);width:1px';
    target.body.append(probe);
    const limit = probe.getBoundingClientRect().height;
    probe.remove();
    const saved = [summary.style.width, summary.style.minHeight, summary.style.zoom];
    Object.assign(summary.style, { width: 'calc(210mm - 0.9in)', minHeight: '0', zoom: '1' });
    const height = summary.scrollHeight;
    [summary.style.width, summary.style.minHeight, summary.style.zoom] = saved;
    if (!(height > limit)) return 1;
    const zoom = Math.floor((limit / height) * 1000) / 1000;
    summary.style.zoom = String(zoom);
    summary.style.minHeight = `calc((297mm - 1in - 2mm) / ${zoom})`;
    return zoom;
  }

  return { html, derive, money, printCss, fitSummary, SHEET_CSS, SCREEN_CSS };
})();
if (typeof module !== 'undefined') module.exports = DebitNotePrint;
;
/* DEBIT-NOTE-02: file Excel đối chiếu gửi kèm PDF Debit Note (mẫu v3 sếp duyệt 30/10/2026, specs/v7-debit-note.md).
 * Một sheet; phía trên là số chứng từ, ngày, kỳ, bên phát hành, bên mua, tỷ giá; bảng dữ liệu cột cố định như file Statement
 * khách đang đối chiếu: NO., CONTAINER NO., SHIPPER, DATE, FROM, TO, đủ 8 cột phí (thêm loại ngoài danh mục khi phát sinh),
 * TOTAL (VND). Số tiền là số thật, không gộp ô trong bảng, cố định hàng tiêu đề; USD chỉ ở dòng tổng. Không thư viện ngoài:
 * zip kiểu "stored" (không nén) đủ cho Excel. Không tính tiền: số lấy nguyên từ chứng từ do model dựng. */
const DebitNoteXlsx = (() => {
  const xml = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = index => (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : '') + String.fromCharCode(65 + (index % 26));
  // Ngày Excel (số ngày từ 30/12/1899) từ chuỗi yyyy-mm-dd; định dạng [$-409] để luôn hiện tên tháng tiếng Anh.
  const serial = iso => /^\d{4}-\d{2}-\d{2}/.test(iso ?? '') ? (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000 : null;
  const HEADER_ROW = 9;   // hàng tiêu đề cố định qua các tháng; dữ liệu từ hàng 10
  // Kiểu ô (chỉ số cellXfs trong styles.xml).
  const S = { title: 1, label: 2, value: 3, valueBold: 4, head: 5, text: 6, money: 7, date: 8, center: 9, totalText: 10, totalMoney: 11, usd: 12, headNum: 13, dateValue: 14 };
  const NAVY = 'FF14304F', LINE = 'FFDDE2E8', GRAY = 'FF5F6B7A';
  const font = (extra, color = 'FF1F2933', sz = 9) => `<font>${extra}<sz val="${sz}"/><color rgb="${color}"/><name val="Arial"/></font>`;
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0;(#,##0);&quot;–&quot;"/><numFmt numFmtId="165" formatCode="[$-409]dd mmm yyyy"/><numFmt numFmtId="166" formatCode="#,##0.00"/></numFmts>
<fonts count="6">${[font(''), font('<b/>', NAVY, 14), font('', GRAY, 8), font('<b/>'), font('<b/>', 'FFFFFFFF', 8), font('<b/>', NAVY)].join('')}</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${NAVY}"/></patternFill></fill></fills>
<borders count="3"><border/><border><bottom style="thin"><color rgb="${LINE}"/></bottom></border><border><top style="medium"><color rgb="${NAVY}"/></top></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="15"><xf/>
<xf fontId="1" applyFont="1"/>
<xf fontId="2" applyFont="1"/>
<xf fontId="0" applyFont="1"/>
<xf fontId="3" applyFont="1"/>
<xf fontId="4" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf fontId="0" borderId="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf fontId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf fontId="5" borderId="2" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="5" borderId="2" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="166" fontId="5" applyNumberFormat="1" applyFont="1"/>
<xf fontId="4" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
<xf numFmtId="165" fontId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="left"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  function sheetXml(note, doc, model, draft) {
    const rows = [];
    const row = (number, list, height) => rows.push(`<row r="${number}"${height ? ` ht="${height}" customHeight="1"` : ''}>${list.join('')}</row>`);
    const text = (col, number, value, style) => `<c r="${colName(col)}${number}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    const blank = (col, number, style) => `<c r="${colName(col)}${number}" s="${style}"/>`;
    const num = (col, number, value, style) => value === null || value === undefined ? blank(col, number, style) : `<c r="${colName(col)}${number}" s="${style}"><v>${value.toString()}</v></c>`;
    const date = (col, number, iso, style) => serial(iso) === null ? blank(col, number, style) : `<c r="${colName(col)}${number}" s="${style}"><v>${serial(iso)}</v></c>`;
    const rate = doc.usd?.on ? model.parseRate(doc.usd.rate) : null;
    const cents = rate === null ? null : model.usdCents(note.totalVnd, rate);
    const fees = note.excelColumns;
    const totalCol = 6 + fees.length;
    row(1, [text(0, 1, `DEBIT NOTE  ·  账单${draft ? '  —  DRAFT · 草稿' : ''}`, S.title)], 22);
    const top = [['Debit Note No.  账单号', doc.number, S.valueBold], ['Issue Date  开单日期', null, S.dateValue], ['Billing Period  账单期间', note.period, S.value],
      ['From  开票方', doc.issuer?.name, S.value], ['To  客户', [doc.buyer?.legal, doc.buyer?.display].filter(Boolean).join('  ·  '), S.value],
      ['Exchange Rate  汇率', rate === null ? '' : `${rate.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} VND/USD${doc.usd?.source ? `  ·  ${doc.usd.source}` : ''}${model.dnDate(doc.usd?.date) ? `  ·  ${model.dnDate(doc.usd.date)}` : ''}`, S.value]];
    top.forEach(([label, value, style], index) => {
      const number = 2 + index;
      row(number, [text(0, number, label, S.label), index === 1 ? date(2, number, doc.issueDate, style) : text(2, number, value ?? '', style)]);
    });
    const head = [['NO.', '序号'], ['CONTAINER NO.', '柜号'], ['SHIPPER', '发货人'], ['DATE', '装柜日期'], ['FROM', '装柜地点'], ['TO', '目的港'],
      ...fees.map(fee => [fee.en, fee.cn]), ['TOTAL (VND)', '金额']];
    row(HEADER_ROW, head.map(([en, cn], col) => text(col, HEADER_ROW, `${en}\n${cn}`, col >= 6 ? S.headNum : S.head)), 30);
    let number = HEADER_ROW;
    for (const item of note.rows) {
      number++;
      row(number, [num(0, number, item.no, S.center), text(1, number, item.container, S.text), text(2, number, item.shipper ?? '', S.text), date(3, number, item.date, S.date),
        text(4, number, model.dnPlaceText(item.place), S.text), text(5, number, model.dnPlaceText(item.port), S.text), ...fees.map((fee, k) => num(6 + k, number, model.dnCell(fee.code, item), S.money)),
        num(totalCol, number, item.amountVnd, S.money)]);
    }
    for (const item of note.charges) {
      number++;
      const fee = model.DN_FEES.find(entry => entry.code === item.code);
      row(number, [blank(0, number, S.center), blank(1, number, S.text), text(2, number, `${fee.en}  ·  ${fee.cn}`, S.text), date(3, number, item.date, S.date),
        text(4, number, item.note, S.text), blank(5, number, S.text), ...fees.map((entry, k) => num(6 + k, number, model.dnCell(entry.code, item), S.money)),
        num(totalCol, number, item.amountVnd, S.money)]);
    }
    number++;
    row(number, [text(0, number, 'TOTAL  ·  合计', S.totalText), text(1, number, `${note.containerCount} containers  ·  ${note.containerCount}个柜`, S.totalText),
      ...[2, 3, 4, 5].map(col => blank(col, number, S.totalText)), ...fees.map((fee, k) => num(6 + k, number, fee.totalVnd, S.totalMoney)), num(totalCol, number, note.totalVnd, S.totalMoney)]);
    if (cents !== null) {
      number++;
      row(number, [text(totalCol - 2, number, `TOTAL (USD)  折合美元 @ ${rate.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`, S.label), `<c r="${colName(totalCol)}${number}" s="${S.usd}"><v>${model.usdText(cents).replace(/,/g, '')}</v></c>`]);
    }
    const widths = [6, 15, 22, 13, 18, 12, ...fees.map(fee => fee.code === 'LUMP_SUM' ? 14 : 13), 16];
    return { lastRow: number, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${HEADER_ROW}" topLeftCell="A${HEADER_ROW + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths.map((width, col) => `<col min="${col + 1}" max="${col + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
<autoFilter ref="A${HEADER_ROW}:${colName(totalCol)}${HEADER_ROW + note.rows.length + note.charges.length}"/>
<pageMargins left="0.45" right="0.45" top="0.4" bottom="0.6" header="0.2" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;L&amp;8${xml(doc.issuer?.name)} · Debit Note ${xml(doc.number)}&amp;R&amp;8Page &amp;P of &amp;N</oddFooter></headerFooter>
</worksheet>` };
  }

  function files(note, doc, model, draft = false) {
    const sheet = sheetXml(note, doc, model, draft);
    const name = 'Statement';
    const last = colName(6 + note.excelColumns.length);
    return {
      '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${name}!$A$${HEADER_ROW}:$${last}$${HEADER_ROW + note.rows.length + note.charges.length}</definedName><definedName name="_xlnm.Print_Area" localSheetId="0">${name}!$A$1:$${last}$${sheet.lastRow}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">${name}!$${HEADER_ROW}:$${HEADER_ROW}</definedName></definedNames></workbook>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': STYLES,
      'xl/worksheets/sheet1.xml': sheet.xml,
    };
  }

  // ---- Zip "stored" ----
  const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(entries) {
    const encoder = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const header = (size, write) => { const buffer = new Uint8Array(size); write(new DataView(buffer.buffer)); return buffer; };
    for (const [name, content] of Object.entries(entries)) {
      const nameBytes = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
      // 0x21 = 01/01/1980 00:00 (giờ DOS); bit 11 = tên UTF-8.
      const common = view => { view.setUint16(4, 20, true); view.setUint16(6, 0x0800, true); view.setUint16(8, 0, true);
        view.setUint16(10, 0, true); view.setUint16(12, 0x21, true); view.setUint32(14, crc, true);
        view.setUint32(18, data.length, true); view.setUint32(22, data.length, true); view.setUint16(26, nameBytes.length, true); };
      const local = header(30, view => { view.setUint32(0, 0x04034b50, true); common(view); });
      chunks.push(local, nameBytes, data);
      central.push(header(46, view => {
        view.setUint32(0, 0x02014b50, true); view.setUint16(4, 20, true);
        [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26].forEach(at => view.setUint16(at, new DataView(local.buffer).getUint16(at - 2, true), true));
        view.setUint16(28, nameBytes.length, true); view.setUint32(42, offset, true);
      }), nameBytes);
      offset += local.length + nameBytes.length + data.length;
    }
    const centralSize = central.reduce((size, part) => size + part.length, 0);
    const count = Object.keys(entries).length;
    const end = header(22, view => { view.setUint32(0, 0x06054b50, true); view.setUint16(8, count, true); view.setUint16(10, count, true);
      view.setUint32(12, centralSize, true); view.setUint32(16, offset, true); });
    const parts = [...chunks, ...central, end];
    const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  }

  const xlsx = (note, doc, { model, draft = false }) => zip(files(note, doc, model, draft));
  // Tên file: <số chứng từ>_<khách>_<yyyy-mm>; "/" trong số chứng từ thành "-"; chữ không phải ASCII bỏ đi.
  function baseName(doc, monthKey, draft = false) {
    const clean = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
      .replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    const number = clean(String(doc.number ?? '').replace(/\//g, '-')) || 'DEBIT-NOTE';
    return `${number}_${clean(doc.buyer?.display).slice(0, 40) || 'khach'}_${monthKey}${draft ? '_DRAFT' : ''}`;
  }

  return { xlsx, files, zip, crc32, baseName, serial };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteXlsx;
;
// @ts-check
/* DEBIT-NOTE-03: Debit Note mẫu v4 — một trang A4 ngang (docs/debit-note-v4/SPEC.md, trang mẫu docs/debit-note-v4/reference/).
 * Bốn khối: đầu trang + BILL TO | DOCUMENT, bảng container + dòng Total (ô Amount là số phải trả), PAYMENT INFORMATION |
 * ACCOUNT STATUS. Module này dựng chứng từ từ sổ V7 (hoặc từ dữ liệu mẫu), chạy 6 phép kiểm của SPEC mục 7, dựng HTML từng
 * trang với CSS chép từ trang mẫu, và chia trang theo chiều cao đo thật (SPEC mục 6). Mọi số tiền là BigInt VND; không số nào
 * nhập tay. Thông tin công ty, ngân hàng và tên phí Anh/Trung lấy từ cấu hình (GET /api/v7/debit-note/config), không viết
 * cứng ở đây. */
const DebitNoteV4 = (() => {
  'use strict';
  const { esc } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');

  // ---- Số, ngày, chữ ----
  const big = value => value === null || value === undefined || value === '' ? null : BigInt(String(value));
  const sum = list => list.reduce((total, value) => total + value, 0n);
  const group = digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // Ô tiền: phẩy ngăn nghìn, 0 là "–" (U+2013), số âm trong ngoặc; thiếu số để trống.
  function money(value) {
    if (value === null || value === undefined) return '';
    if (value === 0n) return '–';
    return value < 0n ? `(${group((-value).toString())})` : group(value.toString());
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const isoDay = value => /^\d{4}-\d{2}-\d{2}/.test(String(value ?? '')) ? String(value).slice(0, 10) : null;
  const dateText = iso => isoDay(iso) ? `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : null;
  const shortDate = iso => dateText(iso)?.slice(0, 6) ?? '';   // "04 Nov": ETD, ETA ở bản in, năm đã có ở Loading date
  const periodText = monthKey => `${MONTHS[Number(monthKey.slice(5, 7)) - 1]} ${monthKey.slice(0, 4)}`;
  // "02 Nov 2026" → "2026-11-02" (dữ liệu mẫu ghi ngày dạng in).
  function parseDateText(text) {
    const match = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(String(text ?? '').trim());
    const month = match ? MONTHS.indexOf(match[2]) + 1 : 0;
    return match && month ? `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}` : null;
  }
  // Bản gửi khách không có tiếng Việt (SPEC 4.3): chữ Latin bỏ dấu, chữ Trung giữ nguyên.
  const latin = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ').trim();
  // Tên hiển thị "SAMPLE 样本" → phần Latin và phần chữ Hán.
  function splitName(text) {
    const value = String(text ?? '').trim();
    const zh = (value.match(/[\p{Script=Han}（）]+/gu) ?? []).join(' ');
    return { en: latin(value.replace(/[\p{Script=Han}（）]+/gu, ' ')), zh };
  }
  const blank = value => value === null || value === undefined || String(value).trim() === '';
  const shown = (value, label) => blank(value) ? `[${label}]` : String(value);

  // ---- Cột phí ----
  // Cột của chứng từ: Unit price, bảy cột phí cố định của mẫu (DEBIT-NOTE-04), cột riêng khác của sổ (PHU-PHI-01), rồi Khác.
  // Mỗi cột mang mã loại phí (SoKhachV7Model.dnFeeCode) để lấy tên Anh/Trung và bề rộng ở cấu hình.
  function feeLabel(config, code) {
    const item = config?.fees?.[code];
    return { code, en: item?.en ?? `[${code}]`, cn: item?.cn ?? '', width: Number.isInteger(item?.width) ? item.width : 84 };
  }

  // DEBIT-NOTE-07: sổ có cột Cước tàu (khách tự trả hãng tàu, COT-CUOC-TAU-01) in cột tiền như file Excel khách đang nhận. Giá trọn gói
  // đã trừ cước tàu tách thành hai cột cộng được: DV hải quan (CUSTOMS) và Nội địa (DOMESTIC). Cước tàu (OCEAN) chỉ để khách đối
  // chiếu: không nằm trong `cells`, không vào Amount, in chữ xám. Chuyến chưa tách được thì phần còn lại của giá ở cột Unit price.
  const OCEAN = 'OCEAN_FREIGHT', OCEAN_PAID = 'OCEAN_PAID', PRICE_PARTS = ['CUSTOMS', 'DOMESTIC'];
  const rawValue = (row, code) => code === OCEAN ? row.ocean : row.cells[code];   // số đúng như có (undefined/null khi không có); ô in ra xem cellValue

  // ---- Dựng chứng từ từ sổ V7 (bản GET đang vẽ) ----
  // form: { number, issueDate, book (tên sổ), customer: { nameEn, nameZh, legal } } do người lập điền ở hộp.
  const originText = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  const originKey = value => originText(value).toLocaleLowerCase('vi');
  function fromLedger(ledger, monthKey, { model, feeTypes = [], feeColumnIds = [], config, form = /** @type {any} */ ({}), origin = null }) {
    const month = row => String(row.month ?? '').slice(0, 7);
    const selected = origin === null ? null : originKey(origin), origins = new Map();
    const names = new Map(feeTypes.map(type => [Number(type.id), type.name]));
    const codeOfType = id => model.dnFeeCode(names.get(Number(id)));
    // DEBIT-NOTE-04 (người dùng 13/11/2026): bảy cột phí của mẫu Excel (Storage, Trucking, Generator, Overstay, HC fee,
    // Cancellation, AMD) luôn in dù cả tháng bằng 0; phí thuộc loại nào vào đúng cột đó, không cần là cột riêng của sổ.
    // Cột riêng của sổ ngoài bảy loại (Insurance, Inspection…) và Other fees chỉ in khi có số.
    const always = model.DN_FEES.filter(fee => !fee.extra && fee.code !== 'LUMP_SUM').map(fee => fee.code);
    const own = [...new Set(feeColumnIds.map(codeOfType))].filter(code => code !== 'OTHER' && !always.includes(code));
    const named = [...always, ...own];
    const oceanId = feeColumnIds.find(id => codeOfType(id) === OCEAN) ?? null;   // sổ có cột Cước tàu (DEBIT-NOTE-07)
    const lineCode = line => line.code ?? (named.includes(codeOfType(line.fee_type_id)) ? codeOfType(line.fee_type_id) : 'OTHER');
    const issues = [];
    const rows = [];
    const add = (info, lines, unitVnd, ledgerVnd, feeOnly, vatVnd = /** @type {bigint | null} */ (null), trip = /** @type {any} */ (null)) => {
      const key = originKey(info.origin);
      if (!origins.has(key)) origins.set(key, originText(info.origin) || 'Chưa có kho / phí chung');
      if (selected !== null && selected !== key) return;
      const cells = { LUMP_SUM: feeOnly ? null : unitVnd };
      // VAT-SO-01: tháng sổ có VAT thì ô VAT là số máy chủ tính cho chuyến (Amount của sổ đã gồm VAT).
      if (form.vat === 'book' && vatVnd !== null) cells.VAT = vatVnd;
      let freight = /** @type {bigint | null} */ (null), paid = 0n;   // khoản Cước tàu của chuyến, số âm như sổ; phần công ty trả hộ (CUOC-TAU-TRA-HO-01): cộng vào Amount, trừ khỏi cột "khách tự trả"
      for (const line of Array.isArray(lines) ? lines : []) {
        const code = lineCode(line);
        if (code === OCEAN && !feeOnly) { freight = (freight ?? 0n) + (big(line.amount_vnd) ?? 0n); continue; }
        if (line.fee_type_id != null && codeOfType(line.fee_type_id) === OCEAN_PAID) paid += big(line.amount_vnd) ?? 0n;
        const at = code === OCEAN ? 'OTHER' : code;   // phí lẻ không có đơn giá để trừ vào
        cells[at] = (cells[at] ?? 0n) + big(line.amount_vnd);
      }
      if (oceanId !== null && !feeOnly && unitVnd !== null) {
        const parts = trip ? model.priceParts(trip, oceanId) : null;
        if (parts?.customs == null) cells.LUMP_SUM = unitVnd + (freight ?? 0n);
        else Object.assign(cells, { LUMP_SUM: 0n, CUSTOMS: parts.customs, DOMESTIC: parts.domestic });
      }
      const place = model.dnPlace(info.origin, model.DN_PLACES), pod = model.dnPlace(info.destination, model.DN_PORTS);
      rows.push({ feeOnly, container: feeOnly ? '' : model.containerCheck(info.container).id, line: latin(info.carrier), shipper: latin(info.shipper),
        consignee: latin(info.consignee), vessel: latin(info.ship?.vessel), etd: isoDay(info.ship?.etd), eta: isoDay(info.ship?.eta),
        date: isoDay(info.date), place: { text: latin(place.text), cn: place.cn, known: place.known }, pod: { text: latin(pod.text), cn: pod.cn, known: pod.known },
        cells, amount: ledgerVnd, missingPrice: !feeOnly && unitVnd === null, note: latin(info.note), ocean: freight === null ? null : -freight - paid, paid });
    };
    for (const row of ledger.legacy_rows ?? []) {
      if (row.kind !== 'trip' || month(row) !== monthKey || row.current?.deleted) continue;
      const cur = row.editable && row.current ? row.current : null, d = row.display ?? {};
      const unitVnd = cur ? big(cur.unit_price_vnd) : /^-?\d+$/.test(d.unit_price ?? '') ? big(d.unit_price) : null;
      const ledgerVnd = cur ? (cur.unit_price_vnd == null && cur.counted_vnd === '0' ? null : big(cur.counted_vnd))
        : (d.flags ?? []).includes('MISSING_PRICE') ? null : big(row.source_total_vnd);
      const info = cur ? { container: cur.container, carrier: cur.carrier, shipper: cur.shipper, date: cur.event_date, origin: cur.origin, destination: cur.destination }
        : { container: d.container, carrier: d.carrier, shipper: d.shipper, date: d.date, origin: d.from, destination: d.to };
      // VAT-SO-02: dòng sổ gốc của tháng có VAT: Amount của sổ = số đang tính của dòng + VAT máy chủ trả.
      const vatVnd = ledgerVnd === null ? null : big(row.vat_vnd);
      add(info, row.fee_lines, unitVnd, ledgerVnd === null ? null : ledgerVnd + (vatVnd ?? 0n), !info.container, vatVnd, cur ? row : null);
    }
    let pendingCount = 0;
    // CONSIGNEE-01: chữ CONSIGNEE của booking cho chuyến web ghép chắc (phần `consignee` của GET); dòng sổ gốc để trống.
    const consignees = ledger.consignee?.trips ?? {};
    // DEBIT-NOTE-08: tên tàu, ETD, ETA của booking, cùng cách ghép (phần `vessel` của GET).
    const ships = ledger.vessel?.trips ?? {};
    for (const trip of ledger.trips ?? []) {
      if (month(trip) !== monthKey || trip.deleted) continue;
      if (trip.status !== 'confirmed') { if (trip.status === 'pending_review' && (selected === null || selected === originKey(trip.origin))) pendingCount++; continue; }
      const info = { container: trip.container, carrier: trip.carrier, shipper: trip.shipper, consignee: consignees[String(trip.id)], ship: ships[String(trip.id)],
        date: trip.event_date, origin: trip.origin, destination: trip.destination };
      add(info, trip.fee_lines, trip.is_missing_price ? null : big(trip.unit_price_vnd), trip.is_missing_price ? null : big(trip.amount_vnd), trip.is_fee_only === true,
        trip.is_missing_price ? null : big(trip.vat_vnd), trip);
    }
    // DEBIT-NOTE-06 (người dùng 03/12/2026): điều chỉnh cả tháng là khoản ngoài container người dùng thêm riêng, Sổ khách đã
    // hiện nó thành một dòng của tháng; chứng từ cũng vậy: mỗi điều chỉnh một dòng phí lẻ (Additional charge, không ngày), số
    // vào cột Other fees và cộng vào Total; ghi chú của điều chỉnh in sau nhãn, bỏ dấu (người dùng 03/12/2026). Điều chỉnh của
    // một chuyến hay dòng sổ gốc không thuộc loại này.
    for (const adjustment of ledger.adjustments ?? []) {
      if (month(adjustment) !== monthKey || adjustment.trip_id != null || adjustment.legacy_row_id != null) continue;
      const amount = big(adjustment.amount_vnd);
      add({ container: '', note: adjustment.note }, [{ code: 'OTHER', amount_vnd: amount }], null, amount, true);
    }
    // Bảng có gì xuất nấy (người dùng 12/11/2026): chuyến chưa có giá không chặn, in Unit price và Amount trống.
    if (pendingCount) issues.push({ level: 'info', text: `${pendingCount} chuyến đang CHỜ KIỂM không lên chứng từ.` });

    // Sổ có cột Cước tàu: bảy cột phí của mẫu chỉ in khi có số, như Sổ khách ẩn cột chung còn trống của sổ này; Unit price chỉ in khi
    // còn chuyến chưa tách được (DEBIT-NOTE-07).
    const split = rows.some(row => row.cells.CUSTOMS !== undefined);
    const codes = oceanId === null ? ['LUMP_SUM', ...named, 'OTHER'] : ['LUMP_SUM', ...named.filter(code => code !== OCEAN), 'OTHER', ...PRICE_PARTS, OCEAN];
    const doc = assemble({ rows, codes, always: oceanId === null ? ['LUMP_SUM', ...always] : split ? [] : ['LUMP_SUM'], config, monthKey, form });
    // Tháng đã ghi theo cước tàu mà còn chuyến có giá chưa có cước tàu: Amount của chuyến đó đang gồm cả cước tàu.
    const priced = rows.filter(row => !row.feeOnly && !row.missingPrice);
    doc.oceanMissing = priced.some(row => row.ocean !== null) ? priced.filter(row => row.ocean === null).length : 0;
    // CONSIGNEE-01: sổ có phần `consignee` (máy chủ chỉ gửi cho sổ được chọn) thì bảng có cột Consignee sau Shipper.
    doc.consignee = ledger.consignee != null;
    // DEBIT-NOTE-08: tháng có số liệu tàu thì cột Vessel thay Line và Shipper (file Excel khách đang nhận không có hai cột đó), thêm ETD, ETA.
    const unshipped = rows.filter(row => !row.feeOnly && !(row.vessel && row.etd && row.eta)).length;
    doc.vessel = rows.some(row => row.vessel || row.etd || row.eta);
    doc.vesselMissing = doc.vessel ? unshipped : 0;
    doc.vesselUnread = ledger.vessel?.unavailable === true;
    doc.origins = [...origins].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    doc.origin = selected;
    doc.originLabel = selected === null ? null : origins.get(selected) ?? originText(origin);
    if (selected !== null) {
      doc.showAccount = false;
      if (!rows.length) issues.push({ level: 'block', text: 'Kho đã chọn không có dòng nào để xuất.' });
    }
    doc.issues.push(...issues);
    // Không còn cảnh báo nơi/cảng ngoài danh mục hay số container sai ISO 6346 (người dùng 12/11/2026: "bảng có gì thì xuất đó").

    // ACCOUNT STATUS: số của tháng lấy nguyên từ máy chủ (months[]). Opening = nợ trước tháng công nợ; Payments received =
    // phiếu thu và cấn trừ của tháng (received_vnd); Adjustments = phát sinh của tháng trên sổ − số của chứng từ, dòng riêng,
    // chỉ in khi khác 0 (DEBIT-NOTE-05, người dùng 02/12/2026, thay việc gộp vào Payments của DEBIT-NOTE-03). Điều chỉnh cả
    // tháng đã lên bảng (DEBIT-NOTE-06) nên không còn nằm ở đây; dòng này chỉ còn phần phát sinh khác không lên bảng (như điều
    // chỉnh của một chuyến). Outstanding = còn nợ cuối tháng.
    const item = (ledger.months ?? []).find(row => month(row) === monthKey);
    // Máy chủ không có số của tháng thì các ô ACCOUNT STATUS để trống, không chặn (12/11/2026).
    const opening = big(item?.prior_months_vnd), charges = big(item?.charges_vnd), received = big(item?.received_vnd), end = big(item?.end_of_month_vnd);
    const total = doc.total.amount;
    const adjustments = charges === null || total === null ? null : charges - total;
    const payments = received;
    const inMonth = value => String(value ?? '').slice(0, 7) === monthKey;
    const paidDays = [...(ledger.receipts ?? []).filter(row => inMonth(row.date) && row.voided_by_event == null && row.void_reason == null),
      ...(ledger.outgoing_offsets ?? []).filter(row => inMonth(row.date) && row.voided_by_event == null && row.void_reason == null)]
      .map(row => isoDay(row.date)).filter(Boolean).sort();
    doc.account = { opening, openingDate: `${monthKey}-01`, thisNote: total, adjustments, payments, paymentsDate: paidDays.at(-1) ?? null, outstanding: end };
    return doc;
  }

  // ---- Dựng chứng từ từ dữ liệu mẫu (docs/debit-note-v4/data/*.json) ----
  const SAMPLE_KEYS = { lump_sum: 'LUMP_SUM', storage: 'STORAGE', generator_electricity: 'GENSET', overstay: 'OVERSTAY', hc_fee: 'HC_FEE' };
  function fromSample(data, config) {
    const rows = data.containers.map(item => ({ feeOnly: false, container: item.container_no, line: item.line, shipper: item.shipper,
      date: parseDateText(item.loading_date), place: { text: item.loading_place, cn: '', known: true }, pod: { text: item.pod, cn: '', known: true },
      cells: Object.fromEntries(Object.entries(SAMPLE_KEYS).map(([key, code]) => [code, big(item[key])])), amount: big(item.amount) }));
    const period = data.document.billing_period, monthKey = `${/** @type {RegExpExecArray} */ (/\d{4}/.exec(period))[0]}-${String(MONTHS.indexOf(period.slice(0, 3)) + 1).padStart(2, '0')}`;
    const doc = assemble({ rows, codes: Object.values(SAMPLE_KEYS), config, monthKey,
      form: { number: data.document.debit_note_no, issueDate: data.document.issue_date,
        customer: { nameEn: data.customer.name_en, nameZh: data.customer.name_zh, legal: data.customer.legal_name_address } } });
    const status = data.account_status;
    const opening = big(status.opening_balance), payments = big(status.payments_received), total = doc.total.amount;
    doc.account = { opening, openingDate: parseDateText(status.opening_date), thisNote: total, adjustments: 0n, payments, paymentsDate: parseDateText(status.payments_date),
      outstanding: /** @type {bigint} */ (opening) + total - /** @type {bigint} */ (payments) };
    return doc;
  }

  // Số một dòng góp vào Total: Amount của sổ; dòng chưa có giá (Amount trống) góp các ô phí đang in (12/11/2026: Total cộng mọi ô in ra).
  const rowTotal = row => row.amount ?? sum(Object.values(row.cells).filter(value => value !== null));
  // Ô in ở một cột phí: ô Unit price (và VAT) của phí lẻ và của chuyến chưa có giá để trống, ô phí không có thì in "–" (0).
  // Cước tàu, DV hải quan, Nội địa (DEBIT-NOTE-07) chưa có số thì để trống, không phải 0.
  const cellValue = (row, code) => rawValue(row, code) ?? (code === OCEAN || PRICE_PARTS.includes(code)
    || ((code === 'LUMP_SUM' || code === 'VAT') && (row.feeOnly || row.amount === null || row.missingPrice)) ? null : 0n);
  // Chữ của dòng phí lẻ (không container): nhãn chung, dòng điều chỉnh cả tháng có ghi chú thì thêm ghi chú (DEBIT-NOTE-06).
  const extraLabel = row => `Additional charge · 附加费用${row.note ? ` · ${row.note}` : ''}`;
  // Dòng Adjustments của ACCOUNT STATUS chỉ in khi tháng có chênh (khác 0); bản in và Excel dùng chung (DEBIT-NOTE-05).
  const hasAdjustments = account => typeof account?.adjustments === 'bigint' && account.adjustments !== 0n;

  // ---- VAT 8% (VAT-DEBIT-01, người dùng 29/11/2026) ----
  // Người xuất chọn ở hộp: không VAT | 'price' (8% × Unit price) | 'row' (8% × cả dòng: giá + phí, trừ cước tàu trả hộ) | 'book' (tháng sổ có VAT,
  // VAT-SO-01: dòng đã mang VAT của sổ, không tính lại). VAT làm tròn tới đồng ở
  // từng dòng (nửa lên, số âm đối xứng), là một cột trước Amount; Amount và Total đã gồm VAT. Dòng chưa có giá: ô VAT trống.
  const VAT_RATE = 8n;
  const VAT_BASES = ['price', 'row'];
  const vatOf = base => (base < 0n ? -1n : 1n) * ((((base < 0n ? -base : base) * VAT_RATE) + 50n) / 100n);
  function addVat(rows, base) {
    return rows.map(row => {
      if (row.amount === null) return { ...row, cells: { ...row.cells, VAT: null } };
      const vat = vatOf(base === 'price' ? sum(['LUMP_SUM', ...PRICE_PARTS].map(code => row.cells[code] ?? 0n)) : row.amount - (row.paid ?? 0n));
      return { ...row, cells: { ...row.cells, VAT: vat }, amount: row.amount + vat };
    });
  }

  // Phần chung: xếp dòng, đánh số, chọn cột (cột trong always luôn hiện; cột phí khác có ô khác 0 trên cả chứng từ mới hiện), cộng Total.
  function assemble({ rows: source, codes: baseCodes, always: baseAlways = ['LUMP_SUM'], config, monthKey, form }) {
    const vat = VAT_BASES.includes(form.vat) || form.vat === 'book' ? form.vat : null;
    const rows = vat && vat !== 'book' ? addVat(source, vat) : source;
    const codes = vat ? [...baseCodes, 'VAT'] : baseCodes, always = vat ? [...baseAlways, 'VAT'] : baseAlways;
    const key = row => row.date ?? '9999-99-99';
    const containers = rows.filter(row => !row.feeOnly).sort((a, b) => key(a).localeCompare(key(b)) || a.container.localeCompare(b.container));
    const extras = rows.filter(row => row.feeOnly).sort((a, b) => key(a).localeCompare(key(b)));
    const ordered = [...containers.map((row, index) => ({ ...row, no: index + 1 })), ...extras.map(row => ({ ...row, no: null }))];
    const used = codes.filter(code => always.includes(code) || ordered.some(row => (rawValue(row, code) ?? 0n) !== 0n));
    // memo: cột chỉ để đối chiếu, không cộng vào Amount.
    const columns = used.map(code => code === 'VAT' ? { code, en: `VAT ${VAT_RATE}%`, cn: '增值税', width: 84 }
      : { ...feeLabel(config, code), ...(code === OCEAN ? { memo: true } : {}) });
    const columnTotal = code => sum(ordered.map(row => rawValue(row, code) ?? 0n));
    const customer = form.customer ?? {};
    const company = config?.company ?? {}, payment = config?.payment ?? {};
    return {
      // Tên sổ trên web cho tiêu đề và tên file (27/11/2026); không có (dữ liệu mẫu) thì lấy tên khách tiếng Anh.
      book: latin(form.book) || latin(customer.nameEn) || '[Book]', monthShort: MONTHS[Number(monthKey.slice(5, 7)) - 1],
      monthKey, period: periodText(monthKey), number: form.number ?? null, issueDate: isoDay(form.issueDate), currency: 'VND',
      company: { name: company.name, address: company.address, taxId: company.tax_id, tel: company.tel, email: company.email },
      payment: { beneficiary: payment.beneficiary, bank: payment.bank, accountLabelEn: payment.account_label_en ?? 'Account',
        accountLabelCn: payment.account_label_cn ?? '账号', account: payment.account, swift: payment.swift },
      customer: { nameEn: latin(customer.nameEn), nameZh: String(customer.nameZh ?? '').trim(), legal: latin(customer.legal) },
      showPlaceCn: config?.show_place_cn === true,
      // ACCOUNT STATUS tùy chọn (người dùng 12/11/2026: người xuất muốn thì tích). Không truyền thì in như trước.
      // VAT tự chọn khi sổ không cộng VAT: số của sổ không khớp chứng từ, nên không in khối này (VAT-DEBIT-01). VAT theo sổ
      // (VAT-SO-01): số sổ và chứng từ cùng gồm VAT, in được.
      showAccount: form.accountStatus !== false && (!vat || vat === 'book'), vat,
      columns, rows: ordered,
      total: { cells: Object.fromEntries(used.map(code => [code, columnTotal(code)])), amount: sum(ordered.map(rowTotal)),
        count: containers.length },
      oceanMissing: 0, account: /** @type {any} */ (null), issues: /** @type {{ level: string, text: string }[]} */ ([]),
    };
  }

  // ---- Sáu phép kiểm (SPEC mục 7). Sai phép nào thì không xuất; câu báo nêu phép và các con số. ----
  function checks(doc) {
    const out = [];
    const fail = (rule, text) => out.push({ level: 'block', rule, text: `Phép ${rule}: ${text}` });
    const visible = doc.columns.filter(column => !column.memo).map(column => column.code);   // cột cộng vào Amount
    for (const row of doc.rows) {
      const parts = Object.values(row.cells).filter(value => value !== null);
      const expected = sum(parts);
      if (row.amount !== null && row.amount !== expected)
        fail(1, `dòng ${row.no ?? row.date ?? ''} ${row.container || 'phí lẻ'}: Amount ${money(row.amount) || '(trống)'} ≠ ${visible.filter(code => row.cells[code] != null).map(code => money(row.cells[code])).join(' + ')} = ${money(expected)}.`);
      const hidden = Object.keys(row.cells).filter(code => !visible.includes(code) && row.cells[code] !== null && row.cells[code] !== 0n);
      if (hidden.length) fail(1, `dòng ${row.no ?? ''} ${row.container}: có phí ở cột không hiện (${hidden.join(', ')}).`);
    }
    const rowsTotal = sum(doc.rows.map(rowTotal));
    if (doc.total.amount === null || doc.total.amount !== rowsTotal)
      fail(2, `Total Amount ${money(doc.total.amount) || '(trống)'} ≠ tổng Amount các dòng ${money(rowsTotal)}.`);
    const columnsTotal = sum(visible.map(code => doc.total.cells[code] ?? 0n));
    for (const code of visible) {
      const real = sum(doc.rows.map(row => row.cells[code] ?? 0n));
      if (doc.total.cells[code] !== real) fail(3, `tổng cột ${code} in ${money(doc.total.cells[code])} ≠ cộng các dòng ${money(real)}.`);
    }
    if (doc.total.amount === null || columnsTotal !== doc.total.amount)
      fail(3, `tổng các cột phí ${money(columnsTotal)} ≠ Total Amount ${money(doc.total.amount) || '(trống)'}.`);
    const count = doc.rows.filter(row => !row.feeOnly).length;
    if (count !== doc.total.count) fail(4, `có ${count} dòng container nhưng dòng Total ghi ${doc.total.count} containers.`);
    const account = doc.account ?? {};
    // Phép 5 và 6 kiểm số của ACCOUNT STATUS: không in khối đó thì không kiểm.
    if (doc.showAccount !== false && (account.thisNote === null || account.thisNote === undefined || account.thisNote !== doc.total.amount))
      fail(5, `This debit note ${money(account.thisNote) || '(trống)'} ≠ Total Amount ${money(doc.total.amount) || '(trống)'}.`);
    const parts = [account.opening, account.thisNote, account.adjustments, account.payments, account.outstanding];
    // Máy chủ thiếu số của tháng (ô trống) thì không kiểm phép 6.
    if (doc.showAccount !== false && !parts.some(value => value === null || value === undefined)
        && account.opening + account.thisNote + account.adjustments - account.payments !== account.outstanding)
      fail(6, `Opening ${money(account.opening) || '(trống)'} + This debit note ${money(account.thisNote) || '(trống)'}`
        + `${hasAdjustments(account) ? ` + Adjustments ${money(account.adjustments)}` : ''} − Payments ${money(account.payments) || '(trống)'} ≠ Outstanding ${money(account.outstanding) || '(trống)'}.`);
    if (!doc.rows.length) out.push({ level: 'block', rule: 0, text: 'Tháng này không có chuyến nào để lập chứng từ.' });
    return [...doc.issues, ...out];
  }

  // ---- HTML (CSS chép từ docs/debit-note-v4/reference/*.html, SPEC mục 4–5) ----
  const FONT = "'Times New Roman', 'Liberation Serif', Tinos, SimSun, 'Songti SC', 'Noto Serif CJK SC', 'Noto Serif SC', serif";
  const PAGE = `width: 297mm; height: 210mm; box-sizing: border-box; background: #FFFFFF; font-family: ${FONT}; font-size: 12px; line-height: 18px; color: #1F2933; font-variant-numeric: tabular-nums; display: flex; flex-direction: column`;
  const GAP = '<div style="flex: 1 1 0; min-height: 10px; max-height: 20px"></div>';
  const GROW = '<div style="flex: 1 1 0; min-height: 10px"></div>';
  const RULE = '<div data-rule style="flex: none; margin: 0 40px; border-top: 2px solid #14304F"></div>';
  const LABEL = 'font-size: 11px; line-height: 16px; color: #5F6B7A';
  const SEC = 'font-weight: 700; letter-spacing: 0.6px';
  const NUM = 'text-align: right; padding-left: 8px';
  // Nền dòng không container (phí lẻ, điều chỉnh cả tháng), người dùng 03/12/2026 (DEBIT-NOTE-06): nhạt hơn nền tiêu đề
  // #E6EBF2 để khách thấy nhóm khoản ngoài container mà tiêu đề bảng vẫn nổi nhất.
  const EXTRA_BG = '#F2F5F8';
  // Ô chữ: chữ dài xuống dòng trong ô (dòng cao lên, phép đo chia trang tính được), không tràn sang cột bên.
  const TEXT = 'min-width: 0; overflow-wrap: anywhere';
  const COL_GAP = 12;   // khoảng hở bên phải mỗi cột chữ
  const CELL = `${TEXT}; padding-right: ${COL_GAP}px`;
  // Cột chữ (SPEC 4.2, không có B/L no. theo người dùng 10/11/2026): No., Container no., Line, Shipper (co giãn),
  // Loading date, Loading place, POD. Bề rộng tự cân theo chữ dài nhất của chứng từ (người dùng 12/11/2026: cột cố định làm
  // "COSCO" dính sang Shipper, số container dính sang Line), mỗi cột chữ chừa COL_GAP bên phải.
  const TEXT_COLUMNS = [['No.', '序号', '28px', 'text-align: right'], ['Container no.', '柜号', 'auto', `padding-left: 10px; padding-right: ${COL_GAP}px`],
    ['Line', '船东', 'auto', `padding-right: ${COL_GAP}px`], ['Shipper', '发货人', '1fr', `padding-right: ${COL_GAP}px`],
    ['Loading date', '装柜日期', 'auto', `padding-right: ${COL_GAP}px`], ['Loading place', '装柜地点', 'auto', `padding-right: ${COL_GAP}px`],
    ['POD', '目的港', 'auto', `padding-right: ${COL_GAP}px`]];
  // CONSIGNEE-01: cột Consignee co giãn như Shipper, ngay sau Shipper; chỉ có khi doc.consignee. Hai cột chia đều chỗ còn lại.
  const CONSIGNEE_COLUMN = ['Consignee', '收货人', '1fr', `padding-right: ${COL_GAP}px`];
  // DEBIT-NOTE-08: có doc.vessel thì Vessel (co giãn) thay Line và Shipper, đủ chỗ cho một dòng mỗi container; thêm ETD, ETA.
  const VESSEL_COLUMN = ['Vessel', '船名航次', '1fr', `padding-right: ${COL_GAP}px`];
  const SHIP_DATE_COLUMNS = [['ETD', '开船日', 'auto', `padding-right: ${COL_GAP}px`], ['ETA', '到港日', 'auto', `padding-right: ${COL_GAP}px`]];
  const textColumns = doc => [...TEXT_COLUMNS.slice(0, 2), ...(doc.vessel ? [VESSEL_COLUMN] : TEXT_COLUMNS.slice(2, 4)), ...(doc.consignee ? [CONSIGNEE_COLUMN] : []),
    TEXT_COLUMNS[4], ...(doc.vessel ? SHIP_DATE_COLUMNS : []), ...TEXT_COLUMNS.slice(5)];
  // Tên tiếng Trung nằm cùng dòng, bên phải tên Latin (người dùng 11/11/2026). Không đủ chỗ (Shipper dưới SHIPPER_MIN) thì
  // chữ hai cột nơi/cảng thu nhỏ đều, nhỏ nhất 75% (9px), vẫn một dòng; cờ tắt thì hai cột này hẹp lại và chữ xuống dòng.
  const placeLine = place => [place.text, place.cn].filter(Boolean).join(' ');
  // Ước bề rộng chữ serif khi không có trình duyệt để đo (Node): chữ hoa ~0.67em, số 0.5em, chữ thường ~0.46em, chữ Hán 1em.
  const estimate = (text, size = 12, bold = false) => [...String(text)].reduce((sum, ch) => sum + (/[\p{Script=Han}—（）]/u.test(ch) ? 1
    : /[A-Z]/.test(ch) ? 0.67 : /\d/.test(ch) ? 0.5 : /[a-z]/.test(ch) ? 0.46 : /\s/.test(ch) ? 0.25 : 0.4), 0) * size * (bold ? 1.08 : 1);
  const ROW_WIDTH = 1034, SHIPPER_MIN = 72, NO_WIDTH = 28, AMOUNT_WIDTH = 84, SPREAD_MAX = 48;
  // DEBIT-NOTE-04: bảy cột phí luôn in nên bảng thường không vừa A4 ngang ở cỡ chữ 12px. Thử lần lượt từng bậc, bậc đầu
  // tiên vừa thì dùng: (1) cột phí theo bề rộng cấu hình — chứng từ ít cột in như cũ; (2) cột phí hẹp theo số dài nhất của cột,
  // tiêu đề xuống dòng theo từ; (3) chữ cả bảng thu nhỏ đều từng 5%, nhỏ nhất ZOOM_MIN — như Excel "vừa một trang ngang";
  // (4) tên tiếng Trung của nơi/cảng xuống dòng dưới tên Latin, thử lại cỡ chữ từ 100%. "Vừa" = Shipper còn SHIPPER_MIN và
  // nơi/cảng không phải co quá mức: chữ Trung cùng dòng co tới 9px thật; cờ tắt thì bậc 1 như trước (chữ xuống dòng, hẹp nhất
  // 50%), từ bậc 2 phải đủ bề rộng tự nhiên. Không bậc nào vừa thì dùng bậc cuối, nơi/cảng co hết mức.
  const ZOOM_MIN = 0.8;
  const ZOOMS = [1, 0.95, 0.9, 0.85, ZOOM_MIN];
  const STAGES = [{ zoom: 1, compact: false }, ...ZOOMS.map(zoom => ({ zoom, compact: true })), ...ZOOMS.map(zoom => ({ zoom, compact: true, stack: true }))];
  const layouts = new WeakMap();
  function layoutAt(doc, measure, { zoom, compact, stack = false }) {
    const width = (text, size, bold = false) => measure(text, size * zoom, bold);
    const rows = doc.rows.filter(row => !row.feeOnly);
    const head = (/** @type {string[]} */ [en, cn]) => Math.max(width(en, 11, true), width(cn, 11));
    const naturalOf = (column, texts, extra = 0) => Math.ceil(Math.max(head(column), ...texts.map(text => width(text, 12)))) + COL_GAP + extra;
    const natural = (index, texts, extra = 0) => naturalOf(TEXT_COLUMNS[index], texts, extra);
    stack = stack && doc.showPlaceCn;
    const placeOf = place => stack ? [place.text ?? '', place.cn ?? ''] : [(doc.showPlaceCn ? placeLine(place) : place.text) ?? ''];
    const layout = {
      zoom, compact, stack, no: Math.ceil(NO_WIDTH * zoom), amount: Math.ceil(AMOUNT_WIDTH * zoom),
      container: natural(1, rows.map(row => row.container ?? ''), 10), line: doc.vessel ? 0 : natural(2, rows.map(row => row.line ?? '')),
      date: natural(4, doc.rows.map(row => dateText(row.date) ?? '')), place: natural(5, rows.flatMap(row => placeOf(row.place))),
      pod: natural(6, rows.flatMap(row => placeOf(row.pod))), scale: 1,
      etd: doc.vessel ? naturalOf(SHIP_DATE_COLUMNS[0], rows.map(row => shortDate(row.etd))) : 0,
      eta: doc.vessel ? naturalOf(SHIP_DATE_COLUMNS[1], rows.map(row => shortDate(row.eta))) : 0,
    };
    // Cột phí hẹp: vừa số dài nhất (kể cả số Total in đậm), tiêu đề Anh tối đa hai dòng (chỗ ngắt cân nhất), tên Trung một dòng
    // khi ≤ 4 chữ, dài hơn thì hai dòng.
    const twoLines = (text, size = 11, bold = true) => {
      const words = String(text ?? '').split(/\s+/).filter(Boolean), line = list => width(list.join(' '), size, bold);
      return words.length < 2 ? line(words) : Math.min(...words.slice(1).map((_, index) => Math.max(line(words.slice(0, index + 1)), line(words.slice(index + 1)))));
    };
    const cnHead = text => { const chars = [...String(text ?? '')]; return width(chars.slice(0, chars.length <= 4 ? chars.length : Math.ceil(chars.length / 2)).join(''), 11); };
    const feeNatural = column => Math.ceil(Math.max(twoLines(column.en), cnHead(column.cn),
      ...doc.rows.map(row => width(money(cellValue(row, column.code)), 12)), width(money(doc.total.cells[column.code] ?? null), 12, true))) + 8;
    layout.fees = doc.columns.map(column => compact ? Math.min(column.width, feeNatural(column)) : column.width);
    layout.fixed = layout.no + layout.container + layout.line + layout.date + layout.etd + layout.eta + layout.amount + layout.fees.reduce((total, value) => total + value, 0);
    layout.shipperMin = Math.ceil(SHIPPER_MIN * zoom);
    // Chữ Trung cùng dòng co tới 9px thật (người dùng 11/11/2026) — bảng đã thu nhỏ thì tỉ lệ co còn ít hơn.
    const sameLine = layout.sameLine = doc.showPlaceCn && !stack;
    layout.minRatio = sameLine ? Math.min(1, 0.75 / zoom) : 0.5;
    // Bậc 1 (bố cục cũ) chấp nhận nơi/cảng co tới minRatio như trước; từ bậc 2 thì cờ tắt không bóp nơi/cảng (tiêu đề sẽ tràn),
    // chữ Trung cùng dòng vẫn được co tới 9px.
    const shrunk = value => compact && !sameLine ? value : Math.floor((value - COL_GAP) * layout.minRatio) + COL_GAP;
    layout.shipper = doc.vessel ? naturalOf(VESSEL_COLUMN, rows.map(row => row.vessel)) : natural(3, rows.map(row => row.shipper ?? ''));
    layout.consignee = doc.consignee ? Math.ceil(Math.max(head(CONSIGNEE_COLUMN), ...rows.map(row => width(row.consignee ?? '', 12)))) + COL_GAP : 0;
    // Bố cục mới với tên Trung cùng dòng: Shipper phải được tới gấp đôi tối thiểu (tên dài hai dòng thay vì bốn), không thì
    // bậc sau cho tên Trung xuống dòng tốt hơn. Có cột Consignee thì cột đó cũng cần chừng ấy (CONSIGNEE-01).
    const want = natural => compact && sameLine ? Math.min(natural, 2 * layout.shipperMin) : layout.shipperMin;
    // Tên tàu không bẻ nhỏ như Shipper: một dòng, tới bậc tên Trung xuống dòng thì được hai dòng (DEBIT-NOTE-08).
    const vesselWant = () => stack ? Math.ceil(Math.max(head(VESSEL_COLUMN), ...rows.map(row => twoLines(row.vessel, 12, false)))) + COL_GAP : layout.shipper;
    layout.shipperWant = (doc.vessel ? vesselWant() : want(layout.shipper)) + (doc.consignee ? want(layout.consignee) : 0);
    layout.fits = layout.fixed + layout.shipperWant + shrunk(layout.place) + shrunk(layout.pod) <= ROW_WIDTH;
    return layout;
  }
  // Bề rộng các cột của một chứng từ. measure(text, size, bold) đo thật trong trình duyệt (split gọi trước khi chia trang);
  // không có thì ước. Kết quả giữ theo doc để phép chia trang và bản in dùng cùng một bố cục.
  function columnLayout(doc, measure = /** @type {((text: any, size: number, bold?: boolean) => number) | null} */ (null)) {
    if (!measure && layouts.has(doc)) return layouts.get(doc);
    const width = measure ?? estimate;
    let layout;
    for (const stage of STAGES) {
      layout = layoutAt(doc, width, stage);
      if (layout.fits) break;
    }
    // Nơi/cảng co chữ nhường chỗ cho Shipper (shipperWant), không dưới minRatio.
    const room = ROW_WIDTH - layout.fixed - layout.shipperWant, need = layout.place + layout.pod;
    if (need > room) {
      // Tỉ lệ tính trên phần chữ (khoảng hở COL_GAP giữ nguyên), làm tròn xuống để hai cột không vượt phần còn lại.
      const ratio = Math.max(layout.minRatio, (room - 2 * COL_GAP) / (need - 2 * COL_GAP));
      if (layout.sameLine) layout.scale = ratio;
      layout.place = Math.floor((layout.place - COL_GAP) * ratio) + COL_GAP;
      layout.pod = Math.floor((layout.pod - COL_GAP) * ratio) + COL_GAP;
    } else {
      // Còn dư sau khi Shipper đủ một dòng: chia đều cho các cột chữ (tối đa SPREAD_MAX mỗi cột) để khoảng cách giữa các cột
      // đều nhau, không dồn hết vào sau Shipper; phần lẻ còn lại Shipper (1fr) nhận.
      const spare = ROW_WIDTH - layout.fixed - need - layout.shipper - layout.consignee;
      const keys = ['container', ...(doc.vessel ? ['date', 'etd', 'eta'] : ['line', 'date']), 'place', 'pod'];
      const share = spare > 0 ? Math.min(SPREAD_MAX, Math.floor(spare / (keys.length + 1))) : 0;
      for (const key of keys) layout[key] += share;
    }
    layouts.set(doc, layout);
    return layout;
  }
  // Đo bằng canvas của document đích (khung xem trước, khung in, trang Playwright): cùng font với trang.
  function fitColumns(doc, target) {
    const context = target.createElement?.('canvas')?.getContext?.('2d');
    if (!context?.measureText) return columnLayout(doc);
    return columnLayout(doc, (text, size, bold = false) => { context.font = `${bold ? '700 ' : ''}${size}px ${FONT}`; return context.measureText(String(text)).width; });
  }
  const gridOf = doc => {
    const layout = columnLayout(doc);
    return [`${layout.no}px`, `${layout.container}px`, ...(doc.vessel ? [] : [`${layout.line}px`]), '1fr', ...(doc.consignee ? ['1fr'] : []), `${layout.date}px`,
      ...(doc.vessel ? [`${layout.etd}px`, `${layout.eta}px`] : []), `${layout.place}px`, `${layout.pod}px`,
      ...layout.fees.map(fee => `${fee}px`), `${layout.amount}px`].join(' ');
  };
  const MEMO = '; color: #5F6B7A; font-weight: 400';   // cột chỉ để đối chiếu: chữ xám, không đậm cả ở dòng Total
  const moneySpan = (value, extra = '') => `<span style="${NUM}${value !== null && value < 0n ? '; margin-right: -0.333em' : ''}${extra}">${money(value)}</span>`;
  const pair = (label, value, bold = false) => `<div style="display: flex; align-items: baseline"><span style="width: 136px; flex: none; color: #5F6B7A">${esc(label)}</span>`
    + `<span${bold ? ' style="font-weight: 700"' : ''}>${esc(value)}</span></div>`;
  const section = (lines, body) => `<div style="display: grid; grid-template-columns: 120px 1fr; align-items: baseline"><div style="${LABEL}">${lines.map((line, index) =>
    `<div${line.bold ? ` style="${SEC}"` : ''}${index === 0 ? ' data-lab' : ''}>${esc(line.text)}</div>`).join('')}</div><div>${body}</div></div>`;
  const placeText = (doc, place) => {
    if (!doc.showPlaceCn) return esc(place.text);
    const { scale, zoom, stack } = columnLayout(doc);
    // Bậc cuối của DEBIT-NOTE-04: tên Trung xuống dòng dưới tên Latin thay vì thu nhỏ thêm.
    if (stack) return [place.text, place.cn].filter(Boolean).map(text => `<span style="display: block">${esc(text)}</span>`).join('');
    return `<span style="white-space: nowrap${scale < 1 ? `; font-size: ${Math.round(120 * scale * zoom) / 10}px` : ''}">${esc(placeLine(place))}</span>`;
  };

  function letterhead(doc, compact) {
    const c = doc.company;
    const second = compact
      ? `Debit Note No. 账单号 ${shown(doc.number, 'Debit note no.')} · Bill to 客户 ${[shown(doc.customer.nameEn, 'Customer name'), doc.customer.nameZh].filter(Boolean).join(' ')} · Billing Period 账单期间 ${doc.period} · Currency 币种 ${doc.currency}`
      : `${shown(c.address, 'Company address')} · Tax ID 税号: ${shown(c.taxId, 'Tax ID')} · Tel 电话: ${shown(c.tel, 'Phone')} · Email 邮箱: ${shown(c.email, 'Email')}`;
    // Tiêu đề "DEBIT-<tên sổ>-<tháng>" (người dùng 27/11/2026, vd "DEBIT-HTH419-NOV"), gạch nối liền không cách. Luôn một dòng để
    // đầu trang không đổi chiều cao (chia trang giữ nguyên): không vừa thì cắt "…" ở tên sổ, giữ DEBIT và tháng. Cỡ chữ như tên
    // công ty (người dùng 27/11/2026).
    const title = `<span style="flex: none">DEBIT-</span><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis">${esc(doc.book.toUpperCase())}</span>`
      + `<span style="flex: none">-${esc(doc.monthShort.toUpperCase())}</span>`;
    return `<div data-blk="LH" style="flex: none; padding: 24px 40px 0; margin-bottom: -4.29px"><div style="display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 40px; align-items: baseline">`
      + `<div style="font-size: 16px; line-height: 32px; font-weight: 700; color: #14304F; letter-spacing: 1px; white-space: nowrap">${esc(shown(c.name, 'Company name'))}</div>`
      + `<div data-title style="font-size: 16px; line-height: 32px; font-weight: 700; color: #14304F; letter-spacing: 1px; display: flex; justify-content: flex-end; min-width: 0; white-space: nowrap">${title}</div>`
      + `<div style="grid-column: 1 / -1; ${LABEL}">${esc(second)}</div></div></div>`;
  }

  function info(doc) {
    const cust = doc.customer;
    const billTo = `<div style="font-weight: 700">${esc(shown(cust.nameEn, 'Customer name'))}${cust.nameZh ? `<span style="font-weight: 400"> ${esc(cust.nameZh)}</span>` : ''}</div>`
      + `<div>${esc(shown(cust.legal, 'Customer legal name & address'))}</div>`;   // bỏ dòng Attn 联系人 (DEBIT-NOTE-03, 12/11/2026)
    // DOCUMENT sát lề phải, thẳng mép với chữ DEBIT NOTE và cột Amount (người dùng 12/11/2026: khối này "chưa cân xứng" khi
    // nằm ở nửa phải mà bỏ trống tới lề); nhãn và giá trị là hai cột tự rộng theo chữ, BILL TO lấy phần còn lại.
    const documentInfo = [['Debit Note No. 账单号', shown(doc.number, 'Debit note no.'), true], ['Issue Date 开单日期', dateText(doc.issueDate) ?? '[Issue date]'],
      ['Billing Period 账单期间', doc.period], ['Currency 币种', doc.currency]]
      .map(([label, value, bold]) => `<span style="color: #5F6B7A">${esc(label)}</span><span${bold ? ' style="font-weight: 700"' : ''}>${esc(value)}</span>`).join('');
    const right = `<div data-doc style="display: grid; grid-template-columns: auto auto; column-gap: 24px; align-items: baseline; padding-right: 8px"><div style="${LABEL}">`
      + `<div style="${SEC}" data-lab>DOCUMENT</div><div>单据信息</div></div><div style="display: grid; grid-template-columns: auto auto; column-gap: 16px; align-items: baseline">${documentInfo}</div></div>`;
    return '<div data-blk="INFO" style="flex: none; padding: 0 40px; margin-top: -5.43px; margin-bottom: -4.95px"><div style="display: grid; grid-template-columns: 1fr auto; column-gap: 40px; align-items: start">'
      + section([{ text: 'BILL TO', bold: true }, { text: '客户' }], billTo) + right + '</div></div>';
  }

  function table(doc, rows, withTotal) {
    const grid = gridOf(doc), { zoom, compact } = columnLayout(doc);
    // Chữ cả bảng thu nhỏ đều theo zoom (bậc 3 của DEBIT-NOTE-04); zoom 1 thì không ghi cỡ chữ, bảng in như cũ.
    const px = value => `${Math.round(value * zoom * 100) / 100}px`;
    const size = zoom < 1 ? `; font-size: ${px(12)}; line-height: ${px(18)}` : '';
    const head = `<div data-reftop style="display: grid; grid-template-columns: ${grid}; align-items: end; padding: 6px 8px 6px 0; background: #E6EBF2; font-size: ${px(11)}; line-height: ${px(16)}; color: #14304F">`
      + [...textColumns(doc).map(([en, cn, , style]) => [en, cn, style]), ...doc.columns.map(column => [column.en, column.cn, NUM, compact]),
        ['Amount', '金额', NUM]]
        .map(([en, cn, style, wrap]) => `<span style="${style}"><span style="display: block; font-weight: 700${wrap ? '' : '; white-space: nowrap'}">${esc(en)}</span>`
          + `<span style="display: block">${esc(cn)}</span></span>`).join('')
      + '</div>';
    const texts = textColumns(doc), dateAt = texts.indexOf(TEXT_COLUMNS[4]);
    // Tên tàu xuống dòng ở dấu cách, không bẻ giữa số chuyến ("1766-016N").
    const vesselText = row => (row.vessel ?? '').split(' ').map(word => `<span style="white-space: nowrap">${esc(word)}</span>`).join(' ');
    const line = (row, last) => {
      const border = last ? '' : '; border-bottom: 1px solid #B8C0CB';
      const lead = row.feeOnly
        ? `<span style="text-align: right"></span><span style="grid-column: 2 / ${dateAt + 1}; padding-left: 10px; ${CELL}">${esc(extraLabel(row))}</span><span style="${CELL}">${esc(dateText(row.date) ?? '')}</span>${'<span></span>'.repeat(texts.length - dateAt - 1)}`
        : `<span style="text-align: right">${row.no}</span><span style="padding-left: 10px; ${CELL}">${esc(row.container)}</span>${doc.vessel ? '' : `<span style="${CELL}">${esc(row.line)}</span>`}`
          + `<span style="${CELL}">${doc.vessel ? vesselText(row) : esc(row.shipper)}</span>${doc.consignee ? `<span style="${CELL}">${esc(row.consignee ?? '')}</span>` : ''}`
          + `<span style="${CELL}">${esc(dateText(row.date) ?? '')}</span>${doc.vessel ? [row.etd, row.eta].map(day => `<span style="${CELL}">${shortDate(day)}</span>`).join('') : ''}`
          + `<span style="${CELL}">${placeText(doc, row.place)}</span><span style="${CELL}">${placeText(doc, row.pod)}</span>`;
      return `<div data-row style="display: grid; grid-template-columns: ${grid}; align-items: baseline; padding: 3px 8px 3px 0${border}${row.feeOnly ? `; background: ${EXTRA_BG}` : ''}">${lead}`
        + `${doc.columns.map(column => moneySpan(cellValue(row, column.code), column.memo ? MEMO : '')).join('')}${moneySpan(row.amount)}</div>`;
    };
    const body = rows.map((row, index) => line(row, index === rows.length - 1)).join('');
    const total = withTotal
      ? `<div data-total style="display: grid; grid-template-columns: ${grid}; align-items: baseline; padding: 5px 8px 5px 0; border-top: 1px solid #14304F; border-bottom: 3px double #14304F; font-weight: 700">`
        + `<span style="grid-column: 1 / ${texts.length + 1}">Total, ${doc.total.count} container${doc.total.count === 1 ? '' : 's'}<span style="font-weight: 400"> · 合计</span></span>`
        + `${doc.columns.map(column => moneySpan(doc.total.cells[column.code], column.memo ? MEMO : '')).join('')}${moneySpan(doc.total.amount, '; color: #14304F')}</div>`
      : '';
    return `<div data-blk="TABLE" style="flex: none; padding: 0 40px; margin-top: 0.00px; margin-bottom: 0.00px${size}">${head}${body}${total}</div>`;
  }

  function bottom(doc) {
    const p = doc.payment, a = doc.account ?? {};
    const payment = pair('Beneficiary 收款人', shown(p.beneficiary, 'Beneficiary')) + pair('Bank 开户银行', shown(p.bank, 'Bank'))
      + pair(`${p.accountLabelEn} ${p.accountLabelCn}`, shown(p.account, 'Account no.'), true) + pair('SWIFT Code SWIFT代码', shown(p.swift, 'SWIFT code'))
      + pair('Payment Ref. 汇款附言', shown(doc.number, 'Debit note no.'));
    const status = (label, date, value, extra = '') => `<div style="display: grid; grid-template-columns: 1fr 80px 110px; align-items: baseline; padding-right: 8px${extra}">`
      + `<span>${label}</span><span>${esc(date)}</span>${moneySpan(value).replace(`padding-left: 8px`, 'padding-left: 0')}</div>`;
    const paid = a.payments === null || a.payments === undefined ? null : -a.payments;
    const account = status('Opening balance · 期初余额', dateText(a.openingDate) ?? '', a.opening)
      + status('This debit note · 本期账单', dateText(doc.issueDate) ?? '[Issue date]', a.thisNote)
      + (hasAdjustments(a) ? status('Adjustments · 本期调整', '', a.adjustments) : '')
      + status('Payments received · 本期已收款', dateText(a.paymentsDate) ?? '', paid)
      + status('Outstanding balance<span style="font-weight: 400"> · 未结余额</span>', '', a.outstanding, '; margin-top: 3px; padding-top: 3px; border-top: 1px solid #5F6B7A; font-weight: 700');
    return '<div data-blk="BOTTOM" style="flex: none; padding: 0 40px; margin-top: -5.43px; margin-bottom: -4.95px"><div style="display: grid; grid-template-columns: 1fr 1fr; column-gap: 40px; align-items: start">'
      + section([{ text: 'PAYMENT', bold: true }, { text: 'INFORMATION', bold: true }, { text: '付款信息' }], payment)
      + (doc.showAccount === false ? '' : section([{ text: 'ACCOUNT STATUS', bold: true }, { text: '账户情况' }, { text: 'For reference only' }, { text: '仅供参考' }], account)) + '</div></div>';
  }

  function footer(doc, last, page, pages) {
    const left = last ? `Debit Note ${shown(doc.number, 'Debit note no.')} · Billing queries 账单查询: ${shown(doc.company.email, 'Email')}`
      : `Debit Note ${shown(doc.number, 'Debit note no.')} · Continued on next page · 续下页`;
    return '<div style="flex: none; padding: 0 40px 24px"><div data-rule data-footer style="display: flex; justify-content: space-between; align-items: baseline; padding-top: 8px; border-top: 1px solid #B8C0CB; font-size: 11px; line-height: 16px; color: #5F6B7A">'
      + `<span>${esc(left)}</span><span>Page ${page} of ${pages}</span></div></div>`;
  }

  // Một trang theo loại (SPEC mục 6): single | first | middle | last. measure = true: chiều cao tự nhiên để đo.
  function pageHtml(doc, kind, rows, page = 1, pages = 1, { measure = false } = {}) {
    const full = kind === 'single' || kind === 'first', last = kind === 'single' || kind === 'last';
    const style = measure ? PAGE.replace('height: 210mm', 'height: auto') : PAGE;
    return `<div data-page="${kind}" style="${style}"><div style="height: 6px; flex: none; background: #14304F"></div>${letterhead(doc, !full)}${GAP}${RULE}${GAP}`
      + `${full ? `${info(doc)}${GAP}` : ''}${table(doc, rows, last)}${GROW}${last ? `${bottom(doc)}${GAP}` : ''}${footer(doc, last, page, pages)}</div>`;
  }

  // ---- Chia trang theo chiều cao đo thật (SPEC mục 6) ----
  // fits(kind, rows) → true khi trang loại kind với các dòng đó vừa một trang. Dòng Total luôn đi cùng ít nhất 3 dòng.
  function paginate(rows, fits) {
    if (fits('single', rows)) return [{ kind: 'single', rows }];
    const pages = [];
    let at = 0, kind = 'first';
    for (;;) {
      const rest = rows.slice(at);
      if (kind !== 'first' && (rest.length <= 1 || fits('last', rest))) { pages.push({ kind: 'last', rows: rest }); break; }
      const cand = rest.slice(0, Math.max(rest.length - 3, 1));
      let low = 1, high = cand.length;   // số dòng lớn nhất vừa trang, tìm nhị phân; một dòng không vừa vẫn xếp một dòng
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (fits(kind, cand.slice(0, mid))) low = mid; else high = mid - 1;
      }
      pages.push({ kind, rows: rest.slice(0, low) });
      at += low; kind = 'middle';
    }
    return pages;
  }

  // Đo trong một document thật (khung in hoặc trang Playwright): dựng trang ở chiều cao tự nhiên rồi so với 210mm.
  function measurer(target) {
    const box = target.createElement('div');
    box.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
    target.body.append(box);
    box.innerHTML = '<div style="height: 210mm"></div>';
    const limit = box.firstChild.getBoundingClientRect().height;
    return {
      fits(doc, kind, rows) {
        box.innerHTML = pageHtml(doc, kind, rows, 99, 99, { measure: true });
        return box.firstChild.getBoundingClientRect().height <= limit + 0.5;
      },
      done() { box.remove(); },
    };
  }
  function split(doc, target) {
    fitColumns(doc, target);   // đo cột trước: chiều cao hàng (Shipper xuống dòng) phụ thuộc bề rộng cột
    const measure = measurer(target);
    try { return paginate(doc.rows, (kind, rows) => measure.fits(doc, kind, rows)); } finally { measure.done(); }
  }

  const PRINT_CSS = '@page{size:A4 landscape;margin:0} html,body{margin:0;width:297mm} body{margin:0}'
    + ' [data-page]{break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow:hidden} [data-page]:last-child{break-after:auto}';
  const pagesHtml = (doc, pages) => pages.map((page, index) => pageHtml(doc, page.kind, page.rows, index + 1, pages.length)).join('');
  // Cả tài liệu để in/xuất PDF: các trang đã chia, mỗi trang một tờ A4 ngang.
  const documentHtml = (doc, pages, title = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>`
    + `<style>${PRINT_CSS}</style></head><body>${pagesHtml(doc, pages)}</body></html>`;

  return { fromLedger, fromSample, checks, cellValue, hasAdjustments, extraLabel, rowTotal, pageHtml, paginate, measurer, split, columnLayout, fitColumns, pagesHtml, documentHtml, money, dateText, periodText, latin, splitName,
    PRINT_CSS, TEXT_COLUMNS };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteV4;
;
/* DEBIT-NOTE-03: file Excel đi kèm PDF debit note mẫu v4, bố cục theo cùng thiết kế (docs/debit-note-v4/SPEC.md):
 * thanh navy ở mép trên, đầu trang (tên công ty | DEBIT NOTE 账单), kẻ navy, BILL TO | DOCUMENT, bảng container (tiêu đề nền
 * #E6EBF2, chữ Anh đậm trên, chữ Trung thường dưới; kẻ dòng #B8C0CB; Total kẻ đơn trên, kẻ đôi dưới, ô Amount chữ navy),
 * PAYMENT INFORMATION | ACCOUNT STATUS (số thẳng cột Amount), chân trang. Font Times New Roman, chỉ thường và đậm, không kẻ
 * dọc. Bảng không gộp ô để khách lọc, sắp, cộng được; số tiền là số thật, ngày là ngày thật. Chỉ ghi lại số của chứng từ
 * (debit-note-v4.js), không tính tiền. Zip dùng chung với mẫu v3 (debit-note-xlsx.js). In: A4 ngang, vừa một trang ngang,
 * lặp hàng tiêu đề bảng, chân trang "Page x of n". */
const DebitNoteV4Xlsx = (() => {
  'use strict';
  const base = typeof DebitNoteXlsx !== 'undefined' ? DebitNoteXlsx : require('./debit-note-xlsx.js');
  const core = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');   // ô phí in giống PDF (cellValue)
  const xml = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = index => (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : '') + String.fromCharCode(65 + (index % 26));
  const shown = (value, label) => value === null || value === undefined || String(value).trim() === '' ? `[${label}]` : String(value);
  const money = value => value === null || value === undefined ? '' : value === 0n ? '–' : (value < 0n ? `(${(-value).toString()})` : value.toString()).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // ---- Kiểu (màu, cỡ chữ theo SPEC 4.4; cỡ Excel tính theo pt) ----
  const NAVY = 'FF14304F', TEXT = 'FF1F2933', GRAY = 'FF5F6B7A', LINE = 'FFB8C0CB', HEAD = 'FFE6EBF2';
  const EXTRA = 'FFF2F5F8';   // nền dòng không container, như bản in (DEBIT-NOTE-06)
  const FONT = 'Times New Roman';
  const FONTS = { body: [10, TEXT], bold: [10, TEXT, true], label: [9, GRAY], fieldLabel: [10, GRAY], section: [9, GRAY, true], company: [13, NAVY, true],
    title: [20, NAVY, true], head: [9, NAVY, true], navyBold: [10, NAVY, true] };
  const BORDERS = { none: '', line: `<bottom style="thin"><color rgb="${LINE}"/></bottom>`,
    total: `<top style="thin"><color rgb="${NAVY}"/></top><bottom style="double"><color rgb="${NAVY}"/></bottom>`,
    outstanding: `<top style="thin"><color rgb="${GRAY}"/></top>`, rule: `<bottom style="medium"><color rgb="${NAVY}"/></bottom>`,
    footer: `<top style="thin"><color rgb="${LINE}"/></top>` };
  const FILLS = { none: 0, gray125: 1, navy: 2, head: 3, extra: 4 };
  const FMT = { money: 164, date: 165 };
  // Tên kiểu → [font, border, fill, numFmt, căn ngang, căn dọc, xuống dòng, lùi vào].
  const XF = {
    default: ['body'], band: ['body', 'none', 'navy'], rule: ['body', 'rule'],
    company: ['company', 'none', 'none', 0, 'left', 'bottom'], title: ['title', 'none', 'none', 0, 'right', 'bottom'],
    address: ['label', 'none', 'none', 0, 'left', 'top'],
    section: ['section', 'none', 'none', 0, 'left', 'top'], sectionCn: ['label', 'none', 'none', 0, 'left', 'top'],
    field: ['fieldLabel', 'none', 'none', 0, 'left', 'top'], value: ['body', 'none', 'none', 0, 'left', 'top', true],
    valueBold: ['bold', 'none', 'none', 0, 'left', 'top'], valueDate: ['body', 'none', 'none', FMT.date, 'left', 'top'],
    head: ['head', 'none', 'head', 0, 'left', 'bottom', true], headNum: ['head', 'none', 'head', 0, 'right', 'bottom', true],
    headIndent: ['head', 'none', 'head', 0, 'left', 'bottom', true, 1], container: ['body', 'line', 'none', 0, 'left', 'center', false, 1],
    containerEnd: ['body', 'none', 'none', 0, 'left', 'center', false, 1],
    text: ['body', 'line', 'none', 0, 'left', 'center'], no: ['body', 'line', 'none', 0, 'right', 'center'],
    money: ['body', 'line', 'none', FMT.money, 'right', 'center'], date: ['body', 'line', 'none', FMT.date, 'left', 'center'],
    textEnd: ['body', 'none', 'none', 0, 'left', 'center'], noEnd: ['body', 'none', 'none', 0, 'right', 'center'],
    moneyEnd: ['body', 'none', 'none', FMT.money, 'right', 'center'], dateEnd: ['body', 'none', 'none', FMT.date, 'left', 'center'],
    totalText: ['bold', 'total', 'none', 0, 'left', 'center'], totalMoney: ['bold', 'total', 'none', FMT.money, 'right', 'center'],
    totalAmount: ['navyBold', 'total', 'none', FMT.money, 'right', 'center'],
    status: ['body', 'none', 'none', 0, 'left', 'top'], statusDate: ['body', 'none', 'none', FMT.date, 'left', 'top'],
    statusMoney: ['body', 'none', 'none', FMT.money, 'right', 'top'],
    outText: ['bold', 'outstanding', 'none', 0, 'left', 'top'], outMoney: ['bold', 'outstanding', 'none', FMT.money, 'right', 'top'],
    footer: ['label', 'footer', 'none', 0, 'left', 'center'], footerRight: ['label', 'footer', 'none', 0, 'right', 'center'],
    // Cột chỉ để đối chiếu (Cước tàu khách tự trả, DEBIT-NOTE-07): chữ xám, dòng Total không đậm.
    memo: ['fieldLabel', 'line', 'none', FMT.money, 'right', 'center'], memoEnd: ['fieldLabel', 'none', 'none', FMT.money, 'right', 'center'],
    totalMemo: ['fieldLabel', 'total', 'none', FMT.money, 'right', 'center'],
  };
  // Dòng không container: cùng kiểu ô của dòng bảng, thêm nền EXTRA (tên kiểu + "Extra").
  for (const key of ['no', 'container', 'text', 'date', 'money', 'memo']) {
    for (const name of [key, `${key}End`]) XF[`${name}Extra`] = XF[name].map((value, index) => index === 2 ? 'extra' : value);
  }
  const FONT_KEYS = Object.keys(FONTS), BORDER_KEYS = Object.keys(BORDERS), XF_KEYS = Object.keys(XF);
  const S = Object.fromEntries(XF_KEYS.map((key, index) => [key, index]));
  const fontXml = ([size, color, bold]) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${color}"/><name val="${FONT}"/></font>`;
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="${FMT.money}" formatCode="#,##0;(#,##0);&quot;–&quot;"/><numFmt numFmtId="${FMT.date}" formatCode="[$-409]dd mmm yyyy"/></numFmts>
<fonts count="${FONT_KEYS.length}">${FONT_KEYS.map(key => fontXml(FONTS[key])).join('')}</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${NAVY}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="${HEAD}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="${EXTRA}"/></patternFill></fill></fills>
<borders count="${BORDER_KEYS.length}">${BORDER_KEYS.map(key => `<border>${BORDERS[key]}</border>`).join('')}</borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="${XF_KEYS.length}">${XF_KEYS.map(key => {
    const [font, border = 'none', fill = 'none', fmt = 0, horizontal, vertical, wrap, indent] = XF[key];
    const align = horizontal || vertical || wrap ? `<alignment${horizontal ? ` horizontal="${horizontal}"` : ''}${vertical ? ` vertical="${vertical}"` : ''}${wrap ? ' wrapText="1"' : ''}${indent ? ` indent="${indent}"` : ''}/>` : '';
    return `<xf numFmtId="${fmt}" fontId="${FONT_KEYS.indexOf(font)}" fillId="${FILLS[fill]}" borderId="${BORDER_KEYS.indexOf(border)}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`;
  }).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  // Một đoạn chữ trong ô nhiều kiểu (chữ Anh đậm, chữ Trung thường) — như trang mẫu.
  const run = (text, [size, color, bold]) => `<r><rPr>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${color}"/><rFont val="${FONT}"/></rPr><t xml:space="preserve">${xml(text)}</t></r>`;

  // ---- Lưới ô: ô ghi theo (hàng, cột), xuất theo thứ tự; gộp ô kèm kiểu cho mọi ô trong vùng gộp (để kẻ liền). ----
  function grid() {
    const rows = new Map(), heights = new Map(), merges = [];
    const ref = (r, c) => `${colName(c)}${r}`;
    const put = (r, c, inner) => { if (!rows.has(r)) rows.set(r, new Map()); rows.get(r).set(c, inner); };
    const cell = {
      blank: (r, c, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"/>`),
      text: (r, c, value, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`),
      rich: (r, c, runs, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}" t="inlineStr"><is>${runs.join('')}</is></c>`),
      num: (r, c, value, style) => value === null || value === undefined ? cell.blank(r, c, style) : put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"><v>${value.toString()}</v></c>`),
      date: (r, c, iso, style) => base.serial(iso) === null ? cell.blank(r, c, style) : put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"><v>${base.serial(iso)}</v></c>`),
    };
    // Vùng c1..c2 trên một hàng: ô đầu mang nội dung, các ô sau trống cùng kiểu; gộp khi nhiều hơn một ô.
    const span = (r, c1, c2, write, style) => {
      write(c1);
      for (let c = c1 + 1; c <= c2; c++) cell.blank(r, c, style);
      if (c2 > c1) merges.push(`${ref(r, c1)}:${ref(r, c2)}`);
    };
    const height = (r, value) => heights.set(r, value);
    const sheetData = () => [...rows.keys()].sort((a, b) => a - b).map(r => `<row r="${r}"${heights.has(r) ? ` ht="${heights.get(r)}" customHeight="1"` : ''}>`
      + `${[...rows.get(r).keys()].sort((a, b) => a - b).map(c => rows.get(r).get(c)).join('')}</row>`).join('');
    return { cell, span, height, merges, sheetData, last: () => Math.max(...rows.keys()) };
  }

  // Hai khối cạnh nhau như trang mẫu: khối trái từ cột A, khối phải từ cột R. Đủ cột (từ 11) thì tên khối nằm bên trái của khối
  // (A–B; R–R+1); ít cột hơn thì tên khối thành một hàng riêng ở trên khối. Nhãn trường và giá trị theo sau.
  // Cột chữ theo thứ tự: khóa, tên Anh, tên Trung, bề rộng nhỏ nhất. Có Consignee thì ngay sau Shipper (CONSIGNEE-01); có số liệu tàu
  // thì Vessel thay Line và Shipper, ETD và ETA chen sau Loading date (DEBIT-NOTE-08). Cột tiền theo sau.
  const textColumns = doc => /** @type {[string, string, string, number][]} */ ([['no', 'No.', '序号', 5], ['container', 'Container no.', '柜号', 16],
    ...(doc.vessel ? [['vessel', 'Vessel', '船名航次', 18]] : [['line', 'Line', '船东', 8], ['shipper', 'Shipper', '发货人', 18]]),
    ...(doc.consignee ? [['consignee', 'Consignee', '收货人', 18]] : []), ['date', 'Loading date', '装柜日期', 13],
    ...(doc.vessel ? [['etd', 'ETD', '开船日', 13], ['eta', 'ETA', '到港日', 13]] : []), ['place', 'Loading place', '装柜地点', 13.5], ['pod', 'POD', '目的港', 11.5]]);
  const DATES = ['date', 'etd', 'eta'], PLACES = ['place', 'pod'];
  function layout(doc) {
    const n = textColumns(doc).length + doc.columns.length + 1, last = n - 1, side = n >= 11;
    const R = side ? 6 : 5;
    return { n, last, side, R, leftField: side ? 2 : 0, leftValue: side ? 4 : 2, rightField: side ? R + 2 : R };
  }
  // Ô Loading place / POD: tên tiếng Trung theo cùng cờ show_place_cn với bản in (DEBIT-NOTE-03, DIA-DIEM-01).
  const placeText = (doc, place) => (doc.showPlaceCn && place.cn ? `${place.text}  ${place.cn}` : place.text);
  // Độ rộng ước lượng của một chuỗi theo đơn vị cột Excel (chữ Hán rộng gần gấp đôi).
  const textWidth = text => [...String(text ?? '')].reduce((sum, ch) => sum + (/[⺀-￯]/.test(ch) ? 1.9 : 1), 0);
  // Bề rộng cột (đơn vị Excel ≈ một chữ số Times 10pt). Cột chữ theo tỉ lệ px của trang mẫu; cột tiền đủ cho số lớn nhất
  // (kể cả dòng Total chữ đậm) và tiêu đề tiếng Anh một dòng. Các khối dưới bảng được đủ chỗ trước; phần còn lại cho Shipper
  // (cột co giãn) để cả bảng rộng như một trang A4 ngang.
  const CONSIGNEE_MAX = 40;
  function widths(doc, lay = layout(doc)) {
    const texts = textColumns(doc), cols = texts.map(column => column[3]), at = key => texts.findIndex(column => column[0] === key);
    const trips = doc.rows.filter(row => !row.feeOnly), fit = (key, width) => {
      if (at(key) >= 0) cols[at(key)] = Math.max(cols[at(key)], ...trips.map(row => Math.ceil(width(row))));
    };
    // Consignee rộng theo chữ dài nhất, tối đa CONSIGNEE_MAX (chữ dài hơn bị cắt ở ô, như Shipper).
    fit('consignee', row => Math.min(CONSIGNEE_MAX, textWidth(row.consignee) + 2));
    // Loading place / POD: rộng theo chữ dài nhất (có tên tiếng Trung khi show_place_cn bật), để chữ không bị cắt.
    for (const key of PLACES) fit(key, row => textWidth(placeText(doc, row[key])) + 2);
    // Container no., Line, Vessel cũng rộng theo chữ dài nhất (người dùng 12/11/2026: cột cố định làm chữ dính/cắt); chữ hoa rộng hơn chữ số.
    for (const key of ['container', 'line', 'vessel']) fit(key, row => textWidth(row[key]) * 1.15 + 3);
    const moneyWidth = (values, en, cn, px) => Math.ceil(Math.max(px / 5.8, ...values.map(value => money(value).length * 1.05 + 2.5), en.length * 0.95 + 2, textWidth(cn) + 1.5));
    for (const column of doc.columns) cols.push(moneyWidth([...doc.rows.map(row => core.cellValue(row, column.code)), doc.total.cells[column.code]], column.en, column.cn, column.width));
    cols.push(moneyWidth([...doc.rows.map(row => row.amount), doc.total.amount, doc.account?.opening, doc.account?.outstanding,
      core.hasAdjustments(doc.account) ? doc.account.adjustments : null, doc.account?.payments === null || doc.account?.payments === undefined ? null : -doc.account.payments], 'Amount', '金额', 84));
    const width = (from, to) => cols.slice(from, to + 1).reduce((sum, value) => sum + value, 0);
    const need = (from, to, min) => { const gap = min - width(from, to); if (gap > 0) cols[to] += Math.ceil(gap); };
    const p = doc.payment ?? {};
    const longest = list => Math.max(...list.map(textWidth)) + 2;
    need(lay.leftField, lay.leftField + 1, longest(['SWIFT Code SWIFT代码', `${p.account_label_en ?? p.accountLabelEn ?? ''} ${p.account_label_cn ?? p.accountLabelCn ?? ''}`]) + 1);
    need(lay.leftValue, lay.R - 1, longest([p.beneficiary ?? '[Beneficiary]', p.bank ?? '[Bank]', p.account ?? '[Account no.]', p.swift ?? '[SWIFT code]']));
    need(lay.rightField, lay.last - 2, longest(['Payments received · 本期已收款', 'Outstanding balance · 未结余额', 'Billing Period 账单期间']));
    // Chỗ còn thiếu tới bề rộng trang cho Shipper (hay Vessel); có Consignee thì hai cột chia đôi (CONSIGNEE-01).
    const spare = Math.max(0, 175 - width(0, lay.last)), flex = at(doc.vessel ? 'vessel' : 'shipper');
    cols[flex] += doc.consignee ? Math.ceil(spare / 2) : spare;
    if (doc.consignee) cols[at('consignee')] += Math.floor(spare / 2);
    return cols;
  }

  function sheet(doc) {
    const g = grid(), { cell, span } = g;
    const lay = layout(doc), cols = widths(doc, lay);
    const { last, side, R, leftField, leftValue, rightField } = lay, amountCol = last;
    const c = doc.company, cust = doc.customer, p = doc.payment, a = doc.account ?? {};
    const width = (from, to) => cols.slice(from, to + 1).reduce((sum, value) => sum + value, 0);
    // Nhãn trường của khối phải: từ rightField tới khi đủ 22 đơn vị; giá trị DOCUMENT theo ngay sau (như trang mẫu).
    let fieldEnd = rightField;
    while (fieldEnd < last - 2 && width(rightField, fieldEnd) < 22) fieldEnd++;

    // Thanh navy 6px, đầu trang, kẻ navy 2px.
    for (let col = 0; col <= last; col++) cell.blank(1, col, 'band');
    g.height(1, 4.5); g.height(2, 12);
    // Tiêu đề "DEBIT-<tên sổ>-<tháng>" như bản in, cùng chữ với tên công ty (27/11/2026). Ô tiêu đề lùi trái tới khi đủ chỗ
    // cho chữ (ước lượng: chữ hoa đậm 13pt ≈ 1,8 đơn vị cột) nhưng chừa đủ tên công ty.
    const titleText = `DEBIT-${doc.book.toUpperCase()}-${doc.monthShort.toUpperCase()}`;
    const titleNeed = textWidth(titleText) * 1.8 + 2, companyNeed = textWidth(shown(c.name, 'Company name')) * 1.8 + 2;
    let titleFrom = last - 4;
    while (titleFrom > 1 && width(titleFrom, last) < titleNeed && width(0, titleFrom - 2) >= companyNeed) titleFrom--;
    const titleRuns = [run(titleText, FONTS.company)];
    span(3, 0, titleFrom - 1, col => cell.text(3, col, shown(c.name, 'Company name'), 'company'), 'company');
    span(3, titleFrom, last, col => cell.rich(3, col, titleRuns, 'title'), 'title');
    g.height(3, 30);
    span(4, 0, last, col => cell.text(4, col, `${shown(c.address, 'Company address')} · Tax ID 税号: ${shown(c.taxId, 'Tax ID')} · Tel 电话: ${shown(c.tel, 'Phone')} · Email 邮箱: ${shown(c.email, 'Email')}`, 'address'), 'address');
    g.height(4, 15);
    for (let col = 0; col <= last; col++) cell.blank(5, col, 'rule');
    g.height(5, 8); g.height(6, 12);

    // Khối có tên ở bên (side) hoặc ở hàng trên; trả về hàng bắt đầu ghi các dòng của khối.
    const blockStart = (row, from, to, en, cn) => {
      if (side) {
        span(row, from, from + 1, col => cell.text(row, col, en, 'section'), 'section');
        span(row + 1, from, from + 1, col => cell.text(row + 1, col, cn, 'sectionCn'), 'sectionCn');
        return row;
      }
      span(row, from, to, col => cell.rich(row, col, [run(en, FONTS.section), run(` · ${cn}`, FONTS.label)], 'section'), 'section');
      return row + 1;
    };
    const pair = (row, fieldFrom, fieldTo, valueFrom, valueTo, label, write, style) => {
      span(row, fieldFrom, fieldTo, col => cell.text(row, col, label, 'field'), 'field');
      span(row, valueFrom, valueTo, write, style);
    };

    // BILL TO | DOCUMENT.
    let row = 7;
    const billRow = blockStart(row, 0, R - 1, 'BILL TO', '客户'), docRow = blockStart(row, R, last, 'DOCUMENT', '单据信息');
    // Tên và địa chỉ dài tự ngắt thành nhiều hàng cùng cao 15pt (không dùng ô xuống dòng): hàng của khối DOCUMENT bên cạnh
    // không bị kéo cao theo. Tên: phần Latin đậm, phần chữ Hán thường.
    const room = width(leftField, R - 1) / 1.2;
    const wrap = tokens => tokens.reduce((list, token) => {
      const line = list.at(-1);
      if (line.length && textWidth([...line.map(item => item.text), token.text].join(' ')) > room) list.push([token]); else line.push(token);
      return list;
    }, [[]]);
    const tokens = (text, bold) => String(text).split(/\s+/).filter(Boolean).map(word => ({ text: word, bold }));
    const nameLines = wrap([...tokens(shown(cust.nameEn, 'Customer name'), true), ...tokens(cust.nameZh ?? '', false)]);
    const legalLines = wrap(tokens(shown(cust.legal, 'Customer legal name & address'), false));
    let at = billRow;
    for (const line of nameLines) {
      const runs = line.map((token, index) => run(`${index ? ' ' : ''}${token.text}`, token.bold ? FONTS.bold : FONTS.body));
      const r = at++;
      span(r, leftField, R - 1, col => cell.rich(r, col, runs, 'value'), 'value');
    }
    for (const line of legalLines) {
      const r = at++;
      span(r, leftField, R - 1, col => cell.text(r, col, line.map(token => token.text).join(' '), 'value'), 'value');
    }
    const docRows = [['Debit Note No. 账单号', col => cell.text(docRow, col, shown(doc.number, 'Debit note no.'), 'valueBold'), 'valueBold'],
      ['Issue Date 开单日期', col => doc.issueDate ? cell.date(docRow + 1, col, doc.issueDate, 'valueDate') : cell.text(docRow + 1, col, '[Issue date]', 'value'), doc.issueDate ? 'valueDate' : 'value'],
      ['Billing Period 账单期间', col => cell.text(docRow + 2, col, doc.period, 'value'), 'value'],
      ['Currency 币种', col => cell.text(docRow + 3, col, doc.currency, 'value'), 'value']];
    docRows.forEach(([label, write, style], index) => pair(docRow + index, rightField, fieldEnd, fieldEnd + 1, last, label, write, style));
    row = Math.max(at, docRow + 4) + 1;   // BILL TO hết ở dòng tên pháp lý (đã bỏ dòng Attn)
    g.height(row - 1, 12);

    // Bảng container: tiêu đề hai dòng (Anh đậm, Trung thường), không gộp ô.
    const header = row;
    const texts = textColumns(doc), fee = texts.length;
    const heads = [...texts.map(column => [column[1], column[2]]), ...doc.columns.map(column => [column.en, column.cn]), ['Amount', '金额']];
    heads.forEach(([en, cn], col) => cell.rich(header, col, [run(en, FONTS.head), run(`\n${cn}`, [9, NAVY])], col === 0 || col >= fee ? 'headNum' : col === 1 ? 'headIndent' : 'head'));
    g.height(header, 30);
    doc.rows.forEach((item, index) => {
      const r = header + 1 + index, end = `${index === doc.rows.length - 1 ? 'End' : ''}${item.feeOnly ? 'Extra' : ''}`;
      texts.forEach(([key], col) => {
        if (key === 'no') cell.num(r, col, item.feeOnly ? null : item.no, `no${end}`);
        else if (key === 'container') cell.text(r, col, item.feeOnly ? core.extraLabel(item) : item.container, `container${end}`);
        else if (DATES.includes(key)) cell.date(r, col, item[key], `date${end}`);
        else if (item.feeOnly) cell.blank(r, col, `text${end}`);
        else cell.text(r, col, PLACES.includes(key) ? placeText(doc, item[key]) : item[key] ?? '', `text${end}`);
      });
      doc.columns.forEach((column, k) => cell.num(r, fee + k, core.cellValue(item, column.code), `${column.memo ? 'memo' : 'money'}${end}`));
      cell.num(r, amountCol, item.amount, `money${end}`);
      g.height(r, 18);
    });
    const total = header + doc.rows.length + 1;
    span(total, 0, fee - 1, col => cell.rich(total, col, [run(`Total, ${doc.total.count} container${doc.total.count === 1 ? '' : 's'}`, FONTS.bold), run(' · 合计', FONTS.body)], 'totalText'), 'totalText');
    doc.columns.forEach((column, k) => cell.num(total, fee + k, doc.total.cells[column.code], column.memo ? 'totalMemo' : 'totalMoney'));
    cell.num(total, amountCol, doc.total.amount, 'totalAmount');
    g.height(total, 21);
    g.height(total + 1, 20);

    // PAYMENT INFORMATION | ACCOUNT STATUS; số ACCOUNT STATUS nằm ở cột Amount của bảng.
    row = total + 2;
    const payStart = side ? (() => {
      span(row, 0, 1, col => cell.text(row, col, 'PAYMENT', 'section'), 'section');
      span(row + 1, 0, 1, col => cell.text(row + 1, col, 'INFORMATION', 'section'), 'section');
      span(row + 2, 0, 1, col => cell.text(row + 2, col, '付款信息', 'sectionCn'), 'sectionCn');
      return row;
    })() : blockStart(row, 0, R - 1, 'PAYMENT INFORMATION', '付款信息');
    // ACCOUNT STATUS tùy chọn (doc.showAccount): không in thì không có khối bên phải.
    const withStatus = doc.showAccount !== false;
    const statusStart = !withStatus ? payStart : side ? (() => {
      ['ACCOUNT STATUS', '账户情况', 'For reference only', '仅供参考'].forEach((text, index) => {
        const style = index === 0 ? 'section' : 'sectionCn';
        span(row + index, R, R + 1, col => cell.text(row + index, col, text, style), style);
      });
      return row;
    })() : (() => {
      span(row, R, last, col => cell.rich(row, col, [run('ACCOUNT STATUS', FONTS.section), run(' · 账户情况 · For reference only 仅供参考', FONTS.label)], 'section'), 'section');
      return row + 1;
    })();
    [['Beneficiary 收款人', shown(p.beneficiary, 'Beneficiary'), 'value'], ['Bank 开户银行', shown(p.bank, 'Bank'), 'value'],
      [`${p.accountLabelEn} ${p.accountLabelCn}`, shown(p.account, 'Account no.'), 'valueBold'], ['SWIFT Code SWIFT代码', shown(p.swift, 'SWIFT code'), 'value'],
      ['Payment Ref. 汇款附言', shown(doc.number, 'Debit note no.'), 'value']]
      .forEach(([label, value, style], index) => pair(payStart + index, leftField, leftField + 1, leftValue, R - 1, label, col => cell.text(payStart + index, col, value, style), style));
    const paid = a.payments === null || a.payments === undefined ? null : -a.payments;
    const status = [['Opening balance · 期初余额', a.openingDate, a.opening], ['This debit note · 本期账单', doc.issueDate ?? '[Issue date]', a.thisNote],
      ...(core.hasAdjustments(a) ? [['Adjustments · 本期调整', '', a.adjustments]] : []),
      ['Payments received · 本期已收款', a.paymentsDate, paid]];
    let out = payStart + 4;
    if (withStatus) {
      status.forEach(([label, day, value], index) => {
        const r = statusStart + index;
        span(r, rightField, last - 2, col => cell.text(r, col, label, 'status'), 'status');
        if (day && /^\d{4}-/.test(day)) cell.date(r, last - 1, day, 'statusDate'); else cell.text(r, last - 1, day ?? '', 'status');
        cell.num(r, amountCol, value, 'statusMoney');
      });
      out = statusStart + status.length;
      span(out, rightField, last - 2, col => cell.rich(out, col, [run('Outstanding balance', FONTS.bold), run(' · 未结余额', FONTS.body)], 'outText'), 'outText');
      cell.blank(out, last - 1, 'outText');
      cell.num(out, amountCol, a.outstanding, 'outMoney');
    }
    for (let r = Math.min(payStart, statusStart); r <= Math.max(payStart + 4, out); r++) g.height(r, 15);

    // Chân trang.
    const foot = Math.max(payStart + 4, out) + 2;
    g.height(foot - 1, 18);
    span(foot, 0, last - 2, col => cell.text(foot, col, `Debit Note ${shown(doc.number, 'Debit note no.')} · Billing queries 账单查询: ${shown(c.email, 'Email')}`, 'footer'), 'footer');
    span(foot, last - 1, last, col => cell.blank(foot, col, 'footerRight'), 'footerRight');
    g.height(foot, 18);

    return { lastRow: foot, header, lastData: total - 1, amountCol, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="90" zoomScaleNormal="90"/></sheetViews>
<sheetFormatPr defaultRowHeight="15" customHeight="1"/>
<cols>${cols.map((width, col) => `<col min="${col + 1}" max="${col + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${g.sheetData()}</sheetData>
<mergeCells count="${g.merges.length}">${g.merges.map(range => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.35" bottom="0.5" header="0.2" footer="0.25"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;R&amp;"${FONT},Regular"&amp;9&amp;K5F6B7APage &amp;P of &amp;N</oddFooter></headerFooter>
</worksheet>` };
  }

  function files(doc) {
    const out = sheet(doc), name = 'Debit Note', lastCol = colName(out.amountCol);
    return {
      '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'${name}'!$A$1:$${lastCol}$${out.lastRow}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$${out.header}:$${out.header}</definedName></definedNames></workbook>`,
      'xl/styles.xml': STYLES,
      'xl/worksheets/sheet1.xml': out.xml,
    };
  }

  const xlsx = doc => base.zip(files(doc));
  // Tên file "Debit-<tên sổ>-<tháng>" (người dùng 27/11/2026, vd Debit-HTH419-Nov): chữ không phải ASCII bỏ, khoảng trắng thành "-".
  // doc.book đã bỏ dấu (DebitNoteV4.latin); ở đây bỏ thêm chữ Hán và ký tự không hợp tên file.
  const baseName = doc => `Debit-${doc.book.replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'khach'}-${doc.monthShort}`
    + (doc.originLabel ? `-${doc.originLabel.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'kho'}` : '');
  return { xlsx, files, sheet, baseName, widths, layout };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteV4Xlsx;
;
/* Sổ khách V7 bản live — Debit Note theo tháng công nợ (DEBIT-NOTE-01, mẫu v3 DEBIT-NOTE-02, specs/v7-debit-note.md).
 * Nút "Debit note" ở tiêu đề tháng mở hộp: bên trái điền thông tin chứng từ (số, ngày, bên phát hành, khách, thanh toán,
 * tỷ giá), bên phải là các điểm chặn/cảnh báo và bản xem trước. Xuất PDF (hộp in trình duyệt) và Excel đối chiếu.
 * Dòng chứng từ, tổng, quy đổi USD và kiểm tra do model dựng (ARCH-03). Không gửi lệnh nào; thông tin công ty và khách
 * người lập đã điền được trình duyệt này nhớ để lần sau điền sẵn (không lưu lên máy chủ).
 * Mẫu v4 (DEBIT-NOTE-03) dùng hộp khác theo luồng D: ba ô gõ tìm tên, Excel là nút chính, bảng có gì xuất nấy (phần cuối file). */
(window.SoKhachV7LiveParts ??= {}).debit = ctx => {
  'use strict';
  const { root, model, live, customerId, escape, monthLabel } = ctx;
  if (typeof document.createElement !== 'function') return;   // trang thử không có DOM thật
  const printer = DebitNotePrint, writer = DebitNoteXlsx;     // debit-note-print.js, debit-note-xlsx.js (và debit-note-v4*.js) nạp trước
  // Bên phát hành chọn được. Công ty mình (HTH) điền sẵn từ cấu hình máy chủ (company của GET /api/v7/debit-note/config,
  // repo public không ghi tên, địa chỉ thật); bên khác người lập điền một lần, trình duyệt nhớ.
  const ISSUERS = [{ code: 'HTH', label: 'HTH' }, { code: 'NSX', label: 'NSX' }, { code: 'DN', label: 'Công ty khác' }];
  let ownCompany = {};   // config.company, đặt mỗi lần mở hộp
  const fromConfig = company => Object.fromEntries(Object.entries({ name: company.name, address: company.address, taxId: company.tax_id,
    tel: company.tel, email: company.email }).filter(([, value]) => value));
  const PROFILE_KEY = 'debit-note:v3:profiles', CUSTOMER_KEY = `debit-note:v3:customer:${customerId}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? {}; } catch { return {}; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* không nhớ được cũng không sao */ } };
  const blankIssuer = { name: '', address: '', taxId: '', tel: '', email: '' };
  const blankPayment = { beneficiary: '', address: '', bank: '', bankAddress: '', account: '', currency: 'USD', swift: '' };
  const profile = code => {
    const saved = read(PROFILE_KEY)[code] ?? {};
    return { issuer: { ...blankIssuer, ...(code === 'HTH' ? fromConfig(ownCompany) : {}), ...saved.issuer }, payment: { ...blankPayment, ...saved.payment } };
  };

  const dialog = document.createElement('div');
  dialog.className = 'debit-dialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Debit note');
  document.body.append(dialog);
  let open = null;   // { note, monthKey, opener, state }

  // Safari trên iPhone tự phóng to chữ khi khối nội dung rộng hơn khung (trang A4 1123px trong khung 390px), cột giữ bề rộng px
  // nên chữ xuống dòng, đè lên nhau và phép chia trang đo sai. Mọi khung xem trước và khung in tắt việc này (DIEN-THOAI-DEBIT-01).
  const NO_INFLATE = 'html{-webkit-text-size-adjust:100%;text-size-adjust:100%}';
  const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Dịch vụ mặc định theo sổ: cảng = Sea freight, bộ = Road freight; sầu riêng = Durian.
  function defaultService() {
    const row = live.customerRow?.(customerId) ?? {};
    const mode = row.transport_mode === 'BO' ? 'Road freight 陆运' : 'Sea freight 海运';
    const goods = /sau ?rieng/.test(String(row.commodity ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()) ? 'Durian 榴莲' : '';
    return [mode, goods].filter(Boolean).join(' · ');
  }
  function defaultDisplay() {
    const row = live.customerRow?.(customerId);
    return String(row?.display_name ?? row?.name ?? live.customerName(customerId) ?? '').split(' · ')[0];
  }

  const field = (name, label, value, { type = 'text', area = false, hint = '' } = {}) => `<label class="debit-field"><span>${escape(label)}</span>${area
    ? `<textarea name="${name}" rows="2">${escape(value)}</textarea>`
    : `<input name="${name}" type="${type}" value="${escape(value)}"${type === 'number' ? ' min="0" max="365" step="1"' : ''} autocomplete="off">`}${hint ? `<small>${escape(hint)}</small>` : ''}</label>`;
  function form(state) {
    const { issuer, buyer, payment, usd } = state;
    return `<form class="debit-form" novalidate>
      <fieldset><legend>Chứng từ</legend>${field('number', 'Số debit note', state.number)}${field('issueDate', 'Ngày phát hành', state.issueDate, { type: 'date' })}
        ${field('paymentDays', 'Số ngày thanh toán', String(state.paymentDays), { type: 'number', hint: 'Hạn thanh toán = ngày phát hành + số ngày.' })}
        ${field('service', 'Dịch vụ (in trên chứng từ)', state.service)}${field('vatNo', 'Số hóa đơn GTGT (nếu có)', state.vatNo)}</fieldset>
      <fieldset><legend>Bên phát hành</legend><label class="debit-field"><span>Công ty</span><select name="issuerCode">${ISSUERS.map(item =>
        `<option value="${item.code}"${item.code === state.issuerCode ? ' selected' : ''}>${escape(item.label)}</option>`).join('')}</select></label>
        ${field('issuer.name', 'Tên', issuer.name)}${field('issuer.address', 'Địa chỉ', issuer.address, { area: true })}${field('issuer.taxId', 'Mã số thuế', issuer.taxId)}
        ${field('issuer.tel', 'Điện thoại', issuer.tel)}${field('issuer.email', 'Email', issuer.email)}</fieldset>
      <fieldset><legend>Khách (BILL TO)</legend>${field('buyer.display', 'Tên hiển thị', buyer.display)}${field('buyer.legal', 'Tên pháp lý', buyer.legal)}
        ${field('buyer.address', 'Địa chỉ', buyer.address, { area: true })}${field('buyer.attn', 'Người nhận (Attn)', buyer.attn)}</fieldset>
      <fieldset><legend>Thanh toán</legend>${field('payment.beneficiary', 'Người nhận tiền', payment.beneficiary)}${field('payment.address', 'Địa chỉ người nhận', payment.address, { area: true })}
        ${field('payment.bank', 'Ngân hàng', payment.bank)}${field('payment.bankAddress', 'Địa chỉ ngân hàng', payment.bankAddress, { area: true })}
        ${field('payment.account', 'Số tài khoản', payment.account)}<label class="debit-field"><span>Loại tiền tài khoản</span><select name="payment.currency">${['USD', 'VND'].map(code =>
          `<option${code === payment.currency ? ' selected' : ''}>${code}</option>`).join('')}</select></label>${field('payment.swift', 'SWIFT', payment.swift)}</fieldset>
      <fieldset><legend>Quy đổi USD</legend><label class="debit-check"><input type="checkbox" name="usd.on"${usd.on ? ' checked' : ''}> In thêm số tiền quy đổi USD</label>
        ${field('usd.rate', 'Tỷ giá VND/USD', usd.rate, { hint: 'Một tỷ giá cho cả chứng từ, quy đổi một lần trên tổng.' })}${field('usd.source', 'Nguồn tỷ giá', usd.source)}
        ${field('usd.date', 'Ngày lấy tỷ giá', usd.date, { type: 'date' })}</fieldset></form>`;
  }
  // Đọc form → thông tin chứng từ (chỉ chữ; số tiền không nhập ở đây).
  function readForm() {
    const state = { issuer: {}, buyer: {}, payment: {}, usd: {} };
    for (const input of dialog.querySelectorAll('.debit-form [name]')) {
      const value = input.type === 'checkbox' ? input.checked : input.value.trim();
      const [head, tail] = input.name.split('.');
      if (tail) state[head][tail] = value; else state[head] = value;
    }
    state.paymentDays = /^\d+$/.test(state.paymentDays) ? Number(state.paymentDays) : NaN;
    return state;
  }

  const LEVEL = { block: 'Chặn', warn: 'Cảnh báo', info: 'Lưu ý' };
  function refresh() {
    const state = readForm();
    const checks = model.debitNoteChecks(open.note, state);
    const blocks = checks.filter(item => item.level === 'block').length, warns = checks.filter(item => item.level === 'warn').length;
    const ack = dialog.querySelector('.debit-ack input');
    const official = blocks === 0 && (warns === 0 || ack?.checked === true);
    open.state = state; open.official = official;
    dialog.querySelector('.debit-checks').innerHTML = checks.length ? checks.map(item => `<li class="is-${item.level}"><b>${LEVEL[item.level]}:</b> ${escape(item.text)}</li>`).join('')
      : '<li class="is-ok">Đủ điều kiện phát hành.</li>';
    const ackLabel = dialog.querySelector('.debit-ack');
    ackLabel.hidden = blocks > 0 || warns === 0;
    dialog.querySelector('.debit-status').textContent = `${open.note.containerCount} container · ${official ? 'bản chính thức' : 'bản nháp'}`;
    dialog.querySelector('.debit-print').textContent = official ? 'In / Lưu PDF' : 'In bản nháp';
    dialog.querySelector('.debit-excel').textContent = official ? 'Tải Excel' : 'Excel bản nháp';
    preview(printer.html(open.note, state, { model, draft: !official }));
    remember(state);
  }
  // Bản xem trước nằm trong khung riêng để CSS của trang sổ không lọt vào; chỉ thay nội dung nên giữ được chỗ đang cuộn.
  function preview(html) {
    const target = dialog.querySelector('.debit-preview')?.contentDocument;
    if (!target) return;
    if (!target.querySelector('.debit-root')) {
      target.open();
      target.write(`<!doctype html><html><head><meta charset="utf-8"><style>${NO_INFLATE}html,body{margin:0;background:#e6e9ee}body{padding:12px}${printer.SCREEN_CSS}.debit-root{zoom:.82}</style></head><body><div class="debit-root"></div></body></html>`);
      target.close();
    }
    target.querySelector('.debit-root').innerHTML = html;
    fitPreview();
  }
  // Điện thoại (DIEN-THOAI-DEBIT-01): thu bản xem trước vừa bề ngang khung để thấy cả trang, không cuộn ngang trong khung.
  // Màn rộng giữ cỡ cũ (v3 .82, v4 .6). Phép chia trang v4 đo ngoài .debit-root nên zoom không đổi số trang.
  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
  function fitPreview() {
    const target = dialog.querySelector('.debit-preview')?.contentDocument, box = target?.querySelector('.debit-root');
    if (!box || !open) return;
    const [max, pagePx] = open.v4 ? [0.74, 1123] : [0.82, 1209];   // v4: A4 ngang 297mm; v3: trang kê 297mm + lề 0,9in
    const room = target.documentElement.clientWidth - 24;          // body padding 12px hai bên
    // v4 (luồng D) luôn vừa bề ngang khung, tối đa .74; v3 chỉ thu trên điện thoại như cũ.
    box.style.zoom = (open.v4 || narrow()) && room > 0 ? String(Math.min(max, Math.floor((room / pagePx) * 100) / 100)) : '';
  }
  addEventListener('resize', () => {
    if (!open) return;
    fitPreview();
    if (open.v4) dialog.querySelector('.debit-excel').textContent = narrow() ? 'Gửi Excel' : 'Tải Excel';
  });
  function remember(state) {
    write(PROFILE_KEY, { ...read(PROFILE_KEY), [state.issuerCode]: { issuer: state.issuer, payment: state.payment } });
    write(CUSTOMER_KEY, { issuerCode: state.issuerCode, buyer: state.buyer, paymentDays: state.paymentDays, service: state.service, usd: { on: state.usd.on, source: state.usd.source } });
  }

  function showV3(monthKey, opener) {
    const note = model.debitNote(ctx.snapshot ?? {}, monthKey, ctx.feeTypes ?? []);
    const saved = read(CUSTOMER_KEY);
    const issuerCode = ISSUERS.some(item => item.code === saved.issuerCode) ? saved.issuerCode : 'HTH';
    const company = profile(issuerCode);
    const state = { number: model.suggestNumber(issuerCode, monthKey), issueDate: todayIso(), paymentDays: Number.isInteger(saved.paymentDays) ? saved.paymentDays : 15,
      service: saved.service || defaultService(), vatNo: '', issuerCode, issuer: company.issuer, payment: company.payment,
      buyer: { display: defaultDisplay(), legal: '', address: '', attn: '', ...saved.buyer },
      usd: { on: saved.usd?.on === true, rate: '', source: saved.usd?.source ?? '', date: todayIso() } };
    open = { note, monthKey, opener };
    dialog.innerHTML = `<div class="debit-panel"><header><h2>Debit note tháng ${escape(monthLabel(monthKey))}<small class="debit-status"></small></h2>
      <button type="button" class="debit-print">In / Lưu PDF</button><button type="button" class="debit-excel">Tải Excel</button><button type="button" class="debit-close">Đóng</button></header>
      <div class="debit-main">${form(state)}<div class="debit-side"><div class="debit-review" role="status"><ul class="debit-checks"></ul>
        <label class="debit-ack" hidden><input type="checkbox"> Tôi đã xem các cảnh báo, phát hành bản chính thức</label></div>
        <div class="debit-body"><iframe class="debit-preview" title="Xem trước debit note"></iframe></div></div></div></div>`;
    dialog.hidden = false;
    refresh();
    dialog.querySelector('.debit-print').focus();
  }
  // ---- Mẫu v4 (DEBIT-NOTE-03, docs/debit-note-v4/SPEC.md): một trang A4 ngang, 6 phép kiểm, sai thì không xuất. ----
  // Mẫu nào do cấu hình máy chủ quyết (GET /api/v7/debit-note/config, mặc định v3); ?debit=v4 hoặc ?debit=v3 trên địa chỉ trang
  // để xem thử mẫu kia. Tên phí lấy từ cấu hình; công ty phát hành (đầu trang) và tài khoản nhận tiền chọn từ Thông tin cty (THONG-TIN-CTY-01) hoặc theo cấu hình.
  const V4_CUSTOMER_KEY = `debit-note:v4:customer:${customerId}`;
  let configLoad = null;
  // THONG-TIN-CTY-01: danh bạ khách và tài khoản nhận tiền đọc từ Sheet thông tin khách hàng (GET /api/v7/company-info).
  const ACCOUNT_CN = { USD: '美元账号', VND: '越南盾账号', CNY: '人民币账号', EUR: '欧元账号' };
  const tail = number => `…${(String(number ?? '').replace(/\D/g, '') || String(number ?? '')).slice(-4)}`;   // số viết có dấu cách: "1044 009 276"
  const accountsOf = directory => (directory?.available ? directory.accounts : []);
  // Mỗi khách một nhãn để chọn: tên (cột A hoặc dòng đầu khối); trùng tên thì kèm dòng bắt đầu trên Sheet.
  const customersOf = directory => {
    const list = directory?.available ? directory.customers : [];
    const count = new Map();
    for (const item of list) count.set(item.name, (count.get(item.name) ?? 0) + 1);
    return list.map(item => ({ ...item, pickLabel: count.get(item.name) > 1 ? `${item.name} · dòng ${item.rows[0]}` : item.name }));
  };
  // Chữ Việt bỏ dấu khi in đầu trang (chứng từ không in tiếng Việt, DEBIT-NOTE-03).
  const plain = value => (value == null ? value : String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'));
  // Công ty phát hành chọn từ Thông tin cty thay cả đầu trang (tên, địa chỉ, MST, điện thoại, email) cho riêng chứng từ này;
  // tài khoản chọn ở hộp thay phần ngân hàng. Không chọn thì theo cấu hình máy chủ.
  function effectiveConfig(config, account, issuer) {
    let out = config;
    if (issuer) {
      const h = issuer.header ?? {};
      out = { ...out, company: { name: plain(h.name || issuer.company), address: plain(h.address), tax_id: plain(h.tax_id), tel: plain(h.tel), email: h.email } };
    }
    if (!account) return out;
    const payment = { ...(out?.payment ?? {}), beneficiary: account.beneficiary, bank: account.bank, account: account.account, swift: account.swift };
    if (account.currency) Object.assign(payment, { account_label_en: `${account.currency} Account`, account_label_cn: ACCOUNT_CN[account.currency] ?? '账号' });
    return { ...out, payment };
  }
  const issuerOf = (directory, label) => (label ? customersOf(directory).find(item => item.pickLabel === label) ?? null : null);
  // TAI-KHOAN-COT-E-01: tài khoản ở cột E (THONG TIN NGAN HANG) cùng khối với công ty đứng tên là tài khoản của chính công ty đó.
  // Chọn công ty đứng tên thì "Nhận tiền vào" tự chọn tài khoản USD đầu tiên của khối; danh sách để tài khoản của khối lên đầu,
  // rồi tới các tài khoản ở tab TÀI KHOẢN USD (bỏ số trùng).
  const digitsOf = number => String(number ?? '').replace(/\D/g, '');
  function accountsFor(directory, issuerLabel) {
    const issuer = issuerOf(directory, issuerLabel);
    const own = (issuer?.accounts ?? []).map(item => ({ ...item, own: issuer.pickLabel }));
    const seen = new Set(own.map(item => digitsOf(item.account)));
    return [...own, ...accountsOf(directory).filter(item => !seen.has(digitsOf(item.account)))];
  }
  const ownDefault = issuer => {
    const own = issuer?.accounts ?? [];
    return (own.find(item => item.currency === 'USD') ?? own.find(item => !item.currency) ?? own[0])?.id ?? '';
  };
  // ---- Hộp v4 theo luồng D (DEBIT-NOTE-03, người dùng chốt 12/11/2026; specs/v7-debit-note.md Mẫu v4 → Luồng). ----
  // Người dùng làm debit note từng khách, khi cần; công ty đứng tên, tài khoản và công ty khách đổi theo từng lần; gửi file Excel
  // qua Zalo hoặc WeChat. Nên: ba ô gõ tìm tên (chọn sẵn như lần trước của sổ), Excel là nút chính, không có ô xác nhận
  // (bảng có gì xuất nấy); chỉ chặn khi không có chuyến, không đọc được cấu hình hoặc phép cộng của chứng từ sai.
  const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const dotted = value => (value === null || value === undefined ? '' : value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
  // Gửi cho: tên, địa chỉ, MST của công ty khách theo Thông tin cty, in ở ô tên pháp lý của BILL TO (bỏ dấu khi in).
  const billText = item => (item ? [item.header?.name || item.company || item.name, item.header?.address,
    item.header?.tax_id ? `Tax ID ${item.header.tax_id}` : ''].filter(Boolean).join(', ') : '');
  const companyLine = item => [item.header?.name || item.company, item.header?.address].filter(Boolean).join(' · ');
  const PICKS = [['issuer', 'Đứng tên', 'Gõ tên công ty'], ['account', 'Nhận tiền vào', 'Gõ tên chủ tài khoản, ngân hàng'],
    ['bill', 'Gửi cho', 'Gõ tên công ty khách']];
  // Các lựa chọn của một ô: id, dòng chính, dòng phụ (trong danh sách), dòng xem lại (dưới ô), chữ để tìm.
  function pickOptions(kind) {
    const directory = open.directory, config = open.config ?? {};
    if (kind === 'account') {
      const pay = config.payment ?? {};
      const first = pay.account
        ? { id: '', main: pay.beneficiary || 'Tài khoản theo cấu hình', sub: [pay.bank, tail(pay.account), 'theo cấu hình'].filter(Boolean).join(' · ') }
        : { id: '', main: 'Chưa chọn', sub: 'Chứng từ in [Account no.]' };
      return [{ ...first, note: first.sub },
        ...accountsFor(directory, open.state.issuer).map(item => ({ id: item.id, main: item.beneficiary || item.label,
          sub: [item.bank, item.currency, tail(item.account), item.own ? `của ${item.own}` : ''].filter(Boolean).join(' · '),
          note: [item.bank, item.currency, `STK ${item.account}`, item.swift ? `SWIFT ${item.swift}` : ''].filter(Boolean).join(' · ') }))];
    }
    const companies = customersOf(directory).map(item => ({ id: item.pickLabel, main: item.pickLabel, sub: item.header?.name || item.company || '', item }));
    if (kind === 'issuer') {
      const company = config.company ?? {};
      return [{ id: '', main: company.name || 'Theo cấu hình', sub: 'Mặc định (theo cấu hình)', note: [company.name, company.address].filter(Boolean).join(' · ') },
        ...companies.map(option => ({ ...option, note: companyLine(option.item) }))];
    }
    return [{ id: '', main: 'Chưa chọn', sub: 'Chứng từ in [Customer legal name & address]', note: 'Chứng từ in [Customer legal name & address]' },
      ...companies.map(option => ({ ...option, note: billText(option.item) }))];
  }
  // VAT-DEBIT-01: VAT 8% tính trên Unit price hoặc cả dòng; có VAT thì không in ACCOUNT STATUS (sổ web chưa cộng VAT).
  const VAT_CHOICES = [['', 'Không'], ['price', 'Trên Unit price'], ['row', 'Trên cả dòng (giá + phí)']];
  // VAT-SO-01: tháng sổ đã cộng VAT thì chứng từ lấy VAT của sổ (ô chọn khóa) và in được ACCOUNT STATUS.
  const BOOK_VAT = { price: 'Theo sổ: trên đơn giá', row: 'Theo sổ: trên cả chuyến' };
  const bookVat = () => model.vatAt(ctx.snapshot?.vat, open.monthKey);
  const chosen = kind => pickOptions(kind).find(option => option.id === open.state[kind]) ?? pickOptions(kind)[0];
  const searchIcon = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="#3e5871" stroke-width="2"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>';
  function picksHtml() {
    const unread = open.directoryError ? `Chưa đọc được Thông tin cty: ${open.directoryError}` : open.directory?.available ? '' : 'Máy chủ chưa đọc Sheet thông tin khách hàng.';
    return PICKS.map(([kind, label, hint]) => `<div class="dn4-pick" data-kind="${kind}"><label for="dn4-${kind}">${label}</label>`
      + `<div class="dn4-combo"><input id="dn4-${kind}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="dn4-${kind}-list" autocomplete="off" placeholder="${escape(hint)}">`
      + `${searchIcon}<div class="dn4-list" id="dn4-${kind}-list" role="listbox" aria-label="${label}" hidden></div></div><small class="dn4-note"></small></div>`).join('')
      + (unread ? `<p class="dn4-warn">${escape(unread)}</p>` : '')
      + (bookVat() ? `<label class="dn4-check">VAT 8% <select name="vat" aria-label="VAT 8%" disabled title="Đổi ở Cài đặt sổ, mục VAT 8%">`
        + `<option selected>${BOOK_VAT[bookVat()]}</option></select></label>`
        : `<label class="dn4-check">VAT 8% <select name="vat" aria-label="VAT 8%">${VAT_CHOICES.map(([value, text]) =>
        `<option value="${value}"${open.state.vat === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`)
      + `<label class="dn4-check"><input type="checkbox" name="accountStatus"${open.state.accountStatus ? ' checked' : ''}> In thêm ACCOUNT STATUS</label>`;
  }
  // Ô gõ tìm: bấm vào là thả cả danh sách (chữ trong ô xóa, chữ cũ thành gợi ý), gõ là lọc, bỏ dấu khi so; rời ô thì hiện lại lựa chọn.
  const comboOf = kind => dialog.querySelector(`.dn4-pick[data-kind="${kind}"]`);
  function showPick(kind) {
    const box = comboOf(kind), option = chosen(kind);
    box.querySelector('input').value = option.main;
    const issuer = kind === 'account' && !open.state.account ? issuerOf(open.directory, open.state.issuer) : null;
    box.querySelector('.dn4-note').textContent = issuer && !issuer.accounts?.length
      ? `${issuer.pickLabel} chưa có tài khoản ở cột ngân hàng trên Sheet. ${option.note}` : option.note;
  }
  function openList(kind, query = '') {
    const box = comboOf(kind), input = box.querySelector('input'), list = box.querySelector('.dn4-list');
    const words = fold(query).split(/\s+/).filter(Boolean);
    // Khớp ở dòng chính (tên công ty, tên chủ tài khoản) lên trước khớp ở ngân hàng, địa chỉ.
    const has = text => words.every(word => fold(text).includes(word));
    const found = pickOptions(kind).filter(option => has(`${option.main} ${option.sub} ${option.note}`));
    const options = [...found.filter(option => has(option.main)), ...found.filter(option => !has(option.main))];
    list.innerHTML = options.length ? options.map((option, index) => `<div class="dn4-opt${index === 0 ? ' is-active' : ''}" role="option" id="dn4-${kind}-${index}"`
      + ` data-id="${escape(option.id)}" aria-selected="${option.id === open.state[kind]}"><b>${escape(option.main)}</b><span>${escape(option.sub)}</span></div>`).join('')
      : '<div class="dn4-empty">Không có tên này trong Thông tin cty.</div>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', options.length ? `dn4-${kind}-0` : '');
    fitList(kind);
  }
  // Điện thoại (DIEN-THOAI-DEBIT-01, bổ sung 13/11): danh sách thả xuống của ô dưới cùng bị thanh nút đáy và bàn phím che (đo khung iPhone 13
  // trên WebKit 13/11/2026: "Gửi cho" chỉ thấy 27/260px). Khi danh sách mở: ẩn xem trước và thanh nút (.is-picking), kéo ô lên
  // đầu vùng cuộn, danh sách cao vừa phần màn còn thấy trên bàn phím (visualViewport); đóng danh sách thì trả lại như cũ.
  let picking = null;
  function fitList(kind) {
    if (!narrow()) return;
    const panel = dialog.querySelector('.dn4'), form = dialog.querySelector('.dn4-form'), box = comboOf(kind);
    const input = box.querySelector('input'), list = box.querySelector('.dn4-list');
    if (picking !== kind) {
      picking = kind;
      panel.classList.add('is-picking');
      form.scrollTop += box.getBoundingClientRect().top - form.getBoundingClientRect().top;
    }
    const view = window.visualViewport, bottom = view ? view.offsetTop + view.height : innerHeight;
    list.style.maxHeight = `${Math.max(132, Math.floor(bottom - input.getBoundingClientRect().bottom - 10))}px`;
  }
  function unfitList(kind) {
    if (picking !== kind) return;
    picking = null;
    dialog.querySelector('.dn4')?.classList.remove('is-picking');
    comboOf(kind)?.querySelector('.dn4-list').style.removeProperty('max-height');
  }
  window.visualViewport?.addEventListener('resize', () => { if (open?.v4 && picking) fitList(picking); });
  function closeList(kind) {
    const box = comboOf(kind);
    if (!box) return;
    box.querySelector('.dn4-list').hidden = true;
    box.querySelector('input').setAttribute('aria-expanded', 'false');
    box.querySelector('input').removeAttribute('aria-activedescendant');
    unfitList(kind);
    showPick(kind);
  }
  function choose(kind, id) {
    const changed = open.state[kind] !== id;
    open.state[kind] = id;
    closeList(kind);
    if (narrow()) comboOf(kind).querySelector('input').blur();   // điện thoại: chọn xong thì cất bàn phím, hiện lại nút Gửi Excel
    if (kind === 'issuer' && changed) {   // đổi công ty đứng tên: tài khoản theo khối của công ty đó
      open.state.account = ownDefault(issuerOf(open.directory, id));
      showPick('account');
    }
    refreshV4();
  }
  function moveActive(kind, step) {
    const box = comboOf(kind), items = [...box.querySelectorAll('.dn4-opt')];
    if (!items.length) return;
    const at = Math.max(0, items.findIndex(item => item.classList.contains('is-active')));
    const next = items[(at + step + items.length) % items.length];
    items[at].classList.remove('is-active');
    next.classList.add('is-active');
    next.scrollIntoView({ block: 'nearest' });
    box.querySelector('input').setAttribute('aria-activedescendant', next.id);
  }
  const fileName = () => `${DebitNoteV4Xlsx.baseName(open.doc)}.xlsx`;
  // Dựng chứng từ theo lựa chọn, chia trang (đo trong khung xem trước) rồi vẽ; nút xuất chỉ khóa khi còn chặn.
  function refreshV4() {
    const s = open.state;
    const account = accountsFor(open.directory, s.issuer).find(item => item.id === s.account) ?? null;
    const bill = customersOf(open.directory).find(item => item.pickLabel === s.bill) ?? null;
    const config = effectiveConfig(open.config, account, issuerOf(open.directory, s.issuer));
    // Số debit: đuôi là số cuối tên sổ; ngày phát hành là ngày xuất theo giờ VN (VAT-DEBIT-01, người dùng 29/11/2026).
    const vat = bookVat() ? 'book' : s.vat;
    const form = { number: model.suggestNumber('HTH', open.monthKey, defaultDisplay()), issueDate: todayIso(), vat, accountStatus: s.accountStatus, book: defaultDisplay(),
      customer: { nameEn: s.nameEn, nameZh: s.nameZh, legal: billText(bill) } };
    const doc = DebitNoteV4.fromLedger(ctx.snapshot ?? {}, open.monthKey, { model, feeTypes: ctx.feeTypes ?? [], feeColumnIds: ctx.feeColumnIds ?? [], config, form, origin: s.origin });
    const warehouse = dialog.querySelector('[name="origin"]');
    warehouse.innerHTML = '<option value="all">Tất cả</option>' + doc.origins.map(item =>
      `<option value="${escape(JSON.stringify(item.value))}">${escape(item.label)}</option>`).join('');
    warehouse.value = s.origin === null ? 'all' : JSON.stringify(s.origin);
    const scope = dialog.querySelector('.dn4-scope');
    scope.textContent = s.origin === null
      ? 'Lọc theo cột Nơi đi. Dòng thiếu kho và điều chỉnh tháng ở nhóm Chưa có kho / phí chung.'
      : `Đang xuất: ${doc.originLabel}. Không in số dư và phiếu thu chung của sổ. Phí chưa có kho nằm ở nhóm Chưa có kho / phí chung.`;
    const blocks = [...(open.configError ? [{ text: `Không đọc được cấu hình debit note: ${open.configError}` }] : []),
      ...DebitNoteV4.checks(doc).filter(item => item.level === 'block')];
    Object.assign(open, { doc, ready: blocks.length === 0 });
    const accountBox = dialog.querySelector('[name="accountStatus"]');
    const manualVat = Boolean(vat) && vat !== 'book';
    if (accountBox) { accountBox.disabled = manualVat || s.origin !== null; accountBox.checked = s.accountStatus && !accountBox.disabled; }
    const stop = dialog.querySelector('.debit-checks');
    stop.hidden = !blocks.length;
    stop.textContent = blocks.map(item => `Chưa xuất được: ${item.text}`).join(' ');
    for (const button of dialog.querySelectorAll('.debit-print, .debit-excel')) button.disabled = !open.ready;
    dialog.querySelector('.debit-excel').textContent = narrow() ? 'Gửi Excel' : 'Tải Excel';
    const missing = doc.rows.filter(row => !row.feeOnly && row.amount === null).length;
    dialog.querySelector('.debit-status').textContent = [doc.originLabel, `${doc.total.count} container`, `${dotted(doc.total.amount)} đ`,
      missing ? `${missing} chuyến chưa có giá` : '', doc.oceanMissing ? `${doc.oceanMissing} chuyến chưa nhập cước tàu` : '',
      doc.vesselMissing ? `${doc.vesselMissing} chuyến chưa đủ tên tàu, ETD, ETA` : '', doc.vesselUnread ? 'chưa đọc được tên tàu từ file booking' : ''].filter(Boolean).join(' · ');
    const target = dialog.querySelector('.debit-preview')?.contentDocument;
    if (target) {
      if (!target.querySelector('.debit-root')) {
        target.open();
        target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${NO_INFLATE}html,body{margin:0;background:#e6e9ee}body{padding:12px}`
          + '.debit-root{zoom:.6}.debit-root [data-page]{margin:0 auto 16px;box-shadow:0 1px 6px #0003}</style></head><body><div class="debit-root"></div></body></html>');
        target.close();
      }
      open.pages = DebitNoteV4.split(doc, target);
      target.querySelector('.debit-root').innerHTML = DebitNoteV4.pagesHtml(doc, open.pages);
      fitPreview();
    }
    write(V4_CUSTOMER_KEY, { customer: { nameEn: s.nameEn, nameZh: s.nameZh }, issuer: s.issuer, account: s.account, bill: s.bill, accountStatus: s.accountStatus === true, vat: s.vat });
  }
  // Tháng chọn được trong hộp: các tháng có chuyến lên chứng từ (chuyến web đã xác nhận, dòng chuyến của sổ gốc), mới trước.
  const monthsOnBook = () => {
    const snap = ctx.snapshot ?? {}, month = row => String(row.month ?? '').slice(0, 7);
    return [...new Set([...(snap.trips ?? []).filter(trip => !trip.deleted && trip.status === 'confirmed').map(month),
      ...(snap.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted).map(month)].filter(Boolean))];
  };
  function showV4(monthKey, opener, config, configError = '', directory = null, directoryError = '') {
    const remembered = read(V4_CUSTOMER_KEY), saved = remembered.customer ?? {};
    const name = DebitNoteV4.splitName(defaultDisplay());
    const companies = customersOf(directory);
    // Lựa chọn đã nhớ mà không còn trên Sheet thì coi như chưa chọn.
    const keep = (value, list, key) => (list.some(item => item[key] === value) ? value : '');
    const issuer = keep(remembered.issuer, companies, 'pickLabel');
    open = { v4: true, monthKey, opener, config, configError, directory, directoryError,
      state: { origin: null, issuer, account: keep(remembered.account, accountsFor(directory, issuer), 'id'), bill: keep(remembered.bill, companies, 'pickLabel'),
        accountStatus: remembered.accountStatus === true, vat: VAT_CHOICES.some(([value]) => value && value === remembered.vat) ? remembered.vat : '', nameEn: saved.nameEn || name.en, nameZh: saved.nameZh ?? name.zh } };
    picking = null;
    const months = [...new Set([monthKey, ...monthsOnBook()])].sort().reverse();
    dialog.innerHTML = `<div class="debit-panel dn4"><header><div class="dn4-head"><h2>Debit note · ${escape(defaultDisplay())}</h2><small class="debit-status"></small></div>`
      + `<select class="dn4-month" aria-label="Tháng công nợ">${months.map(key => `<option value="${key}"${key === monthKey ? ' selected' : ''}>Tháng ${escape(monthLabel(key))}</option>`).join('')}</select>`
      + '<button type="button" class="debit-close" aria-label="Đóng"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg></button></header>'
      + `<div class="debit-main"><div class="dn4-side"><div class="dn4-form"><label class="debit-field"><span>Kho / Nơi đóng hàng</span><select name="origin" aria-describedby="dn4-scope"></select></label><p id="dn4-scope" class="dn4-note dn4-scope" role="status"></p>${picksHtml()}</div><div class="dn4-done" hidden></div>`
      + '<div class="dn4-actions"><p class="debit-checks" role="status" hidden></p><button type="button" class="debit-excel dn4-primary">Tải Excel</button><button type="button" class="debit-print">PDF</button></div></div>'
      + '<div class="debit-body"><iframe class="debit-preview" title="Xem trước debit note"></iframe></div></div></div>';
    dialog.hidden = false;
    for (const [kind] of PICKS) showPick(kind);
    refreshV4();
    dialog.querySelector(open.ready ? '.debit-excel' : '.debit-close').focus();
  }
  function blobOf(bytes) { return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
  function downloadV4(bytes) {
    const url = URL.createObjectURL(blobOf(bytes));
    const link = document.createElement('a');
    link.href = url; link.download = fileName();
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  // Điện thoại: mở khung chia sẻ của máy (chọn Zalo, WeChat) nếu trình duyệt chia sẻ được file; không thì tải về như máy tính.
  async function sendV4() {
    if (!open.ready) return;
    const bytes = DebitNoteV4Xlsx.xlsx(open.doc), name = fileName();
    const file = narrow() && typeof File === 'function' ? new File([bytes], name, { type: blobOf(bytes).type }) : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); showDone(true); }
      catch (error) { if (error?.name !== 'AbortError') { downloadV4(bytes); showDone(false); } }
      return;
    }
    downloadV4(bytes);
    showDone(false);
  }
  // Xuất xong: tên file và lời nhắn Việt/Trung để dán kèm file vào Zalo/WeChat.
  function messageOf(doc) {
    const [year, month] = doc.monthKey.split('-').map(Number);
    const scope = doc.originLabel ? ` (${doc.originLabel})` : '';
    return `Gửi anh/chị debit note tháng ${month}/${year}${scope}: ${doc.total.count} container, tổng ${dotted(doc.total.amount)} đ.\n`
      + `您好，附上${year}年${month}月账单${doc.originLabel ? ` (${DebitNoteV4.latin(doc.originLabel)})` : ''}：${doc.total.count}个柜，合计${DebitNoteV4.money(doc.total.amount)}越南盾。`;
  }
  function showDone(shared) {
    const done = dialog.querySelector('.dn4-done');
    done.innerHTML = `<p class="dn4-done-title"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>`
      + `${shared ? 'Đã mở khung gửi file' : 'Đã tải file Excel'}</p><p class="dn4-file">${escape(fileName())}</p><p class="dn4-msg">${escape(messageOf(open.doc))}</p>`
      + '<div class="dn4-done-actions"><button type="button" class="dn4-copy">Copy lời nhắn</button><button type="button" class="dn4-back">Sửa lại</button></div>';
    done.hidden = false;
    dialog.querySelector('.dn4-form').hidden = true;
    dialog.querySelector('.dn4-actions').hidden = true;
    done.querySelector('.dn4-copy').focus();
  }
  function hideDone() {
    dialog.querySelector('.dn4-done').hidden = true;
    dialog.querySelector('.dn4-form').hidden = false;
    dialog.querySelector('.dn4-actions').hidden = false;
    dialog.querySelector('.debit-excel').focus();
  }
  async function copyMessage(button) {
    const text = messageOf(open.doc);
    // Clipboard của trình duyệt có thể treo khi chờ quyền (Chrome không giao diện trên Linux) thay vì báo lỗi: chờ tối đa 0,8 giây.
    const wrote = await Promise.race([navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false),
      new Promise(resolve => { setTimeout(() => resolve(false), 800); })]);
    if (!wrote) {   // trình duyệt chặn clipboard (trang không an toàn, chưa cho quyền): chép bằng ô ẩn
      const area = document.createElement('textarea');
      area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(area); area.select(); document.execCommand?.('copy'); area.remove();
    }
    button.textContent = 'Đã copy';
  }
  // In bằng khung ẩn: chia trang lại trong chính khung in (cùng bề ngang 297mm), khổ A4 ngang lề 0 theo @page.
  function printV4() {
    if (!open.ready) return;
    const frame = document.createElement('iframe');
    frame.className = 'debit-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:297mm;height:210mm;border:0;right:0;bottom:0;visibility:hidden';
    document.body.append(frame);
    const target = frame.contentDocument;
    target.open();
    target.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(DebitNoteV4Xlsx.baseName(open.doc))}</title><style>${NO_INFLATE}${DebitNoteV4.PRINT_CSS}</style></head><body></body></html>`);
    target.close();
    const pages = DebitNoteV4.split(open.doc, target);
    target.body.innerHTML = DebitNoteV4.pagesHtml(open.doc, pages);
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }
  async function show(monthKey, opener) {
    configLoad ??= ctx.api.readDebitConfig();
    // Sửa 13/11/2026: bấm nút từ ô đang gõ thì ô đó vừa gửi lệnh lưu; chờ lệnh xong và sổ đọc lại rồi mới dựng chứng từ.
    await ctx.api.settle?.();
    let config = null, configError = '';
    try { config = await configLoad; } catch (error) { configError = CongNoNet.messageOf(error); configLoad = null; }
    const asked = new URLSearchParams(location.search).get('debit');
    const template = ['v3', 'v4'].includes(asked) ? asked : config?.template ?? 'v3';
    ownCompany = config?.company ?? {};
    if (template !== 'v4') { showV3(monthKey, opener); return; }
    // Danh bạ đọc lại mỗi lần mở hộp (Sheet sửa xong thì lần mở sau thấy); lỗi thì hộp vẫn dùng như trước.
    let directory = null, directoryError = '';
    try { directory = await (ctx.api.readCompanyInfo?.() ?? null); } catch (error) { directoryError = CongNoNet.messageOf(error); }
    showV4(monthKey, opener, config ?? {}, configError, directory, directoryError);
  }

  function close() {
    const opener = open?.opener;
    dialog.hidden = true; dialog.innerHTML = ''; open = null;
    const again = opener?.dataset?.month && root.querySelector(`.debit-open[data-month="${CSS.escape(opener.dataset.month)}"]`);
    (again || opener)?.focus?.();
  }
  const baseName = () => writer.baseName(open.state, open.monthKey, !open.official);
  function download() {
    const bytes = writer.xlsx(open.note, open.state, { model, draft: !open.official });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url; link.download = `${baseName()}.xlsx`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  // In bằng khung ẩn để không bị chặn cửa sổ bật lên; chọn "Lưu dưới dạng PDF" để ra file PDF (tên file = tiêu đề).
  function print() {
    const frame = document.createElement('iframe');
    frame.className = 'debit-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.append(frame);
    frame.contentDocument.open();
    frame.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(baseName())}</title><style>${NO_INFLATE}${printer.printCss(open.state.issuer.name)}</style></head>
      <body>${printer.html(open.note, open.state, { model, draft: !open.official })}</body></html>`);
    frame.contentDocument.close();
    printer.fitSummary(frame.contentDocument);
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('.debit-open');
    if (button) show(button.dataset.month, button);
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('.debit-close') || event.target === dialog) close();
    else if (event.target.closest('.debit-excel')) (open?.v4 ? sendV4 : download)();
    else if (event.target.closest('.debit-print')) (open?.v4 ? printV4 : print)();
    else if (event.target.closest('.dn4-copy')) copyMessage(event.target.closest('.dn4-copy'));
    else if (event.target.closest('.dn4-back')) hideDone();
    else if (open?.v4 && event.target.matches('.dn4-combo input') && comboOf(kindOf(event.target)).querySelector('.dn4-list').hidden) {
      event.target.value = '';   // bấm lại vào ô đang chọn (sau khi đã chọn một dòng) thì thả lại cả danh sách
      openList(kindOf(event.target));
    }
  });
  // Ô gõ tìm của hộp v4: bấm vào thả danh sách, gõ lọc, bấm (nhấn chuột) một dòng là chọn; rời ô là đóng.
  const kindOf = target => target?.closest?.('.dn4-pick')?.dataset.kind;
  dialog.addEventListener('focusin', event => {
    const kind = open?.v4 && event.target.matches('.dn4-combo input') && kindOf(event.target);
    if (!kind) return;
    event.target.placeholder = chosen(kind).main;
    event.target.value = '';
    openList(kind);
  });
  dialog.addEventListener('focusout', event => {
    const kind = open?.v4 && event.target.matches('.dn4-combo input') && kindOf(event.target);
    if (kind) closeList(kind);
  });
  dialog.addEventListener('mousedown', event => {
    const option = open?.v4 && event.target.closest('.dn4-opt');
    if (!option) return;
    event.preventDefault();   // giữ con trỏ ở ô, chọn trước khi ô mất chọn
    choose(kindOf(option), option.dataset.id);
  });
  dialog.addEventListener('input', event => {
    if (open?.v4) { const kind = event.target.matches('.dn4-combo input') && kindOf(event.target); if (kind) openList(kind, event.target.value); return; }
    if (!open || !event.target.closest('.debit-form, .debit-ack') || event.target.name === 'issuerCode') return;   // đổi công ty xử lý ở change
    if (event.target.name === 'number') event.target.dataset.touched = '1';
    (open.v4 ? refreshV4 : refresh)();
  });
  dialog.addEventListener('change', event => {
    if (!open) return;
    if (open.v4) {
      if (event.target.name === 'accountStatus') { open.state.accountStatus = event.target.checked; refreshV4(); }
      else if (event.target.name === 'vat') { open.state.vat = event.target.value; refreshV4(); }
      else if (event.target.name === 'origin') { open.state.origin = event.target.value === 'all' ? null : JSON.parse(event.target.value); refreshV4(); }
      else if (event.target.matches('.dn4-month')) { open.monthKey = event.target.value; open.state.origin = null; hideDone(); refreshV4(); }
      return;
    }
    if (event.target.name === 'issuerCode') {   // đổi bên phát hành: điền lại thông tin công ty và gợi ý số mới
      const company = profile(event.target.value);
      for (const [group, values] of Object.entries(company))
        for (const [key, value] of Object.entries(values)) { const input = dialog.querySelector(`[name="${group}.${key}"]`); if (input) input.value = value ?? ''; }
      const number = dialog.querySelector('[name="number"]');
      if (!number.dataset.touched) number.value = model.suggestNumber(event.target.value, open.monthKey);
    }
    if (event.target.closest('.debit-form, .debit-ack')) refresh();
  });
  dialog.addEventListener('keydown', event => {
    const kind = open?.v4 && event.target.matches?.('.dn4-combo input') && kindOf(event.target);
    if (kind) {
      const list = comboOf(kind).querySelector('.dn4-list');
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (list.hidden) openList(kind); else moveActive(kind, event.key === 'ArrowDown' ? 1 : -1); return; }
      if (event.key === 'Enter') { event.preventDefault(); const active = list.querySelector('.dn4-opt.is-active'); if (!list.hidden && active) choose(kind, active.dataset.id); return; }
      if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); closeList(kind); event.target.select(); return; }
    }
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;   // giữ Tab trong hộp
    const items = [...dialog.querySelectorAll('button, input, select, textarea')].filter(item => !item.closest('[hidden]'));
    const at = items.indexOf(document.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); items[items.length - 1].focus(); }
    else if (!event.shiftKey && at === items.length - 1) { event.preventDefault(); items[0].focus(); }
  });
  ctx.busyChecks.push(() => !dialog.hidden);
};
;
/* Sổ khách V7 bản live — Bảng giá theo ngày hiệu lực (BANG-GIA-01, specs/v7-bang-gia-hieu-luc.md, giai đoạn 2).
 * Khung Bảng giá là ma trận nơi đi × đợt giá (BANG-GIA-05, specs/v7-bang-gia-ma-tran.md), khối phải Shipper áp giá TT,
 * nút "Điền giá theo bảng (N chuyến)" và chữ nhỏ ở ô Đơn giá. Server tra giá và ghi; trang không tự tính giá hay cộng tiền.
 * Nạp trước so-khach-v7-ui.js, dùng chung phạm vi của initLive qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).price = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, showNotice } = ctx;
  const TIER = { khach: 'giá khách', tt: 'giá TT' };
  let status = null;            // GET /api/v7/price-table/status của phiên bản sổ đang vẽ
  let loadedVersion = null;
  let confirm = null;           // { kind: 'ready'|'reapply', ids }
  let sending = false;
  let form = null;              // bảng giá đang sửa trong khung { rows, periods, cells, base, ships, aliases }; null = khung đóng
  let savedShape = '';
  let bar = null;               // { kind: 'info'|'ok'|'bad', text } | { kind: 'ask' }
  let bookShippers = [];
  let loading = false;          // đang đọc bảng giá: chưa hiện lưới để không gõ vào bảng sắp bị thay
  let nextUid = 1;

  // ---- Trạng thái giá: tải lại khi phiên bản sổ đổi; server cũ chưa có đường này thì coi như sổ chưa có bảng giá ----
  // MO-SO-NHANH-04: trạng thái cho bản GET đầu đã đọc từ đầu trang (so-khach-v7-prefetch.js), song song với sổ; bản GET đầu
  // không đọc lại. Chỉ dùng cho bản đầu: sổ chưa hiệu lực lúc mở rồi mới có số dư đầu thì bản sau đọc như thường.
  const early = globalThis.SoKhachV7Prefetch?.take?.('prices', customerId) ?? null;
  let fromEarly = Boolean(early);
  ctx.priceOnSnapshot = data => {
    if (!data) return;
    const first = fromEarly;
    fromEarly = false;
    if (data.status !== 'active' || data.version === loadedVersion) return;
    loadedVersion = data.version;
    if (!first) loadStatus();
  };
  if (early) loadStatus(early);
  ctx.busyChecks.push(() => form !== null || confirm !== null);
  async function loadStatus(first = null) {
    try {
      const url = `/api/v7/price-table/status?customer=${encodeURIComponent(customerId)}`;
      // Bản đọc sớm lỗi mạng thì đọc lại một lần như thường.
      const response = await (first ? first.catch(() => fetch(url, { cache: 'no-store' })) : fetch(url, { cache: 'no-store' }));
      if (!response.ok) return;
      const data = await response.json();
      if (typeof data?.ready_count !== 'number' || !Array.isArray(data.trips)) return;
      // Chỉ vẽ lại khi phần hiện ra đổi: vẽ lại cả sổ sẽ đóng các khung chi tiết đang mở.
      const shape = value => JSON.stringify([value?.has_table, value?.ready_count, value?.ready_total_vnd, value?.reapply_count,
        (value?.trips ?? []).map(trip => [trip.trip_id, trip.ready, trip.differs, trip.from_table, trip.lookup])]);
      if (shape(data) === shape(status)) return;
      status = data;
      if (confirm && !confirmIds(confirm.kind).length) confirm = null;
      // Khung hỏi áp giá đang mở thì vẽ ngay để số chuyến trong khung đúng với lệnh sắp gửi.
      if (confirm) ctx.redraw(); else ctx.redrawWhenFree();
    } catch { /* giữ trạng thái cũ; lần đọc sổ sau thử lại */ }
  }
  const tripsOf = () => new Map((ctx.snapshot?.trips ?? []).map(trip => [trip.id, trip]));
  const lookupOf = id => status?.trips.find(row => row.trip_id === id)?.lookup ?? {};
  // Áp lại giá mới chỉ cho chuyến đang theo bảng và tính vào sổ, ở mọi tháng (BO-KHOA-THANG-01).
  function confirmIds(kind) {
    const trips = tripsOf();
    return (status?.trips ?? []).filter(row => kind === 'ready' ? row.ready
      : row.differs && row.from_table && trips.get(row.trip_id)?.editable === true).map(row => row.trip_id);
  }

  // SO-GON-06: "Điền giá theo bảng" là việc (thanh việc), "Bảng giá" là cài đặt của sổ (nút hình trên thanh chuyến, sửa đổi
  // 4/12/2026).
  ctx.priceButtons = active => {
    if (!active) return { task: '', setting: '' };
    const ready = status?.ready_count ?? 0;
    return { setting: '<button class="price-table-open" aria-haspopup="dialog" aria-label="Bảng giá" title="Bảng giá"><svg viewBox="0 0 24 24" aria-hidden="true">'
      + '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/>'
      + '<circle cx="7.5" cy="7.5" r="1.2"/></svg></button>',
      task: ready && !confirm ? `<button class="price-table-apply">Điền giá theo bảng (${ready} chuyến)</button>` : '' };
  };

  // Sau khi vẽ sổ: nhãn ngắn ở ô Đơn giá và khung hỏi lại dưới đầu sổ. SO-GON-07 (23/11/2026, người dùng chọn A): mỗi chuyến một
  // dòng (trước chữ nhỏ xuống dòng dưới số làm mỗi chuyến cao hai dòng). Giá ghi theo bảng không in chữ (rê chuột thấy); khác bảng
  // in nhãn "≠ bảng" cùng dòng; chưa có giá thì "chưa có giá" đổi thành lý do ngắn; số của bảng và câu đầy đủ ở chữ rê chuột.
  // SO-GON-08 gói 8: các chữ này cần chỗ nên sổ có bảng giá giữ cột Đơn giá 136px (sổ khác 116px); đổi has_table thì sổ vẽ lại.
  const REASONS = { UNKNOWN_LOCATION: ['ngoài bảng giá', 'Nơi đi chưa có trong bảng giá'], UNKNOWN_DESTINATION: ['chưa có đích', 'Bảng giá chưa có giá cho nơi đến này, cũng chưa có giá chung (Nơi đến trống) của nơi đi'], NO_PERIOD: ['ngoài ngày có giá', 'Bảng giá chưa có giá cho ngày chuyến này'],
    NO_DATE: ['thiếu ngày', 'Chuyến thiếu ngày nên chưa tra được giá'], NO_ORIGIN: ['thiếu nơi đi', 'Chuyến thiếu nơi đi nên chưa tra được giá'], NO_DESTINATION: ['thiếu nơi đến', 'Chuyến thiếu nơi đến mà nơi đi chỉ có giá theo từng nơi đến'] };
  ctx.priceTableOn = () => status?.has_table === true;
  ctx.priceAfterRender = active => {
    if (!active || !status) return;
    for (const row of status.trips) {
      // Ô Đơn giá: vị trí đổi khi sổ không có cột Shipper (audit UX 31/10/2026).
      const cell = root.querySelector(`[data-row="trip-${row.trip_id}"]`)?.children[ctx.columns.unitPrice()];
      if (!cell) continue;
      const lookup = row.lookup ?? {};
      const tier = TIER[lookup.tier] ?? '';
      // `say`: chữ thay "chưa có giá" (chuyến chưa có giá); `tag`: nhãn nhỏ cùng dòng sau số.
      let say = '', tag = '', cls = 'price-hint', title = '';
      if (row.ready) { say = 'chờ điền giá'; cls += ' price-ready'; title = `Bảng giá có ${fmt(lookup.unit_price_vnd)} (${tier}${lookup.any_destination ? ', giá chung của nơi đi' : ''}). Bấm "Điền giá theo bảng" để ghi.`; }
      else if (row.differs) { tag = '≠ bảng'; cls += ' price-diff'; title = `Khác bảng giá: bảng ${fmt(lookup.unit_price_vnd)} (${tier})`; }
      else if (row.from_table) title = `Giá ghi theo bảng (${tier})`;
      else if (row.unit_price_vnd == null && lookup.reason === 'NO_RATE') { say = `thiếu ${tier || 'giá'}`; title = `Bảng giá có chuyến từ ${lookup.location ?? 'nơi đi này'} đến ${lookup.destination ?? 'nơi đến này'} nhưng chưa có ${tier || 'giá'}`; }
      else if (row.unit_price_vnd == null && REASONS[lookup.reason]) [say, title] = REASONS[lookup.reason];
      if (title) cell.title = title;
      if (say && cell.classList.contains('missing') && cell.children.length === 0) cell.innerHTML = `<span class="${cls}">${escape(say)}</span>`;
      else if (say || tag) cell.insertAdjacentHTML('beforeend', `<small class="${cls}">${escape(say || tag)}</small>`);
      if (row.differs) cell.classList.add('price-differs');
    }
    const reapply = confirmIds('reapply').length;
    const strip = reapply && confirm?.kind !== 'reapply'
      ? `<div class="price-strip">Bảng giá đã đổi: <strong>${reapply}</strong> chuyến đang ghi theo giá cũ của bảng. <button type="button" class="price-reapply-open">Áp lại giá mới</button></div>` : '';
    root.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', strip);
    root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', confirmPanel());
  };
  function confirmPanel() {
    if (!confirm) return '';
    const count = confirm.ids.length;
    const trips = tripsOf();
    const months = [...new Set(confirm.ids.map(id => monthKey(trips.get(id)?.month)).filter(Boolean))].sort()
      .map(key => `tháng ${monthLabel(key)}`).join(', ');
    const head = confirm.kind === 'ready'
      ? `<strong>Điền giá theo bảng cho ${count} chuyến${months ? ` ${escape(months)}` : ''}?</strong> Tổng còn nợ tăng <strong>${fmt(status.ready_total_vnd)} đ</strong>.`
      : `<strong>Áp lại giá mới của bảng cho ${count} chuyến${months ? ` ${escape(months)}` : ''}?</strong> Đơn giá các chuyến này đổi theo bảng.`;
    const rows = confirm.ids.map(id => {
      const trip = trips.get(id) ?? {};
      const lookup = lookupOf(id);
      return `<tr><td>${escape(trip.container ?? '')}</td><td>${trip.event_date ? escape(dateText(trip.event_date)) : ''}</td><td>${escape(trip.origin ?? '')}</td><td>${escape(trip.destination ?? '')}</td><td>${escape(trip.shipper || '–')}</td>
        ${confirm.kind === 'reapply' ? `<td class="num">${fmt(trip.unit_price_vnd)}</td>` : ''}<td class="num">${fmt(lookup.unit_price_vnd)}</td><td>${TIER[lookup.tier] ?? ''}</td></tr>`;
    }).join('');
    return `<div class="price-panel confirm" role="region" aria-label="Xác nhận điền giá theo bảng"><p>${head} Phiếu thu tự phân bổ lại theo nợ cũ trước.</p>
      <div class="price-confirm-list"><table><thead><tr><th>Số container</th><th>Ngày chuyến</th><th>Nơi đi</th><th>Nơi đến</th><th>Shipper</th>${confirm.kind === 'reapply' ? '<th class="num">Đang ghi</th>' : ''}<th class="num">Đơn giá theo bảng</th><th>Loại giá</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="price-actions"><button type="button" class="price-table-write primary">${confirm.kind === 'ready' ? `Điền ${count} giá` : `Áp ${count} giá`}</button><button type="button" class="price-table-cancel">Thôi</button></div></div>`;
  }
  async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let result = {};
    try { result = await response.json(); } catch { /* lỗi không có thân */ }
    return { ok: response.ok, result };
  }
  async function writeApply(button) {
    if (sending || !confirm) return;
    if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
    sending = true; button.disabled = true;
    const { ids, kind } = confirm;
    let outcome;
    try {
      outcome = await post('/api/v7/price-table/apply', { customer_id: customerId, expected_version: ctx.snapshot.version,
        idempotency_key: crypto.randomUUID(), trip_ids: ids });
    } catch {
      sending = false; button.disabled = false;
      showNotice('Chưa rõ kết quả điền giá. Tải lại sổ để kiểm tra trước khi thử lại.');
      return;
    }
    sending = false;
    confirm = null;
    try { await api.read(); } catch { showNotice('Đã gửi lệnh điền giá; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(outcome.ok ? `Đã ${kind === 'ready' ? 'điền giá' : 'áp lại giá'} theo bảng cho ${ids.length} chuyến.`
      : `Chưa điền giá nào. ${outcome.result.message || 'Tải lại sổ rồi thử lại.'}`);
  }

  // ---- Khung Bảng giá: ma trận nơi đi × đợt giá (BANG-GIA-05, specs/v7-bang-gia-ma-tran.md) ----
  // Hàng = cặp Nơi đi · Nơi đến; cột = một đợt (Từ ngày, Đến ngày) như server lưu, mỗi đợt một cặp ô Giá khách | Giá TT.
  // Trang chỉ sắp xếp và kiểm dạng dữ liệu; tra giá, đổi giá chuyến và tiền vẫn do server (BANG-GIA-02).
  const TIERS = ['khach', 'tt'];
  const SHOWN = 3;                // số đợt mới nhất hiện mặc định
  let ui = { side: 'ship', period: null, showAll: false, filter: '' };   // khối phải: ship | period | new | paste
  let failed = false;           // đọc bảng giá lỗi: không cho sửa
  let original = null;          // bảng giá như server trả lúc mở, để bước xem lại nói bảng đổi gì
  let review = null;            // bước Xem lại trước khi lưu: { body, result, unknown }
  let errorList = [];
  const layer = () => {
    if (typeof document.createElement !== 'function') return { hidden: true, innerHTML: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false };
    const element = document.createElement('div');
    element.className = 'price-table-dialog';
    element.hidden = true;
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-modal', 'true');
    element.setAttribute('aria-label', 'Bảng giá của sổ');
    document.body.append(element);
    return element;
  };
  const dialog = layer();
  const $ = selector => dialog.querySelector(selector);
  const dmy = iso => iso ? dateText(iso) : '';
  // Ngày dạng d/m/yyyy hoặc dd/mm/yyyy (như Sheet hiện) → yyyy-mm-dd; sai thì null.
  function isoOf(text) {
    const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(text ?? '').trim());
    if (!match) return null;
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date.toISOString().slice(0, 10);
  }
  const addDays = (iso, days) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + days)).toISOString().slice(0, 10);
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Giá gõ/dán: "60,000,000", "60.000.000" hoặc "60000000"; trống hoặc "-" là chưa có giá (không phải 0). Sai thì throw.
  function priceOf(text) {
    const value = String(text ?? '').trim();
    if (!value || /^[-–—]$/.test(value)) return null;
    return model.parseVnd(value).toString();
  }
  const priceOk = text => { try { priceOf(text); return true; } catch { return false; } };
  // Khóa so tên như server (_price_key): hoa, gộp khoảng trắng.
  const keyOf = text => String(text ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  const dateTidy = text => { const iso = isoOf(text); return iso ? dmy(iso) : String(text ?? '').trim(); };
  const priceTidy = text => { try { const price = priceOf(text); return price == null ? '' : fmt(price); } catch { return String(text ?? '').trim(); } };
  const cellKey = (row, period) => `${row.uid}|${period.uid}`;
  const cellOf = (row, period) => form.cells.get(cellKey(row, period)) ?? { khach: '', tt: '' };
  const hasPrice = cell => Boolean(cell && (String(cell.khach).trim() || String(cell.tt).trim()));
  const named = row => Boolean(keyOf(row.kho) || keyOf(row.den));
  const used = row => named(row) || form.periods.some(period => hasPrice(form.cells.get(cellKey(row, period))));
  function setCell(row, period, tier, value, base) {
    const key = cellKey(row, period);
    const cell = form.cells.get(key) ?? { khach: '', tt: '' };
    cell[tier] = value;
    form.cells.set(key, cell);
    if (base !== undefined) { const old = form.base.get(key) ?? { khach: '', tt: '' }; old[tier] = base; form.base.set(key, old); }
  }
  const sortKey = period => [isoOf(period.from) ?? '9999-99-99', String(period.to).trim() ? (isoOf(period.to) ?? '9999-99-99') : '9999-12-31'];
  const sorted = () => [...form.periods].sort((a, b) => {
    const [x, y] = [sortKey(a), sortKey(b)];
    return x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]) || a.uid - b.uid;
  });
  // Nhãn đợt: "15/09 – 09/10/2026", cùng năm thì bỏ năm ở Từ ngày; Đến ngày trống thì "Từ 10/10/2026".
  function periodLabel(period) {
    const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
    if (!from) return period.from.trim() ? `Từ ${period.from.trim()}` : 'Chưa có Từ ngày';
    if (to === '') return `Từ ${dmy(from)}`;
    if (!to) return `${dmy(from)} – ${period.to.trim()}`;
    return `${from.slice(0, 4) === to.slice(0, 4) ? dmy(from).slice(0, 5) : dmy(from)} – ${dmy(to)}`;
  }
  const shortDate = period => isoOf(period.from) ? dmy(isoOf(period.from)) : period.from.trim();

  function fromServer(table) {
    const aliases = new Map((table?.locations ?? []).map(item => [keyOf(item.name), item.aliases ?? []]));
    const order = new Map((table?.locations ?? []).map((item, index) => [keyOf(item.name), index]));
    const next = { rows: [], periods: [], cells: new Map(), base: new Map(), ships: [...new Set((table?.tt_shippers ?? []).map(keyOf).filter(Boolean))], aliases };
    const byPair = new Map();
    for (const item of [...(table?.periods ?? [])].sort((a, b) => String(a.valid_from).localeCompare(String(b.valid_from)))) {
      const period = { uid: nextUid++, from: dmy(item.valid_from), to: dmy(item.valid_to), fresh: false, closes: [] };
      next.periods.push(period);
      for (const rate of item.rates ?? []) {
        const key = `${keyOf(rate.location)}|${keyOf(rate.destination)}`;
        if (!byPair.has(key)) byPair.set(key, { uid: nextUid++, kho: keyOf(rate.location), den: keyOf(rate.destination) });
        const cellId = `${byPair.get(key).uid}|${period.uid}`;
        for (const map of [next.cells, next.base]) { const cell = map.get(cellId) ?? { khach: '', tt: '' }; cell[rate.tier] = fmt(rate.unit_price_vnd); map.set(cellId, cell); }
      }
    }
    next.rows = [...byPair.values()].sort((a, b) => (order.get(a.kho) ?? 1e9) - (order.get(b.kho) ?? 1e9) || a.kho.localeCompare(b.kho)
      || (a.den ? 1 : 0) - (b.den ? 1 : 0) || a.den.localeCompare(b.den));
    return next;
  }
  // Bảng gửi server: mỗi cột còn giá là một đợt (cột cùng ngày gộp làm một); tên khác của nơi đi giữ như đã lưu.
  function payload() {
    const locations = new Map(), periods = new Map();
    // Nơi đi theo thứ tự hàng trên lưới, chỉ nơi đi còn ít nhất một giá.
    for (const row of form.rows) {
      const key = keyOf(row.kho);
      if (key && !locations.has(key) && form.periods.some(period => hasPrice(form.cells.get(cellKey(row, period))))) locations.set(key, { name: key, aliases: form.aliases.get(key) ?? [] });
    }
    for (const period of sorted()) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : null;
      for (const row of form.rows) {
        const key = keyOf(row.kho);
        const cell = form.cells.get(cellKey(row, period));
        if (!key || !hasPrice(cell)) continue;
        const periodKey = `${from}|${to}`;
        if (!periods.has(periodKey)) periods.set(periodKey, { valid_from: from, valid_to: to, rates: [] });
        for (const tier of TIERS) {
          const price = priceOf(cell[tier]);
          if (price != null) periods.get(periodKey).rates.push({ location: key, destination: keyOf(row.den), tier, unit_price_vnd: price });
        }
      }
    }
    return { tt_shippers: [...new Set(form.ships.map(keyOf).filter(Boolean))], locations: [...locations.values()],
      periods: [...periods.values()].sort((a, b) => a.valid_from.localeCompare(b.valid_from)) };
  }
  // Hình dạng để biết còn thay đổi chưa lưu: tập (đợt, nơi đi, nơi đến, loại giá, giá) đã chuẩn hóa và danh sách shipper TT.
  function shapeOf(value) {
    const items = [];
    for (const period of value.periods) for (const row of value.rows) {
      const cell = value.cells.get(cellKey(row, period));
      for (const tier of TIERS) if (cell && String(cell[tier]).trim()) items.push([dateTidy(period.from), dateTidy(period.to), keyOf(row.kho), keyOf(row.den), tier, priceTidy(cell[tier])].join('|'));
    }
    return JSON.stringify([items.sort(), [...new Set(value.ships.map(keyOf).filter(Boolean))].sort()]);
  }
  const editedCell = (row, period, tier) => priceTidy(cellOf(row, period)[tier]) !== priceTidy((form.base.get(cellKey(row, period)) ?? {})[tier]);
  const editedCount = () => { let n = 0; for (const period of form.periods) for (const row of form.rows) for (const tier of TIERS) if (editedCell(row, period, tier)) n += 1; return n; };

  // Kiểm cả bảng như server: ngày của đợt, giá từng ô, hàng thiếu/trùng nơi đi, trùng ngày cùng nơi đi + nơi đến + loại giá
  // (BANG-GIA-04 mục 4). Lỗi gắn vào đúng ô / đầu cột, kèm danh sách lỗi bằng chữ trên lưới.
  function check() {
    const cells = new Map(), rows = new Map(), periods = new Map(), list = [];
    const where = row => `${keyOf(row.kho) || 'Hàng không tên'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}`;
    for (const period of form.periods) {
      const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
      let text = '';
      if (!String(period.from).trim()) text = 'Thiếu Từ ngày';
      else if (!from) text = 'Từ ngày sai';
      else if (to === null) text = 'Đến ngày sai';
      else if (to && to < from) text = 'Đến trước Từ ngày';
      if (text) { periods.set(period.uid, text); list.push({ text: `Đợt ${periodLabel(period)}: ${text}`, period: period.uid }); }
    }
    const seen = new Map();
    form.rows.forEach((row, index) => {
      if (!used(row)) return;
      const key = `${keyOf(row.kho)}|${keyOf(row.den)}`;
      if (!keyOf(row.kho)) { rows.set(row.uid, 'Thiếu Nơi đi'); list.push({ text: `Hàng ${index + 1}: thiếu Nơi đi`, row: row.uid }); }
      else if (seen.has(key)) { rows.set(row.uid, 'Hai hàng trùng'); list.push({ text: `${where(row)} có hai hàng`, row: row.uid }); }
      else seen.set(key, row);
      for (const period of form.periods) for (const tier of TIERS) {
        if (priceOk(cellOf(row, period)[tier])) continue;
        cells.set(`${row.uid}|${period.uid}|${tier}`, 'sai');
        list.push({ text: `${where(row)}, đợt ${shortDate(period)}: ${tier === 'khach' ? 'Giá khách' : 'Giá TT'} sai`, cell: [row.uid, period.uid, tier] });
      }
    });
    // Trùng ngày: chỉ xét đợt có ngày đúng, trong cùng một hàng (hàng là cặp nơi đi + nơi đến) và cùng loại giá.
    const ranges = form.periods.filter(period => !periods.has(period.uid))
      .map(period => ({ period, from: isoOf(period.from), to: String(period.to).trim() ? isoOf(period.to) : '9999-12-31' }));
    for (const row of form.rows) {
      if (!keyOf(row.kho) || rows.has(row.uid)) continue;
      for (const tier of TIERS) {
        const have = ranges.filter(item => String(cellOf(row, item.period)[tier]).trim());
        for (let i = 0; i < have.length; i += 1) for (let j = i + 1; j < have.length; j += 1) {
          const [a, b] = [have[i], have[j]];
          if (!(a.from <= b.to && b.from <= a.to)) continue;
          const [first, second] = a.from <= b.from ? [a.period, b.period] : [b.period, a.period];
          cells.set(`${row.uid}|${a.period.uid}|${tier}`, 'trùng'); cells.set(`${row.uid}|${b.period.uid}|${tier}`, 'trùng');
          if (!periods.has(second.uid)) periods.set(second.uid, `Trùng ngày đợt ${shortDate(first)}`);
          if (!periods.has(first.uid)) periods.set(first.uid, `Trùng ngày đợt ${shortDate(second)}`);
          list.push({ text: `${where(row)}: đợt ${shortDate(second)} trùng ngày đợt ${shortDate(first)} (${TIER[tier]})`, cell: [row.uid, second.uid, tier] });
        }
      }
    }
    return { cells, rows, periods, list, size: list.length };
  }
  function periodState(period, errors) {
    if (errors.periods.has(period.uid)) return ['bad', errors.periods.get(period.uid)];
    if (period.fresh) return ['fresh', 'đợt mới'];
    const from = isoOf(period.from), to = String(period.to).trim() ? isoOf(period.to) : '';
    const now = today();
    if (from > now) return ['future', 'sắp áp dụng'];
    if (to && to < now) return ['old', 'hết hạn'];
    return ['now', 'đang dùng'];
  }
  // Cột hiện: 3 đợt mới nhất, cộng đợt đang chọn và đợt có lỗi; "Xem đợt cũ hơn" mở hết.
  function visiblePeriods(errors) {
    const all = sorted();
    if (ui.showAll || all.length <= SHOWN) return { shown: all, hidden: 0 };
    const keep = new Set(all.slice(-SHOWN).map(period => period.uid));
    for (const period of all) if (period.uid === ui.period || errors.periods.has(period.uid) || period.fresh) keep.add(period.uid);
    const shown = all.filter(period => keep.has(period.uid));
    return { shown, hidden: all.length - shown.length };
  }
  const visibleRows = () => {
    const needle = keyOf(ui.filter);
    return form.rows.filter(row => !needle || keyOf(row.kho).includes(needle) || keyOf(row.den).includes(needle) || !named(row));
  };
  // Ô khác đợt liền trước (cột gần nhất bên trái có giá của cùng hàng) thì đậm.
  function changedFromPrevious(row, period, tier, order) {
    const value = priceTidy(cellOf(row, period)[tier]);
    if (!value) return false;
    for (let i = order.indexOf(period) - 1; i >= 0; i -= 1) {
      const previous = form.cells.get(cellKey(row, order[i]));
      if (hasPrice(previous)) return priceTidy(previous[tier]) !== value;
    }
    return false;
  }

  async function openDialog() {
    form = fromServer(null);
    original = null; review = null;
    ui = { side: 'ship', period: null, showAll: false, filter: '' };
    loading = true;
    bar = { kind: 'info', text: 'Đang đọc bảng giá…' };
    savedShape = shapeOf(form);
    dialog.hidden = false;
    render();
    try {
      const data = await CongNoNet.fetchJson(`/api/v7/price-table?customer=${encodeURIComponent(customerId)}`, { what: 'bảng giá' });
      if (!data?.price_table) throw Error('Không đọc được bảng giá.');
      form = fromServer(data.price_table);
      original = data.price_table;
      bookShippers = Array.isArray(data.book_shippers) ? data.book_shippers : [];
      savedShape = shapeOf(form);
      bar = null;
    } catch (error) { bar = { kind: 'bad', text: CongNoNet.messageOf(error, 'Không đọc được bảng giá.') }; loading = false; failed = true; render(); return; }
    loading = false;
    render();
    $('.price-grid-title')?.focus();
  }
  function closeDialog() { form = null; review = null; bar = null; loading = false; failed = false; dialog.hidden = true; dialog.innerHTML = ''; root.querySelector('.price-table-open')?.focus(); ctx.redraw(); }
  const dirty = () => form && !loading && !failed && shapeOf(form) !== savedShape;
  function requestClose() {
    if (dirty()) { bar = { kind: 'ask' }; renderBar(); $('.price-bar .primary')?.focus(); return; }
    closeDialog();
  }
  const shipCount = name => bookShippers.find(item => keyOf(item.name) === keyOf(name))?.trip_count ?? 0;
  // Tên shipper gần giống một shipper TT: bỏ khoảng trắng/dấu chấm/gạch thì trùng, hoặc khác không quá 2 ký tự.
  const loose = text => keyOf(text).replace(/[\s.\-_,]/g, '');
  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const current = [i];
      for (let j = 1; j <= b.length; j += 1) current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
    return previous[b.length];
  }
  const lookalike = name => form.ships.find(ship => { const [a, b] = [loose(name), loose(ship)]; return a && b && (a === b || (Math.min(a.length, b.length) >= 5 && distance(a, b) <= 2)); });

  // Vẽ lại cả khung, giữ con trỏ ở ô đang đứng (ô giá, ô nơi đi, ô ở khối phải).
  function focusKey() {
    const el = document.activeElement;
    if (!el || !dialog.contains(el)) return null;
    const d = el.dataset ?? {};
    if (d.tier) return `input[data-row="${d.row}"][data-per="${d.per}"][data-tier="${d.tier}"]`;
    if (d.f) return `input[data-row="${d.row}"][data-f="${d.f}"]`;
    return el.id ? `#${el.id}` : null;
  }
  function rerender() {
    const key = focusKey();
    render();
    if (key) $(key)?.focus();
  }

  function render() {
    if (!form) return;
    const title = `<h2 class="price-grid-title" tabindex="-1">Bảng giá <span class="pm-book">${escape(live.customerName?.(customerId) ?? 'sổ khách')}</span></h2>`;
    if (review) { renderReview(); return; }
    if (loading || failed) {
      dialog.innerHTML = `<div class="price-table-panel"><header>${title}<span class="price-grow"></span><button type="button" class="price-table-close">Đóng</button></header><div class="price-bar"></div></div>`;
      renderBar();
      return;
    }
    const errors = check();
    const empty = !form.rows.length && !form.periods.length;
    dialog.innerHTML = `<div class="price-table-panel"><header>${title}<span class="price-dirty" hidden></span><span class="price-grow"></span>
        <button type="button" class="price-paste-open"${ui.side === 'paste' ? ' aria-pressed="true"' : ''}>Dán từ Sheet</button><button type="button" class="price-table-save primary">Xem lại và lưu</button><button type="button" class="price-table-close">Đóng</button></header>
      <div class="pm-body"><main class="pm-main">
        <div class="pm-tools"><input class="pm-find" id="pm-find" value="${escape(ui.filter)}" placeholder="Tìm nơi đi" aria-label="Tìm nơi đi" autocomplete="off" spellcheck="false">
          <span class="pm-hint"></span><button type="button" class="price-row-add">+ Thêm nơi đi</button><button type="button" class="price-new-open">${form.periods.length ? '+ Đổi giá từ ngày…' : '+ Thêm đợt giá'}</button></div>
        <div class="price-bar"></div><div class="pm-errors" role="alert"></div>${outsideStrip()}
        ${empty ? helpBox() : `<div class="pm-scroll">${grid(errors)}</div>`}
      </main><aside class="pm-side" aria-label="${ui.side === 'ship' ? 'Shipper áp giá TT' : 'Đợt giá'}">${side(errors)}</aside></div></div>
      <datalist id="price-ship-list">${bookShippers.map(item => `<option value="${escape(item.name)}">`).join('')}</datalist>`;
    renderBar();
    updateGrid(errors);
  }
  // Dải "nơi đi ngoài bảng" (BANG-GIA-05, người dùng chốt 13/11/2026): chuyến chưa có giá vì server tra ra UNKNOWN_LOCATION,
  // gom theo nơi đi chưa có hàng trên lưới. Nút chỉ thêm hàng trống để gõ giá; không tự điền giá, không ghi gì cho tới khi lưu.
  function outsideOrigins() {
    const trips = tripsOf();
    const have = new Set(form.rows.map(row => keyOf(row.kho)).filter(Boolean));
    const counts = new Map();
    for (const row of status?.trips ?? []) {
      const trip = trips.get(row.trip_id);
      if (row.lookup?.reason !== 'UNKNOWN_LOCATION' || row.unit_price_vnd != null || !trip || trip.deleted) continue;
      const key = keyOf(trip.origin);
      if (key && !have.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  function outsideStrip() {
    const origins = outsideOrigins();
    if (!origins.length) return '';
    const total = origins.reduce((sum, [, count]) => sum + count, 0);
    const shown = origins.slice(0, 5).map(([name, count]) => `${escape(name)} (${count} chuyến)`).join(', ');
    return `<div class="pm-outside" role="status"><span>${total} chuyến chưa có giá vì nơi đi ngoài bảng: ${shown}${origins.length > 5 ? `, và ${origins.length - 5} nơi đi khác` : ''}.</span>
      <button type="button" class="price-outside-add">Thêm ${origins.length} nơi đi này</button></div>`;
  }
  const SHEET_PICTURE = `<table class="price-sheet" aria-hidden="true"><tr><td class="s">EFFECTIVE FROM</td><td class="s">EFFECTIVE TO</td><td class="s">LOCATION</td><td class="s">… PRICE</td><td class="s r">TT PRICE</td><td class="g"></td><td class="o">SHIPPER ÁP GIÁ TT</td></tr>
      <tr><td class="s">15/09/2026</td><td class="s">09/10/2026</td><td class="s">LONG AN</td><td class="s n">58,000,000</td><td class="s r n">72,000,000</td><td class="g"></td><td class="o">TÊN SHIPPER</td></tr>
      <tr><td class="s">10/10/2026</td><td class="s"></td><td class="s">LONG AN</td><td class="s n">58,000,000</td><td class="s r n">66,000,000</td><td class="g"></td><td class="o"></td></tr></table>`;
  const pasteArea = id => `<textarea class="pm-paste" id="${id}" rows="3" placeholder="Bấm vào đây rồi Ctrl+V" aria-label="Dán vùng bảng giá từ Sheet" spellcheck="false"></textarea>`;
  function helpBox() {
    return `<div class="price-help"><div><p><strong>Sổ này chưa có bảng giá.</strong> Trên Sheet chọn vùng bảng giá như hình (kèm cột SHIPPER ÁP GIÁ TT nếu có), Ctrl+C, rồi dán vào ô dưới.</p>
      <p>Nơi đến để trống là giá chung của nơi đi; chỉ điền Nơi đến khi nơi đến đó có giá riêng.</p>${pasteArea('pm-paste-main')}</div>${SHEET_PICTURE}</div>`;
  }
  function grid(errors) {
    const { shown, hidden } = visiblePeriods(errors);
    const rows = visibleRows();
    const head1 = shown.map(period => {
      const [state, text] = periodState(period, errors);
      return `<th colspan="2" class="ph st-${state}${ui.period === period.uid ? ' sel' : ''}" data-per="${period.uid}"><button type="button" class="pm-period" data-per="${period.uid}" aria-label="Sửa ngày đợt ${escape(periodLabel(period))}">
        <span class="pd">${escape(periodLabel(period))}</span><span class="ps">${escape(text)}</span></button></th>`;
    }).join('');
    const head2 = shown.map(period => { const [state] = periodState(period, errors); return `<th class="num sep st-${state}">Giá khách</th><th class="num st-${state}">Giá TT</th>`; }).join('');
    const body = rows.map(row => {
      const label = `${keyOf(row.kho) || 'hàng mới'}${keyOf(row.den) ? ` → ${keyOf(row.den)}` : ''}`;
      return `<tr data-row="${row.uid}"><th class="pk" scope="row"><input data-row="${row.uid}" data-f="kho" value="${escape(row.kho)}" title="${escape(row.kho)}" aria-label="Nơi đi" autocomplete="off" spellcheck="false"></th>
        <td class="pn"><input data-row="${row.uid}" data-f="den" value="${escape(row.den)}" title="${escape(row.den)}" aria-label="Nơi đến của ${escape(keyOf(row.kho) || 'hàng mới')}" autocomplete="off" spellcheck="false"></td>
        <td class="px"><button type="button" class="price-row-drop" data-row="${row.uid}" aria-label="Bỏ hàng ${escape(label)}">×</button></td>
        ${shown.map(period => { const [state] = periodState(period, errors); const cell = cellOf(row, period); return TIERS.map(tier =>
          `<td class="pc st-${state}${tier === 'khach' ? ' sep' : ''}"><input class="num" data-row="${row.uid}" data-per="${period.uid}" data-tier="${tier}" value="${escape(cell[tier])}" placeholder="—"
            aria-label="${tier === 'tt' ? 'Giá TT' : 'Giá khách'} ${escape(label)} đợt ${escape(periodLabel(period))}" autocomplete="off" spellcheck="false" inputmode="numeric"></td>`).join(''); }).join('')}</tr>`;
    }).join('');
    const none = rows.length ? '' : `<tr><td class="pm-none" colspan="${3 + shown.length * 2}">${form.rows.length ? 'Không có nơi đi nào có chữ này.' : 'Chưa có nơi đi. Bấm "+ Thêm nơi đi" hoặc dán từ Sheet.'}</td></tr>`;
    return `<table class="pm-grid"><thead><tr><th colspan="3" class="pm-corner">${hidden ? `<button type="button" class="pm-older">‹ Xem ${hidden} đợt cũ hơn</button>`
        : ui.showAll && form.periods.length > SHOWN ? `<button type="button" class="pm-older">Chỉ xem ${SHOWN} đợt mới nhất</button>` : ''}</th>${head1}</tr>
      <tr><th class="pk">Nơi đi</th><th class="pn">Nơi đến</th><th class="px"></th>${head2}</tr></thead><tbody>${body}${none}</tbody></table>`;
  }
  function side(errors) {
    if (ui.side === 'paste') {
      return `<h3>Dán từ Sheet</h3><p>Trên Sheet chọn từ cột EFFECTIVE FROM tới TT PRICE (thêm cột SHIPPER ÁP GIÁ TT nếu có), Ctrl+C, rồi dán vào ô dưới.</p>
        ${pasteArea('pm-paste-side')}<p class="pm-note">Cùng đợt, cùng nơi đi thì giá dán vào thay giá đang có; đợt hoặc nơi đi mới được thêm vào.</p>
        <p class="pm-note">Muốn dán một cột giá: đứng ở ô giá đầu tiên trong lưới rồi Ctrl+V.</p><div class="pm-side-actions"><button type="button" class="pm-side-close">Xong</button></div>`;
    }
    if (ui.side === 'new') {
      return `<h3>Đợt giá mới</h3><label for="price-new-from">Áp dụng từ ngày</label><input id="price-new-from" class="price-new-from" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off">
        <p class="pm-note">${form.periods.some(period => !String(period.to).trim()) ? 'Thêm cột giá mới bên phải, chép giá đang dùng để sửa. Đợt đang dùng tự kết thúc ngày liền trước.' : 'Thêm cột giá trống bên phải để gõ hoặc dán giá.'}</p>
        <div class="pm-side-actions"><button type="button" class="price-new-ok primary">Thêm cột giá mới</button><button type="button" class="price-new-cancel">Thôi</button></div>`;
    }
    const period = ui.side === 'period' && form.periods.find(item => item.uid === ui.period);
    if (period) {
      const count = form.rows.filter(row => hasPrice(form.cells.get(cellKey(row, period)))).length;
      const error = errors.periods.get(period.uid);
      const closed = form.periods.filter(item => period.closes.includes(item.uid));
      return `<h3>${period.fresh ? 'Đợt giá mới' : 'Đợt giá'}</h3>
        <label for="pm-from">${period.fresh ? 'Áp dụng từ ngày' : 'Từ ngày'}</label><input id="pm-from" class="pm-date" data-pf="from" value="${escape(period.from)}" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off">
        <label for="pm-to">Đến ngày</label><input id="pm-to" class="pm-date" data-pf="to" value="${escape(period.to)}" placeholder="trống = còn dùng" inputmode="numeric" autocomplete="off">
        <p class="pm-error"${error ? '' : ' hidden'}>${escape(error ?? '')}</p>
        ${closed.length ? `<p class="pm-note pm-closes">${closed.map(item => `Đợt ${escape(shortDate(item))} tự kết thúc ngày ${escape(dateTidy(item.to))}.`).join(' ')}</p>` : ''}
        ${period.fresh ? '<p class="pm-counts"></p>' : `<p class="pm-note">${count} nơi đi có giá trong đợt này.</p>`}
        <div class="pm-side-actions"><button type="button" class="price-period-drop" data-per="${period.uid}">Bỏ đợt này</button><button type="button" class="pm-side-close">Xong</button></div>`;
    }
    const shipRows = form.ships.map((name, index) => {
      const count = shipCount(name);
      return `<li><b>${escape(name)}</b><span class="${count ? 'pm-count' : 'pm-count none'}">${count ? `${count} chuyến` : 'chưa có chuyến'}</span><button type="button" class="price-ship-drop" data-s="${index}" aria-label="Bỏ shipper ${escape(name)}">×</button></li>`;
    }).join('');
    const ttKeys = new Set(form.ships.map(keyOf));
    const khach = bookShippers.filter(item => !ttKeys.has(keyOf(item.name))).sort((a, b) => (b.trip_count ?? 0) - (a.trip_count ?? 0) || String(a.name).localeCompare(String(b.name)));
    const khachRows = khach.map(item => {
      const like = lookalike(item.name);
      return `<li${like ? ' class="like"' : ''}><span>${escape(keyOf(item.name))}</span><span class="pm-count">${item.trip_count ?? 0} chuyến</span>${like
        ? `<span class="pm-like">Gần giống ${escape(like)}</span><button type="button" class="price-ship-move" data-name="${escape(keyOf(item.name))}">Chuyển sang giá TT</button>` : ''}</li>`;
    }).join('');
    return `<h3>Shipper áp giá TT</h3><p class="pm-note">Shipper khác lấy giá khách.</p><ul class="pm-ships">${shipRows || '<li class="pm-empty">Chưa có shipper nào.</li>'}</ul>
      <div class="pm-ship-add"><input id="pm-ship-new" class="pm-ship-new" list="price-ship-list" placeholder="Tên shipper" aria-label="Tên shipper thêm vào giá TT" autocomplete="off" spellcheck="false"><button type="button" class="price-ship-add">Thêm</button></div>
      <h4>Trong sổ đang lấy giá khách</h4>${bookShippers.length ? (khachRows ? `<ul class="pm-khach">${khachRows}</ul>` : '<p class="pm-note">Mọi shipper trong sổ đều lấy giá TT.</p>')
        : '<p class="pm-note">Chuyến trong sổ chưa có tên shipper: mọi chuyến lấy giá khách.</p>'}`;
  }
  function renderBar() {
    const box = $('.price-bar');
    if (!box) return;
    if (bar?.kind === 'ask') box.innerHTML = `<div class="price-msg ask" role="alert"><span>Bảng giá có thay đổi chưa lưu.</span><button type="button" class="price-table-save primary">Lưu</button><button type="button" class="price-discard">Bỏ thay đổi</button><button type="button" class="price-stay">Ở lại</button></div>`;
    else box.innerHTML = bar ? `<div class="price-msg ${bar.kind}" role="${bar.kind === 'bad' ? 'alert' : 'status'}"><span>${escape(bar.text)}</span>${loading || failed ? '' : '<button type="button" class="price-msg-close">Đóng</button>'}</div>` : '';
  }
  const setBar = (kind, text) => { bar = { kind, text }; renderBar(); };
  // Đang gõ: cập nhật màu ô, chữ ở đầu cột, danh sách lỗi, trạng thái lưu tại chỗ, không vẽ lại ô nhập.
  function updateGrid(errors = check()) {
    const order = sorted();
    const byUid = new Map(form.rows.map(row => [row.uid, row]));
    const periods = new Map(form.periods.map(period => [period.uid, period]));
    for (const input of dialog.querySelectorAll('input[data-tier]')) {
      const row = byUid.get(Number(input.dataset.row)), period = periods.get(Number(input.dataset.per)), tier = input.dataset.tier;
      if (!row || !period) continue;
      const error = errors.cells.get(`${row.uid}|${period.uid}|${tier}`);
      input.classList.toggle('edited', editedCell(row, period, tier));
      input.classList.toggle('changed', changedFromPrevious(row, period, tier, order));
      input.classList.toggle('bad', Boolean(error));
      if (error) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
    for (const input of dialog.querySelectorAll('input[data-f="kho"]')) {
      const error = errors.rows.get(Number(input.dataset.row));
      input.classList.toggle('bad', Boolean(error));
      input.title = error ? `${error}: ${input.value}` : input.value;
    }
    for (const th of dialog.querySelectorAll('th.ph')) {
      const period = periods.get(Number(th.dataset.per));
      if (!period) continue;
      const [state, text] = periodState(period, errors);
      th.className = `ph st-${state}${ui.period === period.uid ? ' sel' : ''}`;
      th.querySelector('.ps').textContent = text;
      th.querySelector('.pd').textContent = periodLabel(period);
    }
    const box = $('.pm-errors');
    if (box) box.innerHTML = errors.size ? `<strong>Chưa lưu được: ${errors.size} lỗi cần sửa</strong><ul>${errors.list.slice(0, 4).map((item, index) =>
      `<li>${escape(item.text)} <button type="button" class="pm-goto" data-i="${index}">Sửa</button></li>`).join('')}</ul>${errors.size > 4 ? `<span>và ${errors.size - 4} lỗi khác.</span>` : ''}` : '';
    if (box) box.hidden = !errors.size;
    errorList = errors.list;
    const sideError = $('.pm-error');
    if (sideError && ui.period != null) { const text = errors.periods.get(ui.period) ?? ''; sideError.textContent = text; sideError.hidden = !text; }
    const counts = $('.pm-counts');
    const period = periods.get(ui.period);
    const closes = $('.pm-closes');
    if (closes && period) closes.textContent = form.periods.filter(item => period.closes.includes(item.uid))
      .map(item => `Đợt ${shortDate(item)} tự kết thúc ngày ${dateTidy(item.to)}.`).join(' ');
    if (counts && period) {
      const filled = form.rows.filter(row => hasPrice(form.cells.get(cellKey(row, period))));
      const changed = filled.filter(row => TIERS.some(tier => editedCell(row, period, tier))).length;
      counts.innerHTML = `<b>${changed} nơi đi</b> đổi giá<br><span class="pm-note">${filled.length - changed} nơi đi giữ giá đợt trước</span>`;
    }
    const isDirty = dirty();
    const chip = $('.price-dirty');
    if (chip) { const n = editedCount(); chip.hidden = !isDirty; chip.textContent = `Chưa lưu${n ? ` · ${n} ô giá đổi` : ''}`; }
    const hint = $('.pm-hint');
    if (hint) {
      const total = form.periods.length;
      hint.textContent = isDirty ? 'Lưu xong, chuyến đang theo bảng ở tháng mở tự đổi giá.'
        : total ? `${Math.min(total, SHOWN) < total && !ui.showAll ? `${SHOWN} đợt gần nhất. ` : ''}Ô đậm: giá khác đợt trước.` : '';
      hint.classList.toggle('warn', isDirty);
    }
  }
  function goTo(item) {
    if (!item) return;
    if (item.period != null) { openPeriod(item.period); $('#pm-from')?.focus(); return; }
    const [rowUid, periodUid, tier] = item.cell ?? [item.row];
    if (ui.filter) ui.filter = '';
    if (periodUid != null && !visiblePeriods(check()).shown.some(period => period.uid === periodUid)) ui.showAll = true;
    render();
    const input = tier ? $(`input[data-row="${rowUid}"][data-per="${periodUid}"][data-tier="${tier}"]`) : $(`input[data-row="${rowUid}"][data-f="kho"]`);
    input?.focus();
    input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  function openPeriod(uid) { ui.side = 'period'; ui.period = uid; render(); }
  function addShips(names) {
    let added = 0;
    for (const name of names) {
      const key = keyOf(name);
      if (!key || /shipper/i.test(key) || form.ships.some(ship => keyOf(ship) === key)) continue;
      form.ships.push(key);
      added += 1;
    }
    return added;
  }
  function rowFor(kho, den) {
    let row = form.rows.find(item => keyOf(item.kho) === kho && keyOf(item.den) === den);
    if (row) return row;
    row = { uid: nextUid++, kho, den };
    // Hàng có nơi đến riêng đứng ngay sau các hàng cùng nơi đi.
    let at = -1;
    form.rows.forEach((item, index) => { if (keyOf(item.kho) === kho) at = index; });
    if (at < 0) { at = form.rows.length; while (at > 0 && !used(form.rows[at - 1])) at -= 1; } else at += 1;
    form.rows.splice(at, 0, row);
    return row;
  }
  function periodFor(from, to) {
    const found = form.periods.find(period => dateTidy(period.from) === from && dateTidy(period.to) === to);
    if (found) return found;
    const period = { uid: nextUid++, from, to, fresh: false, closes: [] };
    form.periods.push(period);
    return period;
  }
  const splitLines = text => String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(line => line.split('\t').map(cell => cell.trim()));
  // Vùng Sheet phẳng (Từ · Đến · Nơi đi · [Nơi đến] · Giá khách · Giá TT, cột shipper sau một cột trống) → gộp vào ma trận:
  // cùng (Từ, Đến) là một đợt, cùng (Nơi đi, Nơi đến) là một hàng; ô cùng đợt cùng hàng bị thay.
  const looksFlat = text => splitLines(text).some(cells => cells.length >= 5 || isoOf(cells[0]));
  function importFlat(text) {
    const names = [], periods = new Set();
    let count = 0;
    for (const cells of splitLines(text)) {
      const withDestination = cells.length === 6 || cells.length >= 8;
      const shipperColumn = cells.length >= 8 ? 7 : 6;
      if (cells[shipperColumn]) names.push(cells[shipperColumn]);
      if (cells[0] && !/\d/.test(cells[0])) continue;   // dòng tiêu đề
      const [from, to, kho, den, khach, tt] = withDestination ? cells : [cells[0], cells[1], cells[2], '', cells[3], cells[4]];
      if (![from, to, kho, den, khach, tt].some(Boolean)) continue;
      const period = periodFor(dateTidy(from), dateTidy(to));
      const row = rowFor(keyOf(kho), keyOf(den));
      setCell(row, period, 'khach', priceTidy(khach));
      setCell(row, period, 'tt', priceTidy(tt));
      periods.add(period.uid);
      count += 1;
    }
    const added = addShips(names);
    ui.side = 'ship';
    render();
    if (count || added) setBar('ok', `Đã dán ${[count ? `${count} dòng giá vào ${periods.size} đợt` : '', added ? `${added} shipper áp giá TT` : ''].filter(Boolean).join(' và ')}. Kiểm lại rồi bấm Lưu bảng giá.`);
    else setBar('bad', 'Không thấy dòng giá nào. Trên Sheet chọn từ cột EFFECTIVE FROM tới TT PRICE rồi dán lại.');
  }
  // Dán một khối 1–2 cột vào ô giá: điền xuống từ hàng đang đứng theo thứ tự hàng đang hiện (cột 2 vào ô bên phải).
  function fillDown(el, text) {
    const rows = visibleRows();
    const start = rows.findIndex(row => row.uid === Number(el.dataset.row));
    const period = form.periods.find(item => item.uid === Number(el.dataset.per));
    const tiers = el.dataset.tier === 'khach' ? ['khach', 'tt'] : ['tt'];
    const lines = splitLines(text);
    let count = 0;
    lines.forEach((cells, k) => {
      const row = rows[start + k];
      if (!row) return;
      tiers.forEach((tier, c) => { if (c < cells.length) setCell(row, period, tier, priceTidy(cells[c])); });
      count += 1;
    });
    rerender();
    setBar(count < lines.length ? 'bad' : 'ok', count < lines.length ? `Đã dán ${count} dòng; ${lines.length - count} dòng thừa vì hết hàng nơi đi. Thêm nơi đi rồi dán lại phần thừa.`
      : `Đã dán ${count} ô giá vào đợt ${periodLabel(period)}.`);
  }
  // Đổi giá từ ngày (Q6 của BANG-GIA-01): đợt còn dùng kết thúc ngày liền trước, cột mới chép giá của chúng để sửa.
  function newPeriod(text) {
    const iso = isoOf(text);
    const fail = message => { setBar('bad', message); $('.price-new-from')?.focus(); };
    if (!iso) { fail('Ngày giá mới chưa đúng dạng ngày/tháng/năm, ví dụ 01/11/2026.'); return; }
    const open = form.periods.filter(period => !String(period.to).trim() && isoOf(period.from));
    const latest = open.map(period => isoOf(period.from)).sort().at(-1);
    if (latest && latest >= iso) { fail(`Ngày giá mới phải sau ${dmy(latest)}.`); return; }
    const end = dmy(addDays(iso, -1));
    const period = { uid: nextUid++, from: dmy(iso), to: '', fresh: true, closes: open.map(item => item.uid) };
    const sources = [...open].sort((a, b) => isoOf(b.from).localeCompare(isoOf(a.from)));
    for (const row of form.rows) {
      const source = sources.find(item => hasPrice(form.cells.get(cellKey(row, item))));
      if (!source) continue;
      const cell = cellOf(row, source);
      for (const tier of TIERS) setCell(row, period, tier, cell[tier], cell[tier]);
    }
    for (const item of open) item.to = end;
    form.periods.push(period);
    bar = null;
    ui.side = 'period'; ui.period = period.uid;
    render();
    setBar('info', open.length ? `Đã thêm cột giá từ ${dmy(iso)}, chép giá đang dùng. Sửa ô nào, ô đó tô vàng.` : `Đã thêm cột giá từ ${dmy(iso)}. Gõ hoặc dán giá vào cột mới.`);
    const input = $(`input[data-per="${period.uid}"][data-tier="khach"]`);
    input?.focus();
    input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  // Sửa ngày đợt ở khối phải; đợt mới thì ngày kết thúc của đợt nó đã đóng đi theo. Gõ/rời ô chỉ cập nhật tại chỗ
  // (không vẽ lại khi con trỏ đang sang ô kế bên); Enter, "Xong" hoặc đóng khối mới xếp lại cột theo ngày.
  function setPeriodDate(el, final, resort) {
    const period = form.periods.find(item => item.uid === ui.period);
    if (!period) return;
    if (final) el.value = dateTidy(el.value);
    period[el.dataset.pf] = el.value;
    if (el.dataset.pf === 'from' && period.fresh && isoOf(period.from)) {
      for (const item of form.periods) if (period.closes.includes(item.uid)) item.to = dmy(addDays(isoOf(period.from), -1));
    }
    if (resort) rerender(); else updateGrid();
  }

  const failText = result => result.error === 'NO_CHANGE' ? 'Bảng giá không có gì thay đổi.'
    : result.error === 'STALE_LEDGER' ? 'Sổ vừa thay đổi ở nơi khác nên chưa lưu. Chép lại các giá vừa sửa, đóng khung, tải lại sổ rồi sửa lại.'
      : result.message || 'Chưa lưu được bảng giá.';
  // Bước 1 của Lưu (BANG-GIA-05): kiểm tại trang, rồi hỏi server lưu thử (preview_price_table: chạy đúng lệnh lưu rồi hoàn tác)
  // để thấy trước chuyến nào đổi giá, tổng còn nợ đổi bao nhiêu. Trang không tự tính tiền.
  async function startReview() {
    if (sending) return;
    const errors = check();
    if (errors.size) {
      bar = null; renderBar();
      updateGrid(errors);
      $('.pm-goto')?.focus();
      return;
    }
    const body = { customer_id: customerId, expected_version: ctx.snapshot.version, price_table: payload() };
    review = { body, result: null, unknown: false };
    sending = true;
    render();
    let outcome;
    try { outcome = await post('/api/v7/price-table/preview', { ...body, idempotency_key: crypto.randomUUID() }); } catch { outcome = { ok: false, result: {} }; }
    sending = false;
    if (!review || review.body !== body) return;
    if (outcome.ok) review.result = outcome.result;
    else if (['NO_CHANGE', 'STALE_LEDGER'].includes(outcome.result.error) || /^(INVALID_PRICE_TABLE|PRICE_)/.test(outcome.result.error ?? '')) {
      review = null;
      render();
      setBar('bad', failText(outcome.result));
      return;
    } else review.unknown = true;   // máy chủ chưa tính được: vẫn cho xem bảng đổi gì và lưu, lưu xong báo từng chuyến như cũ
    render();
    $('.price-review-save')?.focus();
  }
  // Bước 2: lưu thật đúng bảng và phiên bản sổ đã xem; sổ đổi giữa chừng thì server trả STALE_LEDGER.
  async function save(button) {
    if (sending || !review) return;
    sending = true; button.disabled = true;
    let outcome;
    try {
      outcome = await post('/api/v7/price-table', { ...review.body, idempotency_key: crypto.randomUUID() });
    } catch {
      sending = false; button.disabled = false;
      review = null; render();
      setBar('bad', 'Chưa rõ đã lưu chưa. Đóng khung, tải lại sổ rồi mở Bảng giá để kiểm tra.');
      return;
    }
    sending = false; button.disabled = false;
    if (!outcome.ok) {
      review = null; render();
      setBar('bad', failText(outcome.result));
      return;
    }
    root.querySelector('.page-more')?.removeAttribute('open');   // menu ⋯ còn mở sẽ che thông báo trước → sau
    closeDialog();
    try { await api.read(); } catch { showNotice('Đã lưu bảng giá; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(savedNotice(outcome.result));
  }
  // Bảng giá đổi gì: so bảng đã lưu với bảng sắp gửi (chỉ là dữ liệu bảng, không phải tiền). Đợt mới thì so với đợt liền trước.
  function tableChanges(before, after) {
    const periods = table => new Map((table?.periods ?? []).map(item => [item.valid_from, item.valid_to ?? null]));
    const flat = table => {
      const map = new Map();
      for (const item of table?.periods ?? []) for (const rate of item.rates ?? []) map.set(`${item.valid_from}|${keyOf(rate.location)}|${keyOf(rate.destination)}|${rate.tier}`, String(rate.unit_price_vnd));
      return map;
    };
    const [old, now, oldRates, newRates] = [periods(before), periods(after), flat(before), flat(after)];
    const lines = [];
    for (const [from, to] of now) {
      if (!old.has(from)) lines.push(`Thêm đợt giá từ ${dmy(from)}${to ? ` đến ${dmy(to)}` : ''}.`);
      else if (old.get(from) !== to) lines.push(to ? `Đợt ${dmy(from)} kết thúc ngày ${dmy(to)}.` : `Đợt ${dmy(from)} dùng tiếp, bỏ ngày kết thúc.`);
    }
    for (const [from, to] of old) if (!now.has(from)) lines.push(`Bỏ đợt ${dmy(from)}${to ? ` – ${dmy(to)}` : ''}.`);
    const starts = [...now.keys()].sort();
    const rows = [];
    let same = 0;
    const byParts = (a, b) => { const [x, y] = [a.split('|'), b.split('|')]; return x.reduce((order, part, i) => order || part.localeCompare(y[i]), 0); };
    for (const key of [...new Set([...oldRates.keys(), ...newRates.keys()])].sort(byParts)) {
      const [from, kho, den, tier] = key.split('|');
      let was = oldRates.get(key) ?? null;
      const is = newRates.get(key) ?? null;
      if (!old.has(from) && now.has(from)) {   // đợt mới: so với đợt liền trước có giá của cùng nơi đi, nơi đến, loại giá
        was = null;
        for (const start of starts.filter(start => start < from).reverse()) if (newRates.has(`${start}|${kho}|${den}|${tier}`)) { was = newRates.get(`${start}|${kho}|${den}|${tier}`); break; }
      }
      if (was === is) { same += 1; continue; }
      rows.push({ kho, den, from, tier, was, is });
    }
    const ships = [new Set((before?.tt_shippers ?? []).map(keyOf)), new Set((after?.tt_shippers ?? []).map(keyOf))];
    const added = [...ships[1]].filter(name => !ships[0].has(name)), removed = [...ships[0]].filter(name => !ships[1].has(name));
    if (added.length) lines.push(`Thêm shipper áp giá TT: ${added.join(', ')}.`);
    if (removed.length) lines.push(`Bỏ shipper áp giá TT: ${removed.join(', ')}.`);
    return { lines, rows, same };
  }
  function renderReview() {
    const name = escape(live.customerName?.(customerId) ?? 'sổ khách');
    const result = review.result;
    const changes = tableChanges(original, review.body.price_table);
    const trips = tripsOf();
    const repriced = result?.repriced_trips ?? [];
    const delta = BigInt(result?.repriced_delta_vnd ?? 0);
    const signed = value => value > 0n ? `+${fmt(String(value))}` : value < 0n ? `−${fmt(String(-value))}` : '0';
    const diff = row => { const change = model.priceTableChange(row.was, row.is); return change == null ? '' : signed(change); };
    const tiles = result ? [
      [`${repriced.length} chuyến`, 'tự đổi sang giá mới'],
      [delta === 0n ? '0 đ' : `${signed(delta)} đ`, delta === 0n ? 'còn nợ của khách không đổi' : `còn nợ của khách ${delta > 0n ? 'tăng' : 'giảm'}`],
    ] : [];
    const kept = result ? [result.typed_trips ? `${result.typed_trips} chuyến giá gõ tay khác bảng` : '', result.locked_trips ? `${result.locked_trips} chuyến ở tháng cũ` : '',
      result.no_price_trips ? `${result.no_price_trips} chuyến bảng mới không còn giá` : ''].filter(Boolean) : [];
    const tripRows = repriced.map(item => {
      const trip = trips.get(item.trip_id) ?? {};
      return `<tr><td>${escape(item.container ?? trip.container ?? '')}</td><td>${trip.event_date ? escape(dateText(trip.event_date)) : ''}</td><td>${escape(trip.origin ?? '')}</td>
        <td>${escape(TIER[item.tier] ?? '')}</td><td class="num muted">${fmt(item.before_vnd)}</td><td class="num"><b>${fmt(item.after_vnd)}</b></td></tr>`;
    }).join('');
    const label = !result ? 'Lưu bảng giá' : repriced.length ? `Lưu và đổi giá ${repriced.length} chuyến` : 'Lưu bảng giá';
    const effects = review.unknown
      ? '<p class="pm-note">Chưa tính được trước chuyến nào đổi giá. Lưu xong, web báo từng chuyến giá cũ → mới như trước.</p>'
      : !result ? '<p class="pm-note" role="status">Đang tính chuyến đổi giá…</p>'
        : `<div class="rv-tiles">${tiles.map(([value, text]) => `<div class="rv-tile"><b>${escape(value)}</b><span>${escape(text)}</span></div>`).join('')}</div>
          ${kept.length ? `<p class="rv-kept"><b>Giữ nguyên giá:</b> ${escape(kept.join('; '))}.</p>` : ''}
          ${repriced.length ? `<div class="rv-list"><table><thead><tr><th>Số container</th><th>Ngày chuyến</th><th>Nơi đi</th><th>Loại giá</th><th class="num">Đang ghi</th><th class="num">Giá mới</th></tr></thead><tbody>${tripRows}</tbody></table></div>`
            : '<p class="pm-note">Không chuyến nào trong sổ đổi giá.</p>'}
          <p class="pm-note">${repriced.length ? 'Phiếu thu tự phân bổ lại theo nợ cũ trước.' : ''}${result.ready_count ? ` ${result.ready_count} chuyến chưa có giá sẽ điền được bằng nút "Điền giá theo bảng" sau khi lưu.` : ''}</p>`;
    dialog.innerHTML = `<div class="price-table-panel price-review"><header><h2 class="price-grid-title" tabindex="-1">Xem lại trước khi lưu bảng giá <span class="pm-book">${name}</span></h2><span class="price-grow"></span>
        <button type="button" class="price-review-back">Quay lại sửa</button><button type="button" class="price-review-save primary"${result || review.unknown ? '' : ' disabled'}>${escape(label)}</button></header>
      <div class="rv-body"><section class="rv-card rv-table" aria-label="Bảng giá thay đổi gì"><h3>Bảng giá thay đổi gì</h3>
        ${changes.lines.map(line => `<p>${escape(line)}</p>`).join('')}
        ${changes.rows.length ? `<div class="rv-list"><table><thead><tr><th>Nơi đi → nơi đến</th><th class="num">Trước</th><th class="num">Sau</th><th class="num">Đổi</th></tr></thead><tbody>${changes.rows.map((row, index) =>
          `${index && changes.rows[index - 1].from === row.from ? '' : `<tr class="rv-group"><td colspan="4">Đợt từ ${escape(dmy(row.from))}</td></tr>`}<tr><td><b>${escape(row.kho)}</b>${row.den ? ` → ${escape(row.den)}` : ''} <small>${escape(TIER[row.tier])}</small></td>
            <td class="num muted">${row.was == null ? '—' : fmt(row.was)}</td><td class="num">${row.is == null ? '—' : `<b>${fmt(row.is)}</b>`}</td><td class="num">${escape(diff(row))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pm-note">Không giá nào đổi.</p>'}
        ${changes.same ? `<p class="pm-note">${changes.same} giá giữ như cũ hoặc như đợt trước.</p>` : ''}</section>
      <section class="rv-card rv-trips" aria-label="Chuyến trong sổ đổi theo"><h3>Chuyến trong sổ đổi theo</h3>${effects}</section></div></div>`;
  }
  // BANG-GIA-02: server đã đổi giá ngay trong lệnh lưu; thao tác đụng tiền phải cho thấy trước → sau.
  function savedNotice(result) {
    const trips = result.repriced_trips ?? [], locked = result.locked_trips ?? 0, noPrice = result.no_price_trips ?? 0;
    const parts = ['Đã lưu bảng giá.'];
    if (trips.length) {
      const shown = trips.slice(0, 3).map(trip => `${trip.container} ${fmt(trip.before_vnd)} → ${fmt(trip.after_vnd)}`).join('; ');
      const more = trips.length > 3 ? ` và ${trips.length - 3} chuyến khác (xem Lịch sử)` : '';
      const delta = BigInt(result.repriced_delta_vnd ?? 0);
      parts.push(`Đã đổi giá ${trips.length} chuyến: ${shown}${more}.`,
        delta === 0n ? 'Tổng tiền các chuyến không đổi.' : `Tổng tiền các chuyến ${delta > 0n ? 'tăng' : 'giảm'} ${fmt(String(delta < 0n ? -delta : delta))} đ.`);
    }
    if (locked) parts.push(`${locked} chuyến ở tháng cũ chưa đổi: bấm "Áp lại giá mới" nếu muốn đổi.`);
    if (noPrice) parts.push(`${noPrice} chuyến không còn giá trong bảng mới, giữ giá đang ghi.`);
    return parts.join(' ');
  }

  const rowOf = el => form.rows.find(row => row.uid === Number(el.dataset.row));
  const periodOf = el => form.periods.find(period => period.uid === Number(el.dataset.per));
  dialog.addEventListener('input', event => {
    const el = event.target;
    if (!form) return;
    if (el.dataset.tier) { setCell(rowOf(el), periodOf(el), el.dataset.tier, el.value); updateGrid(); }
    else if (el.dataset.f) { rowOf(el)[el.dataset.f] = el.value; updateGrid(); }
    else if (el.dataset.pf) setPeriodDate(el, false, false);
    else if (el.matches('.pm-find')) {
      ui.filter = el.value;
      const scroll = $('.pm-scroll');
      if (scroll) { scroll.innerHTML = grid(check()); updateGrid(); }
    }
  });
  dialog.addEventListener('change', event => {
    const el = event.target;
    if (!form) return;
    if (el.dataset.tier) { el.value = priceTidy(el.value); setCell(rowOf(el), periodOf(el), el.dataset.tier, el.value); updateGrid(); }
    else if (el.dataset.f) {
      const row = rowOf(el);
      el.value = keyOf(el.value);
      // Đổi tên nơi đi thì tên khác đã lưu đi theo tên mới.
      if (el.dataset.f === 'kho' && row.kho !== el.value && form.aliases.has(keyOf(row.kho)) && !form.rows.some(item => item !== row && keyOf(item.kho) === keyOf(row.kho))) {
        form.aliases.set(el.value, form.aliases.get(keyOf(row.kho)));
      }
      row[el.dataset.f] = el.value;
      updateGrid();
    } else if (el.dataset.pf) setPeriodDate(el, true, false);
  });
  dialog.addEventListener('paste', event => {
    const el = event.target;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!form || loading || failed) return;
    if (el.matches?.('.pm-paste')) { event.preventDefault(); importFlat(text); return; }
    if (!/[\t\n]/.test(text.trim())) return;
    if (el.dataset?.tier || el.dataset?.f) {
      event.preventDefault();
      if (looksFlat(text)) importFlat(text);
      else if (el.dataset.tier) fillDown(el, text);
      else {
        // Dán cột tên vào ô Nơi đi: điền xuống, cột 2 là Nơi đến; hết hàng thì thêm hàng.
        const rows = visibleRows();
        let at = rows.findIndex(row => row.uid === Number(el.dataset.row));
        for (const cells of splitLines(text)) {
          let row = rows[at];
          if (!row) { row = { uid: nextUid++, kho: '', den: '' }; form.rows.push(row); }
          if (el.dataset.f === 'kho') { row.kho = keyOf(cells[0]); if (cells.length > 1) row.den = keyOf(cells[1]); } else row.den = keyOf(cells[0]);
          at += 1;
        }
        rerender();
      }
    } else if (el.id === 'pm-ship-new') {
      event.preventDefault();
      const added = addShips(text.split(/\r?\n/).map(line => line.split('\t')[0]));
      render();
      setBar('ok', `Đã dán ${added} shipper áp giá TT.`);
    }
  });
  function move(el, step) {
    const rows = visibleRows();
    const at = rows.findIndex(row => row.uid === Number(el.dataset.row));
    const next = rows[at + step];
    if (!next) return false;
    const selector = el.dataset.tier ? `input[data-row="${next.uid}"][data-per="${el.dataset.per}"][data-tier="${el.dataset.tier}"]` : `input[data-row="${next.uid}"][data-f="${el.dataset.f}"]`;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    $(selector)?.focus();
    return true;
  }
  dialog.addEventListener('keydown', event => {
    const el = event.target;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if ((el.dataset.tier || el.dataset.f) && plain && ['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      // SO-GON-04 (L5): Enter và mũi tên xuống sang ô cùng cột hàng dưới, mũi tên lên sang hàng trên; ghi ô đang đứng như Enter.
      event.preventDefault();
      if (!move(el, event.key === 'ArrowUp' ? -1 : 1) && event.key === 'Enter') el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (event.key === 'Enter' && el.matches('.price-new-from')) { event.preventDefault(); newPeriod(el.value); }
    else if (event.key === 'Enter' && el.dataset.pf) { event.preventDefault(); setPeriodDate(el, true, true); }
    else if (event.key === 'Enter' && el.id === 'pm-ship-new') { event.preventDefault(); $('.price-ship-add')?.click(); }
  });
  dialog.addEventListener('click', event => {
    if (!form) return;
    if (event.target === dialog) { if (!review) requestClose(); return; }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('.price-table-save')) { bar = null; startReview(); }
    else if (button.matches('.price-review-save')) api.track(save(button));
    else if (button.matches('.price-review-back')) { review = null; render(); $('.price-table-save')?.focus(); }
    else if (button.matches('.price-table-close')) requestClose();
    else if (button.matches('.price-discard')) closeDialog();
    else if (button.matches('.price-stay,.price-msg-close')) { bar = null; renderBar(); }
    else if (loading || failed) return;
    else if (button.matches('.price-paste-open')) { ui.side = ui.side === 'paste' ? 'ship' : 'paste'; render(); $('#pm-paste-side')?.focus(); }
    else if (button.matches('.price-new-open')) { ui.side = 'new'; ui.period = null; render(); $('.price-new-from')?.focus(); }
    else if (button.matches('.price-new-ok')) newPeriod($('.price-new-from')?.value);
    else if (button.matches('.price-new-cancel,.pm-side-close')) { ui.side = 'ship'; ui.period = null; render(); }
    else if (button.matches('.pm-period')) { openPeriod(Number(button.dataset.per)); $('#pm-from')?.focus(); }
    else if (button.matches('.pm-older')) { ui.showAll = !ui.showAll; render(); }
    else if (button.matches('.pm-goto')) goTo(errorList[Number(button.dataset.i)]);
    else if (button.matches('.price-row-add')) {
      ui.filter = '';
      const row = { uid: nextUid++, kho: '', den: '' };
      form.rows.push(row);
      render();
      $(`input[data-row="${row.uid}"][data-f="kho"]`)?.focus();
    } else if (button.matches('.price-outside-add')) {
      const added = outsideOrigins().map(([name]) => ({ uid: nextUid++, kho: name, den: '' }));
      form.rows.push(...added);
      ui.filter = '';
      render();
      setBar('info', `Đã thêm ${added.length} hàng nơi đi, chưa có giá. Gõ giá vào cột đợt cần dùng rồi bấm Xem lại và lưu.`);
      const latest = sorted().at(-1);
      const input = latest && $(`input[data-row="${added[0]?.uid}"][data-per="${latest.uid}"][data-tier="khach"]`);
      (input ?? $(`input[data-row="${added[0]?.uid}"][data-f="kho"]`))?.focus();
      input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    } else if (button.matches('.price-row-drop')) {
      const uid = Number(button.dataset.row);
      form.rows = form.rows.filter(row => row.uid !== uid);
      render();
    } else if (button.matches('.price-period-drop')) {
      const uid = Number(button.dataset.per);
      const period = form.periods.find(item => item.uid === uid);
      // Bỏ đợt mới vừa thêm thì đợt nó đã đóng lại còn dùng như trước.
      if (period?.fresh) for (const item of form.periods) if (period.closes.includes(item.uid)) item.to = '';
      form.periods = form.periods.filter(item => item.uid !== uid);
      ui.side = 'ship'; ui.period = null;
      render();
      setBar('info', `Đã bỏ đợt ${period ? periodLabel(period) : ''}. Bảng giá chỉ đổi khi bấm Lưu.`);
    } else if (button.matches('.price-ship-add')) {
      const input = $('#pm-ship-new');
      const added = addShips([input?.value ?? '']);
      render();
      if (!added && input?.value.trim()) setBar('bad', 'Shipper này đã có trong danh sách giá TT.');
      $('#pm-ship-new')?.focus();
    } else if (button.matches('.price-ship-move')) { addShips([button.dataset.name]); render(); }
    else if (button.matches('.price-ship-drop')) { form.ships.splice(Number(button.dataset.s), 1); render(); }
  });
  // Esc: đóng câu hỏi đang hiện, rồi khối đang mở bên phải, rồi mới đóng khung (hỏi lưu nếu còn thay đổi).
  if (typeof document.addEventListener === 'function') document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !form) return;
    if (review) { review = null; render(); } else if (bar?.kind === 'ask') { bar = null; renderBar(); } else if (ui.side !== 'ship' && !loading && !failed) { ui.side = 'ship'; ui.period = null; render(); } else requestClose();
  });


  root.addEventListener('click', event => {
    const button = event.target.closest('.price-table-open,.price-table-apply,.price-reapply-open,.price-table-cancel,.price-table-write');
    if (!button || button.disabled || !ctx.snapshot) return;
    if (button.matches('.price-table-open')) { openDialog(); return; }
    if (button.matches('.price-table-write')) { api.track(writeApply(button)); return; }
    if (button.matches('.price-table-cancel')) confirm = null;
    else {
      const kind = button.matches('.price-table-apply') ? 'ready' : 'reapply';
      const ids = confirmIds(kind);
      confirm = ids.length ? { kind, ids } : null;
    }
    ctx.redraw();
    root.querySelector(confirm ? '.price-table-write' : '.price-table-open')?.focus();
  });
};
;
/* Sổ khách V7 bản live — VAT 8% của sổ (VAT-SO-01/02, specs/v7-so-vat.md): nút ở menu Cài đặt và khung đặt mốc VAT.
 * Khung cho chọn Không / Trên đơn giá / Trên cả chuyến (trừ Bảo hiểm, Cước tàu trả hộ) và tháng áp. Mọi số xem trước do máy chủ
 * tính (GET /api/v7/books/vat/preview, cùng phép với lệnh ghi): từng tháng bị đổi, số chuyến web và dòng sổ gốc, VAT trước → sau,
 * dòng đã có khoản phụ phí đúng bằng VAT (phải tích xác nhận) và tháng mà cài đặt VAT khác bắt đầu đè.
 * Trang không tự tính VAT. Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).vat = ctx => {
  'use strict';
  const { root, model, api, escape, monthLabel, submit } = ctx;
  const CHOICES = [['none', 'Không VAT'], ['price', 'Trên đơn giá'], ['row', 'Trên cả chuyến (đơn giá + phụ phí, trừ Bảo hiểm, Cước tàu trả hộ)']];
  const NAMES = { none: 'Không', price: 'Trên đơn giá', row: 'Trên cả chuyến' };
  let form = null;   // { month, base, preview, confirmTyped, error, saving }
  let asked = 0;     // lượt xem trước mới nhất: câu trả lời của lựa chọn cũ về sau thì bỏ
  const dialog = typeof document.createElement === 'function' ? Object.assign(document.createElement('div'), {
    className: 'vat-settings', hidden: true }) : null;
  if (dialog) {
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'VAT 8% của sổ');
    document.body.append(dialog);
  }
  const data = () => ctx.snapshot ?? {};
  const key = value => String(value ?? '').slice(0, 7);
  const today = () => key(data().today_month);
  // Tháng chọn được: tháng hiện tại và các tháng cũ của sổ (khóa tháng không chặn người, BO-KHOA-THANG-01).
  function pickMonths() {
    const keys = new Set([today(), ...(data().months ?? []).map(row => key(row.month))]);
    return [...keys].filter(month => month && (!today() || month <= today())).sort();
  }
  const current = month => model.vatAt(data().vat, month) ?? 'none';
  // Nút VAT trên thanh chuyến (SO-GON-06 sửa đổi 4/12/2026, soát UX 17/12/2026 mục 6): chữ trên nút nói thẳng tháng đang xem có tính
  // VAT không, khỏi phải rê chuột hay mở khung; đang tính thì nút xanh.
  const SHORT = { none: 'Tắt', price: 'Đơn giá', row: 'Cả chuyến' };
  ctx.vatSetting = () => {
    const month = ctx.shownMonthKey(data());
    const base = current(month);
    const say = `VAT 8%: ${escape(NAMES[base])} (tháng ${escape(monthLabel(month))})`;
    return `<button class="vat-settings-open${base === 'none' ? '' : ' is-on'}" aria-haspopup="dialog" aria-label="${say}" title="${say}">VAT 8% · ${SHORT[base]}</button>`;
  };

  const money = value => escape(model.formatVnd(BigInt(value)));
  const label = value => escape(monthLabel(key(value)));
  function monthLine(row) {
    const counts = [row.web_rows ? `${row.web_rows} chuyến web` : '', row.legacy_rows ? `${row.legacy_rows} dòng sổ gốc` : '']
      .filter(Boolean).join(', ') || 'chưa có chuyến tính tiền';
    const typed = row.typed_rows ? `<small class="vat-warn">${row.typed_rows} dòng đã có khoản phụ phí đúng bằng VAT 8%</small>` : '';
    return `<li>Tháng ${label(row.month)}: ${counts} · VAT ${money(row.vat_before_vnd)} → <b>${money(row.vat_after_vnd)}</b>${typed}</li>`;
  }
  function previewHtml() {
    const preview = form.preview;
    if (!preview) return '<p class="fee-muted" aria-live="polite">Đang tính số trước → sau…</p>';
    const range = preview.until_month
      ? `Chỉ đổi tới trước tháng ${label(preview.until_month)}: từ tháng đó sổ có cài đặt VAT riêng.`
      : 'Áp cho tháng này và mọi tháng sau, kể cả chuyến nhập thêm.';
    // Tháng không đổi đồng nào và không vướng gì thì không cần một dòng riêng.
    const rows = preview.months.filter(row => row.typed_rows || row.vat_before_vnd !== row.vat_after_vnd);
    return `<p class="vat-range">${range}</p><ul class="vat-preview">${rows.map(monthLine).join('')
      || '<li>Chưa có chuyến tính tiền nào đổi VAT: số nợ chưa đổi.</li>'}</ul>`
      + `<p>Tổng còn nợ: ${money(preview.total_before_vnd)} → <b>${money(preview.total_after_vnd)}</b></p>`
      + (preview.typed_rows ? `<label class="vat-typed"><input type="checkbox" name="confirm"${form.confirmTyped ? ' checked' : ''}> `
        + `Vẫn cộng VAT lên ${preview.typed_rows} dòng đã có khoản đúng bằng VAT. Khoản đó là VAT gõ tay thì khách bị tính hai lần: `
        + 'nên xóa khoản đó hoặc đặt tháng ấy Không VAT.</label>' : '');
  }
  function render() {
    const months = pickMonths();
    const before = current(form.month);
    const same = form.base === before;
    const preview = form.preview;
    const blocked = same || !preview || (preview.typed_rows > 0 && !form.confirmTyped);
    const change = same ? '<p class="fee-muted">Đang là lựa chọn này: không có gì để lưu.</p>' : form.error && !preview ? '' : previewHtml();
    dialog.innerHTML = `<div class="fee-panel vat-panel"><header><h2>VAT 8% của sổ</h2><button type="button" class="vat-close">Đóng</button></header>
      <form class="fee-panel-body vat-form">
      <p class="fee-muted">Cộng VAT vào từng chuyến, kể cả dòng sổ gốc, tròn từng chuyến. Không áp cho số dư đầu, điều chỉnh và phiếu
      thu. Tháng mà đơn giá đã gồm sẵn VAT thì để Không VAT.</p>
      <label class="vat-month">Áp từ tháng <select name="month">${months.map(month =>
        `<option value="${escape(month)}"${month === form.month ? ' selected' : ''}>${escape(monthLabel(month))}</option>`).join('')}</select></label>
      <fieldset class="vat-base"><legend>Tính VAT</legend>${CHOICES.map(([value, text]) => `<label><input type="radio" name="base" value="${value}"`
        + `${value === form.base ? ' checked' : ''}> ${escape(text)}${value === before ? ' <span class="fee-muted">(đang dùng)</span>' : ''}</label>`).join('')}</fieldset>
      ${change}
      <p class="fee-error" role="alert">${escape(form.error)}</p>
      <div class="vat-actions"><button type="submit" class="vat-save"${blocked || form.saving ? ' disabled' : ''}>`
        + `${form.saving ? 'Đang lưu…' : 'Lưu'}</button></div></form></div>`;
  }
  // Đổi tháng hay cách tính: bỏ số cũ và lời xác nhận cũ, hỏi máy chủ số mới.
  async function ask() {
    const turn = ++asked;
    form.preview = null;
    form.confirmTyped = false;
    if (form.base === current(form.month)) return;
    try {
      const preview = await api.readVatPreview(`${form.month}-01`, form.base);
      if (!form || turn !== asked) return;
      form.preview = preview;
    } catch (problem) {
      if (!form || turn !== asked) return;
      form.error = problem.message;
    }
    redrawKeepingFocus();
  }
  function redrawKeepingFocus() {
    const name = dialog.contains(document.activeElement) ? document.activeElement.getAttribute('name') : null;
    render();
    if (name) dialog.querySelector(`[name="${name}"]${name === 'base' ? ':checked' : ''}`)?.focus();
  }
  function open() {
    const month = today() || pickMonths().at(-1);
    form = { month, base: current(month), preview: null, confirmTyped: false, error: '', saving: false };
    dialog.hidden = false;
    render();
    dialog.querySelector('input[name="base"]:checked')?.focus();
  }
  function close() {
    form = null;
    dialog.hidden = true;
    dialog.innerHTML = '';
    // Trả tiêu điểm về nút VAT; nút không còn thấy được thì về nút ⋯.
    [root.querySelector('.vat-settings-open'), root.querySelector('.page-more > summary')]
      .find(element => element?.getClientRects().length > 0)?.focus();
  }
  async function save() {
    form.saving = true;
    form.error = '';
    render();
    const sent = { month: `${form.month}-01`, base: form.base, confirm_typed: form.confirmTyped };
    const result = await submit('bookVat', sent);
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') { close(); return; }
    if (!form) return;
    form.saving = false;
    const message = result?.message || outcome?.result?.message || 'Chưa lưu được. Thử lại.';
    // Máy chủ từ chối (tháng vừa khóa, dòng vừa đổi): đọc lại số xem trước rồi mới cho bấm tiếp.
    const refreshed = ask();
    form.error = message;
    render();
    await refreshed;
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.vat-settings-open')) open();
  });
  dialog?.addEventListener('click', event => {
    if (event.target.closest('.vat-close') || event.target === dialog) close();
  });
  dialog?.addEventListener('change', event => {
    if (!form) return;
    if (event.target.name === 'confirm') { form.confirmTyped = event.target.checked; redrawKeepingFocus(); return; }
    if (event.target.name === 'month') { form.month = event.target.value; form.base = current(form.month); }
    if (event.target.name === 'base') form.base = event.target.value;
    form.error = '';
    const waiting = ask();
    redrawKeepingFocus();
    return waiting;
  });
  dialog?.addEventListener('submit', event => {
    event.preventDefault();
    if (form && !form.saving) save();
  });
  dialog?.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
};
;
/* Sổ khách V7 bản live — Tách phụ phí theo bảng PS (specs/v7-phu-phi-tu-ps.md, PR-2; mockup mockups/tach-phu-phi-ps).
 * Server tính chuyến tách được (READY) và chuyến cần xem từ bản chụp CONT_MASTER; trang chỉ hiện và gửi một lệnh
 * cho cả lô. Tách chỉ đổi loại khoản, không đổi tiền. Nạp trước so-khach-v7-ui.js, dùng chung phạm vi qua ctx (hợp đồng: so-khach-v7-ctx.js). */
(window.SoKhachV7LiveParts ??= {}).ps = ctx => {
  'use strict';
  const { root, model, api, customerId, escape, dateText, monthKey, monthLabel, showNotice, renderSnapshot } = ctx;
  // null | 'confirm' | 'review' | { error }; giữ qua lần vẽ lại. psDone: chuyến vừa tách, tô xanh tới thao tác sau.
  let psView = null;
  let psApproval = null;
  let psDone = new Set();
  let nextJump = 0;
  const rowKey = item => `${item.target_kind}-${item.target_id}`;
  const linesText = lines => escape(model.feeLinesText(lines, ctx.feeTypeName));
  const what = item => `<span class="ps-cont">${escape(item.container ?? '')}</span> · ${escape(dateText(item.date))}`;
  // PS-HOI-01: câu trả lời được bằng nút "không" (chỉ ghi Lịch sử, không đổi tiền); ô PS hoặc phí chuyến trên web đổi thì hỏi lại.
  const ASK = new Set(['WEB_NO_FEE', 'PS_BAD_AMOUNT', 'PS_TYPO', 'TOTAL_DIFF', 'TYPED_CONFLICT', 'NEED_HEALTH', 'NEED_KD', 'PS_SOURCE_ERROR']);
  const HINTS = {
    AMBIGUOUS: 'Container khớp nhiều chuyến nên máy không biết chuyến nào: phân loại tay ở đúng chuyến.',
    FEE_TYPE_MISSING: 'Thêm loại đó trong Cài đặt phụ phí.',
  };
  const groupKey = item => `${item.status}|${item.message}`;
  function months(items) {
    const keys = [...new Set(items.map(item => monthKey(item.month)).filter(Boolean))].sort();
    return keys.map(key => `tháng ${monthLabel(key)}`).join(', ');
  }
  function panel(ps) {
    const ready = ps.ready ?? [];
    if (psView === 'confirm' && ready.length) {
      const plan = model.planPsFees(ready);
      const items = ready.map(item => `<li><div class="what">${what(item)} · ${linesText(item.before)}<span class="ps-arrow">→</span>${linesText(item.after)}</div></li>`).join('');
      const same = plan.same
        ? `<span class="ps-same">${plan.fills ? `Tổng còn nợ giữ nguyên: ${plan.fills} chuyến chỉ ghi đủ khoản đã tính sẵn trong Thành tiền.` : `Tổng tiền không đổi: phụ phí ${plan.count} chuyến vẫn là ${model.formatVnd(plan.totalVnd)} đ, tổng còn nợ giữ nguyên.`}</span>`
        : '<p role="alert"><strong>Kế hoạch tách làm đổi tổng tiền nên không tách.</strong> Tải lại sổ.</p>';
      return `<div class="price-panel confirm ps-panel" role="region" aria-label="Xác nhận tách phụ phí theo bảng PS"><p><strong>Tách phụ phí theo bảng PS cho ${plan.count} chuyến ${escape(months(ready))}?</strong></p><ul class="ps-list">${items}</ul>${same}<div class="price-actions"><button type="button" class="ps-write primary" ${plan.same ? '' : 'disabled'}>Tách ${plan.count} chuyến</button><button type="button" class="ps-cancel">Thôi</button></div></div>`;
    }
    if (psView?.error) return `<div class="price-panel err ps-panel" role="alert"><p><strong>Chưa tách chuyến nào.</strong> ${escape(psView.error)}</p><div class="price-actions"><button type="button" class="ps-reload primary">Tải lại sổ</button></div></div>`;
    if (psView !== 'review') return '';
    // Chỉ còn các dòng PS không gắn được chuyến nào trên sổ (ví dụ lỗi của bộ lập bill); dòng có chuyến hỏi ngay ở hàng.
    const loose = (ps.review ?? []).filter(item => !item.target_kind)
      .map(item => `<li><div class="what">${what(item)} · ${escape(item.message)}${HINTS[item.status] ? `<small>${HINTS[item.status]}</small>` : ''}</div></li>`).join('');
    return `<div class="price-panel ps-panel ps-review" role="region" aria-label="Dòng PS không gắn được chuyến"><ul>${loose}</ul></div>`;
  }
  // PS-O-KHAC-01 (sửa đổi 17/12/2026): chuyến có phụ phí phát sinh cần xem mang dấu tam giác ở góc ô Khác, như ghi chú của Google
  // Sheets. Số đậm là số sổ đang tính, cột cộng ra đúng dòng Cộng; số nhạt chưa tính khách. Rê chuột hiện câu ngắn, bấm ô mở hộp trả lời;
  // "Xem danh sách" trên thanh việc trả lời nhiều chuyến một lượt. Nút "Không tính" chỉ ghi Lịch sử, không đổi tiền (PS-HOI-01);
  // nút "Tính khách…" mở Chi tiết phụ phí của chuyến, vì web không tự cộng tiền theo bảng chi phí.
  const big = value => value == null || value === '' ? null : BigInt(value);
  const vnd = value => model.formatVnd(value);
  const strong = value => `<b>${escape(value)}</b>`;
  const CLOSE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  // Ô PS số lẻ: nói đúng tab, dòng, số thật và số Sheet đang hiện để người dùng tìm được ô (model.psOddText).
  function badAmountText(item) {
    const odd = model.psOddText(item.ps_value);
    const field = item.ps_field === 'Khác' ? 'Phí khác' : item.ps_field ? `Ô ${item.ps_field}` : 'Ô';
    const where = item.ps_source ? ` ở ${item.ps_source}` : '';
    if (odd) return `${field}${where} là ${odd.exact} đ (trên Sheet hiện tròn ${odd.shown}), không phải số đồng nguyên nên máy không đọc được.`;
    return item.ps_value != null ? `${field}${where} ghi "${item.ps_value}", không phải số đồng nguyên nên máy không đọc được.` : item.message;
  }
  // Dòng "Thành tiền nếu …" của hộp; model trả null khi không tính chắc được (sổ cộng VAT, dòng sổ gốc tính khác) thì không có dòng này.
  function afterRow(item, label) {
    const info = ctx.feeTarget?.(`${item.target_kind}:${item.target_id}`);
    const sum = info && !info.row.saving ? model.psFeePreview(info.amount, info.unitPrice, item.web_total, item.ps_total) : null;
    return sum ? [[label, `${vnd(sum.beforeVnd)} <span aria-hidden="true">→</span><span class="sr-only"> thành </span> ${strong(vnd(sum.afterVnd))}`]] : [];
  }
  // Một câu hỏi thành chữ cho từng chỗ: short, sub, sum là một dòng của danh sách; tip là chú thích khi rê chuột; title, rows, text là
  // hộp trả lời; note là câu cho khung chi tiết trên điện thoại. no: nút chỉ ghi Lịch sử; fee: nút mở Chi tiết phụ phí.
  // Khoản chưa vào nợ ghi "chưa tính" và số trơn, dấu + chỉ đứng sau chữ "lệch" (soát UX 17/12/2026 mục 2).
  function explain(item) {
    const ps = big(item.ps_total), web = big(item.web_total) ?? 0n;
    const cell = item.ps_value != null ? `${item.ps_field ?? ''} ${item.ps_value}`.trim() : null;
    switch (item.status) {
      case 'WEB_NO_FEE': return ps === null ? null : { short: 'Chưa tính khách', sum: vnd(ps), tip: `Chưa tính khách ${vnd(ps)} đ`,
        title: 'Phụ phí chưa tính khách', rows: [['Bảng chi phí ghi', strong(`${vnd(ps)} đ`)], ...afterRow(item, 'Thành tiền nếu tính')],
        note: `Bảng chi phí ghi phụ phí ${vnd(ps)} đ, chưa tính khách nên chưa có trong Thành tiền.`, no: 'Không tính', fee: 'Tính khách…' };
      case 'TOTAL_DIFF': {
        if (ps === null) return null;
        const diff = ps - web, size = vnd(diff < 0n ? -diff : diff);
        return { short: 'Lệch bảng chi phí', sub: `Sổ đang tính ${vnd(web)}`, sum: vnd(ps), tip: `Bảng chi phí ghi ${vnd(ps)} đ, sổ tính ${vnd(web)} đ`,
          title: 'Phụ phí lệch bảng chi phí', rows: [['Bảng chi phí ghi', `${vnd(ps)} đ`], ['Sổ khách đang tính', `${vnd(web)} đ`],
            [`Sổ khách tính ${diff > 0n ? 'thiếu' : 'thừa'}`, strong(`${size} đ`), 'ps-diff'], ...afterRow(item, 'Thành tiền nếu sửa')],
          note: `Phụ phí trên bảng chi phí lệch ${diff > 0n ? '+' : ''}${vnd(diff)} đ so với sổ; Thành tiền theo số của sổ.`, no: 'Giữ như sổ', fee: 'Sửa theo bảng…' };
      }
      case 'PS_BAD_AMOUNT': {
        const odd = model.psOddText(item.ps_value)?.exact ?? item.ps_value ?? '–';
        return { short: 'Bảng ghi số lẻ', sub: item.ps_source, sum: odd, tip: `Bảng chi phí ghi số lẻ ${odd}`,
          title: 'Bảng chi phí ghi số lẻ', text: badAmountText(item), no: 'Không tính', fee: 'Tính khách…' };
      }
      case 'PS_TYPO': return { short: 'Bảng có thể gõ sai', sub: 'Gõ sai thì sửa trên bảng chi phí', sum: item.ps_value ?? '–', tip: `Bảng chi phí ghi ${cell ?? 'số lạ'}, có thể gõ sai`,
        title: 'Bảng chi phí có thể gõ sai', text: `${cell ? `Ô ${cell} nhỏ bất thường.` : item.message} Gõ sai thì sửa trên bảng chi phí, lần đọc sau web tự cập nhật.`, no: 'Số đúng, bỏ qua' };
      case 'TYPED_CONFLICT': return { short: 'Khác loại phụ phí', sub: 'Tổng tiền bằng nhau', sum: ps === null ? '–' : vnd(ps), tip: 'Bảng chi phí chia loại phụ phí khác sổ',
        title: 'Loại phụ phí khác bảng chi phí', text: 'Tổng tiền bằng nhau, nhưng sổ khách chia loại phụ phí khác bảng chi phí.', no: 'Giữ như sổ', fee: 'Chia lại…' };
      case 'NEED_HEALTH': case 'NEED_KD': {
        const name = item.status === 'NEED_HEALTH' ? 'Health cert' : 'Kiểm định';
        return { short: `Có ${name}`, sub: 'Bảng không ghi giá', sum: '–', tip: `Có ${name}, chưa có giá`, title: `Có ${name}, chưa có giá`,
          text: `Bảng chi phí đánh dấu chuyến này có ${name} nhưng không ghi giá.`, no: 'Không tính', fee: 'Nhập giá…' };
      }
      case 'PS_SOURCE_ERROR': return { short: 'Bộ lập bill báo lỗi', sub: item.message, sum: '–', tip: 'Bộ lập bill báo lỗi ở dòng này',
        title: 'Bộ lập bill báo lỗi ở dòng này', text: `${item.message} Sửa trong bộ lập bill, lần đọc sau web tự cập nhật.`, no: 'Bỏ qua' };
      default: {
        const title = item.message || 'Phụ phí phát sinh cần xem';
        return { short: title, sub: HINTS[item.status], sum: '–', tip: title, title, text: HINTS[item.status] };
      }
    }
  }
  const lower = text => text.charAt(0).toLowerCase() + text.slice(1);
  const keyOf = item => `${item.source_fingerprint}:${rowKey(item)}`;
  const contList = items => items.length > 3 ? `${items.slice(0, 2).map(item => item.container).join(', ')} và ${items.length - 2} cont khác` : items.map(item => item.container).join(', ');
  // Chuyến đang mở hộp, danh sách đang mở, câu bỏ tick "trả lời luôn cho cont cùng khoản"; giữ qua lần vẽ lại.
  let openKey = null;
  let listOpen = false;
  const alone = new Set();
  let asked = { byRow: new Map(), groups: new Map() };
  const markOf = key => key && root.querySelector(`.ps-mark[data-ps-row="${CSS.escape(key)}"]`);
  function decorateAsks(review) {
    const groups = new Map();
    for (const item of review.filter(item => item.keepable && ASK.has(item.status))) {
      if (!groups.has(groupKey(item))) groups.set(groupKey(item), []);
      groups.get(groupKey(item)).push(item);
    }
    const byRow = new Map();
    for (const item of review.filter(item => item.target_kind && explain(item))) {
      if (!byRow.has(rowKey(item))) byRow.set(rowKey(item), []);
      byRow.get(rowKey(item)).push(item);
    }
    asked = { byRow, groups };
    for (const [key, items] of byRow) {
      const row = root.querySelector(`[data-row="${CSS.escape(key)}"]`);
      // Tháng khác: hiện khi xem tháng đó. Chuyến chưa xác nhận không có ô Khác bấm được thì dùng ô phí cuối.
      const cell = row?.querySelector('td.fee-other') ?? [...row?.querySelectorAll('td.fee') ?? []].at(-1);
      if (!cell) continue;
      const views = items.map(explain);
      const tip = views.length > 1 ? `${views.length} câu: ${views.map(view => lower(view.short)).join(', ')}` : views[0].tip;
      if (!cell.textContent) cell.insertAdjacentHTML('beforeend', '<span class="fee-dash" aria-hidden="true">–</span>');
      // Sổ chưa có số nào mà bảng chi phí có đúng một khoản: hiện luôn số đó, mờ, thay dấu "–". Vẫn là .fee-dash nên không lẫn vào số
      // chép ra, bản điện thoại hay dòng Cộng.
      const dash = cell.querySelector('.fee-dash');
      if (dash && items.length === 1 && items[0].status === 'WEB_NO_FEE') {
        dash.textContent = views[0].sum;
        dash.classList.add('ps-suggest');
      }
      cell.removeAttribute('title');   // chữ "Phụ phí khác (n khoản)" của ô sẽ hiện chồng lên chú thích của dấu
      cell.removeAttribute('role');   // cả ô là nút trả lời: Tab dừng một lần ở nút, không dừng thêm ở ô
      cell.setAttribute('tabindex', '-1');
      cell.insertAdjacentHTML('beforeend', `<button type="button" class="ps-mark" data-ps-row="${escape(key)}" data-tip="${escape(tip)}&#10;Bấm để trả lời" data-tip-align="end" `
        + `data-ask="${escape(views[0].title)}" data-sum="${escape(views[0].sum === '–' ? '' : views[0].sum)}" data-sub="${escape(views.length > 1 ? tip : items[0].status === 'TOTAL_DIFF' ? views[0].sub : '')}" aria-haspopup="dialog" aria-expanded="${openKey === key}" `
        + `aria-label="Phụ phí phát sinh cần xem, ${escape(lower(tip))}: ${escape(items[0].container ?? '')}"></button>`);
    }
  }
  // Khoản đã trả lời "Không tính": ô Khác còn trống thì ghi "không tính", để phân biệt với chuyến không có khoản nào.
  function markWaived(waived) {
    for (const item of waived) {
      const cell = root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"] td.fee-other`);
      const dash = cell?.querySelector('.fee-dash');
      const ps = big(item.ps_total);
      if (!dash || ps === null) continue;
      dash.textContent = 'không tính';
      dash.classList.add('ps-waived');
      cell.title = `Bảng chi phí ghi ${vnd(ps)} đ; đã trả lời Không tính khách`;
    }
  }
  const keepButton = (item, view, group, many = '') => item.keepable && view.no
    ? `<button type="button" class="ps-keep" data-own="${escape(keyOf(item))}" data-keys="${escape(group.map(keyOf).join(' '))}">${escape(view.no)}${many}</button>` : '';
  const feeButton = (item, view, main = '') => view.fee ? `<button type="button" class="ps-fee-open${main}" data-target="${escape(rowKey(item))}">${escape(view.fee)}</button>` : '';
  function popItem(item) {
    const view = explain(item);
    const group = asked.groups.get(groupKey(item)) ?? [item];
    const mates = item.keepable && view.no ? group.filter(entry => entry !== item) : [];
    const only = alone.has(keyOf(item));
    const actions = keepButton(item, view, group, mates.length ? `<span class="ps-many"${only ? ' hidden' : ''}> ${group.length} cont</span>` : '') + feeButton(item, view, ' primary');
    return `<section class="ps-pop-item"><h3>${escape(view.title)}</h3><p class="ps-pop-what">${what(item)}</p>`
      + (view.rows ? `<dl class="ps-nums">${view.rows.map(([label, value, cls]) => `<div${cls ? ` class="${cls}"` : ''}><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>` : '')
      + (view.text ? `<p class="ps-pop-text">${escape(view.text)}</p>` : '')
      + (mates.length ? `<label class="ps-group"><input type="checkbox" class="ps-group-pick" data-item="${escape(keyOf(item))}"${only ? '' : ' checked'}>`
        + `<span>Trả lời luôn cho ${mates.length} cont cùng khoản<small>${escape(contList(mates))}</small></span></label>` : '')
      + (actions ? `<div class="ps-pop-actions">${actions}</div>` : '') + '</section>';
  }
  function placePop() {
    const pop = root.querySelector('.ps-pop');
    const mark = markOf(openKey);
    if (!pop || !mark) return;
    const body = pop.querySelector('.ps-pop-body');
    const rect = mark.getBoundingClientRect();
    body.style.maxHeight = '';
    const width = pop.offsetWidth, height = pop.offsetHeight;
    // Hộp không che dải "Đến cont tiếp" (người dùng bấm tiếp khi hộp đang mở): trần là mép dưới dải. Mở xuống dưới ô; không đủ chỗ
    // thì lên trên; màn thấp mà dòng nằm giữa, hai phía đều thiếu, thì sang trái ô để hàng nút không bị cắt.
    const strip = root.querySelector('.ps-strip')?.getBoundingClientRect();
    const ceiling = strip && strip.bottom > 0 ? strip.bottom + 8 : 8;
    const floor = innerHeight - 8;
    const below = floor - (rect.bottom + 8), above = rect.top - 8 - ceiling;
    const side = height <= below ? 'down' : height <= above ? 'up' : rect.left - 8 - width >= 8 ? 'left' : above > below ? 'up' : 'down';
    const room = Math.max({ down: below, up: above, left: floor - ceiling }[side], 120);
    if (height > room) body.style.maxHeight = `${room - 2}px`;   // trừ viền của hộp
    const tall = Math.min(height, room);
    const left = side === 'left' ? rect.left - 8 - width : Math.max(8, Math.min(rect.right - width, innerWidth - width - 8));
    const middle = rect.top + rect.height / 2;
    const top = { down: rect.bottom + 8, up: rect.top - 8 - tall, left: Math.max(ceiling, Math.min(middle - tall / 2, floor - tall)) }[side];
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    // Mũi nhọn chỉ vào giữa ô, hộp mở phía nào cũng vậy.
    pop.dataset.side = side;
    pop.style.setProperty('--tip-at', side === 'left' ? `${Math.max(12, Math.min(middle - top, tall - 12))}px`
      : `${Math.max(12, Math.min(rect.left + rect.width / 2 - left, width - 12))}px`);
  }
  function renderPop() {
    root.querySelectorAll('.ps-pop').forEach(node => node.remove());
    const items = openKey && asked.byRow.get(openKey);
    if (!items || !markOf(openKey)) { openKey = null; return; }
    root.insertAdjacentHTML('beforeend', `<div class="ps-pop" role="dialog" aria-label="Phụ phí phát sinh ${escape(items[0].container ?? '')}">`
      + `<div class="ps-pop-body">${items.map(popItem).join('')}</div><button type="button" class="ps-close ps-pop-close" aria-label="Đóng">${CLOSE}</button></div>`);
    placePop();
  }
  // Bảng rộng hơn khung thì cột Khác nằm dưới cột Thành tiền đang ghim: cuộn ngang vừa đủ để thấy ô.
  function uncover(mark) {
    const box = mark?.closest('.trip-body-scroll');
    if (!box) return;
    const over = mark.getBoundingClientRect().right + 8 - mark.closest('tr').lastElementChild.getBoundingClientRect().left;
    if (over > 0) box.scrollLeft += over;
  }
  function openPop(key) {
    openKey = key;
    root.querySelectorAll('.ps-mark').forEach(mark => mark.setAttribute('aria-expanded', String(mark.dataset.psRow === key)));
    renderPop();
    (root.querySelector('.ps-pop .primary') ?? root.querySelector('.ps-pop button'))?.focus({ preventScroll: true });
  }
  function closePop(focusMark) {
    const key = openKey;
    openKey = null;
    root.querySelectorAll('.ps-pop').forEach(node => node.remove());
    root.querySelectorAll('.ps-mark[aria-expanded="true"]').forEach(mark => mark.setAttribute('aria-expanded', 'false'));
    if (focusMark) markOf(key)?.focus();
  }
  // Danh sách mọi câu của sổ, trả lời từng dòng ngay tại đó: khỏi rê từng ô, và không câu nào chỉ nằm trong chú thích rê chuột.
  function listRow(item) {
    const view = explain(item);
    return `<tr tabindex="-1"><td><span class="ps-cont">${escape(item.container ?? '')}</span><small>${escape(dateText(item.date))}</small></td>`
      + `<td>${escape(view.short)}${view.sub ? `<small>${escape(view.sub)}</small>` : ''}</td><td class="num">${escape(view.sum)}</td>`
      + `<td><div class="ps-list-actions">${keepButton(item, view, [item])}${feeButton(item, view)}</div></td></tr>`;
  }
  function placeList() {
    const list = root.querySelector('.ps-asks');
    const strip = root.querySelector('.ps-strip')?.getBoundingClientRect();
    if (!list || !strip) return;
    const top = Math.max(8, strip.bottom + 6);
    list.style.top = `${top}px`;
    list.style.left = `${Math.max(8, Math.min(strip.left, innerWidth - list.offsetWidth - 8))}px`;
    list.style.maxHeight = `${Math.max(200, innerHeight - top - 8)}px`;
  }
  function renderList() {
    const scroll = root.querySelector('.ps-asks-body')?.scrollTop ?? 0;
    root.querySelectorAll('.ps-asks').forEach(node => node.remove());
    const items = [...asked.byRow.values()].flat();
    if (!items.length || !root.querySelector('.ps-list-open')) listOpen = false;
    if (!listOpen) return;
    const keys = [...new Set(items.map(item => monthKey(item.month)).filter(Boolean))];
    root.insertAdjacentHTML('beforeend', `<section class="ps-asks" role="dialog" aria-label="Phụ phí cần xem" tabindex="-1"><header><h3>Phụ phí cần xem · ${keys.length === 1 ? `T${monthLabel(keys[0])}` : `${keys.length} tháng`}</h3>`
      + `<button type="button" class="ps-close ps-asks-close" aria-label="Đóng">${CLOSE}</button></header><div class="ps-asks-body"><table><thead><tr><th scope="col">Container</th><th scope="col">Câu hỏi</th>`
      + `<th scope="col" class="num">Bảng chi phí</th><th scope="col"><span class="sr-only">Trả lời</span></th></tr></thead><tbody>${items.map(listRow).join('')}</tbody></table></div></section>`);
    placeList();
    root.querySelector('.ps-asks-body').scrollTop = scroll;
  }
  function setList(open, focusOpener) {
    listOpen = open;
    const opener = root.querySelector('.ps-list-open');
    opener?.setAttribute('aria-expanded', String(open));
    renderList();
    if (open) root.querySelector('.ps-asks')?.focus({ preventScroll: true });
    else if (focusOpener) opener?.focus();
  }
  // Nút phủ ô Khác (ô bấm vào là mở Chi tiết phụ phí): bắt ở pha bắt sự kiện để bấm dấu chỉ mở hộp. Bấm ngoài hộp, ngoài danh sách thì đóng.
  document.addEventListener('click', event => {
    const inside = selector => event.target.closest?.(selector);
    if (listOpen && !inside('.ps-asks,.ps-list-open')) setList(false);
    const mark = inside('.ps-mark');
    if (mark && root.contains(mark)) {
      event.stopPropagation();
      event.preventDefault();
      if (openKey === mark.dataset.psRow) closePop(); else openPop(mark.dataset.psRow);
      return;
    }
    if (openKey && !inside('.ps-pop')) closePop();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !(openKey || listOpen)) return;
    event.preventDefault();
    if (openKey) closePop(true); else setList(false, true);
  });
  const place = () => { placePop(); placeList(); };
  document.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener?.('resize', place);
  globalThis.DataTip?.mount('.ledger');
  root.addEventListener('change', event => {
    const pick = event.target.closest('.ps-group-pick');
    if (!pick) return;
    if (pick.checked) alone.delete(pick.dataset.item); else alone.add(pick.dataset.item);
    const many = pick.closest('.ps-pop-item')?.querySelector('.ps-many');
    if (many) many.hidden = !pick.checked;
  });
  const rowOf = item => {
    ctx.showMonth(monthKey(item.month));
    return root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"]`);
  };
  root.addEventListener('click', event => {
    const button = event.target.closest('.ps-close,.ps-list-open,.ps-fee-open');
    if (!button) return;
    if (button.matches('.ps-pop-close')) { closePop(true); return; }
    if (button.matches('.ps-asks-close')) { setList(false, true); return; }
    if (button.matches('.ps-list-open')) { setList(!listOpen, true); return; }
    // "Tính khách…", "Sửa theo bảng…", "Nhập giá…": mở khung Chi tiết phụ phí của đúng chuyến (cùng khung mở từ ô Khác), đúng tháng.
    const item = asked.byRow.get(button.dataset.target)?.[0];
    closePop();
    setList(false);
    const row = item && rowOf(item);
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector('td.fee-other')?.click();
  });
  // Cụm ô phụ phí của một dòng hiện theo danh sách khoản (khi xác nhận: kết quả dự kiến sau khi tách).
  function showLines(row, lines) {
    const cells = model.feeCells(lines, ctx.shownFeeIds);
    ctx.shownFeeIds.forEach((id, index) => {
      const cell = row.querySelector(`td.fee.own[data-fee-type="${CSS.escape(String(id))}"]`);
      if (cell) cell.textContent = cells.own[index] === null ? '' : model.formatVnd(cells.own[index]);
    });
    const other = row.querySelector('td.fee-other');
    if (other) other.innerHTML = cells.otherCount ? `<span class="fee-sum">${model.formatVnd(cells.otherVnd)}</span><small>${cells.otherCount} khoản</small>` : '';
  }
  function psAfterRender(data, active) {
    const ps = active ? data.ps_fees ?? {} : {};
    const ready = ps.ready ?? [];
    const review = ps.review ?? [];
    if (!ready.length && psView === 'confirm') psView = null;
    if (!review.length && psView === 'review') psView = null;
    for (const key of psDone) root.querySelector(`[data-row="${CSS.escape(key)}"]`)?.classList.add('ps-done');
    for (const item of ready) {
      const row = root.querySelector(`[data-row="${CSS.escape(rowKey(item))}"]`);
      if (!row) continue;
      row.classList.add(psView === 'confirm' ? 'ps-plan' : 'ps-ready');
      if (psView === 'confirm') showLines(row, item.after);
    }
    // SO-GON-04 (L7): nút việc chờ nằm ở dải ngay dưới đầu sổ, cùng các nút ghi từ Sheet.
    const bar = root.querySelector('.book-bar');
    if (!bar) return;
    if (ready.length && psView !== 'confirm') bar.querySelector('.book-tasks')?.insertAdjacentHTML('afterbegin', `<button type="button" class="ps-approve">Tách ${ready.length} phụ phí theo bảng PS</button>`);
    markWaived(ps.waived ?? []);
    decorateAsks(review);
    // Thanh việc chỉ báo số và nút "Đến dòng" (như "Đến chuyến" của chuyến mới); dòng không gắn chuyến mới cần nút Xem.
    let anchor = bar;
    while (anchor.nextElementSibling?.matches('.price-panel')) anchor = anchor.nextElementSibling;
    const placed = review.filter(item => item.target_kind).length;
    const loose = review.length - placed;
    const conts = new Set(review.filter(item => item.target_kind).map(rowKey)).size;
    if (!loose && psView === 'review') psView = null;
    const toggle = ps.unavailable ? '<span class="ps-unavailable">Chưa đọc được bảng PS; nút tách phụ phí tạm ẩn tới lần đọc sau.</span>'
      : review.length ? (placed ? `<span><i class="ps-key" aria-hidden="true"></i><strong>${conts}</strong> cont có phụ phí <span class="ps-wide">phát sinh </span>cần xem</span>`
        + (conts > 1 || listOpen ? `<button type="button" class="ps-list-open" aria-haspopup="dialog" aria-expanded="${listOpen}">Xem danh sách</button>` : '')
        + `<button type="button" class="ps-next"><span class="ps-wide">Đến cont${conts > 1 ? ' tiếp' : ''}</span><span class="ph-only">Xem</span></button>` : '')
        + (loose ? `${placed ? '<span class="ps-sep">·</span>' : ''}<span>${loose} dòng phụ phí phát sinh không gắn chuyến</span> <button type="button" class="ps-review-toggle" aria-expanded="${psView === 'review'}">${psView === 'review' ? 'Đóng' : 'Xem'}</button>` : '') : '';
    if (toggle) bar.querySelector('.book-tasks')?.insertAdjacentHTML('beforeend', `<div class="price-strip ps-strip">${toggle}</div>`);
    anchor.insertAdjacentHTML('afterend', panel(ps));
    renderPop();
    renderList();
  }
  root.addEventListener('click', api.tracked(async event => {
    const target = event.target.closest('.ps-approve,.ps-cancel,.ps-review-toggle,.ps-reload,.ps-write,.ps-next');
    if (!target || target.disabled || !ctx.snapshot) return;
    if (target.matches('.ps-next')) {
      // Lần lượt từng chuyến có câu hỏi: mở đúng tháng, cuộn tới hàng, con trỏ vào nút trả lời.
      const keys = [...asked.byRow.values()].map(items => items[0]);
      if (!keys.length) return;
      // Điện thoại chỉ để xem: mở khung chi tiết của từng cont, không có hộp trả lời.
      if (ctx.phoneAsks?.(keys.map(entry => ({ key: rowKey(entry), month: monthKey(entry.month) })))) return;
      const item = keys[nextJump++ % keys.length];
      const row = rowOf(item);
      if (!row) { showNotice(`Không thấy chuyến ${item.container ?? ''} trên sổ đang xem.`); return; }
      row.scrollIntoView({ block: 'center' });
      uncover(row.querySelector('.ps-mark'));
      row.classList.remove('ps-flash');
      void row.offsetWidth;
      row.classList.add('ps-flash');
      openPop(rowKey(item));
      return;
    }
    if (target.matches('.ps-approve,.ps-cancel,.ps-review-toggle')) {
      psDone = new Set();
      psView = target.matches('.ps-approve') ? 'confirm'
        : target.matches('.ps-review-toggle') && psView !== 'review' ? 'review' : null;
      renderSnapshot(ctx.snapshot);
      root.querySelector(psView === 'confirm' ? '.ps-write' : '.ps-review-toggle')?.focus();
      return;
    }
    if (target.matches('.ps-reload')) {
      psView = null;
      psApproval = null;
      await api.read({ paint: true }).catch(() => showNotice('Không tải được sổ mới. Thử lại.'));
      return;
    }
    // Tách cả lô: giữ nguyên khóa khi chưa rõ kết quả để bấm lại không tách trùng (server cũng chặn theo từng chuyến).
    if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
    const ps = ctx.snapshot.ps_fees;
    psApproval ??= { customer_id: customerId, expected_version: ctx.snapshot.version,
      snapshot_sha256: ps.snapshot_sha256, idempotency_key: crypto.randomUUID() };
    const keys = (ps.ready ?? []).map(rowKey);
    const plan = model.planPsFees(ps.ready);
    target.disabled = true;
    let response, result;
    try {
      response = await fetch('/api/v7/ps/fees', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(psApproval) });
      result = await response.json();
    } catch {
      target.disabled = false;
      showNotice('Chưa rõ kết quả tách phụ phí. Tải lại sổ để kiểm tra trước khi thử lại.');
      return;
    }
    psApproval = null;
    if (!response.ok) {
      psView = { error: result.error === 'STALE_SHEET' ? 'Bảng PS đã đổi sau khi mở sổ. Tải lại rồi tách.'
        : result.error === 'STALE_LEDGER' ? 'Sổ vừa thay đổi. Tải lại rồi tách.' : result.message || 'Không tách được phụ phí theo bảng PS.' };
      renderSnapshot(ctx.snapshot);
      return;
    }
    psView = null;
    psDone = new Set(result.complete === false ? [] : keys);
    try { await api.read(); } catch { showNotice('Đã tách phụ phí; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    showNotice(result.complete === false
      ? `Đã tách ${result.written} chuyến; còn ${result.remaining} chuyến chưa tách. Bấm "Tách … phụ phí theo bảng PS" để tách tiếp.`
      : `Đã tách phụ phí ${result.written} chuyến theo bảng PS. Tổng tiền không đổi${plan.same ? ` (${model.formatVnd(plan.totalVnd)} đ phụ phí)` : ''}; Lịch sử ghi từng chuyến.`);
  }));
  // "… hết báo": một lệnh giữ cho mỗi chuyến (keep_sheet_task 'ps'), lần lượt, đọc lại sổ giữa hai lệnh để có version mới.
  // Chưa rõ kết quả thì bấm lại gửi đúng khóa cũ (không ghi Lịch sử hai lần).
  const keepBodies = new Map();
  root.addEventListener('click', api.tracked(async event => {
    const button = event.target.closest('.ps-keep');
    if (!button || button.disabled || !ctx.snapshot) return;
    if (api.hasPending()) { showNotice('Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.'); return; }
    // Bỏ tick "trả lời luôn cho cont cùng khoản" thì chỉ trả lời chuyến đang mở.
    const wanted = (button.closest('.ps-pop-item')?.querySelector('.ps-group-pick')?.checked === false ? button.dataset.own : button.dataset.keys).split(' ');
    // Mỗi lần một câu: lệnh sau cần version của lần đọc sau lệnh trước, nên khóa mọi nút trả lời tới khi xong.
    const busy = value => root.querySelectorAll('.ps-keep').forEach(item => { item.disabled = value; });
    const at = [...root.querySelectorAll('.ps-asks tbody tr')].indexOf(button.closest('tr'));
    busy(true);
    let done = 0;
    for (const key of wanted) {
      const [fingerprint, target] = key.split(':');
      const split = target.indexOf('-');
      let body = keepBodies.get(key);
      if (!body) {
        body = { customer_id: customerId, expected_version: ctx.snapshot.version, idempotency_key: crypto.randomUUID(), task_kind: 'ps',
          target_kind: target.slice(0, split), target_id: Number(target.slice(split + 1)), source_fingerprint: fingerprint };
        keepBodies.set(key, body);
      }
      let response, result;
      try {
        response = await fetch('/api/v7/sheet/tasks/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        result = await response.json();
      } catch {
        busy(false);
        showNotice(`Chưa rõ kết quả${done ? ` (đã xong ${done}/${wanted.length})` : ''}. Bấm lại để thử đúng thao tác đó.`);
        return;
      }
      keepBodies.delete(key);
      if (!response.ok) {
        await api.read().catch(() => {});
        busy(false);   // sổ không đổi hoặc không đọc được thì trang không vẽ lại, nút phải bấm lại được
        showNotice(`${done ? `Đã trả lời ${done}/${wanted.length} cont. ` : ''}${result.message || 'Dòng PS hoặc sổ vừa đổi. Xem lại câu hỏi.'}`);
        return;
      }
      done += 1;
      if (done === wanted.length) openKey = null;
      try { await api.read(); } catch { showNotice('Đã ghi câu trả lời; không tải được sổ mới. Tải lại trang để kiểm tra.'); return; }
    }
    // Trả lời từ danh sách: tiêu điểm sang dòng kế, không vào thẳng nút, để Enter hai lần không trả lời luôn câu sau.
    const rows = root.querySelectorAll('.ps-asks tbody tr');
    if (at >= 0 && rows.length) rows[Math.min(at, rows.length - 1)].focus();
    showNotice(`Đã ghi câu trả lời cho ${done} cont; số nợ không đổi, Lịch sử ghi người chọn. Bảng chi phí đổi thì máy hỏi lại.`);
  }));
  Object.assign(ctx, { psAfterRender, psOpen: openPop });
};
;
/* Sổ khách V7 bản live — Một lần chuyển cho nhiều sổ (PHIEU-WEB-01 mục 2). Khung riêng cùng mẫu khung Ghi phiếu thu (ngoài #app),
 * mở từ nút "Một lần chuyển cho nhiều sổ…" của khung đó. Người nhập tổng tiền chuyển, ngày, hình thức, tham chiếu, rồi chia cho
 * các sổ: sổ đang mở đứng đầu, thêm sổ bằng ô tìm. Tổng các phần phải đúng bằng tổng chuyển (model.planReceiptSplit).
 * Mỗi phần là một phiếu riêng ở sổ đó: một lệnh record_receipt mỗi sổ, khóa chống trùng riêng đặt lúc xem lại, gửi lần lượt.
 * Không có giao dịch chung nhiều sổ: lệnh lỗi giữa chừng thì dừng, báo phần đã ghi và phần chưa; "Ghi tiếp" gửi lại đúng các
 * khóa cũ nên phần đã lưu không thành hai phiếu. Tham chiếu đã dùng ở sổ khác trong tháng (Bảng thu) chỉ cảnh báo. Tiền tính ở
 * model (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).split = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, dateText, monthLabel, methods, showNotice } = ctx;
  const F = CongNoFormat;
  const METHODS = methods.filter(method => method !== 'CẤN TRỪ');
  let step = 'form';   // 'form' | 'review' | 'result'
  let parts = [];      // [{ customerId, label, amountText }]
  let books = null;    // sổ đang hoạt động để chọn: [{ customerId, label, key }]
  let picking = false;
  let review = null;   // { date, method, reference, parts: [{ customerId, label, amountVnd, version, beforeVnd, key, status, pid, message }], warn }
  let saving = false;
  const drawer = typeof document.createElement === 'function' ? document.createElement('aside') : null;
  if (drawer) {
    drawer.className = 'split-drawer';
    drawer.hidden = true;
    drawer.setAttribute('aria-label', 'Một lần chuyển cho nhiều sổ');
    document.body.append(drawer);
  }
  const $ = selector => drawer.querySelector(selector);
  const isOpen = () => Boolean(drawer && !drawer.hidden);
  ctx.busyChecks.push(isOpen);
  const ownName = () => live.customerName(customerId) ?? `Sổ ${customerId}`;
  const money = value => model.formatVnd(value);

  const formHtml = () => `<header><h2>Một lần chuyển cho nhiều sổ<small>Mỗi sổ một phiếu, cùng ngày và tham chiếu</small></h2><button type="button" class="split-close">Đóng</button></header>
    <div class="entry-body"><div class="entry-form split-form">
      <label class="entry-field"><span>Ngày trả</span><span class="entry-date"><input class="split-date" aria-label="Ngày trả" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off"><button type="button" class="split-today">Hôm nay</button></span></label>
      <span class="cell-error split-date-error" role="status"></span>
      <label class="entry-field"><span>Hình thức</span><select class="split-method" aria-label="Hình thức">${METHODS.map(method => `<option>${escape(method)}</option>`).join('')}</select></label>
      <label class="entry-field"><span>Tổng tiền khách chuyển (VND)</span><input class="split-total receipt-amount" aria-label="Tổng tiền khách chuyển" inputmode="numeric" autocomplete="off"></label>
      <span class="cell-error split-total-error" role="status"></span>
      <label class="entry-field"><span>Tham chiếu</span><input class="split-reference" aria-label="Tham chiếu" maxlength="500" placeholder="Tùy chọn" autocomplete="off"></label>
      <div class="split-parts" role="group" aria-label="Chia cho các sổ"></div>
      <p class="split-progress" role="status"></p>
      <span class="cell-error split-error" role="alert"></span>
      <div class="entry-actions"><button type="button" class="split-next entry-next">Xem lại</button></div>
    </div><div class="entry-review split-review" role="region" aria-label="Xem lại các phiếu trước khi ghi" hidden></div></div>`;

  function showStep(next) {
    step = next;
    $('.split-form').hidden = next !== 'form';
    $('.split-review').hidden = next === 'form';
  }
  // Danh sách phần: sổ đang mở đứng đầu, không bỏ được; sổ khác có nút Bỏ. Ô tìm sổ mở dưới danh sách khi bấm "+ Thêm sổ".
  function paintParts() {
    const rows = parts.map((part, index) => `<div class="split-row" data-index="${index}"><label class="entry-field"><span>${escape(part.label)}</span>`
      + `<input class="split-amount receipt-amount" data-index="${index}" aria-label="Số tiền cho sổ ${escape(part.label)}" inputmode="numeric" autocomplete="off" value="${escape(part.amountText)}"></label>`
      + (index ? `<button type="button" class="split-remove" data-index="${index}" aria-label="Bỏ sổ ${escape(part.label)}">Bỏ</button>` : '')
      + `<span class="cell-error split-part-error" data-index="${index}" role="status"></span></div>`).join('');
    const picker = picking ? `<div class="split-picker"><input class="split-search" aria-label="Tìm sổ theo tên khách" placeholder="Gõ tên khách để tìm…" autocomplete="off"><div class="split-options" role="listbox" aria-label="Chọn sổ"></div></div>` : '';
    $('.split-parts').innerHTML = `<div class="split-caption">Chia cho các sổ</div>${rows}${picker}<button type="button" class="split-add">+ Thêm sổ</button>`;
    if (picking) paintOptions();
    paintProgress();
  }
  function paintOptions() {
    const holder = $('.split-options');
    if (!holder) return;
    if (!books) { holder.innerHTML = '<p class="offset-none">Đang tải danh sách sổ…</p>'; return; }
    const query = F.fold($('.split-search')?.value ?? '');
    const taken = new Set(parts.map(part => String(part.customerId)));
    const found = books.filter(book => !taken.has(String(book.customerId)) && (!query || book.key.includes(query))).slice(0, 8);
    holder.innerHTML = found.map(book => `<button type="button" role="option" class="offset-option split-option" data-customer="${escape(book.customerId)}"><span>${escape(book.label)}</span></button>`).join('')
      || '<p class="offset-none">Không tìm thấy sổ phù hợp</p>';
  }
  // Dòng dưới danh sách: đã chia bao nhiêu so với tổng chuyển, còn lệch bao nhiêu (đúng bằng thì báo khớp).
  function paintProgress() {
    const plan = model.planReceiptSplit($('.split-total').value, parts);
    const box = $('.split-progress');
    box.classList.toggle('split-even', plan.restVnd === 0n);
    box.textContent = plan.totalVnd === null ? `Đã chia ${money(plan.sumVnd)} đ.`
      : plan.restVnd === 0n ? `Đã chia đủ ${money(plan.sumVnd)} đ.`
        : `Đã chia ${money(plan.sumVnd)} / ${money(plan.totalVnd)} đ · ${plan.restVnd > 0n ? 'còn' : 'thừa'} ${money(plan.restVnd > 0n ? plan.restVnd : -plan.restVnd)} đ.`;
  }
  async function loadBooks() {
    if (books) return;
    try {
      const rows = ((await CongNoNet.customers()).customers ?? []).filter(row => row.status === 'active' && !row.archived);
      const labels = F.customerLabels(rows);
      books = rows.map(row => ({ customerId: row.id, label: labels.get(String(row.id)), key: F.fold(labels.get(String(row.id))) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    } catch (error) { books = []; $('.split-error').textContent = CongNoNet.messageOf(error); }
    paintOptions();
  }

  // Lần chia dở lưu ở máy (localStorage) từ lúc gửi lệnh đầu tới khi mọi phần xong hay người bỏ: tải lại trang hay sang sổ khác
  // thì mở lại "Chia cho nhiều sổ…" là về đúng các khóa cũ. Trang không biết login (danh tính chỉ ở máy chủ, qua Tailscale), nên
  // lưu theo trình duyệt của máy đó. Trình duyệt chặn lưu thì vẫn còn trong bộ nhớ và câu hỏi khi rời trang.
  const STORE = 'webdebit:chia-do';
  // Bản lưu là của đúng một lần chia (`id`). Chỉ tab đang giữ khung (xem `acquire`) ghi bản lưu, và chỉ khi bản trên máy là trống
  // hay cùng lần chia: lệch thì không ghi đè (trả false) để nơi gọi dừng, không gửi lệnh theo bản đã cũ.
  function persist() {
    try {
      const current = stored();
      if (current && current.id !== review?.id) return false;
      if (!review?.started || review.parts.every(done)) { localStorage.removeItem(STORE); return true; }
      localStorage.setItem(STORE, JSON.stringify({ ...review, ask: false, totalVnd: review.totalVnd.toString(),
        parts: review.parts.map(({ fixText: _typing, ...part }) => ({ ...part, amountVnd: part.amountVnd.toString() })) }));
      return true;
    } catch { return true; /* trình duyệt chặn lưu: còn bộ nhớ và câu hỏi khi rời trang */ }
  }
  function forget() { try { localStorage.removeItem(STORE); } catch { /* không có gì để xóa */ } }
  // Bản lưu đọc lại phải đủ và đúng kiểu; hỏng thì xóa và báo, nút "Chia cho nhiều sổ…" vẫn mở được khung mới (review #679). Bản hỏng
  // không dùng được, nên người kiểm Bảng thu trước khi chia lại.
  const KEPT_STATUSES = new Set(['new', 'waiting', 'saved', 'error', 'unknown', 'stale']);
  const digits = (value, signed = false) => (signed ? /^-?[0-9]+$/ : /^[1-9][0-9]*$/).test(String(value ?? ''));
  const textOrNull = value => value === null || value === undefined || typeof value === 'string';
  function stored() {
    try { return JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { return undefined; }
  }
  function validKept(data) {
    if (!data || typeof data.id !== 'string' || !Array.isArray(data.parts) || data.parts.length < 2 || !digits(data.totalVnd)
      || !/^\d{4}-\d\d-\d\d$/.test(String(data.date)) || typeof data.method !== 'string' || !textOrNull(data.reference)) return false;
    const okPart = part => part && digits(part.customerId) && typeof part.label === 'string' && typeof part.key === 'string' && part.key.length >= 8
      && digits(part.amountVnd) && digits(part.beforeVnd, true) && Number.isSafeInteger(part.version) && KEPT_STATUSES.has(part.status)
      && (part.skip === undefined || typeof part.skip === 'boolean') && textOrNull(part.pid) && textOrNull(part.message)
      && (part.dup === undefined || (part.dup && textOrNull(part.dup.pid) && textOrNull(part.dup.date) && ['reference', 'amount', undefined].includes(part.dup.by)));
    if (!data.parts.every(okPart)) return false;
    // Mỗi sổ một phần, tổng các phần bằng tổng chuyển: cùng phép kiểm của bước nhập (model, ARCH-03).
    return model.planReceiptSplit(String(data.totalVnd), data.parts.map(part => ({ customerId: part.customerId, amountText: String(part.amountVnd) }))).ok;
  }
  function restore() {
    const data = stored();
    if (data === null) return null;
    if (!validKept(data)) {
      forget();
      showNotice('Bản lưu lần chia nhiều sổ dở bị hỏng nên đã bỏ. Kiểm Bảng thu (phiếu nào đã ghi) trước khi chia lại.');
      return null;
    }
    return { ...data, ask: false, totalVnd: BigInt(data.totalVnd), parts: data.parts.map(part => ({ ...part, amountVnd: BigInt(part.amountVnd),
      status: part.status === 'new' ? 'waiting' : part.status })) };
  }
  // Một khung chia ở một tab (review #679): giữ khóa trình duyệt `navigator.locks` suốt lúc khung mở; tab khác mở thì chỉ xem, không
  // sửa hay gửi. Trình duyệt không có `navigator.locks` thì dùng dấu nhịp trong localStorage (tab mở khung ghi 5 giây một lần; dấu của
  // tab khác còn mới dưới 15 giây thì tab này chỉ xem). Đóng khung, ghi xong hay đóng tab là nhả khóa.
  const LOCK = 'webdebit-chia-do', BEAT = 'webdebit:chia-do-mo';
  const TAB = typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random());
  let held = false, release = () => {};
  function acquire() {
    if (held) return Promise.resolve(true);
    const locks = globalThis.navigator?.locks;
    if (locks?.request) {
      return new Promise(resolve => {
        locks.request(LOCK, { ifAvailable: true }, lock => {
          if (!lock) { resolve(false); return undefined; }
          held = true;
          resolve(true);
          return new Promise(done => { release = () => { held = false; release = () => {}; done(); }; });
        }).catch(() => resolve(false));
      });
    }
    try {
      const other = JSON.parse(localStorage.getItem(BEAT) ?? 'null');
      if (other && other.tab !== TAB && Date.now() - Number(other.at) < 15000) return Promise.resolve(false);
      const beat = () => { try { localStorage.setItem(BEAT, JSON.stringify({ tab: TAB, at: Date.now() })); } catch { /* bỏ qua */ } };
      beat();
      const timer = setInterval(beat, 5000);
      held = true;
      release = () => { clearInterval(timer); try { localStorage.removeItem(BEAT); } catch { /* bỏ qua */ } held = false; release = () => {}; };
    } catch { held = true; release = () => { held = false; release = () => {}; }; }
    return Promise.resolve(true);
  }
  // Tab chỉ xem: hiện lần chia dở đang lưu (nếu có) mà mọi nút ghi, ô sửa đều tắt; chỉ còn Đóng.
  function paintElsewhere() {
    drawer.innerHTML = formHtml();
    const kept = stored();
    const viewing = kept && validKept(kept) ? restore() : null;
    $('.split-form').hidden = true;
    $('.split-review').hidden = false;
    if (viewing) {
      const mine = review, mineStep = step;
      review = viewing; step = 'result';
      paintReview();
      review = mine; step = mineStep;
    }
    $('.split-review').insertAdjacentHTML('afterbegin', '<p class="entry-note split-elsewhere" role="status">Khung chia nhiều sổ đang mở ở tab khác. Đóng khung ở tab đó rồi mở lại ở đây để ghi.</p>');
    for (const node of drawer.querySelectorAll('.split-review input,.split-review button')) node.disabled = true;
    drawer.hidden = false;
    $('.split-close').focus();
  }
  if (typeof addEventListener === 'function') {
    addEventListener('beforeunload', event => {
      if (!review?.started || review.parts.every(done)) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  /** Mở khung; `seed` là chữ đang gõ ở khung Ghi phiếu thu (ngày, hình thức, số tiền, tham chiếu) để không gõ lại. */
  async function openSplit(seed = {}) {
    if (!drawer || ctx.snapshot?.status !== 'active') return;
    if (!await acquire()) { paintElsewhere(); return; }
    // Lần chia dở (đã gửi ít nhất một lệnh) lưu ở máy. Mỗi lần giữ được khung thì nạp lại từ bản lưu, bỏ bản trong bộ nhớ (review
    // #679): lúc khung đóng, tab khác có thể đã sửa số (khóa mới) hay ghi xong; gửi theo bản trong bộ nhớ là gửi lại khóa cũ, thành phiếu
    // thứ hai. Bản lưu trống mà tab này đã gửi thì lần chia đã xong hay đã bỏ ở nơi khác: không gửi gì, về khung mới.
    if (!review || review.started) {
      const mine = review?.started;
      const kept = restore();
      if (kept) { review = kept; step = 'result'; }
      else if (mine) {
        review = null; step = 'form';
        showNotice('Lần chia nhiều sổ trước đã xong hay đã bỏ ở tab khác. Xem Bảng thu nếu cần kiểm phiếu đã ghi.');
      }
    }
    if (step === 'result' && review && !review.parts.every(done)) {
      if (!drawer.firstChild) drawer.innerHTML = formHtml();
      paintReview();
      showStep('result');
      drawer.hidden = false;
      $('.split-review button')?.focus();
      return;
    }
    drawer.innerHTML = formHtml();
    $('.split-date').value = seed.date ?? '';
    if (METHODS.includes(seed.method)) $('.split-method').value = seed.method;
    $('.split-total').value = seed.amount ?? '';
    $('.split-reference').value = seed.reference ?? '';
    parts = [{ customerId, label: ownName(), amountText: '' }];
    picking = false; review = null;
    paintParts();
    showStep('form');
    drawer.hidden = false;
    $(`.${seed.date ? 'split-total' : 'split-date'}`).focus();
  }
  function close() {
    if (!isOpen() || saving) return;
    drawer.hidden = true;
    release();
    root.querySelector('.entry-open')?.focus();
  }
  function readParts() {
    for (const input of drawer.querySelectorAll('.split-amount')) parts[Number(input.dataset.index)].amountText = input.value;
  }
  // Chữ đang gõ ở ô sửa số tiền của bước kết quả: giữ qua lần vẽ lại.
  function readFixes() {
    for (const input of drawer.querySelectorAll('.split-fix')) review.parts[Number(input.dataset.index)].fixText = input.value;
  }
  function clearErrors() { for (const box of drawer.querySelectorAll('.cell-error')) box.textContent = ''; }

  // Bước nhập → xem lại: kiểm ngày, tổng, từng phần; đọc phiên bản và tổng nợ của từng sổ; chưa gửi lệnh nào.
  async function next() {
    readParts();
    clearErrors();
    let date;
    if (!$('.split-date').value.trim()) { $('.split-date-error').textContent = 'Nhập ngày trả.'; $('.split-date').focus(); return; }
    try { date = model.parseCellEdit('event_date', $('.split-date').value, null); }
    catch { $('.split-date-error').textContent = 'Ngày trả phải dạng dd/mm/yyyy.'; $('.split-date').focus(); return; }
    if (date > ctx.todayIso()) { $('.split-date-error').textContent = 'Ngày trả không được sau hôm nay.'; $('.split-date').focus(); return; }
    const plan = model.planReceiptSplit($('.split-total').value, parts);
    if (!plan.ok) {
      if (plan.code.startsWith('TOTAL')) { $('.split-total-error').textContent = plan.message; $('.split-total').focus(); return; }
      if (plan.index !== null) {
        drawer.querySelector(`.split-part-error[data-index="${plan.index}"]`).textContent = plan.message;
        drawer.querySelector(`.split-amount[data-index="${plan.index}"]`).focus();
        return;
      }
      $('.split-error').textContent = plan.message;
      (plan.code === 'TOO_FEW' ? $('.split-add') : $('.split-total')).focus();
      return;
    }
    const button = $('.split-next');
    button.disabled = true;
    try {
      const ledgers = await Promise.all(plan.parts.map(part => String(part.customerId) === String(customerId) ? ctx.snapshot : api.readOther(part.customerId)));
      const closed = ledgers.findIndex(data => data?.status !== 'active');
      if (closed >= 0) { $('.split-error').textContent = `Sổ ${parts[closed].label} chưa có số dư đầu, chưa ghi phiếu được.`; return; }
      const reference = $('.split-reference').value.trim() || null;
      const used = await usedElsewhere(reference, date);
      // Sổ trong lần chia đã có phiếu chưa hủy cùng tham chiếu và cùng số tiền (Bảng thu của tháng): phần đó mặc định không ghi,
      // người bấm "Vẫn ghi" mới ghi (review #675 lần 2: lần chia trước bị mất trạng thái rồi nhập lại).
      // Có tham chiếu: cùng tham chiếu và số tiền. Không tham chiếu: cùng số tiền, ngày cách không quá 3 ngày (như dán nhiều phiếu).
      const near = row => row.date && Math.abs(Date.parse(`${row.date}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) <= 3 * 86400000;
      const same = part => used.rows.find(row => String(row.customer_id) === String(part.customerId) && String(row.amount_vnd) === part.amountVnd.toString()
        && (reference || near(row)));
      review = { id: crypto.randomUUID(), date, method: $('.split-method').value, reference, warn: used.warn, totalVnd: plan.totalVnd, ask: false, started: false,
        parts: plan.parts.map((part, index) => {
          const dup = same(part);
          return { customerId: part.customerId, label: parts[index].label, amountVnd: part.amountVnd, version: ledgers[index].version,
            beforeVnd: ledgers[index].total_outstanding_vnd, key: crypto.randomUUID(), status: 'new',
            ...(dup ? { dup: { pid: dup.pid ?? (dup.source === 'sheet' ? 'dòng thu sổ gốc' : null), date: dup.date ?? null, by: reference ? 'reference' : 'amount' }, skip: true } : {}) };
        }) };
    } catch (error) { $('.split-error').textContent = CongNoNet.messageOf(error); return; }
    finally { button.disabled = false; }
    paintReview();
    showStep('review');
    $('.entry-sum').focus();
  }
  // Tham chiếu đã có ở phiếu web khác trong tháng của ngày trả (Bảng thu gom mọi sổ): chỉ cảnh báo, không chặn — cùng một lần
  // chuyển ghi lại là nhầm, nhưng hai lần chuyển cùng chữ "CK" là thường. Không đọc được Bảng thu thì nói rõ là chưa kiểm.
  async function usedElsewhere(reference, date) {
    const none = { warn: '', rows: [] };
    const key = reference ? F.fold(F.receiptNote(reference).text) : '';
    if (reference && !key) return none;
    // Không tham chiếu thì so theo số tiền và ngày ±3: đọc cả tháng liền kề khi ngày trả nằm sát đầu hay cuối tháng.
    const shift = days => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 7);
    const months = reference ? [date.slice(0, 7)] : [...new Set([shift(-3), date.slice(0, 7), shift(3)])].filter(month => month <= ctx.todayIso().slice(0, 7));
    let books;
    try { books = await Promise.all(months.map(month => CongNoNet.fetchJson(`/api/v7/receipt-book?month=${month}-01`, { what: 'phiếu thu trong tháng' }))); }
    catch { return { warn: reference ? 'Chưa kiểm được tham chiếu này ở sổ khác (không đọc được Bảng thu).' : 'Chưa kiểm được phiếu trùng ở các sổ (không đọc được Bảng thu).', rows: [] }; }
    const all = books.flatMap(book => [...(book?.days ?? []).flatMap(day => day.rows ?? []), ...(book?.undated ?? [])]);
    // Không tham chiếu: so cả dòng thu sổ gốc (Sheet) lẫn phiếu web. Có tham chiếu: chỉ phiếu web (dòng sổ gốc không có tham chiếu web).
    if (!reference) return { warn: '', rows: all };
    const rows = all.filter(row => row.source === 'web' && F.fold(row.note ?? '') === key);
    if (!rows.length) return none;
    // Chữ thường (không HTML): trang thoát khi vẽ, kể cả khi lần chia dở khôi phục từ localStorage.
    const one = row => `sổ ${row.name} (${row.pid ?? ''}, ${F.full(row.amount_vnd)}${row.date ? `, ngày ${dateText(row.date)}` : ''})`;
    return { rows, warn: `Tham chiếu này đã có ở ${rows.slice(0, 3).map(one).join('; ')}${rows.length > 3 ? ` và ${rows.length - 3} phiếu khác` : ''}. Kiểm lại có phải cùng một lần chuyển đã ghi rồi không.` };
  }
  const STATUS = { saved: 'Đã ghi', new: '', error: 'Không ghi được', unknown: 'Chưa rõ đã lưu', stale: 'Sổ vừa thay đổi', waiting: 'Chưa ghi' };
  // Phần xong: đã ghi, hoặc người để "không ghi" vì sổ đó đã có phiếu cùng tham chiếu và số tiền.
  const done = part => part.status === 'saved' || Boolean(part.skip);
  function paintReview() {
    const writing = review.parts.filter(part => !part.skip);
    const total = writing.reduce((sum, part) => sum + part.amountVnd, 0n);
    const count = writing.length;
    const lines = review.parts.map((part, index) => {
      const plan = model.planReceiptPreview(part.beforeVnd, part.amountVnd.toString());
      const status = part.skip && part.status !== 'saved' ? ' <b class="split-status split-st-skip">Không ghi</b>'
        : Object.hasOwn(STATUS, part.status) && STATUS[part.status] ? ` <b class="split-status split-st-${escape(part.status)}">${escape(STATUS[part.status])}${part.pid ? ` ${escape(part.pid)}` : ''}</b>` : '';
      const dup = part.dup && part.status !== 'saved'
        ? `<label class="paste-flag"><input type="checkbox" class="split-dup" data-index="${index}"${part.skip ? '' : ' checked'}${part.status === 'unknown' ? ' disabled' : ''}> Vẫn ghi: sổ này đã có ${escape(part.dup.pid ?? 'phiếu')} ${part.dup.by === 'amount' ? 'cùng số tiền, ngày gần nhau' : 'cùng tham chiếu và số tiền'}${part.dup.date ? `, ngày ${escape(dateText(part.dup.date))}` : ''}</label>` : '';
      const amount = step === 'result' && fixable(part)
        ? `<input class="split-fix receipt-amount" data-index="${index}" aria-label="Số tiền cho sổ ${escape(part.label)}" inputmode="numeric" autocomplete="off" value="${escape(part.fixText ?? money(part.amountVnd))}"> đ`
        : `${money(part.amountVnd)} đ`;
      return `<li><strong>${escape(part.label)}</strong>: ${amount} · còn nợ ${money(plan.beforeVnd)} → <b>${money(plan.afterVnd)}</b> đ`
        + (plan.creditVnd > 0n ? ` (khách dư ${money(plan.creditVnd)} đ)` : '') + status
        + (part.message ? `<small class="cell-error">${escape(part.message)}</small>` : '') + dup + '</li>';
    }).join('');
    const left = review.parts.filter(part => !done(part)).length;
    const unknown = review.parts.some(part => part.status === 'unknown');
    const actions = step === 'result' && left && review.ask
      ? `<div class="lock-ask split-ask" role="group" aria-label="Đóng khi còn phiếu chưa ghi"><span>Còn ${left} phiếu chưa ghi. Đóng thì giữ nguyên: bấm lại "Chia cho nhiều sổ…" để ghi tiếp.</span>`
        + '<button type="button" class="split-stop">Đóng, ghi sau</button><button type="button" class="split-stay">Ở lại</button>'
        + (unknown ? '' : `<button type="button" class="split-drop">Bỏ ${left} phiếu chưa ghi</button>`) + '</div>'
      : step === 'result' && left
      ? `<div class="entry-actions"><button type="button" class="split-close">Đóng</button><button type="button" class="split-save receipt-save">Ghi tiếp ${left} phiếu</button></div>`
      : step === 'result' ? '<div class="entry-actions"><button type="button" class="split-close">Đóng</button></div>'
        : `<div class="entry-actions"><button type="button" class="split-back">Sửa lại</button><button type="button" class="split-save receipt-save">Ghi ${count} phiếu</button></div>`;
    $('.split-review').innerHTML = `<p class="entry-sum" tabindex="-1">Ghi <b>${count} phiếu</b>, tổng <b>${escape(money(total))} đ</b> · ${escape(review.method)} · ngày ${escape(dateText(review.date))}, nằm ở tháng ${escape(monthLabel(String(review.date).slice(0, 7)))}.</p>`
      + `<ul class="split-lines">${lines}</ul>`
      + (review.reference ? `<p>Tham chiếu (cả ${count} phiếu): ${escape(review.reference)}</p>` : '')
      + (review.warn ? `<p class="entry-note">${escape(review.warn)}</p>` : '')
      + (review.reference ? '' : '<p class="entry-note">Chưa có tham chiếu. Nên ghi mã giao dịch ngân hàng cho lần chia nhiều sổ: sau này đối chiếu và nhận ra ghi trùng dễ hơn.</p>')
      + (step === 'result' && left ? `<p class="entry-note">Còn ${left} phiếu chưa ghi. Bấm Ghi tiếp: phiếu đã lưu không bị ghi lại.${review.parts.some(fixable) ? ' Phiếu bị từ chối hay chưa gửi sửa được số tiền; tổng các phần vẫn phải bằng tổng chuyển.' : ''}</p><p class="cell-error split-fix-error" role="alert"></p>` : '')
      + '<p class="entry-hint">Mỗi sổ một phiếu riêng, trừ nợ cũ trước ở sổ đó.</p>' + actions;
  }

  // Một lệnh ghi phiếu cho một sổ, bằng khóa đã đặt lúc xem lại (gửi lại không thành hai phiếu).
  async function post(part) {
    const body = { customer_id: part.customerId, expected_version: part.version, idempotency_key: part.key, date: review.date,
      method: review.method, amount_vnd: part.amountVnd.toString(), ...(review.reference ? { reference: review.reference } : {}) };
    let response, result;
    try {
      response = await fetch('/api/v7/receipts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      result = await response.json();
    } catch { return { status: 'unknown' }; }
    if (response.ok) return { status: 'saved', pid: result.pid ?? null };
    if (result?.error === 'STALE_LEDGER') return { status: 'stale' };
    if (result?.error === 'RESULT_UNKNOWN') return { status: 'unknown' };
    return { status: 'error', message: result?.message || 'Không ghi được phiếu.' };
  }
  // Phần sửa được ở bước kết quả: bị từ chối dứt khoát hay chưa gửi. Phần "chưa rõ đã lưu" thì không: phải gửi lại đúng lệnh cũ.
  const fixable = part => part.status === 'error' || part.status === 'waiting';
  // Số tiền sửa ở bước kết quả: tổng mọi phần (cả phần đã ghi) phải bằng tổng chuyển. Phần đổi số nhận khóa mới (lệnh khác,
  // phiếu khác); phần giữ số giữ khóa cũ. Trả câu lỗi, hoặc '' khi hợp lệ.
  function applyFixes() {
    const next = review.parts.map(part => {
      if (!fixable(part) || part.fixText == null) return part.amountVnd;
      try { const value = model.parseVnd(part.fixText); return value > 0n ? value : null; } catch { return null; }
    });
    const bad = next.findIndex(value => value === null);
    if (bad >= 0) return `Số tiền cho sổ ${review.parts[bad].label} không đọc được. ${model.MONEY_INPUT_HELP}`;
    const sum = next.reduce((total, value) => total + value, 0n);
    if (sum !== review.totalVnd) return `Tổng các phần ${money(sum)} đ khác tổng chuyển ${money(review.totalVnd)} đ.`;
    review.parts.forEach((part, index) => {
      if (next[index] !== part.amountVnd) Object.assign(part, { amountVnd: next[index], key: crypto.randomUUID(), status: 'waiting', message: '' });
      delete part.fixText;
    });
    return '';
  }
  async function save() {
    if (saving || !review) return;
    if (step === 'result') {
      readFixes();
      const problem = applyFixes();
      if (problem) { $('.split-fix-error').textContent = problem; return; }
    }
    if (api.hasPending()) { showNotice('Còn thao tác khác chưa rõ kết quả. Xong việc đó (nút Thử lại ở đầu sổ) rồi ghi.'); return; }
    if (!review.parts.some(part => !done(part))) return;
    const error = text => { const box = $('.split-fix-error') ?? $('.split-review .entry-hint'); if (box) box.textContent = text; showNotice(text); };
    if (!held) { error('Khung chia nhiều sổ đang mở ở tab khác. Đóng ở tab đó rồi mở lại ở đây.'); return; }
    // Bản lưu trên máy là của lần chia khác (lần chia dở trước đó, hay bản đã đổi ở nơi khác): không ghi chồng, khóa của lần kia sẽ mất.
    const other = stored();
    if (other && other.id !== review.id) {
      error(review.started ? 'Bản lưu lần chia đã đổi ở nơi khác. Đóng khung rồi mở lại "Chia cho nhiều sổ…" để xem bản đang lưu.'
        : 'Còn một lần chia nhiều sổ dở chưa xong. Đóng khung, mở lại "Chia cho nhiều sổ…" để ghi tiếp hay bỏ lần đó trước.');
      return;
    }
    saving = true;
    review.started = true;
    for (const button of drawer.querySelectorAll('.split-review button')) button.disabled = true;
    try {
      for (const part of review.parts) {
        if (done(part)) continue;
        // Trước khi gửi: lưu phần này là "chưa rõ" cùng khóa của nó, để trang tải lại giữa chừng vẫn gửi lại đúng lệnh này. Bản lưu đã
        // là của lần chia khác thì dừng, không gửi.
        const before = part.status;
        part.status = 'unknown';
        const kept = persist();
        part.status = before;
        if (!kept) { part.message = 'Bản lưu lần chia đã đổi ở nơi khác. Đóng khung rồi mở lại để xem bản đang lưu.'; break; }
        let outcome = await post(part);
        // Sổ đổi từ lúc xem lại (người khác vừa ghi): đọc phiên bản mới rồi gửi lại một lần cùng khóa. Số tiền phiếu không đổi;
        // phần trừ nợ do server tính theo sổ lúc ghi.
        if (outcome.status === 'stale') {
          try { part.version = (await api.readOther(part.customerId)).version; outcome = await post(part); } catch { outcome = { status: 'unknown' }; }
        }
        Object.assign(part, { status: outcome.status, pid: outcome.pid ?? part.pid ?? null, message: outcome.message ?? '' });
        if (outcome.status !== 'saved') {
          if (outcome.status === 'unknown') part.message = 'Mất kết nối khi ghi. Bấm Ghi tiếp: phiếu không bị ghi hai lần.';
          for (const rest of review.parts) if (rest.status === 'new') rest.status = 'waiting';
          break;
        }
      }
    } finally { saving = false; persist(); }
    step = 'result';
    const saved = review.parts.filter(part => part.status === 'saved');
    if (saved.some(part => String(part.customerId) === String(customerId))) await api.read().catch(() => showNotice('Đã ghi; không tải được sổ mới. Tải lại trang để kiểm tra.'));
    if (review.parts.every(done)) {
      persist();   // xong hết: xóa bản lưu nếu là của lần chia này
      drawer.hidden = true;
      release();
      showNotice(`Đã ghi ${saved.length} phiếu, tổng ${money(saved.reduce((sum, part) => sum + part.amountVnd, 0n))} đ: `
        + saved.map(part => `${part.label} ${part.pid ?? ''} ${money(part.amountVnd)} đ`.replace(/\s+/g, ' ')).join('; ') + '.');
      review = null; step = 'form';
      root.querySelector('.entry-open')?.focus({ preventScroll: true });
      return;
    }
    paintReview();
    $('.entry-sum').focus();
  }

  if (drawer) {
    drawer.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.matches('.split-close')) {
        // Còn phiếu chưa ghi (bị từ chối, chưa gửi, chưa rõ đã lưu): hỏi trước, không bỏ lần chia dở. Bỏ rồi mở lại với khóa mới
        // sẽ ghi lần hai các sổ đã lưu.
        if (step === 'result' && review && !review.parts.every(done)) { readFixes(); review.ask = true; paintReview(); $('.split-stay').focus(); return; }
        if (step === 'result') { review = null; step = 'form'; }
        close();
      }
      else if (button.matches('.split-stop')) { readFixes(); review.ask = false; paintReview(); close(); }
      else if (button.matches('.split-stay')) { review.ask = false; paintReview(); $('.split-save').focus(); }
      else if (button.matches('.split-drop')) {
        // Chỉ khi không còn phiếu chưa rõ: phần bị từ chối hay chưa gửi chưa ghi gì ở sổ, bỏ không mất phiếu nào.
        if (review.parts.some(part => part.status === 'unknown')) return;
        const saved = review.parts.filter(part => part.status === 'saved');
        showNotice(`Đã bỏ phần chưa ghi của lần chia. Đã ghi ${saved.length} phiếu: ` + (saved.map(part => `${part.label} ${part.pid ?? ''}`.trim()).join('; ') || 'không có') + '.');
        if (stored()?.id === review.id) forget();
        review = null; step = 'form'; close();
      }
      else if (button.matches('.split-today')) { $('.split-date').value = dateText(ctx.todayIso()); $('.split-total').focus(); }
      else if (button.matches('.split-add')) { readParts(); picking = true; paintParts(); $('.split-search').focus(); await loadBooks(); }
      else if (button.matches('.split-option')) {
        readParts();
        const book = books.find(item => String(item.customerId) === button.dataset.customer);
        if (book) parts.push({ customerId: book.customerId, label: book.label, amountText: '' });
        picking = false;
        paintParts();
        drawer.querySelector(`.split-amount[data-index="${parts.length - 1}"]`)?.focus();
      }
      else if (button.matches('.split-remove')) { readParts(); parts.splice(Number(button.dataset.index), 1); paintParts(); $('.split-add').focus(); }
      else if (button.matches('.split-next')) await next();
      else if (button.matches('.split-back')) { review = null; showStep('form'); $('.split-total').focus(); }
      else if (button.matches('.split-save')) await save();
    });
    drawer.addEventListener('input', event => {
      if (event.target.matches('.split-search')) { paintOptions(); return; }
      if (event.target.matches('.split-fix')) { readFixes(); $('.split-fix-error').textContent = ''; return; }
      if (event.target.matches('.split-dup')) {
        const part = review.parts[Number(event.target.dataset.index)];
        part.skip = !event.target.checked;
        readFixes();
        paintReview();
        drawer.querySelector(`.split-dup[data-index="${event.target.dataset.index}"]`)?.focus();
        persist();
        return;
      }
      if (event.target.matches('.split-amount')) { readParts(); event.target.closest('.split-row').querySelector('.split-part-error').textContent = ''; }
      if (event.target.matches('.split-total')) $('.split-total-error').textContent = '';
      if (event.target.matches('.split-date')) $('.split-date-error').textContent = '';
      if (event.target.matches('.split-amount,.split-total')) { $('.split-error').textContent = ''; paintProgress(); }
    });
    // Rời ô tiền: số đọc được thì ghi lại có nhóm nghìn như khung Ghi phiếu thu.
    drawer.addEventListener('focusout', event => {
      if (!event.target.matches('.split-amount,.split-total')) return;
      const shown = model.readMoneyInput(event.target.value);
      if (shown) { event.target.value = shown; readParts(); }
    });
    drawer.addEventListener('keydown', async event => {
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (picking) { picking = false; readParts(); paintParts(); $('.split-add').focus(); }
        else if (step === 'review') { review = null; showStep('form'); $('.split-total').focus(); }
        else close();
        return;
      }
      if (event.key !== 'Enter' || step !== 'form') return;
      if (event.target.matches('.split-search')) { event.preventDefault(); $('.split-option')?.click(); return; }
      if (event.target.matches('.split-date')) { event.preventDefault(); $('.split-total').focus(); return; }
      if (event.target.matches('.split-total,.split-reference,.split-amount')) { event.preventDefault(); await next(); }
    });
  }
  Object.assign(ctx, { openSplit });
};
;
/* Sổ khách V7 bản live — Ghi phiếu thu tay (SO-GON-04, specs/v7-so-khach-ux-dot-2.md L2). Một nút "Ghi phiếu thu" ở đầu sổ
 * mở khung bên phải, cùng mẫu ngăn phụ phí: khung nằm ngoài #app nên vẽ lại sổ không mất chữ đang gõ. Enter ở ô Số tiền (hoặc
 * nút Xem lại) hiện bước xem lại, chưa gửi lệnh; nút Ghi phiếu mới gửi đúng một lệnh. Ghi xong: tháng của phiếu hiện chi tiết,
 * dòng phiếu tô 3 giây, băng kết quả ghi phần trừ nợ theo sổ vừa tải và nút "Hủy phiếu vừa ghi" (H3: mở dòng hủy phiếu có lý do
 * điền sẵn, người dùng tự bấm Hủy phiếu). Hình thức CẤN TRỪ đi hộp xác nhận của so-khach-v7-offset-ui.js. Tiền tính ở model
 * (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).entry = ctx => {
  'use strict';
  const { root, model, api, live, customerId, escape, fmt, dateText, monthKey, monthLabel, methods, moneyText,
    referenceFields, showNotice, submit } = ctx;
  // Khóa nháp ảnh chứng từ của khung (so-khach-v7-images-ui.js giữ ảnh theo khóa này tới khi phiếu ghi xong).
  const KEY = 'phieu-moi';
  const VOID_REASON = 'Ghi nhầm, hủy ngay sau khi ghi';
  let step = 'form';     // 'form' | 'review' | 'paste'
  let review = null;     // { date, method, amount, reference } đã kiểm, chờ bấm Ghi phiếu
  let saving = false;
  let lastSaved = null;  // { pid, date, amount, duplicate, imageText, allocations, untilBook } cho băng kết quả
  let highlightPid = null;
  const drawer = typeof document.createElement === 'function' ? document.createElement('aside') : null;
  if (drawer) {
    drawer.className = 'entry-drawer';
    drawer.hidden = true;
    drawer.setAttribute('aria-label', 'Ghi phiếu thu');
    document.body.append(drawer);
  }
  const $ = selector => drawer.querySelector(selector);
  const isOpen = () => Boolean(drawer && !drawer.hidden);
  const active = () => ctx.snapshot?.status === 'active';
  // Khung đang mở thì tạm dừng tự cập nhật, để số trước → sau ở bước xem lại không đổi dưới tay.
  ctx.busyChecks.push(isOpen);

  const formHtml = () => `<header><h2>Ghi phiếu thu<small class="entry-customer"></small></h2><button type="button" class="entry-close">Đóng</button></header>
    <div class="entry-body"><div class="entry-form">
      <p class="entry-note entry-from" hidden></p>
      <label class="entry-field"><span>Ngày trả</span><span class="entry-date"><input class="receipt-date" aria-label="Ngày trả" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off"><button type="button" class="entry-today">Hôm nay</button></span></label>
      <span class="cell-error receipt-date-error" role="status"></span>
      <label class="entry-unknown"><input type="checkbox" class="receipt-unknown"> Không rõ ngày trả</label>
      <label class="entry-field entry-month" hidden><span>Tháng khách trả</span><select class="receipt-month" aria-label="Tháng khách trả"></select></label>
      <span class="entry-symbolic-hint" role="status"></span>
      <span class="cell-error receipt-month-error" role="status"></span>
      <label class="entry-field"><span>Hình thức</span><select class="receipt-method" aria-label="Hình thức">${methods.map(method => `<option>${escape(method)}</option>`).join('')}</select></label>
      <div class="offset-slot"></div>
      <label class="entry-field"><span>Số tiền (VND)</span><input class="receipt-amount" aria-label="Số tiền trả" inputmode="numeric" autocomplete="off"></label>
      <span class="entry-amount-hint" role="status"></span>
      <span class="cell-error receipt-amount-error" role="status"></span>
      <label class="entry-field"><span>Tham chiếu</span><input class="receipt-reference" aria-label="Tham chiếu" maxlength="500" placeholder="Tùy chọn" autocomplete="off"></label>
      <div class="entry-images"></div>
      <div class="entry-more"><button type="button" class="entry-split">Chia cho nhiều sổ…</button><button type="button" class="entry-paste-open">Dán nhiều phiếu…</button></div>
      <div class="entry-actions"><button type="button" class="entry-next">Xem lại</button></div>
    </div><div class="entry-review" role="region" aria-label="Xem lại phiếu thu trước khi ghi" hidden></div>
    <div class="entry-paste" role="region" aria-label="Dán nhiều phiếu thu" hidden>
      <p class="entry-hint">Chép từ Sheet các cột theo thứ tự <b>Ngày trả · Số tiền · Hình thức · Tham chiếu</b> (Hình thức để trống là THU TIỀN; hai cột sau không bắt buộc), rồi dán vào ô dưới. Mỗi dòng một phiếu của sổ này.</p>
      <textarea class="paste-receipts" aria-label="Bảng phiếu thu dán vào" rows="6" spellcheck="false"></textarea>
      <div class="paste-preview" role="status"></div>
      <p class="cell-error paste-error" role="alert"></p>
      <div class="entry-actions"><button type="button" class="paste-back">Quay lại</button><button type="button" class="paste-save" disabled>Ghi phiếu</button></div>
    </div></div>`;
  const paintImages = () => { if (drawer?.firstChild) $('.entry-images').innerHTML = ctx.imageEntryBox?.(KEY) ?? ''; };
  function showStep(next) {
    step = next;
    $('.entry-form').hidden = next !== 'form';
    $('.entry-review').hidden = next !== 'review';
    $('.entry-paste').hidden = next !== 'paste';
  }

  // PHIEU-WEB-01 mục 3: dán nhiều phiếu vào sổ này. Đọc bảng ở model (parseReceiptPaste), xem trước từng dòng và tổng còn nợ
  // trước → sau; còn dòng lỗi thì không ghi. Ghi bằng chuỗi lệnh của sổ (api.submitSeries, như dán cột giá): mỗi phiếu một lệnh
  // record_receipt, lệnh sau dùng phiên bản lệnh trước; lỗi thì dừng, các dòng chưa ghi ở lại trong ô; mất mạng thì Thử lại ở
  // khung (hay ở đầu sổ) gửi lại đúng lệnh đó (không ghi hai lần).
  let pasteBusy = false;
  // Xác nhận theo số dòng của bảng đang dán: số nghi nhầm đơn vị đã kiểm (`pasteOk`), dòng có thể đã ghi mà người vẫn muốn ghi
  // (`pasteDup`). Dán lại hay sửa ô thì xóa, hỏi lại từ đầu.
  const pasteOk = new Set(), pasteDup = new Set();
  function pastePlan() {
    const plan = model.parseReceiptPaste($('.paste-receipts').value, ctx.todayIso(), { receipts: ctx.snapshot?.receipts ?? [] });
    // Dòng có thể đã ghi: mặc định không ghi (người bấm "Vẫn ghi" mới ghi). Số nghi nhầm đơn vị: phải bấm "Đúng số này".
    plan.send = plan.rows.filter(row => !row.duplicate || pasteDup.has(row.line));
    plan.unchecked = plan.send.filter(row => row.doubt && !pasteOk.has(row.line));
    return plan;
  }
  function pasteRow(row) {
    const marks = [
      row.duplicate ? `<label class="paste-flag"><input type="checkbox" class="paste-dup" data-line="${row.line}"${pasteDup.has(row.line) ? ' checked' : ''}> Vẫn ghi: ${row.duplicate.line
        ? `giống dòng ${row.duplicate.line} trong bảng này (cùng số tiền, tham chiếu, ngày gần nhau)`
        : `có thể đã ghi rồi (${escape(row.duplicate.pid ?? 'phiếu')} cùng số tiền, ngày ${escape(dateText(row.duplicate.date))})`}</label>` : '',
      row.doubt && (!row.duplicate || pasteDup.has(row.line)) ? `<label class="paste-flag"><input type="checkbox" class="paste-ok" data-line="${row.line}"${pasteOk.has(row.line) ? ' checked' : ''}> Đúng số này. ${escape(row.doubtText)}</label>` : '',
    ].filter(Boolean).join('');
    const skipped = row.duplicate && !pasteDup.has(row.line);
    // Ngày bằng chữ cạnh ngày số (review #676 lần 2): bảng ghi tháng/ngày mà cả hai phần ≤ 12 máy không nhận ra, người nhìn chữ thì thấy.
    const day = `${Number(row.date.slice(8))} tháng ${Number(row.date.slice(5, 7))}`;
    return `<li${skipped ? ' class="paste-skip"' : ''}>Dòng ${row.line}: ${escape(dateText(row.date))} <span class="paste-day">(${day})</span>${row.maybeSwapped ? ' <b class="paste-date-mark">(kiểm ngày/tháng)</b>' : ''} · <b>${fmt(row.amountVnd.toString())} đ</b> · ${escape(row.method)}${row.reference ? ` · ${escape(row.reference)}` : ''}${skipped ? ' · <b>không ghi</b>' : ''}${marks}</li>`;
  }
  function paintPaste() {
    const plan = pastePlan(), box = $('.paste-preview'), save = $('.paste-save');
    $('.paste-error').textContent = '';
    if (!$('.paste-receipts').value.trim()) { box.innerHTML = ''; save.disabled = true; save.textContent = 'Ghi phiếu'; return; }
    const total = plan.send.reduce((sum, row) => sum + row.amountVnd, 0n);
    const money = model.planReceiptPreview(ctx.snapshot.total_outstanding_vnd, total.toString());
    // Cảnh báo ngày chỉ hiện khi bảng có dấu hiệu tháng/ngày; không có thì bỏ dấu "(kiểm ngày/tháng)" ở từng dòng cho đỡ rối.
    const swapped = plan.warnings.some(text => text.includes('tháng/ngày'));
    for (const row of plan.rows) row.maybeSwapped &&= swapped;
    box.innerHTML = (plan.errors.length ? `<ul class="paste-errors">${plan.errors.map(text => `<li>${escape(text)}</li>`).join('')}</ul><p class="entry-note">Sửa các dòng lỗi trên Sheet rồi chép, dán lại. Còn dòng lỗi thì chưa ghi phiếu nào.</p>` : '')
      + plan.warnings.map(text => `<p class="entry-note paste-warn">${escape(text)}</p>`).join('')
      + (plan.rows.length ? `<p class="paste-sum">${plan.send.length} phiếu, tổng <b>${fmt(total.toString())} đ</b>. Tổng còn nợ: ${model.formatVnd(money.beforeVnd)} đ → <b>${model.formatVnd(money.afterVnd)} đ</b>.</p><ol class="paste-rows">${plan.rows.map(pasteRow).join('')}</ol>` : '')
      + (plan.unchecked.length ? `<p class="entry-note">Bấm "Đúng số này" ở dòng ${plan.unchecked.map(row => row.line).join(', ')} rồi mới ghi được.`
        + (plan.unchecked.length > 1 ? ' <button type="button" class="paste-ok-all">Đúng cả bảng</button>' : '') + '</p>' : '');
    // Khóa bản xem trước: lúc bấm Ghi, danh sách và sổ phải đúng như bản người đang nhìn (review #676 lần 2).
    pasteShown = { sig: pasteSig(plan), version: ctx.snapshot?.version ?? null };
    save.disabled = Boolean(plan.errors.length) || !plan.send.length || Boolean(plan.unchecked.length) || pasteBusy;
    save.textContent = plan.send.length ? `Ghi ${plan.send.length} phiếu` : 'Ghi phiếu';
  }
  let pasteShown = null;
  const pasteSig = plan => JSON.stringify(plan.send.map(row => [row.line, row.date, row.method, row.amountVnd.toString(), row.reference]));
  async function savePaste() {
    if (pasteBusy) return;
    const plan = pastePlan();
    if (plan.errors.length || !plan.send.length || plan.unchecked.length) return;
    if (!pasteShown || pasteShown.sig !== pasteSig(plan) || pasteShown.version !== (ctx.snapshot?.version ?? null)) {
      // Sổ hay bảng đổi sau bản xem trước: không ghi theo danh sách khác cái người đã đọc. Vẽ lại bản xem trước, người bấm lại.
      paintPaste();
      $('.paste-error').textContent = 'Sổ vừa thay đổi sau bản xem trước. Xem lại danh sách và số trước → sau rồi bấm Ghi lần nữa.';
      return;
    }
    if (api.hasPending()) { $('.paste-error').textContent = 'Còn thao tác khác chưa xong hoặc chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi bấm Ghi.'; return; }
    const lines = $('.paste-receipts').value.replace(/\r\n?/g, '\n').split('\n');
    pasteBusy = true;
    $('.paste-save').disabled = true;
    let outcome;
    try {
      outcome = await api.submitSeries('receipt', plan.send.map(row => ({ date: row.date, method: row.method, amount_vnd: row.amountVnd.toString(),
        ...(row.reference ? { reference: row.reference } : {}) })), 'phiếu');
    } catch (error) { $('.paste-error').textContent = error.message; $('.paste-save').disabled = false; return; }
    finally { pasteBusy = false; }
    pasteOk.clear(); pasteDup.clear();
    settlePaste(outcome, plan.send, lines);
  }
  // Kết quả chuỗi ghi: xong thì đóng khung; bị từ chối thì để lại dòng chưa ghi; chưa rõ thì xóa ô dán (chuỗi còn giữ ở sổ) và
  // cho Thử lại ngay trong khung: gửi lại đúng lệnh chưa rõ rồi ghi nốt các dòng sau, không ghi hai lần.
  function settlePaste(outcome, rows, lines) {
    if (outcome?.status === 'saved') {
      $('.paste-receipts').value = '';
      paintPaste();
      showStep('form');
      drawer.hidden = true;
      ctx.showMonth(monthKey(rows[rows.length - 1].date));
      root.querySelector('.entry-open')?.focus({ preventScroll: true });
      return;
    }
    if (outcome?.status === 'stopped') {
      // Dòng đã ghi rời khỏi ô; dòng lỗi và các dòng sau ở lại để sửa rồi ghi tiếp (không ghi lại dòng đã lưu).
      const failed = rows[outcome.done];
      $('.paste-receipts').value = lines ? rows.slice(outcome.done).map(row => lines[row.line - 1]).join('\n') : '';
      paintPaste();
      $('.paste-error').textContent = `Đã ghi ${outcome.done}/${outcome.total} phiếu. Dòng ${failed.line} (${dateText(failed.date)}, ${fmt(failed.amountVnd.toString())} đ) không ghi được: ${String(outcome.result?.message || 'máy chủ từ chối').replace(/\.$/, '')}.${lines ? ' Các dòng chưa ghi còn trong ô.' : ' Dán lại từ dòng này.'}`;
      $('.paste-receipts').focus();
      return;
    }
    pasteRetry = rows;
    $('.paste-receipts').value = '';
    paintPaste();
    $('.paste-error').innerHTML = `Đã ghi ${outcome?.done ?? 0}/${rows.length} phiếu; phiếu tiếp theo chưa rõ đã lưu (mất kết nối). Bấm Thử lại: máy ghi nốt các dòng còn lại, không ghi hai lần. Đừng dán lại. <button type="button" class="paste-retry">Thử lại</button>`;
    $('.paste-retry').focus();
  }
  let pasteRetry = null;   // các dòng của chuỗi chưa rõ, để báo kết quả sau Thử lại
  async function retryPaste() {
    if (!pasteRetry || pasteBusy) return;
    const rows = pasteRetry;
    pasteBusy = true;
    $('.paste-retry').disabled = true;
    try { await api.retry(); } catch (error) {
      // Thử lại lỗi (lệnh khác đang chạy, mất mạng nữa): giữ nút Thử lại, chuỗi vẫn chưa rõ.
      $('.paste-error').innerHTML = `${escape(error.message)} Phiếu tiếp theo vẫn chưa rõ đã lưu. <button type="button" class="paste-retry">Thử lại</button>`;
      return;
    } finally { pasteBusy = false; }
    if (api.lastOutcome()?.status === 'unknown') {
      $('.paste-error').innerHTML = 'Vẫn chưa rõ phiếu đã lưu chưa (mất kết nối). Bấm Thử lại lần nữa: phiếu không bị ghi hai lần. <button type="button" class="paste-retry">Thử lại</button>';
      $('.paste-retry').focus();
      return;
    }
    pasteRetry = null;
    settlePaste(api.lastOutcome(), rows, null);
  }
  async function open() {
    if (!drawer || !active()) return;
    // Phiếu chưa rõ đã có kết quả ở đầu sổ trong lúc khung đóng: xử lý trước (đã lưu thì hiện băng kết quả, không mở khung trống
    // rồi xóa mất phiếu người dùng gõ tiếp).
    if (own && api.pendingKey() !== own.key && await resolveOwn()) return;
    if (!drawer.firstChild) drawer.innerHTML = formHtml();
    $('.entry-customer').textContent = live.customerName(customerId) ?? '';
    drawer.hidden = false;
    paintImages();
    showStep(step);
    (step === 'review' ? $('.entry-review .entry-sum') : step === 'paste' ? $('.paste-receipts')
      : $(`.${$('.receipt-date').value || $('.receipt-unknown').checked ? 'receipt-amount' : 'receipt-date'}`)).focus();
  }
  // SK-C2: sang bước xem lại thì tiêu điểm vào câu tóm tắt, không vào nút Ghi phiếu: Enter, Enter theo thói quen Sheet không
  // ghi tiền khi người gõ chưa đọc dòng trước → sau. Muốn ghi phải Tab tới Ghi phiếu (hay bấm), rồi Enter.
  const focusReview = () => $('.entry-sum')?.focus();
  // Số đã hiểu có nhóm nghìn hiện ngay dưới ô khi gõ (SK-N10); chưa đọc được thì để trống, lỗi chỉ báo khi bấm Xem lại.
  const paintAmountHint = () => {
    const shown = model.readMoneyInput($('.receipt-amount').value);
    $('.entry-amount-hint').textContent = shown ? `Hiểu là ${shown} đ` : '';
  };
  // "Không rõ ngày trả": ô ngày tắt, hiện ô chọn tháng (12 tháng tới tháng hiện tại, chưa chọn sẵn để không ghi nhầm tháng) và
  // câu ngày sẽ ghi. Bỏ chọn thì về ô ngày như cũ.
  function paintUnknown() {
    const unknown = $('.receipt-unknown').checked, select = $('.receipt-month');
    $('.receipt-date').disabled = unknown;
    $('.entry-today').disabled = unknown;
    $('.entry-month').hidden = !unknown;
    if (unknown) {   // dựng lại mỗi lần đánh dấu: trang mở qua nửa đêm ngày 1 vẫn có tháng mới (review #671)
      const today = ctx.todayIso();
      let n = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
      const months = Array.from({ length: 12 }, () => { const key = `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`; n -= 1; return key; });
      select.innerHTML = '<option value="">Chọn tháng…</option>' + months.map(key => `<option value="${key}">Tháng ${monthLabel(key)}</option>`).join('');
    }
    if (!unknown) select.value = '';
    $('.receipt-date-error').textContent = '';
    $('.receipt-month-error').textContent = '';
    paintSymbolicHint();
  }
  const paintSymbolicHint = () => {
    const month = $('.receipt-unknown').checked && $('.receipt-month').value;
    $('.entry-symbolic-hint').textContent = month ? `Ghi ngày ${dateText(CongNoFormat.symbolicDate(month, ctx.todayIso()))} (ngày tượng trưng).` : '';
  };
  function close() {
    if (!isOpen()) return;
    drawer.hidden = true;
    if (step === 'review' && !own) { review = null; showStep('form'); }   // phiếu chưa rõ: giữ bước xem lại của đúng phiếu đó
    root.querySelector('.entry-open')?.focus();
  }
  // Khung về trống cho phiếu sau; hình thức về THU TIỀN (sự kiện change để ô chọn sổ cấn trừ tự ẩn).
  function resetForm() {
    for (const box of drawer.querySelectorAll('.receipt-date,.receipt-amount,.receipt-reference')) box.value = '';
    for (const box of drawer.querySelectorAll('.cell-error,.entry-amount-hint')) box.textContent = '';
    $('.entry-from').hidden = true;
    $('.receipt-unknown').checked = false;
    paintUnknown();
    const method = $('.receipt-method');
    if (method.value !== methods[0]) { method.value = methods[0]; method.dispatchEvent(new Event('change', { bubbles: true })); }
    review = null;
    showStep('form');
  }
  function fieldError(field, text) {
    $(`.${field}-error`).textContent = text;
    $(`.${field}`).focus();
  }

  // Bước 1 → bước xem lại: kiểm ngày, số tiền; chưa gửi lệnh nào.
  async function next() {
    const form = $('.entry-form');
    for (const box of form.querySelectorAll('.cell-error')) box.textContent = '';
    const method = $('.receipt-method').value;
    // CẤN TRỪ: phần cấn trừ kiểm và mở hộp xác nhận của nó; "Ngoài sổ" thì đi tiếp như phiếu thường.
    if (method === 'CẤN TRỪ' && $('.receipt-unknown').checked) { fieldError('receipt-month', 'Cấn trừ cần ngày cụ thể. Bỏ chọn "Không rõ ngày trả" rồi gõ ngày.'); return; }
    if (method === 'CẤN TRỪ' && await ctx.startOffset(form)) return;
    let date, amount;
    const unknown = $('.receipt-unknown').checked;
    if (unknown) {
      // PHIEU-WEB-01: không rõ ngày trả thì ngày tượng trưng của tháng khách trả (cuối tháng, không sau hôm nay), cùng luật máy Sheet.
      if (!$('.receipt-month').value) { fieldError('receipt-month', 'Chọn tháng khách trả.'); return; }
      date = CongNoFormat.symbolicDate($('.receipt-month').value, ctx.todayIso());
    } else {
      if (!$('.receipt-date').value.trim()) { fieldError('receipt-date', 'Nhập ngày trả, hoặc chọn Không rõ ngày trả.'); return; }
      try { date = model.parseCellEdit('event_date', $('.receipt-date').value, null); }
      catch { fieldError('receipt-date', 'Ngày trả phải dạng dd/mm/yyyy.'); return; }
      if (date > ctx.todayIso()) { fieldError('receipt-date', 'Ngày trả không được sau hôm nay.'); return; }
    }
    if (!$('.receipt-amount').value.trim()) { fieldError('receipt-amount', 'Nhập số tiền khách trả.'); return; }
    try { amount = moneyText($('.receipt-amount').value); } catch { fieldError('receipt-amount', model.MONEY_INPUT_HELP); return; }
    if (amount === '0') { fieldError('receipt-amount', 'Số tiền phải lớn hơn 0.'); return; }
    const reference = referenceFields(form).reference ?? null;
    review = { date, method, amount, symbolic: unknown, reference: unknown ? CongNoFormat.symbolicReference(reference) : reference };
    paintReview();
    showStep('review');
    focusReview();
  }
  // Bước xem lại (H5): phiếu nằm ở tháng của ngày trả; tổng còn nợ trước → sau từ model; phân bổ từng tháng do server quyết định
  // nên chỉ hiện sau khi ghi.
  function paintReview() {
    const data = ctx.snapshot;
    const plan = model.planReceiptPreview(data.total_outstanding_vnd, review.amount);
    const key = monthKey(review.date);
    const images = drawer.querySelectorAll('.entry-images .image-thumb').length;
    // Phiếu nghi trùng (PHIEU-TRUNG-01): sổ đã có phiếu chưa hủy cùng số tiền, ngày cách ≤ 31 ngày. Tính lại mỗi lần vẽ (sổ đổi
    // dưới tay thì có thể có phiếu mới); "Vẫn ghi" gắn với đúng phiếu đã hiện, phiếu nghi trùng khác thì hỏi lại.
    const dup = model.nearReceipt(data.receipts ?? [], review.amount, review.date);
    review.dup = dup ? dup.pid ?? String(dup.id) : null;
    const dupNote = dup ? CongNoFormat.receiptNote(dup.reference, dup.date).label : '';
    $('.entry-review').innerHTML = `<p class="entry-sum" tabindex="-1">Ghi phiếu <b>${fmt(review.amount)} đ</b> · ${escape(review.method)} · ngày ${escape(dateText(review.date))}${review.symbolic ? ' (ngày tượng trưng)' : ''}, nằm ở tháng ${monthLabel(key)}.</p>`
      + (review.symbolic ? '<p class="entry-note">Không rõ ngày trả: ghi ngày cuối tháng (không sau hôm nay), tham chiếu có chữ "ngày tượng trưng". Biết ngày thật thì sửa ngày ở dòng phiếu.</p>' : '')
      + `<p>Tổng còn nợ: ${model.formatVnd(plan.beforeVnd)} đ → <b>${model.formatVnd(plan.afterVnd)} đ</b>.</p>`
      + (plan.creditVnd > 0n ? `<p class="entry-note">Sau phiếu này khách dư ${model.formatVnd(plan.creditVnd)} đ.</p>` : '')
      + (review.reference ? `<p>Tham chiếu: ${escape(review.reference)}</p>` : '')
      + (images ? `<p>Kèm ${images} ảnh chứng từ.</p>` : '')
      + (dup ? `<label class="paste-flag entry-dup"><input type="checkbox" class="entry-dup-ok"${review.dupOk === review.dup ? ' checked' : ''}> Vẫn ghi: có thể đã ghi rồi (${escape(review.dup)} cùng số tiền, ngày ${escape(dateText(dup.date))}${dup.method ? ` · ${escape(dup.method)}` : ''}${dupNote ? ` · ${escape(dupNote)}` : ''}). Chỉ bấm khi đây là một lần trả khác.</label>` : '')
      // Cùng luật hỏi lại số nghi nhầm đơn vị với dán nhiều phiếu (receiptDoubt): phải bấm "Đúng số này" mới ghi.
      + (model.receiptDoubt(review.amount) ? `<label class="paste-flag entry-doubt"><input type="checkbox" class="entry-doubt-ok"${review.doubtOk ? ' checked' : ''}> Đúng số này. ${escape(model.receiptDoubtText(review.amount))}</label>` : '')
      + '<p class="entry-hint">Phần trừ nợ từng tháng hiện ngay sau khi ghi.</p><p class="cell-error entry-error" role="alert"></p>'
      + '<div class="entry-actions"><button type="button" class="entry-back">Sửa lại</button><button type="button" class="receipt-save">Ghi phiếu</button></div>';
  }

  // Phiếu của khung này "chưa rõ đã lưu" (mất mạng khi ghi): giữ khóa lệnh và nội dung phiếu đó. Khung chỉ cho Thử lại đúng
  // lệnh này; phiếu sửa lại hay phiếu mới không gửi khi lệnh còn chờ (gửi thì sổ từ chối, Thử lại sẽ ghi phiếu cũ mà báo phiếu
  // mới). Lệnh đã có kết quả ở chỗ khác (Thử lại ở đầu sổ) thì không gửi lại (khóa mới là hai phiếu): đóng khung, báo kiểm danh sách.
  let own = null;   // { key, sent }
  let retrying = false;
  const ownWaiting = 'Phiếu vừa gửi chưa rõ đã lưu chưa. Bấm Thử lại (phiếu không bị ghi hai lần) trước khi sửa hay ghi phiếu khác. <button type="button" class="entry-retry">Thử lại</button>';
  // Phiếu chưa rõ đã có kết quả ở chỗ khác (Thử lại ở đầu sổ): hỏi đúng kết quả của khóa lệnh đó. Đã lưu thì như ghi xong (ảnh
  // nháp đính vào đúng phiếu đó, băng kết quả); bị từ chối thì nói rõ, giữ phiếu để xem lại rồi ghi lại. Không gửi lại tự động.
  async function resolveOwn() {
    // Lệnh khác đang chạy hay chưa rõ: chưa xử lý (đính ảnh nháp vào phiếu lúc này sẽ bị từ chối mà nháp đã xóa).
    if (api.hasPending()) { $('.entry-error').textContent = 'Đang có thao tác khác chưa xong. Chờ xong (hay bấm Thử lại ở đầu sổ) rồi bấm lại.'; return false; }
    const result = api.outcomeOf(own.key), sent = own.sent;
    own = null;
    if (result?.status === 'saved') { await done(sent, result.result); return true; }
    if (!result) {
      // Không còn biết kết quả: xóa phiếu khỏi khung để không gửi lại bằng một cú bấm (gửi lại là khóa mới, có thể thành hai phiếu).
      resetForm();
      $('.receipt-date-error').textContent = 'Chưa biết kết quả phiếu vừa gửi. Kiểm tra danh sách phiếu thu; chưa có thì nhập lại.';
      return false;
    }
    if (result.status === 'stale') paintReview();
    $('.entry-error').textContent = result.status === 'stale' ? 'Phiếu vừa gửi không ghi được vì sổ vừa thay đổi. Xem lại số rồi bấm Ghi phiếu.'
      : `Phiếu vừa gửi không ghi được: ${result.result?.message || 'server từ chối'}. Xem lại rồi bấm Ghi phiếu.`;
    return false;
  }
  async function save() {
    if (saving || !review) return;
    if (own) {
      if (api.pendingKey() !== own.key) await resolveOwn();
      else $('.entry-error').innerHTML = ownWaiting;
      return;
    }
    // Phiếu nghi trùng (PHIEU-TRUNG-01, cùng luật dán nhiều phiếu): phải bấm "Vẫn ghi" cho đúng phiếu đang hiện mới gửi.
    if (review.dup && review.dupOk !== review.dup) {
      $('.entry-error').textContent = `Sổ đã có ${review.dup} cùng số tiền trong vòng ${model.RECEIPT_DUPLICATE_DAYS} ngày. Kiểm lại; là lần trả khác thì bấm "Vẫn ghi" rồi mới ghi.`;
      $('.entry-dup-ok')?.focus();
      return;
    }
    // Số nghi nhầm đơn vị (receiptDoubt, cùng luật dán nhiều phiếu): phải bấm "Đúng số này" mới gửi. Xác nhận giữ trong phiếu đang
    // xem lại, sổ đổi rồi vẽ lại bước xem lại thì không phải bấm lại.
    if (model.receiptDoubt(review.amount) && !review.doubtOk) {
      $('.entry-error').textContent = 'Số tiền nằm ngoài khoảng thường gặp. Kiểm lại rồi bấm "Đúng số này" trước khi ghi.';
      $('.entry-doubt-ok')?.focus();
      return;
    }
    // Còn lệnh khác chưa rõ kết quả (hay chuỗi giá đang ghi): không gửi phiếu. Gửi thì sổ từ chối, mà khung này lại tưởng
    // phiếu là lệnh "chưa rõ" và Thử lại ở đây sẽ chạy tiếp lệnh kia rồi báo đã ghi phiếu.
    if (api.hasPending()) {
      $('.entry-error').textContent = 'Còn thao tác khác chưa xong hoặc chưa rõ đã lưu. Xong việc đó (nút Thử lại ở đầu sổ) rồi bấm Ghi phiếu.';
      return;
    }
    saving = true;
    const button = $('.receipt-save');
    button.disabled = true;
    const sent = review;
    try {
      const result = await submit('receipt', { date: sent.date, method: sent.method, amount_vnd: sent.amount,
        ...(sent.reference ? { reference: sent.reference } : {}) });
      await settle(sent, result);
    } finally {
      saving = false;
      if (button.isConnected) button.disabled = false;
    }
  }
  // Kết quả lệnh ghi: lưu được thì xong; ngày sau hôm nay về ô Ngày; sổ đổi thì xem lại số mới; mất mạng thì Thử lại cùng lệnh
  // (cùng khóa chống trùng, không ghi hai lần).
  async function settle(sent, result) {
    const outcome = api.lastOutcome();
    if (outcome?.status === 'saved') { await done(sent, outcome.result); return; }
    // Có kết quả dứt khoát mà không lưu (bị từ chối): phiếu này không còn "chưa rõ", lần Ghi phiếu sau là phiếu mới.
    if (outcome?.status !== 'unknown' && !api.hasPending()) own = null;
    result ??= outcome?.result;
    if (result?.error === 'FUTURE_RECEIPT_DATE') { review = null; showStep('form'); fieldError('receipt-date', result.message || 'Ngày trả không được sau hôm nay.'); return; }
    if (outcome?.status === 'stale') { paintReview(); $('.entry-error').textContent = 'Sổ vừa thay đổi. Xem lại số rồi bấm Ghi phiếu lần nữa.'; return; }
    const box = $('.entry-error');
    if (outcome?.status === 'unknown' || api.hasPending()) {
      const key = api.pendingKey();
      own = key ? { key, sent } : null;
      box.innerHTML = 'Chưa rõ phiếu đã lưu chưa (mất kết nối). Bấm Thử lại: phiếu không bị ghi hai lần. <button type="button" class="entry-retry">Thử lại</button>';
      return;
    }
    box.textContent = result?.message || 'Không ghi được phiếu. Thử lại.';
  }
  async function done(sent, result) {
    own = null;
    const pid = result?.pid ?? null;
    const imageText = pid ? await ctx.afterReceiptSaved?.(KEY, pid) ?? '' : '';
    resetForm();
    drawer.hidden = true;
    highlightPid = pid;
    lastSaved = { pid, date: sent.date, amount: sent.amount, duplicate: Boolean(result?.duplicate_reference), imageText,
      allocations: Array.isArray(result?.allocations) ? result.allocations : [], untilBook: true };
    showNotice('');   // băng kết quả thay câu "Đã lưu."
    ctx.showMonth(monthKey(sent.date));
    paintStrip();
    markJustSaved();
    root.querySelector('.entry-open')?.focus({ preventScroll: true });
  }
  // Dòng phiếu chỉ có sau khi sổ về. Tô một lần khi dòng xuất hiện.
  function markJustSaved() {
    if (!highlightPid || typeof root.querySelector !== 'function') return;
    const row = root.querySelector(`td.receipt[data-pid="${CSS.escape(highlightPid)}"][data-field="date"]`)?.closest('tr');
    if (!row) return;
    highlightPid = null;
    row.classList.add('just-saved');
    row.scrollIntoView({ block: 'center' });
    setTimeout(() => row.classList.remove('just-saved'), 3000);
  }

  // Băng kết quả ngay dưới đầu sổ: phần trừ nợ lấy từ phiếu trong sổ vừa tải (đúng số server); phiếu đã hủy thì băng tự tắt.
  function paintStrip() {
    root.querySelector('.saved-strip')?.remove();
    if (!lastSaved || typeof root.querySelector !== 'function') return;
    const receipt = (ctx.snapshot?.receipts ?? []).find(row => row.pid === lastSaved.pid);
    if (receipt?.voided_by_event != null) { lastSaved = null; return; }
    // Phiếu chưa có trong sổ: băng dùng phần trừ nợ của chính lệnh ghi. Sổ về rồi mà không thấy phiếu thì tắt băng.
    if (!receipt && !lastSaved.untilBook) { lastSaved = null; return; }
    if (receipt) lastSaved.untilBook = false;
    const lines = (receipt ? receipt.allocations ?? [] : lastSaved.allocations ?? []).filter(line => line.superseded_by_event == null);
    const debt = lines.filter(line => line.kind !== 'advance').map(line => `T${monthLabel(monthKey(line.month))} ${fmt(line.amount_vnd)}`);
    const advance = lines.filter(line => line.kind === 'advance').map(line => `ứng trước ${fmt(line.amount_vnd)}`);
    const text = [`Đã ghi phiếu${lastSaved.pid ? ` ${lastSaved.pid}` : ''}`, `${fmt(lastSaved.amount)} đ`, `ngày ${dateText(lastSaved.date)}`,
      ...(debt.length ? [`trừ nợ ${debt.join(' · ')}`] : []), ...advance].join(' · ')
      + (lastSaved.duplicate ? '. Tham chiếu trùng với phiếu khác trong sổ.' : '.') + (lastSaved.imageText ? ` ${lastSaved.imageText}` : '');
    root.querySelector('.book-bar')?.insertAdjacentHTML('afterend', `<div class="saved-strip" role="status"><span>${escape(text)}</span>`
      + (lastSaved.pid ? `<button type="button" class="saved-void" data-pid="${escape(lastSaved.pid)}">Hủy phiếu vừa ghi</button>` : '')
      + '<button type="button" class="saved-close">Đóng</button></div>');
  }
  // "Hủy phiếu vừa ghi" (H3): hộp hủy phiếu giữa màn (NUT-XOA-DONG-02, lý do bắt buộc) với lý do điền sẵn, sửa được.
  function voidJustSaved(pid) {
    const receipt = (ctx.snapshot?.receipts ?? []).find(row => row.pid === pid);
    if (!receipt) return;
    ctx.showMonth(monthKey(receipt.date));
    root.querySelector(`.row-more[data-more="receipt:${CSS.escape(pid)}"]`)?.scrollIntoView({ block: 'center' });
    ctx.askRows({ receipt: pid, reason: VOID_REASON }, { back: '.saved-void' });
  }

  root.addEventListener('click', event => {
    if (event.target.closest('.entry-open')) { open(); return; }
    if (event.target.closest('.saved-close')) { lastSaved = null; paintStrip(); return; }
    const undo = event.target.closest('.saved-void');
    if (undo) voidJustSaved(undo.dataset.pid);
  });
  if (drawer) {
    drawer.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.matches('.entry-close')) close();
      else if (button.matches('.entry-today')) { $('.receipt-date').value = dateText(ctx.todayIso()); $('.receipt-amount').focus(); }
      else if (button.matches('.entry-next')) await next();
      else if (button.matches('.entry-paste-open')) { showStep('paste'); paintPaste(); $('.paste-receipts').focus(); }
      else if (button.matches('.paste-back')) { showStep('form'); $('.entry-paste-open').focus(); }
      else if (button.matches('.paste-save')) await savePaste();
      else if (button.matches('.paste-ok-all')) { for (const row of pastePlan().unchecked) pasteOk.add(row.line); paintPaste(); $('.paste-save').focus(); }
      else if (button.matches('.paste-retry')) await retryPaste();
      else if (button.matches('.entry-split')) {
        // PHIEU-WEB-01 mục 2: một lần chuyển cho nhiều sổ mở khung riêng, mang theo chữ đang gõ; khung này về trống và đóng.
        // Phiếu chưa rõ đã lưu thì xử lý trước, như nút Sửa lại.
        if (own) { if (api.pendingKey() !== own.key) await resolveOwn(); else $('.entry-error').innerHTML = ownWaiting; return; }
        const seed = { date: $('.receipt-unknown').checked ? '' : $('.receipt-date').value.trim(), method: $('.receipt-method').value,
          amount: $('.receipt-amount').value.trim(), reference: $('.receipt-reference').value.trim() };
        resetForm();
        drawer.hidden = true;
        ctx.openSplit(seed);
      }
      else if (button.matches('.entry-back')) {
        // Phiếu chưa rõ: không cho sửa (sửa rồi Thử lại sẽ lẫn ảnh và số của hai phiếu); có kết quả rồi thì xử lý kết quả trước.
        if (own) { if (api.pendingKey() !== own.key) await resolveOwn(); else $('.entry-error').innerHTML = ownWaiting; return; }
        review = null; showStep('form'); $('.receipt-amount').focus();
      }
      else if (button.matches('.receipt-save')) await save();
      else if (button.matches('.entry-retry')) {
        // Lệnh đang chờ không còn là phiếu của khung (đã xong ở đầu sổ, hay là lệnh khác): không chạy lệnh đó từ đây.
        if (!own || retrying) return;
        if (api.pendingKey() !== own.key) { await resolveOwn(); return; }
        retrying = true;
        const sent = own.sent;
        for (const node of drawer.querySelectorAll('.entry-retry')) node.disabled = true;
        try { await api.retry(); await settle(sent, undefined); } finally { retrying = false; }
      }
    });
    drawer.addEventListener('keydown', async event => {
      // Giữ phím Enter không tự bấm Ghi phiếu khi vừa sang bước xem lại.
      if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
      if (event.key === 'Escape') {
        if (drawer.querySelector('.offset-picker')) return;   // Esc đóng danh sách chọn sổ trước (offset-ui)
        event.preventDefault();
        if (step === 'review' && own) {   // như nút Sửa lại: phiếu chưa rõ không về bước nhập
          if (api.pendingKey() !== own.key) await resolveOwn(); else $('.entry-error').innerHTML = ownWaiting;
          return;
        }
        if (step === 'review') { review = null; showStep('form'); $('.receipt-amount').focus(); }
        else if (step === 'paste') { showStep('form'); $('.entry-paste-open').focus(); }
        else close();
        return;
      }
      if (event.key !== 'Enter') return;
      if (event.target.matches('.receipt-date')) { event.preventDefault(); $('.receipt-amount').focus(); return; }
      if (event.target.matches('.receipt-amount,.receipt-reference')) { event.preventDefault(); await next(); }
    });
    drawer.addEventListener('input', event => {
      // Sửa ô thì lỗi cũ của ô đó tắt ngay (không đợi lần Xem lại sau); số tiền hiện số đã hiểu có nhóm nghìn.
      if (event.target.matches('.paste-receipts')) { pasteOk.clear(); pasteDup.clear(); paintPaste(); return; }
      if (event.target.matches('.entry-doubt-ok') && review) { review.doubtOk = event.target.checked; $('.entry-error').textContent = ''; return; }
      if (event.target.matches('.entry-dup-ok') && review) { review.dupOk = event.target.checked ? review.dup : null; $('.entry-error').textContent = ''; return; }
      if (event.target.matches('.paste-ok,.paste-dup')) {
        const set = event.target.matches('.paste-ok') ? pasteOk : pasteDup, line = Number(event.target.dataset.line);
        if (event.target.checked) set.add(line); else set.delete(line);
        paintPaste();
        drawer.querySelector(`.${event.target.className}[data-line="${line}"]`)?.focus();
        return;
      }
      if (event.target.matches('.receipt-date')) $('.receipt-date-error').textContent = '';
      if (event.target.matches('.receipt-amount')) { $('.receipt-amount-error').textContent = ''; paintAmountHint(); }
      if (event.target.matches('.receipt-date') && event.target.value.length === 10) $('.receipt-amount').focus();
    });
    drawer.addEventListener('change', event => {
      if (event.target.matches('.receipt-unknown')) { paintUnknown(); (event.target.checked ? $('.receipt-month') : $('.receipt-date')).focus(); }
      if (event.target.matches('.receipt-month')) { $('.receipt-month-error').textContent = ''; paintSymbolicHint(); }
    });
    // Rời ô Số tiền: số đọc được thì ghi lại có nhóm nghìn (cùng số, dễ soát thừa thiếu số 0); chưa đọc được thì giữ nguyên chữ gõ.
    drawer.addEventListener('focusout', event => {
      if (!event.target.matches('.receipt-amount')) return;
      const shown = model.readMoneyInput(event.target.value);
      if (shown) event.target.value = shown;
      paintAmountHint();
    });
  }

  const entryButton = on => `<button type="button" class="entry-open" ${on ? '' : 'disabled'}>+ Ghi phiếu thu</button>`;
  // PHIEU-WEB-01 mục 4: trang Thu chi mở sổ với ?ghi-phieu=1 và để phiếu nháp (ngày, số tiền, tham chiếu đọc từ tin/ảnh) trong
  // sessionStorage. Lần vẽ đầu: đúng sổ, nháp còn mới (dưới 15 phút) thì mở khung và điền sẵn; người xem lại rồi tự bấm ghi.
  // Nháp dùng một lần; ngày sau hôm nay thì không điền ngày. Trang Hỏi đáp dùng cùng đường cho phiếu bot soạn (HOI-LAM-01 mục 1,
  // `nguon: 'hoi-dap'`): chỉ khác dòng ghi chú trong khung.
  let fromThuChi = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ghi-phieu') === '1';
  function takeDraft() {
    let draft;
    try { draft = JSON.parse(sessionStorage.getItem('webdebit:phieu-nhap') ?? 'null'); sessionStorage.removeItem('webdebit:phieu-nhap'); } catch { draft = null; }
    try { const url = new URL(location.href); url.searchParams.delete('ghi-phieu'); history.replaceState(history.state, '', url); } catch { /* giữ địa chỉ */ }
    if (!draft || String(draft.customerId) !== String(customerId) || !(Date.now() - draft.at < 15 * 60 * 1000)) return null;
    return draft;
  }
  async function openFromThuChi() {
    fromThuChi = false;
    const draft = takeDraft();
    if (!draft || !active() || isOpen()) return;
    await open();
    if (step !== 'form' || own) return;
    resetForm();
    if (/^\d{4}-\d\d-\d\d$/.test(draft.date ?? '') && draft.date <= ctx.todayIso()) $('.receipt-date').value = dateText(draft.date);
    if (/^[1-9][0-9]*$/.test(draft.amount ?? '')) $('.receipt-amount').value = fmt(draft.amount);
    $('.receipt-reference').value = String(draft.reference ?? '').slice(0, 500);
    paintAmountHint();
    const note = $('.entry-from');
    note.textContent = draft.nguon === 'hoi-dap'
      ? 'Điền sẵn từ Hỏi đáp (bot soạn, chưa ghi). Kiểm đúng sổ, ngày và số tiền với chứng từ rồi bấm Xem lại.'
      : 'Điền sẵn từ Thu chi (tin, ảnh Zalo). Kiểm ngày và số tiền với chứng từ rồi bấm Xem lại.';
    note.hidden = false;
    $('.receipt-amount').focus();
  }
  function entryAfterRender() { paintStrip(); markJustSaved(); paintImages(); if (fromThuChi) openFromThuChi(); }
  // Ảnh dán khi không đứng ở ô nhập nào: vào khung Ghi phiếu thu (mở khung nếu đang đóng); sổ chưa ghi được thì null.
  function entryImageKey() {
    if (!active() || !drawer) return null;
    if (!isOpen()) open();
    return KEY;
  }
  // Cấn trừ ghi xong (so-khach-v7-offset-ui.js): khung về trống và đóng.
  function afterOffsetSaved() {
    if (!drawer?.firstChild) return;
    resetForm();
    drawer.hidden = true;
  }
  Object.assign(ctx, { entryButton, entryAfterRender, entryImageKey, afterOffsetSaved });
};
;
/* Sổ khách V7 bản live — bảng chuyến bên trái của mỗi tháng (SO-GON-02): dòng sổ gốc, chuyến web, chuyến Sheet chờ duyệt
 * và nhãn trên dòng khác Sheet (chỉ đổi thông tin, hay cần chọn). Tách từ renderSnapshot của so-khach-v7-ui.js (31/10/2026, DOM không đổi).
 * Mọi số tiền lấy nguyên từ GET; phần này chỉ định dạng (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).trips = ctx => {
  'use strict';
  const { root, model, escape, fmt, cell, num, empty, columns, dateText, sheetDay, fieldNames, moved, feeTypeName, rowPick, rowMore } = ctx;
  const { shipperCell, consigneeCell } = columns;
  // CONSIGNEE-01: chữ CONSIGNEE của booking cho chuyến web ghép chắc (phần `consignee` của GET); sổ gốc và dòng Sheet để trống.
  // Chỉ xem, không sửa trên web: sửa ở file booking. Chữ dài bị cắt "…", rê chuột xem đủ.
  const consigneeOf = trip => trip ? ctx.snapshot?.consignee?.trips?.[String(trip.id)] ?? '' : '';
  const consigneeText = text => consigneeCell(text ? `<td class="consignee" title="${escape(text)}">${escape(text)}</td>` : empty('consignee'));
  const consigneeEmpty = () => consigneeCell(empty('consignee'));
  const moneyCell = value => /^-?\d+$/.test(value ?? '') ? fmt(value) : (value ?? '');
  // 45000000 → "45 tr", 45500000 → "45,5 tr": nhãn ngắn trong ô giá hẹp.
  const millionText = value => {
    const n = BigInt(value), fraction = (n % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
    return `${n / 1000000n}${fraction ? `,${fraction}` : ''} tr`;
  };
  const conflictFields = row => row.changed_fields?.length
    ? row.changed_fields.map(field => model.BOOKING_FIELDS[field] || field).join(', ')
    : ({ OTHER_CUSTOMER: 'khách khác', OTHER_BOOK_LEGACY: 'đã có ở sổ gốc của sổ khác', BASELINE_MATCH_UNRESOLVED: 'bản mốc chưa nối',
      AMBIGUOUS_MATCH: 'nhiều chuyến trùng' })[row.sync_reason] || 'chưa rõ';
  // Dòng khác Sheet chia hai loại (soát UX 17/12/2026 mục 7). `info`: chỉ khác ô chữ, các ô này không nằm trong phép cộng nào nên
  // tiền không đổi dù chọn bên nào: nhãn và màu trung tính. Còn lại (ngày, số container, chưa nối được) có thể đổi tháng hay đổi
  // chuyến: cần người chọn, màu cảnh báo. Màu đỏ để dành cho lệch tiền đã xác minh, bảng đối chiếu này không có loại đó.
  const INFO_FIELDS = { carrier: 'hãng tàu', shipper: 'shipper', origin: 'nơi đi', destination: 'nơi đến', booking: 'booking', shipper_unavailable: '' };
  const conflictInfo = row => Boolean(row.changed_fields?.length) && row.changed_fields.every(field => Object.hasOwn(INFO_FIELDS, field));
  function infoText(row) {
    const names = row.changed_fields.map(field => INFO_FIELDS[field]).filter(Boolean).join(', ');
    return [names && `${names[0].toUpperCase()}${names.slice(1)} đổi`, row.changed_fields.includes('shipper_unavailable') && 'Sheet thiếu shipper']
      .filter(Boolean).join(', ');
  }
  // CHUYEN-KHONG-HOI-01: container đã có trong sổ, tab khách chưa có dòng riêng. Chỉ để xem: không nút, không tính là việc.
  const WAITING_WHY = 'Container này đã có trong sổ và tab khách trên Sheet chưa có dòng riêng cho chuyến này. '
    + 'Không cần làm gì trên web: tab có dòng riêng thì dòng này thành chuyến mới như thường.';
  // NHAP-SHEET-01: mọi ô chuyến (web và sổ gốc) sửa đè tại ô, ở mọi tháng. Xóa hẳn: nút ⋯ cuối dòng hoặc tích ô ở cột STT
  // rồi "Xóa N dòng" (NUT-XOA-DONG-02, so-khach-v7-row-act-ui.js).
  // Đổi ngày sang tháng khác (góp ý 23/10/2026): dòng vừa chuyển tô vàng ở tháng mới (ctx.moved, so-khach-v7-edit-ui.js).
  const movedTag = rowKey => moved.has(rowKey)
    ? `<tr class="moved-note"><td colspan="${columns.trip()}"><span class="moved-tag">↪ Vừa chuyển từ T${Number(moved.get(rowKey).slice(5))}</span></td></tr>`
    : '';
  const infoCell = (kind, id, field, text, classes = '') => {
    const tag = ['origin', 'destination'].includes(field) ? 'span' : 'td';
    return `<${tag} class="info-edit ${classes}" data-kind="${kind}" data-id="${escape(id)}" `
    + `data-field="${field}" tabindex="0" role="button" aria-label="Sửa ${fieldNames[field]}">${escape(text)}</${tag}>`;
  };
  // Ô Tuyến giữ là ô bảng (cao theo dòng, nhận màu nền của dòng); hộp flex cắt nơi đi trước nằm ở div bên trong (SK-N5).
  const route = (origin, destination) => `<td class="route-cell"><div class="route-in">${origin}<span class="route-arrow" aria-hidden="true"> → </span>${destination}</div></td>`;
  const routeText = (origin, destination) => route(`<span data-field="origin">${escape(origin)}</span>`, `<span data-field="destination">${escape(destination)}</span>`);
  // NUT-XOA-DONG-02: ô STT của dòng xóa được (tháng mở) có ô tích trước số thứ tự; bấm cả ô là tích. Nút ⋯ nằm trong ô cuối
  // dòng (Thành tiền chừa lề phải), nên bảng không thêm cột.
  const pickCell = (kind, id, text, what) => `<td class="row-stt"><label class="row-pick-hit">${rowPick(kind, id, what)}`
    + `<span class="stt-num">${escape(text)}</span></label></td>`;
  const withMore = (html, more) => html.replace(/<\/td>$/, `${more}</td>`);
  // PHU-PHI-01: cụm cột phụ phí = cột riêng của sổ (0–3, theo fee_columns) + Khác. Số lấy từ fee_lines của server,
  // model cộng để hiện (ARCH-03). Ô cột riêng: bấm gõ số; ô Khác: mở khung chi tiết (so-khach-v7-fee-ui.js).
  // COT-CUOC-TAU-01: `trip` (chuyến web hoặc dòng sổ gốc sửa được, CUOC-TAU-TRA-HO-01) cho hai cột tách giá: DV hải quan máy tính, Nội địa gõ được.
  // Chuyến đã có giá mà chưa có cước tàu: ô Cước tàu nhắc "chưa nhập", Thành tiền chữ cam. Tháng không vẽ cột Cước tàu thì không nhắc.
  const lacksOcean = (trip, editable) => editable && ctx.shownFeeIds.includes(ctx.oceanId) && model.oceanMissing(trip, ctx.oceanId);
  const feeCells = (target, what, lines, editable, trip = null) => {
    const cells = model.feeCells(lines ?? [], ctx.shownFeeIds);
    const parts = trip && ctx.oceanId ? model.priceParts(trip, ctx.oceanId) : { customs: null, domestic: null };
    const ownCell = (key, name, value, edit, extra = '', hint = '') => `<td class="num fee own${edit ? ' fee-edit' : ''}${extra}" data-fee-target="${target}" `
      + `data-fee-type="${key}"${edit ? ` tabindex="0" role="button" aria-label="Sửa ${escape(name)} ${escape(what)}${hint}"` : ''}>`
      + `${value === null ? '' : model.formatVnd(value)}</td>`;
    const own = ctx.shownCols.map(col => {
      if (col === 'customs') return customsCell(parts.customs);
      if (col === 'domestic') return ownCell(col, model.PART_NAMES.domestic, parts.domestic, editable && trip !== null, ' price-part');
      const value = cells.own[ctx.shownFeeIds.indexOf(col)];
      const ask = col === ctx.oceanId && lacksOcean(trip, editable);
      return ownCell(col, feeTypeName(col), value, editable, `${col === ctx.oceanId ? ' price-cut' : ''}${ask ? ' fee-ask' : ''}`, ask ? ', chưa nhập' : '');
    }).join('');
    // SO-GON-04 (P0-4): ô Khác trống ghi "–"; "+ thêm" chỉ hiện khi rê chuột, đứng ở dòng hoặc tick chọn dòng (CSS).
    // SO-GON-05: ô có khoản chỉ hiện số (hàng đều một dòng); số khoản ở chữ rê chuột và nhãn đọc màn hình.
    const other = cells.otherCount ? `<span class="fee-sum">${model.formatVnd(cells.otherVnd)}</span>`
      : editable ? '<span class="fee-dash" aria-hidden="true">–</span><span class="fee-plus">+ thêm</span>' : '';
    const count = cells.otherCount ? ` (${cells.otherCount} khoản)` : '';
    return `${own}<td class="num fee fee-other" data-field="other_fee_vnd" data-fee-target="${target}" tabindex="0" role="button" `
      + `${count ? `title="Phụ phí khác${count}" ` : ''}aria-label="Chi tiết phụ phí ${escape(what)}${count}">${other}</td>`;
  };
  // Âm: Cước tàu cộng Nội địa vượt Đơn giá, thường là gõ thừa số 0 hay nhầm dòng.
  const customsCell = value => value === null ? empty('num fee price-part') : value < 0n
    ? `<td class="num fee price-part part-bad" title="Cước tàu cộng Nội địa lớn hơn Giá trọn gói: kiểm lại ba ô này">${model.formatVnd(value)}</td>`
    : num(model.formatVnd(value), 'fee price-part');
  const feeEmpty = () => ctx.shownCols.map(() => empty('num fee')).join('') + empty('num fee') + vatEmpty();
  // VAT-SO-01/02: ô VAT lấy nguyên vat_vnd của GET, cả chuyến web lẫn dòng sổ gốc.
  function vatEmpty() { return columns.vat() ? empty('num vat') : ''; }
  const vatValue = (row, shown) => !columns.vat() ? '' : shown && row.vat_vnd != null && !row.saving
    ? num(fmt(row.vat_vnd), 'vat') : empty('num vat');
  const vatCell = trip => vatValue(trip, trip?.status === 'confirmed');

  // Dòng chuyến sổ gốc (bản sao Sheet). `trip.d` là cột Sheet đã đọc; `current` là bản đang dùng khi dòng sửa được.
  // Sheet history in the ledger columns: amounts come from the copy as digit strings; no maths here.
  // The loader resolves every serial date to one reading (dd/mm/yyyy); anything left is text typed in the Sheet ("da tt").
  const curDay = (cur, t) => cur.event_date ? dateText(cur.event_date) : sheetDay(t.raw_date);
  // NHAP-NHANH-01: dòng vừa sửa còn đang ghi nền (`saving` do bản vá đặt) — Thành tiền chờ số máy chủ, trang không tự tính.
  const savingCell = () => '<td class="num is-saving" title="Đang lưu, chờ máy chủ tính">…</td>';
  const countedCell = (cur, trip) => (trip.saving ? savingCell()
    : num(cur.unit_price_vnd == null && cur.counted_vnd === '0' ? '–' : fmt(model.legacyShown(cur.counted_vnd, trip))));
  const legacyEditable = (trip, cur, t, stt, unitText) => {
    const what = cur.container || 'phí lẻ';
    const edit = (field, text, classes) => infoCell('legacy', trip.id, field, text, classes);
    return [pickCell('legacy', trip.id, stt || '–', `dòng sổ gốc ${what}`),
      edit('container', cur.container || 'Phí lẻ'), edit('carrier', cur.carrier ?? ''), shipperCell(edit('shipper', cur.shipper ?? '')),
      consigneeEmpty(), edit('event_date', curDay(cur, t)), route(edit('origin', cur.origin ?? ''), edit('destination', cur.destination ?? '')),
      edit('unit_price_vnd', unitText[0], `num ${unitText[1]}`), feeCells(`legacy:${trip.id}`, what, trip.fee_lines, cur.unit_price_vnd != null, trip),
      vatValue(trip, true), withMore(countedCell(cur, trip), rowMore('legacy', trip.id, `dòng sổ gốc ${what}`, { fee: cur.unit_price_vnd != null }))].join('');
  };
  const legacySheet = (trip, t, stt) => [cell(stt), cell(t.container || 'Phí lẻ'), cell(t.carrier ?? ''), shipperCell(cell(t.shipper ?? '')),
    consigneeEmpty(), cell(t.date ? dateText(t.date) : sheetDay(t.raw_date)), routeText(t.from ?? '', t.to ?? ''),
    !t.unit_price && (t.flags ?? []).includes('MISSING_PRICE') ? '<td class="num missing">chưa có giá</td>' : num(moneyCell(t.unit_price)),
    feeCells(`legacy:${trip.id}`, t.container || 'phí lẻ', trip.fee_lines, false), vatValue(trip, true),
    num(fmt(model.legacyShown(trip.source_total_vnd, trip)))].join('');
  function legacyTripRow(trip) {
    const t = trip.d;
    const cur = trip.editable && trip.current ? trip.current : null;
    const stt = String(t.stt ?? '').replace(/^(\d+)\.0+$/, '$1');
    // Ô trống trong `current` nghĩa là bản gốc không đọc được thành số/ngày: hiện chữ Sheet, trừ khi đã bị xóa giá.
    const unitText = cur?.unit_price_vnd != null ? [fmt(cur.unit_price_vnd), '']
      : /^\d+$/.test(t.unit_price ?? '') || !t.unit_price && (t.flags ?? []).includes('MISSING_PRICE')
        ? ['chưa có giá', 'missing'] : [moneyCell(t.unit_price), ''];
    const tripCells = cur ? legacyEditable(trip, cur, t, stt, unitText) : legacySheet(trip, t, stt);
    const rowKey = trip.id != null ? `legacy-${trip.id}` : '';
    return `<tr class="legacy${moved.has(rowKey) ? ' moved' : ''}"${rowKey ? ` data-row="${escape(rowKey)}"` : ''}>${tripCells}</tr>${movedTag(rowKey)}`;
  }

  // Chuyến web. STT nối tiếp các dòng chuyến từ Sheet của tháng (`sttBase`, dòng Sheet vẽ trước như thứ tự trên Sheet).
  function webTripRow(trip, index, sttBase) {
    const pending = trip?.status === 'pending_review';
    const info = trip?.info_editable === true;
    const infoCells = info
      ? ['container', 'carrier', ...(columns.shipper() ? ['shipper'] : [])].map(field => infoCell('trip', trip.id, field, trip[field] ?? '')).join('')
        + consigneeText(consigneeOf(trip)) + infoCell('trip', trip.id, 'event_date', dateText(trip.event_date))
        + route(infoCell('trip', trip.id, 'origin', trip.origin ?? ''), infoCell('trip', trip.id, 'destination', trip.destination ?? ''))
      : `${cell(trip?.container ?? '')}${cell(trip?.carrier ?? '')}${shipperCell(cell(trip?.shipper ?? ''))}${consigneeText(consigneeOf(trip))}`
        + `${cell(dateText(trip?.event_date))}${routeText(trip?.origin ?? '', trip?.destination ?? '')}`;
    const rowKey = trip ? `trip-${trip.id}` : '';
    const feeEditable = trip?.editable === true && trip.status === 'confirmed';
    const what = trip?.container || 'phí lẻ';
    const number = sttBase + index + 1;
    const stt = info ? pickCell('trip', trip.id, trip.is_fee_only ? '–' : number, `chuyến ${what}`)
      : trip && !trip.is_fee_only ? cell(number) : empty();
    const more = info ? rowMore('trip', trip.id, `chuyến ${what}`, { fee: feeEditable }) : '';
    // WEB-CHINH-01: từ 1/12/2026 giá gõ trên web, nên ô chưa giá luôn ghi "chưa có giá", kể cả chuyến máy dán từ booking.
    const priceText = trip?.is_missing_price ? 'chưa có giá' : fmt(trip?.unit_price_vnd);
    // GIA-BOOKING-01: chuyến sửa được có giá booking đọc chắc thì ô hiện giá đó; mở ô là điền sẵn, Enter mới ghi (so-khach-v7-edit-ui.js).
    const booking = !pending && trip?.is_missing_price && trip.editable === true ? model.bookingHint(ctx.snapshot, trip) : null;
    const hint = booking?.unit ? `<span class="booking-fill" title="${escape(`Booking ghi "${booking.text}". Bấm để điền ${fmt(booking.unit)} đ, Enter mới ghi.`)}">booking ${escape(millionText(booking.unit))}</span>` : '';
    const price = pending || trip?.status === 'rejected' ? num(priceText)
      : trip ? `<td class="num editable ${trip.is_missing_price ? 'missing' : ''}" data-trip="${trip.id}" data-field="unit_price_vnd" tabindex="0" `
        + `role="button" aria-label="Sửa đơn giá chuyến ${index + 1}${hint ? `, giá booking ${escape(fmt(booking.unit))} đồng` : ''}">${priceText}${hint}</td>` : empty('num');
    // SO-GON-04 (L5): trạng thái dòng là nhãn chữ có nền màu ở cột Thành tiền — "chờ kiểm" bấm mở dòng kết luận, "đã loại" gạch.
    const amount = withMore(!trip ? empty('num') : pending ? `<td class="num review-cell"><button type="button" class="review-open row-tag review" data-trip="${trip.id}" aria-expanded="false" `
        + `aria-label="Kết luận chuyến ${escape(trip.container)} đang chờ kiểm">chờ kiểm</button></td>`
      : trip.status === 'rejected' ? '<td class="num"><span class="trip-rejected row-tag rejected">đã loại</span></td>'
        : trip.saving ? savingCell()
          : lacksOcean(trip, feeEditable) ? `<td class="num amount-over" title="Chưa trừ cước tàu, đang cao hơn số phải thu">${fmt(trip.amount_vnd)}</td>`
            : num(fmt(trip.amount_vnd)), more);
    return `<tr${rowKey ? ` data-row="${rowKey}"` : ''}${moved.has(rowKey) ? ' class="moved"' : ''}>${stt}
            ${infoCells}
            ${price}
            ${trip ? feeCells(`trip:${trip.id}`, what, trip.fee_lines, feeEditable, trip) + vatCell(trip) : feeEmpty()}
            ${amount}
            </tr>${movedTag(rowKey)}`;
  }

  // Chuyến Sheet chưa vào sổ: CHỜ DUYỆT (dòng mới) hoặc KHÁC (lệch chưa nối được dòng nào trong sổ).
  // DUYET-TAI-HANG-01: máy tự duyệt chuyến mới chắc chắn (v7_inbox._auto_trips); hàng còn lại ghi vì sao máy chưa duyệt
  // và có nút Duyệt ngay ở cột Thành tiền. Ngày sau hôm nay thì không có nút (máy chặn FUTURE_DATE), tới ngày máy tự duyệt.
  const todayVn = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Tháng đầu máy tự đưa chuyến vào sổ dù tháng khóa đối với máy (v7_inbox.AUTO_LOCKED_TRIPS_FROM).
  const AUTO_TRIPS_FROM = '2026-10';
  // Câu ngắn vì sao máy chưa tự duyệt (cùng điều kiện với _auto_trips); câu đủ ở chữ rê chuột. Dòng khớp mặt hàng mà
  // không vướng tháng cũ là dòng máy chưa tới lượt: trang thấy dòng Sheet ngay, máy chạy theo đợt đọc Sheet.
  const matchedWhy = (row, locked) => locked && String(row.event_date ?? '').slice(0, 7) < AUTO_TRIPS_FROM
    ? ['Tháng cũ, máy không tự thêm', 'Máy không tự thêm chuyến vào tháng trước 10/2026. Bấm Duyệt nếu đúng.']
    : ['Chờ máy duyệt', 'Máy tự đưa vào sổ sau lần đọc Sheet kế tiếp (15 phút một lần). Cần ngay thì bấm Duyệt.'];
  const newWhy = (row, today, locked) => String(row.event_date ?? '') > today ? ['Ngày sau hôm nay', 'Tới ngày máy tự duyệt; chưa duyệt tay được.']
    : row.book_match === 'COMMODITY_UNKNOWN' ? ['Sheet chưa ghi mặt hàng', 'Máy chỉ tự duyệt khi mặt hàng trên Sheet khớp sổ. Đúng khách này thì bấm Duyệt.']
      : row.book_match === 'COMMODITY_MISMATCH' ? [`Sheet ghi ${row.commodity ?? 'mặt hàng khác'}`, 'Mặt hàng trên Sheet khác sổ này. Chỉ duyệt khi chắc chuyến thuộc sổ này.']
        : row.book_match === 'COMMODITY_OK' ? matchedWhy(row, locked)
          : ['Chưa chắc sổ này', 'Máy chưa chắc chuyến thuộc sổ này. Đúng khách này thì bấm Duyệt.'];
  // `rows` là dòng Sheet của một tháng, `locked` là máy có bị chặn ở tháng đó không.
  const sheetPendingRows = (rows, locked) => {
    const today = todayVn();
    return rows.map(row => {
      const isNew = row.sync_state === 'NEW';
      const waiting = row.sync_state === 'WAITING';
      const canApprove = isNew && row.source_row != null && String(row.event_date ?? '') <= today;
      const [why, whyTip] = isNew ? newWhy(row, today, locked) : [];
      const tag = isNew ? `<small class="sheet-tag">CHỜ DUYỆT</small><small class="sheet-why" title="${escape(whyTip)}">${escape(why)}</small>`
        : waiting ? `<small class="sheet-tag">CHỜ TAB SHEET</small><small class="sheet-why" title="${escape(WAITING_WHY)}">Không cần làm gì</small>`
          : `<small class="sheet-tag">KHÁC: ${conflictFields(row)}</small>`;
      const act = canApprove ? `<td class="num sheet-new-act"><button type="button" class="sheet-row-approve" data-source-row="${escape(row.source_row)}" `
        + `aria-label="Duyệt chuyến ${escape(row.container)} ngày ${escape(dateText(row.event_date))}">Duyệt</button></td>` : num('–');
      return `<tr class="${isNew ? 'sheet-new' : waiting ? 'sheet-waiting' : 'sheet-conflict'}"${isNew && row.source_row != null ? ` data-sheet-new="${escape(row.source_row)}"` : ''}${row.source_fingerprint ? ` data-sheet-source="${escape(String(row.source_fingerprint).slice(0, 16))}"` : ''}>
          ${empty()}<td>${escape(row.container)}${tag}</td>`
        + `${cell(row.carrier)}${shipperCell(cell(row.shipper))}${consigneeEmpty()}${cell(dateText(row.event_date))}${routeText(row.origin, row.destination)}
          ${empty('num')}${feeEmpty()}${act}
          </tr>`;
    }).join('');
  };

  // DONG-MO-BOOKING-01: chuyến booking có mà sổ chưa có, theo lượt so sổ web mỗi giờ. Chỉ để xem, không nút ghi: "Xem" mở
  // danh sách "web chưa có" của Báo cáo tháng, nơi ghi vì sao máy chưa đưa vào sổ. Tháng trước 10/2026 máy không tự thêm (DU-CHUYEN-01 (3)).
  // Chỉ một nhãn trên màn (góp ý 25/11/2026: bớt chữ); câu giải thích ở chữ rê chuột.
  const bookingTip = month => month < AUTO_TRIPS_FROM
    ? 'Booking có chuyến này mà sổ chưa có. Tháng cũ máy không tự thêm: chủ sổ kết luận sót tiền, booking ghi lặp hay không tính.'
    : 'Booking có chuyến này mà sổ chưa có. Máy thường tự đưa vào sổ ở lượt mỗi giờ; bấm Xem để biết vì sao chưa.';
  const bookingMissingRows = rows => rows.map(row => {
    const month = String(row.date).slice(0, 7);
    return `<tr class="booking-missing" title="${escape(bookingTip(month))}">${empty()}<td>${escape(row.container)}`
      + `<small class="sheet-tag">CHƯA VÀO SỔ</small></td>${cell('')}${shipperCell(cell(''))}${consigneeEmpty()}${cell(dateText(row.date))}`
      + `${empty()}${empty('num')}${feeEmpty()}<td class="num"><a class="booking-missing-go" `
      + `href="/bao-cao-thang.html?month=${escape(month)}&amp;webchua=1" aria-label="Xem vì sao chuyến ${escape(row.container)} chưa vào sổ">Xem</a></td></tr>`;
  }).join('');

  // Dòng trong sổ mà Sheet có dữ liệu khác: nhãn nói khác gì, tiền có đổi không, và nút Xem (khung đối chiếu ở so-khach-v7-sheet-ui.js).
  // data-note là câu đủ cho khung chi tiết trên điện thoại (so-khach-v7-phone-ui.js).
  function conflictsAfterRender(data) {
    const sheetRows = data.sheet_sync?.items ?? [];
    for (const row of sheetRows.filter(item => item.sync_state === 'CONFLICT' && item.existing_id)) {
      const target = root.querySelector(`[data-row="${row.existing_kind}-${row.existing_id}"]`);
      if (target) {
        const info = conflictInfo(row);
        target.classList.add('sheet-conflict');
        target.classList.toggle('sheet-info', info);
        target.title = info ? 'Sheet ghi khác ở ô thông tin. Sổ giữ chữ đang có, tiền không đổi.' : 'Chuyến Sheet có dữ liệu khác. Giữ nguyên sổ hiện có.';
        const label = document.createElement('small'); label.className = 'sheet-tag';
        label.textContent = info ? infoText(row) : `KHÁC: ${conflictFields(row)}`;
        label.dataset.note = info ? `${infoText(row)} trên Sheet. Tiền không đổi.` : `Sheet ghi khác ở: ${conflictFields(row)}. Sổ vẫn tính theo số đang hiện.`;
        target.children[1]?.append(label);
        const button = document.createElement('button'); button.type = 'button'; button.className = 'sheet-diff';
        button.dataset.index = String(sheetRows.indexOf(row)); button.textContent = 'Xem';
        button.setAttribute('aria-expanded', 'false');
        label.append(' ', button);
        // "Xem" đứng ngay sau nhãn để dòng chỉ cao ba hàng chữ: số container, nhãn và nút, tiền không đổi.
        if (info) label.insertAdjacentHTML('beforeend', '<span class="sheet-money">Tiền không đổi</span>');
      }
    }
  }

  Object.assign(ctx, { legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, conflictsAfterRender });
};
;
/* Sổ khách V7 bản live — danh sách phiếu thu bên phải của mỗi tháng (SO-GON-02, phương án A 29/10/2026): khoản thu Sheet
 * (thứ tự Sheet), phiếu web, phiếu đã hủy gom cuối. Ghi phiếu mới ở khung "Ghi phiếu thu" (so-khach-v7-entry-ui.js, SO-GON-04),
 * không còn khung nhập ở từng tháng. Tách từ renderSnapshot của so-khach-v7-ui.js (31/10/2026). Số tiền lấy nguyên từ GET,
 * chỉ định dạng (ARCH-03). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).pay = ctx => {
  'use strict';
  const { root, escape, fmt, cell, num, dateText, monthKey, monthLabel, redraw, rowMore } = ctx;
  const { sheetDate, receiptNote } = CongNoFormat;
  // Tháng (yyyy-mm) đang mở danh sách phiếu đã hủy; chỉ sống trong tab.
  const openVoided = new Set();
  const offsetAttrs = receipt => receipt.offset_pair_id == null ? ''
    : ` data-pair="${escape(receipt.offset_pair_id)}" data-other="${escape(receipt.counterparty_customer_id)}"`
      + ` data-other-name="${escape(receipt.counterparty_name)}"`;
  const offsetLink = receipt => receipt.offset_pair_id == null || receipt.voided_by_event != null ? ''
    : `<a class="offset-link" href="/so-khach-v7-live.html?customer=${encodeURIComponent(receipt.counterparty_customer_id)}">`
      + `${receipt.outgoing ? 'sang' : 'từ'} ${escape(receipt.counterparty_name)}</a>`;
  // Phiếu có tham chiếu: chữ đọc được (receiptNote), không có mã máy, bấm để sửa. Chưa có: ô ẩn, mở bằng "Thêm tham chiếu" trong
  // nút ⋯ của phiếu (NUT-XOA-DONG-02) — không còn nút chỉ hiện khi rê chuột.
  const referenceInline = receipt => {
    const voided = receipt.voided_by_event != null;
    const { label } = receiptNote(receipt.reference, receipt.date);
    return label
      ? `<small class="receipt receipt-edit receipt-ref${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="reference" `
        + `tabindex="${voided ? '-1' : '0'}" role="button" aria-label="Sửa tham chiếu ${escape(receipt.pid)}">${escape(label)}</small>`
      : `<small class="receipt receipt-edit receipt-ref empty" data-pid="${escape(receipt.pid)}" data-field="reference" tabindex="-1" `
        + `aria-label="Thêm tham chiếu ${escape(receipt.pid)}"></small>`;
  };
  // DA-THU-01: phiếu nằm ở tháng của ngày thu, đủ số tiền một lần (như Sheet); phần trừ nợ từng tháng chỉ ghi chữ nhỏ,
  // ở cột "Trừ nợ vào tháng". SO-GON-08 (25): các cặp "T9/2025 số tiền" nằm ngang, cặp nào cũng cùng bề ngang nên thẳng cột giữa
  // các phiếu. Chữ "Trừ nợ" đã ở tiêu đề cột, chỉ điện thoại (không có tiêu đề cột) mới hiện trước cặp đầu.
  const allocationInline = (receipt, key) => {
    const lines = receipt.voided_by_event == null ? receipt.lines ?? [] : [];
    // Phiếu trừ đúng nợ tháng của mình: dưới tiêu đề cột mà để trống thì trông như thiếu số liệu, nên vẫn ghi (điện thoại ẩn).
    const own = lines.every(line => monthKey(line.month) === key);
    if (!lines.length || (own && (receipt.outgoing || lines.every(line => line.kind === 'advance')))) return '';
    const part = line => `<span class="alloc-line"><span>${line.kind === 'advance' ? 'Ứng trước' : `T${escape(monthLabel(monthKey(line.month)))}`}</span>`
      + ` <span class="alloc-sum">${fmt(line.amount_vnd)}</span></span>`;
    const label = lines.some(line => line.kind !== 'advance') ? '<span class="alloc-label">Trừ nợ</span> ' : '';
    return `<small class="receipt-allocation${own ? ' own-month' : ''}">${label}<span class="alloc-lines">${lines.map(part).join(' ')}</span></small>`;
  };
  // SO-GON-08 (25): hình thức là nhãn nhỏ; chữ trong ô vẫn đúng bằng giá trị lưu vì ô sửa hình thức so chữ này để chọn sẵn.
  const tag = text => `<span class="pay-tag">${escape(text)}</span>`;
  // Ghi chú một dòng, dài quá thì "…"; title ghi đủ chữ. Cấn trừ: tên sổ bên kia (bấm sang sổ đó) đứng đầu ghi chú.
  const noteCell = (html, text) => `<td class="pay pay-reference"><div class="pay-note"${text ? ` title="${escape(text)}"` : ''}>${html}</div></td>`;
  const receiptNoteCell = receipt => {
    const link = offsetLink(receipt);
    const side = link ? `${receipt.outgoing ? 'sang' : 'từ'} ${receipt.counterparty_name}` : '';
    const label = receipt.outgoing ? '' : receiptNote(receipt.reference, receipt.date).label;
    return noteCell(`${link}${link && label ? ' · ' : ''}${receipt.outgoing ? '' : referenceInline(receipt)}`, [side, label].filter(Boolean).join(' · '));
  };
  const methodText = (receipt, voided, plain) => voided ? 'ĐÃ HỦY' : receipt.line.kind === 'advance' ? 'ỨNG TRƯỚC' : plain;
  const toolsCell = html => `<td class="pay pay-act"><div class="pay-tools">${html}</div></td>`;
  function payCells(receipt, key) {
    const voided = receipt.voided_by_event != null;
    const tab = voided ? '-1' : '0';
    const dateCell = `<td class="pay pay-start receipt receipt-edit${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="date"`
      + `${offsetAttrs(receipt)} tabindex="${tab}">${escape(dateText(receipt.date))}</td>`;
    const methodCell = receipt.offset_pair_id != null
      ? `<td class="pay pay-method offset-method${voided ? ' voided-method' : ''}">${tag(methodText(receipt, voided, 'CẤN TRỪ'))}</td>`
      : `<td class="pay pay-method receipt receipt-edit${voided ? ' voided-method' : ''}" data-pid="${escape(receipt.pid)}" data-field="method" tabindex="${tab}">`
        + `${tag(methodText(receipt, voided, receipt.method))}</td>`;
    const amountCell = `<td class="pay num pay-amount${voided ? ' voided' : ''}">`
      + `<span class="receipt-sum">${fmt(receipt.line.amount_vnd)}</span></td>`;
    // Cột thao tác: kẹp giấy (ảnh chứng từ) rồi ⋯. NUT-XOA-DONG-02: nút ⋯ ở cột cuối, luôn hiện: Thêm tham chiếu, ảnh chứng từ, Hủy phiếu… (hoặc Hủy cấn trừ…).
    const what = `${receipt.offset_pair_id != null ? 'khoản cấn trừ' : 'phiếu'} ${receipt.pid}`;
    const more = voided ? '' : rowMore('receipt', receipt.pid, what, { attrs: ` data-pid="${escape(receipt.pid)}"${offsetAttrs(receipt)}` });
    return dateCell + methodCell + amountCell + receiptNoteCell(receipt)
      + `<td class="pay pay-allocation">${allocationInline(receipt, key)}</td>` + toolsCell(`${ctx.imageClip?.(receipt) ?? ''}${more}`);
  }
  // Khoản thu Sheet (dòng sổ gốc): ngày, ghi chú, số tiền. Ô ngày trên Sheet hay gõ lẫn chữ ("16/9/2026 tt", "đã tt"): ngày vào cột ngày,
  // chữ vào cột ghi chú; không đọc được ngày thì cột ngày ghi "không ghi ngày". Hình thức thu không suy từ ghi chú (V7-MIG còn mở): cột
  // hình thức ghi "Sổ gốc"; ghi chú chỉ hiện khi không lặp lại ô ngày. XOA-THU-GOC-01: xóa hẳn được bằng nút ⋯ ở cột
  // cuối như phiếu web (NUT-XOA-DONG-02).
  // Ngày thu nằm ngoài tháng đang xem là chuyện thường của sổ gốc (khách trả tháng 10 cho khối tháng 6), nhưng đứng một mình thì đọc
  // như xếp nhầm tháng: ghi rõ kỳ ghi sổ, khác với cột "Trừ nợ vào tháng" là của phiếu web (soát UX 17/12/2026 mục 3).
  // Ô Sheet kiểu ngày mà ngoài tháng thì còn một nghi ngờ nữa: người gõ ngày/tháng, Sheet hiểu tháng/ngày. Chỉ nêu cách đọc kia để
  // người kiểm với chứng từ; trang không tự đảo, số dư không phụ thuộc ngày này.
  function legacyPeriod(receipt, day, serial) {
    const [, dd, mm, year] = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(day) ?? [];
    const key = monthKey(receipt.month);
    if (!dd || !key || `${year}-${mm}` === key) return { html: '', tip: '' };
    const swapped = serial && Number(dd) <= 12 && dd !== mm ? `${mm}/${dd}/${year}` : '';
    const tip = `Sổ gốc ghi khoản này ở khối tháng ${monthLabel(key)} nên tiền trừ vào tháng đó`
      + (swapped ? `. Ô ngày trên Sheet có thể bị hiểu đảo ngày và tháng (${swapped}): kiểm với chứng từ` : '');
    return { tip, html: `<span class="pay-period">kỳ ghi sổ T${escape(monthLabel(key))}</span>${swapped ? ` <span class="pay-swap">ngày có thể là ${swapped}?</span>` : ''}` };
  }
  function legacyPayRow(receipt) {
    const r = receipt.d;
    const read = sheetDate(r.raw_date);
    const source = r.date ? dateText(r.date) : read.day;
    // NGAY-THU-GOC-01: máy chủ chỉ gửi current.event_date khi ngày thu đã sửa trên web; ngày của ô sổ gốc còn trong lời nhắc của ô.
    const fixed = receipt.current?.event_date ? dateText(receipt.current.event_date) : '';
    const day = fixed || source;
    const note = sheetDate(r.note);
    const noteText = [read.rest, r.note && r.note !== r.raw_date && (note.day !== source || note.rest) ? r.note : ''].filter(Boolean).join(' · ');
    const deleteCell = toolsCell(rowMore('legacy', receipt.id, `khoản thu sổ gốc ${fmt(receipt.source_total_vnd)}`));
    // SK-N9 (audit 25/11/2026): ô trống ghi rõ thay hai dấu "–" không tên.
    const dayCell = fixed ? `<td class="pay pay-start" title="Ngày thu đã sửa trên web. Sổ gốc ghi: ${escape(source || 'không ghi ngày')}">${escape(day)}</td>`
      : day ? cell(day, 'pay pay-start')
      : '<td class="pay pay-start pay-unset" title="Sổ gốc không ghi ngày thu">không ghi ngày</td>';
    const methodCell = '<td class="pay pay-unset" title="Khoản thu chép từ sổ gốc; sổ gốc không ghi hình thức thu"><span class="pay-tag">Sổ gốc</span></td>';
    const period = legacyPeriod(receipt, day, !fixed && !r.date && read.serial);
    return `<tr class="pay-row legacy-pay" data-legacy-pay="g${receipt.id}">${dayCell}${methodCell}${num(fmt(receipt.source_total_vnd), 'pay pay-amount')}${noteCell([noteText && `<span>${escape(noteText)}</span>`, period.html].filter(Boolean).join(' · '), [noteText, period.tip].filter(Boolean).join(' · '))}${cell('', 'pay pay-allocation')}${deleteCell}</tr>`;
  }
  // Audit P0 29/10/2026: phiếu đã hủy không chiếm chỗ phiếu thật — gom một dòng mờ, bấm Xem mới hiện từng phiếu.
  function voidRows(key, voided) {
    if (!voided.length) return '';
    const open = openVoided.has(key);
    const trace = row => `<tr class="void-trace"><td colspan="6"><s>${fmt(row.line.amount_vnd)}</s> · `
      + [escape(dateText(row.date)), row.outgoing ? '' : `hủy ${escape(dateText(row.voided_on))}`, escape(row.void_reason)].filter(Boolean).join(' · ')
      + `${ctx.imageClip?.(row) ?? ''}</td></tr>`;
    return `<tr class="void-summary"><td colspan="6">${voided.length} phiếu đã hủy, không tính tiền <button type="button" class="void-toggle" `
      + `data-month="${escape(key)}" aria-expanded="${open}">${open ? 'Ẩn' : 'Xem'}</button></td></tr>`
      + (open ? voided.map(trace).join('') : '');
  }
  // Các hàng của danh sách phiếu tháng `key`: legacy là cặp dòng sổ gốc của tháng (so-khach-v7-month-ui.js),
  // receipts là phiếu web và khoản cấn trừ đi đã gắn `line`.
  function payRows(key, { legacy, receipts }) {
    const kept = receipts.filter(row => row.voided_by_event == null);
    const voided = voidRows(key, receipts.filter(row => row.voided_by_event != null));
    return legacy.map(line => line.receipt ? legacyPayRow(line.receipt) : '').join('')
      + kept.map(receipt => `<tr class="pay-row">${payCells(receipt, key)}</tr>`).join('') + voided;
  }
  root.addEventListener('click', event => {
    const toggle = event.target.closest('.void-toggle');
    if (!toggle) return;
    if (!openVoided.delete(toggle.dataset.month)) openVoided.add(toggle.dataset.month);
    redraw();
    if (typeof CSS !== 'undefined') root.querySelector(`.void-toggle[data-month="${CSS.escape(toggle.dataset.month)}"]`)?.focus();
  });
  Object.assign(ctx, { payRows });
};
;
/* Sổ khách V7 bản live — các bảng tháng: tháng nào có chip, tháng nào đang xem, thanh chip tháng dính đầu sổ, thanh của
 * bảng tháng (Debit note, dòng tóm tắt tiền của tháng), thân tháng (bảng chuyến của so-khach-v7-trips-ui.js bên trái,
 * phiếu thu của so-khach-v7-pay-ui.js bên phải), dòng điều chỉnh, dòng mờ "đã chuyển sang tháng", dòng Tổng tháng.
 * SO-GON-05 (1/11/2026, thay H1 của SO-GON-04): một tháng trên màn hình; hàng chip là chỗ chọn tháng duy nhất. Số tiền lấy
 * nguyên từ GET; tổng cột phụ phí do model cộng (ARCH-03).
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).month = ctx => {
  'use strict';
  const { root, model, escape, fmt, num, dateText, monthKey, monthLabel, liveOpenMonth, columns, ghosts, redraw, showNotice,
    legacyTripRow, webTripRow, sheetPendingRows, bookingMissingRows, payRows, rowPick, rowMore } = ctx;
  const { short } = CongNoFormat;
  // Chuyến Sheet chưa vào sổ: dòng mới, hoặc lệch mà chưa nối được dòng nào trong sổ.
  const sheetPending = row => row.sync_state === 'NEW' || !row.existing_id;
  // DONG-MO-BOOKING-01: chuyến booking sổ chưa có; bỏ chuyến đã hiện thành dòng Sheet chờ (cùng container, lệch không quá 3 ngày).
  const contKey = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const near = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) <= 3 * 86400000;
  const bookingMissing = (data, key, sheetRows) => (data.booking_missing?.items ?? []).filter(row => monthKey(row.date) === key
    && !sheetRows.some(other => contKey(other.container) === contKey(row.container) && near(other.event_date, row.date)));
  // Xuống dòng giữa các hàng của bảng tháng, giữ đúng như trước khi tách file để DOM không đổi.
  const GAP = '\n          ';

  // ?month=yyyy-mm (từ Công nợ theo tháng, Đòi nợ): xem tháng đó và cuộn tới sau lần vẽ đầu có tháng đó.
  const wanted = /^\d{4}-(0[1-9]|1[0-2])$/.exec(new URLSearchParams(location.search).get('month') ?? '')?.[0] ?? null;
  // Tháng đang xem (SO-GON-05): chọn ở lần vẽ đầu, rồi chỉ đổi khi người dùng bấm chip hoặc một phần gọi showMonth; chỉ sống
  // trong tab. Tự cập nhật, bỏ đánh dấu ?loc= hay qua ngày không làm sổ tự nhảy tháng.
  let selected = wanted;
  let scrollTarget = wanted;
  // Mở tới đúng một chuyến hay một phiếu (?chuyen=, ?nguon=, ?phieu=): chuyến đã sang tháng khác từ lúc có liên kết thì theo tháng thật của chuyến (QT-01).
  let exact = ['chuyen', 'nguon', 'phieu'].some(name => new URLSearchParams(location.search).has(name));
  // Tháng đang hiện ở lần vẽ gần nhất (để showMonth biết có cần vẽ lại không).
  let lastOpen = null;

  // Tháng có bảng, xếp theo tháng: tháng server có số; tháng hiện tại (giờ VN theo server, đồng hồ máy khi server cũ chưa trả)
  // dù chưa có dữ liệu, để thanh tháng luôn có tháng đang làm; tháng mà một dòng rơi vào.
  function bookMonths(data, active) {
    const openKey = monthKey(data.today_month) || liveOpenMonth;
    const groups = [...(data.months ?? [])];
    if (active && !groups.some(item => monthKey(item.month) === openKey)) {
      groups.push({ month: `${openKey}-01`, placeholder: true });
      groups.sort((a, b) => monthKey(a.month).localeCompare(monthKey(b.month)));
    }
    // Khoản "cấn trừ đi" của sổ nguồn nằm ở tháng của ngày trả, trong khối TIỀN KHÁCH TRẢ (số âm).
    const outgoing = new Map();
    for (const item of data.outgoing_offsets ?? []) {
      const key = monthKey(item.date);
      if (!outgoing.has(key)) outgoing.set(key, []);
      outgoing.get(key).push({ pid: item.pid, date: item.date, method: 'CẤN TRỪ', offset_pair_id: item.offset_pair_id,
        counterparty_customer_id: item.counterparty_customer_id, counterparty_name: item.counterparty_name, outgoing: true,
        void_reason: item.void_reason, voided_by_event: item.voided_by_event, line: { amount_vnd: item.amount_vnd, kind: 'offset' } });
      if (!groups.some(group => monthKey(group.month) === key)) groups.push({ month: `${key}-01`, placeholder: true });
    }
    // Đổi ngày sang tháng khác: chuyến/dòng sổ gốc tự sang bảng tháng đó, chưa có bảng thì bảng tự hiện.
    for (const row of [...(data.trips ?? []), ...(data.legacy_rows ?? []), ...ghosts,
      ...(data.receipts ?? []).map(item => ({ month: item.date })),
      ...(data.sheet_sync?.items ?? []).filter(sheetPending).map(item => ({ month: item.event_date })),
      ...(data.booking_missing?.items ?? []).map(item => ({ month: item.date }))]) {
      const key = monthKey(row.month);
      if (key && !groups.some(group => monthKey(group.month) === key)) groups.push({ month: `${key}-01`, placeholder: true });
    }
    groups.sort((a, b) => monthKey(a.month).localeCompare(monthKey(b.month)));
    return { groups, openKey, outgoing };
  }

  // Tháng có số liệu: có phát sinh hoặc đã thu khác 0 (số của server), hoặc có dòng rơi vào (chuyến, sổ gốc, phiếu thu,
  // chuyến Sheet chờ). Tháng hiện tại server trả toàn 0 khi chưa có gì thì không tính.
  const nonZero = value => value != null && !/^-?0*$/.test(String(value));
  function hasRows(data, item) {
    const key = monthKey(item.month);
    return nonZero(item.charges_vnd) || nonZero(item.received_vnd)
      || [...(data.trips ?? []), ...(data.legacy_rows ?? []), ...(data.receipts ?? []).map(row => ({ month: row.date })),
      ...(data.sheet_sync?.items ?? []).filter(sheetPending).map(row => ({ month: row.event_date }))].some(row => monthKey(row.month) === key);
  }
  // Tháng đang xem (SO-GON-05): giữ tháng đã chọn nếu còn chip; chưa chọn thì tháng của ?loc=, rồi tháng hiện tại có số liệu,
  // rồi tháng gần nhất có số liệu, cuối cùng là tháng hiện tại.
  function openMonths(data, groups, openKey) {
    const keys = groups.map(item => monthKey(item.month));
    if (exact) {
      exact = false;
      const months = (ctx.locMonths?.(data) ?? []).filter(key => keys.includes(key));
      if (months.length && !months.includes(selected)) { selected = months[0]; scrollTarget = selected; }
    }
    if (!selected || !keys.includes(selected)) {
      const filled = groups.filter(item => hasRows(data, item)).map(item => monthKey(item.month));
      selected = (ctx.locMonths?.(data) ?? []).find(key => keys.includes(key))
        ?? (filled.includes(openKey) ? openKey : filled.filter(key => key <= openKey).at(-1) ?? filled.at(-1) ?? openKey);
    }
    return selected;
  }

  // Việc chờ của một tháng, cho chấm cam trên chip: cùng điều kiện với ?loc= (so-khach-v7-loc-ui.js) và dòng Sheet chờ.
  // Mỗi mục [số, tên].
  function monthWork(data, key) {
    const trips = (data.trips ?? []).filter(trip => !trip.deleted && monthKey(trip.month) === key);
    const sheet = (data.sheet_sync?.items ?? []).filter(item => monthKey(item.event_date) === key).length;
    return [[trips.filter(trip => trip.status === 'confirmed' && trip.is_missing_price === true).length, 'chưa có giá'],
      [trips.filter(trip => trip.status === 'pending_review').length, 'chờ kiểm'], [sheet, 'từ Sheet cần xem']]
      .filter(([count]) => count > 0);
  }
  // Dòng sổ gốc của tháng: chuyến và khoản thu cùng một hàng Sheet thành một cặp, giữ thứ tự hàng Sheet.
  // Chuyến vẽ ở bảng chuyến, khoản thu ở danh sách phiếu; `d` là các cột Sheet đã đọc (display).
  function legacyPairs(rows) {
    const byRow = new Map();
    for (const row of rows) {
      const d = typeof row.display === 'object' && row.display !== null ? row.display : {};
      const line = byRow.get(d.row) ?? {};
      line[row.kind === 'receipt' ? 'receipt' : 'trip'] = { ...row, d };
      byRow.set(d.row, line);
    }
    return [...byRow.values()];
  }

  // Thanh tháng: Debit note khi tháng có chuyến tính tiền, dòng tóm tắt Nợ đầu tháng + Phát sinh − Đã thu = Còn nợ cuối tháng
  // (SO-GON-05; số lấy nguyên từ GET, mỗi số tiền của tháng vẫn hiện một lần như SO-GON-03). Không còn ổ khóa tháng
  // (BO-KHOA-THANG-01): người sửa được mọi tháng, khóa tháng chỉ còn chặn máy.
  function monthBar(item, key, { debit, totals }) {
    const label = monthLabel(key);
    const debitButton = debit ? `<button class="debit-open" data-month="${escape(key)}" aria-haspopup="dialog" aria-label="Debit note tháng ${label}" title="Debit note tháng ${label}"><svg viewBox="0 0 24 24"><path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7 14h10v7H7z"/></svg></button>` : '';
    const part = (name, value, cls) => `<span class="${cls}">${name} <b>${fmt(value)}${cls === 'month-end' && value != null ? ' đ' : ''}</b></span>`;
    // SO-GON-08 gói 8: dấu + và − vẽ bằng CSS ngay trước số (so-khach-v7-priority.css), không còn cột dấu riêng.
    const stats = `${part('Nợ đầu tháng', item.prior_months_vnd, 'month-prior')}${part('Phát sinh', totals.chargesVnd, 'month-charges')}`
      + `${part('Khách trả', totals.receivedVnd, 'month-received')}${part(`Còn nợ cuối T${label}`, item.end_of_month_vnd, 'month-end')}`;
    return `<tr class="month"><th colspan="${columns.count()}" scope="rowgroup"><span class="month-title">THÁNG ${label}${debitButton}`
      + `</span></th></tr><tr class="month-summary"><td colspan="${columns.count()}"><div class="month-summary-layout">`
      + `<em class="month-stats" aria-label="Đối chiếu số nợ tháng ${label}">${stats}</em><div class="month-pay-slot"></div></div></td></tr>`;
  }

  // Góp ý 23/10/2026: không hiện dòng số dư đầu, dòng "Theo sổ gốc" và dòng chênh do sửa dòng cũ.
  // Các dòng đó vẫn nằm trong số tiền: dòng Tổng tháng lấy phát sinh/đã thu của Sheet từ server (DA-THU-01), chênh ghi ở Lịch sử.
  // XOA-DC-THANG-01: điều chỉnh cả tháng có ô tích ở cột STT và nút ⋯ trong ô số tiền như dòng chuyến (NUT-XOA-DONG-02). Ô số
  // tiền chỉ để đọc.
  function adjustmentRows(adjustments, active) {
    const label = row => `Điều chỉnh ${row.trip_id ? 'chuyến' : 'cả tháng'}${row.note ? ` · ${escape(row.note)}` : ''}`;
    const what = row => `điều chỉnh cả tháng ${fmt(row.amount_vnd)}`;
    const start = row => (row.trip_id == null && active
      ? `<td class="row-stt"><label class="row-pick-hit">${rowPick('adjustment', row.id, what(row))}</label></td>`
        + `<td colspan="${columns.trip() - 2}">${label(row)}</td>`
      : `<td colspan="${columns.trip() - 1}">${label(row)}</td>`);
    const more = row => (row.trip_id != null || !active ? '' : rowMore('adjustment', row.id, what(row)));
    return adjustments.filter(row => row.legacy_row_id == null)
      .map(row => `<tr class="adjustment">${start(row)}${num(fmt(row.amount_vnd)).replace(/<\/td>$/, `${more(row)}</td>`)}</tr>`).join('');
  }

  // Tháng cũ của dòng vừa đổi ngày sang tháng khác: một dòng mờ có Xem / Hoàn tác (ctx.ghosts, so-khach-v7-edit-ui.js).
  const ghostRows = key => ghosts.map((ghost, index) => ghost.month !== key ? '' : `<tr class="ghost"><td colspan="${columns.count()}">`
    + `↪ ${escape(ghost.container || 'Chuyến')} (ngày cũ ${escape(dateText(ghost.oldIso))}) đã chuyển sang tháng ${monthLabel(ghost.to)}`
    + `<button type="button" class="ghost-go" data-row="${escape(`${ghost.kind}-${ghost.id}`)}">Xem</button>`
    + `<button type="button" class="ghost-undo" data-ghost="${index}">Hoàn tác</button></td></tr>`).join('');

  // Dòng Tổng tháng: tổng từng cột phụ phí (chuyến đã tính tiền và dòng sổ gốc của tháng) và Thành tiền của server. Đã thu ở
  // dòng tóm tắt của thanh tháng và đầu khối phiếu thu (SO-GON-06).
  function subtotalRow(item, { active, feeTotalCells, totals }) {
    return `<tr class="subtotal"><td colspan="${columns.unitPrice()}">`
      + `<button class="add-month-adjustment" data-month="${escape(item.month)}" ${active ? '' : 'disabled'}>+ Điều chỉnh cả tháng</button>`
      // SO-GON-08 gói 7: chữ "Cộng" ở cuối ô, sát số tổng (điện thoại có chữ riêng, so-khach-v7-phone-ui.js).
      + '<span class="subtotal-label">Cộng</span></td>'
      + `<td class="num unit-total" title="Chỉ cộng giá đã có; bỏ qua chuyến thiếu giá, chờ kiểm hoặc đã loại">${fmt(totals.unitPriceVnd)}</td>`
      + `${feeTotalCells}${num(fmt(totals.chargesVnd), 'amount-total')}</tr><tr class="spacer"><td colspan="${columns.count()}"></td></tr>`;
  }

  function monthSection(item, { data, active, openKey, machineLocks, historical, outgoing }) {
    const key = monthKey(item.month);
    const legacyRows = historical.get(key) ?? [];
    const trips = (data.trips ?? []).filter(row => monthKey(row.month) === key);
    const legacy = legacyPairs(legacyRows);
    const totals = { chargesVnd: item.charges_vnd, receivedVnd: item.received_vnd, unitPriceVnd: model.unitPriceTotal(trips, legacyRows) };
    const debit = legacy.some(line => line.trip) || trips.some(trip => trip.status === 'confirmed');
    // CHUYEN-KHONG-HOI-01: dòng chờ tab Sheet hiện ở tháng của nó để xem; không tạo bảng tháng, không tính vào chấm việc.
    const sheetRows = [...(data.sheet_sync?.items ?? []).filter(row => monthKey(row.event_date) === key && sheetPending(row)),
      ...(data.sheet_sync?.waiting_items ?? []).filter(row => monthKey(row.event_date) === key)];
    // DA-THU-01: phiếu nằm ở tháng của ngày thu, đủ số tiền một lần (như Sheet); `lines` là phần trừ nợ còn hiệu lực
    // (phiếu đã hủy: phần bị hủy cùng lệnh hủy).
    const received = (data.receipts ?? []).filter(row => monthKey(row.date) === key).map(row => {
      const lines = (row.allocations ?? []).filter(line => row.voided_by_event != null
        ? line.superseded_by_event === row.voided_by_event : line.superseded_by_event === null);
      return { ...row, lines, line: { amount_vnd: row.amount_vnd, kind: lines[0]?.kind } };
    });
    const receipts = [...received, ...(outgoing.get(key) ?? [])];
    const adjustments = (data.adjustments ?? []).filter(row => monthKey(row.month) === key);
    // SO-GON-02 (29/10/2026, phương án A): phiếu thu là danh sách riêng, không chung hàng với chuyến, để không đọc nhầm
    // "chuyến này trả số tiền này". SO-GON-06 (1/11/2026): danh sách đó là khối ở đầu tháng, bảng chuyến dùng hết bề ngang.
    // Không có bảng nhập chuyến: chuyến vào sổ từ Sheet (NHAP-SHEET-02). Phiếu thu ghi ở khung "Ghi phiếu thu" (SO-GON-04).
    // STT chuyến web nối tiếp các dòng chuyến từ Sheet của tháng (dòng Sheet vẽ trước, như thứ tự trên Sheet).
    const sttBase = new Set(legacyRows.filter(row => row.kind !== 'receipt').map(row => row.display?.row)).size;
    const tripRows = legacy.map(line => line.trip ? legacyTripRow(line.trip) : '').join('')
      + trips.map((trip, index) => webTripRow(trip, index, sttBase)).join('');
    const pays = payRows(key, { legacy, receipts });
    // SK-G5 (audit 25/11/2026): tháng chưa có phiếu nói một lần, đúng chỗ của "· 3 phiếu"; dòng dưới chỉ còn phiếu đã hủy, nếu có.
    const payCount = legacy.filter(line => line.receipt).length + receipts.filter(row => row.voided_by_event == null).length;
    const payBlock = `<tr class="month-pay"><td colspan="${columns.count()}"><div class="pay-block">`
      + `<div class="pay-head">Khách trả trong tháng <span class="pay-count"><i class="ph-dot">· </i>${payCount ? `${payCount} phiếu` : 'chưa có phiếu'}</span></div>`
      + `<table class="ledger-inner pay-list${pays ? '' : ' empty'}" aria-label="Tiền khách trả tháng ${monthLabel(key)}">`
      + '<colgroup><col class="pay-date-col"><col class="pay-method-col"><col class="pay-amount-col"><col class="pay-ref-col"><col class="pay-alloc-col"><col class="pay-act-col"></colgroup>'
      // SO-GON-08 (25): tiêu đề cột nói một lần cho cả bảng, dòng phiếu không lặp chữ "Trừ nợ".
      + `${payCount ? '<thead><tr><th scope="col">Ngày thu</th><th scope="col">Hình thức</th><th scope="col" class="num">Số tiền</th><th scope="col" class="pay-reference">Ghi chú</th><th scope="col">Trừ nợ vào tháng</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead>' : ''}`
      + `<tbody>${pays}</tbody></table></div></td></tr>`;
    const missing = ctx.missingPrice(data).filter(row => row.month === key);
    const missingTip = missing.length ? `Xem ${missing.length} chuyến chưa có giá (${ctx.missingPriceNote(missing)})` : '';
    const badge = missing.length ? `<button type="button" class="month-missing" data-missing-month="${escape(key)}" title="${missingTip}">ⓘ ${missing.length} chưa giá</button>` : '';
    // Vài tháng của sổ gốc đánh STT không theo thứ tự dòng (1, 2, 7… rồi mới 3, 4): số nhảy trông như thiếu chuyến, nên nói rõ ngay
    // cạnh số chuyến. Thứ tự dòng và số thứ tự đều giữ như Sheet (soát UX 17/12/2026 mục 5).
    const sheetStt = legacy.map(line => /^\d+(\.0+)?$/.test(String(line.trip?.d.stt ?? '')) ? Number(line.trip.d.stt) : null).filter(value => value !== null);
    const jumbled = sheetStt.some((value, index) => index > 0 && value < sheetStt[index - 1]);
    const web = trips.filter(row => !row.deleted).length;
    const order = jumbled ? ` <span class="stt-order" title="Dòng xếp đúng thứ tự trên sổ gốc, STT cũng là số sổ gốc đã đánh. Bảng có đủ ${sttBase} dòng sổ gốc${web ? ` và ${web} chuyến trên web` : ''}.">· STT nhảy số theo sổ gốc, không thiếu dòng</span>` : '';
    const heading = `<h3>Chuyến trong tháng <span><i class="ph-dot">· </i>${sttBase + web} chuyến</span>${order}</h3>`;
    // SO-GON-07: tháng hiện tại hiện đủ cột phụ phí riêng, tháng cũ ẩn cột trống; bấm nút thì mọi tháng theo lựa chọn đó tới khi tải lại.
    // Nút ghi số cột sẽ ẩn/hiện để người dùng biết bảng đang thiếu cột nào.
    const feeToggle = !ctx.feeEmpty ? ''
      : `<button type="button" class="fee-cols-toggle" aria-pressed="${ctx.feeShowAll}">${ctx.feeShowAll ? `Ẩn ${ctx.feeEmpty} cột phí trống` : `Hiện ${ctx.feeEmpty} cột phí trống`}</button>`;
    // COT-PHU-PHI-03: "+ Cột phí" thêm cột cho sổ này (so-khach-v7-cot-phi-ui.js).
    const feeAdd = ctx.feeColumnAdd?.() ?? '';
    const toolbar = `<div class="trip-toolbar">${heading}${feeToggle}${feeAdd}<div class="trip-tools"></div></div>`;
    const body = `${payBlock}<tr class="month-body"><td class="trip-side" colspan="${columns.trip()}">`
      + `<table class="ledger-inner trip-list${columns.shipper() ? '' : ' no-shipper'}"><colgroup>${columns.tags(0, columns.trip())}</colgroup>`
      + `<tbody>${tripRows}</tbody></table></td></tr>`;
    const counted = [...legacyRows.filter(row => row.kind === 'trip'), ...trips.filter(trip => trip.status === 'confirmed')];
    const feeTotals = model.feeColumnTotals(counted.map(row => row.fee_lines ?? []), ctx.shownFeeIds);
    const vatTotal = model.vatTotal(trips, legacyRows);
    const partTotals = ctx.oceanId ? model.pricePartTotals(counted, ctx.oceanId) : null;
    const feeTotalCells = [...ctx.shownCols.map(col => partTotals && col in partTotals ? partTotals[col] : feeTotals.own[ctx.shownFeeIds.indexOf(col)]), feeTotals.otherVnd]
      .map((value, index) => num(value === null ? '' : model.formatVnd(value), ctx.oceanId && ctx.shownCols[index] === ctx.oceanId ? 'fee price-cut' : 'fee')).join('')
      + (columns.vat() ? num(vatTotal === null ? '' : model.formatVnd(vatTotal), 'vat') : '');
    return [`<section id="thang-${escape(key)}"><table class="ledger" aria-label="Sổ khách tháng ${monthLabel(key)}">`
      + `<colgroup>${columns.all()}</colgroup><tbody>`,
    monthBar(item, key, { debit, totals }).replace('Phát sinh <b>', `Phát sinh ${badge}<b>`),
    `${body}${sheetPendingRows(sheetRows, machineLocks.get(key) ?? key !== openKey)}${bookingMissingRows(bookingMissing(data, key, sheetRows))}${adjustmentRows(adjustments, active)}${ghostRows(key)}`,
    `${subtotalRow(item, { active, feeTotalCells, totals })}</tbody></table>${toolbar}</section>`].join(GAP);
  }

  // Chip một tháng trên thanh tháng (THANH-THANG-01, thay cách ghi năm của SK-N8): chữ luôn là "T9", năm đứng riêng ở nhãn
  // nhóm phía trước; chip đang xem chỉ đổi màu, không đổi chữ. Chấm cam là số việc chờ.
  function monthChip(item, data) {
    const key = monthKey(item.month);
    const end = item.end_of_month_vnd == null ? '–' : short(item.end_of_month_vnd);
    const work = monthWork(data, key);
    const todo = work.map(([count, what]) => `${count} ${what}`).join(' · ');
    const total = work.reduce((sum, [count]) => sum + count, 0);
    return `<a class="month-chip${key === selected ? ' on' : ''}" href="#thang-${escape(key)}" data-month="${escape(key)}" `
      + `${key === selected ? 'aria-current="true" ' : ''}`
      + `aria-label="Tháng ${monthLabel(key)} · còn nợ cuối tháng ${escape(end)}${todo ? ` · ${escape(todo)}` : ''}">`
      + `<span class="chip-name">T${Number(key.slice(5, 7))}</span>`
      + `${total ? `<span class="chip-work" title="${escape(todo)}" aria-hidden="true">${total}</span>` : ''}</a>`;
  }

  // THANH-THANG-01 (26/11/2026, người dùng chọn hướng A): thanh tháng là một dải liên tục chia nhóm theo năm, mỗi năm từ tháng
  // đầu của sổ (hoặc T1) tới tháng cuối của sổ (hoặc T12); tháng không có số liệu vẫn có ô mờ không bấm được để vị trí tháng cố
  // định và thấy rõ khoảng trống. Nhãn năm là nút thu/mở nhóm (sửa đổi cùng ngày). Mặc định: sổ không quá FIT_MONTHS tháng (vừa
  // một hàng ở 1280) mở hết; sổ dài hơn chỉ mở năm của tháng đang xem và năm mới nhất. Người bấm thu/mở năm nào thì nhớ trong tab.
  const FIT_MONTHS = 16;
  const yearOpen = new Map();
  const monthIndex = key => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  const keyOf = index => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
  function monthStrip(groups, data, open) {
    const byKey = new Map(groups.map(item => [monthKey(item.month), item]));
    const keys = [...byKey.keys()];
    if (!keys.length) return '';
    const [first, last] = [monthIndex(keys[0]), monthIndex(keys.at(-1))];
    const years = [...new Set(keys.map(key => key.slice(0, 4)))];
    const shown = new Set(last - first < FIT_MONTHS ? years : [keys.at(-1).slice(0, 4), (open ?? keys.at(-1)).slice(0, 4)]);
    return years.map(year => {
      const expanded = yearOpen.get(year) ?? shown.has(year);
      const current = (open ?? '').startsWith(year);
      const count = keys.filter(key => key.startsWith(year)).length;
      const cells = [];
      for (let index = Math.max(first, Number(year) * 12); index <= Math.min(last, Number(year) * 12 + 11); index += 1) {
        const key = keyOf(index);
        cells.push(byKey.has(key) ? monthChip(byKey.get(key), data)
          : `<span class="month-empty" title="Tháng ${monthLabel(key)} không có số liệu">T${index % 12 + 1}</span>`);
      }
      return `<span class="month-group${expanded ? '' : ' collapsed'}"><button type="button" class="month-year${current ? ' current' : ''}" `
        + `data-year="${year}" aria-expanded="${expanded}" title="${expanded ? 'Thu gọn' : 'Mở'} năm ${year} (${count} tháng có số liệu)">`
        + `${year} <span aria-hidden="true">${expanded ? '▾' : '▸'}</span></button>${cells.join('')}</span>`;
    }).join('');
  }
  // Thu/mở một năm ngay trên thanh, không vẽ lại sổ (chữ đang gõ ở tháng đang xem không mất); lần vẽ sau theo yearOpen.
  function toggleYear(button) {
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    yearOpen.set(button.dataset.year, expanded);
    button.closest('.month-group').classList.toggle('collapsed', !expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.title = `${expanded ? 'Thu gọn' : 'Mở'}${button.title.replace(/^(Thu gọn|Mở)/, '')}`;
    button.lastElementChild.textContent = expanded ? '▾' : '▸';
  }

  // Các bảng tháng và thanh chip tháng của một bản GET.
  function monthSections(data, active) {
    const { groups, openKey, outgoing } = bookMonths(data, active);
    // Khóa tháng chỉ còn chặn máy (BO-KHOA-THANG-01): chỉ để nói vì sao máy chưa tự thêm một chuyến Sheet.
    const machineLocks = new Map((data.month_locks ?? []).map(row => [monthKey(row.month), row.locked]));
    const historical = new Map();
    for (const row of data.legacy_rows ?? []) {
      const key = monthKey(row.month);
      if (!historical.has(key)) historical.set(key, []);
      historical.get(key).push(row);
    }
    const open = openMonths(data, groups, openKey);
    lastOpen = open;
    const book = { data, active, openKey, machineLocks, historical, outgoing };
    // Chỉ vẽ tháng đang xem (SO-GON-05).
    return { sections: groups.filter(item => monthKey(item.month) === open).map(item => monthSection(item, book)).join(''),
      chips: `<nav class="month-chips" aria-label="Các tháng của sổ">${monthStrip(groups, data, open)}</nav>` };
  }

  // ---- Chip tháng, tháng đang xem ----
  const sectionOf = key => root.querySelector(`#thang-${key}`);
  // Cuộn về đầu tháng (đầu sổ, dưới phần dính); lần cuộn tới ?month= lúc mở trang thì tức thì, vì lần vẽ lại ngay
  // sau đó (danh sách khách về) giữ vị trí cuộn đang có và sẽ cắt ngang một lần cuộn mượt.
  const scrollToMonth = (key, behavior = 'auto') => sectionOf(key)?.scrollIntoView({ block: 'start', behavior });
  // Bấm chip chỉ cuộn khi đầu tháng đã khuất dưới phần dính (đang đọc giữa tháng trước). Đầu tháng còn trong tầm nhìn thì để
  // yên: cuộn khi đó đẩy dải việc không dính phía trên (vd "n chuyến mới từ Sheet chờ duyệt") ra khỏi màn và kéo thanh chip lệch
  // khỏi chỗ con trỏ, mỗi lần đổi tháng trang lại trượt một đoạn (người dùng báo 10/12/2026).
  function revealMonth(key) {
    const section = sectionOf(key);
    if (section && section.getBoundingClientRect().top < (parseInt(getComputedStyle(section).scrollMarginTop, 10) || 0) - 1) scrollToMonth(key);
  }
  // Chuyển sang xem một tháng (vẽ lại); trả về true khi có vẽ lại. Phần khác gọi trước khi tìm một dòng của tháng.
  function showMonth(key) {
    if (!key || lastOpen === key) return false;
    selected = key;
    keepMonth(key);
    redraw();
    return true;
  }
  // Tháng đang xem nằm trên địa chỉ để F5, Back hay gửi link vẫn đúng tháng. Tham số của đúng một chuyến thì bỏ: giữ lại thì lần
  // mở sau theo tháng của chuyến đó, không theo tháng vừa chọn.
  function keepMonth(key) {
    const query = new URLSearchParams(location.search);
    query.set('month', key);
    for (const name of ['chuyen', 'nguon', 'phieu', 'cont', 'mo']) query.delete(name);
    try { window.history.replaceState(window.history.state, '', `${location.pathname}?${query}`); } catch { /* trình duyệt chặn thì chỉ mất chỗ nhớ */ }
  }
  // Người bấm sang tháng khác (chip, "Xem T7/2026" của ?loc=): tháng đang xem còn ô gõ dở thì báo và đứng yên, trả về false.
  function goMonth(key) {
    const section = lastOpen && key !== lastOpen ? sectionOf(lastOpen) : null;
    if (section && busyIn(section)) {
      showNotice(`Tháng ${monthLabel(lastOpen)} còn ô đang sửa hoặc câu hỏi chưa trả lời. Làm xong hoặc bấm Thôi rồi hãy sang tháng khác.`);
      return false;
    }
    showMonth(key);
    return true;
  }
  // Đổi tháng không được làm mất chữ đang gõ hay dòng hỏi đang mở ở tháng đang xem (khung Ghi phiếu thu nằm ngoài sổ, không
  // bị ảnh hưởng).
  function busyIn(section) {
    return [...section.querySelectorAll('.info-input,.money-input,.month-amount,.month-note,.saved-receipt-input')].some(input => input.value.trim())
      || section.querySelector('.review-prompt,.void-prompt,.move-ask,.month-adjustment-input,.paste-review');
  }
  root.addEventListener('click', event => {
    if (event.target.closest('.fee-cols-toggle')) { ctx.toggleFeeColumns(); return; }
    const missing = event.target.closest('.month-missing');
    if (missing) { ctx.showLoc('thieu-gia'); return; }
    const year = event.target.closest('.month-year');
    if (year) { toggleYear(year); return; }
    const chip = event.target.closest('.month-chip');
    if (!chip) return;
    event.preventDefault();
    const key = chip.dataset.month;
    if (!goMonth(key)) return;
    revealMonth(key);
    root.querySelector(`.month-chip[data-month="${key}"]`)?.focus({ preventScroll: true });
  });
  // Chip của tháng đang xem được tô (lúc vẽ); sổ nhiều tháng thì thanh chip cuộn ngang để chip đó luôn trong tầm nhìn.
  function markCurrent() {
    const bar = root.querySelector('.month-chips');
    const chip = bar?.querySelector('.month-chip.on');
    if (chip && (chip.offsetLeft < bar.scrollLeft || chip.offsetLeft + chip.offsetWidth > bar.scrollLeft + bar.clientWidth)) {
      bar.scrollLeft = chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
    }
  }
  // Sau mỗi lần vẽ: cuộn tới tháng của ?month= (một lần) rồi đưa chip tháng đang xem vào tầm nhìn.
  function monthsAfterRender() {
    if (typeof root.querySelectorAll !== 'function') return;
    if (scrollTarget && sectionOf(scrollTarget)) {
      scrollToMonth(scrollTarget, 'instant');
      scrollTarget = null;
    }
    markCurrent();
  }

  // Tháng sẽ vẽ của bản GET này (cùng luật monthSections): phần lõi cần trước khi dựng khung cột (SO-GON-07).
  function shownMonthKey(data) {
    const { groups, openKey } = bookMonths(data, data.status === 'active');
    return openMonths(data, groups, openKey);
  }
  // Tháng đang xem có phải tháng hiện tại (giờ VN của server) không: tháng hiện tại hiện đủ cột phí, tháng cũ ẩn cột trống (SO-GON-07).
  const shownMonthCurrent = data => data.status === 'active' && shownMonthKey(data) === (monthKey(data.today_month) || liveOpenMonth);

  Object.assign(ctx, { monthSections, monthsAfterRender, showMonth, goMonth, shownMonthKey, shownMonthCurrent });
};
;
/* Sổ khách V7 bản live — mở từ "Việc cần làm" ở Tổng quan: ?loc=thieu-gia|cho-kiem tô các chuyến cần xử lý và có nút
 * nhảy tới từng dòng. TIM-CONT-01 (28/11/2026): mở từ kết quả tìm số cont ở ô Tìm khách, ?cont=<số> tô chuyến web và dòng
 * chuyến sổ gốc có đúng số cont đó (bỏ khoảng trắng, gạch, không phân biệt hoa thường), cùng thanh và nút nhảy. HOI-LAM-01 mục 4
 * (8/12/2026): nút mở đúng chỗ của Hỏi đáp mở ?chuyen=<mã>[,<mã>…] (tối đa 20 mã chuyến web) tô đúng các chuyến bot nói tới. Không ẩn dòng nào, để số cộng trong tháng vẫn đọc đúng như sổ.
 * AUDIT-UX-1217 (QT-01): một việc của Việc cần làm mở đúng chuyến của nó: ?chuyen=<mã> (g<mã> là dòng sổ gốc) hay ?nguon=<16 ký tự
 * đầu dấu vân> (chuyến booking chưa vào sổ), kèm ?mo=ps|booking|viec để mở luôn hộp của việc đó và có đường về Việc cần làm. PT-01: một
 * dòng của Bảng thu mở đúng phiếu: ?phieu=<số phiếu> (g<mã> là khoản thu sổ gốc). Tách từ so-khach-v7-ui.js
 * (31/10/2026, DOM không đổi). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).loc = ctx => {
  'use strict';
  const { root, monthKey, monthLabel, redraw } = ctx;
  const LOC = {
    'thieu-gia': ['chuyến thiếu đơn giá', trip => trip.status === 'confirmed' && trip.is_missing_price === true],
    'cho-kiem': ['chuyến chờ kiểm', trip => trip.status === 'pending_review'],
  };
  // Chuyến chưa có đơn giá của cả sổ, theo tháng: [{ key, month, counted }]. Một luật cho nhãn "n chưa giá" của thanh tháng
  // (so-khach-v7-month-ui.js) và ?loc=thieu-gia, để bấm nhãn luôn tới đúng ngần ấy dòng. `counted`: dòng sổ gốc chưa có đơn giá
  // nhưng Sheet ghi sẵn Thành tiền nên vẫn nằm trong Phát sinh; chuyến web chưa có giá thì máy chủ không tính đồng nào.
  function missingPrice(data) {
    const legacy = (data.legacy_rows ?? []).filter(row => row.kind !== 'receipt' && row.current?.unit_price_vnd == null && !row.current?.deleted
      && (row.display?.flags ?? []).includes('MISSING_PRICE'))
      .map(row => ({ key: `legacy-${row.id}`, month: monthKey(row.month), counted: !/^0*$/.test(String(row.current?.counted_vnd ?? '')) }));
    const trips = (data.trips ?? []).filter(trip => !trip.deleted && LOC['thieu-gia'][1](trip))
      .map(trip => ({ key: `trip-${trip.id}`, month: monthKey(trip.month), counted: false }));
    return [...legacy, ...trips];
  }
  // Phát sinh đang gồm gì khi có chuyến chưa có giá.
  function missingPriceNote(items) {
    const counted = items.filter(item => item.counted).length, left = items.length - counted;
    if (!counted) return 'chưa cộng vào Phát sinh';
    return left ? `${left} chưa cộng vào Phát sinh, ${counted} tính theo Thành tiền của sổ gốc` : 'Phát sinh tính theo Thành tiền của sổ gốc';
  }
  const contKey = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const opened = new URLSearchParams(location.search);
  const contWanted = contKey(opened.get('cont'));
  const tripsWanted = new Set((opened.get('chuyen') ?? '').split(',').filter(id => /^g?[1-9]\d{0,11}$/.test(id)).slice(0, 20));
  const sourceWanted = /^[0-9a-f]{16}$/.exec(opened.get('nguon') ?? '')?.[0] ?? null;
  const payWanted = /^[A-Za-z0-9][\w.-]{0,39}$/.exec(opened.get('phieu') ?? '')?.[0] ?? null;
  const todoWork = ['ps', 'booking', 'viec'].find(name => name === opened.get('mo')) ?? null;   // mở từ Việc cần làm
  let locKind = opened.get('loc') ?? (tripsWanted.size || sourceWanted ? 'chuyen' : payWanted ? 'phieu' : contWanted ? 'cont' : null);
  let locJumped = false;
  // Khóa dòng "Đến dòng tiếp" đang đứng: sổ vẽ lại hay đổi tháng thì vẫn biết đang ở đâu trong danh sách.
  let locKey = null;
  let bookingOpen = todoWork === 'booking';
  if (bookingOpen) root.addEventListener?.('click', event => { if (event.isTrusted && event.target.closest('.sheet-diff,.loc-clear')) bookingOpen = false; }, true);
  // Dòng cần tô của ?loc= / ?cont= hiện tại: [khóa dòng của bảng tháng, tháng], cùng nhãn cho thanh việc.
  function targets(data) {
    if (locKind === 'chuyen') {
      const live = (data.trips ?? []).filter(trip => !trip.deleted && tripsWanted.has(String(trip.id))).map(trip => [`trip-${trip.id}`, trip.month]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted && tripsWanted.has(`g${row.id}`)).map(row => [`legacy-${row.id}`, row.month]);
      const waiting = (data.sheet_sync?.items ?? []).filter(row => sourceWanted && !row.existing_id && row.source_fingerprint?.startsWith(sourceWanted)).map(row => [`nguon-${sourceWanted}`, row.event_date]);
      return { label: todoWork ? 'chuyến mở từ Việc cần làm' : 'chuyến Hỏi đáp chỉ tới', rows: [...live, ...legacy, ...waiting] };
    }
    if (locKind === 'phieu' && payWanted) {
      const live = (data.receipts ?? []).filter(row => row.pid === payWanted && row.voided_by_event == null).map(row => [`phieu-${row.pid}`, row.date]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'receipt' && !row.current?.deleted && `g${row.id}` === payWanted).map(row => [`phieu-g${row.id}`, row.month]);
      return { label: 'phiếu mở từ Bảng thu', unit: 'phiếu', rows: [...live, ...legacy] };
    }
    if (locKind === 'cont' && contWanted) {
      const live = (data.trips ?? []).filter(trip => !trip.deleted && contKey(trip.container) === contWanted)
        .map(trip => [`trip-${trip.id}`, trip.month]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted
        && contKey(row.current?.container ?? row.display?.container) === contWanted).map(row => [`legacy-${row.id}`, row.month]);
      return { label: `chuyến số cont ${contWanted}`, rows: [...live, ...legacy] };
    }
    const rule = Object.hasOwn(LOC, locKind ?? '') ? LOC[locKind] : null;
    if (!rule) return null;
    if (locKind === 'thieu-gia') return { label: rule[0], rows: missingPrice(data).map(item => [item.key, item.month]) };
    return { label: rule[0], rows: (data.trips ?? []).filter(trip => !trip.deleted && rule[1](trip)).map(trip => [`trip-${trip.id}`, trip.month]) };
  }
  const rowOf = key => (key.startsWith('phieu-')
    ? root.querySelector(`td.receipt[data-pid="${CSS.escape(key.slice(6))}"],[data-legacy-pay="${CSS.escape(key.slice(6))}"]`)?.closest('tr')
    : root.querySelector(key.startsWith('nguon-') ? `[data-sheet-source="${key.slice(6)}"]` : `[data-row="${key}"]`));
  // Việc mở từ Việc cần làm vừa được người khác hay máy xử lý xong trong lúc sổ mở: chuyến vẫn còn, nói rõ để khỏi tìm tiếp.
  function workDone(data, keys) {
    const open = list => (list ?? []).some(item => keys.includes(`${item.target_kind ?? item.existing_kind}-${item.target_id ?? item.existing_id}`));
    if (todoWork === 'ps' && data.ps_fees && !data.ps_fees.unavailable) return open([...(data.ps_fees.ready ?? []), ...(data.ps_fees.review ?? [])]) ? '' : ' · phụ phí đã xử lý xong';
    if (todoWork === 'booking' && data.sheet_sync && !data.sheet_sync.unavailable && !sourceWanted) return open((data.sheet_sync.items ?? []).filter(item => !item.closed)) ? '' : ' · booking không còn khác sổ';
    return '';
  }
  // Trạng thái bảng Việc cần làm (bộ lọc, sổ, nhóm) trang đó lưu cho tab này, để "Về Việc cần làm" về đúng chỗ.
  function todoHref() {
    let query = '';
    try { query = sessionStorage.getItem('webdebit.viecDangXem') ?? ''; } catch { /* trình duyệt chặn bộ nhớ tab: về trang đầu */ }
    return `/viec-can-lam.html${/^\?[\w=&%.:-]*$/.test(query) ? query : ''}`;
  }
  // SO-GON-04: tháng có dòng cần xử lý tự hiện chi tiết (so-khach-v7-month-ui.js). Tháng có chuyến web đứng trước: mở từ Việc cần làm
  // (chỉ đếm chuyến web) phải tới đúng chuyến đó, không tới dòng sổ gốc của một tháng cũ.
  function locMonths(data) {
    const rows = targets(data)?.rows ?? [];
    return [...rows.filter(([key]) => key.startsWith('trip-')), ...rows].map(([, month]) => monthKey(month));
  }
  // Tháng gần tháng đang xem nhất còn dòng cần xử lý: lùi về trước đã, không có mới tới tháng sau.
  const nearestMonth = (months, shown) => months.filter(key => key < shown).at(-1) ?? months[0];
  // Gọi sau mỗi lần vẽ sổ: tô lại các dòng và dựng lại mục ?loc= trong thanh việc.
  // SK-N2 (audit 25/11/2026, người dùng chọn A): không còn dải riêng trên thẻ tháng; là một mục của thanh việc (SO-GON-06 (2)),
  // đứng ngay sau nút "Điền giá theo bảng" khi đang tô chuyến thiếu giá. Trang không có thanh việc thì vẫn đặt trên sổ như cũ.
  // Màn chỉ vẽ một tháng, nên câu luôn nói rõ phạm vi: tháng đang xem, các tháng khác, hay cả sổ (soát UX 17/12/2026 mục 1).
  function locAfterRender(data) {
    const found = targets(data);
    if (!found) return;
    const shown = ctx.shownMonthKey(data);
    // Chuyến booking chưa có ngày vẽ ngay ở tháng đang xem.
    const rows = found.rows.map(([key, month]) => [key, monthKey(month) || shown]).sort((a, b) => a[1].localeCompare(b[1]));
    const here = rows.filter(([, month]) => month === shown);
    const others = rows.filter(([, month]) => month !== shown);
    const hits = here.map(([key]) => rowOf(key)).filter(Boolean);
    hits.forEach(row => row.classList.add('loc-hit'));
    const bar = document.createElement('div');
    bar.className = 'loc-bar';
    bar.setAttribute('role', 'status');
    const clear = label => `<button type="button" class="loc-clear" aria-label="${label}" title="${label}">×</button>`;
    const back = todoWork ? `<a href="${ctx.escape(todoHref())}">Về Việc cần làm</a>` : '';
    const otherMonths = [...new Set(others.map(([, month]) => month))];
    if (hits.length) {
      const note = locKind === 'thieu-gia' ? `, ${missingPriceNote(missingPrice(data).filter(item => item.month === shown))}` : '';
      bar.innerHTML = `<span title="Các dòng này được tô vàng trong sổ"><b>${hits.length}</b> ${found.label} ở T${monthLabel(shown)}${note}${workDone(data, found.rows.map(([key]) => key))}`
        + `${others.length ? ` · ${others.length} ở tháng khác` : ''}</span><button type="button" class="loc-next">Đến dòng${rows.length > 1 || !(todoWork || found.unit) ? ' tiếp' : ''} ›</button>${back}${clear('Bỏ đánh dấu')}`;
    } else if (others.length) {
      const near = nearestMonth(otherMonths, shown);
      const count = others.filter(([, month]) => month === near).length;
      bar.innerHTML = `<span>T${monthLabel(shown)} không có ${found.label}. T${monthLabel(near)} còn <b>${count}</b> ${found.unit ?? 'chuyến'}`
        + `${others.length > count ? `, cả sổ còn <b>${others.length}</b>` : ''}</span>`
        + `<button type="button" class="loc-go" data-month="${near}">Xem T${monthLabel(near)} ›</button>${back}${clear('Đóng')}`;
    } else {
      bar.innerHTML = `<span>Sổ này không còn ${found.label}${todoWork ? ': chuyến đã xóa, sang sổ khác hoặc vừa xử lý xong' : found.unit ? ': phiếu đã hủy hoặc sang sổ khác' : ' ở tháng nào'}.</span>${back || (found.unit ? '<a href="/bang-thu.html">Về Bảng thu</a>' : '<a href="/dashboard-v7.html">Về Tổng quan</a>')}${clear('Đóng')}`;
    }
    const tasks = root.querySelector('.book-tasks');
    const price = tasks?.querySelector('.price-table-apply');
    if (price && locKind === 'thieu-gia') price.after(bar);
    else if (tasks) tasks.prepend(bar);
    else root.querySelector('.layout')?.before(bar);
    const go = ([key, month]) => {
      locKey = key;
      // Dòng ở tháng khác: sổ vẽ lại sang tháng đó (thanh này cũng dựng lại), rồi mới cuộn. Tháng đang xem còn ô gõ dở thì đứng yên.
      const moved = month !== shown;
      if (moved && !ctx.goMonth(month)) return;
      rowOf(key)?.scrollIntoView({ block: 'center' });
      if (moved) root.querySelector('.loc-bar .loc-next')?.focus({ preventScroll: true });
    };
    bar.querySelector('.loc-next')?.addEventListener('click', () => {
      const at = here.findIndex(([key]) => key === locKey);
      go(at < 0 ? here[0] : rows[(rows.findIndex(([key]) => key === locKey) + 1) % rows.length]);
    });
    bar.querySelector('.loc-go')?.addEventListener('click', event => go(rows.find(([, month]) => month === event.currentTarget.dataset.month)));
    bar.querySelector('.loc-clear').addEventListener('click', () => {
      locKind = null;
      const query = new URLSearchParams(location.search); for (const name of ['loc', 'cont', 'chuyen', 'nguon', 'phieu', 'mo']) query.delete(name);
      window.history.replaceState(null, '', `${location.pathname}?${query}`);
      root.querySelectorAll('tr.loc-hit').forEach(row => row.classList.remove('loc-hit'));
      root.querySelectorAll('.loc-bar').forEach(node => node.remove());
    });
    if (!locJumped && hits.length) {
      locJumped = true;
      go(here[0]);
      // Mở luôn hộp của việc vừa bấm; chỉ mở để xem, không ghi quyết định nào.
      if (todoWork === 'ps') ctx.psOpen?.(hits[0].dataset.row);
    }
    // Khung đối chiếu booking mất khi sổ vẽ lại (danh sách khách về muộn, tự cập nhật): mở lại tới khi người dùng tự đóng.
    if (bookingOpen && hits.length) hits[0].querySelector('.sheet-diff[aria-expanded="false"]')?.click();
  }
  // Bấm "n chưa có giá" trên thanh tháng (so-khach-v7-month-ui.js): mở ?loc= ngay trong trang, không tải lại —
  // ghi loc= lên địa chỉ rồi vẽ lại: tháng có dòng cần xử lý tự hiện chi tiết, dòng được tô và sổ nhảy tới dòng đầu như link cũ.
  function showLoc(kind) {
    if (!Object.hasOwn(LOC, kind)) return;
    locKind = kind; locJumped = false; locKey = null;
    const query = new URLSearchParams(location.search); query.set('loc', kind);
    window.history.replaceState(window.history.state, '', `${location.pathname}?${query}`);
    redraw();
  }
  Object.assign(ctx, { locAfterRender, locMonths, showLoc, missingPrice, missingPriceNote });
};
;
/* Sổ khách V7 bản live — công thức của ô máy tính, như Excel (CONG-THUC-O-01, specs/v7-cong-thuc-o.md). Bấm (hay đi bàn phím tới) ô
 * Thành tiền, VAT hoặc DV hải quan: công thức một dòng hiện ngay dưới ô, mỗi số một màu và ô cùng hàng mà số đó lấy từ đó viền cùng
 * màu. Chỉ để xem: không sửa, không gửi lệnh. Số lấy từ model.cellFormula, hàm đó chỉ trả khi cộng lại đúng bằng số đang hiện. */
(window.SoKhachV7LiveParts ??= {}).formula = ctx => {
  'use strict';
  const { root, model, escape, feeTypeName } = ctx;
  // Ô máy tính của một hàng chuyến. Ô Nội địa cùng lớp price-part nhưng người gõ, nhận ra bằng data-fee-type.
  const CELLS = { customs: 'td.price-part:not([data-fee-type])', vat: 'td.vat', amount: 'td.trip-amount' };
  const SOURCES = { price: 'td.unit-price', customs: CELLS.customs, other: 'td.fee-other', vat: CELLS.vat };
  const nameOf = key => ({ ...model.PART_NAMES, price: ctx.shownCols.includes('customs') ? model.PACKAGE_PRICE : 'Đơn giá', other: 'Khác', vat: 'VAT' })[key] ?? feeTypeName(key);
  const COLORS = 6;
  let box = null, open = null;

  function formulaAfterRender() {
    hide();
    for (const row of root.querySelectorAll?.('.trip-list tr[data-row]') ?? []) {
      for (const selector of Object.values(CELLS)) {
        const td = row.querySelector(selector);
        // Ô trống, "–", "…" đang lưu hay nhãn "chờ kiểm" không phải số thì không có công thức.
        if (!td || !/\d/.test(td.textContent)) continue;
        td.classList.add('calc');
        td.tabIndex = 0;
      }
    }
  }
  function formulaOf(td) {
    const info = ctx.feeTarget?.(td.closest('tr[data-row]').dataset.row.replace('-', ':'));
    const name = Object.keys(CELLS).find(key => td.matches(CELLS[key]));
    return info && model.cellFormula(name, info, { shownFeeIds: ctx.shownFeeIds, shownCols: ctx.shownCols, oceanId: ctx.oceanId,
      vatBase: model.vatAt(ctx.snapshot?.vat, String(info.row.month ?? '').slice(0, 7)), feeTypes: ctx.feeTypes });
  }
  function show(td) {
    hide();
    const row = td.closest('tr[data-row]');
    const found = formulaOf(td);
    const keys = found ? [...new Set(found.terms.map(term => term.key))] : [];
    const color = key => `calc-${keys.indexOf(key) % COLORS + 1}`;
    for (const key of keys) row.querySelector(SOURCES[key] ?? `td[data-fee-type="${key}"]`)?.classList.add('calc-src', color(key));
    if (!box) {
      box = document.createElement('div');
      box.id = 'cong-thuc-o';
      box.className = 'calc-box';
      document.body.append(box);
    }
    const sum = (found?.terms ?? []).map((term, index) => {
      const minus = term.vnd < 0n;
      return `${index ? (minus ? ' − ' : ' + ') : minus ? '−' : ''}<b class="${color(term.key)}"><span class="calc-name">${escape(nameOf(term.key))} </span>${model.formatVnd(minus ? -term.vnd : term.vnd)}</b>`;
    }).join('');
    box.innerHTML = !found ? 'Số ghi sẵn, không cộng từ các ô'
      : `= ${found.rate && found.terms.length > 1 ? `(${sum})` : sum}${found.rate ? ` × ${found.rate}%` : ''}`;
    td.classList.add('calc-on');
    td.setAttribute('aria-describedby', box.id);
    open = td;
    place();
  }
  function hide() {
    if (!open) return;
    open.classList.remove('calc-on');
    open.removeAttribute('aria-describedby');
    for (const td of open.closest('tr')?.querySelectorAll('td.calc-src') ?? []) {
      td.classList.remove('calc-src', ...Array.from({ length: COLORS }, (_, index) => `calc-${index + 1}`));
    }
    open = null;
    box.hidden = true;
  }
  // Ngay dưới ô, thẳng mép phải; sát đáy màn thì lên trên. Cuộn tới khi ô khuất (sau hàng tiêu đề dính) thì ẩn, cuộn lại thì hiện.
  function place() {
    if (!open) return;
    const at = open.getBoundingClientRect();   // khung rộng theo chữ (max-content), không theo vị trí cũ
    const seen = document.elementFromPoint(at.left + 4, at.top + at.height / 2);
    box.hidden = !(seen && open.contains(seen));
    if (box.hidden) return;
    const below = at.bottom + 3;
    box.style.left = `${Math.max(8, Math.min(at.right, innerWidth - 8) - box.offsetWidth)}px`;
    box.style.top = `${below + box.offsetHeight > innerHeight ? at.top - box.offsetHeight - 3 : below}px`;
  }

  root.addEventListener('click', event => {
    const td = event.target.closest('td.calc');
    if (td && !event.target.closest('button')) show(td);
  });
  // Đi bằng bàn phím (Tab, mũi tên lên xuống) thì hiện ngay khi tới ô, như Excel. Bấm chuột chờ nhả nút, để kéo chọn vùng không vướng.
  root.addEventListener('focusin', event => {
    if (event.target.matches('td.calc:focus-visible')) show(event.target);
  });
  root.addEventListener('focusout', event => { if (event.target === open) hide(); });
  root.addEventListener('keydown', event => {
    if (!event.target.matches?.('td.calc')) return;
    if (event.key === 'Escape' && open) { event.preventDefault(); hide(); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); show(event.target); }
  });
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', place);
  }
  Object.assign(ctx, { formulaAfterRender });
};
;
/* Sổ khách V7 bản live — phần trái đầu trang: tên khách ▾ và mặt hàng của sổ, cùng cách đóng menu ⋯. Trang khách chỉ còn Sổ: ba thẻ Tình hình, Trao đổi,
 * Hồ sơ và thanh thẻ đã bỏ (BO-THE-KHACH-01); link cũ còn the= thì vẫn mở Sổ vì không phần nào đọc tham số đó.
 * Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).head = ctx => {
  'use strict';
  const { root, live, customerId, escape } = ctx;
  const { fold, commodityText, transportText } = CongNoFormat;
  // Ô tìm khách lên thanh trên như các trang khác (audit UX 4.1) để đầu trang đủ chỗ; dời ngay lúc cài (sổ đọc lỗi vẫn tìm được
  // khách khác), giữ trình nghe của so-khach-v7-api.js.
  const picker = document.querySelector('#customer-picker'), topbar = document.querySelector('.topbar');
  if (picker?.id === 'customer-picker' && topbar) {
    topbar.append(picker);
    picker.classList.add('in-bar');
    picker.setAttribute('popover', 'auto');
    const search = picker.querySelector('#customer-search');
    search.setAttribute('autofocus', '');
    search.placeholder = 'Gõ tên khách, mặt hàng hoặc số cont';
    search.addEventListener('focus', () => search.select());
  }

  // "Tên ▾" (SO-GON-08 mục 10 bỏ chữ "Sổ khách /": menu trái đã cho biết đang ở Sổ khách), bấm mở hộp đổi khách. Tên viết đủ, không
  // cắt (audit P1-1): tên dài thì xuống dòng. SO-GON-08 mục 23: dòng nhỏ dưới tên là mặt hàng · cảng/bộ của sổ (một sổ một mặt hàng,
  // V7-MH), cùng chữ với khung Ghi phiếu thu. Chưa tải được danh sách khách thì không ghi gì, không đoán là chưa phân loại.
  function goods(row) {
    if (!row) return '';
    const noMode = fold(row.commodity) === 'sau rieng' && !transportText(row.transport_mode);   // chỉ sầu riêng phải tách cảng/bộ
    const text = noMode ? `${row.commodity} · chưa ghi cảng/bộ` : commodityText(row.commodity, row.transport_mode);
    return `<span class="page-goods${noMode || !row.commodity ? ' missing' : ''}">${escape(text)}</span>`;
  }
  function pageHead() {
    const label = live.customerName(customerId) ?? `#${customerId}`;
    const row = live.customerRow?.(customerId);
    const name = String(row?.display_name ?? row?.name ?? '');
    // Hai sổ trùng nhãn thì nhãn có thêm " · sổ <id>" (customerLabels): giữ phần đó để phân biệt.
    const shown = name && label.startsWith(`${name} · `) ? `${name}${/ · sổ \d+$/.exec(label)?.[0] ?? ''}` : label;
    return '<div class="page-who"><button type="button" class="customer-switch" popovertarget="customer-picker" title="Đổi sang khách khác">'
      + `<span><span class="page-name" role="heading" aria-level="1">${escape(shown)}</span>${goods(row)}</span>`
      + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>';
  }

  // Menu ⋯ đóng khi bấm ra ngoài (gồm cả bấm chip tháng) hoặc bấm Esc; Esc trả tiêu điểm về nút ⋯. Sổ tự vẽ lại thì menu vẫn mở.
  const closeMore = () => {
    const more = root.querySelector('.page-more[open]');
    if (more) more.open = false;
    return more;
  };
  document.addEventListener('click', event => { if (!event.target.closest?.('.page-more')) closeMore(); }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const more = closeMore();
    if (!more) return;
    event.preventDefault();
    event.stopPropagation();
    more.querySelector('summary').focus();
  }, true);

  Object.assign(ctx, { pageHead });
};
;
// @ts-check
/* Sổ khách bản live: chia bề ngang cho các cột của bảng chuyến (SO-GON-08, gói 3). Hàm thuần; so-khach-v7-ui.js gọi mỗi lần
 * vùng sổ đổi bề ngang. Không đổi bộ cột, thứ tự cột hay bề ngang tối thiểu của từng cột.
 *
 * Khung chính 1280×560 (và 1265 khi có thanh cuộn): tới mốc REF_FIT, chỗ dư chia như trước gói 3 (Shipper khoảng 2/5, Tuyến
 * phần còn lại); thiếu chỗ thì Tuyến nhường tới 110px, Shipper giữ tối thiểu SHIPPER_MIN (SO-GON-08 mục 20, gói 8: 20px Đơn giá
 * bớt ra thành của Shipper, trước Shipper bị ép tới 70px và chữ chủ hàng thành "…").
 * Phần rộng hơn mốc (màn rộng) chia theo thứ tự:
 *   1. Cột phí riêng: được trước, tới khi tên loại phí nằm trên một dòng. Cột cần ít được trước, để nhiều tên vừa một dòng nhất.
 *   2. Tuyến và Shipper tới mức trần, để chúng không ăn hết chỗ dư.
 *   3. Phần còn lại chia đều cho mọi cột trừ STT; phần lẻ cho Tuyến. */
const SoKhachV7ChiaCot = (() => {
  'use strict';
  const ROUTE_MAX = 300;
  const SHIPPER_MAX = 240;
  const SHIPPER_MIN = 90;
  // Bề ngang dành cho cột ở khổ 1280 có thanh cuộn: vùng sổ đo được khoảng 1175px, trừ 28px lề; chừa thêm cho sai số phông chữ.
  const REF_FIT = 1160;

  /**
   * @param {number[]} base bề ngang tối thiểu của từng cột
   * @param {{ fit: number, route: number, shipper?: number, fees?: Array<{ index: number, need: number }> }} opts
   *   fit: bề ngang dành cho các cột (vùng sổ trừ lề); 0 khi chưa đo được. fees: cột phí riêng và bề ngang cần cho tên một dòng.
   * @returns {number[]}
   */
  function spread(base, { fit, route, shipper = -1, fees = [] }) {
    const wide = base.slice();
    const total = () => wide.reduce((sum, value) => sum + value, 0);
    const spare = Math.floor(fit) - total();
    if (spare < 0 || Math.floor(fit) <= REF_FIT) {
      // Không rộng hơn khung 1280: đúng phép chia trước gói 3, kể cả 10px Shipper lấy của Tuyến khi không dư chỗ.
      const extra = Math.max(0, spare);
      const share = shipper >= 0 ? Math.floor(extra / 2.4 + 10) : 0;
      if (shipper >= 0) wide[shipper] += share;
      wide[route] += extra - share;
      if (fit && spare < 0) {
        const fromRoute = Math.min(-spare, wide[route] - 110);
        wide[route] -= fromRoute;
        if (shipper >= 0) wide[shipper] -= Math.max(0, Math.min(-spare - fromRoute, wide[shipper] - SHIPPER_MIN));
      }
      return wide;
    }
    // Rộng hơn khung 1280: phần tới mốc chia như cũ, phần vượt mốc theo thứ tự ở đầu file.
    const old = Math.max(0, REF_FIT - total());
    const share = shipper >= 0 ? Math.min(old, Math.floor(old / 2.4 + 10)) : 0;
    if (shipper >= 0) wide[shipper] += share;
    wide[route] += old - share;
    let rest = spare - old;
    const wants = fees.map(fee => ({ index: fee.index, more: Math.max(0, Math.ceil(fee.need) - wide[fee.index]) }))
      .filter(fee => fee.more > 0).sort((a, b) => a.more - b.more);
    for (const fee of wants) {
      const give = Math.min(fee.more, rest);
      wide[fee.index] += give;
      rest -= give;
    }
    const routeRoom = Math.max(0, ROUTE_MAX - wide[route]);
    const shipperRoom = shipper >= 0 ? Math.max(0, SHIPPER_MAX - wide[shipper]) : 0;
    const pair = Math.min(rest, routeRoom + shipperRoom);
    let toShipper = shipper >= 0 ? Math.min(shipperRoom, pair, Math.floor(pair / 2.4 + 10)) : 0;
    const toRoute = Math.min(routeRoom, pair - toShipper);
    toShipper = Math.min(shipperRoom, pair - toRoute);
    wide[route] += toRoute;
    if (shipper >= 0) wide[shipper] += toShipper;
    rest -= toRoute + toShipper;
    if (rest > 0) {
      const each = Math.floor(rest / (wide.length - 1));
      for (let index = 1; index < wide.length; index += 1) wide[index] += each;
      wide[route] += rest - each * (wide.length - 1);
    }
    return wide;
  }

  // Tên cột phí riêng là nút mở menu: chữ đậm 14px, đệm ô 5px mỗi bên, đệm nút 6px mỗi bên và viền, dấu ▾ cùng khoảng cách.
  const FEE_HEAD_PAD = 40;
  /** @type {CanvasRenderingContext2D | null | undefined} */
  let pen;
  /** Bề ngang chữ theo phông; null khi không đo được (chạy ngoài trình duyệt). */
  function measure(text, font) {
    if (!font) return null;
    if (pen === undefined) pen = globalThis.document?.createElement('canvas')?.getContext?.('2d') ?? null;
    if (!pen) return null;
    pen.font = font;
    return pen.measureText(text).width;
  }
  /** Bề ngang cần để tên cột phí nằm một dòng; không đo được chữ thì ước theo số ký tự. */
  function feeHeadWidth(name, font = '') {
    const text = String(name ?? '');
    const width = measure(text, font);
    return width === null ? text.length * 8 + FEE_HEAD_PAD : Math.ceil(width) + FEE_HEAD_PAD;
  }

  // Sổ có bảng giá: ô Đơn giá in số hàng trăm triệu và nhãn "≠ bảng" (13px đậm, cách số 6px) cùng dòng, hoặc lý do thiếu giá
  // thay số; đệm ô 10px mỗi bên. Segoe UI vừa PRICE_TABLE_MIN; phông rộng hơn (DejaVu trên Linux) thì cột rộng theo chữ đo được.
  const PRICE_TABLE_MIN = 136;
  /** @param {string} family phông của sổ (rỗng: không đo, dùng mức tối thiểu) */
  function priceTableWidth(family = '') {
    const number = measure('500.000.000', family && `400 14px ${family}`);
    const tag = measure('≠ bảng', family && `600 13px ${family}`);
    const reason = measure('ngoài ngày có giá', family && `600 14px ${family}`);
    if (number === null || tag === null || reason === null) return PRICE_TABLE_MIN;
    return Math.max(PRICE_TABLE_MIN, Math.ceil(Math.max(number + 6 + tag, reason)) + 22);
  }

  /**
   * Bề ngang tối thiểu của từng cột, theo thứ tự cột của bảng chuyến. Cột STT có ô tích trước số thứ tự; cột Thành tiền chừa lề
   * phải cho nút ⋯ cuối dòng (36px + đệm, NUT-XOA-DONG-02). Cột phí đủ cho tổng in đậm cỡ "117.000.000" cộng đệm hai bên; cột
   * phí trống chỉ cần chỗ cho tên loại hai dòng và dấu "–" (COT-PHU-PHI-01). Thiếu chỗ thì Tuyến và Shipper nhường (spread).
   * ocean: sổ có cột Cước tàu (COT-CUOC-TAU-01) bớt 12px STT, 16px Hãng tàu, 8px Đơn giá có bảng giá (giá của sổ ít hơn một chữ
   * số) để ô Cước tàu nằm trọn trong khung 1265 khi chưa cuộn; cột phí riêng của sổ còn trống rộng 78px cho "Phí phát sinh".
   * @param {{ shipper: boolean, consignee: boolean, vat: boolean, priceTable: boolean, family?: string, empty: boolean[], book: boolean[], ocean: boolean }} opts
   * @returns {number[]}
   */
  function baseWidths({ shipper, consignee, vat, priceTable, family, empty, book, ocean }) {
    const price = priceTable ? priceTableWidth(family) - (ocean ? 8 : 0) : 116;
    return [ocean ? 48 : 60, 116, ocean ? 72 : 88, ...(shipper ? [90] : []), ...(consignee ? [90] : []), 92, 150, price,
      ...empty.map((none, index) => !none ? 100 : ocean && book[index] ? 78 : 60), 100, ...(vat ? [104] : []), 160];
  }

  return { spread, baseWidths, feeHeadWidth, priceTableWidth, ROUTE_MAX, SHIPPER_MAX, SHIPPER_MIN, PRICE_TABLE_MIN, REF_FIT };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7ChiaCot;
;
/* Bản xem sổ khách ẩn danh: chỉ lấy số tiền từ SoKhachV7Model.
 * Bản live (initLive) chỉ giữ trạng thái, dựng ctx, vẽ đầu sổ và tự làm mới; mỗi vùng màn hình do một phần
 * so-khach-v7-*-ui.js vẽ, theo hợp đồng ctx ở so-khach-v7-ctx.js. */
(() => {
  'use strict';
  const live = window.SoKhachV7Api;
  const book = live ? null : structuredClone(SO_KHACH_V7_MAU);
  const model = { ...SoKhachV7Model, ...SoKhachV7PhiModel };
  const root = document.querySelector('#app');
  const suppliedToday = new URLSearchParams(location.search).get('today');
  let today = '2026-10-19';
  if (suppliedToday && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(suppliedToday)
    && !Number.isNaN(Date.parse(`${suppliedToday}T00:00:00Z`))) today = suppliedToday;
  const openMonth = today.slice(0, 7);
  const months = live ? [] : [...book.months].sort((a, b) => a.key.localeCompare(b.key));
  const locks = Object.fromEntries(months.map(month => [month.key, month.key !== openMonth]));
  const history = [];
  let historyOpen = false;
  let monthPrompt = null;
  // Thoát HTML và nhãn tháng "7/2026" dùng chung (CongNoFormat); các phần nhận qua ctx dưới tên escape/monthLabel.
  const { esc: escape, monthLabel, loadError } = CongNoFormat;
  const sheetFieldLabel = field => ({ carrier: 'Hãng tàu', shipper: 'Shipper', event_date: 'Ngày chuyến', origin: 'Điểm đi',
    destination: 'Điểm đến', booking: 'Booking' }[field] || field);
  const resolvableSheetFields = new Set(['carrier', 'shipper', 'origin', 'destination', 'event_date', 'booking']);
  const money = amount => amount === null || amount === undefined ? '–' : model.formatVnd(amount);
  const fieldMoney = amount => amount === null || amount === undefined ? '–' : model.formatVnd(model.parseVnd(amount));
  const outstanding = model?.formatOutstanding;
  // SO-GON-02 (29/10/2026): bản live bỏ cột "Còn nợ cộng dồn" (luôn trống); còn nợ cuối tháng ở thanh tháng.
  // SO-GON-03 (29/10/2026): mỗi số tiền của tháng hiện một lần — thanh tháng chỉ ghi còn nợ cuối tháng (rê chuột xem
  // cách tính), dòng Tổng tháng chỉ cộng cột (phụ phí, Thành tiền, Đã thu).
  // PHU-PHI-01: bản live có các cột phụ phí riêng của sổ chen giữa Đơn giá và Khác, nên số cột đổi theo sổ (useLiveColumns).
  // COT-PHU-PHI-01: không giới hạn số cột riêng (mặc định bảy).
  let labels = live
    ? ['STT', 'Số container', 'Hãng tàu', 'Shipper', 'Ngày chuyến', 'Nơi đi', 'Nơi đến', 'Đơn giá', 'Khác', 'Thành tiền', 'Ngày trả', 'Hình thức',
      'Số tiền trả']
    : ['STT', 'Số container', 'Hãng tàu', 'Ngày chuyến', 'Nơi đi', 'Nơi đến', 'Đơn giá', 'Phụ phí', 'Thành tiền', 'Ngày trả', 'Hình thức',
      'Số tiền trả', 'Còn nợ cộng dồn'];
  let wide = live ? [52, 148, 104, 188, 104, 118, 118, 128, 116, 148, 124, 124, 224] : [52, 148, 104, 104, 118, 118, 128, 116, 148, 112, 112, 150, 158];
  const colTags = (from, to) => wide.slice(from, to).map((width, index) => `<col style="width:${width}px" class="col-${from + index}">`).join('');
  let widths = colTags(0, wide.length);
  let ownCount = 0;
  let ownTypeIds = [];   // mã loại của từng cột riêng đang hiện: tên cột là nút mở menu cột (COT-PHU-PHI-02)
  let bookOnly = [];   // cột đang hiện nào là cột chỉ của sổ này, sau bộ chung (COT-PHU-PHI-03)
  let ownEmpty = [];   // cột riêng chưa có khoản nào trong sổ: hẹp, tên loại chữ nhỏ hai dòng (COT-PHU-PHI-01)
  let feeOver = false;   // cột vẫn không vừa vùng sổ: bảng chuyến cuộn ngang trong khung, không cắt mất cột
  const tight = false;
  let showShipper = true;
  let showConsignee = false;   // CONSIGNEE-01: cột Consignee sau Shipper, chỉ ở sổ máy chủ gửi phần `consignee`
  let showVat = false;   // VAT-SO-01: sổ có mốc VAT thì thêm cột "VAT 8%" trước Thành tiền
  const shipperCell = html => showShipper ? html : '';
  const consigneeCell = html => showConsignee ? html : '';
  // SK-N5: sổ chuyến bộ (transport_mode BO của khách) ghi biển số ở ô carrier nên cột tên "Xe"; chưa biết loại sổ thì giữ "Hãng tàu".
  function useLiveColumns(ownNames, shipper = true, ownUsed = ownNames.map(() => true), carrier = 'Hãng tàu', vat = false, ownIds = [],
    ownBook = ownNames.map(() => false), consignee = false, priceTable = false) {
    showShipper = shipper;
    showConsignee = consignee;
    showVat = vat;
    ownCount = ownNames.length;
    ownTypeIds = ownIds;
    bookOnly = ownBook;
    const price = ownIds.includes('customs') ? model.PACKAGE_PRICE : 'Đơn giá';
    labels = ['STT', 'Số container', carrier, ...(shipper ? ['Shipper'] : []), ...(consignee ? ['Consignee'] : []), 'Ngày chuyến', 'Tuyến',
      price, ...ownNames, 'Khác',
      ...(vat ? ['VAT 8%'] : []), 'Thành tiền'];
    ownEmpty = ownNames.map((_, index) => !ownUsed[index]);
    const family = globalThis.getComputedStyle?.(root)?.fontFamily;
    wide = SoKhachV7ChiaCot.baseWidths({ shipper, consignee, vat, priceTable, family, empty: ownEmpty, book: ownBook, ocean: ownIds.includes('domestic') });
    // SO-GON-08 gói 3: chỗ dư cho tên cột phí một dòng trước, Tuyến và Shipper có trần (so-khach-v7-chia-cot.js).
    const font = family ? `600 14px ${family}` : '';
    const fees = ownNames.map((name, index) => ({ index: labels.indexOf(price) + 1 + index, need: SoKhachV7ChiaCot.feeHeadWidth(name, font) }));
    // Chỗ cho cột = vùng sổ trừ lề bảng 14px và viền thẻ 1px mỗi bên; Đơn giá 116px, sổ có bảng giá 136px (SO-GON-08 gói 8).
    wide = SoKhachV7ChiaCot.spread(wide, { fit: fitWidth ? Math.floor(fitWidth) - 30 : 0, route: labels.indexOf('Tuyến'), shipper: shipper ? 3 : -1, fees });
    // Vẫn không vừa (nhiều cột riêng ở màn 1280): bảng chuyến cuộn ngang trong khung như màn hẹp; tiêu đề cột đi cùng bảng.
    feeOver = Boolean(fitWidth) && wide.reduce((sum, value) => sum + value, 0) + 30 > Math.floor(fitWidth);
    widths = colTags(0, wide.length);
  }
  let fitWidth = 0;
  // MO-SO-NHANH-04: vùng sổ đo được bề ngang khác (lần vẽ đầu chưa biết, mở/đóng khung bên) thì chỉ bề ngang cột đổi: sửa tại chỗ
  // các <col class="col-N"> thay vì dựng lại cả sổ. Bảng chuyển sang hay thôi cuộn ngang (fee-over đổi cấu trúc khung bảng chuyến,
  // renderShell) thì trả false để vẽ lại như cũ.
  function refitColumns(width, args) {
    const wasOver = feeOver;
    fitWidth = width;
    useLiveColumns(...args);
    if (feeOver !== wasOver) return false;
    for (const col of root.querySelectorAll('col[class^="col-"]')) {
      const index = Number(col.className.slice(4));
      if (Number.isInteger(index) && wide[index] !== undefined) col.style.width = `${wide[index]}px`;
    }
    pinReceipts();   // chữ rê chuột của ô bị cắt "…" tính lại theo bề ngang mới
    return true;
  }
  // Chỉ số cột: chuyến 0..tripCols-1 (cụm phụ phí từ feeStart()). Bản fixture còn ba cột phiếu thu ở cuối; bản live không
  // (SO-GON-06: phiếu thu là khối riêng ở đầu tháng).
  const tripCols = () => live ? labels.length : labels.length - 3;
  // Cột phụ phí riêng đầu tiên (ngay sau Đơn giá): 8 khi có cột Shipper, 7 khi không, thêm 1 khi có cột Consignee. Cột VAT (nếu có) nằm giữa Khác và Thành tiền.
  const feeStart = () => tripCols() - ownCount - 2 - (live && showVat ? 1 : 0);
  // Khung cột cho các phần vẽ bản live (ctx.columns): luôn đọc bố cục hiện tại, useLiveColumns đổi nó mỗi lần vẽ.
  // Ba cột của bảng phiếu thu đầu tháng (SO-GON-06): ngày trả, hình thức, số tiền kèm tham chiếu và tháng trừ nợ.
  const payTags = () => [190, 150, 300].map((width, index) => `<col style="width:${width}px" class="pay-col-${index}">`).join('');
  const columns = { count: () => labels.length, trip: tripCols, feeStart, unitPrice: () => feeStart() - 1, tags: colTags,
    all: () => widths, shipper: () => showShipper, consignee: () => showConsignee, vat: () => live && showVat, shipperCell, consigneeCell, payTags };
  const cell = (value, classes = '') => `<td class="${classes}">${escape(value)}</td>`;
  const num = (value, classes = '') => cell(value, `num ${classes}`);
  const empty = (classes = '') => `<td class="${classes}"></td>`;
  const methods = ['THU TIỀN', 'CẤN TRỪ', 'ỨNG TRƯỚC', 'KHÁC'];
  let notice = '';
  let voidPrompt = null;

  function log(type, description, reason = '') {
    history.unshift({ time: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }), type, description, reason });
  }

  function reallocate(plan = model.planReallocation(book)) {
    const old = new Map(months.flatMap(month => month.receipts.filter(receipt => receipt.voided === null)
      .map(receipt => [receipt.pid, new Set(months.filter(item => item.receipts.some(line => line.pid === receipt.pid && line.voided === null))
        .map(item => item.key))])));
    for (const month of months) month.receipts = month.receipts.filter(receipt => receipt.voided !== null);
    for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts.push(line.receipt);
    const changed = plan.changedPids.map(pid => {
      const before = [...(old.get(pid) ?? [])].map(monthLabel).join(', ');
      const after = months.filter(month => month.receipts.some(receipt => receipt.pid === pid && receipt.voided === null))
        .map(month => monthLabel(month.key)).join(', ');
      return `${pid}: tháng ${before} → tháng ${after}`;
    });
    if (changed.length) log('Phân bổ lại', changed.join(' · '));
    notice = plan.changedPids.length
      ? `Đã phân bổ lại khoản thu theo nợ cũ trước: ${plan.changedPids.join(', ')}` : '';
  }

  function editCell(value, field, index, month, classes = '') {
    const what = field === 'unitPriceVnd' ? 'đơn giá' : 'phụ phí';
    return `<td class="num editable ${classes}" tabindex="0" role="button" aria-label="Sửa ${what} dòng ${index + 1} tháng ${monthLabel(month.key)}" `
      + `data-month="${month.key}" data-index="${index}" data-field="${field}">${escape(value)}</td>`;
  }

  function referenceFields(scope = root) {
    const reference = scope.querySelector('.receipt-reference')?.value.trim();
    return reference ? { reference } : {};
  }

  function referenceLine(receipt, entry = false) {
    if (!receipt && !entry) return '';
    const voided = receipt && (receipt.voided != null || receipt.voided_by_event != null);
    const reference = receipt
      ? `<td colspan="3" class="pay receipt receipt-edit${voided ? ' voided' : ''}" data-pid="${escape(receipt.pid)}" data-field="reference" `
        + `tabindex="${voided ? '-1' : '0'}" role="button" aria-label="Sửa tham chiếu ${escape(receipt.pid)}">`
        + `Tham chiếu: ${escape(receipt.reference || '–')}</td>`
      : '<td colspan="3" class="pay"><label>Tham chiếu <input class="receipt-reference" aria-label="Tham chiếu" maxlength="500" '
        + 'placeholder="Tùy chọn: số giao dịch, ngoại tệ/tỷ giá…"></label></td>';
    return `<tr class="reference-row"><td colspan="9"></td>${reference}<td></td></tr>`;
  }

  function renderLine(trip, receipt, index, month) {
    const result = trip ? model.tripAmount(trip) : null;
    const feeOnly = result?.isFeeOnly;
    const missing = result?.isMissingPrice;
    const pending = trip?.status === 'pending_review';
    const open = month.key === openMonth;
    const entry = open && index === month.receipts.length;
    let payCells;
    if (receipt) {
      const voided = receipt.voided !== null, pid = escape(receipt.pid), tab = receipt.voided === null ? '0' : '-1';
      payCells = [
        `<td class="pay pay-start receipt receipt-edit ${voided ? 'voided' : ''}" data-pid="${pid}" data-field="date" tabindex="${tab}">`
          + `${escape(receipt.date)}</td>`,
        `<td class="pay receipt receipt-edit ${voided ? 'voided-method' : ''}" data-pid="${pid}" data-field="method" tabindex="${tab}">`
          + `${escape(voided ? 'ĐÃ HỦY' : receipt.method)}</td>`,
        `<td class="pay num receipt ${voided ? 'voided' : ''}" data-pid="${pid}" tabindex="${tab}">${escape(fieldMoney(receipt.amountVnd))}</td>`];
    } else {
      payCells = [
        `<td class="pay pay-start">${entry ? '<input class="empty-entry receipt-date" aria-label="Ngày trả" placeholder="dd/mm/yyyy" inputmode="numeric">'
          + '<span class="cell-error receipt-date-error" role="status"></span>' : ''}</td>`,
        `<td class="pay">${entry
          ? `<select class="receipt-method" aria-label="Hình thức">${methods.map(method => `<option>${method}</option>`).join('')}</select>` : ''}</td>`,
        `<td class="pay num">${entry ? '<input class="empty-entry receipt-amount" aria-label="Số tiền trả" inputmode="numeric">'
          + '<span class="cell-error receipt-amount-error" role="status"></span>' : ''}</td>`];
    }
    const cells = [
      trip && !feeOnly ? cell(index + 1) : empty(),
      cell(trip?.container ?? (month.opening ? 'Nợ cũ chuyển sang sổ mới' : feeOnly ? 'Phí lẻ' : '')),
      cell(trip?.carrier ?? ''), cell(trip?.date ?? ''), cell(trip?.from ?? ''), cell(trip?.to ?? ''),
      pending ? num(fieldMoney(trip.unitPriceVnd))
        : trip ? editCell(missing ? 'chưa có giá' : fieldMoney(trip.unitPriceVnd), 'unitPriceVnd', index, month, missing ? 'missing' : '') : empty('num'),
      pending ? num(fieldMoney(trip.otherFeeVnd)) : trip ? editCell(fieldMoney(trip.otherFeeVnd), 'otherFeeVnd', index, month) : empty('num'),
      trip ? num(pending ? 'CHỜ KIỂM' : missing ? '–' : money(result.amountVnd)) : empty('num'),
      ...payCells,
      empty('num'),
    ];
    const adjustmentRows = (month.adjustments ?? []).filter(item => trip && item.lineId === (trip.id ?? `${month.key}#${index}`))
      .map(adjustment => `<tr class="adjustment"><td colspan="8">Điều chỉnh chuyến ${index + 1} · <label>Ghi chú <input class="adjustment-note" `
        + `data-month="${month.key}" data-adj="${escape(adjustment.adjId)}" aria-label="Ghi chú điều chỉnh chuyến ${index + 1}" `
        + `value="${escape(adjustment.reason ?? '')}" placeholder="Tùy chọn, Enter lưu"></label></td>${num(money(model.adjustmentAmount(adjustment)))}`
        + '<td class="pay pay-start" colspan="4"></td></tr>').join('');
    return `<tr>${cells.join('')}</tr>${referenceLine(receipt, entry)}${adjustmentRows}`;
  }

  function renderMonth(month, summary, _balance) {
    const label = monthLabel(month.key);
    const open = month.key === openMonth;
    const editable = model.isMonthOpen(locks, month.key);
    const lineCount = Math.max(month.trips.length, month.receipts.length + (open ? 1 : 0));
    const lines = Array.from({ length: lineCount }, (_, index) => renderLine(month.trips[index], month.receipts[index], index, month)).join('');
    const prompt = voidPrompt?.monthKey === month.key
      ? `<tr class="void-prompt"><td colspan="13">Hủy phiếu ${escape(voidPrompt.pid)} — ${money(voidPrompt.totalVnd)} (${voidPrompt.monthCount} tháng) `
        + '<label>Lý do <input class="void-reason" aria-label="Lý do hủy phiếu"></label> <button class="confirm-void">Hủy phiếu</button> '
        + '<button class="cancel-void">Bỏ qua</button><span class="cell-error void-error" role="status"></span></td></tr>' : '';
    const traces = model.voidedLines(book, month.key).map(line => '<tr class="void-trace"><td colspan="13">'
      + `${money(line.amountVnd)} · ${escape(line.date)} · ${escape(line.voidedOn)} · ${escape(line.reason)}</td></tr>`).join('');
    const status = open && notice ? `<tr class="receipt-status"><td colspan="13" role="status">${escape(notice)}</td></tr>` : '';
    const paste = editable ? '<tr class="paste-row"><td colspan="9"><label>Dán các dòng từ Sheet vào đây '
      + `<textarea class="paste-input" data-month="${month.key}" rows="2" aria-label="Dán các dòng từ Sheet vào đây"></textarea></label>`
      + '<span class="paste-error" role="status"></span></td><td class="pay pay-start" colspan="4"></td></tr>' : '';
    const monthAdjustments = (month.adjustments ?? []).filter(item => !item.lineId).map(item => '<tr class="adjustment month-adjustment"><td colspan="8">'
      + `Điều chỉnh cả tháng${item.reason ? ` · ${escape(item.reason)}` : ''}</td>${num(money(model.adjustmentAmount(item)))}`
      + '<td class="pay pay-start" colspan="4"></td></tr>').join('');
    const input = monthPrompt === month.key ? '<tr class="month-adjustment-input"><td colspan="8">Điều chỉnh cả tháng · '
      + `<label>Ghi chú <input class="month-note" aria-label="Ghi chú điều chỉnh cả tháng ${label}"></label></td>`
      + `<td><input class="month-amount" aria-label="Số điều chỉnh cả tháng ${label}" inputmode="decimal" placeholder="+5.000.000">`
      + '<span class="cell-error month-error" role="status"></span></td><td class="pay pay-start" colspan="4"></td></tr>' : '';
    const head = `<tr class="month"><th colspan="13" scope="rowgroup"><span class="month-title">THÁNG ${label}<button class="month-lock" `
      + `data-month="${month.key}" aria-label="${editable ? 'Khóa' : 'Mở khóa'} tháng ${label}" title="${editable ? 'Đang mở' : 'Đã khóa'}" `
      + `aria-pressed="${editable}">${editable ? '🔓' : '🔒'}</button><em>Nợ các tháng trước: ${outstanding(summary.carryVnd)}</em></span></th></tr>`;
    const subtotal = `<tr class="subtotal"><td colspan="8">Tổng tháng ${label} <button class="add-month-adjustment" data-month="${month.key}">`
      + `+ Điều chỉnh cả tháng</button></td>${num(money(summary.totalChargesVnd))}<td class="pay pay-start" colspan="2">Đã thu</td>`
      + `${num(outstanding(summary.receivedVnd), 'pay')}${num(outstanding(summary.endOfMonthVnd))}</tr><tr class="spacer"><td colspan="13"></td></tr>`;
    return `<section id="thang-${escape(month.key)}"><table class="ledger${editable ? '' : ' locked'}" aria-label="Sổ khách tháng ${label}">`
      + `<colgroup>${widths}</colgroup><tbody>${head}${lines}${monthAdjustments}${input}${prompt}${traces}${status}${paste}${subtotal}</tbody>`
      + '</table></section>';
  }

  // Thay #app gỡ ô đang có tiêu điểm và trình duyệt bắn blur (có chữ mới thì cả change) cho ô đó. Đó không phải người dùng rời
  // ô: chặn ngay ở #app, trước trình nghe của ô, để không lần vẽ lại nào gửi chữ đang gõ dở (nút duyệt, STALE_LEDGER…).
  // Ô sửa trong #app lưu theo blur/change; focusout để nguyên cho presence.js (nghe ở document).
  let repainting = false;
  for (const type of ['blur', 'change']) {
    root.addEventListener?.(type, event => { if (repainting) event.stopImmediatePropagation(); }, true);
  }

  function renderShell(view) {
    const scrollY = window.scrollY;
    // SK-N1: vẽ lại (sau mỗi lần sửa) giữ chỗ cuộn ngang của bảng chuyến rộng, không nhảy về cột đầu.
    const scrollX = new Map([...root.querySelectorAll?.('.trip-body-scroll') ?? []].map(box => [box.closest('section')?.id, box.scrollLeft]));
    // Một thanh đầu sổ (góp ý người dùng 23/10/2026): tên khách, Lịch sử, tổng còn nợ.
    // Bản live: đầu trang một dòng = tên khách ▾ (so-khach-v7-head-ui.js, phần đó cũng dời ô tìm khách lên thanh trên), Còn nợ hiện tại
    // của cả sổ (soát UX 17/12/2026 mục 4: số phải thấy ngay, trước đây nằm trong menu ⋯) và menu ⋯ có Lịch sử. Phần còn lại của sổ — dải nút việc chờ và "Làm mới" (không dính),
    // các bảng tháng — nằm trong #the-so.
    const moreOpen = root.querySelector('.page-more')?.open;
    const liveControls = live && document.querySelector('#live-controls');
    const refreshButton = live && document.querySelector('#refresh-data');
    // Nút "Ẩn con trỏ" của presence.js: giữ đúng nút đó (có trình nghe) và dời vào menu ⋯ mỗi lần vẽ (SO-GON-06, sửa đổi 4/12/2026).
    const pointerToggle = live && document.querySelector('.presence-toggle');
    const history = `<button class="history-toggle" aria-expanded="${historyOpen}" aria-controls="history-panel">Lịch sử</button>`;
    const total = `<div class="head-item total"><span>Tổng còn nợ (mọi tháng)</span><strong>${view.total}</strong></div></div>`;
    const head = live
      ? `<div class="book-head">${view.pageHead}<div class="head-item total" title="Tổng còn nợ của sổ, gộp mọi tháng"><span>Còn nợ hiện tại</span><strong>${view.total}</strong></div>`
        + `<details class="page-more"${moreOpen ? ' open' : ''}><summary aria-label="Thêm: Lịch sử">⋯</summary><div class="page-more-menu">${history}</div></details>${view.entryButton}</div>`
      : `<div class="book-head"><h1>Sổ khách · ${escape(view.customer)}</h1>${history}${view.sheetButton ?? ''}${total}`;
    const pay = index => !live && index >= 9 && index <= 11;
    // COT-PHU-PHI-02: tên cột phí riêng là nút mở menu "Cột X · áp dụng cho mọi sổ" (dời, ẩn); cột Khác giữ chữ.
    // COT-PHU-PHI-03: cột chỉ của sổ này (sau bộ chung) gạch chân nét đứt, menu "Cột X · chỉ sổ này".
    // COT-CUOC-TAU-01: DV hải quan, Nội địa là phần tách của Đơn giá: tên cột chỉ là chữ, không có menu cột phí. Cước tàu luôn đứng ngay
    // sau Đơn giá, nền của nhóm giá (price-cut).
    const columnHead = labels.map((label, index) => {
      const fee = live && index >= feeStart() && index <= feeStart() + ownCount;
      const col = fee ? ownTypeIds[index - feeStart()] : undefined, part = typeof col === 'string';
      const typeId = part ? undefined : col, cut = typeId !== undefined && ownTypeIds[index - feeStart() + 1] === 'customs';
      const book = typeId !== undefined && bookOnly[index - feeStart()];
      const text = typeId === undefined ? escape(label)
        : `<button type="button" class="fee-col-menu${book ? ' is-book' : ''}" data-fee-type="${typeId}" aria-haspopup="menu" aria-expanded="false" `
          + `title="${cut ? 'Khách tự trả hãng tàu, trừ khỏi Giá trọn gói' : `Cột ${escape(label)}${book ? ' · chỉ sổ này: dời, bỏ, dùng cho mọi sổ' : ': dời, ẩn ở mọi sổ'}`}">`
          + `${book ? `<span class="fee-col-name">${escape(label)}</span>` : escape(label)}</button>`;
      return `<th scope="col" class="${pay(index) ? 'pay ' : ''}${!live && index === 9 ? 'pay-start' : ''}`
        + `${fee ? `fee-h num${ownEmpty[index - feeStart()] ? ' fee-narrow' : ''}${cut ? ' price-cut-h' : ''}` : live && index >= columns.unitPrice() ? `num ${index === columns.unitPrice() ? 'unit-h' : 'amount-h'}` : ''}"${part ? ` title="${model.PART_TITLES[col]}"` : fee && typeId === undefined ? ' title="Phụ phí"' : label === model.PACKAGE_PRICE ? ' title="Đã gồm cước tàu"' : ''}>${text}</th>`;
    }).join('');
    // Hai lần xuống dòng giữa ba khối giữ đúng như bản trước (DOM không đổi). Bản live (SO-GON-04): thanh chip tháng dính ngay
    // trên tiêu đề cột thay danh sách tháng bên phải; bản fixture giữ danh sách tháng. Khung Lịch sử nằm ngoài #the-so, nút ở đầu trang.
    const aside = `<aside id="history-panel" class="history-panel" aria-label="Lịch sử thay đổi" ${historyOpen ? '' : 'hidden'}><header><h2>Lịch sử</h2>`
      + `<button class="history-close" aria-label="Đóng lịch sử">Đóng</button></header>${view.history}</aside>`;
    const book = `${view.notice ?? ''}<div class="layout"><div class="ledger-book${tight ? ' tight' : ''}${live && feeOver ? ' fee-over' : ''}${live && ownTypeIds.includes('customs') ? ' has-ocean' : ''}">${view.chips ?? ''}<table class="ledger ledger-head" aria-label="Cột sổ khách">`
      + `<colgroup>${widths}</colgroup><thead><tr class="columns">${columnHead}</tr></thead></table>${view.sections}</div>`;
    const html = (live
      ? [head, '<div id="the-so"><div class="book-bar">'
        + `<div class="book-tasks">${view.barButtons}</div><div class="live-slot"></div>${view.bookTools ?? ''}</div>${book}`, `</div></div>${aside}`]
      : [head, book, `<nav class="months-nav" aria-label="Danh sách tháng"><h2>DANH SÁCH THÁNG</h2>${view.navigation}</nav></div>${aside}`]).join('\n    ');
    repainting = true;
    try { root.innerHTML = html; } finally { repainting = false; }
    // "Cập nhật … · Làm mới" giữ trình nghe của sheet-refresh.js: chỉ dời vào dải đầu sổ.
    const liveSlot = root.querySelector('.live-slot');
    if (liveControls && liveSlot) liveSlot.append(liveControls);
    const more = root.querySelector('.page-more-menu');
    if (pointerToggle && more) more.append(pointerToggle);
    if (live && typeof root.querySelectorAll === 'function') {
      // Giữ phần vẽ và trình nghe hiện có; chỉ đổi nơi đặt các khối trong sổ live.
      const section = root.querySelector('.ledger-book > section');
      const slot = section?.querySelector('.month-pay-slot');
      const pay = section?.querySelector('.pay-block');
      if (slot && pay) {
        slot.append(pay);
        section.querySelector('.month-pay')?.remove();
        const entry = root.querySelector('.book-head .entry-open');
        if (entry) pay.querySelector('.pay-head')?.append(entry);
      }
      const columnTable = root.querySelector('.ledger-head');
      const table = section?.querySelector('table.ledger');
      const body = section?.querySelector('.month-body');
      const summary = section?.querySelector('.month-summary-layout');
      if (table && body && summary) {
        const summaryBlock = document.createElement('div');
        summaryBlock.className = 'month-card';
        summaryBlock.append(summary);
        section.prepend(summaryBlock);
        section.querySelector('.month-summary')?.remove();
        const title = section.querySelector('.month-title');
        const controls = section.querySelector('.trip-tools');
        if (title && controls) {
          for (const button of title.querySelectorAll('button')) controls.append(button);
          title.closest('tr').remove();
        }
        const trips = document.createElement('div');
        trips.className = 'trip-card';
        section.append(trips);
        const bar = section.querySelector('.trip-toolbar');
        if (bar) trips.append(bar);
        // SK-N1: bảng rộng hơn khung (feeOver) thì thân bảng cuộn ngang trong khung riêng, hàng tiêu đề ở khung riêng dính theo
        // trang; hai khung cuộn ngang theo nhau. Điện thoại (DIEN-THOAI-CHUYEN-01) vẽ bảng thành thẻ nên không bọc.
        const wrap = feeOver && columnTable && !(typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches);
        if (wrap) {
          const headBox = document.createElement('div'), bodyBox = document.createElement('div');
          headBox.className = 'trip-head-scroll';
          bodyBox.className = 'trip-body-scroll';
          headBox.append(columnTable);
          bodyBox.append(table);
          trips.append(headBox, bodyBox);
          const follow = (from, to) => from.addEventListener('scroll', () => { if (to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft; }, { passive: true });
          follow(bodyBox, headBox);
          follow(headBox, bodyBox);
          bodyBox.scrollLeft = scrollX.get(section.id) ?? 0;
        } else {
          if (columnTable) trips.append(columnTable);
          trips.append(table);
        }
        for (const row of trips.querySelectorAll('.trip-list tr[data-row]')) {
          row.cells[columns.unitPrice()]?.classList.add('unit-price');
          row.lastElementChild?.classList.add('trip-amount');
        }
        const refresh = refreshButton;
        if (refresh && controls) {
          refresh.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>';
          controls.prepend(refresh);
        }
        if (liveControls) controls?.prepend(liveControls);
        // SO-GON-06 sửa đổi 4/12/2026: nút cài đặt của sổ (Phụ phí, Bảng giá, VAT) đứng trước Làm mới, Khóa, In, cách bằng một
        // vạch mờ. Tháng không có bảng chuyến thì nhóm nút ở lại dải đầu sổ.
        const tools = root.querySelector('.book-bar > .book-tools');
        if (tools && controls) {
          const gap = document.createElement('span');
          gap.className = 'tools-sep';
          gap.setAttribute('aria-hidden', 'true');
          controls.prepend(...tools.children, gap);
          tools.remove();
        }
      }
    }
    pinReceipts();
    window.scrollTo(0, scrollY);
  }

  // Góp ý 28/10/2026: cuộn xuống trong tháng vẫn thấy các khoản đã thu. SO-GON-02: phiếu thu là danh sách riêng
  // bên phải (không chung hàng với chuyến); cả danh sách dính khi vừa màn. Dài hơn màn thì để yên
  // (không cắt khung: ô chọn sổ cấn trừ mở xuống dưới hàng nhập). Ô chữ chuyến bị cắt "…" thì rê chuột xem đủ.
  // Bản fixture dính dưới dòng tháng; bản live (SO-GON-04: dòng tháng không dính nữa) dính dưới tiêu đề cột.
  function pinReceipts() {
    if (typeof root.querySelectorAll !== 'function' || typeof getComputedStyle !== 'function') return;
    const columnHead = live ? root.querySelector('.ledger-head') : null;
    for (const td of root.querySelectorAll('.trip-list td')) cutTitle(td);
    for (const table of root.querySelectorAll('section > table.ledger')) {
      // Bản live (SO-GON-06) không còn danh sách phiếu bên phải để dính.
      const head = columnHead ?? table.querySelector('tr.month th'), stick = table.querySelector('.pay-stick');
      if (!head || !stick) continue;
      const top = (Number.parseInt(getComputedStyle(head).top, 10) || 0) + head.offsetHeight;
      const fits = stick.offsetHeight <= window.innerHeight - top - 8;
      stick.classList.toggle('pinned', fits);
      stick.style.top = fits ? `${top}px` : '';
    }
  }
  if (typeof window.addEventListener === 'function') window.addEventListener('resize', pinReceipts);
  // SK-N5: ô chữ bị cắt "…" (Tuyến, Shipper, Hãng tàu…) có chữ rê chuột đủ chữ; ô đã có chữ rê chuột riêng thì giữ. Tính lại khi
  // vẽ, đổi cỡ và lúc rê chuột vào ô (sửa tại ô đổi chữ mà không vẽ lại cả sổ). Tuyến ghép "nơi đi → nơi đến".
  function cutTitle(td) {
    if (td.title && !td.dataset.cutTitle) return;
    const text = [...td.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(' ');
    // Tuyến cắt ở từng phần (nơi đi, nơi đến) nên xét cả ô con.
    const cut = [td, ...td.children, ...(td.querySelector('.route-in')?.children ?? [])].some(box => box.scrollWidth > box.clientWidth);
    if (cut && text && !td.querySelector('input')) {
      td.title = text;
      td.dataset.cutTitle = '1';
    } else if (td.dataset.cutTitle) {
      td.removeAttribute('title');
      delete td.dataset.cutTitle;
    }
  }
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('mouseover', event => { const td = event.target.closest?.('.trip-list td'); if (td) cutTitle(td); });
  }

  function render() {
    const chain = model.monthChain(book);
    const remaining = model.outstandingByMonth(book);
    const historyItem = item => `<li><time>${escape(item.time)}</time><span>Bản thử — chưa đăng nhập</span><strong>${escape(item.type)}</strong>`
      + `<p>${escape(item.description)}</p>${item.reason ? `<small>Ghi chú/lý do: ${escape(item.reason)}</small>` : ''}</li>`;
    renderShell({ customer: book.customer,
      total: money(chain.totalOutstandingVnd),
      sections: months.map((month, index) => renderMonth(month, chain.months[index], remaining[index])).join(''),
      navigation: months.map((month, index) => `<a href="#thang-${escape(month.key)}"><span>${monthLabel(month.key)}</span>`
        + `<small>${outstanding(remaining[index].outstandingVnd)}</small></a>`).join(''),
      history: history.length ? `<ol>${history.map(historyItem).join('')}</ol>` : '<p>Chưa có thay đổi nào</p>' });
  }

  function initLive() {
    const customerId = Number(new URLSearchParams(location.search).get('customer'));
    if (!Number.isSafeInteger(customerId) || customerId < 1) {
      // Trang chọn khách: một việc là tìm rồi mở sổ. Ô tìm nằm trong trang (có sổ thì lên thanh trên, so-khach-v7-head-ui.js),
      // con trỏ đặt sẵn; chưa có sổ nên không có gì để Làm mới.
      document.body?.classList?.add('picker-home');
      root.innerHTML = '<div class="picker-head"><h1>Sổ khách</h1><p>Chọn khách để mở sổ</p></div>';
      const picker = document.querySelector('#customer-picker');
      const search = document.querySelector('#customer-search');
      if (picker?.id === 'customer-picker') root.append(picker);
      if (search?.id === 'customer-search') {
        search.focus();
        document.querySelector('.picker-open')?.addEventListener?.('click', () => search.focus());
      }
      const button = document.querySelector('#refresh-data');
      if (button?.id === 'refresh-data') button.disabled = true;
      return;
    }
    let snapshot = null;
    // Nút "Làm mới" đọc Sheet ngay (specs/v7-sheet-refresh.md); server chưa bật thì giữ chữ "Cập nhật …".
    let sheetRefresh = null;
    let pendingText = '';
    const clockParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const liveOpenMonth = clockParts.find(part => part.type === 'year').value + '-' + clockParts.find(part => part.type === 'month').value;
    const fmt = value => value === null || value === undefined ? '–'
      : BigInt(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const dateText = value => /^\d{4}-\d\d-\d\d$/.test(value ?? '')
      ? value.slice(8) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4) : (value ?? '');
    const dateInput = value => /^\d\d\/\d\d\/\d{4}$/.test(value) ? value.slice(6) + '-' + value.slice(3, 5) + '-' + value.slice(0, 2) : value;
    const monthKey = value => typeof value === 'string' ? value.slice(0, 7) : '';
    // Ngày trong ô của Sheet (dòng sổ gốc): số ngày Excel ("46032.0", hệ 1900) hoặc chuỗi ISO có giờ → dd/mm/yyyy; chữ khác giữ nguyên.
    const sheetDay = value => {
      const text = String(value ?? '').trim();
      const serial = /^(\d{5})(\.0+)?$/.exec(text);
      if (serial && Number(serial[1]) >= 20000 && Number(serial[1]) <= 80000) {
        const date = new Date(Date.UTC(1899, 11, 30) + Number(serial[1]) * 86400000);
        return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
      }
      const iso = /^(\d{4})-(\d\d)-(\d\d)(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?$/.exec(text);
      return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : text;
    };
    // Đổi ngày sang tháng khác (góp ý 23/10/2026): dòng vừa chuyển tô vàng ở tháng mới, tháng cũ giữ một dòng mờ
    // có Xem / Hoàn tác. Chỉ sống trong tab: tải lại trang là hết.
    const moved = new Map();   // `${kind}-${id}` → tháng cũ (yyyy-mm)
    const ghosts = [];         // { kind, id, month, to, container, oldIso }
    const fieldNames = { container: 'số container', carrier: 'hãng tàu', shipper: 'shipper', event_date: 'ngày chuyến', origin: 'nơi đi',
      destination: 'nơi đến', unit_price_vnd: 'đơn giá', other_fee_vnd: 'phụ phí' };
    // PHU-PHI-01: cột phụ phí riêng (fee_columns, đọc lại mỗi lần vẽ) và danh mục loại phụ phí (so-khach-v7-fee-ui.js nạp).
    // COT-PHU-PHI-02 (4/12/2026): fee_columns là bộ cột dùng chung mọi sổ, đổi ở tiêu đề cột (so-khach-v7-cot-phi-ui.js).
    // COT-PHU-PHI-03: sau bộ chung là cột riêng của sổ ("book": true), bookFeeIds theo thứ tự.
    let feeColumnIds = [];
    let bookFeeIds = [];
    // SO-GON-07 (sửa đổi 25/11/2026, người dùng chọn A; SK-G7): tháng đang mở hiện đủ cột phụ phí riêng để gõ thẳng vào lưới như
    // Sheet; tháng khóa ẩn cột riêng không có khoản nào trong tháng. Cấu hình cột của sổ (feeColumnIds) giữ nguyên. Nút ở thanh
    // bảng chuyến đổi cho mọi tháng của lần mở sổ này (feeOverride; trước 17/12/2026 đổi tháng là mất, so hai tháng phải bấm lại),
    // tải lại thì về mặc định; không nhớ theo trình duyệt để mọi máy thấy cùng một bảng (khóa cũ 'so-khach.cot-phi-trong' bị xóa).
    let shownFeeIds = [];
    let oceanId = null, shownCols = [];   // COT-CUOC-TAU-01: xem feeView ở so-khach-v7-phi-model.js
    const columnName = col => model.PART_NAMES[col] ?? feeTypeName(col);
    let feeEmpty = 0, feeShowAll = false;
    let feeOverride = null;   // true | false khi người dùng đã bấm nút; null: theo mặc định của từng tháng
    try { localStorage.removeItem('so-khach.cot-phi-trong'); } catch { /* trình duyệt chặn lưu: không có gì để xóa */ }
    let feeTypes = [];
    const feeTypeName = id => feeTypes.find(type => Number(type.id) === Number(id))?.name ?? `Loại #${id}`;
    // Vẽ lại sổ từ bản đang có (không tải lại). Khung Ghi phiếu thu nằm ngoài #app (so-khach-v7-entry-ui.js) nên chữ đang gõ
    // ở đó không mất khi vẽ lại.
    // Vẽ lại thay cả #app: ô đang được chọn bằng phím (Enter/Tab/mũi tên dời tới, chưa mở để gõ) được chọn lại theo data-* của nó.
    function redraw() {
      if (!snapshot) return;
      const key = focusKey(document.activeElement);
      renderSnapshot(snapshot);
      if (key) root.querySelector(key)?.focus({ preventScroll: true });
    }
    function focusKey(node) {
      if (!node || node === root || !root.contains(node) || typeof CSS === 'undefined') return null;
      const attrs = Object.entries(node.dataset ?? {});
      if (!attrs.length) return null;
      return node.tagName.toLowerCase() + attrs.map(([name, value]) =>
        `[data-${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}="${CSS.escape(value)}"]`).join('');
    }
    // Vẽ lại vì việc nền (đổi cỡ màn, danh sách khách hay dữ liệu phụ về muộn), không phải vì người dùng vừa bấm. Vẽ lại thay cả
    // #app nên xóa dòng hỏi, ô đang gõ, chi tiết đang mở trong #app: có những thứ đó thì hoãn, hết mới vẽ. Khung nằm ngoài #app
    // (Ghi phiếu thu, phụ phí, bảng giá) không mất gì nên không phải chờ. Lần vẽ khác chen vào trong lúc hoãn đã dùng bố cục và
    // dữ liệu mới nhất nên không vẽ thêm.
    // MO-SO-NHANH-04: vẽ ở khung hình kế tiếp, không vẽ ngay: danh sách khách, danh mục phụ phí, trạng thái giá, ảnh chứng từ
    // về sát nhau (thường ngay sau sổ) chỉ dựng lại sổ một lần, và lần vẽ cả sổ chen vào trước đó (bản GET mới) thì khỏi vẽ.
    // Tab đang ẩn không có khung hình: hẹn bằng setTimeout. Việc hẹn tính vào live.idle như nhịp vẽ của onPatched.
    let redrawDue = false;
    let redrawWait = 0;
    let redrawFrame = false;
    function redrawWhenFree() {
      clearTimeout(redrawWait);
      redrawDue = true;
      if (redrawFrame) return;
      redrawFrame = true;
      const later = typeof requestAnimationFrame === 'function' && !document.hidden ? requestAnimationFrame : setTimeout;
      live.track(new Promise(done => {
        later(() => {
          redrawFrame = false;
          try {
            if (!redrawDue) return;
            if (openInBook()) redrawWait = setTimeout(() => { if (redrawDue) redrawWhenFree(); }, 300);
            else redraw();
          } finally { done(); }
        });
      }));
    }
    // Đầu trang: tổng còn nợ, băng thông báo, nút chính "Ghi phiếu thu" (so-khach-v7-entry-ui.js) và dải nút của các phần ngay
    // dưới đầu trang (phụ phí, bảng giá, duyệt Sheet, giá và phiếu thu Sheet) — SO-GON-04 L7. Tên khách: so-khach-v7-head-ui.js.
    // THONG-BAO-01: băng đầu sổ chỉ còn tình trạng kéo dài; tin của từng thao tác hiện nổi ở góc (cong-no-thong-bao.js).
    const statusIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
      + '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>';
    function statusRows(data) {
      const row = (text, extra = '', kind = '') => `<div class="book-status-row${kind ? ` is-${kind}` : ''}">${statusIcon}<span>${escape(text)}</span>${extra}</div>`;
      // GIA-O-01 (B): chuỗi giá đang ghi thì báo tiến độ, không đưa nút Thử lại (bấm vào giữa lúc đang ghi không có gì để thử lại).
      const run = api.progress?.();
      return (run?.running ? row(`Đang ghi giá đã dán: ${Math.min(run.done + 1, run.total)}/${run.total}…`)
        : api.saving?.() ? row('Đang lưu…', '', 'saving')   // NHAP-NHANH-01: ô đã hiện, lệnh đang ghi nền
        // Lệnh đang gửi mà sổ vẽ lại (bản hoãn của hàng đợi ghi nền) thì chưa có gì để Thử lại.
        : api.hasPending() && !api.sending?.() ? row(pendingText || 'Chưa rõ thao tác vừa gửi đã lưu chưa.', '<button type="button" class="retry-command">Thử lại thao tác vừa gửi</button>', 'error') : '')
        + (data?.sheet_sync?.unavailable ? row('Không đọc được chuyến mới từ Sheet.') : '')
        + (data && data.status !== 'active' ? row('Khách chưa có số dư đầu hiệu lực. Chưa thể ghi.') : '');
    }
    function headView(data, active) {
      const notice = `<div class="book-status" role="status">${statusRows(data)}</div>`;
      // SO-GON-06: một thanh việc — bên trái việc cần làm (nút ghi/duyệt và các ô "cần xem" phần khác chèn vào). Sửa đổi
      // 4/12/2026: cài đặt của sổ là nút hình (Phụ phí, Bảng giá, VAT); renderShell dời chúng lên thanh chuyến cạnh Làm mới,
      // Khóa, In. Không còn menu "Cài đặt ▾".
      const price = ctx.priceButtons?.(active) ?? { task: '', setting: '' };
      // Chuyến mới từ Sheet duyệt tại hàng (DUYET-TAI-HANG-01); dải "n chuyến mới chờ duyệt" do so-khach-v7-sheet-ui.js chèn.
      const barButtons = price.task;
      // COT-PHU-PHI-02: không còn nút Cài đặt phụ phí; cột phí đổi ngay trên tiêu đề cột (so-khach-v7-cot-phi-ui.js).
      const bookTools = `<div class="book-tools" role="group" aria-label="Cài đặt sổ">${price.setting}${ctx.vatSetting?.() ?? ''}</div>`;
      return { total: `${fmt(data.total_outstanding_vnd)}${data.total_outstanding_vnd == null ? '' : ' đ'}`, notice,
        entryButton: ctx.entryButton(active), barButtons, bookTools };
    }
    // Giờ của lượt đọc gần nhất, ghi cả khi sổ vẽ lại lẫn khi đọc lại mà không có gì đổi.
    function paintUpdated() {
      const updated = document.querySelector('#updated-at'), time = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      if (updated?.id === 'updated-at') updated.textContent = `Cập nhật ${time} · tự tải mỗi 60 giây`;
      sheetRefresh?.paint();
      return updated;
    }
    // Vẽ cả sổ từ một bản GET; mọi số tiền lấy nguyên từ GET, trang không cộng trừ tiền. Bảng tháng: so-khach-v7-month-ui.js
    // (bảng chuyến: trips-ui, phiếu thu: pay-ui); Lịch sử: history-ui; thanh ?loc: loc-ui; móc sau khi vẽ của các phần khác.
    function renderSnapshot(data) {
      const focus = ctx.focusMark();   // vẽ lại thay cả #app: giữ tiêu điểm ở đúng ô (so-khach-v7-edit-ui.js)
      redrawDue = false;
      snapshot = data;
      ctx.imagesOnSnapshot?.(data);
      ctx.priceOnSnapshot?.(data);
      // Cột Shipper chỉ hiện khi có dòng có shipper: chuyến web, dòng sổ gốc, chuyến Sheet chờ duyệt (các dòng sổ vẽ ra).
      const shipperRows = [...(data.trips ?? []).filter(row => !row.deleted),
        ...(data.legacy_rows ?? []).filter(row => !row.current?.deleted).flatMap(row => [row.current, row.display]),
        ...(data.sheet_sync?.items ?? []).filter(row => row.sync_state === 'NEW' || !row.existing_id),
        ...(data.sheet_sync?.waiting_items ?? [])];
      const shownKey = ctx.shownMonthKey(data);
      const inShown = row => monthKey(row.current?.month ?? row.month) === shownKey;
      const shownRows = [...(data.trips ?? []).filter(row => !row.deleted), ...(data.legacy_rows ?? []).filter(row => !row.current?.deleted)].filter(inShown);
      const cols = model.feeView(data.fee_columns ?? [], shownRows, ctx.shownMonthCurrent(data), feeOverride, ctx.feeTypes ?? []);
      ({ feeColumnIds, bookFeeIds, oceanId, feeEmpty, feeShowAll, shownFeeIds, shownCols } = cols);
      // Sổ có cột Cước tàu: tháng đang xem chỉ một shipper thì cột Shipper nhường chỗ cho các cột tiền; tháng có hai shipper thì hiện.
      const ofMonth = row => monthKey(row?.month ?? row?.event_date) === shownKey;
      const shippers = new Set((oceanId ? shipperRows.filter(ofMonth) : shipperRows).map(row => String(row?.shipper ?? '').trim()).filter(Boolean));
      const road = live.customerRow?.(customerId)?.transport_mode === 'BO';
      fieldNames.carrier = road ? 'xe' : 'hãng tàu';
      const columnArgs = [shownCols.map(columnName), shippers.size > (oceanId ? 1 : 0),
        shownCols.map(col => typeof col !== 'number' || cols.usedTypes.has(col)), road ? 'Xe' : 'Hãng tàu', model.hasVat(data.vat), shownCols,
        shownCols.map(col => bookFeeIds.includes(col)), data.consignee != null, ctx.priceTableOn?.() === true];
      useLiveColumns(...columnArgs);
      const updated = paintUpdated();
      const refresh = document.querySelector('#refresh-data');
      if (refresh?.id === 'refresh-data') {
        const label = `Làm mới từ Sheet · ${updated?.textContent ?? ''}`;
        refresh.title = label;
        refresh.setAttribute('aria-label', label);
      }
      const active = data.status === 'active';
      const head = headView(data, active);
      const { sections, chips } = monthSections(data, active);
      renderShell({ ...head, sections, chips, pageHead: ctx.pageHead(), history: historyList(data) });
      conflictsAfterRender(data);
      ctx.newTripsAfterRender?.(data, active);
      ctx.removedAfterRender?.(data, active);
      ctx.roadChoicesAfterRender?.(data, active);
      ctx.priceAfterRender?.(active);
      ctx.psAfterRender?.(data, active);
      ctx.entryAfterRender();
      monthsAfterRender();
      locAfterRender(data);
      ctx.rowActAfterRender?.();
      ctx.feeAfterRender?.();
      ctx.colsAfterRender?.();
      ctx.formulaAfterRender?.();
      ctx.phoneAfterRender?.();
      // SO-GON-05: cột chữ lấy phần bề ngang dư theo bề ngang thật của vùng sổ; lần đầu hoặc vừa đổi cỡ thì tính lại cột.
      // MO-SO-NHANH-04: chỉ bề ngang cột đổi thì sửa tại chỗ (refitColumns); bảng chuyển sang/thôi cuộn ngang thì vẽ lại.
      for (let pass = 0; pass < 3; pass++) {
        const width = root.querySelector('#the-so .ledger-book')?.clientWidth ?? 0;
        if (!width || Math.abs(width - fitWidth) <= 1) break;
        if (!refitColumns(width, columnArgs)) { renderSnapshot(data); break; }
      }
      ctx.focusBack(focus);   // sau lần vẽ cuối: trả tiêu điểm; ghi chú ô gõ dở không bị lần vẽ theo bề ngang xóa mất
    }
    let resizing = 0;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        clearTimeout(resizing);
        resizing = setTimeout(() => {
          const width = root.querySelector('#the-so .ledger-book')?.clientWidth ?? 0;
          if (width && Math.abs(width - fitWidth) > 1) redrawWhenFree();
        }, 150);
      });
    }
    // Tin sau thao tác: nổi ở góc (THONG-BAO-01). Còn lệnh chưa rõ kết quả thì câu vào băng đầu sổ cạnh nút Thử lại, không
    // nổi, vì đó là tình trạng phải xử lý chứ không phải tin đã xong.
    const paintStatus = () => { const status = root.querySelector('.book-status'); if (status) status.innerHTML = statusRows(snapshot); };
    function showNotice(value) {
      const message = ctx.presenceStale ? ctx.presenceStale(value) : value;
      const toast = window.CongNoThongBao;
      // GHI-CAU-BAO-01: câu không phải "đã xong" thì ghi về log API, kể cả câu dồn xuống băng đầu sổ (dễ bị bỏ sót).
      const log = kind => { if (message && toast?.kindOf?.(String(message)) !== 'ok') window.CongNoGhiCauBao?.report(kind, message); };
      if (api.hasPending() && !api.saving?.()) { pendingText = message; toast?.hide(); log('status'); }
      else {
        pendingText = '';
        // "Đã lưu." trơn không báo: kết quả đã thấy ngay trên dòng (góp ý 23/10/2026).
        if (message === 'Đã lưu.') toast?.hide(); else { toast?.show(message); log('notice'); }
      }
      paintStatus();
    }
    // Danh sách khách về sau sổ thì vẽ lại từ bản đang có, không xóa ô đang gõ dở hay dòng hỏi đang mở.
    // NHAP-NHANH-01: bản sổ vá ngay sau khi gõ và bản đọc lại của hàng đợi ghi nền vẽ khi rảnh (không đang gõ, không đang nhấn
    // chuột), để không thay #app giữa lúc mở ô kế tiếp; ô vừa lưu đã đổi chữ tại chỗ (so-khach-v7-edit-ui.js).
    const api = live.create({ customerId, onSnapshot: renderSnapshot, onRedraw: () => redrawWhenFree(), onNotice: showNotice,
      onUnchanged: () => { paintUpdated(); },
      // Hoãn một nhịp: Tab/Enter đang dời tiêu điểm sang ô kế, vẽ sau khi tiêu điểm đã tới để giữ đúng ô đó.
      // CHO-GHI-01: nhịp vẽ này tính vào việc đang chạy (live.idle) để test chờ tới khi sổ đã vẽ bản đọc lại; đang gõ thì
      // paintWhenFree tự hẹn lần sau, không giữ idle chờ.
      onPatched: data => { snapshot = data; live.track(new Promise(done => { setTimeout(() => { try { paintWhenFree(); } finally { done(); } }); })); },
      onSaving: paintStatus,
      isBusy: () => busy() });   // lượt đọc ở nền về lúc người dùng đang gõ hay đang mở câu hỏi thì bỏ (busy ở dưới)
    // Hàng đợi chỉ sống trong trang. Rời đi khi đang ghi hoặc chưa rõ kết quả sẽ mất các lệnh chưa gửi.
    const unsaved = () => api.hasPending() || api.saving();
    window.addEventListener?.('beforeunload', event => {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    });
    document.addEventListener('click', event => {
      const link = event.target.closest?.('a[href]');
      if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
        || link.hasAttribute('download') || link.target && link.target !== '_self') return;
      const next = new URL(link.href, location.href), here = new URL(location.href);
      if (!['http:', 'https:'].includes(next.protocol)) return;
      if (next.hash && next.origin === here.origin && next.pathname === here.pathname && next.search === here.search) return;
      if (!unsaved()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.CongNoThongBao?.show(api.saving() || api.sending() || api.progress()?.running
        ? 'Sổ đang lưu. Chờ lưu xong rồi chuyển trang.'
        : 'Có thao tác chưa rõ đã lưu chưa. Bấm Thử lại thao tác vừa gửi trước khi chuyển trang.');
    }, true);
    const moneyText = (value, nullable = false) => {
      if (nullable && !value.trim()) return null;
      let number;
      try { number = model.parseVnd(value); } catch { throw Error('Số tiền không hợp lệ.'); }
      if (number > 9223372036854775807n) throw Error('Số tiền không hợp lệ.');
      return number.toString();
    };
    async function submit(action, fields) {
      try { return await api.submit(action, fields); }
      catch (error) { showNotice(error.message); }
    }
    // Dòng hỏi/chi tiết chèn sau một hàng trải hết bảng chứa hàng đó (bảng chuyến, danh sách phiếu thu 3 cột, cả sổ).
    const spanOf = row => (typeof row?.closest === 'function' && row.closest('table')?.querySelector(':scope > colgroup')?.children.length)
      || labels.length;
    // Hợp đồng ctx (trường, ai ghi, ai đọc, thứ tự cài các phần): so-khach-v7-ctx.js. install() cài các phần đã đăng ký vào
    // window.SoKhachV7LiveParts theo thứ tự trong hợp đồng — cũng là thứ tự trình nghe sự kiện trên #app — rồi mới tới
    // trình nghe của lõi bên dưới; phần đọc trường chưa có hoặc ghi trường không khai thì dừng ngay.
    const ctx = { root, model, api, live, customerId, escape, fmt, cell, num, empty, spanOf, dateText, sheetDay, dateInput, monthKey, monthLabel,
      liveOpenMonth, methods, fieldNames, moved, ghosts, sheetFieldLabel, resolvableSheetFields, moneyText, referenceFields,
      showNotice, renderSnapshot, redraw, redrawWhenFree, submit, columns, feeTypeName,
      get feeTypes() { return feeTypes; }, set feeTypes(value) { feeTypes = value; },
      get feeColumnIds() { return feeColumnIds; }, get bookFeeIds() { return bookFeeIds; }, get shownFeeIds() { return shownFeeIds; }, get shownCols() { return shownCols; }, get oceanId() { return oceanId; }, get feeEmpty() { return feeEmpty; }, get feeShowAll() { return feeShowAll; },
      toggleFeeColumns: () => {
        feeOverride = !feeShowAll;
        redraw();
      }, get snapshot() { return snapshot; },
      get historyOpen() { return historyOpen; }, set historyOpen(value) { historyOpen = value; },
      busyChecks: [] };
    SoKhachV7Ctx.install(ctx, window.SoKhachV7LiveParts ?? {});
    const { monthSections, monthsAfterRender, historyList, conflictsAfterRender, locAfterRender } = ctx;
    // Đổi khổ màn qua mốc 1878px thì bề rộng cột tính lại (cột phụ phí riêng lấy chỗ khác nhau ở hai khổ).
    if (typeof matchMedia === 'function') matchMedia('(max-width:1877px)').addEventListener?.('change', () => redrawWhenFree());
    // Audit UX 31/10/2026 (P1-6): đọc sổ lỗi thì một câu tiếng Việt và nút Thử lại; không hiện chữ của trình duyệt.
    let refreshing = false;
    const firstRead = () => {
      root.innerHTML = '<p role="status">Đang đọc sổ khách…</p>';
      refreshing = true;
      api.read().catch(() => {
        root.innerHTML = `<div class="load-error" role="alert"><p>${escape(loadError('sổ khách'))}</p>`
          + '<button type="button" class="load-retry">Thử lại</button></div>';
      }).finally(() => { refreshing = false; });
    };
    root.addEventListener('click', event => { if (event.target.closest('.load-retry')) firstRead(); });
    firstRead();
    // Đang nhập hoặc đang mở chi tiết thì không tự cập nhật (vẽ lại sẽ xóa ô đang gõ hoặc đóng khung đang xem), kể cả khi
    // người dùng bắt đầu gõ lúc lượt đọc đã gửi đi: vẽ đè lúc đó làm ô mất tiêu điểm và tự ghi số gõ dở.
    const BUSY_OPEN = 'input:focus,textarea:focus,select:focus,.offset-backdrop,.sheet-detail,.review-prompt,.month-adjustment-input,'
      + '.void-prompt,.move-ask,.price-panel,.history-panel:not([hidden])';
    // NHAP-NHANH-01: bản sổ của hàng đợi ghi nền vẽ khi không đang gõ trong sổ và không đang nhấn chuột (vẽ lúc đó thay mất ô
    // vừa nhấn, cú bấm không tới). Khung đang mở (Lịch sử, chi tiết…) không chặn: lần đọc sau khi ghi vẫn vẽ ngay như trước.
    let pointerHeld = false, paintWait = 0;
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
      // Nhả chuột và click đi cùng một lượt của trình duyệt: không hẹn giờ nào chen giữa, gỡ cờ ngay là đủ.
      for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, () => { pointerHeld = false; }, true);
    }
    function paintWhenFree() {
      clearTimeout(paintWait);
      const now = document.activeElement;
      const typing = pointerHeld || (now && root.contains(now) && now.matches('input:not([type="checkbox"]),textarea,select'))
        || [...root.querySelectorAll('.info-input')].some(input => input.value.trim());
      if (typing) paintWait = setTimeout(paintWhenFree, 300); else redraw();
    }
    const openInBook = () => root.querySelector(`${BUSY_OPEN},.fee-own-input`)
      || [...root.querySelectorAll('.info-input')].some(input => input.value.trim());
    const busy = () => api.hasPending() || api.saving?.() || ctx.busyChecks.some(check => check()) || openInBook();
    async function refresh(manual = false) {
      if (refreshing) return;
      if (busy()) {
        const updated = document.querySelector('#updated-at');
        if (updated?.id === 'updated-at') updated.textContent = 'Tạm dừng tự cập nhật khi đang nhập hoặc xem chi tiết';
        if (manual) showNotice('Đóng chi tiết hoặc lưu/bỏ nháp trước khi làm mới.');
        return;
      }
      refreshing = true;
      try { await api.read(manual ? { paint: true } : { background: true }); } catch { showNotice('Không tải được sổ mới. Thử lại.'); }
      finally { refreshing = false; }
      if (manual) await sheetRefresh?.trigger();
      else await sheetRefresh?.load();
    }
    const refreshButton = document.querySelector('#refresh-data');
    if (globalThis.SheetRefresh) {
      sheetRefresh = globalThis.SheetRefresh.create({ node: document.querySelector('#updated-at'), button: refreshButton,
        onDone: () => (busy() || refreshing ? undefined : refresh()) });
      sheetRefresh.load();
    }
    if (refreshButton?.id === 'refresh-data') refreshButton.addEventListener('click', () => refresh(true));
    setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    // SO-DOI-TUC-THI-01: người khác hoặc máy vừa ghi sổ này thì đọc lại ngay, không đợi nhịp 60 giây. Đang nhập hoặc xem chi tiết
    // thì nhớ lại và đọc khi rảnh (luật cũ: không vẽ đè ô đang gõ). Tab ẩn thì thôi: quay lại tab đã tự đọc lại.
    let changed = false, changeTimer = 0;
    function applyChange() {
      clearTimeout(changeTimer);
      if (!changed) return;
      if (document.hidden) { changed = false; return; }
      if (refreshing || busy()) { changeTimer = setTimeout(applyChange, 2000); return; }
      changed = false;
      refresh();
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('v7:books-changed', event => {
      const customers = event.detail?.customers;
      if (customers !== null && !customers?.includes(customerId)) return;
      changed = true;
      clearTimeout(changeTimer);
      changeTimer = setTimeout(applyChange, 300);   // gộp các tín hiệu sát nhau (lệnh ghi rồi máy) thành một lượt đọc
    });
  }

  function startEdit(cell) {
    notice = '';
    if (cell.querySelector('input')) return;
    const { month, index, field } = cell.dataset;
    const trip = months.find(item => item.key === month).trips[Number(index)];
    const original = cell.innerHTML;
    const current = trip[field] === null ? '' : fieldMoney(trip[field]);
    cell.innerHTML = `<input class="money-input" aria-label="${escape(cell.getAttribute('aria-label'))}" value="${escape(current)}">`
      + '<span class="cell-error" role="status"></span>';
    const input = cell.querySelector('input');
    input.focus(); input.select();
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { cell.innerHTML = original; cell.focus(); }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      let value = null;
      const lineId = trip.id ?? `${month}#${index}`;
      try { if (input.value.trim()) value = model.parseVnd(input.value).toString(); }
      catch { cell.querySelector('.cell-error').textContent = 'Số tiền không hợp lệ'; return; }
      if (model.isMonthOpen(locks, month)) {
        const before = trip[field] === null ? '–' : fieldMoney(trip[field]);
        trip[field] = value;
        log('Sửa đè ' + (field === 'unitPriceVnd' ? 'đơn giá' : 'phụ phí'),
          `Tháng ${monthLabel(month)}, chuyến ${Number(index) + 1}: ${before} → ${value === null ? '–' : fieldMoney(value)}`);
        reallocate();
      }
      else {
        let amount;
        try { amount = model.amountWith(trip, { [field]: value }); }
        catch { cell.querySelector('.cell-error').textContent = 'Chuyến chưa có giá'; return; }
        const owner = months.find(item => item.key === month);
        owner.adjustments ??= [];
        const planned = model.planAdjustment(book, locks, { monthKey: month, lineId, newAmountVnd: amount.toString() });
        if (planned) {
          owner.adjustments.push(planned);
          log('Điều chỉnh chuyến',
            `Tháng ${monthLabel(month)}, chuyến ${Number(index) + 1}: ${money(planned.oldAmountVnd)} → ${money(planned.newAmountVnd)}`);
          reallocate();
        }
      }
      render();
    });
  }

  function saveReceipt(input) {
    const row = input.closest('tr');
    const date = row.querySelector('.receipt-date');
    const amount = row.querySelector('.receipt-amount');
    const method = row.querySelector('.receipt-method').value;
    const reference = referenceFields().reference ?? null;
    row.querySelectorAll('.receipt-date-error,.receipt-amount-error').forEach(error => { error.textContent = ''; });
    let amountVnd;
    try { amountVnd = model.parsePositiveVnd(amount.value); }
    catch { row.querySelector('.receipt-amount-error').textContent = 'Số tiền phải lớn hơn 0 và đúng định dạng'; amount.focus(); return; }
    const pid = model.nextReceiptPid(book);
    let plan;
    try { plan = model.planReceipt(book, { pid, date: date.value, method, amountVnd: amountVnd.toString() }); }
    catch { row.querySelector('.receipt-date-error').textContent = 'Ngày trả không hợp lệ'; date.focus(); return; }
    for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts.push({
      pid, reference, date: date.value, method: line.kind === 'advance' ? 'ỨNG TRƯỚC' : method,
      amountVnd: line.amountVnd, kind: line.kind, ...(line.kind === 'advance' ? { receiptMethod: method } : {}), voided: null,
    });
    const duplicate = reference && months.some(month => month.receipts.some(item => item.pid !== pid && item.reference === reference));
    notice = model.receiptNotice(pid, plan) + (duplicate ? ' Tham chiếu trùng với phiếu khác trong sổ.' : '');
    log('Ghi thu', `${pid}: 0 → ${money(amountVnd)}. ${notice}`);
    voidPrompt = null;
    render();
  }

  function startReceiptEdit(cell) {
    if (cell.querySelector('input,select')) return;
    const { pid, field } = cell.dataset;
    const original = cell.innerHTML;
    const value = field === 'reference' ? months.flatMap(month => month.receipts).find(item => item.pid === pid)?.reference ?? '' : cell.textContent;
    cell.innerHTML = (field === 'reference'
      ? `<input class="saved-receipt-input" aria-label="Sửa tham chiếu ${escape(pid)}" maxlength="500" value="${escape(value)}">`
      : field === 'date'
        ? `<input class="saved-receipt-input receipt-date" aria-label="Sửa ngày trả ${escape(pid)}" value="${escape(value)}" inputmode="numeric">`
        : `<select class="saved-receipt-input receipt-method" aria-label="Sửa hình thức ${escape(pid)}">`
          + `${methods.map(method => `<option${method === value ? ' selected' : ''}>${method}</option>`).join('')}</select>`)
      + '<span class="cell-error" role="status"></span>';
    const input = cell.querySelector('.saved-receipt-input');
    input.focus();
    if (field === 'date') input.select();
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); cell.innerHTML = original; cell.focus(); return; }
      if (event.key !== 'Enter') return;
      event.preventDefault(); event.stopPropagation();
      let plan;
      try { plan = model.planReceiptEdit(book, pid, { [field]: input.value }); }
      catch { cell.querySelector('.cell-error').textContent = field === 'date' ? 'Ngày trả không hợp lệ' : 'Hình thức không hợp lệ'; return; }
      log(field === 'reference' ? 'Sửa tham chiếu phiếu' : field === 'date' ? 'Sửa ngày phiếu' : 'Sửa hình thức phiếu', `${pid}: ${value} → ${input.value}`);
      for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts[line.index] = line.receipt;
      if (plan.reallocation) reallocate(plan.reallocation);
      const duplicate = field === 'reference' && input.value.trim()
        && months.some(month => month.receipts.some(item => item.pid !== pid && item.reference === input.value.trim()));
      notice = duplicate ? 'Tham chiếu trùng với phiếu khác trong sổ.' : '';
      render();
    });
  }

  if (!live) root.addEventListener('click', event => {
    if (event.target.closest('.history-toggle')) { historyOpen = !historyOpen; render(); return; }
    if (event.target.closest('.history-close')) { historyOpen = false; render(); root.querySelector('.history-toggle').focus(); return; }
    const lock = event.target.closest('.month-lock');
    if (lock) {
      locks[lock.dataset.month] = !locks[lock.dataset.month];
      log(locks[lock.dataset.month] ? 'Khóa tháng' : 'Mở tháng', `Tháng ${monthLabel(lock.dataset.month)}`);
      render();
      return;
    }
    const addMonth = event.target.closest('.add-month-adjustment');
    if (addMonth) { monthPrompt = addMonth.dataset.month; render(); root.querySelector(`#thang-${monthPrompt} .month-amount`).focus(); return; }
    const cell = event.target.closest('td.editable');
    if (cell) { startEdit(cell); return; }
    const receipt = event.target.closest('td.receipt[data-pid]');
    if (receipt && !receipt.classList.contains('voided') && !receipt.classList.contains('voided-method')) {
      if (receipt.classList.contains('receipt-edit')) { startReceiptEdit(receipt); return; }
      const pid = receipt.dataset.pid;
      const details = model.receiptDetails(book, pid);
      voidPrompt = { pid, monthKey: receipt.closest('section').id.slice(6), totalVnd: details.totalVnd, monthCount: details.monthKeys.length };
      notice = '';
      render();
      root.querySelector('.void-reason')?.focus();
      return;
    }
    if (event.target.matches('.cancel-void')) { voidPrompt = null; render(); return; }
    if (event.target.matches('.confirm-void')) {
      const reasonInput = root.querySelector('.void-reason');
      const reason = reasonInput.value.trim();
      if (!reason) { root.querySelector('.void-error').textContent = 'Cần nhập lý do'; reasonInput.focus(); return; }
      const voidedOn = today.split('-').reverse().join('/');
      const plan = model.planVoid(book, voidPrompt.pid, reason, voidedOn);
      log('Hủy phiếu', `${voidPrompt.pid}: ${money(plan.totalVnd)} → đã hủy`, reason);
      for (const line of plan.lines) months.find(month => month.key === line.monthKey).receipts[line.index] = line.receipt;
      voidPrompt = null;
      notice = '';
      render();
    }
  });
  if (!live) root.addEventListener('keydown', event => {
    if (event.target.matches('.month-amount,.month-note') && event.key === 'Enter') {
      event.preventDefault();
      const row = event.target.closest('tr');
      const amount = row.querySelector('.month-amount');
      const reason = row.querySelector('.month-note').value.trim();
      let planned;
      try { planned = model.planMonthAdjustment(book, { monthKey: monthPrompt, amount: amount.value, reason }); }
      catch { row.querySelector('.month-error').textContent = 'Số điều chỉnh phải khác 0 và đúng định dạng'; amount.focus(); return; }
      const owner = months.find(month => month.key === monthPrompt);
      owner.adjustments ??= [];
      owner.adjustments.push(planned);
      log('Điều chỉnh cả tháng', `Tháng ${monthLabel(monthPrompt)}: 0 → ${money(model.adjustmentAmount(planned))}`, reason);
      monthPrompt = null;
      reallocate(); render(); return;
    }
    const activate = event.key === 'Enter' || event.key === ' ';
    if (event.target.matches('td.editable') && activate) { event.preventDefault(); startEdit(event.target); }
    if (event.target.matches('td.receipt[data-pid]') && activate) { event.preventDefault(); event.target.click(); }
    if (event.target.matches('.receipt-date') && event.key === 'Enter') {
      event.preventDefault();
      event.target.closest('tr').querySelector('.receipt-amount').focus();
    }
    if ((event.target.matches('.receipt-amount') || event.target.matches('.receipt-reference')) && event.key === 'Enter') {
      event.preventDefault();
      saveReceipt(root.querySelector('.receipt-amount'));
    }
    if (event.target.matches('.adjustment-note') && event.key === 'Enter') {
      event.preventDefault();
      const { month, adj } = event.target.dataset;
      const owner = months.find(item => item.key === month);
      const item = owner.adjustments.find(adjustment => adjustment.adjId === adj);
      if (!item) return;
      const note = event.target.value.trim();
      if (item.reason !== note) {
        log('Ghi chú điều chỉnh chuyến', `Tháng ${monthLabel(month)}, ${money(model.adjustmentAmount(item))}: ${item.reason || '–'} → ${note || '–'}`, note);
      }
      owner.adjustments[owner.adjustments.indexOf(item)] = { ...item, reason: note };
      render();
    }
  });
  if (!live) root.addEventListener('paste', event => {
    if (!event.target.matches('.paste-input')) return;
    event.preventDefault();
    const result = model.parsePastedTrips(event.clipboardData.getData('text/plain'));
    const error = event.target.closest('tr').querySelector('.paste-error');
    if (result.errors) { error.textContent = result.errors.join(' · '); return; }
    const classified = model.classifyPastedTrips(result.trips, months.flatMap(month => month.trips));
    months.find(item => item.key === event.target.dataset.month).trips.push(...classified);
    log('Dán lô', `Tháng ${monthLabel(event.target.dataset.month)}: 0 → ${result.trips.length} dòng`);
    reallocate();
    render();
  });
  if (!live) root.addEventListener('input', event => {
    if (event.target.matches('.receipt-date:not(.saved-receipt-input)') && event.target.value.length === 10) {
      event.target.closest('tr').querySelector('.receipt-amount').focus();
    }
    if (event.target.matches('.void-reason')) root.querySelector('.void-error').textContent = '';
  });
  if (!live) document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && historyOpen) { historyOpen = false; render(); root.querySelector('.history-toggle').focus(); }
  });
  if (live) {
    const topbar = document.querySelector('.topbar');
    const menuToggle = topbar?.querySelector('.nav-toggle');
    menuToggle?.addEventListener('click', () => {
      const expanded = topbar.classList.toggle('expanded');
      menuToggle.setAttribute('aria-expanded', String(expanded));
    });
    topbar?.addEventListener('click', event => event.target === topbar && event.clientX > 240 && topbar.classList.contains('expanded') && menuToggle.click());   // điện thoại: bấm phần tối cạnh menu thì đóng, như app-nav.js
    initLive();
  } else render();
})();
