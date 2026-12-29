#!/usr/bin/env node
// BAN-TRUOC-01 (6): phiên mới làm theo quy tắc mới nhất. .claude/settings.json gọi lúc mở phiên.
//
// Phiên mở ở checkout chính nạp CLAUDE.md, skill và hook của checkout đó. Checkout chính đi sau GitHub thì phiên làm theo
// quy tắc cũ: ngày 23/12/2026, sau khi quy tắc giao diện đổi lúc 9:56, 16 trên 22 phiên mở mới vẫn nạp câu cũ. File này
// kéo nhánh main của checkout chính lên origin/main; Claude Code đọc CLAUDE.md sau bước này nên phiên đang mở có ngay bản mới.
//
// Chỉ kéo thẳng (--ff-only) khi checkout chính đang ở main: file người dùng sửa dở bị đụng tới, hay nhánh đã lệch, thì git
// từ chối và giữ nguyên mọi thứ. Mất mạng thì bỏ qua, phiên vẫn mở.
//
// VIEC-KHONG-ROI-01: cùng lúc đó scripts/viec-do-dang.js soi việc rơi giữa chừng, báo tối đa ba dòng. Gọi từ đây chứ không
// thêm hook mới, để không sửa .claude/settings.json.

const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");
const { findWorktree, mainCheckout } = require("./ban-truoc-lam-sau.js");

const RULES = ["CLAUDE.md", "AGENTS.md", ".claude", "product/README.md", "docs/development.md"];
const FLOW = "Mỗi việc hỏi từng câu, chờ trả lời mới sửa. Việc nhỏ rõ thì xác nhận phạm vi một lần. Nếu mơ hồ chỉ hỏi mở về lần gần nhất rồi dừng. Theo AGENTS.md và product/README.md, kiểm nguyên nhân và chốt tiêu chí đạt trước khi đưa phương án. Việc mới chờ chọn bản phác (skill ban-truoc-lam-sau). Kể cả việc nhỏ, hỏi một câu bằng ngôn ngữ của người dùng rồi dừng. Để thông báo việc tồn sang sau khi làm rõ.";

// Trả câu cần báo cho Claude, hoặc "" khi checkout chính đã mới nhất hay không thuộc phần file này lo.
function update(start) {
  const opened = findWorktree(start), main = opened && findWorktree(mainCheckout(opened));
  if (main?.branch !== "main") return "";
  const git = (args, timeout = 6000) => {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
    return spawnSync("git", ["-C", main.root, ...args], { encoding: "utf8", timeout, windowsHide: true, env });
  };
  if (git(["fetch", "--quiet", "origin", "main"], 10000).status !== 0) return "";
  const behind = Number(git(["rev-list", "--count", "HEAD..origin/main"]).stdout);
  if (!behind) return "";
  const rules = git(["diff", "--name-only", "HEAD...origin/main", "--", ...RULES]).stdout.split("\n").filter(Boolean);
  const merged = git(["merge", "--ff-only", "--quiet", "origin/main"], 15000);
  if (merged.status !== 0) {
    return `Checkout chính đi sau main ${behind} thay đổi và chưa kéo lên được: ${String(merged.stderr).replace(/\s+/g, " ").trim().slice(0, 300)} `
      + "CLAUDE.md và skill của phiên này có thể là bản cũ; bản mới xem bằng: git show origin/main:<file>.";
  }
  return `Checkout chính vừa được kéo lên main mới nhất (${behind} thay đổi).${rules.length ? ` Quy tắc đổi ở: ${rules.slice(0, 8).join(", ")}${rules.length > 8 ? "…" : ""}.` : ""}`;
}

// Chạy song song với lần kéo main. Quá 20 giây hay hỏng thì phiên vẫn mở, nhưng nói ra: im lặng sẽ bị hiểu là không có việc treo.
const FAILED = "Chưa soi được việc rơi giữa chừng (VIEC-KHONG-ROI-01). Chạy tay để xem lỗi: node scripts/viec-do-dang.js.";

function unfinished(start) {
  return new Promise((resolve) => {
    const run = spawn(process.execPath, [path.join(__dirname, "viec-do-dang.js"), "hook"], { cwd: start, windowsHide: true, timeout: 20000, stdio: ["ignore", "pipe", "ignore"] });
    let text = "";
    run.stdout.setEncoding("utf8").on("data", (part) => { text += part; });
    run.on("error", () => resolve(FAILED));
    run.on("close", (code) => resolve(code === 0 ? text.trim() : FAILED));
  });
}

async function main() {
  const start = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const list = unfinished(start);
  let note = "";
  try {
    note = update(start);
  } catch {
    // Kéo là phần thêm: hỏng thì phiên vẫn mở với bản đang có.
  }
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: [note, FLOW, await list].filter(Boolean).join("\n"), reloadSkills: true },
  }));
}

if (require.main === module) main();

module.exports = { update, FLOW };
