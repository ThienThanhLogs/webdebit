// Tờ giấy: chuẩn đúng/sai của bộ kiểm nhập liệu Sổ khách (specs/kiem-nhap-lieu.md, bất biến I1–I6).
//
// File này KHÔNG được nạp mã nào của web, kể cả hàm đọc số (test-nhap-lieu-kiem.js chặn): nó chỉ biết ba điều quan sát được từ ngoài.
//   1. người gõ định đưa số nào vào ô nào (theo giấy, không theo con trỏ), và lúc nhìn màn họ thấy gì;
//   2. sổ của máy chủ đổi thế nào ở mỗi lệnh ghi;
//   3. cuối cùng màn hiện gì, nói gì.
// Mỗi số gõ trong một chuỗi là duy nhất, nên thấy một số ở đâu là biết chắc ai đã gõ nó, cho ô nào.
//
// Ô viết là "<chuyến>:<cột>", cột là gia, phi hoặc ngay. Giá trị một ô là danh sách chữ (ô phụ phí có thể có nhiều khoản).

"use strict";

const LUAT = {
  "SAI-O": "I1", // số vào ô khác ô người gõ định
  "SO-LA": "I1", // sổ nhận một số không ai gõ (hai số nối vào nhau, số cũ được gửi lại…)
  "MAT-IM": "I2", // số đã gõ không ở trong sổ mà màn không nói gì
  "NEU-THIEU": "I2", // màn có nói chưa lưu nhưng gộp ô này vào "và N ô khác" khi chưa nêu đủ ba ô: người gõ không biết phải gõ lại số nào
  "NEU-GOP": "I2", // câu báo nêu tên ba ô rồi đếm phần còn lại: đúng HANG-DOI-GIU-SO-01 (5), yếu hơn I2
  "NEU-LENH": "I2", // câu báo chỉ nói "Lệnh vừa bấm chưa ghi": đúng HANG-DOI-GIU-SO-01 (4), yếu hơn I2
  "GHI-SO-BO": "I2", // người gõ đã bỏ số (Esc, hay gõ đè lúc ô còn mở) mà nó vẫn nằm trong sổ
  "XOA-ROI": "I2", // người gõ bảo xóa mà sổ vẫn giữ, màn không nói
  "XOA-LA": "I2", // số đang có trong sổ bị bỏ mà không ai bảo xóa hay thay
  "SO-CU-DE-MOI": "I3", // số gõ trước nằm lại, số gõ sau ở cùng ô mất, màn chưa từng nói
  "SO-CU-BAO-MAT": "I3", // như trên, nhưng câu "chưa lưu" có hiện rồi tự mất
  "MAN-LUI": "I3", // số đã vào sổ rồi mà màn quay lại hiện số cũ, lúc trang không còn việc gì đang chờ
  "BAO-SAI": "I4", // màn nói chưa lưu (hay mãi "đang lưu") mà sổ đã có
  "BAO-DA-LUU": "I4", // màn nói đã lưu mà sổ không có
  "MAN-KHAC-SO": "I4", // màn yên rồi mà ô vẫn hiện khác sổ, không đánh dấu là đang chờ
  "BAO-ROI-MAT": "I4", // câu "chưa lưu" có hiện nhưng tự mất trong khi số vẫn chưa vào sổ
  "DE-NGUOI-KHAC": "I5", // đè số người khác vừa lưu mà người gõ chưa thấy
  "GHI-HAI-LAN": "I6", // một lần gõ thành hai lần ghi
};

// Các số và ngày trong một câu: "Đơn giá (41.010.000 đ)" → ["41010000"], "ngày 22/08/2026" → ["2026-08-22"]. Chữ số liền nhau cũng nhận.
const soTrong = (chu) => [...(String(chu).match(/\d{1,3}(?:\.\d{3})+|\d{5,}/g) ?? []).map((so) => so.replaceAll(".", "")),
  ...[...String(chu).matchAll(/\b(\d\d)\/(\d\d)\/(\d{4})\b/g)].map(([, d, m, y]) => `${y}-${m}-${d}`)];

const bot = (tu, di) => {
  const con = [...tu];
  for (const x of di) if (con.includes(x)) con.splice(con.indexOf(x), 1);
  return con;
};

// Tên ô như màn gọi thuộc cột nào: "Đơn giá chuyến …", "ô ngày của …", "Neo của …"; còn lại là loại phí khác.
const cotCuaTen = (t) => (/^đơn giá/i.test(t) ? "gia" : /(?:^|\s)ngày\s/i.test(t) ? "ngay" : /\bNeo\b/.test(t) ? "phi" : "phikhac");

function toGiay() {
  const go = []; // { so, o, thay, luc }: số người dùng định đưa vào ô `o`, lúc nhìn màn ô đó đang là `thay`
  const xoa = []; // { o, thay, luc }: người dùng bảo xóa ô, lúc nhìn màn ô đó đang là `thay`
  const nguoiKhac = []; // { so, o, luc }
  const vao = []; // { so, o, luc }: số vào sổ do lệnh của trang
  const daDoc = []; // { so, luc }: số nêu trong câu "chưa lưu" mà người gõ tự đóng
  const noiRa = []; // { cau, truoc, luc }: câu vừa hiện ra, và các câu đang hiện ngay trước đó
  const tungCo = new Map(); // ô → các giá trị sổ từng giữ ở đó trước lần đổi sau cùng
  let dangNoi = [];
  const hetNeu = new Map(); // số → lúc nhìn mà thấy màn thôi nêu nó là chưa lưu; đang nêu thì Infinity
  let lanDan = 0;
  const loi = [];
  let luc = 0;
  // `so`: số của người gõ mà lỗi này nói tới. Rút gọn bám theo nó để không trượt sang một lỗi khác cùng loại (ca.js).
  const them = (loai, o, ke, so = null) => {
    if (!loi.some((x) => x.loai === loai && x.o === o && x.ke === ke)) loi.push({ loai, luat: LUAT[loai], o, so, ke });
  };

  return {
    loi,
    daGo: (so) => go.some((x) => x.so === so),
    // `cum`: số nằm trong một lượt dán (số của lượt, lấy ở lanDan). Màn nói "Ghi được 1/3 giá" thì số đếm phải đúng, và số nào chưa vào vẫn phải có tên.
    // `nut`: việc chốt bằng một nút (Chuyển, Hoàn tác). Câu "Lệnh vừa bấm chưa ghi" nói về việc này, không nói về số gõ tay.
    dinhGo(o, so, thay, { cum = 0, nut = false } = {}) { go.push({ so, o, thay: thay ?? [], cum, nut, luc: ++luc }); },
    // Số không còn là việc phải làm, nên không vào sổ là đúng: người gõ tự bỏ (Esc khi chưa rời ô), hay nút Hoàn tác nói "Chưa hoàn tác gì"
    // vì ngày của dòng đã đổi thêm lần nữa (HANG-DOI-GIU-SO-01). Đã bỏ mà vẫn ghi là GHI-SO-BO.
    tuBo(o, so) { const x = go.findLast((g) => g.o === o && g.so === so); if (x) x.bo = true; },
    // Bấm lại đúng ô còn mở, bôi đen số đang gõ dở rồi gõ số khác: cả hai là một lần gõ. Số bị đè chưa từng rời ô nên không còn phải vào sổ,
    // dù sau đó người gõ nhấn Enter hay Esc. Chỉ khai khi thấy ô còn mở và còn đúng số đó: đã rời ô rồi thì nó là một số riêng, mất là mất.
    goDe(o, so) { const x = go.findLast((g) => g.o === o && g.so === so); if (x) x.de = true; },
    lanDan: () => ++lanDan,
    // Ô này còn số nào người gõ yêu cầu mà chưa vào sổ. Trang nói "đang lưu" ô này thì phải có thật, không tin câu đó suông.
    chuaVao(o) { const dem = (ds) => ds.filter((x) => x.o === o).length; return dem(go.filter((x) => !x.bo)) > dem(vao); },
    // Mọi câu màn đang hiện, mỗi lần nhìn. Giữ thứ tự với các việc: câu hiện ra trước khi bấm thì không nói gì về lần bấm đó.
    nghe(nay) {
      for (const cau of nay) if (!dangNoi.includes(cau)) noiRa.push({ cau, truoc: dangNoi, luc: ++luc });
      dangNoi = [...nay];
      const neu = new Set(nay.filter((c) => /chưa (?:lưu|ghi)/i.test(c)).flatMap(soTrong));
      for (const [so, het] of hetNeu) if (het === Infinity && !neu.has(so)) hetNeu.set(so, ++luc);
      for (const so of neu) hetNeu.set(so, Infinity);
    },
    // Câu báo mà chính người gõ đọc rồi đóng. Số chưa lưu nêu trong đó là đã báo đủ cho các lần gõ trước lúc đóng; trang tự cất câu đi thì không tính.
    // Câu đó cũng phải đúng: xet() so nó với sổ.
    docXong(cau) { if (/chưa (?:lưu|ghi)/i.test(cau)) daDoc.push({ so: soTrong(cau), luc: ++luc }); },
    // `chac`: các số phải mất. Chỉ khai khi người gõ đã chốt (xóa trắng rồi Enter); rời ô thì trang còn hỏi nên chưa biết ý họ.
    dinhXoa(o, chac = [], thay = chac) { xoa.push({ o, chac, thay, luc: ++luc }); },
    nguoiKhacGhi(o, so) { nguoiKhac.push({ so, o, luc: ++luc }); },

    // Một lệnh của trang vừa làm ô `o` trong sổ đổi từ `truoc` sang `sau`.
    trangGhi(o, truoc, sau) {
      luc += 1;
      tungCo.set(o, [...tungCo.get(o) ?? [], truoc]);
      const moi = bot(sau, truoc), mat = bot(truoc, sau);
      let nguon = null;
      for (const so of moi) {
        // Cùng một số có thể được yêu cầu nhiều lần, có lần bị bỏ (bấm Hoàn tác hai lần, lần sau bị từ chối): lần chưa bỏ nhận trước, hết thì mới là số đã bỏ.
        const cung = go.filter((x) => x.so === so && x.o === o), conHieuLuc = cung.filter((x) => !x.bo), daVao = vao.filter((x) => x.so === so && x.o === o).length;
        nguon = (daVao < conHieuLuc.length ? conHieuLuc : cung).at(-1) ?? null;
        const khac = go.find((x) => x.so === so);
        if (!nguon && khac) them("SAI-O", o, `${so} gõ cho ${khac.o} mà vào ${o}`, so);
        else if (!nguon) them("SO-LA", o, `${o} nhận ${so}, số không ai gõ`, so);
        else if (nguon.bo) them("GHI-SO-BO", o, `${so} đã bỏ mà vẫn vào ${o}`, so);
        // Đếm theo số lần người dùng yêu cầu: đổi ngày rồi Hoàn tác, hai lượt như vậy, là hai lần bấm về cùng một ngày cũ.
        else if (daVao >= conHieuLuc.length) them("GHI-HAI-LAN", o, `${so} ghi vào ${o} nhiều hơn số lần người dùng yêu cầu`, so);
        vao.push({ so, o, luc });
      }
      const lenhXoa = moi.length ? null : xoa.findLast((x) => x.o === o);
      if (mat.length && !moi.length && !lenhXoa) them("XOA-LA", o, `${o} mất ${mat.join(", ")}, không ai bảo xóa`, mat[0]);
      nguon ??= lenhXoa; // xóa trắng cũng là đè: số người khác vừa ghi mà người xóa chưa thấy thì không được mất
      if (!nguon) return;
      for (const so of mat) {
        const ho = nguoiKhac.findLast((x) => x.so === so && x.o === o);
        // Lệnh xóa có thể gộp nhiều lần làm ở ô đó: đã thấy số ấy ở lần nào trước đó thì là đã thấy (xóa hai lần liền,
        // lần sau ô đã trống). Thấy sau khi đã bảo xóa thì không đỡ được cho lệnh xóa ấy.
        const thay = nguon === lenhXoa ? [...go, ...xoa].filter((x) => x.o === o && x.luc <= lenhXoa.luc).flatMap((x) => x.thay) : nguon.thay;
        if (ho && !thay.includes(so)) them("DE-NGUOI-KHAC", o, `${nguon.so ?? "lệnh xóa"} đè ${so} của người khác; lúc đó màn còn hiện ${nguon.thay.join(", ") || "trống"}`, nguon.so ?? so);
      }
    },

    // Giữa chừng, lúc trang không còn việc gì đang chờ: số của người gõ đã vào sổ thì màn phải hiện nó. Người gõ đã gõ số mới hơn hay bảo xóa
    // ô đó thì thôi: màn hiện việc mới hơn là đúng. Không so với số người khác vừa ghi (trang chưa đọc lại thì chưa biết). Chỉ nhìn ở cuối thì lần đọc lại sau cùng che mất lỗi này.
    nhinGiua({ so, man }) {
      for (const [o, thay] of man) {
        const x = vao.findLast((v) => v.o === o), sau = [...go, ...xoa].filter((v) => v.o === o).sort((a, b) => a.luc - b.luc).at(-1);
        if (thay.tong) continue; // ô hiện tổng nhiều khoản: chỉ so ở cuối
        if (x && sau?.so === x.so && !thay.cho && so(o).includes(x.so) && !thay.hien.includes(x.so)) them("MAN-LUI", o, `${o}: sổ đã có ${x.so} mà màn hiện lại ${thay.hien.join(", ") || "trống"}`, x.so);
      }
    },

    // Mọi việc đã yên. `so(o)`: sổ đang giữ gì. `man`: ô → { hien, cho, dangLuu, tong }; `tong`: ô hiện tổng các khoản.
    // `cau`: các câu đang hiện, mỗi câu một phần tử (câu đã hiện rồi tắt thì lấy ở nghe()). `dangMo`: { o, chu } của từng ô còn mở hay đang chờ.
    // `ten(o)`: chữ mà màn dùng để gọi dòng của ô (số container). `tuChoi(o)`: số của người gõ mà chính ô đó đang hiện kèm "chưa lưu".
    // `choXoa(o)`: ô đó đang đánh dấu chờ trả lời câu hỏi xóa. Dấu đó chỉ đúng khi trước đó đã xóa trắng ô rồi rời đi (chưa chốt) và khoản còn trong sổ.
    // `chuaVe`: trang cố ý chưa vẽ lại vì người gõ còn ở một ô nhập. { o(ô): chính dòng đó đang mở }. Ô khác được hiện số cũ của
    // chính nó, hay số của người gõ mà màn đang nêu là chưa lưu; không được hiện số nào khác. Từng bỏ cả phép so lúc này, và một số sai ở dòng bên cạnh không ai thấy.
    xet({ so, man, cau, dangMo = [], congDon = () => false, ten = () => null, tuChoi = () => undefined, choXoa = () => false, chuaVe = null }) {
      const khoeLuu = (c) => /đã (?:lưu|ghi)/i.test(c) && !/chưa/i.test(c), chuaLuu = cau.filter((c) => /chưa (?:lưu|ghi)/i.test(c));
      // Một số nằm trong câu "Đã lưu …" không phải là đã được báo chưa lưu: nó là lời báo sai.
      const lay = (ds) => new Set(ds.flatMap(soTrong)), noi = lay(cau.filter((c) => !khoeLuu(c))), khoe = lay(noiRa.map((n) => n.cau).filter(khoeLuu));
      const cum = (id) => go.filter((x) => x.cum === id), daGhi = (id) => cum(id).filter((x) => vao.some((v) => v.so === x.so && v.o === x.o)).length;
      // Câu tổng của lượt dán: "Ghi được 2/3 giá." hay "Đã ghi 3 giá."; một dòng có thể nói về vài lượt.
      const dem = (c) => [...c.matchAll(/Ghi được (\d+)\/(\d+) (?:giá|ô phụ phí)|Đã ghi (\d+) (?:giá|ô phụ phí)/g)].map((m) => ({ ghi: Number(m[1] ?? m[3]), tong: Number(m[2] ?? m[3]) }));
      const dungCum = (ds, x) => x.cum && ds.some((c) => /Các số vừa dán chưa ghi/.test(c));   // chỉ đếm mà không nêu số nào chưa vào thì chưa phải là báo
      // Câu nói gộp "và 2 ô khác" chỉ đủ cho hai số, "Lệnh vừa bấm chưa ghi" chỉ nói về nút bấm sau cùng. Số rơi nhiều hơn thế vẫn là mất im.
      const goi = (o, t) => Boolean(ten(o)) && t.includes(ten(o)) && cotCuaTen(t) === o.split(":")[1];
      // Luật (5) đòi nêu tên ô kèm số đã gõ. Tên không kèm số chỉ đủ khi chính ô đó vừa bị xóa trắng (không có số nào để nêu), và mỗi lần xóa chỉ
      // đỡ cho một tên. Giá thiếu số ở cùng dòng với khoản phí vừa xóa vẫn là nêu thiếu.
      const neuDu = (cacTen) => { const conXoa = [...xoa]; return cacTen.filter((t) => { if (/\(\d/.test(t)) return true; const i = conXoa.findIndex((x) => goi(x.o, t)); if (i >= 0) conXoa.splice(i, 1); return i >= 0; }).length; };
      const daGoi = chuaLuu.flatMap((c) => [...c.matchAll(/Chưa lưu:? ?([^:]*)/g)].map(([, doan]) => { const m = /^(.*?) ?và (\d+) (?:ô|giá|số) khác/.exec(doan); return { ten: (m ? m[1] : doan).split(", "), con: Number(m?.[2] ?? 0) }; }));
      const gopLai = daGoi.filter((g) => g.con).map((g) => ({ neu: neuDu(g.ten), con: g.con }));
      const nutCuoi = go.findLast((x) => x.nut);
      // Hoàn tác bị từ chối thì câu đứng một mình "Sổ vừa thay đổi. Kiểm tra…"; sau dấu hai chấm thì nó là lý do của ô đã nêu tên.
      const cauNut = (ds) => ds.some((c) => /Lệnh vừa bấm chưa ghi|(?<!: )Sổ vừa thay đổi\. Kiểm tra/.test(c));
      // Đã từng báo về đúng lần gõ hay lần bấm này: câu phải hiện ra sau nó. Câu cũ còn trên màn mà chỉ nối thêm chữ về ô khác thì chưa phải là báo.
      const tungBao = (x) => [(ds) => lay(ds.filter((c) => !khoeLuu(c))).has(x.so), (ds) => dungCum(ds, x), (ds) => x === nutCuoi && cauNut(ds)]
        .some((noiToi) => noiRa.some((n) => n.luc > x.luc && noiToi([n.cau]) && !noiToi(n.truoc)));
      const coBao = [];
      for (const m of cau.flatMap(dem)) {
        const cac = [...new Set(go.map((x) => x.cum).filter(Boolean))].filter((id) => cum(id).length === m.tong), sai = cac.at(-1);
        if (sai && !cac.some((id) => daGhi(id) === m.ghi)) them(m.ghi > daGhi(sai) ? "BAO-DA-LUU" : "BAO-SAI", cum(sai)[0].o, `màn nói ghi được ${m.ghi}/${m.tong} số vừa dán, sổ nhận ${daGhi(sai)}`);
      }
      for (const o of new Set(go.map((x) => x.o))) {
        const cua = go.filter((x) => x.o === o && !x.bo), giu = so(o), xoaSau = xoa.findLast((x) => x.o === o)?.luc ?? 0;
        const phaiCo = cua.filter((x) => !x.de);
        // Ô cộng dồn (cột Khác): mỗi số là một khoản riêng, số nào cũng phải có mặt. Ô thường: chỉ số gõ sau cùng.
        for (const x of congDon(o) ? phaiCo : phaiCo.slice(-1)) {
          if (giu.includes(x.so) || xoaSau > x.luc) continue;
          // Đã vào sổ rồi người khác mới sửa tiếp: số của người gõ đã có kết quả đúng.
          const daVao = vao.findLast((v) => v.so === x.so && v.o === o);
          if (daVao && nguoiKhac.some((h) => h.o === o && h.luc > daVao.luc && giu.includes(h.so))) continue;
          if (khoe.has(x.so) && !daVao) { them("BAO-DA-LUU", o, `màn nói đã lưu ${x.so} (${o}), sổ giữ ${giu.join(", ") || "trống"}`, x.so); continue; }
          // Còn nằm trong ô đang mở thì phải đúng ô và đúng cả số: "441.010.000" không phải là 41.010.000 còn đó.
          const mo = dangMo.find((m) => soTrong(m.chu).includes(x.so));
          if (mo && mo.o !== o) { them("SAI-O", mo.o, `${x.so} gõ cho ${o} mà nằm ở ô đang mở của ${mo.o}`, x.so); continue; }
          if (mo || noi.has(x.so) || tuChoi(o) === x.so || dungCum(cau, x) || daDoc.some((d) => d.luc > x.luc && d.so.includes(x.so))) { coBao.push({ o, so: x.so }); continue; }
          if (x === nutCuoi && cauNut(cau)) { them("NEU-LENH", o, `${x.so} (${o}) không vào sổ, màn chỉ nói lệnh vừa bấm chưa ghi`, x.so); continue; }
          const gop = gopLai.find((g) => g.con > 0);
          if (gop) { gop.con -= 1; them(gop.neu >= 3 ? "NEU-GOP" : "NEU-THIEU", o, `${x.so} (${o}) không vào sổ, màn chỉ nói chung là có ô chưa lưu`, x.so); continue; }
          // HANG-DOI-GIU-SO-01 (1): đã nêu chưa lưu, rồi người gõ ghi một khoản khác ở đúng ô Khác đó thì câu hết là đúng luật đang ghi. Chủ nghiệp vụ
          // đang được hỏi có giữ câu khi khoản sau khác số không (docs/decisions/nhap-lieu-01.md, CÒN MỞ): đổi luật thì bỏ dòng này.
          // Câu chỉ được hết sau khi khoản kia đã vào sổ: hết từ lúc mới gõ thì có lúc không đâu nói số này.
          const lucHet = hetNeu.get(x.so) ?? Infinity, lucVao = (c) => vao.findLast((v) => v.o === o && v.so === c.so)?.luc ?? 0;
          if (congDon(o) && tungBao(x) && cua.some((c) => c.luc > x.luc && giu.includes(c.so) && lucVao(c) < lucHet)) { coBao.push({ o, so: x.so }); continue; }
          const cu = cua.find((c) => c.luc < x.luc && giu.includes(c.so));
          if (cu) them(tungBao(x) ? "SO-CU-BAO-MAT" : "SO-CU-DE-MOI", o, `${o}: gõ ${cu.so} rồi ${x.so}, sổ giữ ${cu.so}${tungBao(x) ? "; câu báo đã hiện rồi tự mất" : ""}`, x.so);
          else if (tungBao(x)) them("BAO-ROI-MAT", o, `${x.so} (${o}) không vào sổ; câu báo đã hiện rồi tự mất`, x.so);
          else them("MAT-IM", o, `${x.so} (${o}) không vào sổ, màn không nói; sổ giữ ${giu.join(", ") || "trống"}`, x.so);
        }
      }
      for (const x of go.filter((g) => g.de && so(g.o).includes(g.so))) {
        if (!loi.some((y) => ["SO-CU-DE-MOI", "SO-CU-BAO-MAT"].includes(y.loai) && y.o === x.o)) them("GHI-SO-BO", x.o, `${x.so} đã bị gõ đè lúc ô còn mở mà vẫn nằm trong ${x.o}`, x.so);
      }
      for (const x of xoa) {
        const con = x.chac.filter((s) => so(x.o).includes(s)), viecSau = [...go, ...xoa, ...nguoiKhac].some((v) => v.o === x.o && v.luc > x.luc);
        if (!con.length || viecSau || (choXoa(x.o) && xoa.some((y) => y.o === x.o && !y.chac.length && y.luc < x.luc)) || daGoi.some((g) => g.ten.some((t) => goi(x.o, t)))) continue;
        const gop = gopLai.find((g) => g.con > 0);
        if (gop) { gop.con -= 1; them(gop.neu >= 3 ? "NEU-GOP" : "NEU-THIEU", x.o, `bảo xóa ${con.join(", ")} ở ${x.o} mà sổ còn, màn chỉ nói chung là có ô chưa lưu`, con[0]); continue; }
        them("XOA-ROI", x.o, `bảo xóa ${con.join(", ")} ở ${x.o} mà sổ còn, màn không nói`, con[0]);
      }
      const noiChua = lay(chuaLuu);
      for (const x of go) if ((noiChua.has(x.so) || tuChoi(x.o) === x.so) && so(x.o).includes(x.so)) them("BAO-SAI", x.o, `màn nói chưa lưu ${x.so} mà sổ đã có ở ${x.o}`, x.so);
      // Câu người gõ đã đọc và đóng cũng là lời của màn: nói chưa lưu thì số đó không được nằm trong sổ, dù vào trước câu đó hay trang tự ghi sau đó.
      // Người gõ đọc xong mà gõ lại đúng số đó thì lần ghi sau là của lần gõ mới.
      for (const d of daDoc) {
        for (const so of d.so) {
          const x = go.findLast((g) => g.so === so && g.luc < d.luc), ghi = x && vao.find((v) => v.so === so && v.o === x.o);
          if (ghi && !go.some((g) => g.so === so && g.luc > d.luc && g.luc < ghi.luc)) them("BAO-SAI", x.o, ghi.luc < d.luc ? `màn nói chưa lưu ${so} mà lúc đó sổ đã có ở ${x.o}` : `màn nói chưa lưu ${so}, người gõ đã đóng câu, rồi trang tự ghi vào ${x.o}`, so);
        }
      }
      const cong = (ds) => (ds.length ? String(ds.reduce((t, x) => t + BigInt(x), 0n)) : "");
      for (const [o, thay] of man) {
        if (chuaVe && (chuaVe.o(o) || thay.dangLuu || nguoiKhac.some((h) => h.o === o))) continue;
        if (thay.dangLuu) { them("BAO-SAI", o, `${o}: trang hết việc mà ô vẫn báo đang lưu`); continue; }
        if (choXoa(o) && !(so(o).length && xoa.some((x) => x.o === o && !x.chac.length))) { if (!loi.some((y) => y.loai === "XOA-ROI" && y.o === o)) them("BAO-SAI", o, `${o}: màn hỏi xóa mà ${so(o).length ? "không ai bảo xóa" : "sổ không còn khoản nào"}`); continue; }
        if (thay.cho) continue;
        const gop = (ds) => (thay.tong ? cong(ds) : [...ds].sort().join("+")), a = gop(thay.hien), b = gop(so(o));
        const dangNeu = (ds) => ds.length > 0 && ds.every((x) => noi.has(x) && go.some((g) => g.o === o && g.so === x));
        if (a !== b && !(chuaVe && (tungCo.get(o)?.some((cu) => gop(cu) === a) || dangNeu(thay.hien)))) them("MAN-KHAC-SO", o, `${o}: màn hiện ${a || "trống"}, sổ là ${b || "trống"}`);
      }
      return { loi, coBao };
    },
  };
}

module.exports = { toGiay, soTrong, LUAT };
