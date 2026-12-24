const REFRESH_MS=4000,SEATS=6,MAIN='Main office',ARCHIVE='Archive',SESSION='in:'
const store=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('sweatshop.'+k));localStorage.setItem('sweatshop.'+k,JSON.stringify(v))}catch{return null}}
let room=MAIN,latest={},floorsNow=[],world={groups:[],resting:[],archive:[],machines:[]},pictures=[],floorPictures=[],busy=false
const pages={}
const ago=ms=>{const m=Math.round(ms/60000);return m<1?'under a minute':m<60?m+' min':Math.floor(m/60)+' hr'+(m%60?' '+m%60+' min':'')}
function portrait(c,a){
 const k=c.getContext('2d'),before=g
 k.clearRect(0,0,64,64);g=k;rect(12,49,40,20,shirts[a.avatar]);face(9,10,a.avatar,false);g=before
}
const bare=t=>String(t||'').replace(/\*\*|`|^#+ /g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
const doing=a=>a.status==='Done'?a.handed||'Finished':a.status==='Stopped'?'Never finished':a.status==='Error'?a.handed||a.events?.[0]?.note||'Stopped with an error':a.status==='Limit'?'Stopped by the usage limit':a.events?.[0]?.kind==='say'?'“'+bare(a.events[0].note)+'”':bare(a.events?.[0]?.note)||'Getting started'
// Long text is clipped until opened. What you opened stays open while the page updates.
const opened=new Set()
const clip=(key,text,lines)=>'<span class="clip'+(opened.has(key)?' open':'')+'" style="--lines:'+lines+'" data-clip="'+esc(key)+'">'+esc(text)+'</span><button class=more data-more="'+esc(key)+'" hidden></button>'
function fitClips(root){
 for(const b of root.querySelectorAll('.more')){
  const t=b.previousElementSibling,open=t.classList.contains('open')
  b.hidden=!open&&t.scrollHeight<=t.clientHeight+2;b.textContent=open?'Show less':'Show all'
 }
}
function toggleClip(button,root){
 const key=button.dataset.more
 opened.has(key)?opened.delete(key):opened.add(key)
 button.previousElementSibling.classList.toggle('open',opened.has(key));fitClips(root)
}
// A session goes by the name you gave it, plus its nickname. Helpers go by nickname and job.
function sessionRow(g,index){
 const a=g.lead||g.workers[0],[kind,tint]=roleOf(g)
 return '<button class="person row '+tint+'" data-index='+index+' data-id="'+esc(a.id)+'"><canvas width=64 height=64 data-face="'+esc(a.id)+'"></canvas><span class=copy><strong>'+esc(a.title)+' <em>'+kind+'</em></strong><span class=job>'+esc(g.goal)+'</span><small>'+esc(a.nick)+' in '+esc(g.room)+(g.counts?' · '+esc(g.counts):'')+' · '+esc(doing(a))+'</small></span>'+badge(g.status)+'</button>'
}
function person(a){
 return '<button class=person data-id="'+esc(a.id)+'"><canvas width=64 height=64 data-face="'+esc(a.id)+'"></canvas><span class=copy><strong>'+esc(a.nick)+'</strong><span class=job>'+esc(a.job||a.title)+'</span><small>'+esc(doing(a))+'</small></span>'+badge(a.status)+'</button>'
}
// The lead is the one who tells you what the crew is after.
function leadCard(g){
 const a=g.lead
 return '<div class=leadcard><button class=person data-id="'+esc(a.id)+'"><canvas width=64 height=64 data-face="'+esc(a.id)+'"></canvas><span class=copy><strong>'+esc(a.nick)+' <em>Lead</em></strong><span class=job>'+esc(a.title)+'</span><small>'+esc(doing(a))+'</small></span>'+badge(a.status)+'</button><div class=mission><b>Goal</b>'+clip(g.key+':goal',g.goal,4)+(g.ask?'<b>You asked</b>'+clip(g.key+':ask',g.ask,3):'')+'</div></div>'
}
const roleOf=g=>g.kind==='swarm'?['Swarm','is-swarm']:g.kind==='crew'?['Crew','is-swarm']:g.workers[0]?.lookout?['Lookout','is-lookout']:['Solo','is-solo']
const missionCard=g=>'<div class="leadcard mission"><b>Led by</b>'+esc(g.leadName)+'<b>Goal</b>'+clip(g.key+':goal',g.goal,4)+(g.ask?'<b>You asked</b>'+clip(g.key+':ask',g.ask,3):'')+'</div>'
// How many are still to come isn't recorded, so never imply a total.
const phaseText=p=>p.state==='later'?'Not started':[p.working&&p.working+' working',p.limit&&p.limit+' stopped by the limit',p.failed&&p.failed+' failed',p.stopped&&p.stopped+' never finished',p.done&&p.done+' done'].filter(Boolean).join(' · ')
const phaseBar=phases=>phases.length?'<ol class=phases>'+phases.map(p=>'<li class='+p.state+'><b>'+esc(p.title)+'</b><span>'+phaseText(p)+'</span><i></i></li>').join('')+'</ol>':''
// Only people still on the job sit at desks. The lead always has the back desk.
function seating(group){
 const crew=group.workers.filter(w=>group.past||w.status!=='Done'),room=group.lead?SEATS-1:SEATS
 const last=Math.max(0,Math.ceil(crew.length/room)-1),page=pages[group.key]=Math.min(pages[group.key]||0,last)
 return {crew,page,last,seated:[...(group.lead?[group.lead]:[]),...crew.slice(page*room,page*room+room)]}
}
function floor(group,index){
 const {crew,page,last,seated}=seating(group)
 const desks=seated.map((a,i)=>'<button class="desk '+tone(a.status)+(a===group.lead?' boss':'')+' row'+i+'" data-id="'+esc(a.id)+'" aria-label="Open '+esc(a.nick)+'’s screen" style="left:'+positions[i][0]/9+'%;top:'+positions[i][1]/6.5+'%"><span class=tag><span><i></i>'+esc(a.nick)+(a===group.lead?' <em>Lead</em>':'')+'</span><small>'+esc(a.isLead?a.title:doing(a))+'</small></span><span class=peek>'+badge(a.status)+'<b>'+esc(a===group.lead?group.goal:a.job||a.title)+'</b><span>'+esc(doing(a))+'</span><small>'+(a.changed?'Last move '+ago(Date.now()-a.changed)+' ago · ':'')+'Click to see the screen</small></span></button>').join('')
 const [kind,tint]=roleOf(group),session=group.past?{title:group.name}:group.lead||group.workers[0]
 const finished=group.past?[]:group.workers.filter(w=>w.status==='Done').sort((a,b)=>b.changed-a.changed)
 const about=group.past?(group.status==='Cut'?'Stopped early, ':'Finished ')+new Date(group.end).toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):group.kind==='swarm'?'Running a swarm: '+esc(group.name):group.kind==='crew'?'Working with '+crew.length+(crew.length===1?' helper':' helpers'):clip(group.key+':goal',group.goal===session.title?doing(session):group.goal,2)
 return '<section class="floor '+group.kind+' '+tint+'" data-index='+index+'><div class=goal><div><h2>'+esc(session.title)+' <em>'+kind+'</em> '+placeChip(group.machine)+'</h2><div class=about>'+about+'</div></div><div class=summary>'+badge(group.status)+'<small>'+esc(group.counts)+'</small>'+(group.start?'<small>'+(group.past?'Took '+ago(group.end-group.start):'Running '+ago(Date.now()-group.start))+'</small>':'')+'</div></div>'+phaseBar(group.phases)+
 '<div class=content><div class=studio><div class=picture><canvas class=office width=900 height=650></canvas>'+desks+'</div>'+(last?'<div class=paging><button data-move="-1" aria-label="Previous desks" '+(page?'':'disabled')+'>‹</button><small>Room '+(page+1)+' of '+(last+1)+'</small><button data-move=1 aria-label="More desks" '+(page<last?'':'disabled')+'>›</button></div>':'')+'</div><div class=roster>'+
 (group.past?missionCard(group):group.lead?leadCard(group):'')+(crew.length?'<h3>'+(group.past?'Who worked here':'On the job')+' · '+crew.length+'</h3>'+crew.map(person).join(''):'')+(finished.length?'<h3>Finished · '+finished.length+' · click one to see its work</h3>'+finished.map(person).join(''):'')+'</div></div></section>'
}
// Old offices, newest first. Each card is a door back into that swarm's office.
function archiveHtml(){
 const list=world.archive
 if(!list.length)return '<section id=empty><h2>No old offices yet</h2><p>Swarms move here once they finish.</p></section>'
 const day=t=>new Date(t).toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'})
 const days=[...new Set(list.map(r=>day(r.end)))]
 return days.map(d=>'<h3 class=day>'+d+'</h3><div class=offices>'+list.filter(r=>day(r.end)===d).map(r=>{
  const failed=r.ok<r.total||r.outcome!=='completed'
  return '<button class=oldoffice data-room="office:'+esc(r.machine)+':'+esc(r.id)+'"><canvas width=450 height=325 data-area="'+esc(r.room)+'" data-staff='+Math.min(SEATS,r.total)+'></canvas><span class=copy2><small>'+esc(r.room)+' · '+new Date(r.end).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'</small><b>'+esc(r.title)+'</b><span>'+esc(r.goal)+'</span><span class="state '+(failed?'red':'purple')+'"><i></i>'+(r.outcome==='completed'?'':'Stopped early · ')+r.ok+' of '+r.total+' finished</span></span></button>'
 }).join('')+'</div>').join('')
}
function drawOldOffice(c){
 const k=c.getContext('2d'),staff=Number(c.dataset.staff);k.scale(.5,.5)
 draw(k,Array.from({length:SEATS},(_,i)=>i<staff?{avatar:i,status:'Done'}:undefined),c.dataset.area,'',true)
}
const isOffice=name=>name.startsWith('office:')
let office={room:'',group:null,problem:''}
const OFFICE_TRIES=40,OFFICE_WAIT_MS=500
async function openOffice(name){
 office={room:name,group:null,problem:''}
 const [,machine,id]=name.split(':')
 for(let n=0;n<OFFICE_TRIES&&room===name;n++){
  try{
   const data=await (await fetch('/screen?id='+encodeURIComponent(machine+':office:'+id),{signal:AbortSignal.timeout(5000)})).json()
   const entry=world.archive.find(r=>r.id===id&&r.machine===machine)
   if(data.missing)break
   if(data.run&&entry){if(room===name){office={room:name,group:pastOffice(entry,data.run,{saved:world.names}),problem:''};render()}return}
  }catch(e){console.error('Opening an old office:',e)}
  await new Promise(r=>setTimeout(r,OFFICE_WAIT_MS))
 }
 if(room===name){office={...office,problem:'Couldn’t open this office. '+(world.machines.find(m=>m.machine===machine)?.online?'Its records may be gone.':machine+' is offline right now.')};render()}
}
function put(el,html){if(el.dataset.html!==html){el.dataset.html=html;const open=[...el.querySelectorAll('details')].map(d=>d.open);el.innerHTML=html;el.querySelectorAll('details').forEach((d,i)=>{if(open[i]!==undefined)d.open=open[i]});return true}return false}
const roomNames=groups=>[...new Set([...groups.map(x=>x.room)])]
const onProjectPage=()=>room!==MAIN&&room!==ARCHIVE&&!isOffice(room)&&!inSession(room)
function navHtml(groups){
 return [MAIN,...roomNames(groups)].map(r=>{
  const mine=groups.filter(x=>r===MAIN||x.room===r),people=onClock(mine).length
  return '<button data-room="'+esc(r)+'" class="'+(mine.length?tone(mine[0].status):'empty')+'" '+(r===openProject()?'aria-current=page':'')+'>'+(mine.length&&r!==MAIN?'<i></i>':'')+esc(r)+(people?'<b>'+people+'</b>':'')+'</button>'
 }).join('')+'<button data-room='+ARCHIVE+' class="empty filed" '+(room===ARCHIVE||isOffice(room)?'aria-current=page':'')+'>'+ARCHIVE+'</button>'
}
function pageHtml(groups){
 if(room===MAIN)return groups.length?'<section class=clock><h3>On the clock</h3>'+groups.map(sessionRow).join('')+'</section>':''
 if(isOffice(room))return '<div class=roomhead><button data-room='+ARCHIVE+'>‹ Archive</button><h2>'+esc(office.group?office.group.room:'Old office')+'</h2></div>'+(office.group?floor(office.group,0):'<section id=empty><h2>'+(office.problem?esc(office.problem):'Unlocking the old office…')+'</h2></section>')
 if(inSession(room))return sessionPage()
 if(room!==ARCHIVE&&projectSessions(room).length>1)return ''
 const head=room===ARCHIVE?'<div class=roomhead><button data-room="'+MAIN+'">‹ Main office</button><h2>Archive</h2><small>Old offices from the last 3 days. Walk into one to see who did what.</small></div>':projectHead(room,1)
 return head+(room===ARCHIVE?archiveHtml():floorsNow.map(floor).join('')||(lostRooms().has(room)?'<section id=empty><h2>Can’t see into '+esc(room)+' right now</h2><p>The connection dropped. It keeps retrying and comes back by itself.</p></section>':'<section id=empty><h2>Lights are off in '+esc(room)+'</h2><p>The moment Claude starts something here, it shows up.</p></section>'))
}
// Which project the open page belongs to, so its tab stays lit while you are inside one of its sessions.
let lastProject=MAIN
const inSession=name=>name.startsWith(SESSION)
function openProject(){
 if(!inSession(room))return room
 const id=room.slice(SESSION.length)
 return lastProject=(world.groups.find(g=>g.session===id)||world.resting.find(r=>r.id===id)||{room:lastProject}).room
}
const projectSessions=name=>sessionsOf(world.groups.filter(g=>g.room===name),world.resting.filter(r=>r.room===name))
function sessionPage(){
 const project=openProject(),idle=world.resting.find(r=>r.id===room.slice(SESSION.length))
 return '<div class=roomhead><button data-room="'+esc(project)+'">‹ '+esc(project)+'</button></div>'+(floorsNow.map(floor).join('')||'<section id=empty><h2>'+(idle?esc(idle.title)+' is on a break '+placeChip(idle.machine):'This session has closed')+'</h2><p>'+(idle?'Its room lights up again when it starts working.':'Head back to see who’s around.')+'</p></section>')
}
const projectHead=(name,n)=>'<div class=roomhead><button data-room="'+MAIN+'">‹ Main office</button><h2>'+esc(name)+'</h2><small>'+(n>1?n+' sessions. Pick one to go inside.':'')+'</small></div>'
// The building only redraws its markup when someone comes or goes, so pointing at it stays smooth.
function showLobby(groups){
 const sessions=onProjectPage()?projectSessions(room):[]
 if(room!==MAIN&&sessions.length<2){put($('lobby'),'');return []}
 const plan=room===MAIN?planLobby(groups,roomNames(groups),world.archive.length,lostRooms()):planProject(room,sessions)
 put($('lobby'),(room===MAIN?'':projectHead(room,sessions.length))+lobbyHtml(plan))
 const c=$('lobby').querySelector('canvas').getContext('2d')
 return [{paint:()=>drawLobby(c,plan,hot),busy:plan.spots.some(s=>s.people.length)}]
}
function render(){
 const {groups,machines}=world
 if(!isOffice(room)&&!inSession(room)&&![MAIN,ARCHIVE,...roomNames(groups)].includes(room))room=MAIN
 if(isOffice(room)&&office.room!==room)openOffice(room)
 floorsNow=isOffice(room)?[office.group].filter(Boolean):inSession(room)?groups.filter(g=>g.session===room.slice(SESSION.length)):groups.filter(x=>room===MAIN||x.room===room)
 put($('rooms'),navHtml(groups))
 put($('health'),machines.map(m=>'<span class='+(m.online?'green':'red')+'><i></i>'+esc(placeOf(m.machine).name)+(m.online?'':' offline')+'</span>').join(''))
 $('warning').textContent=machines.filter(m=>m.error).map(m=>placeOf(m.machine).name+': '+m.error+'. Retrying.').join(' ')
 const lobby=showLobby(groups),root=$('floors'),scroll=[...root.querySelectorAll('.roster')].map(el=>el.scrollTop)
 const changed=put(root,pageHtml(groups))
 if(changed){
  const everyone=new Map(floorsNow.flatMap(x=>[x.lead,...x.workers]).filter(Boolean).map(a=>[a.id,a]))
  floorPictures=[...root.querySelectorAll('.floor')].map((el,i)=>{
   el.querySelector('.roster').scrollTop=scroll[i]||0
   const c=el.querySelector('.office').getContext('2d'),rows=seating(floorsNow[i]).seated,{room:area,past}=floorsNow[i]
   return {paint:()=>draw(c,rows,area,hot,past),busy:rows.some(a=>['Working','Watching'].includes(a.status))}
  })
  root.querySelectorAll('[data-staff]').forEach(drawOldOffice)
  root.querySelectorAll('[data-face]').forEach(c=>portrait(c,everyone.get(c.dataset.face)))
  fitClips(root);popNews(everyone)
 }
 measureTop()
 pictures=[...lobby,...floorPictures]
 pictures.forEach(p=>p.paint());point(hot)
 refreshScreen(office.group?[...groups,office.group]:groups,machines)
}
function go(name){
 if(name===room)return
 room=name;hot='';scrollTo(0,0)
 const hash='#'+encodeURIComponent(name)
 if(location.hash!==hash)history.pushState(null,'',name===MAIN?location.pathname:hash)
 $('floors').classList.remove('arrive');void $('floors').offsetWidth;$('floors').classList.add('arrive')
 render()
}
// Walking through a door zooms into that room.
function enter(door){
 const building=door.closest('.building')
 if(!building||still.matches){go(door.dataset.room);return}
 const b=building.getBoundingClientRect(),d=door.getBoundingClientRect()
 building.style.transformOrigin=(d.left+d.width/2-b.left)+'px '+(d.top+d.height/2-b.top)+'px'
 building.classList.add('entering')
 setTimeout(()=>go(door.dataset.room),240)
}
const roomFromAddress=()=>{try{return decodeURIComponent(location.hash.slice(1))||MAIN}catch{return MAIN}}
addEventListener('popstate',()=>go(roomFromAddress()))
// Pointing at a desk or a name lights up both.
let hot=''
function point(id){
 if(hot!==id){hot=id;pictures.forEach(p=>p.paint())}
 document.querySelectorAll('main [data-id]').forEach(b=>b.classList.toggle('hot',b.dataset.id===hot))
}
// A label pops when that agent starts something new.
const lastMove=new Map()
function popNews(everyone){
 document.querySelectorAll('.desk').forEach(d=>{
  const now=doing(everyone.get(d.dataset.id)),before=lastMove.get(d.dataset.id)
  if(before!==undefined&&before!==now)d.classList.add('news')
  lastMove.set(d.dataset.id,now)
 })
}
// Remembers which rooms each machine had people in, so a dropped connection never looks like an empty room.
function lostRooms(){
 const known=store('rooms')||{}
 return new Set(world.machines.filter(m=>!m.online).flatMap(m=>known[m.machine]||[]))
}
function rememberRooms(){
 const known=store('rooms')||{},seen=[...world.groups,...world.resting]
 store('rooms',{...known,...Object.fromEntries(world.machines.filter(m=>m.online).map(m=>[m.machine,[...new Set(seen.filter(x=>x.machine===m.machine).map(x=>x.room))]]))})
}
function rebuild(){
 world=build(latest,{saved:store('crew')||{}})
 store('crew',world.names);rememberRooms();render()
}
async function refresh(){
 if(busy)return
 busy=true
 try{
  const r=await fetch('/agents',{signal:AbortSignal.timeout(5000)})
  latest=await r.json();rebuild()
 }catch(e){
  console.error(e);$('warning').textContent='Lost the connection to the sweatshop. Retrying.'
 }finally{busy=false}
}
const page=document.querySelector('main')
$('rooms').onclick=e=>{const b=e.target.closest('button');if(b)go(b.dataset.room)}
page.onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.more){toggleClip(b,$('floors'));return}
 if(b.dataset.room){enter(b);return}
 const group=floorsNow[Number(b.closest('[data-index]').dataset.index)]
 if(b.dataset.move){pages[group.key]+=Number(b.dataset.move);render();return}
 const agent=[group.lead,...group.workers].find(a=>a?.id===b.dataset.id)
 if(!agent)return
 const box=b.getBoundingClientRect()
 $('station').style.setProperty('--from-x',box.left+box.width/2-innerWidth/2+'px');$('station').style.setProperty('--from-y',box.top+box.height/2-innerHeight/2+'px')
 sit(agent,group)
}
for(const kind of ['mouseover','focusin'])page.addEventListener(kind,e=>point(e.target.closest('[data-id]')?.dataset.id||''))
page.addEventListener('mouseleave',()=>point(''))
const measureTop=()=>document.documentElement.style.setProperty('--top',document.querySelector('header').offsetHeight+'px')
addEventListener('resize',()=>{measureTop();fitClips($('floors'))})
const still=matchMedia('(prefers-reduced-motion: reduce)')
room=roomFromAddress()
refresh();setInterval(refresh,REFRESH_MS)
setInterval(()=>{if(!document.hidden&&!still.matches&&!$('station').open)pictures.filter(p=>p.busy).forEach(p=>p.paint())},180)
