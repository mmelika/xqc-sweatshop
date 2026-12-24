import json,os,sys,tempfile,time,unittest
from pathlib import Path
here=Path(__file__).resolve().parents[1]
code={}
exec(compile('\n'.join((here/f).read_text() for f in ('reader.py','swarms.py','screen.py')),'sweatshop','exec'),code)
def record(kind,content,at='2026-12-23T09:00:00Z',**extra):return json.dumps(dict(type=kind,timestamp=at,message=dict(content=content),**extra))+'\n'
say=lambda t:record('assistant',[dict(type='text',text=t)])
call=lambda name,**i:record('assistant',[dict(type='tool_use',id='t1',name=name,input=i)])
class Reader(unittest.TestCase):
    def file(self,*lines):
        d=Path(tempfile.mkdtemp());p=d/'x.jsonl';p.write_text(''.join(lines));return p
    def test_secrets_are_hidden(self):
        for s in ('password=hunter2secret','API_KEY: "abcd1234efgh"','Bearer abcdefghijklmnop','ghp_abcdefghijklmnopqrst','postgres://me:pa55word@host/db','"client_secret":"zzzz9999"','password="correct horse battery"','DB_PASSWORD="ab12;cd34ef"','POLY_PASSPHRASE=hunter2pass','x-api-key: abcd1234zz','Authorization: Basic YWJjZGVmZ2g6aWprbA==','mysql --password hunter2xyz','https://api.telegram.org/bot123456789:AAabcdefghijklmnopqrstuv/send','0x'+'ab12'*16):
            out=code['redact'](s)
            self.assertIn('[hidden]',out,s)
            for leaked in ('horse','cd34ef','YWJj','AAabc','ab12ab12','hunter2','abcd1234','abcdefghijkl','pa55word','zzzz9999'):self.assertNotIn(leaked,out)
    def test_last_ask_skips_nudges_and_picks_up_new_requests(self):
        p=self.file(record('user','find the leak in pricing'),say('ok'),record('user','continue'),record('user','i agree'),record('user','Something went wrong while you were working. Please continue from where you left off.'))
        self.assertEqual(code['last_ask'](p)['text'],'find the leak in pricing')
        with p.open('a') as f:f.write(record('user','now check the hedges'))
        self.assertEqual(code['last_ask'](p)['text'],'now check the hedges')
    def test_limit_clears_once_work_resumes(self):
        hit=record('assistant',[dict(type='text',text="You've hit your 5-hour limit")],isApiErrorMessage=True,error='rate_limit')
        self.assertEqual(code['pulse'](code['activity'](self.file(hit))),'Limit')
        self.assertEqual(code['pulse'](code['activity'](self.file(hit,record('user','continue')))),'Working')
        self.assertEqual(code['activity'](self.file(hit,record('user','continue')))['events'],[])
    def test_ordinary_replies_are_not_mistaken_for_failures(self):
        for text in ('Rate limiting is now added to the API.','API error handling is fixed.'):
            self.assertEqual(code['activity'](self.file(say(text)))['halt'],'')
    def test_parallel_command_still_running_counts_as_working(self):
        two=json.dumps(dict(type='assistant',message=dict(id='m',content=[dict(type='tool_use',id='a',name='Bash',input={}),dict(type='tool_use',id='b',name='Bash',input={})])))+'\n'
        back=lambda i:record('user',[dict(type='tool_result',tool_use_id=i,content='ok')])
        self.assertTrue(code['activity'](self.file(two,back('a')))['pending'])
        self.assertFalse(code['activity'](self.file(two,back('a'),back('b')))['pending'])
    def test_half_written_request_is_picked_up_later(self):
        new=record('user','now check the hedges');p=self.file(record('user','find the leak'))
        with p.open('a') as f:f.write(new[:40])
        self.assertEqual(code['last_ask'](p)['text'],'find the leak')
        with p.open('a') as f:f.write(new[40:])
        self.assertEqual(code['last_ask'](p)['text'],'now check the hedges')
    def test_unchanged_screen_is_not_read_again(self):
        ns=self.fresh(all=True);p=self.file(say('hi'));ns['locate']=lambda key:p
        self.assertIs(ns['screen']('k'),ns['screen']('k'))
    def test_long_command_still_counts_as_working(self):
        p=self.file(call('Bash',command='pytest'));old=time.time()-600;os.utime(p,(old,old))
        a=code['activity'](p);self.assertEqual((code['pulse'](a),a['events'][0]['note']),('Working','Running tests'))
        p=self.file(say('thinking'));os.utime(p,(old,old));self.assertEqual(code['pulse'](code['activity'](p)),'Quiet')
    def test_assignment_drops_the_shared_rulebook(self):
        jobs=code['assignments'](dict(a='Read only.\nTopic: prices',b='Read only.\nTopic: speed'))
        self.assertEqual(jobs,dict(a='Topic: prices',b='Topic: speed'))
    def test_assignment_names_the_items_when_only_the_data_differs(self):
        jobs=code['assignments'](dict(a='Rules\nCheck these.\n[{"title":"Leak in A"}]',b='Rules\nCheck these.\n[{"title":"Leak in B"}]',c='Rules\nWrite it.'))
        self.assertEqual(jobs,dict(a='1 item: Leak in A',b='1 item: Leak in B',c='Write it.'))
    def test_retried_worker_replaces_the_old_one(self):
        d=Path(tempfile.mkdtemp());rows=[dict(type='started',key='k',agentId='a1',label='x',phase='Hunt'),dict(type='started',key='k',agentId='a2',label='x',phase='Hunt'),dict(type='result',key='k',agentId='a2',result=dict(drafts=[1,2]))]
        (d/'journal.jsonl').write_text('\n'.join(map(json.dumps,rows)))
        out=code['journal_rows'](d,[]);self.assertEqual([(r['agentId'],r['state'],r['handed']) for r in out],[('a2','done','Handed in 2 drafts')])
    def test_screen_pairs_commands_with_output(self):
        p=self.file(call('Bash',command='ls'),record('user',[dict(type='tool_result',tool_use_id='t1',content='file.txt')]),call('Edit',file_path='/a/b.py',old_string='x',new_string='y'))
        code['locate']=lambda key:p
        run,edit=code['screen']('k')['steps']
        self.assertEqual((run['kind'],run['out'],run['waiting']),('run','file.txt',False));self.assertEqual((edit['kind'],edit['new']),('edit','y'))
    def test_reader_quits_when_the_viewer_goes_silent(self):
        import subprocess
        source='\n'.join((here/f).read_text() for f in ('reader.py','swarms.py','screen.py')).replace('ORPHAN_AFTER=60','ORPHAN_AFTER=1')+'\nmain()'
        child=subprocess.Popen([sys.executable,'-c',source],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,env=dict(os.environ,HOME=tempfile.mkdtemp()))
        try:self.assertEqual(child.wait(timeout=15),0)
        finally:child.kill();child.stdin.close()
    def test_says_what_a_command_really_does(self):
        say_=lambda c:code['plain']('Bash',dict(command=c))
        self.assertEqual(say_('sed -n 1,9p src/portfolio.py; grep -n x config.toml; git log --oneline'),'Searching portfolio.py, config.toml')
        self.assertEqual(say_('git push origin main'),'Saving work in git');self.assertEqual(say_('git log'),'Checking git history')
    def test_prefers_the_agents_own_words_for_a_command(self):
        self.assertEqual(code['plain']('Bash',dict(command='ls',description='List the reports')),'List the reports')
    def test_knows_a_timer_from_a_person(self):
        monitor=record('assistant',[dict(type='tool_use',id='m',name='Monitor',input=dict(description='Fills and cash'))])
        a=code['activity'](self.file(record('user','test the controls'),monitor,record('user','<task-notification>x</task-notification>'),say('ok')))
        self.assertEqual((a['asked'],a['background']),(False,'Fills and cash'))
        self.assertTrue(code['activity'](self.file(record('user','test the controls'),say('ok')))['asked'])
    def test_screen_shows_pictures_and_sends_each_once(self):
        ns=self.fresh(all=True);shot=dict(type='image',source=dict(type='base64',media_type='image/png',data='aGk='))
        p=self.file(call('mcp__Claude_Browser__browser_batch',actions=[dict(name='navigate',input=dict(url='http://x')),dict(name='computer',input=dict(action='screenshot'))]),record('user',[dict(type='tool_result',tool_use_id='t1',content=[shot])]))
        ns['locate']=lambda key:p
        s=ns['screen']('k')['steps'][0]
        self.assertEqual((s['pictures'],s['text']),(['t1-0'],'Opening http://x → Taking a screenshot'));self.assertEqual(len(ns['outbox']),1)
        ns['views'].clear();ns['screen']('k');self.assertEqual(len(ns['outbox']),1)
    def test_plan_follows_the_checklist(self):
        f=code['follow_plan'];plan=f([],'mcp__ccd_turn__update_plan',dict(items=[dict(content='a',status='in_progress'),dict(content='b',status='pending'),dict(content='c',status='pending')]))
        states=lambda q:[x['state'] for x in q]
        self.assertEqual(states(f(plan,'update_plan',dict(advance=True))),['completed','in_progress','pending'])
        self.assertEqual(states(f(plan,'update_plan',dict(done=[1,2],start=3))),['completed','completed','in_progress'])
        self.assertEqual(states(f(plan,'wrap_up',{})),['completed']*3)
    def test_messages_sent_mid_task_and_by_voice_count_as_yours(self):
        q=lambda text,kind:json.dumps(dict(type='attachment',timestamp='2026-12-24T01:00:00Z',attachment=dict(type='queued_command',prompt=text,origin=dict(kind=kind))))+'\n'
        p=self.file(record('user','old request here'),q('<system-reminder>x</system-reminder>\n\nSpoken on a voice call, by a caller who may not know of the latest messages above: show me photos','human'),q('<task-notification>y','task'))
        self.assertEqual(code['last_ask'](p)['text'],'show me photos')
    def test_screen_refuses_paths(self):
        self.assertIsNone(self.fresh()('../../etc/passwd'));self.assertIsNone(self.fresh()('a:b:c'))
    def fresh(self,all=False):
        ns={};exec(compile('\n'.join((here/f).read_text() for f in ('reader.py','swarms.py','screen.py')),'s','exec'),ns);return ns if all else ns['locate']
if __name__=='__main__':unittest.main()
