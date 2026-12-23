/* Lịch sử ghi sổ (LICH-SU-GHI-SO-01, trước là tab Đã làm của Việc cần làm theo HOAT-DONG-01): mọi lần ghi vào sổ trong một
 * ngày, mọi sổ, của máy và của người, đọc từ Lịch sử trong DB (GET /api/v7/activity). File này chỉ vẽ. Câu chữ dùng chung với
 * khung Lịch sử của sổ (so-khach-v7-lich-su-cau.js), nên một việc đọc giống nhau ở hai nơi. Trạng thái, đọc API: lich-su-ghi-so.js. */
globalThis.LichSuGhiSoView = (() => {
  'use strict';
  const F = CongNoFormat;
  const esc = F.esc;
  // Máy ghi dưới tên không có @ (may-theo-sheet, may-theo-bang-gia…); người ghi dưới login Tailscale.
  const isMachine = event => /^may-[a-z-]+$/.test(String(event.actor ?? ''));
  const clock = iso => new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
  const dayText = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  // Tiền trong câu: một hàm chung (CHUAN-GIAO-DIEN-01), ô trống là "—". Số đếm việc không phải tiền: nhóm nghìn theo kiểu Việt.
  const VND = value => F.money(typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value);
  const countText = value => Number(value).toLocaleString('vi-VN');
  const isoDay = value => (/^\d{4}-\d\d-\d\d$/.test(value ?? '') ? dayText(value) : (value ?? ''));
  const href = id => `/so-khach-v7-live.html?customer=${encodeURIComponent(id)}`;
  const chevron = d => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  function sentences(body) {
    const feeTypes = body.fee_types ?? [];
    const lookup = { trips: body.trips ?? [], receipts: body.receipts ?? [], legacy_rows: body.legacy_rows ?? [] };
    return globalThis.LichSuCau.create({ fmt: VND, dateText: isoDay, monthKey: value => (typeof value === 'string' ? value.slice(0, 7) : ''),
      monthLabel: F.monthLabel, model: SoKhachV7Model,
      feeTypeName: id => feeTypes.find(type => Number(type.id) === Number(id))?.name ?? `Loại #${id}`, snapshot: () => lookup });
  }
  // Cột Ghi chú đã có tiêu đề nên bỏ chữ "Ghi chú:" đầu câu; lô nhiều chuyến cùng ghi chú thì chỉ hiện một lần.
  const noteCell = note => [...new Set(String(note ?? '').replace(/^Ghi chú:\s*/, '').split('; ').filter(Boolean))].join('; ');
  // Lọc: 'all', 'may' (mọi máy) hoặc 'nguoi:<login>' (một người).
  const matches = (event, filter) => (filter === 'may' ? isMachine(event) : filter.startsWith('nguoi:') ? event.actor === filter.slice(6) : true);
  // Ô tìm: có đủ mọi chữ đã gõ trong tên sổ, việc, chi tiết hay ghi chú; bỏ dấu, không phân biệt hoa thường.
  const found = (item, query) => {
    const text = F.foldText([item.event.customer, item.label, item.text, ...item.rest, item.note].filter(Boolean).join(' '));
    return F.foldText(query).split(/\s+/).filter(Boolean).every(word => text.includes(word));
  };
  function items(body, filter, cau, query) {
    return (body.events ?? []).filter(event => matches(event, filter))
      .map(event => ({ event, label: cau.labelOf(event), text: cau.describeEvent(event), rest: cau.restOf(event), note: noteCell(cau.noteOf(event)),
        who: isMachine(event) ? 'Máy' : cau.actorName(event), group: cau.groupOf(event) }))
      .filter(item => !query || found(item, query));
  }
  // Mỗi người một nút lọc (nhiều việc lên trước), để chủ sổ thấy ngay ai đã ghi bao nhiêu mà không cần dòng tóm tắt riêng.
  function people(events, cau) {
    const byActor = new Map();
    for (const event of events.filter(e => !isMachine(e))) {
      const row = byActor.get(event.actor) ?? { actor: event.actor, name: cau.actorName(event), n: 0 };
      row.n += 1;
      byActor.set(event.actor, row);
    }
    return [...byActor.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'vi'));
  }
  // Nhóm theo loại việc, cùng nhóm với bộ lọc Lịch sử của sổ; trong nhóm, cùng việc đứng liền nhau, mỗi việc mới nhất trước.
  const GROUPS = [['chuyen', 'Chuyến'], ['thu', 'Thu tiền'], ['gia', 'Giá và phụ phí'], ['khoa', 'Khóa tháng'], ['', 'Việc khác']];
  function groups(list) {
    return GROUPS.map(([key, title]) => {
      const rows = list.filter(item => item.group === key);
      const labels = [...new Set(rows.map(item => item.label))];
      return { key, title, labels: labels.map(label => [label, rows.filter(item => item.label === label).length]),
        rows: labels.flatMap(label => rows.filter(item => item.label === label)) };
    }).filter(group => group.rows.length);
  }

  function barHtml({ day, today, filter, body, names }, cau) {
    const isToday = day === today;
    const prev = body?.prev_day, next = isToday ? null : body?.next_day && body.next_day <= today ? body.next_day : today;
    const events = body?.events ?? [];
    const chip = (key, text, n) => `<button type="button" class="cn-chip" data-act-filter="${esc(key)}" aria-pressed="${filter === key}">${esc(text)} <span class="cn-count">${n}</span></button>`;
    const who = cau ? people(events, cau) : [];
    // Người đang lọc mà ngày này không ghi gì vẫn giữ nút (số 0) để thấy đang lọc ai và bỏ lọc được.
    const picked = filter.startsWith('nguoi:') && !who.some(p => `nguoi:${p.actor}` === filter) ? [{ actor: filter.slice(6), name: names?.get(filter.slice(6)) ?? filter.slice(6).split('@')[0], n: 0 }] : [];
    const chips = body ? `<div class="ls-filter cn-chips" role="group" aria-label="Lọc theo người làm">${chip('all', 'Tất cả', events.length)}${chip('may', 'Máy', events.filter(isMachine).length)}`
      + `${[...who, ...picked].map(p => chip(`nguoi:${p.actor}`, p.name, p.n)).join('')}</div>` : '';
    return `<div class="ls-bar"><button type="button" class="ls-btn" data-act-day="${prev ?? ''}"${prev ? '' : ' disabled'} title="${prev ? `Ngày gần nhất có việc: ${esc(dayText(prev))}` : 'Không có ngày trước có việc'}">${chevron('M15 6l-6 6 6 6')}${prev ? esc(dayText(prev).slice(0, 5)) : 'Trước'}</button>`
      + `<label class="ls-date">Ngày <input type="date" data-act-date value="${esc(day)}" max="${esc(today)}"></label>`
      + `<button type="button" class="ls-btn" data-act-day="${next ?? ''}"${next ? '' : ' disabled'}>${next && next !== today ? esc(dayText(next).slice(0, 5)) : 'Sau'}${chevron('M9 6l6 6-6 6')}</button>`
      + `${isToday ? '' : '<button type="button" class="ls-btn" data-act-day="today">Hôm nay</button>'}${chips}</div>`;
  }

  // Máy lặp một việc nhiều lần trong ngày: hiện mấy dòng mới nhất, phần còn lại gom vào một nút ghi số việc và khoảng giờ. Việc của
  // người luôn hiện đủ; đang tìm hay đang lọc riêng thì không gom (LS-01, audit 17/12/2026).
  const SHOWN = 3;
  function folded(rows, { opened, flat }) {
    const machine = rows.filter(item => isMachine(item.event));
    if (flat || machine.length <= SHOWN + 1) return { rows, more: null };
    const hidden = machine.slice(SHOWN), gone = new Set(opened ? [] : hidden);
    return { rows: rows.filter(item => !gone.has(item)), more: { n: hidden.length, from: clock(hidden.at(-1).event.at), to: clock(hidden[0].event.at), opened } };
  }

  // Bảng theo mẫu chung (cong-no-thanh-phan.css): Sổ đứng đầu và được ghim (cột đầu của bảng cuộn ngang, tên của khối trên điện
  // thoại), "Mở sổ" là ô chính bên phải của khối; các ô còn lại thành "nhãn … giá trị". Ô chi tiết trống thì khối bỏ dòng đó.
  function tableHtml(list, day, { opened, flat }) {
    const row = ({ event, label, text, rest, note, who }) => `<tr><th scope="row" class="act-book cn-pin" title="${esc(event.customer ?? '')}">${esc(event.customer ?? `Sổ #${event.customer_id}`)}</th>`
      + `<td class="act-time"><time>${esc(clock(event.at))}</time></td><td><span class="act-who cn-tag${isMachine(event) ? ' is-info' : ''}">${esc(who)}</span></td>`
      + `<td class="act-label">${esc(label)}</td><td class="act-what${text ? '' : ' is-blank'}">${text ? esc(text) : '<span class="muted">—</span>'}${globalThis.LichSuCau.restHtml(rest, esc)}</td>`
      + `<td class="act-note${note ? '' : ' is-blank'}">${note ? esc(note) : ''}</td>`
      + `<td class="act-open is-key cn-pin-end${event.customer_id ? '' : ' is-blank'}">${event.customer_id ? `<a href="${href(event.customer_id)}">Mở sổ</a>` : ''}</td></tr>`;
    const block = (key, label, rows) => {
      const id = `${key || 'khac'}:${label}`, { rows: shown, more } = folded(rows, { opened: opened.has(id), flat });
      return shown.map(row).join('') + (more ? `<tr class="act-more"><td colspan="7"><button type="button" class="ls-btn" data-act-more="${esc(id)}" aria-expanded="${more.opened}">`
        + `${more.opened ? `Thu gọn ${more.n} việc của máy` : `Xem thêm ${more.n} việc của máy`}</button> <span>${more.from}–${more.to}</span></td></tr>` : '');
    };
    const group = ({ key, title, labels, rows }) => `<tbody class="act-group" data-act-group="${key || 'khac'}"><tr class="act-group-head"><th scope="rowgroup" colspan="7">`
      + `<span class="act-group-title">${esc(title)} <span class="cn-count">${rows.length}</span></span>${labels.length > 1 ? `<span class="act-group-kinds">${labels.map(([label, n]) => `${esc(label)} ${n}`).join(' · ')}</span>` : ''}</th></tr>${labels.map(([label]) => block(key, label, rows.filter(item => item.label === label))).join('')}</tbody>`;
    return `<div class="card act-card"><div class="cn-table-wrap"><table class="cn-table is-stack act-table" aria-label="Việc đã ghi ngày ${esc(dayText(day))}"><thead><tr><th scope="col" class="cn-pin">Sổ</th><th scope="col">Giờ</th><th scope="col">Người làm</th>`
      + `<th scope="col">Việc</th><th scope="col">Chi tiết</th><th scope="col">Ghi chú</th><th scope="col" class="is-key cn-pin-end"><span class="cn-sr">Mở sổ</span></th></tr></thead>${groups(list).map(group).join('')}</table></div></div>`;
  }

  // view: { day, today, filter, query, opened, body, names }; query là chữ đang tìm, opened là các khối việc máy đã bấm Xem thêm; body undefined là đang tải, null là đọc lỗi; names: login → tên ngắn đã gặp ở các ngày đã đọc.
  function html(view) {
    const { day, today, filter, body } = view, query = (view.query ?? '').trim();
    const cau = body ? sentences(body) : null;
    let list;
    if (body === undefined) list = '<p class="ls-state">Đang tải việc đã ghi…</p>';
    else if (body === null) list = `<p class="ls-state ls-failed" role="alert">Không tải được việc đã ghi ngày ${esc(dayText(day))}. <button type="button" class="ls-btn" data-act-retry>Thử lại</button></p>`;
    else {
      const events = body.events ?? [];
      const shown = items(body, filter, cau, query);
      // Kiểm thử 18/12/2026 (LS-1): đang tìm hay đang lọc thì chân bảng nói số kết quả trước, phạm vi (chỉ khi ngày có hơn số việc tải về) sau;
      // không thì "đang hiện 2.000 việc" đứng cạnh một kết quả.
      const cut = body.total > events.length, range = `${countText(events.length)}/${countText(body.total)} việc mới nhất`;
      const narrowed = Boolean(query) || (filter !== 'all' && cut);
      const more = narrowed ? `<p class="ls-note"><b>${shown.length}</b> kết quả${cut ? ` · ${query ? 'tìm' : 'lọc'} trong ${range} của ngày` : ''}</p>`
        : cut ? `<p class="ls-note">Ngày này có ${countText(body.total)} việc, đang hiện ${countText(events.length)} việc mới nhất.</p>` : '';
      const whom = filter === 'may' ? 'máy' : filter.startsWith('nguoi:') ? 'người đang lọc' : '';
      list = shown.length ? `${tableHtml(shown, day, { opened: view.opened ?? new Set(), flat: Boolean(query) || filter !== 'all' })}${more}`
        : query ? `<p class="ls-state">Không có việc nào khớp “${esc(query)}” trong ${cut ? range : 'ngày này'}.</p>`
        : `<p class="ls-state">${events.length && whom ? `Ngày này không có việc nào của ${whom}.` : day === today ? 'Hôm nay chưa ai ghi gì.' : `Ngày ${esc(dayText(day))} không ai ghi gì.`}</p>`;
    }
    return `${barHtml(view, cau)}${list}`;
  }

  return { html, isMachine };
})();
