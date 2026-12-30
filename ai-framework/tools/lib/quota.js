"use strict";
const fs = require("node:fs");
const path = require("node:path");
const cache = path.resolve(__dirname, "../../runs/claude-quota.json");
const now = () => Date.now()/1000;
function windowOf(percent, reset) {
  if (!Number.isFinite(percent) || percent < 0 || !Number.isFinite(reset) || reset <= now()) return null;
  return {percent, reset};
}
function claudeWindows(info, statusLine=false) {
  const windows = statusLine ? info : info?.unifiedWindows;
  return ["five_hour","seven_day"].map(k => {
    const w = windows?.[k];
    if (statusLine) return windowOf(w?.used_percentage,w?.resets_at);
    return windowOf(w?.status==="rejected" ? 100 :
      Number.isFinite(w?.utilization) ? w.utilization*100 : NaN,w?.resetsAt);
  });
}
function saveClaude(info, statusLine=false) {
  const windows = claudeWindows(info,statusLine);
  if (!windows.some(Boolean)) return;
  fs.mkdirSync(path.dirname(cache),{recursive:true});
  const tmp = cache+"."+process.pid;
  fs.writeFileSync(tmp,JSON.stringify({at:now(),windows}));
  fs.renameSync(tmp,cache);
}
function cachedClaude() {
  try {
    const {at,windows} = JSON.parse(fs.readFileSync(cache,"utf8"));
    if (!(now()-at>=0 && now()-at<300)) return [];
    return windows.map(w=>windowOf(w?.percent,w?.reset));
  } catch { return []; }
}
function codexWindows(info) {
  return [info?.primary,info?.secondary].map(w=>windowOf(w?.usedPercent,w?.resetsAt));
}
function state(windows) {
  if (windows.some(w=>w && w.percent>=95)) return "low";
  return windows.length===2 && windows.every(Boolean) ? "ready" : "unknown";
}
function exhausted(e) {
  if (e.type==="rate_limit_event") {
    const i=e.rate_limit_info;
    return i?.status==="rejected" && /^(five_hour|seven_day|seven_day_opus|seven_day_sonnet)$/.test(i.rateLimitType);
  }
  if (!["error","turn.failed","result"].includes(e.type) || (e.type==="result" && !e.is_error)) return false;
  return /you(?:'|’)ve hit your (?:usage |session |weekly )?limit\b|usage_limit_reached|you have reached your (?:chatgpt )?usage limit/i.test(e.error?.message || e.message || e.result || "");
}
module.exports={saveClaude,cachedClaude,claudeWindows,codexWindows,state,exhausted};
