const { createElement: h, useState, useEffect, useRef, useSyncExternalStore, Fragment } = require('react')
const { createPortal } = require('react-dom')
const row = (...children) => h('div',{className:'row'},...children)
const grow = () => h('span',{className:'grow'})
const hint = message => h('p',{className:'muted'},message)
const btn = (label,onClick,className='',props={}) => h('button',{type:'button',onClick,className,...props},label)
const submit = label => h('button',{type:'submit',className:'primary'},label)
const field = (label,name,defaultValue='',props={}) => h('label',null,label,h('input',{name,defaultValue,...props}))
const select = (label,name,options,value,change) => h('label',null,label,
  h('select',{name,defaultValue:value,onChange:change},Object.entries(options).map(([v,s])=>h('option',{key:v,value:v},s))))
const form = (fn,...children) => h('form',{onSubmit:e=>{e.preventDefault();fn(Object.fromEntries(new FormData(e.currentTarget)))}},...children)
const clock=browserClock()
const iso=s=>s?.replace(/\.000Z$/,'Z')||''

function makeView(en){
const t=(zh,english)=>en?english:zh
const labels=en?{memory:'Memory',task:'Tasks',reminder:'Reminders',digest:'Weekly'}:{memory:'记忆',task:'待办',reminder:'提醒',digest:'周报'}
const add=en?{memory:'Add memory',task:'Add task',reminder:'Add reminder'}:{memory:'新增记忆',task:'新增待办',reminder:'新增提醒'}
const statuses=en?{open:'Open',in_progress:'In progress',done:'Done',cancelled:'Cancelled'}:{open:'待处理',in_progress:'进行中',done:'已完成',cancelled:'已取消'}
const weekdays=en?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['周一','周二','周三','周四','周五','周六','周日']
const describe=item=>item.kind==='weekly'?item.weekdays.map(n=>weekdays[n-1]).join(en?', ':'、')+' · '+item.time.slice(0,8)+' '+item.timeZone
  :item.kind==='daily'?t('每日 ','Daily ')+item.time.slice(0,8)+' '+item.timeZone:t('一次','Once')
const state=item=>!en?item.state:item.status==='paused'?'Paused':item.status==='ended'?(item.lastDeliveredAt?'Delivered':'Ended without receipt'):'Scheduled'
const date=instant=>new Date(instant).toLocaleString(en?'en-US':'zh-CN',{hour12:false,timeZoneName:'short'})
const closeLabel=t('关闭','Close')
const personal=t('dot 个人助手','dot assistant')
function errorText(message){
  if(!en)return message
  const messages=[
    [/凭据/,'This looks like a credential. Remove it before saving.'],
    [/确认文字/,'Confirmation did not match. Nothing was cleared.'],
    [/将来/,'Choose a time in the future.'],
    [/时区/,'Check the time and select a valid IANA time zone.'],
    [/暂停|状态/,'This action is unavailable in the current state. Refresh and try again.'],
    [/Schedule/,'The Host does not have Schedule enabled.'],
    [/变化|不存在|没有这条/,'The record changed or is unavailable. Refresh to check.'],
    [/所有者|主会话/,'Open a main session as the Host owner.'],
    [/工作区|目录/,'Check that your workspace is accessible and private.'],
    [/为空|文字|超长/,'Check for empty or overlong fields.']
  ]
  return messages.find(([re])=>re.test(message))?.[1]||'Could not confirm the result. Refresh before retrying.'
}

function WallField({task,instant}){
  const [wall,change]=useState(()=>instant?clock.local(instant):task?'':clock.local(Date.now()+600000))
  const candidates=wall?clock.choices(wall):[]
  const invalid=wall&&candidates.length===0
  const overlap=candidates.length>1
  const previous=candidates.some(x=>x.value===iso(instant))?iso(instant):''
  const name=task?'due_at':'at'
  return h('div',null,
    h('label',null,task?t('截止日期与时间 · 可选','Due date and time · optional'):t('提醒日期与时间','Reminder date and time'),
      h('input',{type:'datetime-local',step:1,required:!task,name:'wall',min:'1970-01-01T00:00',
        value:wall,onChange:e=>change(e.target.value)})),
    row(h('small',null,t('浏览器时区 · ','Browser time zone · ')+clock.zone+(candidates.length===1?' · '+candidates[0].offset:'')),
      grow(),task?btn(t('清除截止时间','No due date'),()=>change('')):btn(t('10 分钟后','In 10 minutes'),()=>change(clock.local(Date.now()+600000)))),
    invalid&&h('p',{role:'alert'},t('这个当地时间不存在，请选择其他时间。','This local time does not exist. Choose another time.')),
    overlap?h('label',{key:wall},t('该时间出现两次，请选择','This time occurs twice. Choose one'),
      h('select',{name,required:true,defaultValue:previous},
        h('option',{value:''},t('请选择时差','Select an offset')),
        ...candidates.map((v,i)=>h('option',{key:v.value,value:v.value},(i?t('第二次','Later'):t('第一次','Earlier'))+' · '+v.offset)))):
      h('input',{type:'hidden',name,value:candidates[0]?.value||''}))
}

function Calendar({mode,item,weeklyReport=false}){
  const [days,setDays]=useState(item.weekdays||[1,2,3,4,5])
  const [zone,setZone]=useState(item.timeZone||clock.zone||'UTC')
  const zones=[...new Set([clock.zone,'UTC',item.timeZone,'Asia/Shanghai',...(Intl.supportedValuesOf?.('timeZone')||[])].filter(Boolean))]
  return h('div',null,
    field(t('当地时间','Local time'),'time',item.time?.slice(0,8)||'09:00',{required:true,type:'time',step:1}),
    h('label',null,t('重复规则时区','Schedule time zone'),
      h('input',{name:'time_zone',required:true,list:'dot-zones',value:zone,onChange:e=>setZone(e.target.value)}),
      h('datalist',{id:'dot-zones'},zones.map(v=>h('option',{key:v,value:v})))),
    hint(t('默认使用浏览器时区。跨夏令时，缺失的时刻跳过，重复的时刻取较早一次。','Defaults to your browser zone. DST gaps are skipped. Repeated times use the earlier occurrence.')),
    weeklyReport?select(t('每周','Every'),'weekdays',Object.fromEntries(weekdays.map((d,i)=>[i+1,d])),'1'):
      mode==='weekly'&&h('fieldset',{className:'days'},h('legend',null,t('选择重复日','Repeat on')),
        row(...weekdays.map((name,i)=>btn(name,()=>setDays(d=>d.includes(i+1)?d.filter(n=>n!==i+1):[...d,i+1].sort()),'',{key:i,'aria-pressed':days.includes(i+1)}))),
        row(btn(t('工作日','Weekdays'),()=>setDays([1,2,3,4,5])),btn(t('周末','Weekend'),()=>setDays([6,7]))),
        h('input',{type:'hidden',name:'weekdays',value:days.join(',')})))
}

function Editor({kind,item,save,cancel}){
  const [mode,setMode]=useState(['weekly','daily'].includes(item.kind)?item.kind:'at')
  const [warning,warn]=useState('')
  const task=kind==='task', reminder=kind==='reminder', editing=!!item.id
  const action=editing?(reminder?t('改期并启用','Reschedule and enable'):t('保存修改','Save changes')):
    task?t('添加待办','Add task'):reminder?t('安排提醒','Schedule reminder'):t('确认保存记忆','Save memory')
  function send(values){
    warn('')
    if ('wall' in values){
      if(values.wall && !values.at && !values.due_at)return warn(t('请选择有效的当地时间。','Choose a valid local time.'))
      if(Intl.DateTimeFormat().resolvedOptions().timeZone!==clock.zone)return warn(t('时区已变化，请刷新页面。','The time zone changed. Reload the page.'))
      delete values.wall
    }
    if(reminder){
      if(mode==='weekly'&&!values.weekdays)return warn(t('请至少选择一天。','Select at least one day.'))
      if(editing)save('reminder_edit',{id:item.id,action:'reschedule',...values})
      else save(mode==='at'?'remind_at':'remind_repeat',values)
    }else if(editing)save(task?'task_update':'memory_update',{id:item.id,...values})
    else{
      for(const key of ['note','due_at'])if(!values[key])delete values[key]
      save(task?'task_add':'remember',values)
    }
  }
  return h('section',null,h('h3',null,editing?t('编辑'+labels[kind],'Edit'):add[kind]),
    form(send,
      reminder?field(t('提醒内容','Reminder text'),'text',item.title?.slice(6),{required:true,maxLength:60}):
        field(t('标题','Title'),'title',item.title,{required:true,maxLength:100}),
      reminder?select(t('重复','Repeat'),'',{at:t('一次','Once'),daily:t('每天','Daily'),weekly:t('每周','Weekly')},mode,e=>{setMode(e.target.value);warn('')}):
        h('label',null,task?t('备注','Notes'):t('记忆内容','Memory text'),h('textarea',{name:task?'note':'text',defaultValue:item.text,required:!task,maxLength:task?600:1200})),
      reminder&&(mode==='at'?h(WallField,{instant:item.scheduledAt}):h(Calendar,{mode,item})),
      task&&h(WallField,{task:true,instant:item.dueAt}),
      task&&editing&&select(t('状态','Status'),'status',statuses,item.status),
      hint(reminder?t('仅向本会话投递文字。宿主关闭时不能准时送达。','Delivered to this session only. The Host must run for timely delivery.'):
        task?t('截止时间只用于排序，不创建提醒。','Due dates only affect sorting. They do not create reminders.'):
        t('仅保存在当前工作区。请勿填写密码、密钥或验证码。','Saved to this workspace only. Never enter credentials.')),
      warning&&h('p',{role:'alert'},warning),
      row(submit(action),btn(t('返回','Back'),cancel))))
}

function Digest({data,save}){
  const sub=data.item, counts=data.counts
  return h('section',null,h('h3',null,t('每周待办摘要','Weekly task counts')),
    hint(t('默认关闭。启用后，DSH 每周在此会话投递固定提示。每次回执后仅统计当前工作区待办数量，结果留在此页。','Off by default. A weekly notice is delivered to this session. Only local task counts are calculated on receipt and displayed here.')),
    sub&&h('p',null,describe(sub)+' · '+state(sub)),
    counts&&h('div',null,row(...(en?['Pending','Overdue','Done, updated within 7 days']:['待处理及进行中','其中已逾期','近 7 天更新且已完成']).map((k,i)=>
      h('span',{key:k},h('span',{className:'num'},[counts.pending,counts.overdue,counts.doneUpdated][i]),k))),
      hint(t('统计时间 ','Generated ')+date(counts.generatedAt))),
    data.stale&&hint(t('原生计划已变化，请先停用本地订阅并核对自动化页面。','The native schedule changed. Disable your subscription and check Automations.')),
    sub||data.stale?btn(t('停用周报','Disable weekly counts'),()=>{if(confirm(t('取消此周报并删除本地统计？','Cancel this schedule and delete its local counts?')))save('digest_off',{confirm:'停用周报'})},'danger'):
      form(a=>{if(confirm(t('启用每周一次的会话提示和本地统计？','Enable a weekly session notice and local counts?')))save('digest_on',{...a,confirm:'启用周报'})},
        h(Calendar,{item:{},weeklyReport:true}),submit(t('启用周报','Enable weekly counts'))))
}

function Panel({manage,close,watch}){
  const dialog=useRef(null), request=useRef(0)
  const [kind,tab]=useState('memory'),[result,setResult]=useState(null),[error,setError]=useState(''),
    [busy,setBusy]=useState(false),[draft,edit]=useState(null),[filter,setFilter]=useState({}),[offset,setOffset]=useState(0),
    [message,setMessage]=useState(''),[revision,refresh]=useState(0)
  const task=kind==='task',reminder=kind==='reminder',digest=kind==='digest'
  const label=labels[kind]
  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>{request.current++;el.close()}
  },[])
  const reload=()=>refresh(n=>n+1)
  useEffect(()=>{
    const token=++request.current
    setBusy(true);setError('');setResult(null)
    const args=digest?{}:reminder?{offset}:{...filter,offset,limit:12,...task?{include_closed:true}:{}}
    const op={memory:'recall',task:'task_list',reminder:'reminder_list',digest:'digest_view'}[kind]
    manage(op,args).then(v=>{
      if(token!==request.current)return
      if(offset&&!v.items?.length){setOffset(0);return}
      setResult(v)
    }).catch(e=>{if(token===request.current)setError(errorText(e.message))})
    .finally(()=>{if(token===request.current)setBusy(false)})
    return ()=>{request.current++}
  },[kind,filter,offset,revision])
  // Re-read the session projection on native invalidation, never on a timer.
  // Keep an open editor intact and ignore out-of-order replies.
  useEffect(()=>{
    if(busy||draft||!(digest||reminder))return
    let sequence=0,alive=true
    const token=request.current
    const unwatch=watch(async()=>{
      const i=++sequence
      try{
        const fresh=await manage(digest?'digest_view':'reminder_list',digest?{}:{offset})
        if(alive&&token===request.current&&i===sequence){
          if(offset&&!fresh.items?.length)setOffset(0)
          else setResult(fresh)
        }
      }catch{
        if(alive&&token===request.current&&i===sequence)setError(t('自动同步失败，请手动刷新。','Automatic update failed. Refresh to check.'))
      }
    })
    return ()=>{alive=false;unwatch()}
  },[busy,draft,kind,offset,watch])
  async function save(op,args){
    if(busy)return
    const token=++request.current
    setBusy(true);setError('');setMessage('')
    try{
      const res=await manage(op,args)
      if(token!==request.current)return
      if(op==='export'){
        const url=URL.createObjectURL(new Blob([JSON.stringify({kind,items:res.items,schema:res.schema},null,2)],{type:'application/json'}))
        const a=document.createElement('a')
        a.href=url;a.download='dot-'+kind+'-'+new Date().toISOString().slice(0,10)+'.json'
        a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
        setMessage(t('已请求浏览器下载 '+res.items.length+' 条记录。','Download requested for '+res.items.length+' records.'))
        return
      }
      edit(null)
      setMessage(res.removed===false?t('记录已经不存在。','Record already removed.'):op==='clear'?t('已清理 '+res.removed+' 条记录。','Cleared '+res.removed+' records.'):t('已更新','Updated'))
      if(['task_add','remember','remind_at','remind_repeat'].includes(op)){setFilter({});setOffset(0)}
      reload()
    }catch(e){if(token===request.current)setError(errorText(e.message))}
    finally{if(token===request.current)setBusy(false)}
  }
  function changeTab(k){setResult(null);tab(k);setOffset(0);setFilter({});setError('');edit(null);setMessage('')}
  function entry(item){
    const del=reminder?t('取消提醒','Cancel reminder'):t('删除','Delete')
    const erase=()=>{if(confirm(t('确认'+del+'「'+item.title+'」？此操作不可撤销。',del+' “'+item.title+'”? This cannot be undone.')))
      save(reminder?'reminder_edit':task?'task_delete':'forget',reminder?{id:item.id,action:'cancel'}:{id:item.id})}
    const ended=item.status==='ended'
    return h('article',{key:item.id},
      row(h('h3',null,reminder?item.title.slice(6):item.title),task||reminder?h('span',{className:'badge'},reminder?state(item):statuses[item.status]):null),
      item.text&&h('p',null,item.text),
      item.dueAt&&hint(t('截止 ','Due ')+date(item.dueAt)),
      reminder&&hint(describe(item)+' · '+(item.status==='active'?t('下次 ','Next '):t('计划时间 ','Scheduled '))+date(item.scheduledAt)),
      reminder&&item.lastDeliveredAt&&h('p',{className:'receipt',role:'status'},
        t('DSH 已投递 · ','Delivered to DSH · ')+date(item.lastDeliveredAt)),
      h('small',null,'ID  '+item.id),
      h('div',{className:'tools'},
        task&&item.status!=='done'&&btn(t('完成','Mark done'),()=>save('task_update',{id:item.id,status:'done'})),
        reminder&&!ended&&btn(item.status==='active'?t('暂停','Pause'):t('恢复','Resume'),()=>save('reminder_edit',{id:item.id,action:item.status==='active'?'pause':'resume'})),
        btn(reminder?t('改期','Reschedule'):t('编辑','Edit'),()=>{edit(item);setMessage('');dialog.current.scrollTop=0}),
        btn(del,erase,'danger')))
  }
  function localActions(){
    const phrase=t('清空'+label,'Clear '+label.toLowerCase())
    return h('section',null,h('h3',null,t('本地数据','Local data')),
      hint(t('操作范围为当前工作区的全部'+label+'，包括未显示的记录。不会更改 DSH 日志、备份或原生提醒。',
        'Includes all '+label.toLowerCase()+' in this workspace, even hidden records. DSH logs, backups and schedules are unaffected.')),
      row(btn(t('导出 JSON','Export JSON'),()=>{if(confirm(t('导出全部'+label+'至浏览器下载目录？文件为明文。','Export all '+label.toLowerCase()+' as plain text to your browser downloads?')))save('export',{kind,confirm:'导出'+kind})}),
        btn(phrase,()=>{
          const input=prompt(t('无法撤销。输入「'+phrase+'」确认清空当前工作区全部'+label+'。','Type “'+phrase+'” to clear all '+label.toLowerCase()+' in this workspace. This cannot be undone.'))
          if(input===phrase)save('clear',{kind,confirm:task?'清空待办':'清空记忆'})
          else if(input!==null)setError(t('确认文字不匹配，未清理。','Confirmation did not match. Nothing was cleared.'))
        },'danger')))
  }
  const queryLabel=t('查找'+label,'Search '+label.toLowerCase())
  return h('dialog',{ref:dialog,className:'dot-panel','aria-label':personal,onCancel:e=>{e.preventDefault();if(!busy)close()},
    onKeyDown:e=>e.stopPropagation()},
    h('style',null,css),
    h('header',null,row(h('h2',null,'dot'),
      result?.workspace&&h('small',{className:'workspace',title:t('工作区标识 ','Workspace ID ')+result.workspaceTag},t('工作区 · ','Workspace · '),h('bdi',null,result.workspace)),
      grow(),btn(t('刷新','Refresh'),()=>{reload();setMessage('')},'',{disabled:busy||!!draft}),btn(closeLabel,close,'',{disabled:busy})),
      h('nav',null,...Object.entries(labels).map(([k,v])=>btn(v,()=>changeTab(k),'',{key:k,'aria-pressed':kind===k,disabled:busy})))),
    h('main',null,busy&&hint(t('正在与宿主同步…','Syncing with DSH…')),
      error&&h('p',{role:'alert'},error),message&&h('p',{role:'status'},message),
      h('fieldset',{disabled:busy,style:{border:0,minWidth:0,margin:0,padding:0}},
        result&&(digest?h(Digest,{data:result,save}):draft?h(Editor,{kind,item:draft,save,cancel:()=>{edit(null);setError('');if(reminder)reload()}}):
          h('div',{key:kind},
            reminder?hint(t('本会话 · '+clock.zone+' · 自动同步投递回执。回执仅表示 DSH 已接收，不代表模型已回复或待办完成。',
              'This session · '+clock.zone+' · Receipts update automatically. Delivery does not confirm a model reply or task completion.')):
              form(({q})=>{setFilter(q.trim()?{query:q.trim()}:{});setOffset(0);setMessage('')},
                row(h('input',{name:'q',type:'search',placeholder:queryLabel,'aria-label':queryLabel,maxLength:80,defaultValue:filter.query}),
                  submit(t('查找','Search')),filter.query&&btn(t('全部','Show all'),()=>{setFilter({});setOffset(0)}))),
            h('div',{className:'tools'},btn(add[kind],()=>{edit({});setMessage('');setError('')},'primary')),
            result.items.length?result.items.map(entry):h('div',{className:'empty'},filter.query?t('没有匹配的记录','No matches'):t('暂无'+label,'No '+label.toLowerCase()+' yet')),
            (offset>0||result.hasMore)&&row(btn(t('上一页','Previous'),()=>setOffset(offset-(reminder?20:12)),'',{disabled:!offset}),
              btn(t('下一页','Next'),()=>setOffset(offset+(reminder?20:12)),'',{disabled:!result.hasMore})),
            !reminder&&localActions())))))
}

function Guide({hero,children}){
  const [open,setOpen]=useState(false)
  const el=useRef(null)
  useEffect(()=>{if(open&&hero)el.current?.showModal()},[open,hero])
  const guide=t('dot 使用指南','dot quick start')
  return h(Fragment,null,children,hero&&btn(guide,()=>setOpen(true),'',{style:{
    position:'absolute',insetInlineEnd:'18px',bottom:'14px',fontSize:13,cursor:'pointer',color:'inherit',opacity:.82,
    padding:'4px 9px',border:'1px solid color-mix(in srgb,currentColor 16%,transparent)',borderRadius:'12px'}}),
    hero&&open&&createPortal(h('dialog',{className:'dot-panel',ref:el,'aria-label':guide,onClose:()=>setOpen(false)},
      h('style',null,css),h('main',null,row(h('h2',null,guide),grow(),btn(closeLabel,()=>el.current.close())),
        h('section',null,h('h3',null,t('先选择工作区','Choose a workspace first')),
          h('p',null,t('选择一个本地文件夹，然后点击工作区旁的「打开 dot」。已有会话请点顶部 dot。无需先发消息。','Choose a local folder, then click Open dot by the workspace selector. In an existing session, click dot in the header. No message is required.')),
          hint(t('同一工作区共享记忆和待办。提醒只发到创建它的会话。','Memory and tasks are shared within a workspace. Reminders go to the originating session.'))),
        h('section',null,h('h3',null,t('没有配置模型也能用','Use the panel without a model')),
          h('p',null,t('遇到 DSH 配置引导时可选「添加 API Key」再选「稍后配置」，无需输入。在面板内直接管理记录。对话工具和模型回复需要在 DSH 配置模型。缺少凭据时，DSH 可能报错，请到「提醒」核对正文与投递时间。','If setup appears, choose Add API Key, then Configure later. Leave the key blank. Manage records directly. Chat tools and replies require a model in DSH. If DSH reports missing credentials, check Reminders for the text and delivery time.'))))),document.body))
}
return {Panel,Guide}
}

async function apply(ctx){
  const dispose=await ctx.remote.$mount({package:'dsh-dot-assistant',descriptors:[descriptor]})
  const views={zh:makeView(false),en:makeView(true)}
  const subscribeLanguage=fn=>ctx.locale.subscribe(fn)
  const language=()=>ctx.locale.getSnapshot().active.startsWith('zh')?'zh':'en'
  const useLang=()=>useSyncExternalStore(subscribeLanguage,language)
  const changes=new Set()
  const watch=fn=>{changes.add(fn);return ()=>changes.delete(fn)}
  const notify=()=>{for(const fn of changes)fn()}
  ctx.remote.$on('schedule/changed',notify)
  ctx.on('connection/reset',notify)
  // Keep the modal alive when the first scheduled delivery moves DSH from
  // its blank hero to the ordinary conversation header.
  const listeners=new Set()
  let selected=null
  const selectSession=id=>{selected=id;for(const fn of listeners)fn()}
  const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)}
  const current=()=>selected
  ctx.inject(['remote.dotAssistant'],scoped=>{
    function Overlay(){
      const sessionId=useSyncExternalStore(subscribe,current)
      const {Panel}=views[useLang()]
      if(!sessionId)return null
      async function manage(op,args={}){
        const res=await scoped.remote.dotAssistant.manage({sessionId,op,args})
        if(!res.ok)throw new Error('无法确认宿主操作结果。请刷新后核对，避免重复操作。')
        if(!res.value.ok)throw new Error(res.value.message)
        return res.value
      }
      return createPortal(h(Panel,{key:sessionId,manage,watch,close:()=>selectSession(null)}),document.body)
    }
    function register(name,component,extra={}){
      scoped.slots.inject(name,()=>scoped.slots.register({name,id:'dot-assistant',...extra},component))
    }
    register('shell.overlay',Overlay)
    register('conversation.hero.frame',function GuideSlot(props){
      return h(views[useLang()].Guide,props)
    })
    for(const entry of ['conversation.session.header.utilities','conversation.hero.options']){
      register(entry,function Launch({openDot}){
        const zh=useLang()==='zh'
        const hero=entry==='conversation.hero.options'
        return btn(hero?(zh?'打开 dot':'Open dot'):'dot',openDot,'',{
          title:zh?'dot · 可直接使用，无需先发消息':'dot · No chat message required',
          style:{cursor:'pointer',padding:'4px 8px',borderRadius:8,fontSize:14,whiteSpace:'nowrap',fontWeight:650,
            color:hero?'#086456':'inherit',background:hero?'#e7f5ef':'transparent'}})
      },{order:-6,inject:id=>({openDot:()=>selectSession(id)})})
    }
  })
  return dispose
}
return {inject:['slots','locale','remote'],apply}
