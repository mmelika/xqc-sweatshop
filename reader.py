# Read-only. Streams what Claude sessions are doing as JSON lines; runs locally and over SSH.
import json,os,re,select,sys,time
from datetime import datetime
from pathlib import Path
root=Path.home()/'.claude'
MAX_TOOL_WAIT=30*60      # a long test run can be silent this long and still be working
MAX_THINK_WAIT=3*60
MAX_SCREENS=4
ORPHAN_AFTER=60          # the viewer checks in every 10s; silence means that computer slept or left
NUDGE=re.compile(r"^(/loop\b.*|continue\b.{0,40}|keep going|go|go ahead|do it|(yes|yeah|yep|ok|okay|sure|i agree|agreed|i did it|it did|thanks|sounds good)[\s.,!]*|something went wrong while you were working.*|yes[.,]? continue.*)$",re.I|re.S)
WORDS=r'(?:pass(?:word|wd|phrase|code)?|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|credential|mnemonic|seed[_-]?phrase|authorization|cookie)'
SECRETS=[
    (re.compile(r'-----BEGIN[^-]*PRIVATE KEY-----.*?(-----END[^-]*-----|$)',re.S),'[hidden key]'),
    (re.compile(r'\b(Bearer|Basic)\s+[\w.\-+/=]{8,}',re.I),r'\1 [hidden]'),
    (re.compile(r'(sk-|gh[pousr]_|github_pat_|xox[abprs]-|AKIA|ASIA|AIza|eyJ)[\w.\-]{10,}'),'[hidden]'),
    (re.compile(r'/bot\d{6,}:[\w-]{20,}'),'/bot[hidden]'),
    (re.compile(r'\b(0x)?[0-9a-f]{64}\b',re.I),'[hidden]'),
    (re.compile(r'([\w-]*'+WORDS+r'[\w-]*\\?["\']?\s*[:=]\s*)(\\?["\'])(?!\[hidden).{3,}?\2',re.I),r'\1\2[hidden]\2'),
    (re.compile(r'([\w-]*'+WORDS+r'[\w-]*\\?["\']?\s*[:=]\s*)(?!\\?["\']|\[hidden|(?:Bearer|Basic)\b)[^\s"\',]{4,}',re.I),r'\1[hidden]'),
    (re.compile(r'(--?[\w-]*'+WORDS+r'\s+)(?!-)["\']?[^\s"\']{4,}["\']?',re.I),r'\1[hidden]'),
    (re.compile(r'(\w+://[^\s:/@]*:)[^\s@]+@'),r'\1[hidden]@'),
]
cache={}
asked={}
def read(p):
    try:return json.loads(p.read_bytes())
    except (ValueError,OSError):return {}
def redact(v):
    v=str(v or '')
    for pattern,hidden in SECRETS:v=pattern.sub(hidden,v)
    return v
def clean(v,size=420):
    return redact(' '.join(str(v or '')[:8000].split()))[:size]
def stamp(v):
    try:return datetime.fromisoformat(v.replace('Z','+00:00')).timestamp()
    except (ValueError,AttributeError,TypeError):return 0
def tail(p,size):
    with p.open('rb') as f:
        end=f.seek(0,2)
        f.seek(max(0,end-size))
        lines=f.readlines()
        return lines[1:] if end>size else lines
SPOKEN=re.compile(r'^\s*Spoken on a voice call, by a caller[^:]*:\s*')
def said(r):
    """What the person typed or said, or '' when the record is machinery."""
    if r.get('type')=='attachment':
        a=r.get('attachment') or {}
        if a.get('type')!='queued_command' or (a.get('origin') or {}).get('kind')!='human':return ''
        c=a.get('prompt')
    elif r.get('type')!='user' or any(r.get(k) for k in ('isMeta','isCompactSummary','toolUseResult','isSidechain','sourceToolAssistantUUID')):return ''
    else:c=(r.get('message') or {}).get('content','')
    if isinstance(c,list):
        if any(b.get('type')=='tool_result' for b in c if isinstance(b,dict)):return ''
        c=' '.join(b.get('text','') for b in c if isinstance(b,dict) and b.get('type')=='text')
    c=re.sub(r'<system-reminder>.*?</system-reminder>','',c,flags=re.S).strip() if isinstance(c,str) else ''
    c=SPOKEN.sub('',c)
    return '' if c.startswith(('<','[Request interrupted','This session is being continued','Base directory for this skill','Tool loaded.')) else c
def last_ask(p):
    """Latest real request, skipping 'continue' and automatic retries. Only scans what was added since last time."""
    old_end,found=asked.get(p,(0,None))
    with p.open('rb') as f:
        size=f.seek(0,2)
        back=min(size,1024*1024)
        f.seek(size-back)
        size=pos=size-back+f.read(back).rfind(b'\n')+1
        end=min(size,max(old_end if old_end<=size else 0,size-24*1024*1024))
        rest=b''
        while pos>end:
            step=min(pos-end,256*1024);pos-=step
            f.seek(pos)
            lines=(f.read(step)+rest).split(b'\n')
            rest=lines.pop(0) if pos>end else b''
            if len(rest)>512*1024:rest=b''
            for line in reversed(lines):
                if len(line)>512*1024 or (b'"user"' not in line[:4096] and b'queued_command' not in line[:4096]):continue
                try:r=json.loads(line)
                except ValueError:continue
                text=said(r)
                if text and not NUDGE.match(text):
                    asked[p]=(size,dict(at=r.get('timestamp'),text=clean(text,2000)))
                    return asked[p][1]
    asked[p]=(size,found)
    return found
TESTS=re.compile(r'\b(pytest|unittest|jest|vitest|playwright|(npm|pnpm|yarn)( run)? test)\b')
FILES=re.compile(r'[\w.-]+\.(?:py|js|jsx|ts|tsx|md|jsonl?|toml|ya?ml|css|html|sql|sh|txt|csv|log|sqlite|service)\b')
VERBS=[(TESTS,'Running tests',False),(re.compile(r'\bgit\s+(-C \S+ )?(commit|push|merge|rebase|add|checkout|switch)\b'),'Saving work in git',False),
    (re.compile(r'\b(curl|wget)\b'),'Calling a web address',False),(re.compile(r'\bssh\b'),'Working on a server',False),
    (re.compile(r'\b(python3?|node|npx|tsx?|bun)\b'),'Running a script',True),(re.compile(r'\b(grep|rg|ag)\b'),'Searching',True),
    (re.compile(r'\b(sed|cat|head|tail|less|jq|wc)\b'),'Reading',True),(re.compile(r'\bgit\b'),'Checking git history',False),(re.compile(r'\b(ls|find)\b'),'Looking through folders',False)]
def command_phrase(command):
    for pattern,text,names in VERBS:
        if not pattern.search(command):continue
        found=list(dict.fromkeys(f for f in FILES.findall(command) if not f.startswith('.')))[:2] if names else []
        if text=='Running a script':return text+(' on '+', '.join(found) if found else '')
        return text+(' '+', '.join(found) if found else ' files' if names else '')
    return 'Running a command'
AUTOMATIC=re.compile(r'^\s*(<task-notification|<command-|<scheduled|Another Claude session sent|<cross-session)')
def trigger(r):
    """'asked' if a person started this turn, 'auto' for a timer, monitor or another session, None for anything else."""
    c=(r.get('message') or {}).get('content')
    text=c if isinstance(c,str) else ' '.join(b.get('text','') for b in c or [] if isinstance(b,dict) and b.get('type')=='text')
    if AUTOMATIC.match(text):return 'auto'
    return 'asked' if said(r) else None
HANDS=dict(screenshot='Taking a screenshot',zoom='Looking closer',left_click='Clicking',type='Typing',key='Pressing keys',scroll='Scrolling',wait='Waiting for the page',hover='Pointing at something')
def plain(name,arg):
    """One tool call as a short plain phrase."""
    base=os.path.basename(str(arg.get('file_path') or arg.get('path') or arg.get('notebook_path') or ''))
    if arg.get('description') and name not in ('Workflow',):return arg['description']
    if name=='Bash':
        return str(arg.get('description') or '').strip() or command_phrase(str(arg.get('command') or ''))
    short=name.split('__')[-1]
    if short=='browser_batch':return 'Checking a page in the browser'
    if short=='computer':return HANDS.get(arg.get('action'),'Using the browser')
    if short in ('navigate','preview_start') and arg.get('url'):return 'Opening '+re.sub(r'^https?://','',str(arg['url']))
    if short in ('javascript_tool','read_page','get_page_text','find','read_console_messages','resize_window'):return 'Checking a page in the browser'
    if short=='SendUserFile':return 'Sending you files'
    if short=='wrap_up':return 'Wrapping up'
    if short=='ToolSearch':return 'Picking tools'
    if short in ('SendMessage','send_message'):return 'Messaging another session'
    if short=='Skill':return 'Following the '+str(arg.get('skill') or '')+' playbook'
    if name=='Read':return 'Reading '+(base or 'a file')
    if name in ('Edit','MultiEdit','NotebookEdit'):return 'Editing '+(base or 'a file')
    if name=='Write':return 'Writing '+(base or 'a file')
    if name in ('Grep','Glob'):return 'Searching for '+str(arg.get('pattern') or 'files')
    if name=='WebSearch':return 'Searching the web for '+str(arg.get('query') or '')
    if name=='WebFetch':return 'Reading '+str(arg.get('url') or 'a web page')
    if name=='StructuredOutput':return 'Handing in the results'
    if name=='Workflow':return 'Sending out a swarm'
    if name in ('Agent','Task'):return 'Sending out a helper'
    if name in ('TodoWrite','TaskUpdate','TaskCreate') or 'update_plan' in name:return 'Updating the plan'
    return 'Using '+name.split('__')[-1].replace('_',' ')
def parts(r):
    c=(r.get('message') or {}).get('content')
    if isinstance(c,str):return [dict(type='text',text=c)]
    return [b for b in c or [] if isinstance(b,dict)]
def activity(p):
    out=dict(events=[],model='',changed=0,pending=False,halt='',asked=True,background='')
    if not p:return out
    try:
        st=p.stat()
        if p in cache and cache[p][0]==st.st_mtime_ns:return cache[p][1]
        out['changed']=int(st.st_mtime*1000)
        if 'subagents' not in p.parts:out['ask']=last_ask(p)
        moved_on=False;returned=set();newest=None;started=None
        # Some records are huge internal snapshots, so look further back when they fill the first read.
        recent=tail(p,384*1024)
        if st.st_size>384*1024 and sum(b'"type":"assistant"' in l[:3000] for l in recent)<4:recent=tail(p,3*1024*1024)
        for line in reversed(recent):
            try:r=json.loads(line)
            except ValueError:continue
            kind=r.get('type')
            if kind in ('user','api-request') and not out['events'] and not r.get('isMeta'):moved_on=True
            if kind=='user' and not started:started=trigger(r)
            if kind=='user':returned.update(b.get('tool_use_id') for b in parts(r) if b.get('type')=='tool_result')
            if kind!='assistant':continue
            message=(r.get('message') or {}).get('id') or r.get('uuid')
            if newest is None:newest=message
            if (r.get('message') or {}).get('model')=='<synthetic>' and not r.get('isApiErrorMessage'):continue
            if r.get('isApiErrorMessage') and moved_on:continue        # old news once work has resumed
            if not out['model'] and '<' not in str((r.get('message') or {}).get('model')):out['model']=(r.get('message') or {}).get('model') or ''
            for part in reversed(parts(r)):
                if part.get('type')=='text' and str(part.get('text')).strip():
                    text=clean(part['text']);event=dict(kind='say',note=text)
                    if not out['events'] and not moved_on:
                        if r.get('isApiErrorMessage'):out['halt']='limit' if r.get('error')=='rate_limit' else 'error'
                elif part.get('type')=='tool_use':
                    arg=part.get('input') or {}
                    if not out['background'] and (part.get('name')=='Monitor' or arg.get('run_in_background')):out['background']=clean(arg.get('description'),160)
                    event=dict(kind='do',note=clean(plain(part.get('name','a tool'),part.get('input') or {}),160))
                    if message==newest and part.get('id') not in returned:out['pending']=True
                else:continue
                if len(out['events'])<8:out['events'].append(dict(event,at=r.get('timestamp')))
        out['asked']=started!='auto'
        if len(cache)>600:cache.clear()
        cache[p]=(st.st_mtime_ns,out)
    except OSError:pass
    return out
def pulse(a):
    """Working, Quiet, Limit or Error, judged from the transcript itself."""
    if a['halt']:return a['halt'].capitalize()
    age=time.time()-a['changed']/1000
    return 'Working' if age<(MAX_TOOL_WAIT if a['pending'] else MAX_THINK_WAIT) else 'Quiet'
def snapshot():
    live={}
    for p in (root/'sessions').glob('*.json'):
        s=read(p)
        try:os.kill(int(s['pid']),0)
        except (KeyError,OSError,ValueError):continue
        live[s['sessionId']]=s
    files={p.stem:p for p in root.glob('projects/*/*.jsonl')}
    items=[]
    for id,s in live.items():
        a=activity(files.get(id))
        status={'busy':'Working','active':'Working','running':'Working','idle':'Idle','waiting':'Waiting','permission':'Waiting','shell':'Watching'}.get(s.get('status'),'Idle')
        if a['halt']:status=a['halt'].capitalize()
        elif status=='Working':status=pulse(a)
        items.append(dict(a,id=id,status=status,name=clean(s.get('name')) or 'Claude '+id[:6],project=os.path.basename(s.get('cwd') or ''),folder=clean(s.get('cwd'),300)))
    now=time.time()
    for p in root.glob('projects/*/*/subagents/agent-*.jsonl'):
        try:age=now-p.stat().st_mtime
        except OSError:continue
        parent=p.parents[1].name
        if age>MAX_TOOL_WAIT or parent not in live:continue
        m=read(p.with_suffix('.meta.json'))
        a=activity(p)
        items.append(dict(a,id=p.stem,parent=parent,status='Done' if m.get('finished') else pulse(a),name=clean(m.get('description')) or 'Helper'))
    return items
def main():
    os.nice(19)
    watching=[];buffer=b'';next_scan=0;shown={};heard=time.time()
    while time.time()-heard<ORPHAN_AFTER:
        now=time.time()
        if now>=next_scan:
            items=snapshot()
            print(json.dumps(dict(list=items,runs=changes(items))),flush=True)
            next_scan=time.time()+4
        for key in watching:
            data=office(key) if key.startswith('office:') else screen(key)
            while outbox:print(json.dumps(dict(picture=outbox.pop(0))),flush=True)
            if data is not shown.get(key):
                print(json.dumps(dict(screen=data)),flush=True);shown[key]=data
        if '--once' in sys.argv:break
        ready,_,_=select.select([0],[],[],2 if watching else max(.1,next_scan-time.time()))
        if ready:
            chunk=os.read(0,4096)
            if not chunk:break        # viewer closed, so stop too
            buffer+=chunk;heard=time.time()
            *lines,buffer=buffer.split(b'\n')
            for line in lines:
                watching=line.decode('utf8','replace').split()[:MAX_SCREENS]
                shown={k:v for k,v in shown.items() if k in watching}
