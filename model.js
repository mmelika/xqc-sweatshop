// Turns raw session data into floors. No page access here, so it can be tested on its own.
const STALE_MS=18000,RESTING_MS=12*3600*1000,ABANDONED_MS=30*60*1000
const NAMES='Tommy Knuckles|Pretty Boy Ricky|Lucky Lou|Vinny the Blade|Big Sal|Two-Gun Tony|Joey Brass|Mickey Shotgun|Frankie Switchblade|Icepick Eddie|Johnny Two-Times|Nicky Nine Fingers|Scarface Sammy|Machine Gun Manny|Paulie Bricks|Dirty Dom|Bobby Bagman|Crowbar Carl|Slick Vic|Rocco the Hammer|Cold Steel Cal|Bugsy Marino|Jimmy the Fixer|Trigger Mike|Gold Tooth Gus|Razor Ray|Leo the Snake|Fat Stacks Phil|Big Ace|Lil Havoc|Smokey Dre|Mad Dog Marv|Louie the Lock|Tony Tombstone|Benny Buckshot|Sly Silvio|Danny Dagger|Iron Moretti|Ghost Gino|Hitman Hank|Carlo Cutthroat|Ruthless Russ|Shady Shane|Cash Money Clyde|Dice Delgado|Bones Barone|Sticky Fingers Stan|No-Neck Nico|Blackjack Bruno|Murky Murph|Silent Sonny|Backdoor Bobby|Capo Carmine|Stone Cold Stevie|Hot Rod Rizzo|Loaded Lorenzo|Gunner Gallo|Torch Tarullo|One-Eyed Enzo|Bulletproof Bill|Safecracker Sid|Diamond Dee|Pistol Pete Russo|Big Tuna Tino'.split('|')
const RANK={Working:0,Limit:1,Error:1,Starting:0,Waiting:1,Watching:1.5,Quiet:2,Queued:3,Done:4}
const STATUS={Cut:'Stopped early',Stopped:'Never finished',Limit:'Stopped by usage limit',Waiting:'Waiting on you',Lead:'Running the crew'}
const words=s=>String(s||'').replace(/_+|-(?!\d)|(?<!\d)-/g,' ').replace(/:+/g,' · ').trim().replace(/^./,c=>c.toUpperCase())
const label=s=>STATUS[s]||s
const hash=s=>[...s].reduce((v,c)=>(v*31+c.charCodeAt(0))>>>0,7)
function projectOf(s){
 const root=(s.folder||'').split('/.claude/worktrees/')
 const project=root.length>1?root[0].split('/').pop():s.project
 return !project||/^scratch-/.test(project)?'Other':project
}
// Names stick to an agent. An entry is forgotten a day after the agent was last seen.
function nameAll(agents,saved,now){
 const kept=Object.fromEntries(Object.entries(saved).filter(([,v])=>now-v.seen<864e5))
 const taken=new Set(Object.values(kept).map(v=>v.nick))
 for(const a of agents){
  if(!kept[a.id]){
   const free=NAMES.filter(n=>!taken.has(n)),pool=free.length?free:NAMES.map(n=>n+' Jr.').filter(n=>!taken.has(n))
   const nick=pool.length?pool[hash(a.id)%pool.length]:'Rookie '+(taken.size+1)
   kept[a.id]={nick,seen:now};taken.add(nick)
  }else kept[a.id]={...kept[a.id],seen:now}
  a.nick=kept[a.id].nick;a.avatar=hash(a.id)%6
 }
 return kept
}
function tally(workers){
 const n={}
 for(const w of workers)n[w.status]=(n[w.status]||0)+1
 return n
}
function phasesOf(run,workers){
 const titles=[...new Set([...(run.phases||[]),...workers.map(w=>w.phase)].filter(Boolean))]
 return titles.map(title=>{
  const team=workers.filter(w=>w.phase===title),n=tally(team)
  return {title,done:n.Done||0,working:n.Working||0,failed:n.Error||0,limit:n.Limit||0,stopped:n.Stopped||0,total:team.length,state:!team.length?'later':n.Working?'now':n.Limit||n.Error||n.Stopped?'stuck':'now'}
 }).map((p,i,all)=>p.state==='now'&&!p.working&&p.done===p.total&&all.slice(i+1).some(x=>x.total)?{...p,state:'done'}:p)
}
function swarmStatus(workers){
 if(!workers.length)return 'Starting'
 const n=tally(workers)
 if(n.Working)return 'Working'
 if(n.Limit)return 'Limit'
 if(n.Error)return 'Error'
 if(n.Waiting)return 'Waiting'
 if(n.Watching)return 'Watching'
 if(workers.length&&n.Done===workers.length)return 'Wrapping up'
 return n.Queued?'Queued':'Quiet'
}
function countText(workers){
 const n=tally(workers),said={Working:'working',Limit:'stopped by the limit',Error:'failed',Waiting:'waiting on you',Watching:'watching',Quiet:'gone quiet',Queued:'queued',Stopped:'never finished',Done:'done'}
 return Object.keys(said).filter(k=>n[k]).map(k=>n[k]+' '+said[k]).join(' · ')
}
// A finished run brought back as the office it was. Nicknames match the ones people had while it ran.
function pastOffice(entry,run,{saved={},now=Date.now()}={}){
 const {room,machine,leadName}=entry
 const workers=run.workers.map(w=>({...w,id:machine+':'+run.id+':'+w.id,machine,room,area:room,title:words(w.name),job:jobText(w.job)}))
 nameAll(workers,saved,now)
 return {key:'office:'+machine+':'+run.id,kind:'swarm',past:true,room,machine,name:words(run.name),goal:run.goal||words(run.name),ask:run.ask||'',lead:null,leadName,workers,
  phases:phasesOf(run,workers).map(p=>p.state==='now'?{...p,state:'done'}:p),status:run.outcome==='completed'?'Done':'Cut',start:run.start,end:run.end,counts:[countText(workers),run.unstarted&&run.unstarted+' never started'].filter(Boolean).join(' · ')}
}
const jobText=t=>String(t||'').replace(/^(your )?(topic|task|job|area)\s*:\s*/i,'')
const byUrgency=(a,b)=>(RANK[a.status]??5)-(RANK[b.status]??5)
// Only the person's own current request counts as the job. Timers and monitors describe themselves.
const jobOf=s=>s.status==='Watching'?s.background||'':s.asked===false?'':s.ask?.text||''
function build(data,{saved={},now=Date.now()}={}){
 const groups=[],archive=[],resting=[],machines=[],people=[]
 for(const [machine,m] of Object.entries(data)){
  const online=Boolean(m.at&&now-m.at<STALE_MS)
  machines.push({machine,online,error:m.error})
  if(!online)continue
  for(const raw of m.list.filter(s=>!s.parent)){
   const room=projectOf(raw)
   const owner={...raw,id:machine+':'+raw.id,machine,room,area:room,title:raw.name,job:jobOf(raw),fromYou:raw.status!=='Watching'&&raw.asked!==false,isLead:true,lookout:raw.status==='Watching'||/\bwatch|monitor/i.test(raw.name)}
   people.push(owner)
   let leading=false
   for(const run of m.runs.filter(r=>r.session===raw.id)){
    if(run.final){archive.push({...run,room,machine,title:words(run.name),leadName:owner.title});continue}
    const workers=run.workers.map(w=>({...w,id:machine+':'+run.id+':'+w.id,machine,room,area:room,title:words(w.name),
     job:jobText(w.job),status:w.status})).sort(byUrgency)
    people.push(...workers)
    const status=swarmStatus(workers),last=Math.max(run.start||0,...workers.map(w=>w.changed||0))
    if(!['Working','Limit'].includes(status)&&now-last>ABANDONED_MS)continue
    const lead={...owner,status:['Idle','Quiet','Watching'].includes(owner.status)?'Lead':owner.status}
    leading=true
    people.push(lead)
    groups.push({key:machine+':'+run.id,session:owner.id,kind:'swarm',room,machine,name:words(run.name),goal:run.goal||words(run.name),ask:run.ask||'',
     lead,workers,phases:phasesOf(run,workers),status,start:run.start,counts:countText(workers)})
   }
   const crew=m.list.filter(x=>x.parent===raw.id&&x.status!=='Quiet').map(x=>({...x,id:machine+':'+x.id,machine,room,area:room,title:x.name,job:x.name})).sort(byUrgency)
   if(crew.some(w=>w.status!=='Done')){
    people.push(...crew);leading=true
    const lead={...owner,status:['Idle','Quiet','Watching'].includes(owner.status)?'Lead':owner.status};people.push(lead)
    groups.push({key:owner.id,session:owner.id,kind:'crew',room,machine,name:owner.title,goal:owner.job||owner.title,ask:'',lead,workers:crew,phases:[],status:swarmStatus(crew),start:0,counts:countText(crew)})
   }
   if(!leading&&['Working','Waiting','Watching'].includes(owner.status)){
    groups.push({key:owner.id+':solo',session:owner.id,kind:'solo',room,machine,name:owner.title,goal:owner.job||owner.title,ask:'',lead:null,workers:[owner],phases:[],status:swarmStatus([owner]),start:0,counts:''})
   }
   // Open but not doing anything: known to its project's building, never counted as working.
   else if(!leading&&now-(owner.changed||0)<RESTING_MS)resting.push({id:owner.id,title:owner.title,status:owner.status,changed:owner.changed,room,machine})
  }
 }
 const names=nameAll(people,saved,now)
 const order={swarm:0,crew:1,solo:2}
 groups.sort((a,b)=>byUrgency(a,b)||order[a.kind]-order[b.kind]||a.key.localeCompare(b.key))
 archive.sort((a,b)=>b.end-a.end)
 return {groups,resting,archive,machines,names}
}
if(typeof module!=='undefined')module.exports={build,pastOffice,nameAll,projectOf,phasesOf,swarmStatus,words,label}
