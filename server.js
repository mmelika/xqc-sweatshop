const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process')
const PORT=Number(process.env.SWEATSHOP_PORT)||7791
const HOSTS={Mac:null}
const SILENT_MS=30000,RETRY_MS=15000,WATCH_MS=12000,KEEP_MS=3*24*3600*1000,CHECK_IN_MS=10000,MAX_SCREENS=4
const source=Buffer.from(['reader.py','swarms.py','screen.py'].map(f=>fs.readFileSync(path.join(__dirname,f),'utf8')).join('\n')+'\nmain()\n')
// Load the reader from the pipe, then keep the pipe open so a desk can be asked for its screen.
const boot=`import os\nb=b""\nwhile len(b)<${source.length}:\n c=os.read(0,${source.length}-len(b))\n if not c:raise SystemExit\n b+=c\nexec(compile(b,"sweatshop","exec"))`
const MAX_KEPT_PICTURES=80,PICTURE_TYPES=['image/jpeg','image/png','image/gif','image/webp']
const machines={},links={},pictures=new Map()
// Sessions renamed in the Claude app keep their old name on the server, so names.json holds the ones to show.
function chosenNames(){
 try{return JSON.parse(fs.readFileSync(path.join(__dirname,'names.json'),'utf8'))}
 catch(e){if(e.code!=='ENOENT')console.error('names.json:',e.message);return {}}
}
function connect(name){
 const host=HOSTS[name]
 const child=host?spawn('ssh',['-T','-oBatchMode=yes','-oConnectTimeout=20','-oServerAliveInterval=8','-oServerAliveCountMax=2',host,`python3 -c '${boot}'`]):spawn('python3',['-c',boot])
 const link=links[name]={child,screens:new Map(),asked:new Map()},runs=new Map()
 let buffer='',error='',heard=Date.now()
 const checkIn=setInterval(()=>tellReader(link),CHECK_IN_MS)
 const timer=setInterval(()=>{
  if(Date.now()-heard>SILENT_MS)child.kill()
  const left=[...link.asked].filter(([,at])=>Date.now()-at>WATCH_MS)
  for(const [key] of left){link.asked.delete(key);link.screens.delete(key)}
  if(left.length)tellReader(link)
 },3000)
 child.stdin.on('error',()=>{})
 child.stdin.write(source)
 child.on('error',e=>{error=e.message})
 child.stderr.on('data',b=>{error=(error+b).slice(-2048)})
 child.stdout.setEncoding('utf8').on('data',chunk=>{
  buffer+=chunk
  const lines=buffer.split('\n');buffer=lines.pop()
  for(const line of lines){
   let data
   try{data=JSON.parse(line)}catch{continue}
   heard=Date.now()
   if(data.picture){
    if(PICTURE_TYPES.includes(data.picture.type))pictures.set(data.picture.id,{type:data.picture.type,bytes:Buffer.from(data.picture.data,'base64')})
    if(pictures.size>MAX_KEPT_PICTURES)pictures.delete(pictures.keys().next().value)
    continue
   }
   if(data.screen){if(link.asked.has(data.screen.key))link.screens.set(data.screen.key,data.screen);continue}
   if(!Array.isArray(data.list))continue
   for(const run of data.runs||[])runs.set(run.id,run)
   for(const [id,run] of runs)if(run.final&&heard-run.end>KEEP_MS)runs.delete(id)
   const present=new Set(data.list.map(a=>a.id)),chosen=chosenNames()
   machines[name]={at:heard,list:data.list.map(a=>chosen[a.id]?{...a,name:chosen[a.id]}:a),runs:[...runs.values()].filter(r=>present.has(r.session))}
  }
 })
 child.on('close',()=>{
  clearInterval(timer);clearInterval(checkIn)
  if(error)console.error(name,error.trim().split('\n').pop())
  machines[name]={error:'Disconnected'}
  setTimeout(()=>connect(name),RETRY_MS)
 })
}
// Tell the reader which screens are open. Each browser tab can sit at a different desk.
function tellReader(link){link.child.stdin.write([...link.asked.keys()].slice(-MAX_SCREENS).join(' ')+'\n')}
function screen(id){
 const [name,...rest]=id.split(':'),key=rest.join(':'),link=links[name]
 if(!link||!/^[\w-]+(:[\w-]+)?$/.test(key))return null
 const known=link.asked.has(key)
 link.asked.set(key,Date.now())
 if(!known)tellReader(link)
 return link.screens.get(key)||{key,steps:[],loading:true}
}
const demo=process.argv.includes('--demo')?require('./demo'):null
if(!demo)
for(const name in HOSTS){machines[name]={};connect(name)}
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{for(const l of Object.values(links))l.child.kill();process.exit()})
const files={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/scene.js':['scene.js','text/javascript'],'/model.js':['model.js','text/javascript'],'/lobby.js':['lobby.js','text/javascript'],'/screen.js':['screen.js','text/javascript'],'/ui.js':['ui.js','text/javascript']}
http.createServer((req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
 if(req.headers.host!=='127.0.0.1:'+PORT||req.headers['sec-fetch-site']==='cross-site'||req.method!=='GET'){res.writeHead(403);return res.end()}
 const url=URL.parse(req.url,'http://127.0.0.1')
 if(!url){res.writeHead(400);return res.end()}
 const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
 try{
  if(url.pathname==='/agents')return json(demo?demo.snapshot():machines)
  if(url.pathname==='/screen'){
   const data=(demo?demo.screen:screen)(url.searchParams.get('id')||'')
   if(!data)res.statusCode=404
   return json(data||{})
  }
  if(url.pathname==='/picture'){
   const found=pictures.get(url.searchParams.get('id'))
   if(!found){res.writeHead(404);return res.end()}
   res.setHeader('Cache-Control','private, max-age=86400, immutable');res.setHeader('Content-Type',found.type)
   return res.end(found.bytes)
  }
  if(!files[url.pathname]){res.writeHead(404);return res.end()}
  const [file,type]=files[url.pathname]
  res.setHeader('Content-Type',type+'; charset=utf-8')
  res.end(fs.readFileSync(path.join(__dirname,file)))
 }catch(e){console.error(e.message);res.writeHead(500);res.end()}
}).listen(PORT,'127.0.0.1')
