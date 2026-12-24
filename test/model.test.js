const test=require('node:test'),assert=require('node:assert/strict')
const {build,pastOffice,nameAll,projectOf,swarmStatus,words}=require('../model.js')
const NOW=Date.parse('2026-12-23T09:40:00Z')
const session=(over={})=>({id:'s1',name:'arcade-watch',project:'Arcade',status:'Idle',events:[],ask:{text:'test the controls'},...over})
const worker=(id,status,phase='Hunt')=>({id,name:'hunt:'+id,phase,status,job:'YOUR TOPIC: '+id,events:[]})
const run=(over={})=>({id:'wf_1',session:'s1',name:'bug-hunt',goal:'Check the jump animation',ask:'send a swarm',phases:['Hunt','Refute'],final:false,start:NOW-6e5,workers:[],...over})
const world=(list,runs=[],opts={})=>build({Mac:{at:NOW,list,runs}},{now:NOW,...opts})

test('a swarm shows its lead, goal, request and phases, with active workers first',()=>{
 const {groups}=world([session()],[run({workers:[worker('a','Done'),worker('b','Limit'),worker('c','Working')]})])
 assert.equal(groups.length,1)
 const [g]=groups
 assert.deepEqual([g.room,g.goal,g.ask,g.status],['Arcade','Check the jump animation','send a swarm','Working'])
 assert.equal(g.lead.status,'Lead')
 assert.deepEqual(g.workers.map(w=>w.status),['Working','Limit','Done'])
 assert.equal(g.workers[0].job,'c')
 assert.deepEqual(g.phases.map(p=>[p.title,p.done,p.working,p.state]),[['Hunt',1,1,'now'],['Refute',0,0,'later']])
})
test('two swarms from one lead stay on separate floors',()=>{
 const {groups}=world([session()],[run({workers:[worker('a','Working')]}),run({id:'wf_2',workers:[worker('b','Working')]})])
 assert.deepEqual(groups.map(g=>g.key),['Mac:wf_1','Mac:wf_2'])
})
test('a swarm is only blocked when nobody in it is still working',()=>{
 assert.equal(swarmStatus([worker('a','Limit'),worker('b','Working')]),'Working')
 assert.equal(swarmStatus([worker('a','Limit'),worker('b','Done')]),'Limit')
 assert.equal(swarmStatus([worker('a','Error'),worker('b','Done')]),'Error')
})
test('finished swarms go to the archive with their real score, never the floor',()=>{
 const {groups,archive}=world([session()],[run({final:true,ok:5,total:16,outcome:'completed',end:NOW-6e4})])
 assert.equal(groups.length,0)
 assert.deepEqual([archive[0].ok,archive[0].total,archive[0].leadName],[5,16,'arcade-watch'])
})
test('work nobody is doing stays off the floor',()=>{
 for(const status of ['Idle','Quiet','Limit','Error'])assert.equal(world([session({status})]).groups.length,0,status)
 const old={...worker('a','Quiet'),changed:NOW-36e5}
 assert.equal(world([session()],[run({start:NOW-72e5,workers:[old]})]).groups.length,0)
})
test('a swarm stopped by the limit stays visible until it resumes',()=>{
 const stopped={...worker('a','Limit'),changed:NOW-36e5}
 assert.equal(world([session()],[run({start:NOW-72e5,workers:[stopped]})]).groups[0].status,'Limit')
})
test('an old request is not shown as the current job',()=>{
 const job=over=>world([session({status:'Working',...over})]).groups[0].workers[0]
 assert.equal(job({}).job,'test the controls')
 assert.equal(job({asked:false}).job,'')
 assert.equal(job({status:'Watching',background:'Fills and cash'}).job,'Fills and cash')
})
test('date ranges keep their dash',()=>{assert.equal(words('claims Nov 22-30'),'Claims Nov 22-30');assert.equal(words('bug-hunt'),'Bug hunt')})
test('a session with a background monitor is watching, not idle',()=>{
 assert.equal(world([session({status:'Watching'})]).groups[0].status,'Watching')
})
test('a swarm with no workers yet is starting',()=>{
 assert.equal(world([session()],[run()]).groups[0].status,'Starting')
})
test('a machine that stopped reporting is offline, not frozen on screen',()=>{
 const r=build({Mac:{at:NOW-60000,list:[session({status:'Working'})],runs:[]}},{now:NOW})
 assert.equal(r.groups.length,0);assert.equal(r.machines[0].online,false)
})
test('names stay with an agent and are never shared',()=>{
 const people=Array.from({length:150},(_,i)=>({id:'a'+i}))
 const saved=nameAll(people,{},NOW),before=people.map(p=>p.nick)
 assert.equal(new Set(before).size,150)
 nameAll(people,saved,NOW+1000);assert.deepEqual(people.map(p=>p.nick),before)
})
test('sessions land in the right office',()=>{
 assert.equal(projectOf({project:'AI',name:'Overlays MCP server setup'}),'AI')
 assert.equal(projectOf({project:'scratch-2026',name:'hello'}),'Other')
})

test('each session gets its own area, and the watch is marked as the lookout',()=>{
 const {groups}=world([session({id:'a',name:'arcade-watch',status:'Watching',background:'Fills'}),session({id:'b',name:'Arcade Worker',status:'Working'})])
 assert.deepEqual(groups.map(g=>[g.name,g.workers.length,g.workers[0].lookout]).sort(),[['Arcade Worker',1,false],['arcade-watch',1,true]])
})

test('an old office brings back everyone who worked there',()=>{
 const entry={room:'Arcade',machine:'Arcade',leadName:'Arcade Worker'}
 const old=pastOffice(entry,run({final:true,start:NOW-9e6,end:NOW-6e6,outcome:'killed',unstarted:8,workers:[worker('a','Done'),worker('b','Stopped')]}),{now:NOW})
 assert.equal(old.workers.length,2);assert.ok(old.workers.every(w=>w.nick));assert.equal(old.counts,'1 never finished · 1 done · 8 never started');assert.equal(old.status,'Cut')
 assert.ok(old.phases.every(p=>p.state!=='now'))
})

test('a quiet open session is known to its project but never counted as working',()=>{
 const {groups,resting}=world([session({status:'Idle',changed:NOW-6e5})])
 assert.equal(groups.length,0);assert.equal(resting.length,1)
 assert.equal(world([session({status:'Idle',changed:NOW-864e5})]).resting.length,0)
})
test('a Mac copy of a project lands in that project whatever its folder is called',()=>{
 assert.equal(projectOf({project:'fix-jump',folder:'/workspace/Arcade/.claude/worktrees/fix-jump',name:'jump'}),'Arcade')
})
