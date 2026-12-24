// Buildings seen from above: the main office has a room per project, a project's building has a room per session.
const GAP=110,ROOM_LONG=519,ROOM_SHORT=330,ACROSS=ROOM_LONG+GAP,DOWN=ROOM_SHORT+GAP,COLUMNS=2
const PLACES={Mac:{name:'Your Mac',tint:'mac',color:'#74adff'},Server:{name:'Server',tint:'server',color:'#f57bb1'}}
const placeOf=machine=>PLACES[machine]||{name:machine,tint:'',color:'#bda3ff'}
const placeChip=machine=>'<span class="place '+placeOf(machine).tint+'">'+esc(placeOf(machine).name)+'</span>'
const SESSION_SEATS=[0,3,1,4,2,5]
const DOOR='polygon('+[[355,28],[874,288],[874,466],[544,630],[25,366],[25,193]].map(([x,y])=>x/9+'% '+y/6.5+'%').join(',')+')'
const uniqueById=list=>[...new Map(list.map(a=>[a.id,a])).values()]
// Everyone on the clock in these groups. Whoever finished has gone home.
const onClock=groups=>uniqueById(groups.flatMap(g=>[g.lead,...g.workers]).filter(a=>a&&a.status!=='Done'))
const sessionsIn=groups=>uniqueById(groups.map(g=>g.lead||g.workers[0]).filter(Boolean))
// Sessions sit apart from each other so their name tags stay readable. Helpers fill the gaps.
function seatRoom(groups){
 const seats=Array(SESSION_SEATS.length).fill(undefined),sessions=sessionsIn(groups),ids=new Set(sessions.map(a=>a.id))
 const order=[...sessions,...onClock(groups).filter(a=>!ids.has(a.id))]
 order.slice(0,seats.length).forEach((a,i)=>{seats[SESSION_SEATS[i]]=a})
 return seats
}
// Works out where every room goes. Each cell has a column and a row.
function layOut(cells,{pad,top,apron,...rest}){
 const cols=Math.max(...cells.map(s=>s.c))+1,rows=Math.max(...cells.map(s=>s.r))+1
 const spots=cells.map(s=>({...s,x:pad+(rows-1-s.r)*DOWN+s.c*ACROSS,y:top+(s.c*ACROSS+s.r*DOWN)/2,depth:s.c*ACROSS+s.r*DOWN}))
 return {...rest,spots,cols,rows,pad,top,apron,width:900+ACROSS*(cols-1)+DOWN*(rows-1)+pad*2,height:650+(ACROSS*(cols-1)+DOWN*(rows-1))/2+top+apron}
}
const inGrid=(s,i)=>({...s,c:i%COLUMNS,r:Math.floor(i/COLUMNS)})
function planLobby(groups,names,archived,lost){
 const cells=[...names,ARCHIVE].map((name,i)=>{
  const mine=groups.filter(g=>g.room===name)
  return inGrid({name,route:name,area:name,isArchive:name===ARCHIVE,seats:seatRoom(mine),people:onClock(mine),archived,lost:lost.has(name)},i)
 })
 return layOut(cells,{pad:50,top:70,apron:60,main:true,wings:[]})
}
// Every open session of one project, busiest first, each with the work it is running.
function sessionsOf(groups,resting){
 const busy=[...new Set(groups.map(g=>g.session))].map(id=>{
  const mine=groups.filter(g=>g.session===id),owner=mine[0].lead||mine[0].workers[0]
  return {id,title:owner.title,machine:mine[0].machine,groups:mine,owner}
 })
 return [...busy,...resting.map(r=>({...r,groups:[]}))]
}
// Mac and server each get their own side when both have sessions, so where something runs is where it sits.
function planProject(project,sessions){
 const machines=Object.keys(PLACES).filter(m=>sessions.some(s=>s.machine===m)),split=machines.length>1
 const ordered=[...sessions].sort((a,b)=>a.id.localeCompare(b.id)),filled={}
 const cells=ordered.map((s,i)=>{
  const room={name:s.title,route:SESSION+s.id,area:project,session:s,rack:s.machine==='Server',seats:seatRoom(s.groups),people:onClock(s.groups)}
  if(!split)return inGrid(room,i)
  const r=filled[s.machine]=(filled[s.machine]??-1)+1
  return {...room,c:machines.indexOf(s.machine),r}
 })
 return layOut(cells,{pad:90,top:150,apron:90,main:false,wings:machines.map((m,c)=>({c,text:placeOf(m).name.toUpperCase(),color:placeOf(m).color}))})
}
function signText(s){
 if(s.isArchive)return {tone:'purple',text:s.archived?s.archived+' old offices':'Empty'}
 if(!s.people.length)return s.lost?{tone:'amber',text:'Connection lost'}:{tone:'off',text:'Lights off'}
 const has=status=>s.people.some(a=>a.status===status)
 if(has('Waiting'))return {tone:'amber',text:'Waiting on you'}
 if(has('Limit'))return {tone:'amber',text:'Stopped by usage limit'}
 return {tone:'green',text:s.people.length+' on the clock'}
}
function sessionSign(s,place){
 const {session:x}=s,g=x.groups[0]
 if(!g)return '<span class="sign card off" style="'+place+'"><b>'+esc(x.title)+'</b>'+placeChip(x.machine)+'<small>'+(['Limit','Error'].includes(x.status)?esc(label(x.status)):'On a break')+' · quiet for '+ago(Date.now()-x.changed)+'</small></span>'
 const [kind,tint]=roleOf(g),gist=g.goal===x.title?doing(x.owner):g.goal
 return '<span class="sign card '+tone(g.status)+' '+tint+'" style="'+place+'"><b>'+esc(x.title)+' <em>'+kind+'</em></b>'+placeChip(x.machine)+'<small>'+esc(g.counts||label(g.status))+'</small><span class=what4>'+esc(gist)+'</span></span>'
}
function lobbyHtml(plan){
 const {width:w,height:h}=plan,at=(x,y)=>'left:'+x/w*100+'%;top:'+y/h*100+'%',total=plan.spots.reduce((n,s)=>n+s.people.length,0)
 const rooms=plan.spots.map(s=>{
  const place=at(s.x+355,s.y+30),sign=s.session?null:signText(s)
  return '<button class=door data-room="'+esc(s.route)+'" data-id="room:'+esc(s.route)+'" aria-label="Go into '+esc(s.name)+(sign?': '+esc(sign.text):'')+'" style="'+at(s.x,s.y)+';width:'+900/w*100+'%;height:'+650/h*100+'%;clip-path:'+DOOR+'"></button>'+
  (sign?'<span class="sign '+sign.tone+'" style="'+place+'"><b>'+esc(s.name)+'</b><small>'+esc(sign.text)+'</small></span>':sessionSign(s,place))+
  (plan.main?s.seats.map((a,i)=>a?.isLead?'<span class="badge '+(a.lookout?'lookout':'')+'" style="'+at(s.x+positions[i][0],s.y+positions[i][1]+46)+'">'+esc(a.title)+'</span>':'').join(''):'')
 }).join('')
 const name=plan.main?'<div class=marquee><b>Claude Code</b><strong>Sweatshop</strong><small>'+(total?total+' on the clock. Pick a room.':'Everybody’s gone home.')+'</small></div>':''
 return '<div class="building'+(plan.main?'':' project')+'" style="aspect-ratio:'+w+'/'+h+';--ratio:'+w/h+'"><canvas width='+w+' height='+h+'></canvas>'+name+rooms+'</div>'
}
// The server's own hardware, humming in the corner of rooms that run there.
function serverRack(t){
 for(const k of [0,1]){
  const x=112-k*38,y=205+k*19
  block(x,y,36,34,112,'#4d4570','#262040','#3a3259')
  for(let d=0;d<7;d++){line('#5d5486',2,x-32,y+34+d*14,x-6,y+47+d*14);rect(x-29,y+27+d*14,4,3,Math.floor(t*3+d*1.7+k)%3?'#64edc1':'#f57bb1')}
 }
}
function cabinets(){
 for(const [x,y] of positions)for(let k=0;k<3;k++){
  const left=x-60+k*30,top=y-62+k*15
  block(left,top,42,27,80,lit,'#aca1d0',shadow)
  for(let d=0;d<3;d++){
   const v=top+21+d*26
   line('#8075a3',2,left-42,v+26,left-15,v+39.5);rect(left-33,v+11,9,4,['#ffc273','#64edc1','#f49ac3'][(k+d)%3])
  }
 }
}
const darkRooms=new Map()
// An empty room: same furniture, lights out.
function darkRoom(area){
 if(darkRooms.has(area))return darkRooms.get(area)
 const c=document.createElement('canvas');c.width=900;c.height=650
 const k=c.getContext('2d');k.drawImage(studio(area),0,0);g=k
 for(const i of [0,3,1,4,2,5])desk(...positions[i],undefined,i,0)
 k.globalCompositeOperation='source-atop';k.fillStyle='#0f0c1fc4';k.fillRect(0,0,900,650)
 darkRooms.set(area,c);return c
}
function drawHalls(plan){
 const {cols,apron}=plan,x0=plan.pad+(plan.rows-1)*DOWN+355,y0=plan.top+174
 const at=(u,v)=>[x0+u-v,y0+(u+v)/2],long=cols*ROOM_LONG+(cols-1)*GAP,short=plan.rows*ROOM_SHORT+(plan.rows-1)*GAP
 block(...at(-apron,-apron),short+apron*2,long+apron*2,30,'#2d2847','#1b182c','#151223')
 const rug=(u,v,du,dv)=>poly('#4b3c78',...at(u,v),...at(u+du,v),...at(u+du,v+dv),...at(u,v+dv))
 for(let c=1;c<cols;c++)rug(c*(ROOM_LONG+GAP)-GAP+30,-apron+14,50,short+apron*2-28)
 for(let r=1;r<plan.rows;r++)rug(-apron+14,r*(ROOM_SHORT+GAP)-GAP+30,long+apron*2-28,50)
 for(const w of plan.wings){
  const [x,y]=at(w.c*ACROSS+14,short+16)
  g.save();g.transform(1,.5,-1,.5,x,y);g.fillStyle=w.color;g.font='800 52px -apple-system,BlinkMacSystemFont,Arial,sans-serif';g.textBaseline='top';g.fillText(w.text,0,0);g.restore()
 }
}
function drawLobby(ctx,plan,hot){
 const t=matchMedia('(prefers-reduced-motion: reduce)').matches?0:performance.now()/1000
 g=ctx;ctx.clearRect(0,0,plan.width,plan.height);drawHalls(plan)
 for(const s of [...plan.spots].sort((a,b)=>a.depth-b.depth)){
  const pointed=hot==='room:'+s.route,open=s.people.length||s.isArchive||pointed
  const back=open?studio(s.area):darkRoom(s.area)
  g=ctx;ctx.save();ctx.translate(s.x,s.y-(pointed?14:0));ctx.drawImage(back,0,0)
  if(s.rack&&open)serverRack(t)
  if(s.isArchive)cabinets()
  else if(open)for(const i of [0,3,1,4,2,5]){
   const a=s.seats[i]
   if(a&&a.id===hot)poly('#ffc27355',positions[i][0],positions[i][1]-46,positions[i][0]+112,positions[i][1]+8,positions[i][0]-2,positions[i][1]+64,positions[i][0]-112,positions[i][1]+8)
   desk(...positions[i],a,i,t)
  }
  if(pointed)line('#ffc273',6,25,340,544,600,874,435)
  ctx.restore()
 }
}
