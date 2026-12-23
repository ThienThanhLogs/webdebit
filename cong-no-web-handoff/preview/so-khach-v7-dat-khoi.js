/* Sổ khách V7 bản live — đặt các khối vừa vẽ vào chỗ của nó (so-khach-v7-ui.js gọi sau mỗi lần vẽ). Mỗi phần vẽ khối của mình; file này chỉ dời
 * node và chọn khung bọc theo bề ngang màn, nên trình nghe của từng phần giữ nguyên. Không đọc ctx, không tính tiền. */
const SoKhachV7DatKhoi = (() => {
  'use strict';
  const at = query => typeof matchMedia === 'function' && matchMedia(query).matches;

  // widths: colgroup của bảng chuyến; feeOver: bảng rộng hơn khung; scrollX: chỗ cuộn ngang đang giữ của từng tháng; unitPrice: vị trí cột
  // Đơn giá; liveControls, refreshButton: câu "Cập nhật …" và nút Làm mới của trang, có sẵn trình nghe; sums: số nợ của mọi tháng, để đo.
  function place(root, { widths, feeOver, scrollX, unitPrice, liveControls, refreshButton, sums = '' }) {
    // Giữ phần vẽ và trình nghe hiện có; chỉ đổi nơi đặt các khối trong sổ live.
    const section = root.querySelector('.ledger-book > section');
    const slot = section?.querySelector('.month-pay-slot');
    const pay = section?.querySelector('.pay-block');
    if (slot && pay) {
      slot.append(pay);
      section.querySelector('.month-pay')?.remove();
      const entry = root.querySelector('.book-head .entry-open');
      if (entry) pay.querySelector('.pay-foot')?.prepend(entry);
    }
    const columnTable = root.querySelector('.ledger-head');
    const table = section?.querySelector('table.ledger');
    const body = section?.querySelector('.month-body');
    const summary = section?.querySelector('.month-summary-layout');
    if (table && body && summary) {
      const phone = at('(max-width: 760px)');
      if (!phone) document.documentElement.style.removeProperty('--head');   // fitHead đo lại từ mức gốc
      const summaryBlock = document.createElement('div');
      summaryBlock.className = 'month-card';
      summaryBlock.append(summary);
      section.prepend(summaryBlock);
      section.querySelector('.month-summary')?.remove();
      const title = section.querySelector('.month-title');
      const controls = section.querySelector('.trip-tools');
      const debit = title?.querySelector('.debit-open');
      title?.closest('tr').remove();
      const trips = document.createElement('div');
      trips.className = 'trip-card';
      section.append(trips);
      const bar = section.querySelector('.trip-toolbar');
      if (bar) trips.append(bar);
      // SO-KHACH-MOT-TO-01 (1): màn rộng thì "Nợ cuối tháng" đứng đầu thanh bảng chuyến, nên cuộn xuống vẫn thấy (thanh dính). Màn hẹp
      // không đủ chỗ: dòng đó ở lại cuối cột số nợ.
      const end = summary.querySelector('.month-end');
      if (bar && end && !at('(max-width: 1100px)')) bar.prepend(end);
      // Dòng tổng đứng trong bảng riêng cùng cột ở đáy thẻ để dính đáy màn. Điện thoại vẽ bảng ba cột nên dòng tổng ở lại trong bảng.
      const total = phone ? null : table.querySelector('tr.subtotal');
      const foot = document.createElement('div');
      if (total) {
        foot.className = 'trip-foot';
        foot.innerHTML = `<table class="ledger ledger-foot" aria-label="Dòng tổng của bảng chuyến"><colgroup>${widths}</colgroup><tbody></tbody></table>`;
        foot.querySelector('tbody').append(total);
      }
      // SK-N1: bảng rộng hơn khung (feeOver) thì thân bảng cuộn ngang trong khung riêng, hàng tiêu đề và dòng tổng ở khung riêng dính theo
      // trang; các khung cuộn ngang theo nhau. Điện thoại (DIEN-THOAI-CHUYEN-01) vẽ bảng thành ba cột nên không bọc.
      if (feeOver && columnTable && !phone) {
        const headBox = document.createElement('div'), bodyBox = document.createElement('div');
        headBox.className = 'trip-head-scroll';
        bodyBox.className = 'trip-body-scroll';
        foot.classList.add('is-over');
        headBox.append(columnTable);
        bodyBox.append(table);
        trips.append(headBox, bodyBox);
        const boxes = [headBox, bodyBox, ...(total ? [foot] : [])];
        for (const box of boxes) box.addEventListener('scroll', () => { for (const other of boxes) if (other.scrollLeft !== box.scrollLeft) other.scrollLeft = box.scrollLeft; }, { passive: true });
        if (total) trips.append(foot);
        for (const box of boxes) box.scrollLeft = scrollX.get(section.id) ?? 0;
      } else {
        if (columnTable) trips.append(columnTable);
        trips.append(table);
        if (total) trips.append(foot);
      }
      for (const row of trips.querySelectorAll('.trip-list tr[data-row]')) {
        row.cells[unitPrice]?.classList.add('unit-price');
        const amount = row.lastElementChild;
        amount?.classList.add('trip-amount');
        amount?.classList.toggle('is-blank', amount.firstChild?.data?.trim() === CongNoFormat.BLANK);
      }
      // SO-GON-06 sửa đổi 4/12/2026, SO-KHACH-MOT-TO-01 (5): bên phải thanh là Bảng giá, VAT, Debit note, một vạch mờ, rồi các nút của bảng: cột phí
      // trống, thêm cột phí (month-ui vẽ sẵn), Làm mới. Tháng không có bảng chuyến thì nhóm nút ở lại dải đầu sổ.
      const tools = root.querySelector('.book-bar > .book-tools');
      if (controls) {
        const gap = document.createElement('span');
        gap.className = 'tools-sep';
        gap.setAttribute('aria-hidden', 'true');
        controls.prepend(...tools?.children ?? [], ...[debit].filter(Boolean), gap);
        tools?.remove();
        if (refreshButton) controls.append(refreshButton);
        // Câu "Đang lấy từ Sheet…" đứng ngoài cùng bên trái của nhóm: hiện hay tắt thì các nút vẫn đứng yên.
        if (liveControls) controls.prepend(liveControls);
      }
      fitHead(root, phone);
      if (!phone) fitSums(root, section, sums);
    }
  }

  // Tên khách dài thì xuống dòng, không cắt (audit P1-1), nên đầu sổ cao theo tên; dải tháng, thanh bảng chuyến và tiêu đề cột dính ngay dưới
  // nó (--head). Điện thoại nằm ngang thì đầu sổ không dính (so-khach-v7-phone.css).
  function fitHead(root, phone) {
    const head = root.querySelector('.book-head'), who = head?.querySelector('.page-who'), style = document.documentElement.style;
    if (!who) return;
    if (phone) style.setProperty('--head', `${getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0}px`);
    else if (who.offsetHeight > head.clientHeight) style.setProperty('--head', `${who.offsetHeight + 7}px`);
  }

  // Cột trái của tờ (số nợ của tháng) vừa đủ cho dòng dài nhất của cả sổ, thường là "Nợ cuối tháng … tạm tính" với số chục tỷ. CSS lấy số lớn hơn
  // giữa mức tối thiểu và --c1-need. Đo bằng một khối ẩn có số nợ của mọi tháng (sums-probe trong so-khach-v7-priority.css): đo riêng tháng
  // đang mở thì vạch chia hai cột chạy ngang mỗi lần đổi tháng.
  function fitSums(root, section, sums) {
    if (!sums || typeof root.style?.setProperty !== 'function') return;
    const probe = document.createElement('div');
    probe.className = 'sums-probe';
    probe.innerHTML = sums;
    section.append(probe);
    const need = Math.ceil(probe.getBoundingClientRect().width);
    probe.remove();
    root.style.setProperty('--c1-need', `${need}px`);
  }

  return { place };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7DatKhoi;
