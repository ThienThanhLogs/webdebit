/* Đội xe: hộp Ghi ứng, Hủy lần ứng/đợt hoàn và ngăn kéo Lịch sử (tách khỏi doi-xe-ui.js, CHUAN-GIAO-DIEN-01). Hộp Ghi ứng và Hủy
 * dùng khung chung CongNoModal: Đóng/Esc giữ chữ đã gõ làm nháp, bấm nền không đóng, đang ghi thì không đóng được, lỗi hiện ngay trong
 * hộp. Lịch sử là ngăn kéo đọc, vẫn vẽ ở #dx-layer. Không tính tiền (ARCH-03: phép tính ở doi-xe-model.js); trạng thái S và các hàm
 * của màn (ghi qua `onAct`, `khoa`, `skBao`, danh mục) truyền vào `tao`. */
// eslint-disable-next-line no-unused-vars
const DoiXeHop = (() => {
  'use strict';
  function tao({ S, M, esc, md, $, layer, onAct, khoa, skBao, dm, loaiPhi }) {
    // Hộp Ghi ứng và Hủy dùng khung chung CongNoModal (CHUAN-GIAO-DIEN-01): Đóng/Esc giữ chữ đã gõ làm nháp, bấm nền không đóng,
    // đang ghi thì không đóng được và lỗi hiện ngay trong hộp. Hộp Lịch sử là ngăn kéo đọc, vẫn vẽ ở #dx-layer.
    let dlg = null;   // { kind: 'ung' | 'huy', key, box }
    function drawLayer() {
      layer.innerHTML = S.data && S.hop === 'lichsu' ? lichSuHtml() : '';
      syncHop();
    }
    function syncHop() {
      const want = S.data && (S.hop === 'ung' || S.hop === 'huy') ? S.hop : '';
      const key = want === 'huy' && S.huy ? `${S.huy.loai}:${S.huy.id}` : want;
      if (dlg) {
        dlg.box.busy(S.busy);
        if (dlg.key === key) { if (want === 'ung') fillUng(); else fillHuy(); return; }
        // Trang đã đổi sang trạng thái khác (ghi xong, đổi sổ): đóng hộp và bỏ nháp. Đang ghi thì hộp chưa đóng được, lần vẽ sau sẽ đóng.
        const cu = dlg;
        dlg = null;
        if (!cu.box.close('xong')) { dlg = cu; return; }
      }
      if (!want) return;
      if (want === 'ung') openUng(); else openHuy(key);
    }
    // Đóng bằng Đóng/Esc (hoặc trang tự đóng): hộp báo lại để trạng thái trang khớp.
    function dongHop(kind) {
      if (!dlg) return;   // trang tự đóng hộp (syncHop): trạng thái đã đúng
      dlg = null;
      if (S.hop === kind) { S.hop = ''; S.huy = null; }
    }
    function ungParts() {
      const d = S.data, f = S.uf, ten = d.nguoi.ten, duNay = M.so(d.so_du_vnd);
      const t = M.docTien(f.tien);
      let loi = '';
      if (f.tien && t.loi) loi = `Số tiền: ${t.loi.toLowerCase()}. VND là số nguyên, ví dụ 3.000.000.`;
      else if (f.tien && t.v === 0n) loi = 'Số tiền phải lớn hơn 0.';
      else if (f.ngay && f.ngay > d.hom_nay) loi = 'Ngày chuyển sau hôm nay.';
      else if (!f.ngay) loi = 'Chọn ngày chuyển.';
      const ok = !loi && t.v > 0n;
      // Đã có lần ứng chưa hủy cùng ngày, cùng số (audit DX-03): báo ngay trong hộp, nút đổi thành "Vẫn ghi thêm" để bấm là cố ý.
      const tr = ok ? M.khoanTrung(d.ung, f.ngay, t.v) : null;
      const sk = ok && khoa(M.thangCua(f.ngay)) ? `<div class="dx-sk-bao" role="status">${esc(skBao(f.ngay))}</div>` : '';
      const trung = tr ? `<div class="dx-canh" role="status">Đã có lần ứng ${esc(md(t.v))} ngày ${esc(M.ddmm(tr.ngay))} cho ${esc(ten)} (${esc(tr.actor_name ?? tr.actor)} ghi ${esc(tr.luc)}). Chỉ ghi thêm khi chuyển hai lần thật.</div>` : '';
      return {
        doc: ok ? `= ${M.docSo(t.v)}` : '',
        du: `<div class="muted sm">Số dư sau khi ghi</div><div class="num"><span class="muted">${esc(M.loiDu(duNay, ten))}</span> → <strong>${ok ? esc(M.loiDu(M.sauKhiGhi(duNay, t.v), ten)) : '…'}</strong></div>`,
        loi: (loi ? `<div class="dx-loi" role="alert">${esc(loi)}</div>` : '') + sk + trung,
        nut: S.busy ? 'Đang ghi…' : `${tr ? 'Vẫn ghi thêm' : 'Ghi ứng'}${ok ? ` ${md(t.v)}` : ''}`, ok,
      };
    }
    function ungBody() {
      const d = S.data, f = S.uf, x = ungParts();
      return `<label class="dx-f">Số tiền<input id="dx-ung-tien" name="tien" data-f="uf-tien" class="dx-money big" value="${esc(f.tien)}" placeholder="Ví dụ 3.000.000" aria-describedby="dx-ung-doc" autocomplete="off"><span id="dx-ung-doc" class="dx-doc">${x.doc}</span></label>`
        + `<div class="dx-row2"><label class="dx-f">Ngày chuyển<input type="date" name="ngay" data-f="uf-ngay" id="dx-ung-ngay" value="${esc(f.ngay)}" max="${d.hom_nay}"></label>`
        + `<label class="dx-f grow">Ghi chú<input name="ghichu" data-f="uf-ghichu" id="dx-ung-gc" value="${esc(f.ghichu)}" placeholder="Không bắt buộc" autocomplete="off" maxlength="500"></label></div>`
        + `<div class="dx-du" id="dx-ung-du">${x.du}</div><div id="dx-ung-loi">${x.loi}</div>`;
    }
    const nutChinh = el => el?.closest('.cn-dialog')?.querySelector('.cn-dialog-foot .is-primary, .cn-dialog-foot .is-danger');
    function fillUng() {
      if (!$('dx-ung-doc')) return;
      const x = ungParts();
      $('dx-ung-doc').textContent = x.doc;
      $('dx-ung-du').innerHTML = x.du;
      $('dx-ung-loi').innerHTML = x.loi;
      const nut = nutChinh($('dx-ung-doc'));
      if (nut) { nut.textContent = x.nut; nut.disabled = !x.ok || S.busy; }
    }
    function openUng() {
      const d = S.data;
      // Ghi xong hay lỗi: ghi() trả null khi lỗi (câu lỗi ở S.toast); lỗi hiện ngay trong hộp để người dùng không phải tìm.
      const ghiUng = async box => {
        box.error('');
        if ((await onAct('ghi-ung')) === null) box.error(S.toast?.text ?? 'Chưa ghi được.');
      };
      const box = CongNoModal.open({
        kind: 'nhap', title: `Ghi ứng cho ${d.nguoi.ten}`, body: ungBody(), draftKey: `doi-xe-ung:${d.nguoi.id}`,
        actions: [{ label: ungParts().nut, primary: true, run: ghiUng }],
        onClose: () => dongHop('ung'),
      });
      dlg = { kind: 'ung', key: 'ung', box };
      fillUng();
    }
    function huyDe() {
      const d = S.data, h = S.huy;
      return { d, h, it: (h.loai === 'ung' ? d.ung : d.dot).find(x => x.id === h.id) };
    }
    function huyBody(it) {
      const { d, h } = huyDe();
      const ten = d.nguoi.ten, duNay = M.so(d.so_du_vnd), tien = M.so(it.so_tien_vnd);
      const dong = [['Ngày chuyển', M.ddmmyyyy(it.ngay)]];
      if (h.loai === 'ung') dong.push(['Số tiền', md(tien)], ['Ghi chú', it.ghi_chu || '—']);
      else {
        const chenh = M.chenhDot(it);
        dong.push(['Các dòng đã hoàn', `${it.so_dong} dòng · ${md(M.so(it.tong_dong_vnd))}`]);
        if (chenh) dong.push([chenh > 0n ? 'Trừ vào tiền ứng' : 'Chuyển dư (như ứng thêm)', md(chenh < 0n ? -chenh : chenh)]);
        dong.push(['Số tiền thực chuyển', md(tien)]);
      }
      dong.push(['Người ghi', `${it.actor_name ?? it.actor} · ${it.luc}${it.sau_khoa ? ' · sau khóa' : ''}`]);
      if (it.huy) dong.push(['Đã hủy', `${it.huy.actor_name ?? it.huy.actor} · ${it.huy.luc}${it.huy.sau_khoa ? ' · sau khóa' : ''}`], ['Lý do', it.huy.ly_do]);
      let html = dong.map(([k, v]) => `<div class="dx-kv"><span class="muted">${esc(k)}</span><span class="num">${esc(v)}</span></div>`).join('');
      if (!it.huy) {
        html += `<div class="dx-du"><div class="muted sm">Số dư sau khi hủy</div><div class="num"><span class="muted">${esc(M.loiDu(duNay, ten))}</span> → <strong>${esc(M.loiDu(M.sauKhiHuy(duNay, tien), ten))}</strong></div>`
          + (h.loai === 'dot' ? `<div class="sm">${it.so_dong} dòng sẽ trở lại Chưa hoàn.</div>` : '') + '</div>'
          + (khoa(M.thangCua(it.ngay)) ? `<div class="dx-sk-bao">Tháng ${Number(it.ngay.slice(5, 7))} đã khóa: vẫn hủy được, lần hủy gắn nhãn "sau khóa".</div>` : '')
          + `<label class="dx-f">Lý do hủy (bắt buộc)<input name="lydo" data-f="huy-lydo" id="dx-huy-lydo" value="${esc(h.lydo)}" placeholder="Ví dụ: ghi trùng, chuyển nhầm số" autocomplete="off" maxlength="500"></label>`;
      }
      return html;
    }
    function fillHuy() {
      const nut = nutChinh($('dx-huy-lydo'));
      if (!nut || !S.huy) return;
      nut.textContent = S.busy ? 'Đang hủy…' : S.huy.loai === 'ung' ? 'Hủy lần ứng' : 'Hủy đợt hoàn';
      nut.disabled = !S.huy.lydo.trim() || S.busy;
    }
    function openHuy(key) {
      const { h, it } = huyDe();
      if (!it) { S.hop = ''; S.huy = null; return; }
      const title = `${h.loai === 'ung' ? 'Lần ứng' : 'Đợt hoàn'} ${M.ddmm(it.ngay)}${it.huy ? ' (đã hủy)' : ''}`;
      const huyHop = async box => {
        box.error('');
        if ((await onAct('huy')) === null) box.error(S.toast?.text ?? 'Chưa hủy được.');
      };
      const box = it.huy
        ? CongNoModal.open({ kind: 'xem', title, body: huyBody(it), onClose: () => dongHop('huy') })
        : CongNoModal.open({
          kind: 'nhap', title, body: huyBody(it), draftKey: `doi-xe-huy:${key}`,
          actions: [{ label: h.loai === 'ung' ? 'Hủy lần ứng' : 'Hủy đợt hoàn', danger: true, primary: true, run: huyHop }],
          onClose: () => dongHop('huy'),
        });
      dlg = { kind: 'huy', key, box };
      fillHuy();
    }
    function lichSuHtml() {
      const ten = S.view === 'tong' ? 'cả đội xe' : S.view === 'nguoi' ? S.data?.nguoi?.ten : S.data?.xe?.bien_so;
      let body;
      if (S.lichSu === null) body = '<p class="dx-empty">Đang tải…</p>';
      else if (S.lichSu === 'loi') body = '<p class="dx-err">Không tải được Lịch sử. <button type="button" class="dx-btn" data-act="lich-su">Thử lại</button></p>';
      else if (!S.lichSu.length) body = '<p class="dx-empty">Chưa có thay đổi nào.</p>';
      else {
        body = S.lichSu.map(e => {
          const t = M.moTaSuKien(e, dm(), loaiPhi());
          return `<div class="dx-ev"><div class="muted sm">${esc(e.luc)} · ${esc(e.actor_name ?? e.actor)}</div><div class="b">${esc(t.viec)}</div><div class="sm">${esc(t.chi)}</div>`
            + (t.truoc || t.sau ? `<div class="sm num"><span class="muted">${esc(t.truoc)}</span> → <strong>${esc(t.sau)}</strong></div>` : '')
            + (t.lyDo ? `<div class="sm dx-lydo">Lý do: ${esc(t.lyDo)}</div>` : '') + '</div>';
        }).join('');
      }
      return `<div class="dx-mask nhe" data-act="dong"></div><aside role="dialog" aria-modal="true" aria-labelledby="dx-ls-t" class="dx-ls"><div class="dx-ls-h"><h2 id="dx-ls-t">Lịch sử · ${esc(ten ?? '')}</h2><button type="button" class="dx-btn" data-act="dong">Đóng</button></div><div class="dx-ls-b">${body}</div></aside>`;
    }

    return { drawLayer, syncHop, fillUng, fillHuy };
  }
  return { tao };
})();
