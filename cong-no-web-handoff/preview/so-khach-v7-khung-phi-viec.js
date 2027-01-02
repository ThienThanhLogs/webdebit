/* Khung Chi tiết phụ phí: đưa một việc đã Enter đi đâu, và tên loại phụ phí. Thêm, sửa số, sửa ghi chú, xóa một khoản là một ý định của lõi
 * nhập liệu (NHAP-LIEU-01 chặng 4), gửi qua api.nhapLoi (so-khach-v7-loi-gui.js), và khung (so-khach-v7-khung-phi-gui.js) chỉ giữ dòng
 * "đang lưu" với câu báo. Đổi loại và thêm cho nhiều chuyến đi hàng việc của khung: không ý định nào của lõi nói được hai việc đó, máy chủ so
 * cả sổ. so-khach-v7-fee-ui.js dựng khung và dựng việc; nạp trước file đó. `drawer()`: khung đang mở. */
window.SoKhachV7FeeSend = (drawerEl, ctx, box, drawer) => {
  'use strict';
  const { api } = ctx;
  const core = () => api.nhapLoi;           // cửa của lõi nhập liệu; so-khach-v7-loi-dom.js dựng nó sau file này nên hỏi lúc dùng
  let seen = null;                          // số người gõ thấy lúc gõ chữ số đầu của khoản mới (api.nhapLoi.chup)
  drawerEl.addEventListener('input', event => {
    if (!event.target.matches('.fee-add-amount')) return;
    const target = drawer()?.batch ? null : drawer()?.target;
    if (!event.target.value.trim()) seen = null;
    // Chữ số của một phím gõ theo hàng đã giữ lại: phần đã thấy là của lúc bấm phím (lõi), không phải bản sổ vừa đọc lại.
    else if (target && seen?.row !== target) seen = { ...core().chup(target), ...ctx.loiViec(on => on.chupPhi(target)) };
  });

  // Loại mang tên này: chưa có thì thêm vào danh mục dùng chung mọi sổ (made), tên chỉ khác dấu, chữ hoa hay khoảng trắng với loại đã có thì
  // là loại đó, không đẻ thêm loại trùng. Không được thì ném câu lỗi. Dấu + cạnh cột Khác cũng dùng (so-khach-v7-cot-phi-ui.js).
  const plain = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const named = name => (ctx.feeTypes ?? []).find(type => plain(type.name) === plain(name));
  async function typeNamed(text) {
    const name = text.replace(/\s+/g, ' ').trim();
    if (!name) throw Error('Nhập tên loại mới.');
    const twin = named(name);
    if (twin) return { type: twin, made: false };
    const reply = await api.submitCatalog('feeTypeAdd', { name, kind: 'service' });
    // Người khác vừa thêm đúng tên này thì dùng luôn loại đó.
    if (reply.status !== 'saved' && reply.result?.error !== 'FEE_TYPE_DUPLICATE') throw Error(reply.result?.message || 'Chưa thêm được loại này. Thử lại.');
    ctx.feeTypes = await api.loadFeeTypes();
    const type = named(name);
    if (!type) throw Error(`Không chọn được loại ${name}. Tải lại trang rồi thử lại.`);
    return { type, made: true };
  }
  // Loại mới gõ ở ô Loại: thêm vào danh mục trước. Trả câu lỗi, '' khi job đã mang mã loại.
  async function naming(job) {
    if (!job.name) return '';
    const { type, made } = await typeNamed(job.name);
    Object.assign(job, { name: '', typeId: Number(type.id) });
    // Người khác vừa thêm đúng tên này: như loại đã có sẵn, chờ người gõ xem lại.
    return made ? '' : `Đã có loại ${type.name} nên chọn loại đó. Enter để lưu.`;
  }

  // Khoản lõi nhận được: bản sổ đưa vào lõi có khoản đó, và khoản không còn việc nào ở hàng việc của khung (hai hàng thì mất thứ tự).
  const takes = (target, line) => Boolean(core().coKhoan(target, box.now(line.id))) && !box.inOldQueue(line.id);
  // Sửa số hay ghi chú của một khoản. line: khoản như khung đang hiện, gồm phần đổi còn đang lưu.
  async function change(job, line) {
    if (!takes(job.where, line)) { box.add(job); return; }
    const truoc = box.onLine(line.id);
    box.cho(job);
    // Khoản còn lệnh sửa chưa có kết quả: lưu xong khoản mang mã mới, lệnh lõi xếp theo mã cũ thì bị bỏ, mà lõi chỉ thấy mã mới khi màn vẽ
    // lại (màn hoãn vẽ lúc ô đang mở). Đợi rồi đi hàng việc của khung: nó đọc khoản lúc gửi và máy chủ so cả sổ.
    if (truoc.length) { await box.xong(truoc); box.chuyen(job); return; }
    const amount = job.change.amount_vnd ?? String(line.amount_vnd);
    box.expect(line.id, { fee_type_id: Number(line.fee_type_id), amount_vnd: amount, note: job.change.note ?? line.note ?? '' });
    box.gan(job, core().suaKhoan(job.where, box.now(line.id), amount, job.change.note));
  }
  function remove(job, line) {
    box.cho(job);
    box.gan(job, core().xoaKhoan(job.where, box.now(line.id)));
  }
  // Khoản mới. Số đã thấy là số lúc bắt đầu gõ; không có (khoản vừa trả lại vào ô) thì là số lúc Enter.
  async function add(job) {
    const typed = seen;
    seen = null;
    if (job.where === 'batch') { box.add(job); return; }
    const chup = typed?.row === job.where ? typed : core().chup(job.where);
    // Dòng người gõ đã đồng ý một Thành tiền gồm cả việc còn đợi: việc trước không lưu được thì số đồng ý sai, mà lõi gửi không xét. Đợi rồi
    // đi hàng việc của khung, ở đó Thành tiền được so lại trước khi gửi.
    const truocDong = job.agreed?.size ? box.cungDong(job) : [];
    if (truocDong.length) { box.cho(job); await box.xong(truocDong); box.chuyen(job); return; }
    box.cho(job);
    try {
      // Thêm loại còn đọc lại danh mục: cũng là việc đang chạy của trang, xong mới tới lệnh ghi khoản.
      const error = await api.track(naming(job));
      if (error) { box.settle(job, { error }); return; }
    } catch (problem) { box.settle(job, { error: problem.message }); return; }
    // Số đã thấy của khoản gõ sau là số TRƯỚC các khoản cùng loại của mình chưa có kết quả (bản vẽ có thể đã cộng chúng vào): khoản trước lưu
    // được thì lõi tự nâng số này, bị từ chối thì số này vẫn đúng.
    job.chup = box.adding(job.where).find(other => other !== job && other.typeId === job.typeId && other.chup)?.chup ?? chup;
    box.gan(job, core().them(job.where, job.typeId, job.amount.toString(), { note: job.note, chup: job.chup }));
  }

  // "Ghi số của tôi" ở khoản đụng số người khác. ask: dòng sổ gốc lệch phép cộng thì hỏi lại Thành tiền, vì số người gõ đã đồng ý là theo sổ cũ.
  async function writeMine(at, ask) {
    const job = box.refusedAt(at);
    if (!job) return false;
    const asked = ask(job, { add: { typeId: job.typeId, amountVnd: job.amount } });
    if (asked && !await asked) return false;
    box.writeMine(job);
    return true;
  }

  return { naming, typeNamed, named, takes, change, remove, add, writeMine, reset: () => { seen = null; } };
};
