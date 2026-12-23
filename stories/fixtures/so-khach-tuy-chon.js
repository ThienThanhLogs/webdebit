// Tùy chọn của story cho sổ giả (script thường, chạy sau ban-thu-shim.js, trước ban-thu-du-lieu/so-khach-v7-live.js).
// Đọc ?hth=<JSON> trên địa chỉ khung rồi thêm dòng vào dữ liệu sổ giả có sẵn trả về; không dựng sổ giả thứ hai. Tên, số cont, số tiền đều bịa.
//   them       số chuyến thêm vào tháng đang xem
//   tenDai     tên khách và nơi đến dài, để thử chỗ cắt chữ
//   thieuGia   số chuyến thêm mà chưa có đơn giá (NULL, không phải 0)
//   canhBao    giữ câu hỏi phụ phí chờ xem của sổ giả (chuyến ở tháng trước)
//   thangCu    số tháng cũ đã trả đủ đứng trước hai tháng có sẵn, để thử thanh tháng dài
//   show       các khối để lộ (stories/adapters/so-khach.js); trống là cả màn
//   vaiTro     "user" là người dùng thường, không có lối sang trang quản trị
(() => {
  'use strict';
  const read = () => { try { return JSON.parse(new URLSearchParams(location.search).get('hth') ?? '{}'); } catch { return {}; } };
  const pick = { them: 0, tenDai: false, thieuGia: 0, canhBao: true, thangCu: 0, vaiTro: '', show: [], ...read() };
  const LONG_NAME = 'Khách Thử Công ty Xuất nhập khẩu Nông sản Tên Rất Dài Chi nhánh Miền Tây';
  const PRICES = ['12500000', '9800000', '14200000', '11000000', '16750000'];
  if (pick.vaiTro) document.documentElement.dataset.role = pick.vaiTro;

  // Ẩn mọi thứ không phải `show`, không nằm trong `show`, không chứa `show`. Giữ lớp nổi (menu, hộp, chú thích, thông báo) và
  // colgroup (mất nó thì cột bảng đổi bề ngang). Viết bằng CSS nên sổ vẽ lại bao nhiêu lần vẫn đúng.
  function isolateCss(show) {
    const list = show.join(',');
    return `body *:not(:is(${list}),:is(${list}) *,:has(${list}),.cn-menu,.cn-menu *,.cn-dialog-layer,.cn-dialog-layer *,.tip,.tip *,.cn-toast-host,.cn-toast-host *,colgroup,col){display:none!important}
      /* Menu trái và các thanh dính phía trên đã ẩn: bỏ chỗ chừa cho chúng. */
      body{padding-left:0!important}#app{padding:8px 16px!important}
      :is(.book-head,.month-chips,.ledger-head,.trip-head-scroll,.trip-toolbar,.row-bar){top:0!important}`;
  }
  // Chèn trước khi trang vẽ lần đầu: cột chia bề ngang đúng ngay. Chèn sau thì trang tự vẽ lại bảng 150 ms sau đó, đúng lúc người
  // xem hay play function đang bấm.
  if (pick.show.length) {
    const style = document.createElement('style');
    style.dataset.adapter = 'storybook';
    style.textContent = isolateCss(pick.show);
    document.head.append(style);
  }

  // Chuyến thêm của story giữ ở đây, không trong sổ giả: ban-thu-du-lieu/so-khach-v7-live.js giữ sổ trong phạm vi riêng và mỗi lượt GET trả
  // bản sao. Nên các dòng này chỉ để xem: sửa giá hay phụ phí ở đó thì sổ giả trả câu "không có chuyến này". Muốn thử sửa, dùng dòng có sẵn.
  let extra = null;
  function seed(base, month) {
    return Array.from({ length: pick.them + pick.thieuGia }, (_, index) => {
      const price = index >= pick.them ? null : PRICES[index % PRICES.length];
      return { ...base, id: 100 + index, month, container: `DEMU20000${String(index + 1).padStart(2, '0')}`, booking: null, cell_notes: {},
        event_date: `${month.slice(0, 8)}${String(3 + (index % 12)).padStart(2, '0')}`,
        destination: pick.tenDai ? 'Kho lạnh Nơi B có tên rất dài để thử chỗ cắt chữ' : base.destination,
        unit_price_vnd: price, amount_vnd: price, is_missing_price: price === null, vat_vnd: null, other_fee_vnd: null, fee_lines: [] };
    });
  }
  // Cộng tiền các chuyến thêm (NULL không cộng) vào tháng của chúng và dồn sang các tháng sau, để số tháng khớp với bảng.
  function withExtra(rows, month, add) {
    let carry = 0n;
    return rows.map(row => {
      const own = row.month === month ? add : 0n, before = carry;
      carry += own;
      if (!carry) return row;
      return { ...row, prior_months_vnd: String(BigInt(row.prior_months_vnd) + before), charges_vnd: String(BigInt(row.charges_vnd) + own),
        end_of_month_vnd: String(BigInt(row.end_of_month_vnd) + carry) };
    });
  }
  function paidMonths(first) {
    const [year, month] = first.split('-').map(Number);
    return Array.from({ length: pick.thangCu }, (_, index) => {
      const day = new Date(Date.UTC(year, month - 1 - pick.thangCu + index, 1)).toISOString().slice(0, 10);
      return { month: day, prior_months_vnd: '0', charges_vnd: '25000000', received_vnd: '25000000', end_of_month_vnd: '0', outstanding_vnd: '0' };
    });
  }
  function ledger(original) {
    const data = original();
    extra ??= seed(data.trips.find(trip => trip.month === data.today_month) ?? data.trips.at(-1), data.today_month);
    const add = extra.reduce((sum, trip) => sum + BigInt(trip.amount_vnd ?? 0), 0n);
    return { ...data, months: [...paidMonths(data.months[0].month), ...withExtra(data.months, data.today_month, add)], trips: [...data.trips, ...extra],
      total_outstanding_vnd: String(BigInt(data.total_outstanding_vnd) + add),
      ps_fees: pick.canhBao ? data.ps_fees : { ...data.ps_fees, review_count: 0, review: [] } };
  }
  const customers = original => {
    const data = original();
    return pick.tenDai ? { ...data, customers: data.customers.map(row => ({ ...row, name: LONG_NAME })) } : data;
  };
  // Bọc lúc dữ liệu giả đăng ký, nên mọi đường khác (ghi phiếu, sửa giá, đổi cột) giữ nguyên.
  const on = BanThu.on;
  BanThu.on = (method, path, fn) => on(method, path, path === '/api/v7/ledger' ? () => ledger(fn) : path === '/api/v7/customers' ? () => customers(fn) : fn);
})();
