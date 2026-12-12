// Test-only DSH plugin. Copied outside the package into a private disposable profile.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'

export const name = 'dot-test-only'
export const inject = ['tools','sessionController','agents','sessions','approval','schedule','typert']
const path = f => fileURLToPath(new URL('./'+f,import.meta.url))
const mark = f => writeFileSync(path(f), 'ok')
const future = sec => new Date(Date.now()+sec*1000).toISOString().replace(/\.\d{3}Z$/,'Z')
async function until(fn, n = 100) {
  for (let i=0;i<n;i++){const v=await fn(); if(v)return v; await wait(250)}
  throw Error('timed out: '+fn)
}
export function apply(ctx) {
  if (!existsSync(path('synthetic-only')) || !process.env.DSH_HOME?.includes('dot-smoke.')) throw Error('Isolated test required')
  // Consent is scoped to this probe's own unique call IDs, never ordinary user calls.
  const answers=new Map()
  ctx.on('approval/request',async (req,next)=>answers.get(req.callId) ?? next(),{prepend:true})
  async function test(){
    assert.ok(ctx.get('dotAssistant'))
    assert.ok(ctx.typert.local.get('dotAssistant/manage'))
    const catalog=()=>ctx.schedule.catalog()
    if(existsSync(path('restart.json'))){
      const expected=JSON.parse(readFileSync(path('restart.json'),'utf8'))
      const row=await until(async()=> (await catalog()).find(t=>t.id===expected.id&&t.lastDelivery))
      assert.equal(row.target.sessionId,expected.sessionId)
      assert.equal(row.status,'ended')
      assert.ok(Date.parse(row.lastDelivery.deliveredAt)>=Date.parse(expected.at))
      const restored=await ctx.sessionController.resolveAgent(expected.sessionId)
      assert.ok(restored.agent)
      console.log('DOT_RESTART_PASS',expected.at,row.lastDelivery.deliveredAt)
      return
    }
    const make=async folder=>{
      const {sessionId}=await ctx.sessionController.create({cwd:path(folder),agentPreset:'standard'})
      return ctx.agents.get(sessionId)
    }
    const first=await make('workA'), second=await make('workA'), other=await make('workB')
    const client=await make('workA')
    const turns=new Map()
    async function invoke(op,args={},agent=first,allow=true,expected=true){
      const name='dot_'+op, id='dot-test-'+randomUUID()
      assert.ok(ctx.tools.get(name,agent),name+' not registered')
      const turn=(turns.get(agent)||0)+1
      turns.set(agent,turn)
      agent.session.append('turn/start',{turn})
      if(allow !== null) answers.set(id,allow?'allowed-once':'rejected')
      try {
        const result=(await ctx.tools.execute({agent,signal:AbortSignal.timeout(20000),
          calls:[{type:'tool-call',id,name,arguments:JSON.stringify(args)}]})).results[0].result
        assert.equal(result.isError,false,JSON.stringify(result))
        const res=JSON.parse(result.value)
        assert.equal(res.ok,expected,name+' '+JSON.stringify(res))
        return res
      } finally{
        answers.delete(id)
        agent.session.append('turn/end',{turn,reason:{kind:'completed'}})
        await ctx.sessions.flush(agent.session)
      }
    }
    if(existsSync(path('preview.json'))){
      const {memo,task,version}=JSON.parse(readFileSync(path('preview.json'),'utf8'))
      assert.equal((await invoke('recall')).items[0].id,memo.id)
      const migrated=(await invoke('task_list')).items[0]
      assert.equal(migrated.id,task.id)
      assert.equal(migrated.status,'in_progress')
      await invoke('forget',{id:memo.id})
      await invoke('task_delete',{id:task.id})
      console.log('DOT_UPGRADE_PASS',version,'-> 1.0.1 memory ID and task status')
    }
    await invoke('remember',{title:'Denied',text:'do not write'},first,false,false)
    assert.equal((await invoke('recall')).items.length,0)
    const memory=await invoke('remember',{title:'dot-shared',text:'周三发布'})
    assert.equal((await invoke('recall',{query:'周三'},second)).items[0].id,memory.item.id)
    assert.equal((await invoke('recall',{},other)).items.length,0)
    await invoke('memory_update',{id:memory.item.id,text:'错误'},other,true,false)
    await invoke('memory_update',{id:memory.item.id,text:'工具写入的测试记忆'})
    const expendable=await invoke('remember',{title:'仅供删除',text:'测试'})
    assert.ok((await invoke('forget',{id:expendable.item.id})).removed)
    const task=(await invoke('task_add',{title:'dot-pending'})).item
    await invoke('task_update',{id:task.id,status:'in_progress',note:'测试说明'})
    assert.equal((await invoke('task_list',{},second)).items[0].text,'测试说明')
    const spare=(await invoke('task_add',{title:'spare'})).item
    await invoke('task_update',{id:spare.id,status:'done'})
    assert.ok((await invoke('task_delete',{id:spare.id})).removed)
    const daily=await invoke('remind_repeat',{time:'11:00',time_zone:'Asia/Shanghai',text:'按时休息'})
    assert.equal(daily.kind,'daily')
    const id=daily.id
    await invoke('reminder_edit',{id,action:'pause'},other,true,false)
    assert.equal((await invoke('reminder_list',{},second)).items.length,0)
    assert.equal((await invoke('reminder_edit',{id,action:'pause'})).status,'paused')
    assert.equal((await invoke('reminder_edit',{id,action:'resume'})).status,'active')
    const edited=await invoke('reminder_edit',{id,action:'reschedule',time:'09:30',time_zone:'UTC',weekdays:'1,3,5'})
    assert.deepEqual(edited.weekdays,[1,3,5])
    assert.equal((await invoke('reminder_edit',{id,action:'cancel'})).deleted,true)
    const recurring=await invoke('remind_repeat',{time:future(6).slice(11,19),time_zone:'UTC',text:'dot-repeat'})
    const live=await invoke('remind_at',{at:future(5),text:'dot-live'})
    assert.equal((await invoke('reminder_list')).items[0].state,'等待投递')
    const receipt=await until(async()=> (await catalog()).find(t=>t.id===live.id&&t.lastDelivery))
    assert.equal(receipt.status,'ended')
    const repeatReceipt=await until(async()=> (await catalog()).find(t=>t.id===recurring.id&&t.lastDelivery))
    assert.equal(repeatReceipt.status,'active')
    assert.equal(Date.parse(repeatReceipt.scheduledAt)-Date.parse(recurring.scheduledAt),86400000)
    await invoke('reminder_edit',{id:recurring.id,action:'cancel'})
    console.log('DOT_RECURRING_PASS',repeatReceipt.lastDelivery.deliveredAt,repeatReceipt.scheduledAt)
    assert.equal((await invoke('task_list',{},second)).items[0].status,'in_progress')
    await ctx.sessionController.rename({sessionId:client.session.id,title:'dot-browser-test'})
    client.session.append('turn/start',{turn:1})
    client.session.append('turn/end',{turn:1,reason:{kind:'completed'}})
    await ctx.sessions.flush(client.session)
    console.log('DOT_TEST tools, approvals, isolation, daily/weekly edits, delivery',receipt.lastDelivery.deliveredAt)
    mark('ready')
    if(existsSync(path('browser'))){
      await until(()=>existsSync(path('ask-owner')),600)
      turns.set(client,1)
      await invoke('remember',{title:'拒绝写入',text:'synthetic'},client,null,false)
      const approved=await invoke('recall',{},client,null)
      assert.equal(approved.items.length,1)
      mark('approval-pass')
      console.log('DOT_APPROVAL_PASS browser denied write and approved read')
      await until(()=>existsSync(path('ui-readback')),600)
      assert.equal((await invoke('recall',{query:'dot-shared'},second)).items[0].text,'面板写回的测试记忆')
      assert.equal((await invoke('task_list',{status:'done'},second)).items[0].id,task.id)
      assert.equal((await catalog()).find(t=>t.target.sessionId===client.session.id&&t.title==='dot · UI-repeat').status,'paused')
      mark('readback-pass')
      await until(()=>existsSync(path('weekly-request')),600)
      const sub=(await catalog()).find(t=>t.target.sessionId===client.session.id&&t.title==='dot · 每周待办摘要')
      assert.equal(sub.kind,'weekly')
      assert.equal(sub.prompt.includes('dot-pending'),false)
      await ctx.schedule.run({id:sub.id})
      await until(async()=> (await catalog()).find(t=>t.id===sub.id&&t.lastDelivery))
      mark('weekly-receipt')
      await until(()=>existsSync(path('ui-pass')),600)
      assert.equal((await catalog()).some(t=>t.id===sub.id),false)
      assert.equal((await invoke('recall',{},second)).items.length,0)
    }
    const at=future(8)
    const restart=await invoke('remind_at',{text:'dot-restart',at},other)
    assert.equal((await catalog()).find(t=>t.id===restart.id).lastDelivery,undefined)
    writeFileSync(path('restart.json'),JSON.stringify({id:restart.id,sessionId:other.session.id,at}))
    console.log('DOT_STOP_BEFORE_DUE',at)
  }
  setTimeout(()=>test().catch(e=>console.error('DOT_FAILED',e)),1600)
}
