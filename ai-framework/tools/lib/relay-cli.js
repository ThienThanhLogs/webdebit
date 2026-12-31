"use strict";
const {spawn,spawnSync}=require("node:child_process");
const {createInterface}=require("node:readline");
const {saveClaude,cachedClaude,codexWindows,exhausted,state}=require("./quota");

function processLines(name,args,input,receive,timeout=180000) {
  if(process.env.AEF_RELAY_CHILD) throw Error("Nested relay denied");
  const env={...process.env,AEF_RELAY_CHILD:"1"};
  for(const k of ["OPENAI_API_KEY","ANTHROPIC_API_KEY","ANTHROPIC_AUTH_TOKEN","CODEX_API_KEY"]) delete env[k];
  if(name==="claude"){
    const check=spawnSync("claude",["auth","status"],{env,encoding:"utf8",windowsHide:true,timeout:12000});
    let auth;
    try { auth=JSON.parse(check.stdout); } catch { /* Invalid auth JSON or unavailable quota remains unknown. */ }
    if(!auth?.loggedIn || auth.authMethod!=="claude.ai" || auth.subscriptionType!=="max")
      throw Error("Claude Max subscription not confirmed");
  }
  // Only fixed flags reach cmd.exe. The task always travels over stdin.
  const win = process.platform==="win32" && name==="codex";
  return new Promise((resolve,reject)=>{
    const child=spawn(win?"cmd.exe":name,win?["/d","/c","codex.cmd",...args]:args,
      {env,windowsHide:true,stdio:["pipe","pipe","ignore"]});
    let timer,failed=false;
    const arm=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{
        failed=true;
        if(process.platform==="win32") spawnSync("taskkill",["/PID",String(child.pid),"/T","/F"],{windowsHide:true});
        else child.kill();
      },timeout);
    };
    arm();
    child.stdin.on("error",()=>{});
    child.on("error",reject);
    child.on("close",code=>{
      clearTimeout(timer);
      if(failed) reject(Error("CLI timeout. Check process before resuming."));
      else resolve(code);
    });
    createInterface({input:child.stdout}).on("line",line=>{
      arm();
      let e;
      try{e=JSON.parse(line)}catch{return}
      receive(e,child.stdin);
    });
    if(input===null) child.stdin.write(JSON.stringify({id:1,method:"initialize",params:{clientInfo:{name:"aef",version:"1.0"}}})+"\n");
    else child.stdin.end(input);
  });
}
async function codexStatus() {
  let limits,models,seen=0;
  await processLines("codex",["app-server"],null,(e,s)=>{
    if(e.id===1){
      if(e.error) return s.end();
      for(const msg of [{method:"initialized"},{id:2,method:"account/rateLimits/read"},{id:3,method:"model/list",params:{}}])
        s.write(JSON.stringify(msg)+"\n");
    }
    if(e.id===2) limits=e.result?.rateLimits;
    if(e.id===3) models=e.result?.data;
    if([2,3].includes(e.id) && ++seen===2) s.end();
  },20000);
  const model=models?.find(m=>m.isDefault);
  const windows=codexWindows(limits);
  const ready=limits?.rateLimitReachedType ? "low" : state(windows);
  return {windows,state:ready,model:/^[a-z0-9.-]+$/i.test(model?.id)?model.id:null,
    high:model?.supportedReasoningEfforts?.some(e=>e.reasoningEffort==="xhigh")};
}
async function invoke(name,level,prompt,edit,meta,probe=false) {
  const args=name==="claude"?
    ["-p","--no-session-persistence","--output-format","stream-json","--verbose","--model",
      probe?"haiku":level===1?"sonnet":"opus","--tools",probe?"":edit?"Read,Glob,Grep,Edit,Write":"Read,Glob,Grep",
      "--max-turns",probe?"2":"40",...(edit?["--permission-mode","acceptEdits"]:[])]:
    ["exec","--ephemeral","--json","-s",edit?"workspace-write":"read-only","-m",meta.model,
      ...(level===3?["-c","model_reasoning_effort=\"xhigh\""]:[]),"-"];
  let quota=false,usedTool=false,answer="",failed=false,done=false,observed=false;
  const code=await processLines(name,args,prompt,(e)=>{
    if(e.type==="rate_limit_event"){
      try {saveClaude(e.rate_limit_info);observed=true;}catch { /* A missing quota update leaves its freshness unconfirmed. */ }
    }
    if(exhausted(e)) quota=true;
    if(e.message?.content?.some?.(c=>c.type==="tool_use") ||
       (e.item && !["agent_message","reasoning"].includes(e.item.type))) usedTool=true;
    if(e.type==="result"){failed=!!e.is_error;done=true;answer=e.result;}
    if(e.type==="turn.failed") failed=true;
    if(e.type==="turn.completed") done=true;
    if(e.item?.type==="agent_message" && e.type==="item.completed") answer=e.item.text;
  });
  return {quota,usedTool,answer,observed,ok:code===0 && done && !failed && !!answer};
}
async function status(name,probe=false) {
  if(name==="codex") return codexStatus();
  let windows=cachedClaude();
  if(probe && state(windows)==="unknown"){
    const r=await invoke("claude",1,"Reply OK only. No tools.",false,{},true);
    if(r.quota) return {state:"low",windows:[]};
    if(!r.ok || !r.observed) return {state:"unknown",windows:[]};
    windows=cachedClaude();
  }
  return {windows,state:state(windows)};
}
function worktreeRoot(){
  const git=spawnSync("git",["rev-parse","--show-prefix"],{encoding:"utf8",windowsHide:true});
  return git.status===0 && !git.stdout.trim();
}
function readGit(root,args){
  if(!["show","cat-file","rev-parse","merge-base"].includes(args[0])) throw Error("Read-only Git operation required");
  const r=spawnSync("git",["-C",root,...args],{encoding:"utf8",windowsHide:true,timeout:10000,maxBuffer:1024*1024});
  return {ok:r.status===0&&!r.error,text:r.stdout||""};
}
module.exports={status,invoke,worktreeRoot,readGit};
