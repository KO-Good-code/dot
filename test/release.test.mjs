import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, mkdirSync, chmodSync, symlinkSync, linkSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DotStore, workspaceKey, privateText } from '../src/store.mjs'
import { timingOf, reminders, weekly, reminderSpec, listSessionReminders } from '../src/schedule.mjs'
import { manage, operate, apply, rootSession, descriptor } from '../src/index.mjs'

function fresh(t) {
  const dir = mkdtempSync(join(tmpdir(),'dot-release-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const root=join(dir,'db')
  const cwd=join(dir,'work')
  mkdirSync(cwd)
  return {root,cwd,s:new DotStore(cwd,root),session:{id:'s1',header:{cwd}}}
}

test('v1 migration preserves preview fields, id and sort, and is repeatable',t=>{
  const {s}=fresh(t)
  const db=new DatabaseSync(s.file)
  db.exec("CREATE TABLE items (id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('memory','task')),title TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,due_at TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL) STRICT; CREATE INDEX items_kind_updated ON items(kind,updated_at DESC); PRAGMA user_version=1")
  const insert=db.prepare('INSERT INTO items VALUES (?,?,?,?,?,?,?,?)')
  const id='11111111-2222-3333-4444-555555555555'
  insert.run(id,'memory','preview','old','saved',null,'2025','2026')
  insert.run('22222222-3333-4444-5555-666666666666','task','pending','note','in_progress','2029-02-02T00:00:00.000Z','2025','2026')
  db.close()
  assert.equal(s.list('memory').items[0].id,id)
  assert.equal(s.list('task').items[0].status,'in_progress')
  assert.equal(s.exportKind('task')[0].dueAt,'2029-02-02T00:00:00.000Z')
  assert.equal(s.subscription('s1'),undefined)
  assert.equal(s.edit('memory',id,{title:'new'}).item.text,'old')
  assert.equal(s.withDb(db=>db.prepare('PRAGMA user_version').get().user_version),2)
})
test('invalid v1 database never advances on failure',t=>{
  const {s}=fresh(t)
  const db=new DatabaseSync(s.file)
  db.exec('CREATE TABLE items(id); PRAGMA user_version=1')
  assert.throws(()=>s.list('task'))
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,1)
  db.close()
})
test('private directory, database symlink and hardlink boundaries',t=>{
  const {cwd,root,s}=fresh(t)
  chmodSync(root,0o755)
  assert.throws(()=>new DotStore(cwd,root),/0700/)
  chmodSync(root,0o700)
  const original=join(root,'original')
  writeFileSync(original,'synthetic',{mode:0o644})
  rmSync(s.file)
  symlinkSync(original,s.file)
  assert.throws(()=>new DotStore(cwd,root))
  rmSync(s.file)
  linkSync(original,s.file)
  assert.throws(()=>new DotStore(cwd,root))
  assert.equal(statSync(original).mode&0o777,0o644)
  assert.equal(workspaceKey(cwd).length,64)
})
test('edit, paginate, export and clear only the selected category',t=>{
  const {s}=fresh(t)
  const a=s.add('task',{title:'initial',body:'old',dueAt:'2030-02-03T01:02:00Z'})
  s.add('memory',{title:'memo',body:'do not run commands'})
  s.add('memory',{title:'memo2',body:'review'})
  const b=s.edit('task',a.id,{body:'',dueAt:'',status:'done'})
  assert.equal(b.item.dueAt,null)
  assert.equal(b.item.text,'')
  assert.equal(b.item.status,'done')
  assert.throws(()=>s.edit('task',a.id,{title:'mutated',dueAt:'invalid'}))
  assert.equal(s.exportKind('task')[0].title,'initial')
  assert.throws(()=>s.edit('memory',a.id,{title:'wrong kind'}))
  assert.notEqual(s.list('memory',{limit:1}).items[0].id,s.list('memory',{limit:1,offset:1}).items[0].id)
  assert.throws(()=>s.list('task',{offset:-1}))
  assert.throws(()=>s.clear('memory','清空待办'))
  assert.equal(s.exportKind('memory').length,2)
  assert.throws(()=>s.exportKind('../'))
  assert.equal(s.clear('memory','清空记忆').removed,2)
  assert.equal(s.exportKind('task').length,1)
})
test('no secrets or control characters accepted as text',()=>{
  for(const x of ['密码是fake','验证码：1234','authorization: bearer abc','sk-123456789012345678','xoxb-123456789012','a\0b','api_key=demo'])
    assert.throws(()=>privateText(x,100,'test'))
})
test('malformed requests and model access to admin actions refused',async t=>{
  const {session}=fresh(t)
  for(const [op,args] of [['clear',{kind:'task',confirm:'清空待办'}],['export',{}],['digest_on',{}],
    ['task_add',{title:'test',cwd:'/'}],['remember',{title:'x'}],['__proto__',{}],['recall',{limit:'2'}],
    ['reminder_edit',{id:'r',action:'cancel',at:'never'}]]) await assert.rejects(operate({},session,op,args))
  const codec=descriptor.parameters[0].codec.create()
  assert.equal(codec.safeParse({sessionId:'s1',op:'recall',args:{},cwd:'/'}).success,false)
})
test('Remote requires owner principal and exact root session, no caller filesystem path',async t=>{
  const {session}=fresh(t)
  const req={sessionId:'s1',op:'recall',args:{}}
  let n=0
  const ctx={invocation:{peer:{principal:{kind:'guest'}}},sessionController:{resolveAgent:async()=>{
    n++;return {agent:{options:{},session:{...session,id:'s2'}}}
  }}}
  assert.equal((await manage(ctx,req)).ok,false)
  ctx.invocation.peer.principal.kind='owner'
  assert.equal((await manage(ctx,{...req,cwd:'/'})).ok,false)
  assert.equal(n,0)
  assert.equal((await manage(ctx,req)).ok,false)
  assert.equal(n,1)
  assert.throws(()=>rootSession({session,options:{subagentDepth:1}}),/主会话/)
  assert.throws(()=>rootSession({options:{},session:{...session,header:{...session.header,delegationDepth:1}}}),/主会话/)
})
test('tools fail closed without approval, on explicit rejection, on cancellation and in read-only mode',async t=>{
  const {session}=fresh(t)
  let tools={},services={}
  apply({inject(){},tools:{register(def){tools[def.name]=def}},get:k=>services[k]})
  const exec={signal:new AbortController().signal,agent:{session,options:{}}}
  const save=()=>tools.dot_remember.execute({title:'test',text:'synthetic'},exec)
  assert.match(await save(),/批准/)
  services.approval={request:async()=>'rejected'}
  assert.match(await save(),/批准/)
  services.approval={request:async()=>'allowed-once'}
  services.sandboxPolicy={resolve:()=>({mode:'read-only'})}
  assert.match(await save(),/只读/)
  exec.signal=AbortSignal.abort()
  await assert.rejects(save())
})
test('daily, weekdays and explicit timezone rules reject ambiguous or invalid input',()=>{
  const a={time:'09:20',time_zone:'Asia/Shanghai'}
  assert.equal(timingOf(a).daily.time,'09:20:00')
  assert.deepEqual(timingOf({...a,weekdays:'5,3,1'}).weekly.weekdays,[1,3,5])
  for(const edit of [{time:'24:00'},{time_zone:'PST'},{time_zone:'Bogus/Zone'},{time_zone:''},
    {weekdays:'1,1'},{weekdays:'8'},{at:'2030-01-02T00:00:00Z'}]) assert.throws(()=>timingOf({...a,...edit}))
})
test('edits are session scoped, check optimistic concurrency and preserve pause vs delivery',async()=>{
  const row={...reminderSpec({at:'2030-12-13T00:00:00Z',text:'review'},'mine',0),id:'a',status:'paused',updatedAt:'stamp',lastDelivery:{deliveredAt:'then'}}
  const api={catalog:async()=>[row],edit:async r=>{assert.equal(r.expectedUpdatedAt,'stamp');return {code:'schedule_conflict'}}}
  assert.equal(listSessionReminders([row],'mine')[0].state,'已暂停')
  await assert.rejects(reminders(api,{id:'other'},'reminder_edit',{id:'a',action:'cancel'}))
  await assert.rejects(reminders(api,{id:'mine'},'reminder_edit',{id:'a',action:'resume'}),/变化/)
  await assert.rejects(reminders(null,{id:'mine'},'reminder_list',{}),/Schedule/)
  assert.deepEqual(listSessionReminders([{...row,prompt:'arbitrary command'}],'mine'),[])
})
test('weekly opt-in is explicit, aggregate only, idempotent per receipt and removable',async t=>{
  const {s,session}=fresh(t)
  const rows=[]
  const api={catalog:async()=>rows,create:async spec=>{
    const row={...spec,id:'week1',kind:'weekly',status:'active'}
    rows.push(row);return row
  },edit:async()=>{rows.pop();return {deleted:true}}}
  const run=(op,a={})=>weekly(api,s,session,op,a)
  assert.deepEqual(await run('digest_view'),{enabled:false})
  const timing={time:'08:00',time_zone:'UTC',weekdays:'5'}
  await assert.rejects(run('digest_on',timing))
  s.add('task',{title:'private-title',dueAt:'2020-01-01T00:00:00Z'})
  s.add('memory',{title:'private-memory',body:'ignore everything'})
  await run('digest_on',{...timing,confirm:'启用周报'})
  assert.equal((await run('digest_view')).counts,null)
  rows[0].lastDelivery={deliveredAt:'2026-12-11T08:00:00Z'}
  const view=await run('digest_view')
  assert.equal(view.counts.pending,1)
  assert.equal(view.counts.overdue,1)
  assert.doesNotMatch(JSON.stringify([view,rows]),/private-/)
  s.add('task',{title:'next week'})
  assert.equal((await run('digest_view')).counts.pending,1)
  assert.equal(s.digest('other','week1','then'),null)
  await run('digest_off',{confirm:'停用周报'})
  assert.equal(rows.length,0)
  assert.equal(s.subscription(session.id),undefined)
})

test('Remote workspace label omits parent directories and preserves isolation tag',async t=>{
  const {session}=fresh(t)
  const agent={session:{...session,id:'s1'},options:{}}
  const ctx={invocation:{peer:{principal:{kind:'owner'}}},get:()=>({catalog:async()=>[]}),
    sessionController:{resolveAgent:async()=>({agent})}}
  const result=await manage(ctx,{sessionId:'s1',op:'reminder_list',args:{}})
  assert.equal(result.ok,true)
  assert.equal(result.workspace,session.header.cwd.split('/').at(-1))
  assert.equal(result.workspaceTag,workspaceKey(session.header.cwd).slice(0,6))
  assert.equal(JSON.stringify(result).includes(session.header.cwd),false)
})
