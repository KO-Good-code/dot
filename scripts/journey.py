"""Drive the real DSH Web composer with a deterministic, loopback-only SSE fixture."""
import os,sys,time,re,json,subprocess,threading,uuid
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright,TimeoutError
root=Path(sys.argv[1])
locale=sys.argv[2]
fixture=sys.argv[3]=='model'
assert root.name.startswith('dot-journey.') and Path(os.environ['HOME'])==root/'home'
def safe(s): return re.sub(r'token=\S+','token=[redacted]',str(s))[:900]
calls=[]
class Endpoint(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        messages=req.get('messages',[])
        last=messages[-1] if messages else {}
        names=[x['function']['name'] for x in req.get('tools',[]) if 'function' in x and x['function']['name'].startswith('dot_')]
        assert self.client_address[0]=='127.0.0.1' and self.path=='/v1/chat/completions'
        calls.append((last.get('role'),len(names)))
        target=None
        content=' '.join([str(m.get('content','')) for m in messages if m.get('role')=='user'])
        if not names:
            value='Project test'
        elif any(m.get('role')=='tool' for m in messages):
            value='Fixture response received'
        elif 'Atlas-note' in content:
            target=('dot_remember',{'title':'Atlas-note','text':'Friday release'})
        elif 'Denied-note' in content:
            target=('dot_remember',{'title':'Denied-note','text':'Do not store this'})
        else: value='Fixture ready'
        payload={'role':'assistant'}
        if target and target[0] in names:
            payload['tool_calls']=[{'index':0,'type':'function','id':'call_'+uuid.uuid4().hex[:12],'function':{'name':target[0],'arguments':json.dumps(target[1])}}]
        else: payload['content']='No dot tools' if target else value
        self.send_response(200)
        self.send_header('Content-Type','text/event-stream')
        self.end_headers()
        for delta,reason in [(payload,None),({},'tool_calls' if 'tool_calls' in payload else 'stop')]:
            chunk={'object':'chat.completion.chunk','id':'chatcmpl-dot','model':'dot-protocol','created':int(time.time()),'choices':[{'index':0,'delta':delta,'finish_reason':reason}]}
            self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
        self.wfile.write(b'data: [DONE]\n\n')
        self.wfile.flush()

def run(page):
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    zh=locale=='zh-CN'
    tz='Asia/Shanghai' if zh else 'America/New_York'
    def tr(a,b): return a if zh else b
    errors=[]
    page.set_default_timeout(10000)
    page.on('pageerror',lambda e:errors.append(safe(e)))
    page.on('console',lambda m:errors.append(safe(m.text)) if m.type in ('warning','error') and ('dot-assistant' in m.text or 'slot entry' in m.text) else None)
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(('http://127.0.0.1:','blob:','data:')) else r.abort())
    page.goto(url)
    def btn(label,scope=page): return scope.get_by_role('button',name=label,exact=True).first
    def click(label,scope=page): btn(label,scope).click()
    def text(label,scope=page): return scope.get_by_text(label,exact=True).first
    panel=page.get_by_role('dialog',name=tr('dot 个人助手','dot assistant'))
    def push(a,b):click(tr(a,b),panel)
    def field(name):return panel.locator('[name="'+name+'"]')
    def fill(name,value):field(name).fill(value.removesuffix(':00') if name=='wall' and len(value)==19 else value)
    def open_panel(workspace,blank=True):
        click(tr('打开 dot','Open dot') if blank else 'dot')
        panel.locator('.workspace').get_by_text(workspace,exact=True).wait_for()
        assert str(root) not in panel.inner_text()
    def close_panel():
        push('关闭','Close')
        panel.wait_for(state='detached')
    def send(message,grant):
        box=page.locator('[data-composer-input=true]').last
        box.fill(message)
        box.press('Enter')
        click(tr('允许一次','Allow once') if grant else tr('拒绝','Reject'))
        text('Fixture response received').wait_for()
    def choose(folder,first=False):
        click(tr('选择工作区','Choose workspace') if first else tr('添加工作区','Add workspace'))
        click(folder,page.get_by_role('dialog'))
        click(tr('打开','Open'),page.get_by_role('dialog'))
        btn(tr('打开 dot','Open dot')).wait_for()
        page.wait_for_timeout(300)
    click(tr('继续','Continue'))
    if not fixture:
        click(tr('添加 API Key','Add API Key'))
        click(tr('稍后配置','Configure later'))
        print('DOT_ONBOARD_PASS skipped setup without credentials')
    click(tr('dot 使用指南','dot quick start'))
    text(tr('没有配置模型也能用','Use the panel without a model')).wait_for()
    click(tr('关闭','Close'),page.get_by_role('dialog'))
    choose('Atlas',True)
    open_panel('Atlas')
    push('新增记忆','Add memory')
    fill('title','Panel-note')
    fill('text','Wednesday release')
    push('确认保存记忆','Save memory')
    text('Wednesday release',panel).wait_for()
    print('DOT_FIRST_USE_PASS',locale,'before first prompt')
    push('待办','Tasks')
    push('新增待办','Add task')
    fill('title','Check release')
    assert field('wall').get_attribute('type')=='datetime-local'
    if not zh:
        fill('wall','2027-03-14T02:30:00')
        text('This local time does not exist. Choose another time.',panel).wait_for()
        fill('wall','2027-11-07T01:30:00')
        field('due_at').select_option('2027-11-07T06:30:00Z')
        print('DOT_DST_PASS gap rejected, later overlap selected')
    else: fill('wall','2030-03-05T08:30:00')
    push('添加待办','Add task')
    text('Check release',panel).wait_for()
    push('编辑','Edit')
    assert field('due_at').input_value()==tr('2030-03-05T00:30:00Z','2027-11-07T06:30:00Z')
    push('返回','Back')
    push('提醒','Reminders')
    push('新增提醒','Add reminder')
    fill('text','Weekend sync')
    panel.locator('select').first.select_option('weekly')
    push('周末','Weekend')
    push('安排提醒','Schedule reminder')
    text('Weekend sync',panel).wait_for()
    assert tr('周六、周日','Sat, Sun') in panel.inner_text()
    page.once('dialog',lambda d:d.accept())
    push('取消提醒','Cancel reminder')
    text(tr('暂无提醒','No reminders yet'),panel).wait_for()
    if fixture:
        close_panel()
        send(tr('请用 dot 保存记忆 Atlas-note','Use dot to save Atlas-note.'),True)
        open_panel('Atlas',False)
        text('Friday release',panel).wait_for()
        close_panel()
        click(tr('新建会话','New session'))
        open_panel('Atlas')
        text('Friday release',panel).wait_for()
        close_panel()
        send(tr('请用 dot 保存记忆 Denied-note','Use dot to save Denied-note.'),False)
        open_panel('Atlas',False)
        text('Friday release',panel).wait_for()
        assert 'Denied-note' not in panel.inner_text()
        assert sum(1 for role,n in calls if role=='tool' and n==12)>=2
        print('DOT_COMPOSER_PASS',locale,'loopback, granted + denied, new session shared')
        push('提醒','Reminders')
    push('新增提醒','Add reminder')
    fill('text','Confirm dispatch')
    now=datetime.now(ZoneInfo(tz))
    due=(now+timedelta(seconds=12)).replace(microsecond=0)
    fill('wall',due.strftime('%Y-%m-%dT%H:%M:%S'))
    assert field('at').input_value()==due.astimezone(ZoneInfo('UTC')).strftime('%Y-%m-%dT%H:%M:%SZ')
    push('安排提醒','Schedule reminder')
    text(tr('等待投递','Scheduled'),panel).wait_for()
    panel.locator('.receipt').wait_for(timeout=30000)
    assert datetime.now(ZoneInfo(tz))>=due
    text('Confirm dispatch',panel).wait_for()
    print('DOT_RECEIPT_PASS',locale,'fixture' if fixture else 'no-model',panel.locator('.receipt').inner_text(),'no refresh click')
    push('待办','Tasks')
    text(tr('待处理','Open'),panel).wait_for()
    close_panel()
    def defer_setup_if_prompted():
        if fixture: return
        # A scheduled message can prompt DSH to offer setup again.
        # Choose Configure later, just as on the first visit.
        try:
            btn(tr('添加 API Key','Add API Key')).wait_for(timeout=2300)
        except TimeoutError:
            pass
        else:
            click(tr('添加 API Key','Add API Key'))
            click(tr('稍后配置','Configure later'))
            print('DOT_ONBOARD_REPEAT skipped DSH setup prompt after delivery')
    defer_setup_if_prompted()
    choose('Orchid')
    defer_setup_if_prompted()
    open_panel('Orchid')
    text(tr('暂无记忆','No memory yet'),panel).wait_for()
    push('待办','Tasks')
    text(tr('暂无待办','No tasks yet'),panel).wait_for()
    close_panel()
    assert not errors,errors
    print('DOT_ISOLATION_PASS',locale,'Atlas vs Orchid')

host_env={k:os.environ[k] for k in ['PATH','HOME','DSH_HOME','XDG_CACHE_HOME','XDG_DATA_HOME']}
patch='- id: ui-settings-models\n  config:\n    credentialOnboarding: false\n'
if fixture:
    server=ThreadingHTTPServer(('127.0.0.1',0),Endpoint)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    host_env.update(DOT_FIXTURE_STUB='synthetic-local-only',NO_PROXY='127.0.0.1,localhost')
    patch+=f"""- id: agent-default-model
  config:
    provider: dot-fixture
    model: dot-protocol
- id: llm-pi-ai
  config:
    providers:
      dot-fixture:
        displayName: Dot fixture
        apiKeyEnv: DOT_FIXTURE_STUB
        api: openai-completions
        baseURL: http://127.0.0.1:{server.server_port}/v1
        models:
          - id: dot-protocol
            name: Dot protocol
            contextWindow: 131072
            maxTokens: 4096
"""
else:
    patch='[]\n'
config=root/'patch.yml'
config.write_text(patch)
log=root/'host.log'
host=subprocess.Popen([os.environ['DSH_BIN'],'--profile','dot-flow','--patch',str(config),'--no-open','--host','127.0.0.1','--port','0'],env=host_env,stdout=log.open('w'),stderr=subprocess.STDOUT)
try:
    for i in range(300):
        m=re.search(r'dsh web: (http://127\.0\.0\.1:\d+/\?token=\S+)',log.read_text())
        if m: break
        if host.poll() is not None: raise RuntimeError(safe(log.read_text()[-1200:]))
        time.sleep(.15)
    assert m
    url=m[1]
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('DOT_CHROMIUM'))
        page=browser.new_page(locale=locale,timezone_id='Asia/Shanghai' if locale=='zh-CN' else 'America/New_York',viewport={'width':1280,'height':840})
        try: run(page)
        except Exception as e:
            print(safe(e))
            print(page.locator('body').aria_snapshot()[-2500:])
            print(safe(log.read_text()[:1100]))
            sys.exit(1)
        finally: browser.close()
finally:
    host.terminate()
    try: host.wait(timeout=5)
    except subprocess.TimeoutExpired: host.kill()
    if fixture:server.shutdown()
