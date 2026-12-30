"use strict";
// Readiness comes from the caller. Unknown capacity never implies permission.
function route(level, current, readiness, author = "", review = false) {
  if (review && author === "both") return "pause";
  const agents = ["claude", "codex"];
  if (![0,1,2,3].includes(level) || !agents.includes(current) ||
      (review && !agents.includes(author))) throw Error("Invalid task or reviewer context");
  if (level === 0 && !review) return "script";
  const choices = review ? ["codex","claude"] : [current, ...agents.filter(a => a !== current)];
  for (const a of choices) {
    if (review && author === a) continue;
    const s = readiness?.[a];
    if (s?.available !== true || s.authorized !== true || s.capable !== true) continue;
    if (a !== current && s.safeHandoff !== true) continue;
    return a;
  }
  return "pause";
}
module.exports = { route };
