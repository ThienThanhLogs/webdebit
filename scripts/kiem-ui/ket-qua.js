'use strict';
// Gom kết quả của cổng kiểm giao diện thành bốn mức rồi viết báo cáo. Không mở trình duyệt (test: scripts/test-kiem-ui.js).
//
// Mức, theo docs/ux-guidelines.md mục "Kiểm giao diện trước khi bàn giao":
//   BLOCKER, WARNING   phép kiểm đã chạy và thấy lỗi.
//   PASS               phép kiểm đã chạy và đạt ở mọi chỗ đã chạy.
//   NOT TESTED         phép kiểm không chạy. Không bao giờ được tính là đạt.
//
// Mỗi màn khai đủ phép kiểm trong một bảng: { mã: { nhom, ten, muc, khongDo } }. Phép kiểm không để lại kết quả nào thì:
//   có `khongDo` (máy không đo được), hoặc lần chạy này khai bỏ qua -> NOT TESTED kèm lý do.
//   còn lại -> BLOCKER: đổi tên một bộ chọn không được làm cổng xanh.
const MUC = ['BLOCKER', 'WARNING', 'PASS', 'NOT TESTED'];

/** Sổ ghi kết quả của một lần chạy. `ghi(mã, đạt, { o, ct, muc })`: o là chỗ đo (cỡ, trạng thái), ct là chi tiết khi hỏng. */
function moSo() {
  const dong = [];
  const ghi = (ma, dat, them = {}) => { dong.push({ ma, dat: !!dat, ...them }); return !!dat; };
  return { dong, ghi };
}

/** Mỗi phép kiểm một hàng: mức nặng nhất trong mọi lần chạy, số lần chạy, các chỗ hỏng. `boQua`: { mã: lý do } của riêng lần chạy này. */
function tongHop(phepKiem, dong, boQua = {}) {
  const la = dong.find(d => !phepKiem[d.ma]);
  if (la) throw new Error(`Phép kiểm "${la.ma}" chưa khai trong bảng phepKiem.`);
  const hang = Object.entries(phepKiem).map(([ma, khai]) => {
    const lan = dong.filter(d => d.ma === ma), hong = lan.filter(d => !d.dat);
    const goc = { ma, nhom: khai.nhom, ten: khai.ten, lan: lan.length, hong };
    if (!lan.length) return khai.khongDo || boQua[ma] ? { ...goc, muc: 'NOT TESTED', lyDo: khai.khongDo || boQua[ma] } : { ...goc, muc: 'BLOCKER', lyDo: 'phép kiểm bắt buộc nhưng không chạy được lần nào' };
    if (!hong.length) return { ...goc, muc: 'PASS' };
    const nang = hong.some(d => (d.muc || khai.muc || 'BLOCKER') === 'BLOCKER');
    return { ...goc, muc: nang ? 'BLOCKER' : 'WARNING' };
  });
  return hang.sort((a, b) => MUC.indexOf(a.muc) - MUC.indexOf(b.muc));
}

const dem = hang => Object.fromEntries(MUC.map(m => [m, hang.filter(h => h.muc === m).length]));
/** 0 khi không còn BLOCKER. NOT TESTED không làm đỏ cổng, nhưng luôn được nêu riêng, không gộp vào phần đạt. */
const maThoat = hang => (hang.some(h => h.muc === 'BLOCKER') ? 1 : 0);
const cauKet = hang => { const n = dem(hang); return `${n.BLOCKER ? `KHÔNG ĐẠT: ${n.BLOCKER} BLOCKER` : 'Không còn BLOCKER'} · ${n.WARNING} WARNING · ${n.PASS} PASS · ${n['NOT TESTED']} NOT TESTED (không tính là đạt)`; };

/** Lỗi thực thi của một lượt chạy: việc không chạy tới cuối, trang ném lỗi JavaScript. Mỗi loại nêu một câu.
    `tru`: { mã: /câu/ } của lỗi cố ý cấy; chỉ dòng khớp đúng câu đó mới được bỏ qua, lỗi khác cùng mã vẫn tính. */
const LOI_LUOT = { 'chay-het': 'không chạy hết', 'loi-js': 'báo lỗi JavaScript' };
const loiLuot = (dong, ban, tru = {}) => Object.keys(LOI_LUOT).flatMap(ma => dong.filter(d => d.ma === ma && !d.dat && !tru[ma]?.test(d.ct || '')).slice(0, 1).map(d => `${ban} ${LOI_LUOT[ma]}: ${d.ct ?? ''}`));
/** Một phép kiểm đi không hết luồng (`gay`) cũng là lỗi thực thi của lượt chạy. `daNeu(mã)`: phần chấm từng phép kiểm đã nêu mã này rồi, không nêu lại. */
const gayLuot = (dong, ban, daNeu) => dong.filter(d => d.gay && !daNeu(d.ma)).slice(0, 1).map(d => `${ban} có phép kiểm gãy (${d.ma}): ${d.ct ?? ''}`);

/** Một lỗi cấy vào có thật sự bị bắt không. `phai`: { mã: /câu phép kiểm phải nói ra/ }; `sach`, `loi`: dòng kết quả của bản sạch và của bản có lỗi.
    Chỉ tính khi phép kiểm đo được và nói đúng lỗi đó. Gãy giữa chừng, hết giờ chờ (`gay`), không chạy, hay đỏ vì chuyện khác đều không phải là bắt được.
    Lượt chạy có lỗi thực thi cũng không làm bằng chứng được, dù phép kiểm đã nói đúng câu: ở bản sạch thì nêu trong `ly`, ở bản có lỗi thì nêu trong `loiChay`.
    Đo ra đúng câu rồi chính luồng đó gãy ở bước sau cũng là lỗi thực thi: phép kiểm thấy lỗi thì phải dừng gọn, không đi tiếp vào bước không còn chạy được.
    Lỗi cấy cố ý làm trang ném lỗi thì khai mã đó trong `phai` kèm câu phải gặp: nó được chấm như mọi mã bị nhắm, còn lỗi khác câu đó vẫn là lỗi thực thi. */
function ketCay(phai, sach, loi) {
  const tung = [], thay = [], chuaBat = new Set(), cua = (ds, ma) => ds.filter(d => d.ma === ma), cau = ds => `"${(ds[0].ct || '').slice(0, 90)}"`;
  for (const [ma, vi] of Object.entries(phai)) {
    const a = cua(sach, ma), xau = a.filter(d => !d.dat), do_ = cua(loi, ma).filter(d => !d.dat), do1 = do_.filter(d => !d.gay), dung = do1.find(d => vi.test(d.ct || ''));
    if (!a.length) tung.push(`${ma} không chạy trên bản sạch`); else if (xau.length) tung.push(`${ma} đã đỏ sẵn trên bản sạch: ${cau(xau)}`);
    if (dung) thay.push(`${ma}: ${dung.ct}`); else { chuaBat.add(ma); tung.push(`${ma} ${do1.length ? `đỏ vì chuyện khác: ${cau(do1)}` : do_.length ? `gãy giữa chừng, không đo được: ${cau(do_)}` : cua(loi, ma).length ? 'vẫn xanh' : 'không chạy'}`); }
  }
  const thieu = [...loiLuot(sach, 'bản sạch'), ...gayLuot(sach, 'bản sạch', ma => ma in phai), ...tung], loiChay = [...loiLuot(loi, 'bản có lỗi', phai), ...gayLuot(loi, 'bản có lỗi', ma => chuaBat.has(ma))];
  return { dat: !thieu.length && !loiChay.length, ly: thieu.length ? thieu : thay, loiChay };
}
/** Đối chứng đúng khi không bị tính là bắt được, mọi phép kiểm bị nhắm đều kết luận đúng câu đã khai (`ra`), và lỗi thực thi của lượt chạy đúng như
    đã khai (`loiChay`): không khai mà có, hay khai mà không gặp, đều là đối chứng hỏng. */
const dungDoiChung = (c, ket) => !ket.dat && ket.ly.length === Object.keys(c.phai).length && ket.ly.every(l => l.includes(c.ra)) && (c.loiChay ? ket.loiChay.length > 0 && ket.loiChay.every(l => l.includes(c.loiChay)) : !ket.loiChay.length);

/** Các chỗ hỏng cùng chi tiết thì gộp một dòng, kèm nơi gặp. */
function gopHong(hong, toiDa = 6) {
  const theo = new Map();
  for (const h of hong) { const k = h.ct || ''; if (!theo.has(k)) theo.set(k, []); if (h.o) theo.get(k).push(h.o); }
  const ra = [...theo].map(([ct, noi]) => [ct, [...new Set(noi)]].map((x, i) => i ? x.slice(0, 4).join('; ') + (x.length > 4 ? ` và ${x.length - 4} chỗ nữa` : '') : x).filter(Boolean).join(' — '));
  return ra.length > toiDa ? [...ra.slice(0, toiDa), `còn ${ra.length - toiDa} dòng trong ket-qua.json`] : ra;
}

// Thoát gạch chéo ngược trước rồi mới tới gạch đứng: ô có sẵn gạch chéo ngược đứng trước gạch đứng thì bảng vẫn không vỡ cột.
const oBang = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
const bangMd = ([dau, ...than]) => [`| ${dau.map(oBang).join(' | ')} |`, `|${dau.map(() => '---').join('|')}|`, ...than.map(r => `| ${r.map(oBang).join(' | ')} |`)].join('\n');

/** Bảng Trước → Sau theo từng phép kiểm, bỏ những hàng đạt ở cả hai bản. */
function bangTienTrien(truoc, sau) {
  const cu = Object.fromEntries(truoc.map(h => [h.ma, h.muc])), bo = m => m === 'PASS' || m === 'NOT TESTED';
  return ['Trước và sau theo từng phép kiểm', ['Phép kiểm', 'Trước', 'Sau'], ...sau.filter(h => !(bo(cu[h.ma]) && bo(h.muc))).map(h => [`${h.nhom}: ${h.ten}`, cu[h.ma], h.muc])];
}

/** So với bản nào và đã khai khối định sửa chưa. Hai lần chạy khác mốc thì số WARNING khác nhau, nên mốc phải đi cùng con số. */
const mocSo = kq => (kq.truoc ? `So với ${kq.truoc}, ${kq.sua ? `định sửa: ${kq.sua}` : 'chưa khai --sua'}` : 'Không so với bản nào');

/** Bản in ra màn hình lệnh: câu kết, các bảng số, rồi từng BLOCKER và WARNING với vài chỗ hỏng đầu. */
function tomTat(kq) {
  const ra = [cauKet(kq.hang), `Bản kiểm ${kq.file}. ${mocSo(kq)}.`, ...kq.bang.slice(0, 1).map(([ten, ...hang]) => `\n${ten}\n${bangMd(hang)}`)];
  for (const muc of ['BLOCKER', 'WARNING']) for (const h of kq.hang.filter(x => x.muc === muc)) ra.push(`\n${muc} ${h.ma}: ${h.ten}${h.lyDo ? ` (${h.lyDo})` : ''}`, ...gopHong(h.hong, 3).map(d => `  ${d.slice(0, 220)}`));
  return ra.join('\n');
}

/** Báo cáo chữ. `kq`: { ten, file, truoc, luc, giay, hang, bang: [[tên bảng, hàng...]], doi: [dòng], anh: [{ ten, truoc, sau }] } */
function baoCaoMd(kq) {
  const ra = [`# Kiểm giao diện: ${kq.ten}`, '', `**${cauKet(kq.hang)}**`, '', `- Bản kiểm: \`${kq.file}\``, `- ${mocSo(kq)}`, `- Lúc: ${kq.luc}, chạy ${kq.giay} giây`];
  for (const [ten, ...hang] of kq.bang) ra.push('', `## ${ten}`, '', bangMd(hang));
  for (const muc of ['BLOCKER', 'WARNING', 'NOT TESTED']) {
    const hs = kq.hang.filter(h => h.muc === muc); if (!hs.length) continue;
    ra.push('', `## ${muc}`, '');
    for (const h of hs) { ra.push(`- **${h.nhom}: ${h.ten}** (\`${h.ma}\`)${h.lyDo ? `: ${h.lyDo}` : ` hỏng ${h.hong.length}/${h.lan} lần`}`); for (const d of gopHong(h.hong)) ra.push(`  - ${d}`); }
  }
  const dat = kq.hang.filter(h => h.muc === 'PASS');
  if (dat.length) ra.push('', '## PASS', '', ...dat.map(h => `- ${h.nhom}: ${h.ten} (\`${h.ma}\`, ${h.lan} lần)`));
  if (kq.doi.length) ra.push('', '## Đổi gì so với bản trước', '', 'Khối không định sửa mà nằm trong danh sách này là hồi quy, phải xem lại.', '', ...kq.doi.map(d => `- ${d}`));
  return ra.join('\n') + '\n';
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** Báo cáo có ảnh Trước / Sau, mở bằng trình duyệt. */
function baoCaoHtml(kq) {
  const mau = { BLOCKER: '#a3221f', WARNING: '#804600', PASS: '#17663a', 'NOT TESTED': '#545e6b' };
  const bang = ([ten, dau, ...than]) => `<h2>${esc(ten)}</h2><table><tr>${dau.map(o => `<th>${esc(o)}</th>`).join('')}</tr>${than.map(r => `<tr>${r.map(o => `<td>${esc(o)}</td>`).join('')}</tr>`).join('')}</table>`;
  const muc = m => { const hs = kq.hang.filter(h => h.muc === m); return hs.length ? `<h2 style="color:${mau[m]}">${m} (${hs.length})</h2><ul>${hs.map(h => `<li><b>${esc(h.nhom)}: ${esc(h.ten)}</b> <code>${h.ma}</code>${h.lyDo ? ` ${esc(h.lyDo)}` : ''}${h.hong.length ? `<ul>${gopHong(h.hong).map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>` : ''; };
  const anh = kq.anh.map(a => `<h3>${esc(a.ten)}${a.khac == null ? '' : ` <small>khác ${a.khac}% điểm ảnh</small>`}</h3><div class="doi">${a.truoc ? `<figure><figcaption>Trước</figcaption><a href="${esc(a.truoc)}"><img loading="lazy" src="${esc(a.truoc)}" alt="Trước"></a></figure>` : ''}<figure><figcaption>Sau</figcaption><a href="${esc(a.sau)}"><img loading="lazy" src="${esc(a.sau)}" alt="Sau"></a></figure></div>`).join('');
  return `<!DOCTYPE html><html lang="vi"><meta charset="utf-8"><title>Kiểm giao diện: ${esc(kq.ten)}</title><style>body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;margin:24px;color:#1c222b;max-width:1500px}h2{font-size:18px;margin:28px 0 8px}h3{font-size:15px;margin:20px 0 6px}small{color:#545e6b;font-weight:400}table{border-collapse:collapse}td,th{border:1px solid #dfe4ea;padding:4px 10px;text-align:left}code{color:#545e6b}.doi{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;align-items:start}figure{margin:0}figcaption{color:#545e6b}img{max-width:100%;border:1px solid #dfe4ea}</style>`
    + `<h1 style="font-size:22px">Kiểm giao diện: ${esc(kq.ten)}</h1><p><b>${esc(cauKet(kq.hang))}</b></p><p>Bản kiểm: <code>${esc(kq.file)}</code>. ${esc(mocSo(kq))}. ${esc(kq.luc)}, ${kq.giay} giây.</p>`
    + kq.bang.map(bang).join('') + ['BLOCKER', 'WARNING', 'NOT TESTED', 'PASS'].map(muc).join('') + (kq.doi.length ? `<h2>Đổi gì so với bản trước</h2><ul>${kq.doi.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : '') + (anh ? `<h2>Ảnh</h2>${anh}` : '') + '</html>\n';
}

/** Từng khối đổi gì giữa hai bản, ở cùng cỡ và trạng thái: kích thước, chữ mất, chữ thêm, kiểu chữ. `truoc`, `sau`: { tên khối: { h, w, chu, kieu } | null } */
function soKhoi(truoc, sau) {
  const ra = {};
  for (const ten of new Set([...Object.keys(truoc), ...Object.keys(sau)])) {
    const a = truoc[ten], b = sau[ten];
    if (!a && !b) continue;
    if (!a || !b) { ra[ten] = { [a ? 'bien' : 'moi']: true, mat: a ? a.chu : [], them: b ? b.chu : [] }; continue; }
    const mat = a.chu.filter(x => !b.chu.includes(x)), them = b.chu.filter(x => !a.chu.includes(x));
    const kieu = [...a.kieu.filter(x => !b.kieu.includes(x)).map(x => `bỏ ${x}`), ...b.kieu.filter(x => !a.kieu.includes(x)).map(x => `thêm ${x}`)];
    if (a.h !== b.h || a.w !== b.w || mat.length || them.length || kieu.length) ra[ten] = { cao: a.h === b.h ? null : [a.h, b.h], rong: a.w === b.w ? null : [a.w, b.w], mat, them, kieu };
  }
  return ra;
}

/** Gộp kết quả `soKhoi` của nhiều cỡ, nhiều dữ liệu thành vài dòng một khối. `theo`: [{ o, doi: soKhoi(...) }] */
function gomDoi(theo) {
  const khoi = new Map();
  for (const { o, doi } of theo) for (const [ten, d] of Object.entries(doi)) {
    const k = khoi.get(ten) || khoi.set(ten, { noi: [], cao: new Map(), mat: new Set(), them: new Set(), kieu: new Set(), khac: new Set() }).get(ten);
    k.noi.push(o); if (d.cao) k.cao.set(o, `${d.cao[0]} → ${d.cao[1]}px`); if (d.bien) k.khac.add('biến mất'); if (d.moi) k.khac.add('mới có');
    for (const c of d.mat) k.mat.add(c); for (const c of d.them) k.them.add(c); for (const c of d.kieu || []) k.kieu.add(c);
  }
  const ke = (nhan, tap, n) => { const x = [...tap]; return x.length ? [`${nhan} ${x.slice(0, n).join(', ')}${x.length > n ? ` và ${x.length - n} mục nữa` : ''}`] : []; };
  return [...khoi].map(([ten, k]) => `${ten} (${k.noi.length} chỗ): ${[...k.khac, ...ke('cao', [...k.cao].map(([o, c]) => `${c} (${o})`), 3), ...ke('mất chữ', [...k.mat].map(c => `"${c}"`), 8), ...ke('thêm chữ', [...k.them].map(c => `"${c}"`), 8), ...ke('kiểu chữ', k.kieu, 6)].join('; ') || 'đổi bề rộng'}`);
}

module.exports = { MUC, moSo, tongHop, ketCay, dungDoiChung, dem, maThoat, cauKet, gopHong, bangMd, bangTienTrien, tomTat, baoCaoMd, baoCaoHtml, soKhoi, gomDoi };
