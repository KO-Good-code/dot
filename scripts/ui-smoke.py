"""End-to-end checks using disposable data and the DSH Web UI, no remote model."""
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1])
assert (root / "synthetic-only").is_file() and root.name.startswith("dot-smoke.")
url = re.search(r'dsh web: (http://127\.0\.0\.1:\d+/\?token=\S+)', (root / "host.log").read_text())[1]
def wait_file(name):
    for _ in range(100):
        if (root/name).exists():
            return
        time.sleep(.1)
    raise AssertionError(name)

def test(page):
    page.set_default_timeout(9000)
    page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(('http://127.0.0.1:', 'blob:', 'data:')) else route.abort())
    page.goto(url)
    page.get_by_text('继续', exact=True).click()
    page.get_by_text('未分组', exact=True).wait_for()
    if not page.get_by_text('dot-browser-test', exact=True).count():
        page.get_by_text('未分组', exact=True).click()
    page.get_by_text('dot-browser-test', exact=True).first.click()
    page.get_by_text('dot', exact=True).wait_for()
    (root/'ask-owner').touch()
    page.get_by_text('拒绝',exact=True).click()
    page.get_by_text(re.compile('查询当前工作区记忆')).first.wait_for()
    page.get_by_text('允许一次',exact=True).click()
    wait_file('approval-pass')
    page.get_by_text('dot', exact=True).click()
    panel = page.get_by_role("dialog", name="dot 个人助手")
    def has(name):
        panel.get_by_text(name, exact=True).first.wait_for()
    def click(name):
        print("CLICK",name,flush=True)
        panel.get_by_role("button", name=name, exact=True).first.click()
    def field(name):
        return panel.locator('[name="'+name+'"]')
    def fill(name, value):
        field(name).fill(value)
    def confirm(value=None):
        page.once("dialog", lambda dialog: dialog.accept(value) if value is not None else dialog.accept())
    has("工具写入的测试记忆")
    click("编辑")
    fill("text","面板写回的测试记忆")
    click("保存修改")
    has("面板写回的测试记忆")
    click("新增记忆")
    fill("title","第二条")
    fill("text","密码：synthetic")
    click("确认保存记忆")
    panel.get_by_role("alert").wait_for()
    fill("text","<em>纯文本</em>")
    click("确认保存记忆")
    has("<em>纯文本</em>")
    fill("q","第二条")
    click("查找")
    has("全部")
    confirm()
    with page.expect_download() as downloaded:
        click("导出 JSON")
    exported = json.loads(downloaded.value.path().read_text())
    assert exported["kind"] == "memory" and len(exported["items"]) == 2
    confirm()
    click("删除")
    has("没有匹配的记录")
    click("全部")
    has("dot-shared")
    click("待办")
    has("dot-pending")
    click("完成")
    has("已完成")
    click("新增待办")
    fill("title","UI-task")
    click("添加待办")
    has("UI-task")
    article = panel.locator("article").filter(has_text="UI-task")
    article.get_by_text("编辑", exact=True).click()
    fill("note","更新待办")
    click("保存修改")
    has("更新待办")
    confirm()
    article.get_by_text("删除", exact=True).click()
    article.wait_for(state='detached')
    click("提醒")
    click("新增提醒")
    fill("text","UI-repeat")
    panel.locator("select").select_option("weekly")
    fill("time_zone","Asia/Shanghai")
    click('周一'); click('周三'); click('周五')
    click("安排提醒")
    has("UI-repeat")
    click("暂停")
    has("已暂停")
    (root/'ui-readback').touch()
    wait_file('readback-pass')
    click("恢复")
    has("等待投递")
    click("改期")
    panel.locator("select").select_option("at")
    fill('wall',(datetime.now(timezone.utc)+timedelta(days=1)).strftime('%Y-%m-%dT%H:%M'))
    click("改期并启用")
    panel.get_by_text(re.compile("一次 · 下次")).wait_for()
    confirm()
    click("取消提醒")
    has("暂无提醒")
    click("周报")
    confirm()
    click("启用周报")
    has("停用周报")
    (root/"weekly-request").touch()
    wait_file("weekly-receipt")
    click("刷新")
    panel.get_by_text(re.compile("统计时间 ")).wait_for()
    assert "近 7 天更新且已完成" in panel.inner_text()
    confirm()
    click("停用周报")
    has("启用周报")
    click("记忆")
    has("dot-shared")
    confirm("错误")
    click("清空记忆")
    panel.get_by_role("alert").wait_for()
    has("dot-shared")
    confirm("清空记忆")
    click("清空记忆")
    has("暂无记忆")
    click("关闭")
    print("DOT_WEB_PASS memory, task, schedule, opt-in, export, guarded clear, native tool bidirectional readback")
    (root/"ui-pass").touch()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("DOT_CHROMIUM"))
    page = browser.new_page(locale="zh-CN", viewport={"width":1300,"height":860})
    page.on('pageerror',lambda m: print('JS',re.sub(r'token=\S+', 'token=[hidden]',str(m))[:300]))
    page.on('console',lambda m: print('WEB',re.sub(r'token=\S+', 'token=[hidden]',m.text)[:400]) if m.type in ('error','warning') else None)
    try:
        test(page)
    except Exception as exc:
        print("UI FAILED",re.sub(r'token=\S+','token=[hidden]',str(exc))[:900],flush=True)
        print(page.locator("body").inner_text()[-900:],flush=True)
        sys.exit(1)
    finally:
        browser.close()
