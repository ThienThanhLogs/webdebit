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
const { MONEY_MODELS } = require("./check-js-types.js");

const CONTEXT = "review-tien";
const APP = "cong-no-web-handoff";

// Trong Sổ khách, file nào cũng coi là đụng tiền trừ các file chỉ trình bày dưới đây: file mới quên khai thì thừa một lượt
// review, không lọt một lỗi tiền.
const LEDGER_DISPLAY = ["browser-world", "chia-cot", "copy-ui", "cot-phi-menu", "cot-phi-ui", "ctx", "dat-khoi", "fixture", "ghi-chu-khach-ui",
  "ghi-chu-ui", "handoff-world", "head-ui", "history-ui", "image-viewer-html", "image-zoom", "images-ui", "kieu-bang-ui", "lich-su-cau",
  "loc-ui", "pack", "pay-ui", "phone-ui", "prefetch", "presence-ui", "thu-tu"];
// Ngoài Sổ khách: file lưu, tính, xuất hay trả lời một số tiền, hoặc đưa chuyến và tiền vào sổ nào.
const MONEY_FILES = {
  preview: ["bao-cao-thang-model.js", "cong-no-net.js", "debit-note-print.js", "debit-note-v4-bang.js", "debit-note-v4-xlsx.js", "debit-note-xlsx.js",
    "viec-can-lam.js"],
  web: ["v7_api_doixe.py", "v7_api_khach.py", "v7_api_sheet.py", "v7_api_sheet_remember.py", "v7_api_tables.py", "v7_api_validate.py",
    "v7_auto_price_table.py", "v7_auto_text.py", "v7_book_export.py", "v7_book_export_rows.py", "v7_book_match.py", "v7_booking_name_match.py",
    "v7_booking_name_split.py", "v7_insurance_queue.py", "v7_ledger_api.py", "v7_month_report.py", "v7_normalize.py", "v7_ps_queue.py",
    "v7_psql.py", "v7_read_cache.py", "v7_receipt_queue.py", "v7_road_queue.py", "v7_sheet_queue.py"],
  tools: ["booking_file_source.py", "insurance_import_downloads.py", "insurance_native.py", "insurance_post.py", "insurance_receive.py",
    "sheet_source_drop.py", "sheet_sync_runner.py", "v7_fill_fee_gap.py", "v7_load_baseline_refs.py", "v7_load_direct.py", "v7_load_real_copy.py",
    "v7_sheet_direct.py", "v7_trip_source_match.py"],
  "tools/zalo_bot": ["cach_ghi.py", "calc.py", "chon_so.py", "cong_chon_so.py", "dem_theo.py", "lookup.py", "model.py", "phieu_nhap.py", "tools.py",
    "tra_truoc.py", "verify.py"],
};
// Cổng này cũng tính là mã tiền: PR bị chặn mà tự đưa file của mình ra khỏi danh sách thì vẫn phải có phiên khác đọc.
const EXACT = new Set(["scripts/review-tien.js", ...MONEY_MODELS, ...Object.entries(MONEY_FILES).flatMap(([dir, names]) => names.map((name) => `${APP}/${dir}/${name}`))]);
const LEDGER = new RegExp(`^${APP}/preview/so-khach-v7-(.+)\\.js$`);

function isMoney(file) {
  const part = LEDGER.exec(file)?.[1];
  return file.endsWith(".sql") || EXACT.has(file) || Boolean(part && !LEDGER_DISPLAY.includes(part));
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

function mark(state, number, sha) {
  if (!/^\d+$/.test(number || "") || !/^[0-9a-f]{7,40}$/.test(sha || "")) throw new Error("Cần số PR và SHA của bản đã đọc: node scripts/review-tien.js dat 1234 abc1234");
  const pr = readPr(number);
  if (gitHere(["branch", "--show-current"]).trim() === pr.branch) throw new Error(`Đang ở chính nhánh ${pr.branch} của PR: phiên viết không tự chấm bài mình.`);
  const full = pr.shas.find((oid) => oid.startsWith(sha));
  if (!full) throw new Error(`PR ${number} không có commit ${sha}.`);
  const description = state === "success" ? "Phiên riêng đã đọc bản này, cho qua" : "Phiên riêng thấy còn lỗi, chưa cho qua";
  run("gh", ["api", `repos/{owner}/{repo}/statuses/${full}`, "-f", `state=${state}`, "-f", `context=${CONTEXT}`, "-f", `description=${description}`]);
  return `Đã ghi cho PR ${number}, bản ${full.slice(0, 8)}: ${description}.`;
}

// Mỗi PR trong hàng đợi có một lượt CI riêng, số PR nằm trong tên nhánh tạm.
const queuedPr = (ref) => /\/pr-(\d+)-[0-9a-f]+$/.exec(ref || "")?.[1];

function ci({ EVENT, PR, QUEUE_REF }) {
  if (EVENT !== "pull_request" && EVENT !== "merge_group") return { ok: true, text: "Chỉ kiểm PR và hàng đợi merge." };
  const number = EVENT === "merge_group" ? queuedPr(QUEUE_REF) : PR;
  if (!number) throw new Error(`Không đọc được số PR từ "${QUEUE_REF}".`);
  const result = judge(number);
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

if (require.main === module) {
  try {
    const { ok, text } = main(process.argv.slice(2));
    console.log(text);
    process.exitCode = ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { isMoney, verdict, changedMoney, moneyId, queuedPr, MONEY_FILES, LEDGER_DISPLAY, APP };
