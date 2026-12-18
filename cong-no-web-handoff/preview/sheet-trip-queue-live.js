(() => {
  const { esc } = CongNoFormat;
  const customer = new URLSearchParams(location.search).get('customer');
  const query = customer && /^[1-9][0-9]*$/.test(customer) ? `?customer=${customer}` : '';
  CongNoNet.fetchJson(`/api/v7/sheet-queue${query}`, { what: 'hàng chờ' })
    .then(data => {
      const items = data.items;
      document.querySelector('#meta').textContent = `${items.length} dòng hiển thị · snapshot ${data.snapshot_sha256}`;
      const tag = row => `<span class="cn-tag ${row.review_status === 'INVALID' ? 'is-critical' : 'is-warning'}">${esc(row.review_status)}</span>`;
      document.querySelector('#rows').innerHTML = items.map(row => `<tr><td class="cn-pin">${esc(row.container)}<br><small>${esc(row.event_date || row.source_date)}</small></td><td>${esc(row.source_row)}</td><td>${esc(row.customer_name || 'Chưa khớp')}</td><td class="is-key">${tag(row)}</td><td>${esc((row.review_reasons || []).join(', '))}</td></tr>`).join('') || '<tr><td colspan="5">Không có dòng cần xử lý cho khách này.</td></tr>';
      CongNoThanhPhan.table(document.querySelector('#wrap'), { label: 'Chuyến từ Sheet đang chờ xử lý' });
    })
    .catch(error => { document.querySelector('#meta').textContent = CongNoNet.messageOf(error, 'Không đọc được hàng chờ.'); });
})();
