'use strict';
// Cổng kiểm giao diện: mở bản thử của một màn ở nhiều cỡ và nhiều loại dữ liệu, đi luồng như người dùng, so với bản trước, viết báo cáo có ảnh.
//
//   npm run check:ui:so-khach                    bản đang sửa, so với bản đã commit gần nhất khác nó
//   npm run check:ui:so-khach -- --nhanh         chỉ 1265×560 và 390×844, dùng khi đang sửa dở (cỡ còn lại ghi NOT TESTED)
//   npm run check:ui:so-khach -- --tu-kiem       cấy từng lỗi đã biết vào bản đang sửa, chứng minh phép kiểm còn bắt được
//   Tham số: --file <html>  --truoc <ref git | html | khong>  --sua "Dải tháng,Phiếu thu" (khối định sửa)  --ra <thư mục ngoài repo>
//
// Mã thoát: 0 là không còn BLOCKER, 1 là còn, 2 là lệnh không chạy được. Không gọi mạng, không ghi sổ thật. Ảnh và báo cáo nằm ngoài repo.
// Khai một màn: scripts/kiem-ui/<màn>.js. Cách dùng và cách thêm màn: docs/development.md, mục "Kiểm giao diện Sổ khách".
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process'), { pathToFileURL } = require('node:url');
const K = require('./kiem-ui/ket-qua.js'), { khacAnh } = require('./kiem-ui/do.js');

const GOC = path.resolve(__dirname, '..');
const MAN = { 'so-khach': () => require('./kiem-ui/so-khach.js') };
const SONG_SONG = 5;   // số trang mở cùng lúc: đủ nhanh mà không ăn hết bộ nhớ máy
const SO_SANH = ['mat-chu', 'it-dong-hon', 'keo-ngang', 'ngoai-pham-vi'];

function docThamSo(argv) {
  const o = { man: null }, coGiaTri = ['file', 'truoc', 'sua', 'ra'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], t = a.replace(/^--/, '');
    if (!a.startsWith('--')) { if (o.man) throw new Error(`Thừa tham số "${a}".`); o.man = a; } else if (coGiaTri.includes(t)) { if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Thiếu giá trị cho ${a}.`); o[t] = argv[++i]; } else if (t === 'nhanh') o.nhanh = true; else if (t === 'tu-kiem') o.tuKiem = true; else throw new Error(`Không có tham số ${a}.`);
  }
  if (!MAN[o.man]) throw new Error(`Chưa khai màn "${o.man || ''}". Đang có: ${Object.keys(MAN).join(', ')}.`);
  return o;
}
/** Thư mục để ảnh và báo cáo. Không nhận chỗ nằm trong repo: repo public, ảnh dễ bị đưa lên nhầm. */
function noiGhi(ra, ma, luc) {
  const dau = [luc.getFullYear(), luc.getMonth() + 1, luc.getDate(), '-', luc.getHours(), luc.getMinutes(), luc.getSeconds()].map(x => (typeof x === 'number' ? String(x).padStart(2, '0') : x)).join('');
  const noi = path.resolve(ra || path.join(os.tmpdir(), 'webdebit-kiem-ui', `${ma}-${dau}`)), tuGoc = path.relative(GOC, noi);
  if (tuGoc === '' || (!tuGoc.startsWith('..') && !path.isAbsolute(tuGoc))) throw new Error('--ra phải nằm ngoài repo.');
  return noi;
}
const git = a => execFileSync('git', a, { cwd: GOC, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
/** Bản trước để so: file html, hoặc cùng đường dẫn ở một ref git. Không chỉ mốc thì là HEAD; đã commit rồi nên bản đang kiểm trùng HEAD thì lùi về bản
    ngay trước lần sửa file gần nhất, để trước và sau khi commit vẫn so cùng một cặp. Chỉ mốc mà trùng bản đang kiểm thì không có gì để so. */
function layBanTruoc(o, man, sau, noi, lenh = git) {
  if (o.truoc === 'khong') return { lyDo: 'chạy với --truoc khong' };
  if (/\.html$/i.test(o.truoc || '')) return { file: path.resolve(o.truoc), ten: o.truoc };
  const nay = fs.readFileSync(sau, 'utf8').replace(/\r/g, ''), trung = chu => chu.toString().replace(/\r/g, '') === nay, ref = o.truoc || 'HEAD';
  const doc = r => { try { return lenh(['show', `${r}:${man.file}`]); } catch { return null; } }, ghi = (chu, ten) => { const file = path.join(noi, 'ban-truoc.html'); fs.writeFileSync(file, chu); return { file, ten }; };
  const chu = doc(ref);
  if (chu == null) return { lyDo: `không có ${man.file} ở ${ref}` };
  if (!trung(chu)) return ghi(chu, `${ref}:${man.file}`);
  if (o.truoc) return { lyDo: `bản đang kiểm trùng bản ở ${ref}` };
  const lui = (() => { try { const lan = lenh(['log', '-1', '--format=%h', '--', man.file]).toString().trim(); return lan && lenh(['rev-parse', '--short', `${lan}~1`]).toString().trim(); } catch { return ''; } })(), cu = lui ? doc(lui) : null;
  return cu != null && !trung(cu) ? ghi(cu, `${lui}:${man.file} (bản trước lần sửa gần nhất, vì bản đang kiểm trùng HEAD)`) : { lyDo: 'bản đang kiểm trùng bản ở HEAD, lịch sử không có bản nào trước lần sửa gần nhất: chỉ mốc bằng --truoc' };
}

async function chayNhieu(viec, n = SONG_SONG) { const cho = [...viec]; await Promise.all(Array.from({ length: Math.min(n, cho.length) }, async () => { while (cho.length) await cho.shift()(); })); }

/** Chạy một việc ở một cỡ trên một trang mới. Việc gãy giữa chừng là BLOCKER, không phải lý do để bỏ qua. Mỗi lỗi JavaScript khác nhau của trang ghi một dòng. */
async function chayViec(browser, man, url, viec, kho, ghi, tuy = {}) {
  const o = man.tenKho(kho); let page = null, ra = null;
  try { page = await man.moTrang(browser, url, kho, tuy.cay); ra = await viec.chay(page, kho, ghi, tuy); ghi('chay-het', true); } catch (e) { ghi('chay-het', false, { o, ct: `${viec.ten}: ${e.message.split('\n')[0].slice(0, 200)}` }); }
  if (page) { const noi = `${o}, ${viec.ten}`, loi = [...new Set(page.loi)]; if (!loi.length) ghi('loi-js', true, { o: noi }); for (const ct of loi) ghi('loi-js', false, { o: noi, ct }); await page.close(); }
  return ra;
}

/** Nhãn có ở bản trước mà không còn ở bất kỳ khối nào của bản sau, cùng cỡ và cùng dữ liệu. Bỏ qua số và ngày: chúng đi theo dữ liệu. */
const chuCua = (khoi, ca) => new Set(Object.values(khoi).flatMap(k => (k ? [...k.chu, ...(ca && k.nut || [])] : [])).filter(c => /\p{L}{2}/u.test(c)));   // `ca`: cả chữ trọn của nút, vì một nhãn có thể nằm ở hai thẻ ("1" và "ảnh")
function soBan(man, truoc, sau, ghi, sua) {
  const theo = [], matO = new Map();
  for (const co of Object.keys(sau)) for (const [data, khoi] of Object.entries(sau[co]?.khoi || {})) {
    const cu = truoc[co]?.khoi?.[data]; if (!cu) continue;
    theo.push({ o: `${co}, ${data}`, doi: K.soKhoi(cu, khoi) });
    const con = chuCua(khoi, true); for (const c of chuCua(cu)) if (!con.has(c)) matO.set(c, [...(matO.get(c) || []), `${co}, ${data}`]);
  }
  if (!matO.size) ghi('mat-chu', true); for (const [c, noi] of matO) for (const o of noi) ghi('mat-chu', false, { o, ct: `"${c.slice(0, 60)}"` });
  if (sua) { const cho = sua.split(',').map(s => s.trim()), la = theo.flatMap(t => Object.keys(t.doi).filter(k => !cho.includes(k)).map(k => ({ o: t.o, k }))); if (!la.length) ghi('ngoai-pham-vi', true); for (const x of la) ghi('ngoai-pham-vi', false, { o: x.o, ct: x.k }); }
  return K.gomDoi(theo);
}

async function soAnh(browser, noi) {
  const co = d => (fs.existsSync(path.join(noi, d)) ? fs.readdirSync(path.join(noi, d)).sort() : []), truoc = new Set(co('truoc')), ra = [], trang = await browser.newPage();
  const doc = f => fs.readFileSync(path.join(noi, f)).toString('base64');
  for (const f of co('sau')) { const a = { ten: f.replace('.png', ''), sau: `sau/${f}` }; if (truoc.has(f)) { a.truoc = `truoc/${f}`; a.khac = await trang.evaluate(khacAnh, [doc(a.truoc), doc(a.sau)]); } ra.push(a); }
  await trang.close(); return ra;
}

async function kiem(browser, man, o, noi) {
  const luc = new Date(), sau = path.resolve(o.file || path.join(GOC, man.file)), truoc = layBanTruoc(o, man, sau, noi), kho = o.nhanh ? man.KHO.slice(0, 2) : man.KHO;
  const ban = [{ ma: 'sau', url: pathToFileURL(sau).href }, ...(truoc.file ? [{ ma: 'truoc', url: pathToFileURL(truoc.file).href }] : [])].map(b => ({ ...b, so: K.moSo(), do: {} })), viec = [];
  for (const v of man.VIEC) for (const k of v.kho) if (kho.some(x => x === k)) for (const b of ban) {
    const anh = path.join(noi, b.ma); fs.mkdirSync(anh, { recursive: true });
    viec.push(async () => { (b.do[v.ten] ??= {})[man.tenKho(k)] = await chayViec(browser, man, b.url, v, k, b.so.ghi, { anh }); });
  }
  await chayNhieu(viec);
  const [s, t] = ban, boQua = {}; let doi = [];
  if (o.nhanh) boQua['du-co'] = `chạy với --nhanh, chưa chạy ${man.KHO.slice(2).map(man.tenKho).join(', ')}`; else s.so.ghi('du-co', true);
  if (t) { doi = soBan(man, t.do['bố cục'], s.do['bố cục'], s.so.ghi, o.sua); man.soSanh({ sau: s.do[man.soDo], truoc: t.do[man.soDo] }, s.so.ghi); if (!o.sua) boQua['ngoai-pham-vi'] = 'chưa khai khối định sửa: thêm --sua "tên khối,tên khối", hoặc tự đọc mục "Đổi gì so với bản trước"'; } else for (const m of SO_SANH) boQua[m] = truoc.lyDo;
  const hang = K.tongHop(man.PHEP_KIEM, s.so.dong, boQua), cu = t && K.tongHop(man.PHEP_KIEM, t.so.dong, Object.fromEntries([...SO_SANH, 'du-co'].map(m => [m, 'chỉ chấm ở bản đang kiểm'])));
  return { ten: man.ten, file: path.relative(GOC, sau).replace(/\\/g, '/'), truoc: truoc.ten || null, sua: o.sua, luc: luc.toLocaleString('vi-VN'), giay: Math.round((Date.now() - luc) / 1000), hang, bang: [...man.bang({ sau: s.do[man.soDo], truoc: t?.do[man.soDo] }), ...(cu ? [K.bangTienTrien(cu, hang)] : [])], doi, anh: await soAnh(browser, noi) };
}

/** Cấy từng lỗi vào bản đang kiểm. Phép kiểm được nhắm phải đạt trên bản sạch, và khi có lỗi thì phải đo ra đúng lỗi đó (K.ketCay). */
async function tuKiem(browser, man, o) {
  const url = pathToFileURL(path.resolve(o.file || path.join(GOC, man.file))).href, loi = man.cayLoi(), doiChung = man.doiChung(), cay = [...loi, ...doiChung], sach = new Map(), ra = new Map();
  const khoa = c => [c.viec, c.kho, c.trangThai || ''].join('|'), maChay = c => c.chay || Object.keys(c.phai);
  for (const c of cay) { const s = sach.get(khoa(c)) || { ...c, ma: new Set() }; for (const m of maChay(c)) s.ma.add(m); sach.set(khoa(c), s); }   // bản sạch chạy một lần cho mọi lỗi cùng việc, cùng cỡ
  const chay = async (c, chi, loi) => { const so = K.moSo(); await chayViec(browser, man, url, man.VIEC.find(v => v.ten === c.viec), c.kho, so.ghi, { chi, trangThai: c.trangThai, cay: loi }); return so.dong; };
  await chayNhieu([...[...sach.values()].map(s => async () => { s.dong = await chay(s, [...s.ma]); }), ...cay.map(c => async () => { ra.set(c, await chay(c, maChay(c), { css: c.css, js: c.js, cho: 1500 })); })]);
  const bang = (dau, ds, cham) => [[dau, 'Phép kiểm', 'Kết luận', 'Phép kiểm nói gì'], ...ds.map(c => { const k = K.ketCay(c.phai, sach.get(khoa(c)).dong, ra.get(c)); return [c.ten, Object.keys(c.phai).join(', '), cham(c, k), [...k.loiChay, ...k.ly].join('; ')]; }).sort((a, b) => a[0].localeCompare(b[0], 'vi'))];
  return { loi: bang('Lỗi cấy vào', loi, (c, k) => (k.dat ? 'bắt được' : 'KHÔNG CHỨNG MINH ĐƯỢC')), doiChung: bang('Đối chứng', doiChung, (c, k) => (K.dungDoiChung(c, k) ? 'không báo nhầm' : 'BÁO NHẦM')) };
}

async function main(argv) {
  const o = docThamSo(argv), man = MAN[o.man](), noi = noiGhi(o.ra, man.ma, new Date()); fs.mkdirSync(noi, { recursive: true });
  const { chromium } = require('playwright'), browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    if (o.tuKiem) {
      const { loi, doiChung } = await tuKiem(browser, man, o), dem = (b, tot) => b.slice(1).filter(r => r[2] === tot).length, bat = dem(loi, 'bắt được'), yen = dem(doiChung, 'không báo nhầm'), n = loi.length - 1, m = doiChung.length - 1, dat = bat === n && yen === m;
      const chu = `${K.bangMd(loi)}\n\n${K.bangMd(doiChung)}`; fs.writeFileSync(path.join(noi, 'tu-kiem.md'), chu + '\n');
      console.log(`${chu}\n\n${dat ? 'Đạt' : 'KHÔNG ĐẠT'}: ${bat}/${n} lỗi cấy vào bị bắt đúng lý do; ${yen}/${m} đối chứng không bị báo nhầm. ${path.join(noi, 'tu-kiem.md')}`); return dat ? 0 : 1;
    }
    const kq = await kiem(browser, man, o, noi);
    fs.writeFileSync(path.join(noi, 'bao-cao.md'), K.baoCaoMd(kq)); fs.writeFileSync(path.join(noi, 'bao-cao.html'), K.baoCaoHtml(kq)); fs.writeFileSync(path.join(noi, 'ket-qua.json'), JSON.stringify(kq, null, 1));
    console.log(`${K.tomTat(kq)}\n\nBáo cáo có ảnh: ${path.join(noi, 'bao-cao.html')}`); return K.maThoat(kq.hang);
  } finally { await browser.close(); }
}

if (require.main === module) main(process.argv.slice(2)).then(ma => { process.exitCode = ma; }, e => { console.error(`Không chạy được: ${e.message}`); process.exitCode = 2; });
module.exports = { docThamSo, noiGhi, layBanTruoc, chayNhieu, chayViec, soBan };
