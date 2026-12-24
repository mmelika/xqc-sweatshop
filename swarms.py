# Swarm runs: goal, what the person asked for, phases, and each worker's assignment.
ENDED=('killed','completed','failed','cancelled','error')
OPEN_FOR=12*3600        # an unfinished run untouched this long is abandoned
ARCHIVE_FOR=3*86400
sent={}
intros={}
def intro(p):
    """How a worker was briefed: the person's request, its own task, and when it started."""
    if p in intros:return intros[p]
    out=dict(ask='',task='',at=0)
    try:
        with p.open(errors='replace') as f:
            for n,line in enumerate(f):
                if n>60:break
                try:r=json.loads(line)
                except ValueError:continue
                out['at']=out['at'] or stamp(r.get('timestamp'))
                if r.get('type')=='assistant':break
                if r.get('type')!='user':continue
                for b in parts(r):
                    text=b.get('text') or ''
                    if text.startswith('[Workflow harness') and 'user request]' in text[:60]:out['ask']=text.split('this request wins:',1)[-1].strip()
                    elif text.startswith('[Workflow harness'):out['task']=text.split('task text follows:',1)[-1]
                    elif text and not text.startswith('<') and not out['task']:out['task']=text
    except OSError:return out
    if out['task']:intros[p]=out
    return out
def assignments(tasks):
    """Workers share a long rulebook. Prefer the lines only this worker got, then the lines its phase got."""
    lined={k:[l.strip(' -') for l in t.splitlines() if l.strip()] for k,t in tasks.items() if t}
    seen={}
    for lines in lined.values():
        for l in set(lines):seen[l]=seen.get(l,0)+1
    jobs={}
    for k,lines in lined.items():
        readable=[l for l in lines if l[:1] not in '{[`']
        own=[l for l in readable if seen[l]==1]
        phase=[l for l in readable if seen[l]<len(lined)] or readable
        titles=[t for l in lines if l[:1] in '{[' and seen[l]==1 for t in re.findall(r'"title":\s*"((?:\\.|[^"\\])+)"',l)]
        if own:jobs[k]=clean(' '.join(own),1200)
        elif titles:jobs[k]=clean('%d item%s: %s'%(len(titles),'s' if len(titles)!=1 else '','; '.join(titles)),1200)
        else:jobs[k]=clean(' '.join(phase),1200)
    return jobs
def script_facts(folder,run):
    script=next((folder/'workflows'/'scripts').glob('*'+run+'.js'),None)
    if not script:return dict(name='',goal='',phases=[])
    with script.open(errors='replace') as f:head=f.read(8192)
    goal=re.search(r'''description\s*:\s*(['"`])((?:\\.|(?!\1).)+)\1''',head)
    block=re.search(r'phases\s*:\s*\[(.*?)\]',head,re.S)
    return dict(name=script.stem.split('-'+run)[0],goal=re.sub(r'\\(.)',r'\1',goal[2]) if goal else '',
        phases=[m[1] for m in re.findall(r'''title\s*:\s*(['"`])(.+?)\1''',block[1])] if block else [])
def handed_in(result):
    """Say how much came back, not what it says: findings stay with the lead until asked for."""
    if isinstance(result,dict):
        for k,v in result.items():
            if isinstance(v,list):return 'Handed in %d %s'%(len(v),k.replace('_',' ') if len(v)!=1 else k.rstrip('s'))
    return 'Handed in the results'
def journal_rows(path,rows):
    byid={r.get('agentId'):dict(r) for r in rows if r.get('agentId')}
    latest={}
    try:
        with (path/'journal.jsonl').open('rb') as f:
            for line in f:
                try:x=json.loads(line)
                except ValueError:continue
                aid=x.get('agentId')
                if not aid:continue
                if x.get('type')=='started':
                    old=latest.get(x.get('key'))
                    if old and old!=aid:byid.pop(old,None)      # retried after a failure or a limit
                    latest[x.get('key')]=aid
                    byid.setdefault(aid,dict(agentId=aid,label=x.get('label'),phaseTitle=x.get('phase')))
                elif x.get('type') in ('result','error') and aid in byid:
                    byid[aid]['state']='done' if x['type']=='result' else 'error'
                    byid[aid]['handed']=handed_in(x.get('result')) if x['type']=='result' else clean(x.get('error') or 'Stopped with an error')
    except OSError:pass
    return list(byid.values())
def newest(path):
    return max((p.stat().st_mtime for p in path.glob('*.jsonl')),default=0) if path.is_dir() else 0
def finished(info):
    rows=[x for x in info.get('workflowProgress',[]) if x.get('type')=='workflow_agent']
    ok=sum(x.get('state') in ('done','completed') for x in rows)
    start=info.get('startTime') or 0
    return dict(ok=ok,total=len(rows),end=start+(info.get('durationMs') or 0),start=start)
def run_data(item,folder,run,info,final,full=False):
    session=item['id'];path=folder/'subagents'/'workflows'/run
    facts=script_facts(folder,run)
    base=dict(id=run,session=session,final=final,name=clean(info.get('workflowName') or facts['name'] or run),
        goal=clean(info.get('summary') or facts['goal']),phases=[clean(q.get('title')) for q in info.get('phases',[])] or facts['phases'],outcome=info.get('status') if final else '')
    if final and not full:return dict(base,**finished(info),workers=[])
    rows=[x for x in info.get('workflowProgress',[]) if x.get('type')=='workflow_agent']
    rows=journal_rows(path,rows)
    unstarted=sum(not x.get('agentId') for x in info.get('workflowProgress',[]) if x.get('type')=='workflow_agent') if final else 0
    rows=[x for x in rows if re.fullmatch(r'[\w-]+',str(x.get('agentId') or ''))]
    briefs={x['agentId']:intro(path/('agent-'+x['agentId']+'.jsonl')) for x in rows}
    jobs=assignments({k:b['task'] for k,b in briefs.items()})
    workers=[]
    for x in rows:
        aid=x['agentId'];a=activity(path/('agent-'+aid+'.jsonl'))
        state=x.get('state')
        status='Done' if state in ('done','completed') else 'Error' if state in ('error','failed') else 'Stopped' if final else 'Queued' if not a['changed'] else pulse(a)
        workers.append(dict(id=aid,name=clean(x.get('label') or 'Worker'),phase=clean(x.get('phaseTitle')),status=status,job=jobs.get(aid,''),
            events=a['events'],changed=a['changed'],model=a['model'],started=int(briefs[aid]['at']*1000),handed=x.get('handed') or ''))
    starts=[w['started'] for w in workers if w['started']]
    start=min(starts,default=0) or int(newest(path)*1000)
    ask=next((b['ask'] for b in briefs.values() if b['ask']),'')
    if not ask or NUDGE.match(ask):
        latest=item.get('ask') or {}
        ask=latest.get('text','') if stamp(latest.get('at'))*1000<=start else ''
    return dict(base,**(finished(info) if final else dict(start=start)),unstarted=unstarted,ask=clean(ask,2000),workers=workers)
offices={}
def office(key):
    """Everyone who worked on one finished run, read only when somebody walks into its old office."""
    if key in offices:return offices[key]
    run=key.split(':',1)[1]
    saved=next(root.glob('projects/*/*/workflows/%s.json'%run),None) if re.fullmatch(r'wf_[\w-]+',run) else None
    if not saved:return dict(key=key,missing=True)
    folder=saved.parent.parent
    offices[key]=dict(key=key,run=run_data(dict(id=folder.name),folder,run,read(saved),True,full=True))
    if len(offices)>6:offices.pop(next(iter(offices)))
    return offices[key]
def changes(items):
    updates=[]
    for item in items:
        if item.get('parent'):continue
        for folder in root.glob('projects/*/'+item['id']):
            archive=folder/'workflows';live=folder/'subagents'/'workflows'
            for run in sorted({p.stem for p in archive.glob('wf_*.json')}|{p.name for p in live.glob('wf_*') if p.is_dir()}):
                try:
                    p=archive/(run+'.json')
                    saved=p.stat().st_mtime if p.exists() else 0
                    if saved and sent.get(run)==saved and time.time()-saved>600:continue
                    touched=newest(live/run)
                    reopened=saved and touched>saved+20
                    if saved and sent.get(run)==saved and not reopened:continue
                    age=time.time()-max(saved,touched)
                    if age>ARCHIVE_FOR:continue
                    info=read(p) if saved else {}
                    final=info.get('status') in ENDED and not reopened
                    if not final and age>OPEN_FOR:continue
                    data=run_data(item,folder,run,info,final)
                    if final:sent[run]=saved
                    updates.append(data)
                except (ValueError,TypeError,OSError,KeyError,AttributeError):continue
    return updates
