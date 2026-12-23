/* Tab Máy chạy (MAY-CHAY-01): đổi dữ liệu của /api/v7/machine thành câu và dòng để hiện. Không đụng DOM.
 * Lượt đối soát với Sheet sổ nợ (văn phòng, các lượt, khách lệch, diễn tập) gỡ 10/12/2026 cùng máy đối soát. */
const MayChayModel = (() => {
  'use strict';
  const hhmm = iso => String(iso ?? '').slice(11, 16);

  // Tiền là chuỗi số nguyên từ API: định dạng một chỗ chung (CongNoFormat.money, BigInt, dấu trừ −, " đ"), không đổi sang số thực.
  const F = typeof CongNoFormat === 'undefined' ? require('./cong-no-format.js') : CongNoFormat;
  const money = text => F.money(text === '' ? null : text, { unit: true });
  // Dòng trạng thái: lượt so sổ với booking mỗi giờ, job đang chạy, job cần xem. Không có số giây đếm ngược vì dòng này được đọc cho
  // trình đọc màn hình (aria-live).
  function idleLine({ now, jobs }) {
    const day = String(now).slice(0, 10), booking = jobs.find(job => job.id === 'reconcile'), next = booking?.next;
    const parts = [booking?.state === 'running' ? 'So sổ với booking đang chạy.'
      : `So sổ với booking đang nghỉ, ${next ? `lượt kế ${hhmm(next)}${String(next).slice(0, 10) === day ? '' : ' ngày mai'}` : 'chưa thấy lịch lượt kế'}.`];
    const busy = jobs.filter(job => job.state === 'running' && job.id !== 'reconcile').map(job => job.name);
    if (busy.length) parts.push(`${busy.join(', ')} đang chạy.`);
    const bad = jobs.filter(job => ['failed', 'late', 'off'].includes(job.state)).map(job => job.name);
    if (bad.length) parts.push(`Cần xem: ${bad.join(', ')}.`);
    return parts.join(' ');
  }

  // `table` (BANG-GIA-06): máy điền giá theo bảng giá của sổ, không theo Sheet. `container` (MAY-SUA-CONT-01): booking sửa số cont;
  // `removed` (MAY-XOA-CHUYEN-01): booking xóa dòng. `new_date`, `booking` (THEO-BOOKING-01): Sheet đổi ngày hay số booking của chuyến đã vào sổ;
  // `event_date` là dòng trước đó chưa có ngày.
  const WROTE_AUTO = { ps: ['Tách phụ phí', 'chuyến'], trip: ['Thêm chuyến', 'chuyến'], event_date: ['Điền ngày', 'chuyến'], new_date: ['Đổi ngày', 'chuyến'],
    booking: ['Đổi số booking', 'chuyến'], table: ['Điền giá theo bảng', 'chuyến'],
    container: ['Sửa số container', 'chuyến'], removed: ['Xóa chuyến booking đã bỏ', 'chuyến'] };
  function autoCards(entries) {
    const groups = new Map();
    for (const entry of entries) {
      const kind = entry.kind ?? ({ event_date: entry.before ? 'new_date' : 'event_date', booking: 'booking' }[entry.field] ?? 'text');
      const key = `${entry.customer_id}|${kind}`;
      if (!groups.has(key)) groups.set(key, { kind, id: entry.customer_id, list: [] });
      groups.get(key).list.push(entry);
    }
    return [...groups.values()].map(({ kind, id, list }) => {
      const [tag, unit] = WROTE_AUTO[kind] ?? ['Điền chữ', 'chỗ'];
      const pending = list.filter(entry => entry.pending).length, one = list.length === 1 ? list[0] : null;
      const amt = kind === 'table' && one ? `${money(one.before_unit_price_vnd)} → ${money(one.unit_price_vnd)}` : null;
      return { at: list.reduce((acc, entry) => (entry.at > acc ? entry.at : acc), ''), id, tag, tone: 'ok', amt, why: `${list.length} ${unit} ${kind === 'table' ? 'theo bảng giá' : 'theo Sheet'}${one?.container ? `, cont ${one.container}` : ''}${pending ? `; ${pending} chưa có giá nên chưa cộng nợ` : ''}.` };
    });
  }
  // Hôm nay máy đã đụng vào tiền của ai qua hộp chờ trong API; mới trước.
  const todayMoney = auto => autoCards(auto ?? []).sort((a, b) => (a.at < b.at ? 1 : -1));

  const duration = seconds => { const s = Math.max(0, Math.round(seconds)); return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút${s % 60 ? ` ${s % 60} giây` : ''}`; };
  // Một dòng nhật ký cho lần chạy gần nhất của job, theo giờ thật systemd báo.
  function jobEvent(job) {
    if (!job.started) return null;
    if (job.state === 'running' && !job.ended) return { key: `${job.id}@${job.started}`, at: job.started, text: `${job.name} đang chạy.` };
    if (!job.ended) return null;
    const took = duration((Date.parse(job.ended) - Date.parse(job.started)) / 1000);
    return { key: `${job.id}@${job.started}`, at: job.ended, text: job.state === 'failed' ? `${job.name} lỗi sau ${took}.` : `${job.name} xong, ${took}.`, bad: job.state === 'failed' };
  }

  const withNames = (text, labelOf) => String(text ?? '').replace(/\bkh-(\d+)\b/gi, (whole, id) => labelOf(id) ?? whole);
  const taskCustomer = key => { const hit = /^kh-(\d+)/.exec(key); return hit ? hit[1] : null; };

  // ZALO-AGENT-01: nhóm "Máy Zalo", mỗi bộ xử lý một dòng câu thường. `zalo` là phần `zalo` của /api/v7/machine (chỉ mã, số, giờ).
  // Thứ tự ưu tiên của một dòng: không nghe máy > WeChat tắt/chờ đăng nhập (dòng WeChat) > Zalo chưa mở > Zalo mở mà chưa đọc được
  // > lỗi > WeChat im (đã đăng nhập mà quá ngưỡng chưa đọc được lượt nào) > không giải được ảnh (dòng WeChat) > Zalo đứng tin > chậm > đang đuổi kịp > bình thường.
  const ZALO_NAMES = { bundle: 'Gói chat', insurance: 'Bảo hiểm', money_images: 'Ảnh chuyển khoản', wechat: 'WeChat' };
  const TONE_RANK = { ok: 0, warn: 1, bad: 2 };
  // WECHAT-01: WeChat đọc kho riêng, không theo revision của Zalo: Zalo chưa mở không làm WeChat dừng, và "kịp tin mới" không đo được;
  // máy chủ gửi số tin đã nhập kho (`messages`, null là không rõ, không phải 0).
  // Khi máy Zalo báo: "đọc lần cuối" (lượt đọc THÀNH CÔNG gần nhất, không phải nhịp tim) và "tin mới nhất" (chỉ để xem: nhóm có thể im cả đêm).
  const ago = minutes => (minutes < 1 ? 'vừa xong' : minutes < 60 ? `${minutes} phút trước` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} giờ trước` : `${Math.floor(minutes / 1440)} ngày trước`);
  const lasted = minutes => (minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`);
  function wechatText(item) {
    const parts = ['Đang chạy'];
    if (Number.isInteger(item.read_minutes)) parts.push(`đọc lần cuối ${ago(item.read_minutes)}`);
    if (Number.isInteger(item.newest_minutes)) parts.push(`tin mới nhất ${ago(item.newest_minutes)}`);
    if (Number.isInteger(item.messages)) parts.push(`${item.messages.toLocaleString('vi-VN')} tin đã nhập`);
    return parts.join(', ');
  }
  // WeChat quá ngưỡng (3 nhịp đọc, tối thiểu 15 phút, do máy chủ tính; từ lượt đọc cuối hoặc lúc agent chạy lại) chưa có lượt đọc thành công
  // nào: im, dù không có mã lỗi. Như máy canh: chỉ nhường cho câu về app khi câu đó đã quá 15 phút (app vừa đóng 3 phút thì vẫn nói im).
  const wechatSilent = item => item.id === 'wechat' && Number.isInteger(item.read_minutes)
    && item.read_minutes > (Number.isInteger(item.read_limit_minutes) ? item.read_limit_minutes : 15)
    && !(WECHAT_APP[item.app] && Number.isInteger(item.app_minutes) && item.app_minutes > 15);
  // App WeChat trên máy Zalo (đọc DB vẫn được khi WeChat tắt, nên phải nói riêng); `app_minutes` là số phút đã như vậy.
  const WECHAT_APP = { closed: 'Chưa mở trên máy Zalo', update: 'Đang chờ cập nhật, chưa mở lại trên máy Zalo', login: 'Chờ đăng nhập trên máy Zalo, xác nhận trên điện thoại' };
  const wechatApp = item => `${WECHAT_APP[item.app]}${Number.isInteger(item.app_minutes) && item.app_minutes > 0 ? ` (${item.app_minutes} phút)` : ''}`;
  // Zalo đã mở mà live-sync chưa lấy được khóa đọc tin (`reprobing`): lúc Zalo vừa mở thì chỉ thoáng qua, nên như dòng đầu trang Chat
  // và Thu chi, quá 5 phút mới nói (22/11/2026 kẹt hơn 18 giờ mà tab vẫn ghi "kịp tin mới").
  const ZALO_UNREAD_MINUTES = 5;
  function zaloLines(zalo) {
    if (!zalo || zalo.state === 'missing') return { tone: 'off', head: 'Chưa có máy Zalo báo về', rows: [] };
    const silent = zalo.state === 'silent';
    const unread = zalo.identity === 'reprobing' && Number.isInteger(zalo.quiet_minutes) && zalo.quiet_minutes >= ZALO_UNREAD_MINUTES
      ? `Zalo đã mở nhưng chưa đọc được tin, có thể đang chờ đăng nhập (${zalo.quiet_minutes.toLocaleString('vi-VN')} phút)` : '';
    // Vẫn nối mà đứng tin lâu bất thường (máy chủ tính `idle_minutes`, null khi chưa quá ngưỡng): không ghi "kịp tin mới".
    const idle = Number.isInteger(zalo.idle_minutes)
      ? `Không có tin mới ${zalo.idle_minutes.toLocaleString('vi-VN')} phút, xem Zalo có đang ở màn đăng nhập không` : '';
    const lost = zalo.at ? `Không nghe máy Zalo từ ${hhmm(zalo.at)}` : 'Không nghe máy Zalo';
    const rows = (zalo.processors ?? []).map(item => {
      const wechat = item.id === 'wechat';
      let text = wechat ? wechatText(item) : 'Đang chạy, kịp tin mới', tone = 'ok';
      if (silent) { text = lost; tone = 'bad'; }
      else if (wechatSilent(item) && item.state !== 'error') { text = `Im ${lasted(item.read_minutes)}: chưa đọc được lượt nào`; tone = 'warn'; }
      else if (wechat && WECHAT_APP[item.app]) { text = wechatApp(item); tone = 'warn'; }
      else if (zalo.identity === 'waiting_for_zalo' && !wechat) { text = 'Zalo chưa mở trên máy Zalo'; tone = 'warn'; }
      else if (unread && !wechat) { text = unread; tone = 'warn'; }
      else if (item.state === 'error') { text = `Gặp lỗi, mã: ${item.error}`; tone = 'bad'; }
      else if (wechat && item.images === 'no_key') { text = 'Đang chạy, không giải được ảnh'; tone = 'warn'; }
      else if (idle && !wechat) { text = idle; tone = 'warn'; }
      else if (item.state === 'slow') { text = item.minutes === null ? 'Chậm, chưa xong lần nào' : `Chậm ${item.minutes} phút`; tone = 'warn'; }
      else if (item.state === 'catching_up') text = 'Đang đuổi kịp tin mới';
      return { id: item.id, name: ZALO_NAMES[item.id] ?? item.id, text, tone };
    });
    if (silent && !rows.length) rows.push({ id: 'agent', name: 'Máy Zalo', text: lost, tone: 'bad' });
    if (!silent && zalo.push_error) rows.push({ id: 'push', name: 'Đẩy lên máy chủ', text: `Gặp lỗi, mã: ${zalo.push_error}`, tone: 'bad' });
    const tone = rows.reduce((worst, row) => (TONE_RANK[row.tone] > TONE_RANK[worst] ? row.tone : worst), 'ok');
    const groups = zalo.selected_groups === null || zalo.selected_groups === undefined ? ''
      : zalo.selected_groups === 0 ? ' · chưa chọn nhóm nào' : ` · ${zalo.selected_groups} nhóm đã chọn`;
    return { tone, head: zalo.at ? `Máy Zalo báo lúc ${hhmm(zalo.at)}${groups}` : 'Máy Zalo không báo được', rows };
  }

  // ZALO-BOT-01: nhóm "Bot Zalo hỏi đáp". `bot` là phần `zalo_bot` của /api/v7/machine/now (mã, số, giờ; bộ đếm trong ngày giờ VN).
  // Chưa cài bot (`missing`) thì trả null và nhóm ẩn hẳn. Dòng nick phụ nói việc cần làm khi không nhận tin.
  const BOT_KENH = {
    online: ['Đang nhận tin', 'ok'], connecting: ['Đang nối', 'warn'], login_required: ['Cần quét QR đăng nhập lại', 'bad'],
    login_pending: ['Đang chờ quét QR', 'warn'], kicked: ['Bị phiên khác đá ra: có ai mở nick phụ trên Zalo Web hay Zalo PC?', 'bad'],
    offline: ['Kênh không nối với bộ não', 'bad'], error: ['Gặp lỗi', 'bad'], sandbox_missing: ['Không chạy: unit thiếu chặn mạng tới API', 'bad'],
    unknown: ['Không rõ trạng thái', 'warn'],
  };
  function botLines(bot) {
    if (!bot || bot.state === 'missing') return null;
    if (bot.state === 'silent') {
      return { tone: 'bad', head: bot.at ? `Không nghe bot Zalo từ ${hhmm(bot.at)}` : 'Không nghe bot Zalo',
        rows: [{ id: 'brain', name: 'Bộ não', text: 'Không ghi nhịp tim', tone: 'bad' }] };
    }
    const idle = bot.kenh === 'online' && bot.kenh_code === 'no_messages';   // vẫn nối mà đứng tin, đã tự đăng nhập lại một lần
    const [state, tone] = idle ? ['Vẫn nối mà không có tin mới, đã tự đăng nhập lại', 'warn'] : BOT_KENH[bot.kenh] ?? BOT_KENH.unknown;
    const code = bot.kenh === 'error' && bot.kenh_code ? `, mã: ${bot.kenh_code}` : '';
    const minutes = (idle || bot.kenh !== 'online') && Number.isInteger(bot.kenh_minutes) && bot.kenh_minutes > 0 ? ` (${bot.kenh_minutes} phút)` : '';
    const rows = [{ id: 'kenh', name: 'Nick phụ', text: `${state}${code}${minutes}`, tone }];
    const count = key => (Number.isInteger(bot.counts?.[key]) ? bot.counts[key] : 0);
    if (!bot.enabled) rows.push({ id: 'tra-loi', name: 'Trả lời', text: 'Đang tắt', tone: 'warn' });
    else {
      const failed = count('error') + count('too_slow') + count('refused');
      const parts = [[count('answered'), 'câu đã trả lời'], [count('fixed'), 'câu trả câu cố định'], [count('not_sure'), 'câu chưa chắc'],
        [failed, 'câu lỗi'], [count('over_budget'), 'câu hết hạn mức']].filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`);
      const worry = count('not_sure') + failed + count('over_budget');
      rows.push({ id: 'tra-loi', name: 'Hôm nay', text: parts.length ? parts.join(', ') : 'Chưa có câu hỏi', tone: worry ? 'warn' : 'ok' });
    }
    if (count('stranger')) rows.push({ id: 'nguoi-la', name: 'Người lạ', text: `${count('stranger')} tin, bot không trả lời`, tone: 'ok' });
    if (bot.error) rows.push({ id: 'brain', name: 'Bộ não', text: `Gặp lỗi, mã: ${bot.error}`, tone: 'bad' });
    const worst = rows.reduce((acc, row) => (TONE_RANK[row.tone] > TONE_RANK[acc] ? row.tone : acc), 'ok');
    return { tone: worst, head: `Bot Zalo báo lúc ${hhmm(bot.at)}`, rows };
  }

  // JOB-01 phần 2: khối "Mọi job". `groups` là phần `all_jobs` của /api/v7/machine/now: mỗi máy một nhóm, tông và câu do máy chủ tính.
  // Dòng cần xem (warn/bad) luôn hiện; dòng ổn và dòng xám (tắt có chủ ý, canh nơi khác, máy chưa báo) gập lại, mở khi cần.
  const dayMonth = iso => `${hhmm(iso)} ${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
  function jobRowText(job) {
    const parts = [job.text];
    if (job.last) parts.push(`lần trước ${dayMonth(job.last)}`);
    if (job.next) parts.push(`lần kế ${dayMonth(job.next)}`);
    if (job.commit) parts.push(`bản ${job.commit}${Number.isInteger(job.dirty) && job.dirty > 0 ? `, ${job.dirty} file sửa tay` : ''}`);
    return parts.join(' · ');
  }
  function allJobsLines(groups) {
    if (!Array.isArray(groups) || !groups.length) return null;
    const machines = groups.map(group => {
      const rows = (group.jobs ?? []).map(job => ({ id: job.id, name: job.name, text: jobRowText(job), tone: TONE_RANK[job.tone] === undefined ? 'off' : job.tone }));
      return { machine: group.machine, name: group.name, head: group.head || '', headTone: group.head_tone ?? group.tone, tone: group.tone,
        problems: rows.filter(row => row.tone === 'warn' || row.tone === 'bad'), fine: rows.filter(row => row.tone === 'ok' || row.tone === 'off') };
    });
    const bad = machines.reduce((n, item) => n + item.problems.length, 0) + machines.filter(item => item.tone === 'bad' && !item.problems.length).length;
    const total = machines.reduce((n, item) => n + item.problems.length + item.fine.length, 0);
    const tone = machines.some(item => item.tone === 'bad' || item.problems.some(row => row.tone === 'bad')) ? 'bad' : bad ? 'warn' : 'ok';
    return { tone, head: bad ? `${bad} chỗ cần xem trong ${total} job` : `${total} job trên ${machines.length} nơi, không có gì cần xem`, machines };
  }

  return { zaloLines, botLines, allJobsLines, idleLine, todayMoney, jobEvent, duration, hhmm, money, withNames, taskCustomer };
})();
if (typeof module !== 'undefined') module.exports = MayChayModel;
