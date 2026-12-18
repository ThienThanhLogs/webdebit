// Dữ liệu giả cho bản bấm thử màn Bảng kê gửi HTH + Bảng giá của Đội xe (DOI-XE-THU-01). Chỉ đọc: lệnh ghi chưa khai nên trả 503.
// Dạng trả lời lấy theo get_bang_ke / get_bang_gia của máy chủ; container, tuyến, số tiền đều bịa. Ba tháng ở ba trạng thái:
// tháng 10 đã đối chiếu có tiền về, tháng 11 đã gửi, tháng 12 còn nháp. Nạp sau ban-thu-shim.js, trước script của trang.
(() => {
'use strict';
const HOM_NAY = '2026-12-16';
const ben = { ma: 'hth', ten: 'HTH', kinh_gui: 'HTH', tieu_de: 'DEBIT MẪU' };
const item = (goc, ten, tien, o = {}) => ({ goc, ten, ma: 'x', so_tien_vnd: tien, chi_ho: false, cot: 'ps', ...o });
const nhap = (id, ngay, cont, o = {}) => ({ chang_id: id, ngay, container: cont, loai: 'hang', tinh: 'TỈNH A', kho: 'KHO MẪU', tai_xe: 'Tài xế mẫu', so_xe: '99Z-900.01',
  noi_lay: 'CẢNG A', noi_ha: 'CẢNG B', ten_hang: 'HÀNG MẪU', ghi_chu: null, tuyen_id: 1, tuyen: 'Hàng mẫu · Tỉnh A → Cảng A', tuyen_gan: false,
  khoa_tuyen: 'HANG MAU|TINH A', gia_bang_vnd: '1000000', cuoc_vnd: '1000000', cuoc_tay: false, ghep_vnd: null, ps_vnd: null, chi_ho_vnd: null, ps: [],
  chua_doc: 0, khoan_la: 0, chang_con: true, ...o });
const sent = (id, stt, ngay, cont, o = {}) => ({ ...nhap(id - 200, ngay, cont, o), id, stt, dc_vnd: null, dieu_chinh: [] });
const nhapThang12 = [
  nhap(201, '2026-12-02', 'MAUU2000001', { ps: [item('Kiểm hoá 150k', 'Kiểm hoá', '150000', { chi_ho: true })], ps_vnd: '150000', chi_ho_vnd: '150000', ghi_chu: '_ Kiểm hoá 150k' }),
  nhap(202, '2026-12-03', 'MAUU2000002', { tuyen_id: null, tuyen: null, ten_hang: 'HÀNG MẪU B', tinh: 'TỈNH B', khoa_tuyen: 'HANG MAU B|TINH B', gia_bang_vnd: null, cuoc_vnd: null }),
  nhap(203, '2026-12-04', 'MAUU2000003', { loai: 'rut_mooc', gia_bang_vnd: '700000', cuoc_vnd: '700000' }),
  nhap(204, '2026-12-05', 'MAUU2000004', { cuoc_tay: true, cuoc_vnd: '1200000', ps: [{ goc: 'Cân', loi: 'Thiếu số tiền (ví dụ 200k)' }], chua_doc: 1, ghi_chu: '_ Cân' }),
  nhap(205, '2026-12-06', 'MAUU2000005', { loai: 'chuyen_cang', tuyen_id: 2, tuyen: 'Chuyển cảng · Các cảng', gia_bang_vnd: '300000', cuoc_vnd: '300000',
    ghep_vnd: '500000', ps: [item('Đóng ghép 500k', 'Đóng ghép', '500000', { cot: 'ghep' })] }),
];
const bk = {
  '2026-10-01': { id: 9, so: 'HTH-2026-10', trang_thai: 'da_doi_chieu', gui_ngay: '2026-11-03', doi_chieu_luc: '10/11 10:12',
    dong: [sent(390, 1, '2026-10-05', 'MAUU0900001'), sent(391, 2, '2026-10-12', 'MAUU0900002', { loai: 'chuyen_cang', tuyen: 'Chuyển cảng · Các cảng', cuoc_vnd: '300000', gia_bang_vnd: '300000' })],
    tien_ve: [{ id: 91, ngay: '2026-11-14', so_tien_vnd: '1300000', actor: 'nv@mau.test', actor_name: 'nv', luc: '14/11 15:05', huy: null }] },
  '2026-11-01': { id: 10, so: 'HTH-2026-11', trang_thai: 'da_gui', gui_ngay: '2026-12-03', doi_chieu_luc: null, tien_ve: [],
    dong: [sent(301, 1, '2026-11-03', 'MAUU1000001', { ps: [item('Hạ sớm 380k', 'Hạ sớm', '380000', { chi_ho: true })], ps_vnd: '380000', chi_ho_vnd: '380000' }),
      sent(302, 2, '2026-11-10', 'MAUU1000002'), sent(303, 3, '2026-11-20', 'MAUU1000003', { loai: 'chuyen_cang', tuyen: 'Chuyển cảng · Các cảng', cuoc_vnd: '300000', gia_bang_vnd: '300000' })] },
};
const n = v => (v === null || v === undefined ? 0 : Number(v));
const tong = (dong, tienVe) => {
  const s = k => dong.reduce((a, x) => a + n(x[k]), 0);
  const doi = s('cuoc_vnd') + s('ghep_vnd') + s('ps_vnd') + s('dc_vnd');
  const tra = (tienVe ?? []).filter(v => !v.huy).reduce((a, v) => a + n(v.so_tien_vnd), 0);
  return { cuoc_vnd: String(s('cuoc_vnd')), ghep_vnd: String(s('ghep_vnd')), ps_vnd: String(s('ps_vnd')), chi_ho_vnd: String(s('chi_ho_vnd')),
    dc_vnd: String(s('dc_vnd')), doi_vnd: String(doi), tra_vnd: String(tra), con_vnd: String(doi - tra), so_chang: dong.length,
    chua_gia: dong.filter(x => x.cuoc_vnd === null).length, khac_gia: dong.filter(x => x.cuoc_tay && x.gia_bang_vnd !== x.cuoc_vnd).length,
    chua_doc: dong.filter(x => x.chua_doc > 0).length, khoan_la: 0, trung: 0, chang_bo: 0, cont_lap: 0 };
};
const trangThai = row => (!row ? 'nhap' : row.trang_thai === 'da_gui' ? 'gui' : n(tong(row.dong, row.tien_ve).con_vnd) === 0 ? 'du' : 'doi');
BanThu.on('GET', '/api/v7/doixe/bang-ke', (_body, q) => {
  const m = q.get('thang') ?? '2026-12-01';
  const row = bk[m];
  const dong = row ? row.dong : m === '2026-12-01' ? nhapThang12 : [];
  const congNo = Object.values(bk).reduce((a, k) => a + n(tong(k.dong, k.tien_ve).con_vnd), 0);
  return { hom_nay: HOM_NAY, thang: m, ben, cong_no_vnd: String(congNo),
    thang_ds: ['2026-10-01', '2026-11-01', '2026-12-01'].map(x => ({ thang: x, trang_thai: trangThai(bk[x]) })),
    bang_ke: row ? { id: row.id, so: row.so, trang_thai: row.trang_thai, gui_ngay: row.gui_ngay, gui_actor: 'nv@mau.test', gui_luc: '03/11 09:20',
      doi_chieu_actor: row.doi_chieu_luc ? 'nv@mau.test' : null, doi_chieu_luc: row.doi_chieu_luc, thu_du: trangThai(row) === 'du' } : null,
    dong, tong: tong(dong, row?.tien_ve), dau: row ? null : 'mau', tien_ve: row?.tien_ve ?? [] };
});
BanThu.on('GET', '/api/v7/doixe/bang-ke/lich-su', () => ({ events: [
  { id: 2, viec: 'gui_bang_ke', actor: 'nv@mau.test', actor_name: 'nv', luc: '03/12 09:20', truoc: { thang: '2026-11-01' }, sau: { thang: '2026-11-01', so: 'HTH-2026-11', so_chang: 3, doi_vnd: '2680000' }, ly_do: null },
  { id: 1, viec: 'ghi_tien_ve', actor: 'nv@mau.test', actor_name: 'nv', luc: '14/11 15:05', truoc: { con_vnd: '1300000' }, sau: { thang: '2026-10-01', ngay: '2026-11-14', so_tien_vnd: '1300000', con_vnd: '0' }, ly_do: null }] }));
BanThu.on('GET', '/api/v7/doixe/bang-gia', () => ({ hom_nay: HOM_NAY, ben: { ma: 'hth', ten: 'HTH' },
  tuyen: [{ id: 1, loai: 'hang', hang: 'Hàng mẫu', di: 'Tỉnh A', den: 'Cảng A', ten: 'Hàng mẫu · Tỉnh A → Cảng A', dang_dung: true,
    gia: [{ tu_ngay: '2026-01-01', gia_vnd: '1000000' }], ten_goc: ['HANG MAU|TINH A'], cho_doi: ['2026-12-03'] },
  { id: 2, loai: 'chuyen_cang', hang: null, di: 'Các cảng', den: null, ten: 'Chuyển cảng · Các cảng', dang_dung: true,
    gia: [{ tu_ngay: '2026-01-01', gia_vnd: '300000' }], ten_goc: [], cho_doi: [] }],
  phat_sinh: [{ ma: 'kiem_hoa', ten: 'Kiểm hoá', cach: 'co_dinh', muc_vnd: null, muc_them_vnd: null, chi_ho: true, cot: 'ps', ten_goc: ['HA KIEM HOA', 'KIEM HOA'] },
    { ma: 'neo', ten: 'Neo', cach: 'theo_ngay', muc_vnd: null, muc_them_vnd: null, chi_ho: false, cot: 'ps', ten_goc: ['NEO'] }] }));
})();
