/* Doanh thu cả năm (DOANH-THU-01): phần tính của trang (ARCH-03: file -ui.js chỉ vẽ). Từ GET /api/v7/revenue dựng một bảng hàng × 12 tháng.
 * Mỗi dòng của máy chủ là một sổ, một tháng nợ, một loại hàng, một đường; `goods` null là tiền không gắn với cont nào (thuế, phí, điều chỉnh).
 * Cộng mọi dòng của một tháng bằng đúng Phát sinh tháng đó trên web. Tiền cộng bằng BigInt. */
const DoanhThuModel = (() => {
  'use strict';
  // Dòng thuế, phí, điều chỉnh ghi cho cả tháng. Không gọi là "thuế, phí": phần lớn thuế và phí đã nằm trong tiền từng chuyến.
  const LOOSE = 'Khoản không theo cont';
  const GOODS = [['chuoi', 'Chuối'], ['sau_tuoi', 'Sầu riêng tươi'], ['sau_dong', 'Sầu riêng đông lạnh'], ['sau', 'Sầu riêng chưa rõ loại'], ['thanh_long', 'Thanh long'],
    ['dua', 'Dừa'], ['xoai', 'Xoài'], ['mit', 'Mít'], ['khac', 'Hàng khác'], ['chua_ghi', 'Chưa ghi tên hàng'], [null, LOOSE]];
  const ROUTES = [['bien', 'Đường biển'], ['bo', 'Đường bộ'], ['khac', 'Đường khác'], [null, LOOSE]];
  const VIEWS = { hang: 'Loại hàng', duong: 'Đường', khach: 'Khách' };
  const MONTHS = Array.from({ length: 12 }, (_, i) => i);
  // Tháng có từ 10% số cont chưa giá thì doanh thu tháng đó còn thiếu nhiều: tô vàng.
  const LATE_SHARE = 10;

  const monthOf = row => Number(row.month.slice(5, 7)) - 1;
  const size = value => (value < 0n ? -value : value);
  /** Chia làm tròn nửa lên theo độ lớn, bằng số nguyên. */
  const round = (value, by) => { const n = (size(value) * 2n + by) / (by * 2n); return value < 0n ? -n : n; };
  const millions = value => round(value, 1000000n);
  /** 163.662.000.000 → "163,7 tỷ". */
  const billions = value => {
    const tenths = round(value, 100000000n), whole = size(tenths) / 10n;
    return `${tenths < 0n ? '-' : ''}${whole.toString().replace(/\B(?=(\d{3})+$)/g, '.')},${size(tenths) % 10n} tỷ`;
  };

  /** Một hàng của bảng: mười hai ô, cả năm, số cont chưa giá từng tháng (cho chú thích). */
  function line(key, label, rows, metric) {
    const cells = MONTHS.map(() => 0n), unpriced = MONTHS.map(() => 0);
    for (const row of rows) {
      cells[monthOf(row)] += metric === 'cont' ? BigInt(row.conts) : BigInt(row.amount_vnd);
      unpriced[monthOf(row)] += row.unpriced;
    }
    return { key: String(key), label, cells, unpriced, total: cells.reduce((sum, value) => sum + value, 0n) };
  }

  const split = (list, field, rows, metric) => list.flatMap(([key, label]) => {
    const mine = rows.filter(row => row[field] === key);
    const made = line(key, label, mine, metric);
    // Đếm cont thì khoản không gắn cont không có gì để hiện.
    return mine.length && !(metric === 'cont' && made.total === 0n) ? [{ ...made, rows: mine, loose: key === null }] : [];
  });

  function groups(body, by, metric) {
    if (by === 'hang') return split(GOODS, 'goods', body.rows, metric);
    if (by === 'duong') return split(ROUTES, 'route', body.rows, metric);
    const books = new Map();
    for (const row of body.rows) books.set(row.customer_id, [...books.get(row.customer_id) ?? [], row]);
    return [...books].map(([id, rows]) => ({ ...line(id, body.books[id] ?? `Sổ ${id}`, rows, metric), rows, loose: false }))
      .filter(item => !(metric === 'cont' && item.total === 0n))
      .sort((a, b) => (a.total === b.total ? a.label.localeCompare(b.label, 'vi') : a.total < b.total ? 1 : -1));
  }

  /** Cả bảng. `subs`: loại hàng tách theo đường; đường và khách tách theo loại hàng. Chỉ một phần thì không có gì để mở. */
  function table(body, { by = 'hang', metric = 'tien' } = {}) {
    const total = line('tong', 'Tổng', body.rows, metric);
    const lines = groups(body, by, metric).map(({ rows, ...item }) => {
      const subs = split(by === 'hang' ? ROUTES : GOODS, by === 'hang' ? 'route' : 'goods', rows, metric);
      return { ...item, subs: subs.length > 1 ? subs.map(({ rows: _, ...sub }) => sub) : [] };
    });
    let max = 0n;
    for (const item of lines) if (!item.loose) for (const value of item.cells) if (value > max) max = value;
    const conts = line('cont', '', body.rows, 'cont');
    const late = MONTHS.map(m => total.unpriced[m] > 0 && BigInt(total.unpriced[m] * 100) >= conts.cells[m] * BigInt(LATE_SHARE));
    return { lines, total, max, late, unpriced: total.unpriced, unpricedTotal: total.unpriced.reduce((sum, n) => sum + n, 0),
      revenue: line('tien', '', body.rows, 'tien').total, conts: conts.total };
  }

  /** Độ đậm của ô: 0 tới 3, theo phần của ô lớn nhất bảng. */
  const heat = (value, max) => (max <= 0n || value <= 0n ? 0 : value * 100n > max * 55n ? 3 : value * 100n > max * 25n ? 2 : value * 100n > max * 8n ? 1 : 0);
  function share(value, total) {
    if (total <= 0n || value === 0n) return '—';
    const part = round(value * 100n, total);
    return part === 0n ? '<1%' : `${part}%`;
  }

  return { GOODS, ROUTES, VIEWS, MONTHS, table, heat, share, millions, billions };
})();

if (typeof module !== 'undefined') module.exports = DoanhThuModel;
