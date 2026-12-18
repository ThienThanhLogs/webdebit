// Dữ liệu giả cho bản bấm thử màn Đội xe (CHI-PHI-XE-01): tổng quan, sổ từng người và từng xe, lịch sử. Chỉ đọc: lệnh ghi
// (POST /api/v7/doixe/...) chưa khai nên trả 503. Dạng trả lời lấy theo get_tong / get_so của máy chủ; tên, biển số, container,
// số tiền đều bịa. Nạp sau ban-thu-shim.js, trước script của trang.
(() => {
'use strict';
const HOM_NAY = '2026-12-16';
const thangOf = iso => `${iso.slice(0, 7)}-01`;
const PHI = [['nang', 'Phí nâng', 12], ['nangha', 'Nâng hạ', 13], ['cau', 'Cầu đường', 14], ['neo', 'Neo', 15], ['xi', 'Xí cont', 16],
  ['dao', 'Đảo cont', 17], ['moi', 'Cont mới', 18], ['doi', 'Dời cont', 19], ['seal', 'Mua seal', 20], ['bai', 'Bãi chờ', 21],
  ['dieu', 'Điều độ', 22], ['dau', 'Đổ dầu', 23], ['ps', 'Phát sinh', 24], ['may', 'Nổ máy', 27], ['vetc', 'VETC', 26]]
  .map(([ma, ten, cot], i) => ({ ma, ten, ten_day_du: null, thu_tu: i + 1, cot_sheet: cot, cong_ty_tra: ma === 'vetc' }));
const nguoi = [{ id: 1, ten: 'Tài xế Mẫu A', vai: 'tai_xe', so_du_dau: 0 }, { id: 2, ten: 'Tài xế Mẫu B', vai: 'tai_xe', so_du_dau: 1000000 },
  { id: 3, ten: 'Đi lệnh Mẫu', vai: 'di_lenh', so_du_dau: -3000000 }];
const xe = [{ id: 1, bien_so: '99Z-900.01', nhom: 'NHOM MAU', thue_ngoai: false, tai_xe_id: 1, dang_dung: true },
  { id: 2, bien_so: '99Z-900.02', nhom: 'NHOM MAU', thue_ngoai: false, tai_xe_id: 2, dang_dung: true },
  { id: 3, bien_so: '99Y-800.01', nhom: 'THUE MAU', thue_ngoai: true, tai_xe_id: null, dang_dung: true }];
let seq = 100;
const chang = [], ung = [];
const add = (ngay, cont, phi, o = {}) => {
  const id = ++seq;
  chang.push({ id, ngay, container: cont, loai: 'hang', xe_id: 1, tai_xe_id: 1, tra: 'nguoi', nguoi_tra_id: 1, noi_lay: 'KHO MẪU', noi_ha: 'CẢNG MẪU',
    kho: null, tinh: null, ten_hang: null, ghi_chu: null, neo_ngay: null, may_gio: null, km: null, sau_khoa: false, da_bo: false, da_xoa: false,
    actor: 'nv', luc: '01/12 08:00', chuyen: cont.endsWith('1') ? { khach: 'KHÁCH MẪU', ngay, tu: 'KHO MẪU', den: 'CẢNG MẪU' } : null,
    dong: [{ id: ++seq, loai: 'goc', dot_hoan_id: null, dot_ngay: null, dc_phi: null, dc_truoc_vnd: null, dc_sau_vnd: null, actor: 'nv', luc: '01/12 08:00', phi }], ...o });
};
add('2026-11-08', 'MAUU1000001', { nang: '450000', nangha: '350000' });
add('2026-12-02', 'MAUU1000011', { nangha: '300000', vetc: '120000', ps: '50000' });
add('2026-12-04', 'MAUU1000002', {});
add('2026-12-07', 'MAUU1000031', { nang: '500000', cau: '90000' }, { xe_id: 2, tai_xe_id: 2, nguoi_tra_id: 3 });
add('2026-12-09', 'MAUU1000041', { neo: '200000', dau: '600000' }, { xe_id: 2, tai_xe_id: 2, nguoi_tra_id: 2 });
add('2026-12-12', 'MAUU1000051', { nangha: '280000' }, { xe_id: 3, tai_xe_id: null, nguoi_tra_id: 3 });
ung.push({ id: 1, nguoi_id: 1, ngay: '2026-12-01', so_tien_vnd: '500000', ghi_chu: 'ứng đầu tháng', actor: 'nv', luc: '01/12 08:10', huy: null });
const events = [{ id: 1, viec: 'them_chang', actor: 'nv@mau.test', actor_name: 'nv', luc: '12/12 09:15', truoc: {}, sau: { so_dong: 1, tu: '2026-12-12', den: '2026-12-12', tien_vnd: '280000' }, ly_do: null, nguoi_id: 3 }];
const tienDong = d => Object.entries(d.phi).filter(([k]) => k !== 'vetc').reduce((s, [, v]) => s + Number(v), 0);
const khoa = t => t !== thangOf(HOM_NAY);
function soDu(id, truoc = null) {
  let s = nguoi.find(n => n.id === id).so_du_dau;
  for (const c of chang) if (!c.da_xoa && c.nguoi_tra_id === id && (!truoc || c.ngay < truoc)) for (const d of c.dong) s += tienDong(d);
  for (const u of ung) if (u.nguoi_id === id && !u.huy && (!truoc || u.ngay < truoc)) s -= Number(u.so_tien_vnd);
  return s;
}
function chung() {
  const t = [...new Set([...chang.map(c => thangOf(c.ngay)), thangOf(HOM_NAY)])].sort();
  return { hom_nay: HOM_NAY, loai_phi: PHI, thang_co: t, khoa: Object.fromEntries(t.map(m => [m, khoa(m)])),
    danh_muc: { nguoi: nguoi.map(n => ({ id: n.id, ten: n.ten, vai: n.vai, dang_dung: true })), xe } };
}
const tong = thang => {
  const m = thang ?? thangOf(HOM_NAY);
  return { ...chung(), thang: m,
    nguoi: nguoi.map(n => ({ id: n.id, ten: n.ten, vai: n.vai, xe_id: xe.find(x => x.tai_xe_id === n.id)?.id ?? null, so_du_vnd: String(soDu(n.id)),
      chua_hoan: chang.filter(c => c.nguoi_tra_id === n.id).flatMap(c => c.dong).filter(d => !d.dot_hoan_id && tienDong(d) !== 0).length })),
    xe: xe.map(x => { const ds = chang.filter(c => c.xe_id === x.id && thangOf(c.ngay) === m);
      return { ...x, chang: ds.length, chua_phi: ds.filter(c => c.dong.every(d => !Object.keys(d.phi).length)).length }; }) };
};
const so = (loai, id, thang) => {
  const m = thang ?? thangOf(HOM_NAY);
  if (loai === 'xe') return { ...chung(), thang: m, loai, xe: xe.find(x => x.id === id), chang: chang.filter(c => c.xe_id === id && thangOf(c.ngay) === m) };
  const n = nguoi.find(x => x.id === id), inM = d => thangOf(d) === m;
  let chi = 0;
  for (const c of chang) if (c.nguoi_tra_id === id && inM(c.ngay)) for (const d of c.dong) chi += tienDong(d);
  const u = ung.filter(x => x.nguoi_id === id && inM(x.ngay)).reduce((s, x) => s + Number(x.so_tien_vnd), 0);
  const dau = soDu(id, m);
  return { ...chung(), thang: m, loai, nguoi: { id: n.id, ten: n.ten, vai: n.vai, xe_id: xe.find(x => x.tai_xe_id === id)?.id ?? null },
    so_du_vnd: String(soDu(id)), the: { dau_vnd: String(dau), chi_vnd: String(chi), hoan_vnd: '0', ung_vnd: String(u), cuoi_vnd: String(dau + chi - u) },
    ung: ung.filter(x => x.nguoi_id === id && inM(x.ngay)), dot: [],
    chang: chang.filter(c => inM(c.ngay) && (c.tai_xe_id === id || c.nguoi_tra_id === id)),
    chua_hoan: chang.filter(c => c.nguoi_tra_id === id && c.dong.some(d => !d.dot_hoan_id && tienDong(d) !== 0)) };
};
BanThu.on('GET', '/api/v7/doixe', (_body, q) => tong(q.get('thang')));
BanThu.on('GET', '/api/v7/doixe/so', (_body, q) => so(q.get('loai'), Number(q.get('id')), q.get('thang')));
BanThu.on('GET', '/api/v7/doixe/lich-su', () => ({ events }));
})();
