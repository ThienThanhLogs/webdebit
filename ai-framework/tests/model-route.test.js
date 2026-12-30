const {test} = require("node:test");
const {equal} = require("node:assert/strict");
const {route} = require("../tools/lib/model-route");
const ok = {authorized:true, available:true, capable:true, safeHandoff:true};
const both = {claude:ok,codex:ok};
test("cheap local check",()=>equal(route(0,"claude",{}),"script"));
test("stay on primary",()=>equal(route(1,"claude",both),"claude"));
test("quota in either direction",()=>{
  equal(route(3,"claude",{codex:ok}),"codex");
  equal(route(2,"codex",{claude:ok}),"claude");
});
test("no implicit permission, capacity or safe retry",()=>{
  for(const k of Object.keys(ok)) equal(route(3,"claude",{codex:{...ok,[k]:false}}),"pause");
  equal(route(1,"claude",{}),"pause");
});
test("independent review remains mandatory",()=>{
  equal(route(3,"claude",both,"claude",true),"codex");
  equal(route(3,"codex",{codex:ok},"codex",true),"pause");
});
test("both contributed",()=>equal(route(3,"codex",both,"both",true),"pause"));
