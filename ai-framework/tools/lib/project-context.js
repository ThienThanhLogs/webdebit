"use strict";
// Read Git objects, never working-tree drafts. A local tracking ref is not proof of live CI.
const FILES = ["docs/decisions/nhap-lieu-01.md", "specs/kiem-nhap-lieu.md"];
function selectSource(git) {
  const main = "origin/main", branch = "claude/kiem-nhap-lieu";
  const exists = ref => FILES.every(f => git(["cat-file", "-e", ref + ":" + f]).ok);
  const hasBranch = git(["rev-parse", "--verify", branch]).ok;
  const merged = hasBranch && git(["merge-base", "--is-ancestor", branch, main]).ok;
  if (exists(main) && (!hasBranch || merged)) return main;
  if (hasBranch && exists(branch)) return branch;
  throw Error("Không xác định được hồ sơ hiện hành. Không suy ra từ main cũ hoặc worktree khác.");
}
function section(text, number) {
  const escaped = String(number);
  return text.match(new RegExp("^## " + escaped + "\\.[\\s\\S]*?(?=^## |$(?![\\s\\S]))", "m"))?.[0]?.trim();
}
function context(git) {
  const ref = selectSource(git);
  const sha = git(["rev-parse", ref]);
  if (!sha.ok || !/^[a-f0-9]{40,64}$/.test(sha.text.trim())) throw Error("SHA không hợp lệ");
  const read = f => {
    const r = git(["show", sha.text.trim() + ":" + f]);
    if (!r.ok) throw Error("Không đọc được " + f);
    return r.text;
  };
  const decision = read(FILES[0]), spec = read(FILES[1]);
  const stages = section(spec, 9), open = section(spec, 10);
  if (!stages || !open || !decision.includes("NHAP-LIEU-01")) throw Error("Cấu trúc hồ sơ đã đổi. Cập nhật định tuyến trước.");
  return {ref, sha:sha.text.trim(), decision, stages, open};
}
module.exports = {selectSource, section, context};
