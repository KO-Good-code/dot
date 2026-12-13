# dot 1.0.1 发布清单

公开分发使用 `KO-Good-code/dot` 及原有 MIT 许可。安装从 Git 读取预构建代码，无需 npm 发包或额外执行插件构建脚本。以下清单包含发布前验收记录。

## DSH Bazaar 资料

| 字段 | 可用内容 |
| --- | --- |
| 显示名 / 仓库 | dot |
| 包名 / 版本 | dsh-dot-assistant / 1.0.1 |
| GitHub topic | dsh-plugin |
| 建议标签 | assistant, memory, tasks, reminders |
| 中文简介 | 在 DSH Web 选择工作区即可以中英文面板管理本地记忆与待办。支持原生循环提醒、会话投递回执和可选周报。 |
| English | Manage local memory and tasks in Chinese or English from DSH Web. Schedule in-session reminders, see delivery receipts and opt into weekly task counts. |
| 实测 | Linux x86_64，Node 24.24.0，DSH Web 0.2.2-rc.5，Chromium 无头模式 |
| 依赖 | DSH Tools、Subagent、Approval，提醒需 Schedule。Web 使用会话页面扩展槽、语言服务和 Typert Remote。运行时依赖 zod 4.6.6 |
| 安装 | [中文安装、升级与卸载](README.md) · [English guide](README.en.md) |
| 图标 | assets/icon.svg |
| 许可 | MIT，沿用 dot contributors，发布前确认权利与署名 |

## 对接依据

按 [DSH 源码与文档](https://github.com/deepseek-ai/deepseek-harness) 核对后，在官方 npm 发行版 0.2.2-rc.5 的实际代码上验收。主分支可能继续变化。

- 根目录 `package.json` 的 `dsh.bundle.patch` 指向 `./cordis.patch.yml`。Host 通过 Cordis 装入，客户端由 `dsh.client.platform=web` 与 `./client` 导出加载。
- Web 使用 `conversation.hero.frame` 展示使用指南，`conversation.hero.options` 在选择工作区后提供入口，已有对话使用 `conversation.session.header.utilities`。`shell.overlay` 让首条投递切换会话视图时面板仍能显示。订阅 `schedule/changed` 事件和连接重置，重新查询本会话。Host 通过 `TypertRemoteService`、`typert.register` 与浏览器端 `remote.$mount` 对接，仅注册 `dotAssistant/manage`。检查真实 peer 的 owner 身份，调用 sessionController.resolveAgent，拒绝子代理和调用方传入路径。
- 通过 `defineTool` 和 DSH 原生 `approval.request` 请求单次授权。使用 [Schedule](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/schedule/schedule/README.zh.md) 的 create、catalog、edit 和 schedule/changed。编辑时带原始 updatedAt 作为并发约束。目标固定为当前会话。
- 周报只在匹配本地订阅与原生回执时汇总待办。Host 接到 Schedule 变化事件时筛选相关计划。浏览器只展示当前主会话或对应工作区的数据。独立安装包没有外部网页、额外服务器或 shell 动作。

## 重跑验收

使用 Linux、Bash、Node 24.24.0、npm、sha256sum。Host 测试会创建临时 HOME、DSH_HOME、工作目录、pnpm 缓存和 profile，在回环地址启用 Web。Host 测试的临时补丁加入测试探针并关闭首次凭证引导，不随插件安装。新用户旅程独立运行，不加载测试探针。测试使用合成会话和工具调用，不需要真实账号或模型请求。结束时清理测试目录。

```bash
npm ci --ignore-scripts
npm run check
npm pack
export DOT_TGZ="$PWD/dsh-dot-assistant-1.0.1.tgz"
bash scripts/host-smoke.sh
```

可选环境变量 `DSH_BIN` 指向现有官方 0.2.2-rc.5 的 dsh 可执行文件绝对路径。未设置时脚本安装指定版本至测试目录。完整 Web 测试还需 Python 3、Playwright 和 Chromium。

```bash
python3 -m venv /tmp/dot-ui-venv
source /tmp/dot-ui-venv/bin/activate
python3 -m pip install playwright
python3 -m playwright install chromium
DOT_BROWSER=1 bash scripts/host-smoke.sh
bash scripts/journey.sh zh-CN offline
bash scripts/journey.sh zh-CN model
bash scripts/journey.sh en-US model
DOT_GIT=1 bash scripts/journey.sh en-US model
```

可用 `DOT_CHROMIUM` 指向本机 Chromium 的绝对路径。升级验收另设 `DOT_PREVIEW` 为 0.1.0 私有预览或 1.0.0 内部候选 tgz 的绝对路径，脚本核对已知 SHA-256 后才会安装并生成合成数据。预览文件不随本项目分发。干净安装与升级请分别执行。

- `journey.sh` 使用浏览器选工作区，从空白页开面板，填写日期、点选重复日，核对自动回执和隔离。offline 保留 DSH 默认引导，选择稍后配置。model 使用仅监听 127.0.0.1 的确定性协议模拟端，在 DSH 对话框输入文字并操作真实批准卡。模拟端只对测试短语返回预定工具调用，不能证明实际模型理解或生成能力。
- `DOT_GIT=1` 在临时目录写入测试提交并以 `git+file` 固定提交安装，检查锁文件、客户端及 Host 入口，再走同一浏览器流程。该提交只用于本地传输验证。此模式要求 Git 已安装、已生成客户端。安装过程仍可能需要下载包依赖。
- `DOT_TEST` 检查真实 DSH 工具注册和执行、拒绝写入、跨会话共享、跨目录隔离、工作区和会话越界拒绝、提醒投递且待办仍处于进行中。
- `DOT_APPROVAL_PASS` 和 `DOT_WEB_PASS` 检查真实批准卡、面板双向读写、输入错误、导出下载、确认保护、周报启停和统计。探针为其他自动化调用按专用 call ID 回复。周报通过原生 run 触发一次，不声称已等待一整周。
- `DOT_UPGRADE_PASS` 检查从已安装的 0.1.0 或 1.0.0 生成的记录 ID 和状态。独立单元测试还覆盖损坏旧库回滚、较新库拒绝访问、符号链接、硬链接与权限。
- `DOT_RECURRING_PASS` 验证真实每日 UTC 计划到期后仍有效且下次推进一天。另测日计划改为指定星期、暂停、恢复与取消。
- `DOT_RESTART_PASS` 要求停服时间早于一次提醒到期时刻，晚于到期时刻再启动，原计划 ID 和会话 ID 均匹配，回执时间不早于到期时刻。
- `DOT_UNINSTALL_PASS` 检查用插件管理器卸载后配置不再含此包。

未测实际 macOS Desktop、Windows、其他宿主、真实模型回复、真实关机或休眠、多次漏投、跨夏令时投递、高并发多用户环境。尽管单次重启补投通过，原生 Schedule 不提供本插件可保证的精准或恰好一次投递。

## 获授权后才执行的发布步骤

1. 确认 GitHub 组织或个人账号、仓库名 `dot`、MIT 权利和署名，决定是否发布到 npm，并核对安装包名称归属。任何访问令牌只在平台端处理。
2. 复核源码、锁文件、根清单、补丁、图标、生成的客户端和说明。仅发布项目文件。绝不带入真实数据库、缓存、凭证、会话、临时配置、日志或预览包。
3. 复跑干净安装与升级。使用与验收相同的 tarball，核对 SHA-256。发布标签为 `v1.0.1`。Bazaar 从已审计的 Git 提交安装，不依赖 Release 二进制附件。
4. 按 [Bazaar 收录说明](https://dshbazaar.io/zh/submit/) 在公开仓库添加 `dsh-plugin` 话题，确保默认分支根清单可解析。目录优先使用正式 npm 版本，否则可回落到固定 commit 的 Git 安装源。若走 npm，单独核准发布身份和版本。已测本机固定提交安装。远程 Git 来源与 npm 注册表安装均须在具备真实公开来源后另测。
5. 等待扫描，核对 [市场索引](https://dshbazaar.io/api/index.json) 的来源、版本或 commit，并从 DSH 发现页安装一次。记录实际证据后再宣布收录。
