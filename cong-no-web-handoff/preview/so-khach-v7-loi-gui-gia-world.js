/* Bộ gửi giả cho test trình duyệt của ?nhap-loi=1, thay so-khach-v7-loi-gui.js tới khi file thật có mặt trong gói. Chỉ test nạp: dịch ý định
 * của lõi ra đúng lệnh đường cũ gửi (api.quick) để máy chủ giả trả lời được. Không phải bộ gửi của sản phẩm: không gửi `saw`.
 * Hàm này chạy trong trang (page.addInitScript). */
module.exports = function guiGia() {
  window.SoKhachV7LoiGui = {
    tao({ core, api, changed, snapshot }) {
      const day = () => {
        const y = core.pump();
        if (!y) return;
        const { kind, id } = y.cell.row, col = y.cell.col, key = kind === 'trip' ? { trip_id: id } : { legacy_row_id: id };
        const rowNow = () => (kind === 'trip' ? snapshot()?.trips : snapshot()?.legacy_rows)?.find(item => item.id === id);
        const what = (rowNow()?.current ?? rowNow())?.container || 'phí lẻ';
        const edit = field => ['legacyEdit', { ...key, field, value: y.value ?? '' }];
        const [action, fields] = col === 'price' ? (kind === 'trip' ? ['price', { ...key, unit_price_vnd: y.value, other_fee_vnd: rowNow()?.other_fee_vnd ?? null }] : edit('unit_price_vnd'))
          : col === 'fee:domestic' ? (kind === 'trip' ? ['tripDomestic', { ...key, domestic_vnd: y.value }] : edit('domestic_vnd'))
            : ['feeSet', { target: key, fee_type_id: Number(col.slice(4)), amount_vnd: y.value }];
        const label = col === 'price' ? (kind === 'trip' ? `Đơn giá chuyến ${what}` : `ô đơn giá của dòng ${what}`) : `phụ phí của ${what}`;
        let done;
        try { done = api.quick(action, fields, { patch: data => SoKhachV7Model.patchLedger(data, action, fields), label }); }
        catch (problem) { core.on.reply(y.id, { ok: false, code: problem.message }); changed(); return; }
        done.then(outcome => {
          const saved = outcome?.status === 'saved', row = rowNow();
          core.on.reply(y.id, saved ? { ok: true, version: snapshot().version, cells: kind === 'legacy' && row ? [[`legacy:${id}|counted`, String(row.current?.counted_vnd)]] : [] }
            : { ok: false, code: outcome?.result?.error ?? (outcome?.status === 'stale' ? 'CELL_CHANGED' : 'DROPPED') });
          changed();
        });
      };
      return { day };
    },
  };
};
