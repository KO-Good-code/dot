# dot 1.0.1 验收记录

2026-12-12 · Linux x86_64 · DSH Web 0.2.2-rc.5 · Node 24.24.0 · npm 11.21.3 · Playwright 1.62.0 · Chromium Headless 143（@sparticuz/chromium 143.0.4）

**本地验收通过，未公开发布。** 完成 27 项自动化测试及九次独立的宿主流程。八次安装下方同一份 tgz，一次安装本地固定 Git 提交。每次均使用合成数据、一次性 HOME 和 DSH_HOME，Web 只监听回环地址。安装插件及解析依赖可能访问 npm 注册表。

| 对象 | SHA-256 |
| --- | --- |
| 本次修订的输入源码 1.0.0 | 6e13c0fb9b0e35f4277a0b9c3d6696abc52d24bd579fb02cf1ca1b110dc5dac6 |
| 升级起点 0.1.0 私有预览 tgz | 8bed58a3399330b5ecf08574de91be7d1fcbe9ff1bf129c0db66ad742735f03d |
| 升级起点 1.0.0 内部候选 tgz | c8ceb9ab721dc7e252797658ac1887c069eb9d037033ed13ae5febc5de2a60ce |
| 最终安装包 dsh-dot-assistant-1.0.1.tgz | 003ba41a16e487d510dd9b015d6b3f405a349ee3c063fa2356cff0b9e41c9734 |

## 从用户入口复测

- **新用户，无模型。** 中文浏览器保留默认 DSH 引导，选择稍后配置。打开空白页使用指南，选 Atlas 工作区，在第一条消息前打开 dot，保存记忆、设置待办截止时间、创建并取消周末提醒，再创建约 12 秒后到时的一次提醒。保持面板打开，在会话由空白转入自动化投递时，原生回执与提醒正文一起可见，无需点刷新。待办仍显示待处理。切换工作区时若再次提示配置模型，仍可稍后配置。另一目录 Orchid 看不到前一目录的记忆或待办。
- **中文与英文对话。** Playwright 在 DSH Web 的真实对话输入框中填写保存 Atlas-note 的文本，按 Enter 并点击宿主的「允许一次」。在同一目录新建会话后从面板读到原记录。再次通过对话框申请写入 Denied-note，点「拒绝」后面板查无该条记录。两种语言均复测原生回执和目录隔离。
- **协议模拟边界。** DSH 和 dot 均为实际安装的代码。模型端为仅监听 127.0.0.1 的固定响应测试服务，只针对合成文本发出预定的工具调用，未使用私有凭据。该流程验证对话输入、工具注册、批准交互和持久化，不验证真实模型的理解、选工具能力、自然语言回复或模型计费。
- **日期和时区。** 中文按上海时区填写并重新打开待办核对 UTC 瞬间。英文按纽约时区验证 2027 年 3 月 14 日 02:30 不存在，11 月 7 日 01:30 可以明确选择第二次，重开后为 06:30 UTC。两种语言均点选周末并核对周六与周日。此项测试的是输入转换，未实际跨越夏令时等待投递。
- **安装来源。** 一轮英文流程使用一次性本地 Git 提交，确认 DSH 安装锁文件固定完整提交值、peer 检查通过，且客户端与 Host 入口逐字节相同。下列 Git SHA 仅指临时测试提交，不可用于公开安装。所有运行时文件均已包含在包中，仍需宿主与声明的依赖。

## 宿主、权限与升级

- 三轮 Host 测试使用临时探针在 DSH 实际工具管线执行 12 项工具。探针只为自身特定调用 ID 给出预设审批。干净安装和 0.1.0 升级轮另由浏览器操作真实批准卡、拒绝写入与批准查询，验证工具和面板双向读写、输入错误、导出下载、清空确认、周报启停与本地统计。
- 一次性提醒和每日 UTC 计划均实际到期。核对投递后待办仍为进行中，每日下一次计划推进一天。另测暂停、恢复、改期、取消与跨会话访问限制。周报通过原生 Schedule.run 触发，未等待一整周。回执仅说明 DSH 接受该次投递。
- 每轮在一次性提醒到期前停止 Host，到期后重启同一 profile。核对计划 ID、目标会话及回执时间，随后卸载并检查宿主配置。测试范围不含休眠、断电、多次漏投、崩溃或恰好一次投递保障。
- 升级测试先在独立 profile 安装已核对哈希的旧包，用该包的存储模块写合成数据，再通过插件管理器升级，核对记忆和待办 ID 以及进行中状态。迁移失败回滚另有单元测试。1.0.1 的存储、计划、Remote 契约模块和 Cordis 补丁与 1.0.0 逐字节一致。另用两个旧版本的实际工具各创建一条合成提醒，在到期前停止 Host。到期后安装 1.0.1 再启动，核对新版识别出同一会话与同一计划 ID 并收到回执。复测这一项可指定 DSH_BIN、DOT_PREVIEW 和 DOT_TGZ 的绝对路径后运行 bash scripts/upgrade-plan.sh。未接触用户数据。
- tgz 包含 13 个普通文件，逐一比对源码。不包含探针、测试模型、日志、数据库、浏览器、密钥或配置目录。未测试 macOS Desktop、其他 DSH 版本、真实模型、远程 Git 来源或 Bazaar 发现安装。未建公开仓库、添加话题、向市场投稿或发布 npm。

## 验收输出摘录

浏览器按本地时区显示，标有 Z 的宿主时刻为 UTC。终端输出省略了临时路径和安装进度。脚本与复查方法见源码的 RELEASE.md。

### 中文 · 首次启动默认引导，未配置模型

    No peer dependency issues found
    DOT_ONBOARD_PASS skipped setup without credentials
    DOT_FIRST_USE_PASS zh-CN before first prompt
    DOT_RECEIPT_PASS zh-CN no-model DSH 已投递 · 2026/12/12 GMT+8 19:10:10 no refresh click
    DOT_ONBOARD_REPEAT skipped DSH setup prompt after delivery
    DOT_ISOLATION_PASS zh-CN Atlas vs Orchid

### 中文 · 上海时区，tgz 安装，对话协议模拟

    No peer dependency issues found
    DOT_FIRST_USE_PASS zh-CN before first prompt
    DOT_COMPOSER_PASS zh-CN loopback, granted + denied, new session shared
    DOT_RECEIPT_PASS zh-CN fixture DSH 已投递 · 2026/12/12 GMT+8 19:10:11 no refresh click
    DOT_ISOLATION_PASS zh-CN Atlas vs Orchid

### 英文 · 纽约时区，tgz 安装，对话协议模拟

    No peer dependency issues found
    DOT_FIRST_USE_PASS en-US before first prompt
    DOT_DST_PASS gap rejected, later overlap selected
    DOT_COMPOSER_PASS en-US loopback, granted + denied, new session shared
    DOT_RECEIPT_PASS en-US fixture Delivered to DSH · 12/12/2026, 06:11:33 EST no refresh click
    DOT_ISOLATION_PASS en-US Atlas vs Orchid

### 英文 · 临时固定 Git 提交安装，对话协议模拟

    Local Git revision 49146f9f98228a095eda1f30f5183291cea6dede
    No peer dependency issues found
    DOT_GIT_PASS
    DOT_FIRST_USE_PASS en-US before first prompt
    DOT_DST_PASS gap rejected, later overlap selected
    DOT_COMPOSER_PASS en-US loopback, granted + denied, new session shared
    DOT_RECEIPT_PASS en-US fixture Delivered to DSH · 12/12/2026, 06:10:52 EST no refresh click
    DOT_ISOLATION_PASS en-US Atlas vs Orchid

### 全新 Web profile，工具和浏览器联测

    No peer dependency issues found
    DOT_TEST tools, approvals, isolation, daily/weekly edits, delivery 2026-12-12T11:09:57.031Z
    DOT_WEB_PASS memory, task, schedule, opt-in, export, guarded clear, native tool bidirectional readback
    DOT_APPROVAL_PASS browser denied write and approved read
    DOT_RECURRING_PASS 2026-12-12T11:09:58.019Z 2026-12-13T11:09:58.000Z
    DOT_STOP_BEFORE_DUE 2026-12-12T11:10:14Z
    Host stopped 2026-12-12T11:10:07.108Z
    Restarting 2026-12-12T11:10:15.601Z
    DOT_RESTART_PASS 2026-12-12T11:10:14Z 2026-12-12T11:10:19.765Z
    DOT_UNINSTALL_PASS

### 从私有 0.1.0 升级，工具和浏览器联测

    No peer dependency issues found
    DOT_TEST tools, approvals, isolation, daily/weekly edits, delivery 2026-12-12T11:10:40.034Z
    DOT_WEB_PASS memory, task, schedule, opt-in, export, guarded clear, native tool bidirectional readback
    DOT_APPROVAL_PASS browser denied write and approved read
    DOT_UPGRADE_PASS 0.1.0 -> 1.0.1 memory ID and task status
    DOT_RECURRING_PASS 2026-12-12T11:10:41.014Z 2026-12-13T11:10:41.000Z
    DOT_STOP_BEFORE_DUE 2026-12-12T11:10:56Z
    Host stopped 2026-12-12T11:10:49.364Z
    Restarting 2026-12-12T11:10:57.606Z
    DOT_RESTART_PASS 2026-12-12T11:10:56Z 2026-12-12T11:11:02.409Z
    DOT_UNINSTALL_PASS

### 从内部 1.0.0 升级，工具与原生计划联测

    No peer dependency issues found
    DOT_TEST tools, approvals, isolation, daily/weekly edits, delivery 2026-12-12T11:10:41.021Z
    DOT_UPGRADE_PASS 1.0.0 -> 1.0.1 memory ID and task status
    DOT_RECURRING_PASS 2026-12-12T11:10:42.015Z 2026-12-13T11:10:42.000Z
    DOT_STOP_BEFORE_DUE 2026-12-12T11:10:50Z
    Host stopped 2026-12-12T11:10:42.398Z
    Restarting 2026-12-12T11:10:51.602Z
    DOT_RESTART_PASS 2026-12-12T11:10:50Z 2026-12-12T11:10:55.131Z
    DOT_UNINSTALL_PASS

### 在途提醒 · 从 0.1.0 升级

    Plan upgrade 0.1.0 -> 1.0.1
    DOT_NATIVE_SAVED 2026-12-12T11:12:43Z
    Host stopped 2026-12-12T11:12:34.049Z
    No peer dependency issues found
    DOT_NATIVE_UPGRADE_PASS 2026-12-12T11:12:43Z 2026-12-12T11:12:55.053Z

### 在途提醒 · 从 1.0.0 升级

    Plan upgrade 1.0.0 -> 1.0.1
    DOT_NATIVE_SAVED 2026-12-12T11:12:47Z
    Host stopped 2026-12-12T11:12:38.221Z
    No peer dependency issues found
    DOT_NATIVE_UPGRADE_PASS 2026-12-12T11:12:47Z 2026-12-12T11:12:54.950Z

## 自动化测试

    ✔ uses native DSH host scheduling at absolute time, only for this session (2.984175ms)
    ✔ does not equate native delivery with completion and never lists other conversations (0.314756ms)
    ✔ registers 12 typed tools and rejects standalone access (4.612739ms)
    ✔ v1 migration preserves preview fields, id and sort, and is repeatable (6.233642ms)
    ✔ invalid v1 database never advances on failure (1.397194ms)
    ✔ private directory, database symlink and hardlink boundaries (1.602204ms)
    ✔ edit, paginate, export and clear only the selected category (4.079563ms)
    ✔ no secrets or control characters accepted as text (0.599737ms)
    ✔ malformed requests and model access to admin actions refused (3.627408ms)
    ✔ Remote requires owner principal and exact root session, no caller filesystem path (1.028516ms)
    ✔ tools fail closed without approval, on explicit rejection, on cancellation and in read-only mode (6.441716ms)
    ✔ daily, weekdays and explicit timezone rules reject ambiguous or invalid input (2.048469ms)
    ✔ edits are session scoped, check optimistic concurrency and preserve pause vs delivery (0.902325ms)
    ✔ weekly opt-in is explicit, aggregate only, idempotent per receipt and removable (4.500979ms)
    ✔ Remote workspace label omits parent directories and preserves isolation tag (0.743725ms)
    ✔ persists notes across instances and isolates workspaces (7.724196ms)
    ✔ aliases of one physical workspace share its records; missing cwd is not broadened (1.019292ms)
    ✔ task status changes, due dates sort, and wrong-kind deletion fails safely (3.465584ms)
    ✔ query is literal and bounded; input blocks common secrets and malformed values (2.27348ms)
    ✔ requires valid explicit date and timezone (0.288607ms)
    ✔ creates owner-only storage and rejects a future schema (1.905233ms)
    ✔ browser wall clock Asia/Shanghai 2030-01-05T09:15 (20.328066ms)
    ✔ browser wall clock America/New_York 2027-03-14T02:30 (0.4229ms)
    ✔ browser wall clock America/New_York 2027-11-07T01:30 (0.360987ms)
    ✔ browser wall clock Australia/Lord_Howe 2027-04-04T01:45 (0.334346ms)
    ✔ browser wall clock Asia/Kathmandu 2028-02-29T08:01:10 (0.356529ms)
    ✔ browser wall clock UTC 2027-02-29T12:00 (0.246233ms)
    ℹ tests 27
    ℹ suites 0
    ℹ pass 27
    ℹ fail 0
    ℹ cancelled 0
    ℹ skipped 0
    ℹ todo 0
    ℹ duration_ms 356.04881
