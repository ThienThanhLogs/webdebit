"use strict";
const {route}=require("./model-route");
const {timNhayCam}=require("./nhay-cam");
async function relay({from,level,prompt,edit=false,only=false},io) {
  if(!["claude","codex"].includes(from) || ![1,2,3].includes(level) ||
      !prompt?.trim() || prompt.length>4000 || timNhayCam(prompt).length)
    throw Error("Provide a short sanitized task, source and L1/L2/L3.");
  const other=from==="claude"?"codex":"claude";
  const preamble="Work inline only. Never delegate or call another AI, including relay. Follow project instructions and Grill. No real data, network operations, money writes, git writes, deployment or external actions. "+
    (edit?"Edit only explicitly approved local source files.":"Read only. Do not change files.")+
    (level===3?" L3 requires separate independent review.":"")+"\n";
  async function run(name,meta){
    if(name==="codex" && (!meta.model || (level===3 && !meta.high))) throw Error("No compatible Codex model");
    io.log("Running "+name+" L"+level);
    return io.invoke(name,level,preamble+prompt,edit,meta);
  }
  const source=await io.status(from,only);
  if(source.state!=="low"){
    if(from==="codex" && source.state==="unknown" && !only) throw Error("Codex subscription limits unavailable");
    if(only) return {stay:true,answer:"STAY "+from+" ("+source.state+")"};
    const first=await run(from,source);
    if(first.ok) return first;
    if(!first.quota || first.usedTool) throw Error("No safe replay. Check original session and working tree.");
  }
  io.log("Quota threshold reached on "+from);
  const target=await io.status(other,true);
  const chosen=route(level,from,{[other]:{available:target.state==="ready",authorized:true,
    capable:other==="claude" || !!target.model && (level!==3 || target.high===true),safeHandoff:true}});
  if(chosen!==other) throw Error("No eligible alternate. Paused.");
  const result=await run(other,target);
  if(!result.ok) throw Error("Alternate failed. No further switch. Check working tree.");
  return result;
}
module.exports={relay};
