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

  // ---- Ô tiền một kiểu cho mọi màn (CHUAN-GIAO-DIEN-01, 18/12/2026). Trước đó mỗi màn một hàm: ô trống chỗ "–", chỗ "—",
  // chỗ để trắng; số âm chỗ "-", chỗ "−", chỗ ngoặc; chỗ có "đ", chỗ không. Quy ước ở specs/chuan-hoa-giao-dien.md. ----
  /** Ký hiệu của ô chưa có số (NULL, trống). Không phải 0: không cộng, không kèm "đ", không kèm dấu. */
  const BLANK = '—';
  /** Dấu trừ của số âm (U+2212), rộng bằng dấu cộng nên cột số không lệch. */
  const MINUS = '−';

  /** Giá trị tiền từ API thành BigInt; null, undefined và chuỗi rỗng là "chưa có số" → null, không bao giờ thành 0.
   *  @param {string | bigint | null | undefined} value
   *  @returns {bigint | null} */
  function amountOrNull(value) {
    return value === null || value === undefined || value === '' ? null : toBig(value);
  }

  /** Chữ của một ô tiền VND đầy đủ: "1.234.567", số âm "−1.234.567", số 0 là "0", chưa có số là "—".
   *  `unit`: kèm " đ" khi số đứng một mình (thẻ, câu, nút, hộp); trong bảng thì đầu cột ghi đơn vị một lần, ô không kèm.
   *  `sign`: khoản cộng thêm hay khoản lệch, số dương có dấu "+" ("+1.200"); không dùng cho số dư hay khoản chưa tính.
   *  Mọi màn một kiểu, không có tùy chọn ngoặc cho số âm hay gạch cho số 0 (người dùng chốt 18/12/2026,
   *  CHUAN-GIAO-DIEN-01): gạch chỉ có một nghĩa là chưa có số. Debit note gửi khách là chứng từ, có hàm riêng.
   *  @param {string | bigint | null | undefined} value
   *  @param {{ unit?: boolean, sign?: boolean }} [options] */
  function money(value, { unit = false, sign: plus = false } = {}) {
    const amount = amountOrNull(value);
    if (amount === null) return BLANK;
    const digits = abs(amount).toLocaleString('vi-VN');
    const text = amount < 0n ? `${MINUS}${digits}` : `${plus && amount > 0n ? '+' : ''}${digits}`;
    return unit ? `${text} đ` : text;
  }

  /** Lớp CSS của ô tiền (cong-no-thanh-phan.css): `cn-money` kèm trạng thái. `pending`: khoản chưa tính (số máy đề xuất,
   *  chưa vào tổng) hiện chữ nhạt. Ô trống và số 0 cũng nhạt để số thật nổi; số âm không đổi màu (đỏ để dành cho cảnh báo).
   *  @param {string | bigint | null | undefined} value
   *  @param {{ pending?: boolean }} [options] */
  function moneyClass(value, { pending = false } = {}) {
    const amount = amountOrNull(value);
    const state = amount === null ? 'is-blank' : pending ? 'is-pending' : amount === 0n ? 'is-zero' : amount < 0n ? 'is-negative' : '';
    return state ? `cn-money ${state}` : 'cn-money';
  }

  /** Ô tiền dạng HTML đã thoát ký tự: `<td class="cn-money">1.234.567</td>`. `tag` là thẻ bọc (span, td, b, strong);
   *  `cls` là lớp thêm của trang. Khoản chưa tính (`pending`) không bao giờ có dấu "+", và có chữ "chưa tính" cho trình đọc
   *  màn hình vì màu nhạt không đọc lên được; ô trống đọc là "chưa có số" thay cho dấu gạch.
   *  @param {string | bigint | null | undefined} value
   *  @param {{ unit?: boolean, sign?: boolean, pending?: boolean, tag?: string, cls?: string }} [options] */
  function moneyHtml(value, { unit = false, sign: plus = false, pending = false, tag = 'span', cls = '' } = {}) {
    if (!/^[a-z]+$/.test(tag)) throw Error('Thẻ bọc ô tiền không hợp lệ.');
    const blank = amountOrNull(value) === null;
    const text = money(value, { unit, sign: plus && !pending });
    const spoken = blank ? '<span class="cn-sr">chưa có số</span>' : pending ? '<span class="cn-sr">chưa tính </span>' : '';
    const shown = blank ? `<span aria-hidden="true">${text}</span>` : esc(text);
    return `<${tag} class="${esc([moneyClass(value, { pending }), cls].filter(Boolean).join(' '))}">${spoken}${shown}</${tag}>`;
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

  /** Hình thức thu để đọc: "THU TIỀN" → "Thu tiền", cùng kiểu chữ với các nhãn khác. Giá trị lưu và gửi đi vẫn viết hoa như cũ
   *  (SO-GON-08 mục 30), nên mã lệnh so giá trị, không so chữ trên màn. */
  function methodLabel(method) {
    const low = String(method ?? '').toLocaleLowerCase('vi');
    return low.charAt(0).toLocaleUpperCase('vi') + low.slice(1);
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

  /** Chữ gõ cho một ô tiền, đã cắt khoảng trắng hai đầu. Dán hai ô vào một ô nhập thì trình duyệt đổi chỗ xuống dòng thành dấu cách:
      cắt nốt khoảng trắng là ghép hai số thành một. Còn chữ số ở hai bên một khoảng trắng thì chỉ nhận khi đó là dấu ngăn nghìn đều
      ("300 000"); Tab, xuống dòng là hai ô. Ngờ là nhiều ô thì ném câu báo để trang hiện tại ô. */
  function oneCellText(text) {
    const typed = String(text ?? '').trim().replace(/^([+\-\u2212])\s+/, '$1');
    if (!/\d\s+[+\-\u2212]?\d/.test(typed) || /^[+\-\u2212]?\d{1,3}(?:[^\S\t\r\n]\d{3})+(?:\s*(?:đ|₫|vnđ|vnd))?$/iu.test(typed)) return typed;
    const cells = typed.split(/[\t\r\n]+/);
    throw new Error(`Vừa dán ${cells.length > 1 ? cells.length : typed.split(/\s+/).length} ô. Dán từng ô một.`);
  }

  return { toBig, readVnd, oneCellText, BLANK, MINUS, amountOrNull, money, moneyClass, moneyHtml, full, short, billions, millions, percent, barWidth, sum, heatStep,
    UNSORTED, esc, foldText, fold, customerRank, transportText, commodityText, customerLabel, customerLabels, monthLabel, monthTitle, monthTag,
    dateText, sheetDate, methodLabel, receiptNote, receiptReference, symbolicDate, symbolicReference, vnDay, loadError, reminderText, newCustomer, zaloFreshness };
})();
if (typeof module !== 'undefined') module.exports = CongNoFormat;
