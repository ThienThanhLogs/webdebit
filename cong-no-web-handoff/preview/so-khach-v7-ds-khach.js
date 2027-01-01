/* Danh sách khách của Sổ khách: nhóm, xếp, đặt nhãn và nhớ khách vừa mở. Chỉ tính toán trên mảng khách; phần đọc và vẽ ở so-khach-v7-api.js. */
const SoKhachV7DsKhach = (() => {
  'use strict';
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

  return { groupCustomers, listLabels, recentRows, readRecent, noteRecent };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7DsKhach;
