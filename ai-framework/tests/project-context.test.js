const {test}=require("node:test");
const assert=require("node:assert/strict");
const {selectSource,section,context}=require("../tools/lib/project-context");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {readGit}=require("../tools/lib/relay-cli");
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
test("main owning the task wins even when squash leaves the branch unrelated",()=>{
 assert.equal(selectSource(mock({main:true,merged:true})),"origin/main");
 assert.equal(selectSource(mock({main:true})),"origin/main");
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
test("real squash merge and later main update cannot resurrect stale branch scope",()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"aef-squash-"));
 const git=(...args)=>{
   const r=spawnSync("git",["-C",root,...args],{encoding:"utf8",env:{...process.env,GIT_CONFIG_COUNT:"0"}});
   assert.equal(r.status,0,r.stderr);return r.stdout;
 };
 const commit=message=>git("-c","user.name=Fixture","-c","user.email=fixture@example.test","commit","-qm",message);
 try{
  git("init","-q","-b","main");fs.writeFileSync(path.join(root,"base.txt"),"base");git("add",".");commit("base");
  git("checkout","-qb","claude/kiem-nhap-lieu");
  for(const f of ["docs/decisions/nhap-lieu-01.md","specs/kiem-nhap-lieu.md"]){
   fs.mkdirSync(path.dirname(path.join(root,f)),{recursive:true});
   fs.writeFileSync(path.join(root,f),f.endsWith("nhap-lieu-01.md")?"# NHAP-LIEU-01\nStage 0":"## 9. Stages\n0\n## 10. Open\nEnter");
  }
  git("add",".");commit("task");git("checkout","-q","main");git("merge","--squash","claude/kiem-nhap-lieu");commit("squashed");
  fs.writeFileSync(path.join(root,"docs/decisions/nhap-lieu-01.md"),"# NHAP-LIEU-01\nUpdated main scope");git("add",".");commit("scope changed");
  git("update-ref","refs/remotes/origin/main","HEAD");
  assert.equal(readGit(root,["merge-base","--is-ancestor","claude/kiem-nhap-lieu","origin/main"]).ok,false);
  const c=context(args=>readGit(root,args));assert.equal(c.ref,"origin/main");assert.match(c.decision,/Updated main scope/);
 }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
