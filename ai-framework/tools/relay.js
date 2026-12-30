"use strict";
const fs=require("node:fs");
const {relay}=require("./lib/relay");
const io=require("./lib/relay-cli");
async function main(){
  if(process.env.AEF_RELAY_CHILD) throw Error("Nested relay denied");
  const [from,label,...opts]=process.argv.slice(2);
  if(from==="status"){
    for(const name of ["claude","codex"]){
      const s=await io.status(name,label==="--probe");
      console.log(name,s.state,...s.windows.map(w=>w?Math.round(w.percent*100)/100+"%":"?"));
    }
    return;
  }
  if(!["L1","L2","L3"].includes(label)||opts.some(o=>!["--edit","--handoff"].includes(o)))
    throw Error("node tools/relay.js status [--probe] | claude|codex L1|L2|L3 [--handoff] [--edit] < sanitized-task.txt");
  if(process.stdin.isTTY) throw Error("Pipe sanitized task on stdin");
  const prompt=fs.readFileSync(0,"utf8").replace(/^\uFEFF/,"").trim();
  const edit=opts.includes("--edit");
  if(edit && !io.worktreeRoot())
    throw Error("Use a dedicated Git worktree root for edits");
  let lock;
  if(edit){
    const root=require("node:path").resolve(__dirname,"../runs");
    fs.mkdirSync(root,{recursive:true});
    lock=require("node:path").join(root,"relay-writer.lock");
    fs.writeFileSync(lock,String(process.pid),{flag:"wx"});
  }
  try {
  const {answer}=await relay({from,level:Number(label[1]),prompt,edit,only:opts.includes("--handoff")},
    {...io,log:console.error});
  console.log(answer);
  if(label==="L3") console.error("Independent review required before release.");
  } finally { if(lock) fs.unlinkSync(lock); }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
