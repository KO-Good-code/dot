#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d "${TMPDIR:-/tmp}/dot-smoke.XXXXXXXX")"
stop() {
  if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; unset pid; fi
}
cleanup() { stop; rm -rf -- "$temp"; }
trap cleanup EXIT
export HOME="$temp/home" DSH_HOME="$temp/dsh" XDG_CACHE_HOME="$temp/cache" XDG_DATA_HOME="$temp/data" npm_config_cache="$temp/npm"
mkdir -p "$HOME" "$DSH_HOME" "$temp/workA" "$temp/workB" "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$temp/runtime"
touch "$temp/synthetic-only"
if [[ -n "${DSH_BIN:-}" ]]; then dsh="$DSH_BIN"
else
  npm install --prefix "$temp/runtime" --no-audit --no-fund @deepseek-ai/dsh@0.2.2-rc.5
  dsh="$temp/runtime/node_modules/.bin/dsh"
fi
[[ "$("$dsh" --version)" == 0.2.2-rc.5 ]]
"$dsh" --profile dot-smoke --from-default-profile web --dump-config > "$temp/base.yml"
if [[ -n "${DOT_TGZ:-}" ]]; then tarball="$DOT_TGZ"
else
  (cd "$root" && npm pack --silent --pack-destination "$temp")
  tarball="$temp/dsh-dot-assistant-1.0.1.tgz"
fi
sha256sum "$tarball"
plugin(){ "$dsh" plugin --profile dot-smoke "$@" --store-dir "$temp/store" --cache-dir "$temp/pnpm-cache"; }
if [[ -n "${DOT_PREVIEW:-}" ]]; then
  # Only execute the exact reviewed builds' store modules.
  case "$(sha256sum "$DOT_PREVIEW" | cut -d' ' -f1)" in
    8bed58a3399330b5ecf08574de91be7d1fcbe9ff1bf129c0db66ad742735f03d|c8ceb9ab721dc7e252797658ac1887c069eb9d037033ed13ae5febc5de2a60ce) ;;
    *) echo 'Unrecognized upgrade source' >&2; exit 1 ;;
  esac
  plugin add "$DOT_PREVIEW"
  node --input-type=module - "$temp" <<'NODE'
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const temp=process.argv[2]
const {DotStore}=await import(pathToFileURL(temp+'/dsh/profiles/dot-smoke/node_modules/dsh-dot-assistant/src/store.mjs'))
const {version}=JSON.parse(readFileSync(temp+'/dsh/profiles/dot-smoke/node_modules/dsh-dot-assistant/package.json','utf8'))
const store=new DotStore(temp+'/workA')
const memo=store.add('memory',{title:'preview',body:'from preview'})
const task=store.add('task',{title:'preview-task'})
store.taskUpdate(task.id,'in_progress')
writeFileSync(temp+'/preview.json',JSON.stringify({memo,task,version}))
NODE
fi
plugin add "$tarball"
"$dsh" plugin --profile dot-smoke peers check
cp "$root/scripts/host-smoke.mjs" "$temp/probe.mjs"
probe="$(node -p 'JSON.stringify(process.argv[1])' "$temp/probe.mjs")"
printf '%s\n' '- id: ui-settings-models' '  config:' '    credentialOnboarding: false' '- insert:' '    - id: dot-test' "      name: $probe" > "$temp/patch.yml"
start(){
  env -i PATH="$PATH" HOME="$HOME" DSH_HOME="$DSH_HOME" XDG_DATA_HOME="$XDG_DATA_HOME" XDG_CACHE_HOME="$XDG_CACHE_HOME" "$dsh" --profile dot-smoke --patch "$temp/patch.yml" --no-open --host 127.0.0.1 --port 0 > "$temp/host.log" 2>&1 &
  pid=$!
}
await_log(){
  for _ in $(seq 1 300); do
    if grep -q "$1" "$temp/host.log"; then grep "$1" "$temp/host.log"; return 0; fi
    if grep -qE 'DOT_FAILED|ERR_MODULE_NOT_FOUND' "$temp/host.log" || ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 0.2
  done
  sed -E 's/\?token=[^[:space:]]+/?token=[redacted]/g' "$temp/host.log" |tail -35 >&2
  return 1
}
if [[ "${DOT_BROWSER:-0}" == 1 ]]; then touch "$temp/browser"; fi
start
await_log DOT_TEST
if [[ -f "$temp/browser" ]]; then
  python3 "$root/scripts/ui-smoke.py" "$temp" || { sed -E 's/\?token=[^[:space:]]+/?token=[redacted]/g' "$temp/host.log" |tail -16 >&2; exit 1; }
fi
if [[ -f "$temp/browser" ]]; then await_log DOT_APPROVAL_PASS; fi
if [[ -f "$temp/preview.json" ]]; then await_log DOT_UPGRADE_PASS; fi
await_log DOT_RECURRING_PASS
await_log DOT_STOP_BEFORE_DUE
stop
node -e 'const due=Date.parse(require(process.argv[1]).at); if(Date.now()>=due) throw Error("Host stopped too late"); console.log("Host stopped",new Date().toISOString()); setTimeout(()=>console.log("Restarting",new Date().toISOString()),due-Date.now()+1600)' "$temp/restart.json"
start
await_log DOT_RESTART_PASS
stop
plugin remove dsh-dot-assistant
"$dsh" --profile dot-smoke --dump-config > "$temp/after.yml"
! grep -q 'dsh-dot-assistant' "$temp/after.yml" || exit 1
echo DOT_UNINSTALL_PASS
