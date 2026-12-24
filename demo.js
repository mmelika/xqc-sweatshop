const projects=['Arcade','Chatbot','Overlays','Clips']
const tasks=['Fix double jumps','Count emotes','Show the timer','Trim dead air']
const list=projects.flatMap((project,i)=>[tasks[i],'Run tests','Review changes','Check edge cases'].slice(0,4-i).map((name,j)=>({
 project,name,id:i+'-'+j,parent:j?i+'-0':null,status:j===2?'Waiting':'Working',
 events:[],changed:Date.now(),ask:{text:tasks[i]}
})))
exports.snapshot=()=>({Mac:{at:Date.now(),list,runs:[]}})
exports.screen=id=>{
 const agent=list.find(a=>'Mac:'+a.id===id)
 const task=agent?.name||'Review changes'
 return {steps:[{id:'1',kind:'ask',text:task,at:Date.now()-60000},{id:'2',kind:'say',text:task==='Fix double jumps'?'Found it. Holding space triggers a second jump on the next frame. I’ll add a test for holding the key through landing.':'Checking the latest build of '+agent?.project+'.',at:Date.now()-30000}]}
}
