"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {relay}=require("../tools/lib/relay");
const {state,exhausted,codexWindows,claudeWindows}=require("../tools/lib/quota");
const reset=Date.now()/1000+500;
const task={from:"claude",level:1,prompt:"Read README"};
function setup(source="low",target="ready",result={ok:true},high=true){
  const calls=[];
  return {calls,log(){},status:async name=>({state:name==="claude"?source:target,model:"test",high}),
    async invoke(name){calls.push(name);return result;}};
}
test("Claude status line uses percentage, not context",()=>{
  assert.equal(state(claudeWindows({five_hour:{used_percentage:94.99,resets_at:reset},seven_day:{used_percentage:95,resets_at:reset}},true)),"low");
  assert.equal(state(claudeWindows({context_window:{used_percentage:100}},true)),"unknown");
});
test("Claude stream ratios and expiration",()=>{
  const w={utilization:0.949,resetsAt:reset};
  assert.equal(state(claudeWindows({unifiedWindows:{five_hour:w,seven_day:w}})),"ready");
  assert.equal(state(claudeWindows({unifiedWindows:{seven_day:{...w,utilization:0.95}}})),"low");
  assert.equal(state(claudeWindows({unifiedWindows:{seven_day:{utilization:1,resetsAt:1}}})),"unknown");
});
test("Codex weekly and missing limits",()=>{
  assert.equal(state(codexWindows({secondary:{usedPercent:97,resetsAt:reset}})),"low");
  assert.equal(state(codexWindows({primary:{usedPercent:2,resetsAt:reset}})),"unknown");
});
test("reject unrelated errors",()=>{
  for(const message of ["429 too many requests","auth failed","connection reset","context length exceeded","test failed"])
    assert.equal(exhausted({type:"error",message}),false);
  assert.ok(exhausted({type:"turn.failed",error:{message:"You've hit your usage limit."}}));
  assert.ok(exhausted({type:"rate_limit_event",rate_limit_info:{status:"rejected",rateLimitType:"five_hour"}}));
});
test("handoff only never starts primary",async()=>{
  for(const s of ["ready","unknown"]){
    const io=setup(s);
    assert.ok((await relay({...task,only:true},io)).stay);
    assert.deepEqual(io.calls,[]);
  }
});
test("both directions",async()=>{
  const a=setup(),b=setup("ready","low");
  await relay(task,a);await relay({...task,from:"codex"},b);
  assert.deepEqual(a.calls,["codex"]);assert.deepEqual(b.calls,["claude"]);
});
test("never downgrade L3, never start unknown or low target",async()=>{
  for(const io of [setup("low","ready",{},false),setup("low","unknown"),setup("low","low")]){
    await assert.rejects(relay({...task,level:3},io));assert.deepEqual(io.calls,[]);
  }
});
test("no replay after tool, no replay on ordinary failures",async()=>{
  for(const r of [{quota:true,usedTool:true},{quota:false}]){
    const io=setup("ready","ready",r);
    await assert.rejects(relay(task,io));assert.deepEqual(io.calls,["claude"]);
  }
});
test("hard limit at start can change once only",async()=>{
  const io=setup("ready","ready",{quota:true});
  await assert.rejects(relay(task,io));assert.deepEqual(io.calls,["claude","codex"]);
});
test("completed task never replayed",async()=>{
  const io=setup("ready","ready",{quota:true,ok:true});
  await relay(task,io);assert.deepEqual(io.calls,["claude"]);
});
test("reject sensitive handoff",async()=>{
  const io=setup();
  await assert.rejects(relay({...task,prompt:"test@example.org"},io));assert.deepEqual(io.calls,[]);
});
