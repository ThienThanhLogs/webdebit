#!/usr/bin/env node
// DUYET-THEO-LOAI-01: PR đổi mã tiền phải được một phiên riêng review đúng bản đang merge (docs/decisions/duyet-theo-loai-01.md).
//
//   node scripts/review-tien.js <PR>               PR có đụng tiền không, đã đủ review để merge chưa (thoát 1 khi chưa)
//   node scripts/review-tien.js dat <PR> <SHA>     phiên review: đã đọc bản <SHA>, cho qua
//   node scripts/review-tien.js chan <PR> <SHA>    phiên review: bản <SHA> còn lỗi, chưa cho qua
//   node scripts/review-tien.js ci                 job `review-tien` của test.yml gọi
//
// Dấu review là commit status `review-tien` gắn vào đúng commit đã đọc. Lúc merge, máy so phần mã tiền của bản đã đọc với bản
// đang merge: gộp `main` vào nhánh thì dấu còn, sửa thêm mã tiền thì dấu hết hiệu lực. Chặn ở hàng đợi merge, không ở lượt CI
// của PR: phiên review chỉ mở khi `ci-ok` của PR đã xanh, đỏ từ đầu thì hai bên chờ nhau.
// Mọi phiên dùng chung một tài khoản GitHub, nên cổng này chặn được quên, không chặn được phiên cố tình tự chấm.

const { execFileSync } = require("node:child_process");

const CONTEXT = "review-tien";
const APP = "cong-no-web-handoff";

// File mã nào chạy trên web thật cũng coi là đụng tiền, trừ các file khai dưới đây. Kê ngược lại (kê file đụng tiền) thì file bị
// quên trông như an toàn: bản đầu của cổng này sót `v7_inbox.py`, chỗ máy tự thêm và xóa chuyến. Quên khai ở đây chỉ thừa một lượt review.
// Chỉ khai file không tính, lưu, gửi, xuất hay trả lời số tiền, cũng không đưa chuyến vào sổ. Không chắc thì để trống.
// Test giữ: file đã khai mà trong mã có trường tiền (`…_vnd`) thì đỏ, phải bỏ khỏi đây.
const NOT_MONEY = {
  preview: ["app-nav", "ban-moi", "ban-thu", "ban-thu-shim", "bot-zalo-anh", "bot-zalo-cau-hong", "bot-zalo-nhom", "bot-zalo-ui",
    "cong-no-ghi-cau-bao", "cong-no-menu", "cong-no-modal", "cong-no-thanh-phan", "cong-no-thong-bao", "data-tip", "hoi-dap-anh", "hoi-dap-cho-gui",
    "hoi-dap-cuoc", "hoi-dap-ghim", "hoi-dap-goi-lai", "hoi-dap-loi-dan", "hoi-dap-loi-dan-thu", "hoi-dap-nghi", "hoi-dap-quan-ly", "hoi-dap-trang",
    "may-chay-ui", "nguoi-dung-ui", "nhat-ky-cong-viec-ui", "nhat-ky-theme", "noi-wechat-qr", "noi-wechat-ui", "octicons-github", "presence",
    "shared-browser", "so-khach-v7-chia-cot", "so-khach-v7-cot-phi-menu", "so-khach-v7-ctx", "so-khach-v7-dat-khoi", "so-khach-v7-ghi-chu-khach-ui",
    "so-khach-v7-head-ui", "so-khach-v7-history-ui", "so-khach-v7-image-zoom", "so-khach-v7-images-ui", "so-khach-v7-kieu-bang-ui",
    "so-khach-v7-prefetch", "so-khach-v7-presence-ui", "so-khach-v7-thu-tu", "theo-doi-hom-nay", "theo-doi-hom-nay-chung",
    "theo-doi-hom-nay-dong-thoi-gian", "theo-doi-hom-nay-khoi-luong", "theo-doi-hom-nay-so-lon", "theo-doi-man-truc", "theo-doi-tab",
    "theo-doi-viec-ui", "theo-doi-viec-xem", "thong-tin-cty-ui", "tong-quan-chon-thang", "tong-quan-dien-thoai", "tong-quan-quay-lai"].map((name) => `${name}.js`),
  web: ["v7_api_assets", "v7_api_restart", "v7_ban_web", "v7_bot_zalo", "v7_client_log", "v7_company_info", "v7_hoi_cuoc", "v7_hoi_ghim",
    "v7_hoi_loi_dan", "v7_hoi_loi_dan_thu", "v7_job_status", "v7_khu_viec", "v7_last_seen", "v7_machine", "v7_muc_phuc_tap", "v7_nhat_ky",
    "v7_noi_wechat", "v7_presence", "v7_theo_doi", "v7_theo_doi_pr", "v7_theo_doi_tep", "v7_theo_doi_tu_them", "v7_zalo_chat"].map((name) => `${name}.py`),
  tools: ["docker_exec_channel.py", "insurance_watch_copy.sh", "job_reporter.py", "the_viec.py", "v7_backup_cloud_locked.py", "v7_insurance_watch.py",
    "v7_jobs.py", "v7_json_file.py", "v7_offsite_pull.py", "v7_offsite_watch.py", "v7_restore_watch.py", "v7_schema_snapshot.py",
    "v7_smart_watch.py", "v7_staging_watch.py", "v7_wal_watch.py", "v7_watchdog.py", "v7_wechat_watch.py", "webdebit-wal-status.sh",
    "zalo_agent_release.ps1"],
  "tools/zalo_agent": ["__init__", "cursor", "latency", "ocr_child", "ocr_child_rapid", "push", "reads", "source", "status", "wechat_app",
    "wechat_dat", "wechat_export"].map((name) => `${name}.py`),
  "tools/zalo_bot": ["__init__", "anh_luu", "bao_sai_nhap", "budget", "cau_hong", "cham_hai_bo", "cham_lan", "cham_van_phong", "config", "cuoc",
    "ghim", "hop_thu", "loc_gemini", "loc_nhom", "loi_dan", "nhom_zalo", "noi_wechat", "protocol", "so_loc", "so_loc_tin", "state",
    "tai_lieu", "thu_chay", "thu_loi_dan", "trang_zalo", "xem_nhom"].map((name) => `${name}.py`),
  "tools/zalo_bot/kenh": ["core.js", "kenh.js", "zalo.js"],
  "tools/zalo_bot/kenh_wechat": ["ilink.js", "kenh.js"],
};
const DECLARED = new Set(Object.entries(NOT_MONEY).flatMap(([dir, names]) => names.map((name) => `${APP}/${dir}/${name}`)));
const LIVE_CODE = new RegExp(`^${APP}/(preview|web|tools)/.+\\.(js|py|sh|ps1)$`);
// Test, đồ dựng test, bản vẽ và dữ liệu giả không chạy trên dữ liệu thật. `pack` là file gói sinh từ các file nguồn đã được xét riêng.
// `pg_v7_harness.py` và `test_pg_v7_backend.py` KHÔNG được miễn: công cụ nạp sổ thật mượn hàm gọi SQL của chúng.
const NOT_LIVE = new RegExp("/(test[-_](?!pg_v7_backend\\.py)[^/]*|mockups/.*|ban-thu-du-lieu/.*|so-khach-v7-(pack|fixture|browser-world|handoff-world)\\.js"
  + "|(v7_live_demo|v7_zalo_bot_eval|v7_fifo_model|v7_fifo_session|zalo_bot/eval|zalo_bot/cau_kho)\\.py)$");

// Cổng này và test của nó cũng tính là mã tiền: PR bị chặn mà tự khai file của mình vào danh sách trên thì vẫn phải có phiên khác đọc.
const GATE = ["scripts/review-tien.js", "scripts/test-review-tien.js"];

function isMoney(file) {
  if (file.endsWith(".sql") || GATE.includes(file)) return true;
  return LIVE_CODE.test(file) && !NOT_LIVE.test(file) && !DECLARED.has(file);
}

// `marks`: [{ sha, state, at }] theo commit của PR. `sameMoney(sha)`: phần mã tiền ở commit đó có y hệt bản đang merge không.
function verdict({ money, marks, sameMoney }) {
  if (!money.length) return { ok: true, why: "không đổi file nào đụng tiền" };
  const last = marks.toSorted((a, b) => b.at.localeCompare(a.at))[0];
  if (!last) return { ok: false, why: "chưa phiên riêng nào review" };
  const seen = last.sha.slice(0, 8);
  if (last.state !== "SUCCESS") return { ok: false, why: `phiên review chưa cho qua bản ${seen}` };
  if (!sameMoney(last.sha)) return { ok: false, why: `mã tiền đã đổi sau bản ${seen} được review` };
  return { ok: true, why: `đã review ở bản ${seen}, mã tiền chưa đổi từ đó` };
}

const run = (name, args, input) => execFileSync(name, args, { encoding: "utf8", input, maxBuffer: 256 << 20, windowsHide: true });

// GitHub chập chờn vài giây thì thử lại: không để PR rơi khỏi hàng đợi vì một lần rớt mạng. Hỏng cả ba lần thì coi là chưa đủ.
function online(name, args, tries = 3) {
  for (let left = tries; ; left -= 1) {
    try {
      return run(name, args);
    } catch (error) {
      if (left <= 1) throw new Error(`Không đọc được GitHub: ${String(error.stderr || error.message).trim().split("\n").at(-1)}`, { cause: error });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
    }
  }
}

// Thay đổi của riêng PR tính tới commit này, so với chỗ nhánh tách khỏi (hay gộp lại) main.
function changedMoney(sha, git) {
  const base = git(["merge-base", "origin/main", sha]).trim();
  const files = git(["-c", "core.quotepath=off", "diff", "--name-only", "--no-renames", base, sha]).split("\n").filter(isMoney);
  return { base, files };
}

// `--verbatim`: thụt lề là nghĩa trong Python, không được bỏ qua khoảng trắng. Số dòng thì git bỏ qua sẵn.
function moneyId(sha, git) {
  const { base, files } = changedMoney(sha, git);
  if (!files.length) return "";
  return git(["patch-id", "--verbatim"], git(["diff", "--no-renames", "--no-ext-diff", "--no-color", base, sha, "--", ...files])).split(" ")[0];
}

const gitHere = (args, input) => run("git", args, input);

function readPr(number) {
  const query = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    headRefOid headRefName commits(last: 100) { nodes { commit { oid status { context(name: "${CONTEXT}") { state createdAt } } } } } } } }`;
  const answer = online("gh", ["api", "graphql", "-F", "owner={owner}", "-F", "name={repo}", "-F", `number=${number}`, "-f", `query=${query}`]);
  const pr = JSON.parse(answer).data.repository.pullRequest;
  const commits = pr.commits.nodes.map((node) => node.commit);
  return {
    head: pr.headRefOid, branch: pr.headRefName, shas: commits.map((commit) => commit.oid),
    marks: commits.filter((commit) => commit.status?.context).map(({ oid, status }) => ({ sha: oid, state: status.context.state, at: status.context.createdAt })),
  };
}

function judge(number) {
  const pr = readPr(number);
  online("git", ["fetch", "--quiet", "origin", "main", `refs/pull/${number}/head`]);
  const money = changedMoney(pr.head, gitHere).files;
  return { money, ...verdict({ money, marks: pr.marks, sameMoney: (sha) => moneyId(sha, gitHere) === moneyId(pr.head, gitHere) }) };
}

const HOW = "Mở một phiên riêng review theo skill go-loi-co-he-thong (mục Lỗi đụng tiền); phiên đó ghi kết quả bằng "
  + "`node scripts/review-tien.js dat <PR> <SHA đã đọc>`.";

function report(number, { ok, why, money }) {
  const files = money.length ? `\nFile đụng tiền: ${money.join(", ")}` : "";
  return `PR ${number} ${ok ? "đủ điều kiện merge" : "CHƯA merge được"}: ${why}.${files}${ok ? "" : `\n${HOW}`}`;
}

// `world`: chỗ ra ngoài (đọc PR, tên nhánh đang đứng, gọi gh), tách ra để test không cần mạng.
const WORLD = { read: readPr, branch: () => gitHere(["branch", "--show-current"]).trim(), send: (args) => run("gh", args) };

function mark(state, number, sha, world = WORLD) {
  if (!/^\d+$/.test(number || "") || !/^[0-9a-f]{7,40}$/.test(sha || "")) throw new Error("Cần số PR và SHA của bản đã đọc: node scripts/review-tien.js dat 1234 abc1234");
  const pr = world.read(number);
  if (world.branch() === pr.branch) throw new Error(`Đang ở chính nhánh ${pr.branch} của PR: phiên viết không tự chấm bài mình.`);
  const full = pr.shas.find((oid) => oid.startsWith(sha));
  if (!full) throw new Error(`PR ${number} không có commit ${sha}.`);
  const description = state === "success" ? "Phiên riêng đã đọc bản này, cho qua" : "Phiên riêng thấy còn lỗi, chưa cho qua";
  world.send(["api", `repos/{owner}/{repo}/statuses/${full}`, "-f", `state=${state}`, "-f", `context=${CONTEXT}`, "-f", `description=${description}`]);
  return `Đã ghi cho PR ${number}, bản ${full.slice(0, 8)}: ${description}.`;
}

// Mỗi PR trong hàng đợi có một lượt CI riêng, số PR nằm trong tên nhánh tạm.
const queuedPr = (ref) => /\/pr-(\d+)-[0-9a-f]+$/.exec(ref || "")?.[1];

function ci({ EVENT, PR, QUEUE_REF }, ask = judge) {
  if (EVENT !== "pull_request" && EVENT !== "merge_group") return { ok: true, text: "Chỉ kiểm PR và hàng đợi merge." };
  const number = EVENT === "merge_group" ? queuedPr(QUEUE_REF) : PR;
  if (!number) throw new Error(`Không đọc được số PR từ "${QUEUE_REF}".`);
  const result = ask(number);
  const blocked = !result.ok && EVENT === "merge_group";
  const text = report(number, result);
  return { ok: !blocked, text: result.ok ? text : `::${blocked ? "error" : "notice"}::${text.replaceAll("\n", "%0A")}` };
}

function main([action, ...rest]) {
  if (action === "ci") return ci(process.env);
  if (action === "dat") return { ok: true, text: mark("success", ...rest) };
  if (action === "chan") return { ok: true, text: mark("failure", ...rest) };
  if (!/^\d+$/.test(action || "")) throw new Error("Cách dùng: node scripts/review-tien.js <PR> | dat <PR> <SHA> | chan <PR> <SHA>");
  const result = judge(action);
  return { ok: result.ok, text: report(action, result) };
}

// GitHub chỉ nhìn mã thoát: khác 0 thì job đỏ và hàng đợi dừng PR.
function finish({ ok, text }) {
  console.log(text);
  process.exitCode = ok ? 0 : 1;
}

if (require.main === module) {
  try {
    finish(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { isMoney, verdict, changedMoney, moneyId, queuedPr, ci, mark, finish, DECLARED, APP };
