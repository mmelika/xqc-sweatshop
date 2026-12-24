# One agent's computer screen: its recent messages, commands, edits and output, in order.
STEPS=60
MAX_READ=(8 if sys.platform=='darwin' else 2)*1024*1024        # go easy on the server
MAX_PICTURES=12
MAX_PICTURE=2*1024*1024
views={}
plans={}
outbox=[]        # pictures waiting to be sent, each once
posted=set()
def locate(key):
    if not re.fullmatch(r'[\w-]+(:[\w-]+)?',key):return None
    if ':' in key:
        run,agent=key.split(':')
        return next(root.glob('projects/*/*/subagents/workflows/%s/agent-%s.jsonl'%(run,agent)),None)
    if key.startswith('agent-'):return next(root.glob('projects/*/*/subagents/%s.jsonl'%key),None)
    return next(root.glob('projects/*/%s.jsonl'%key),None)
def crop(v,lines,size):
    rows=redact(str(v or '')[:40000]).strip('\n').splitlines()
    text='\n'.join(r[:1500] for r in rows[:lines])[:size]
    more=len(rows)-lines
    return text+('\n… %d more lines'%more if more>0 else '')
def output(part):
    c=part.get('content')
    if isinstance(c,list):c='\n'.join(b.get('text','') if b.get('type')=='text' and not str(b.get('text')).startswith('[Image: source') else '' for b in c if isinstance(b,dict))
    return crop(re.sub(r'\n*Tab Context:.*?(?=\n\n\S|\Z)','',str(c or ''),flags=re.S),30,2000)
def pictures(blocks,name):
    """Queue pictures for the viewer and return their names."""
    ids=[]
    for n,b in enumerate(b for b in blocks if isinstance(b,dict) and b.get('type')=='image'):
        source=b.get('source') or {};data=source.get('data') or ''
        if source.get('type')!='base64' or not data or len(data)>MAX_PICTURE:continue
        pid=re.sub(r'[^\w-]','','%s-%d'%(name,n));ids.append((pid,source.get('media_type'),data))
    return ids
def browser_steps(actions):
    out=[]
    for a in actions or []:
        i=a.get('input') or {};name=str(a.get('name','')).split('__')[-1]
        out.append(HANDS.get(i.get('action'),'Use the browser') if name=='computer' else 'Opening '+str(i.get('url')) if name=='navigate' else 'Changing the window size' if name=='resize_window' else 'Checking for errors' if name=='read_console_messages' else 'Testing the page')
    return ' → '.join(k for n,k in enumerate(out) if not n or out[n-1]!=k)
def readable(v,depth=0):
    """Turn a worker's structured answer into plain lines."""
    pad='  '*depth
    if isinstance(v,dict):
        return '\n'.join(pad+'**%s:** '%str(k).replace('_',' ').capitalize()+(str(x) if not isinstance(x,(dict,list)) else '\n'+readable(x,depth+1)) for k,x in v.items() if x not in ('',None,[],{}))
    if isinstance(v,list):return ('\n\n' if v and isinstance(v[0],dict) else '\n').join(readable(x,depth) if isinstance(x,(dict,list)) else pad+'• '+str(x) for x in v)
    return pad+str(v)
def step(part,at):
    name=part.get('name','');arg=part.get('input') or {}
    base=dict(at=at,id=part.get('id'),label=clean(plain(name,arg),200))
    path=str(arg.get('file_path') or arg.get('path') or '')
    if name=='StructuredOutput':return dict(base,kind='result',label=handed_in(arg),text=crop(readable(arg),400,30000))
    if name=='Bash':return dict(base,kind='run',text=crop(arg.get('command'),40,2500))
    if name in ('Edit','MultiEdit'):
        edits=arg.get('edits') or [arg]
        return dict(base,kind='edit',path=path,old=crop(edits[0].get('old_string'),20,1200),new=crop(edits[0].get('new_string'),30,2000))
    if name=='Write':return dict(base,kind='edit',path=path,old='',new=crop(arg.get('content'),30,2000))
    if name.endswith('browser_batch'):return dict(base,kind='browser',text=clean(browser_steps(arg.get('actions')),400))
    return dict(base,kind='browser' if 'Browser' in name or 'chrome' in name else 'tool',text=clean(path))
def follow_plan(plan,name,arg):
    """Apply one checklist update to the plan so far."""
    short=name.split('__')[-1]
    if short=='TodoWrite':return [dict(text=clean(t.get('content'),200),state=t.get('status')) for t in arg.get('todos') or [] if isinstance(t,dict)]
    if short=='wrap_up':return [dict(p,state='completed') for p in plan]
    if short!='update_plan':return plan
    if isinstance(arg.get('items'),list):return [dict(text=clean(t.get('content'),200),state=t.get('status')) for t in arg['items'] if isinstance(t,dict)]
    now=next((n for n,p in enumerate(plan) if p['state']=='in_progress'),-1)
    done={int(n)-1 for n in arg.get('done') or []};start=arg.get('start')
    if arg.get('advance'):
        done.add(now)
        start=start or next((n+1 for n,p in enumerate(plan) if p['state']=='pending' and n not in done),None)
    return [dict(p,state='completed' if n in done else 'in_progress' if start==n+1 else p['state']) for n,p in enumerate(plan)]
def screen(key):
    old=views.get(key)
    p=old[0] if old else locate(key)
    if not p:return dict(key=key,steps=[],missing=True)
    steps=[];size=512*1024
    try:
        st=p.stat()
        if old and old[1]==st.st_mtime_ns:return old[2]        # nothing new, so read nothing
        while True:
            results={};steps=[];plan=plans.get(key,[]);shots={}
            for line in tail(p,size):
                if b'"api-request' in line[:200]:continue
                try:r=json.loads(line)
                except ValueError:continue
                at=r.get('timestamp')
                if r.get('type')=='assistant':
                    for b in parts(r):
                        if b.get('type')=='text' and str(b.get('text')).strip():steps.append(dict(at=at,id='%s-%d'%(r.get('uuid'),len(steps)),kind='say',text=crop(b['text'],60,5000)))
                        elif b.get('type')=='tool_use':
                            name=b.get('name','');planned=follow_plan(plan,name,b.get('input') or {})
                            if planned is not plan:plan=planned
                            if name.split('__')[-1] not in ('update_plan','TodoWrite','wrap_up'):steps.append(step(b,at))
                    continue
                if r.get('type')=='user':
                    for b in parts(r):
                        if b.get('type')!='tool_result':continue
                        tid=b.get('tool_use_id');found=pictures(b.get('content') if isinstance(b.get('content'),list) else [],tid)
                        results[tid]=dict(out=output(b),bad=bool(b.get('is_error')),done=True,pictures=[f[0] for f in found]);shots.update((f[0],f) for f in found)
                text=said(r)
                if text and not text.startswith('[Workflow harness') and 'subagents' not in p.parts:
                    found=pictures(parts(r),r.get('uuid'));shots.update((f[0],f) for f in found)
                    steps.append(dict(at=at or (r.get('attachment') or {}).get('timestamp'),id=str(r.get('uuid')),kind='ask',text=crop(text,30,3000),pictures=[f[0] for f in found]))
            if len(steps)>=12 or size>=MAX_READ or size>=st.st_size:break
            size*=4
        steps=[dict(s,**results.get(s['id'],{}),waiting=s['kind'] not in ('say','ask') and s['id'] not in results) for s in steps[-STEPS:]]
        recent=[pid for s in steps for pid in s.get('pictures') or []][-MAX_PICTURES:]
        for pid in recent:
            if pid not in posted:posted.add(pid);outbox.append(dict(id=pid,type=shots[pid][1],data=shots[pid][2]))
        steps=[dict(s,pictures=[q for q in s.get('pictures') or [] if q in recent]) for s in steps]
        plans[key]=plan
        data=dict(key=key,steps=steps,plan=plan,changed=int(st.st_mtime*1000))
        if len(views)>12:views.clear()
        views[key]=(p,st.st_mtime_ns,data)
        return data
    except OSError:return dict(key=key,steps=[],missing=True)
