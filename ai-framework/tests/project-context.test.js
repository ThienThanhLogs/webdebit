const {test}=require("node:test");
const assert=require("node:assert/strict");
const {selectSource,section,context}=require("../tools/lib/project-context");
function mock({main=false,branch=true,merged=false}={}){
  return a=>{
    if(a[0]==="cat-file")return {ok:a[2].startsWith("origin/main:")?main:branch};
    if(a[0]==="merge-base")return {ok:merged};
    if(a[0]==="rev-parse")return {ok:branch||a[1]!=="--verify",text:"a".repeat(40)};
    if(a[0]==="show")return {ok:true,text:a[1].endsWith("nhap-lieu-01.md")?"# NHAP-LIEU-01\nOnly stage 0 approved":"## 1. Problem\nexample\n## 9. Stages\n0 approved\n1 pending\n## 10. Open\nEnter undecided\n## 11. Limits\nexcluded"};
    throw Error(a);
  };
}
test("stale main routes to exact task branch",()=>assert.equal(selectSource(mock()),"claude/kiem-nhap-lieu"));
test("merged source uses main, unmerged still uses branch",()=>{
 assert.equal(selectSource(mock({main:true,merged:true})),"origin/main");
 assert.equal(selectSource(mock({main:true})),"claude/kiem-nhap-lieu");
});
test("deleted branch uses main only with both owning files",()=>{
 assert.equal(selectSource(mock({main:true,branch:false})),"origin/main");
 assert.throws(()=>selectSource(mock({branch:false})),/Không xác định/);
});
test("section extraction stops before next section",()=>{
 assert.equal(section("## 9. Stages\nzero\n## 10. Open\nquestion",9),"## 9. Stages\nzero");
 assert.equal(section("## 10. Open\nquestion",10),"## 10. Open\nquestion");
});
test("decisions and stage scope retained while unrelated content excluded",()=>{
 const c=context(mock());
 assert.match(c.decision,/Only stage 0/);assert.match(c.stages,/1 pending/);
 assert.match(c.open,/Enter undecided/);assert.doesNotMatch(c.open,/excluded/);
 assert.equal(c.sha,"a".repeat(40));
});
test("changed source structure fails rather than inventing scope",()=>{
 const g=mock();assert.throws(()=>context(a=>a[0]==="show"?{ok:true,text:"changed"}:g(a)),/Cấu trúc/);
});
