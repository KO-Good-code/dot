# dot for DeepSeek Harness

dot is an independent local assistant for a trusted single-user DSH Host. It provides workspace memory and tasks, native in-session reminders, and optional weekly task counts. The package name is `dsh-dot-assistant`. The panel follows the DSH locale in Chinese and English. Tool descriptions, some approval text and native prompts remain in Chinese. [中文说明](README.md)

## Install and open

Tested on Linux x86_64 with Node 24.24.0 and **DSH Web 0.2.2-rc.5**. Desktop, macOS, Windows, other Host releases and real model behavior are unverified. Install from the [DSH Bazaar index](https://dshbazaar.io/api/index.json) once indexed, or directly from the pinned Git tag below. Use an unused profile name for the first command; skip that command when using an existing Web profile.

```bash
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 --profile dot-local --from-default-profile web --dump-config > /dev/null
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile dot-local add "git+https://github.com/KO-Good-code/dot.git#v1.0.1"
npx --yes @deepseek-ai/dsh@0.2.2-rc.5 --profile dot-local --host 127.0.0.1
```

For panel-only use, choose **Continue**, then **Add API Key** and **Configure later** if DSH offers onboarding. No credential is needed. On the blank screen, open **dot quick start** or select a local workspace and choose **Open dot** beside the workspace selector before sending a message. In an existing conversation, click **dot** in the header. The workspace label is the folder name supplied by the Host, with a short ID on hover.

Chat tools require a model. Without one, DSH may display a setup prompt or credential error when a reminder arrives. You can defer setup again. Check **Reminders** for the text and DSH receipt, or expand the automation card in the session. The list and weekly view update on native schedule events. No additional network connection or push access is required.

 The Web panel requires the Host owner. Each model tool call requires one-time DSH approval. Reject any request that does not match your intent. Subagents are excluded. The panel and tools share the same operations and data. Refresh the panel to see external changes.

| Label | Meaning |
| --- | --- |
| 记忆 | Memory. Save explicitly, search, edit or delete. |
| 待办 | Tasks. Update text, deadline or status. Mark done separately. |
| 提醒 | Reminders for this session. Create, reschedule, pause, resume or cancel. |
| 周报 | Weekly task counts. Off by default. Opt in or disable here. |
| 导出 JSON | Download all records in the selected category for this workspace as plain JSON. |
| 清空记忆 / 清空待办 | Clear the entire selected category after typing the exact button label. |

Use the date and time picker for one-time reminders and task deadlines. It displays your browser zone and UTC offset, blocks skipped times and offers both offsets when clocks repeat. For daily and weekly schedules choose a wall time and IANA zone or UTC. Select days individually or use Weekdays or Weekend. DSH skips gaps and uses the earlier occurrence for repeated times on these recurring rules. Programmatic tool inputs still use explicit offsets and weekday numbers. DSH receives plain reminder prompts in the originating session. A receipt indicates inbox delivery only. Deadlines never mark a task done or create reminders. The Host must run for timely delivery. An overdue one-shot was delivered after restarting the test Host. Missed recurring occurrences can be coalesced. Crashes may cause duplicates. There is no wake-up facility, third-party push or business action.

The optional weekly schedule sends a fixed notice. Only local task counts are computed after a matching receipt, with catch-up when opening the panel. Counts cover pending items, overdue pending items and currently completed items updated in the last seven days. The last snapshot is retained until refreshed or disabled.

## Privacy and upgrades

Records are plaintext SQLite under `~/.dsh-dot/<SHA-256 of real workspace path>/assistant.sqlite` on the Host. Sessions and profiles using the same real directory under one account share them. Avoid secrets. Pattern filters cannot detect every credential. The plugin does not scan files or execute commands. The Host can log arguments, results, approval reasons and reminders or pass them to a remote model. Stored text cannot authorize actions. Other Host plugins have their own permissions.

To upgrade, stop all Hosts sharing this data, back up the profile and the entire dot data directory, then install the pinned Git release into the original profile with the second command. First access migrates 0.1.0 schema 1 to schema 2. Preserve the pre-upgrade backup for rollback. Version 1.0.0 already uses schema 2. Version 0.1.0 rejects the migrated database. Existing DSH schedules remain separate.

Disable weekly counts and cancel unwanted schedules before uninstalling. Export or clear records as needed. Stop the Host, run `npx --yes @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile dot-local remove dsh-dot-assistant` and restart. Uninstalling leaves SQLite data, Host schedules and logs intact. Clearing local records cannot erase Host history or backups.
