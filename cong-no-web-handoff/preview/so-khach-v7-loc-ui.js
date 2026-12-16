/* Sổ khách V7 bản live — mở từ "Việc cần làm" ở Tổng quan: ?loc=thieu-gia|cho-kiem tô các chuyến cần xử lý và có nút
 * nhảy tới từng dòng. TIM-CONT-01 (28/11/2026): mở từ kết quả tìm số cont ở ô Tìm khách, ?cont=<số> tô chuyến web và dòng
 * chuyến sổ gốc có đúng số cont đó (bỏ khoảng trắng, gạch, không phân biệt hoa thường), cùng thanh và nút nhảy. HOI-LAM-01 mục 4
 * (8/12/2026): nút mở đúng chỗ của Hỏi đáp mở ?chuyen=<mã>[,<mã>…] (tối đa 20 mã chuyến web) tô đúng các chuyến bot nói tới. Không ẩn dòng nào, để số cộng trong tháng vẫn đọc đúng như sổ.
 * AUDIT-UX-1217 (QT-01): một việc của Việc cần làm mở đúng chuyến của nó: ?chuyen=<mã> (g<mã> là dòng sổ gốc) hay ?nguon=<16 ký tự
 * đầu dấu vân> (chuyến booking chưa vào sổ), kèm ?mo=ps|booking|viec để mở luôn hộp của việc đó và có đường về Việc cần làm. Tách từ so-khach-v7-ui.js
 * (31/10/2026, DOM không đổi). Trường ctx đọc/ghi: so-khach-v7-ctx.js. */
(window.SoKhachV7LiveParts ??= {}).loc = ctx => {
  'use strict';
  const { root, monthKey, redraw } = ctx;
  const LOC = {
    'thieu-gia': ['chuyến thiếu đơn giá', trip => trip.status === 'confirmed' && trip.is_missing_price === true],
    'cho-kiem': ['chuyến chờ kiểm', trip => trip.status === 'pending_review'],
  };
  const contKey = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const opened = new URLSearchParams(location.search);
  const contWanted = contKey(opened.get('cont'));
  const tripsWanted = new Set((opened.get('chuyen') ?? '').split(',').filter(id => /^g?[1-9]\d{0,11}$/.test(id)).slice(0, 20));
  const sourceWanted = /^[0-9a-f]{16}$/.exec(opened.get('nguon') ?? '')?.[0] ?? null;
  const todoWork = ['ps', 'booking', 'viec'].find(name => name === opened.get('mo')) ?? null;   // mở từ Việc cần làm
  let locKind = opened.get('loc') ?? (tripsWanted.size || sourceWanted ? 'chuyen' : contWanted ? 'cont' : null);
  let locJumped = false;
  let locIndex = 0;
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
    if (locKind === 'cont' && contWanted) {
      const live = (data.trips ?? []).filter(trip => !trip.deleted && contKey(trip.container) === contWanted)
        .map(trip => [`trip-${trip.id}`, trip.month]);
      const legacy = (data.legacy_rows ?? []).filter(row => row.kind === 'trip' && !row.current?.deleted
        && contKey(row.current?.container ?? row.display?.container) === contWanted).map(row => [`legacy-${row.id}`, row.month]);
      return { label: `chuyến số cont ${contWanted}`, rows: [...live, ...legacy] };
    }
    const rule = Object.hasOwn(LOC, locKind ?? '') ? LOC[locKind] : null;
    return rule ? { label: rule[0], rows: (data.trips ?? []).filter(trip => !trip.deleted && rule[1](trip)).map(trip => [`trip-${trip.id}`, trip.month]) } : null;
  }
  const rowOf = key => root.querySelector(key.startsWith('nguon-') ? `[data-sheet-source="${key.slice(6)}"]` : `[data-row="${key}"]`);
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
  // SO-GON-04: tháng có dòng cần xử lý tự hiện chi tiết (so-khach-v7-month-ui.js), để tô và "Đến dòng tiếp" đi qua cả tháng cũ.
  function locMonths(data) {
    return (targets(data)?.rows ?? []).map(([, month]) => monthKey(month));
  }
  // Gọi sau mỗi lần vẽ sổ: tô lại các dòng và dựng lại mục ?loc= trong thanh việc.
  // SK-N2 (audit 25/11/2026, người dùng chọn A): không còn dải riêng trên thẻ tháng; là một mục của thanh việc (SO-GON-06 (2)),
  // đứng ngay sau nút "Điền giá theo bảng" khi đang tô chuyến thiếu giá. Trang không có thanh việc thì vẫn đặt trên sổ như cũ.
  function locAfterRender(data) {
    const found = targets(data);
    if (!found) return;
    const hits = found.rows.map(([key]) => rowOf(key)).filter(Boolean);
    hits.forEach(row => row.classList.add('loc-hit'));
    const bar = document.createElement('div');
    bar.className = 'loc-bar';
    bar.setAttribute('role', 'status');
    const clear = label => `<button type="button" class="loc-clear" aria-label="${label}" title="${label}">×</button>`;
    const back = todoWork ? `<a href="${ctx.escape(todoHref())}">Về Việc cần làm</a>` : '';
    const other = hits.length ? null : found.rows.map(([, month]) => monthKey(month)).find(Boolean);   // dòng còn trên sổ, ở tháng khác tháng đang xem
    bar.innerHTML = hits.length
      ? `<span title="Các dòng này được tô vàng trong sổ"><b>${hits.length}</b> ${found.label}${workDone(data, found.rows.map(([key]) => key))}</span><button type="button" class="loc-next">Đến dòng${hits.length > 1 || !todoWork ? ' tiếp' : ''} ›</button>${back}${clear('Bỏ đánh dấu')}`
      : other ? `<span><b>${found.rows.length}</b> ${found.label}</span><button type="button" class="loc-month">Đến T${Number(other.slice(5))}/${other.slice(0, 4)} ›</button>${back}${clear('Bỏ đánh dấu')}`
        : `<span>Sổ này không còn ${found.label}${todoWork ? ': chuyến đã xóa, sang sổ khác hoặc vừa xử lý xong' : ''}.</span>${back || '<a href="/dashboard-v7.html">Về Tổng quan</a>'}${clear('Đóng')}`;
    const tasks = root.querySelector('.book-tasks');
    const price = tasks?.querySelector('.price-table-apply');
    if (price && locKind === 'thieu-gia') price.after(bar);
    else if (tasks) tasks.prepend(bar);
    else root.querySelector('.layout')?.before(bar);
    // Sổ có thể vẽ lại (tự cập nhật) giữa hai lần bấm: luôn đọc dòng đang có trên màn hình.
    const go = index => {
      const rows = [...root.querySelectorAll('tr.loc-hit')];
      if (!rows.length) return;
      locIndex = index % rows.length;
      rows[locIndex].scrollIntoView({ block: 'center' });
    };
    bar.querySelector('.loc-next')?.addEventListener('click', () => go(locIndex + 1));
    bar.querySelector('.loc-month')?.addEventListener('click', () => { locJumped = false; ctx.showMonth(other); });
    bar.querySelector('.loc-clear').addEventListener('click', () => {
      locKind = null;
      const query = new URLSearchParams(location.search); for (const name of ['loc', 'cont', 'chuyen', 'nguon', 'mo']) query.delete(name);
      window.history.replaceState(null, '', `${location.pathname}?${query}`);
      root.querySelectorAll('tr.loc-hit').forEach(row => row.classList.remove('loc-hit'));
      root.querySelectorAll('.loc-bar').forEach(node => node.remove());
    });
    if (!locJumped && hits.length) {
      locJumped = true;
      go(0);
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
    locKind = kind; locJumped = false; locIndex = 0;
    const query = new URLSearchParams(location.search); query.set('loc', kind);
    window.history.replaceState(window.history.state, '', `${location.pathname}?${query}`);
    redraw();
  }
  Object.assign(ctx, { locAfterRender, locMonths, showLoc });
};
