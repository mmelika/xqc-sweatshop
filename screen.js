// The computer screen you see after clicking a desk.
const POLL_MS=1500
let sitting=null,seats=[],shownSteps='',following=true,polling=0,timer=0
const time=v=>v?new Date(v).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):''
// Light markdown: bold, code and links only, after escaping.
const prose=t=>esc(t).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/\[([^\]\n]+)\]\([^)\s]*\)/g,'<u>$1</u>').replace(/^#+ (.+)$/gm,'<b>$1</b>')
const signed=(t,sign,cls)=>t?t.split('\n').map(l=>'<span class='+cls+'>'+sign+' '+esc(l)+'</span>').join('\n'):''
const fold=(key,html,lines,cls)=>'<pre class="fold '+cls+(opened.has(key)?' open':'')+'" style="--lines:'+lines+'">'+html+'</pre><button class=more data-more="'+esc(key)+'" hidden></button>'
const photos=ids=>ids?.length?'<div class=photos>'+ids.map(id=>'<button data-photo="'+esc(id)+'"><img src="/picture?id='+encodeURIComponent(id)+'" alt="Picture this agent looked at"></button>').join('')+'</div>':''
// The gist: what was said, one line per batch of work, and the pictures. Commands stay shut until opened.
function toBlocks(steps){
 const blocks=[]
 for(const s of steps){
  const talk=['ask','say','result'].includes(s.kind),last=blocks[blocks.length-1]
  if(talk)blocks.push({id:s.id,talk:s})
  else if(last?.steps)last.steps.push(s)
  else blocks.push({id:'batch:'+s.id,steps:[s]})
 }
 return blocks
}
const mark=s=>s.waiting?'<span class=spin></span>':s.bad?'<i class=bad>✕</i>':'<i>✓</i>'
function talkHtml(s){
 if(s.kind==='result')return '<time>'+time(s.at)+'</time><button class="gist handed" data-open="'+esc(s.id)+'" aria-expanded='+opened.has(s.id)+'><i>★</i><span>'+esc(s.label)+'</span><small>'+(opened.has(s.id)?'Close':'Read it')+'</small></button>'+(opened.has(s.id)?'<p class=answer>'+prose(s.text)+'</p>':'')
 const key=s.id+':talk'
 return '<time>'+time(s.at)+'</time>'+(s.kind==='ask'?'<b>You</b>':'')+'<p class="clip'+(opened.has(key)?' open':'')+'" style="--lines:'+(s.kind==='ask'?4:7)+'">'+prose(s.text)+'</p><button class=more data-more="'+esc(key)+'" hidden></button>'+photos(s.pictures)
}
function detailHtml(s){
 const body=s.kind==='run'?fold(s.id+':cmd','<i>$</i> '+esc(s.text),12,'cmd')
  :s.kind==='edit'?fold(s.id+':diff',[signed(s.old,'-','del'),signed(s.new,'+','add')].filter(Boolean).join('\n'),14,'diff')
  :s.text?'<p class=how>'+esc(s.text)+'</p>':''
 return body+(!s.waiting&&s.out&&(s.bad||s.kind!=='edit')?fold(s.id+':out',esc(s.out),10,'out'+(s.bad?' bad':'')):'')||'<p class=how>Nothing more to show.</p>'
}
const LABELS_SHOWN=3
function batchHtml({id,steps}){
 const now=steps.filter(s=>s.waiting),labels=[...new Set((now.length?now:steps).map(s=>s.label))],isOpen=opened.has(id)
 const failed=steps.filter(s=>s.bad).length,rest=labels.length-LABELS_SHOWN
 const count=steps.length+(steps.length===1?' step':' steps')+(failed?' · '+failed+' hit an error':'')
 return '<time>'+time(steps[steps.length-1].at)+'</time><button class=gist data-open="'+esc(id)+'" aria-expanded='+isOpen+'>'+mark(now[0]||{})+'<span>'+esc(labels.slice(0,LABELS_SHOWN).join(' · '))+(rest>0?' · '+rest+' more':'')+'</span><small>'+count+'</small></button>'+
 (isOpen?'<div class=acts>'+steps.map(s=>'<button class=what data-open="'+esc(s.id)+'" aria-expanded='+opened.has(s.id)+'>'+mark(s)+'<span>'+esc(s.label)+'</span></button>'+(opened.has(s.id)?'<div class=detail>'+detailHtml(s)+'</div>':'')).join('')+'</div>':'')+
 photos(steps.flatMap(s=>s.pictures||[]))
}
const MARK={completed:'✓',in_progress:'▸',pending:'○'}
function sideHtml(data){
 const plan=data.plan||[],recent=data.steps.flatMap(s=>s.pictures||[]).slice(-6).reverse(),done=plan.filter(p=>p.state==='completed').length
 return (plan.length?'<h3>Plan · '+done+' of '+plan.length+' done</h3><ol class=plan>'+plan.map(p=>'<li class='+(MARK[p.state]?p.state:'pending')+'><i>'+(MARK[p.state]||'○')+'</i>'+esc(p.text)+'</li>').join('')+'</ol>':'')+
  (recent.length?'<h3>Latest pictures</h3>'+photos(recent):'')
}
function promptText(a,steps){
 const last=steps[steps.length-1]
 if(a.status==='Done')return a.handed||'Clocked out'
 if(a.status==='Stopped')return 'Stopped before finishing'
 if(a.status==='Limit')return 'Stopped by the usage limit. Picks back up when Claude resumes.'
 if(a.status==='Error')return a.handed||'Stopped with an error'
 if(a.status==='Offline')return 'Lost the connection to '+placeOf(a.machine).name+'. Retrying…'
 if(a.status==='Watching')return 'Watching something in the background'
 if(a.status==='Idle')return 'Not working right now'
 if(a.status==='Lead')return 'Waiting for the crew to report back'
 if(a.status==='Waiting')return 'Waiting for your answer in Claude'
 if(a.status==='Quiet')return 'No activity for a while'
 return last?.waiting?last.label:'Thinking'
}
function dressScreen(){
 if(!sitting)return
 const {agent:a,group:g}=sitting,isLead=a.isLead&&g.kind!=='solo'
 $('who').textContent=a.nick
 $('role').textContent=[isLead?'Lead':a.lookout?'Lookout':a.phase&&!a.title.toLowerCase().startsWith(a.phase.toLowerCase())?a.phase:'',a.title,placeOf(a.machine).name,String(a.model||'').replace(/^claude-/,'')].filter(Boolean).join(' · ')
 $('mood').innerHTML=badge(a.status)
 $('led').className=tone(a.status)
 const brief=isLead?[['Goal',g.goal],['You asked',g.ask||(g.kind==='crew'?'':a.job)]]:g.kind==='solo'?[[a.fromYou?'You asked':'Job',a.job]]:[['Job',a.job||a.title],['For',g.goal]]
 const html=brief.filter(([,v])=>v).map(([k,v])=>'<div><b>'+k+'</b><p>'+clip(a.id+':'+k,v,2)+'</p></div>').join('')
 if($('brief').dataset.html!==html){$('brief').dataset.html=html;$('brief').innerHTML=html}
 fitClips($('brief'))
 portrait($('face'),a)
}
// Only touch the steps that changed, so opened text, scrolling and pictures stay put.
let screenData={steps:[]}
function showSteps(data){
 screenData=data
 const box=$('terminal'),{agent:a}=sitting
 if(!data.steps.length){
  const hint='<p class=hint>'+(data.loading?'Booting up…':data.missing?'This screen is no longer available.':'Nothing on the screen yet.')+'</p>'
  if(shownSteps!==hint){shownSteps=hint;box.innerHTML=hint}
 }else{
  if(shownSteps!=='steps'){shownSteps='steps';box.innerHTML=''}
  const old=new Map([...box.children].map(el=>[el.dataset.key,el]))
  toBlocks(data.steps).forEach((s,i)=>{
   const html=s.talk?talkHtml(s.talk):batchHtml(s),cls='step '+(s.talk?s.talk.kind:'tool'+(s.steps.some(x=>x.waiting)?' live':''))
   let el=old.get(s.id);old.delete(s.id)
   if(!el){el=document.createElement('div');el.dataset.key=s.id}
   if(el.source!==html){el.source=html;el.innerHTML=html}
   if(el.className!==cls)el.className=cls
   if(box.children[i]!==el)box.insertBefore(el,box.children[i]||null)
  })
  old.forEach(el=>el.remove());fitClips(box)
  if(following)box.scrollTop=box.scrollHeight
 }
 const side=sideHtml(data)
 if($('side').dataset.html!==side){$('side').dataset.html=side;$('side').innerHTML=side}
 $('side').hidden=!side
 const live=a.status==='Working'
 const line='<i>›</i> '+esc(promptText(a,data.steps))+(live?'<span class=cursor></span>':'')
 if($('prompt').innerHTML!==line)$('prompt').innerHTML=line
 $('prompt').className=tone(a.status)
}
async function pollScreen(){
 clearTimeout(timer)
 const mine=++polling,id=sitting?.agent.id
 if(!id)return
 try{
  const r=await fetch('/screen?id='+encodeURIComponent(id),{signal:AbortSignal.timeout(5000)})
  const data=await r.json()
  if(mine===polling&&sitting?.agent.id===id)showSteps({steps:[],...data})
 }catch{if(mine===polling)$('prompt').textContent='Lost the connection. Retrying…'}
 if(mine===polling&&$('station').open)timer=setTimeout(pollScreen,shownSteps.includes('Booting')?350:POLL_MS)
}
// The arrows visit everyone in the office, finished or not.
const seatsIn=group=>[group.lead,...group.workers].filter(Boolean)
function sit(agent,group){
 sitting={agent,group};seats=seatsIn(group)
 shownSteps='';following=true;$('jump').hidden=true
 dressScreen();showSteps({steps:[],loading:true})
 if(!$('station').open)$('station').showModal()
 fitClips($('brief'))
 $('terminal').focus({preventScroll:true})
 pollScreen()
}
// Called after each data refresh so an open screen follows its agent's status.
function refreshScreen(groups,machines){
 if(!sitting||!$('station').open)return
 const has=g=>[g.lead,...g.workers].find(a=>a?.id===sitting.agent.id)
 const group=[...groups.filter(g=>g.key===sitting.group.key),...groups].find(has),agent=group&&has(group)
 if(!agent){
  const online=machines.find(m=>m.machine===sitting.agent.machine)?.online
  sitting={...sitting,agent:{...sitting.agent,status:online?'Done':'Offline',handed:'Clocked out'}};dressScreen();return
 }
 sitting={agent,group};seats=seatsIn(group);dressScreen()
}
function move(by){
 const i=seats.findIndex(a=>a.id===sitting.agent.id)
 sit(seats[(i+by+seats.length)%seats.length],sitting.group)
}
$('brief').onclick=e=>{const b=e.target.closest('[data-more]');if(b)toggleClip(b,$('brief'))}
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);$('close').onclick=()=>$('station').close()
$('station').onclose=()=>{$('lightbox').hidden=true;sitting=null;polling++;render()}
$('station').onclick=e=>{if(e.target===$('station'))$('station').close()}
$('station').onkeydown=e=>{if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)}
$('terminal').onscroll=()=>{const b=$('terminal');following=b.scrollHeight-b.scrollTop-b.clientHeight<60;$('jump').hidden=following}
$('terminal').addEventListener('load',()=>{if(following)$('terminal').scrollTop=$('terminal').scrollHeight},true)
$('station').addEventListener('click',e=>{
 const more=e.target.closest('#terminal [data-more]'),photo=e.target.closest('[data-photo]'),row=e.target.closest('[data-open]')
 if(row){const key=row.dataset.open;opened.has(key)?opened.delete(key):opened.add(key);following=false;showSteps(screenData)}
 if(more){following=false;toggleClip(more,$('terminal'))}
 if(photo){$('lightbox').firstElementChild.src=photo.querySelector('img').src;$('lightbox').hidden=false}
})
$('lightbox').onclick=()=>{$('lightbox').hidden=true}
$('station').addEventListener('cancel',e=>{if(!$('lightbox').hidden){e.preventDefault();$('lightbox').hidden=true}})
$('jump').onclick=()=>{$('terminal').scrollTop=$('terminal').scrollHeight}
