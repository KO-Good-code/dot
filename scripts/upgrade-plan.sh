#!/usr/bin/env bash
# Upgrade an actual pending native plan using two reviewed local packages.
set -euo pipefail
: "${DSH_BIN:?absolute dsh path}" "${DOT_PREVIEW:?old tgz}" "${DOT_TGZ:?1.0.1 tgz}"
case "$(sha256sum "$DOT_PREVIEW"|cut -d' ' -f1)" in
  8bed58a3399330b5ecf08574de91be7d1fcbe9ff1bf129c0db66ad742735f03d) old=0.1.0 ;;
  c8ceb9ab721dc7e252797658ac1887c069eb9d037033ed13ae5febc5de2a60ce) old=1.0.0 ;;
  *) echo 'Unknown prior package' >&2; exit 1 ;;
esac
temp="$(mktemp -d "${TMPDIR:-/tmp}/dot-plan.XXXXXXXX")"
stop(){ if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; unset pid; fi; }
cleanup(){ stop; rm -rf -- "$temp"; }
trap cleanup EXIT
export HOME="$temp/home" DSH_HOME="$temp/dsh" XDG_DATA_HOME="$temp/data" XDG_CACHE_HOME="$temp/cache" npm_config_cache="$temp/npm"
mkdir -p "$HOME" "$DSH_HOME" "$XDG_CACHE_HOME" "$XDG_DATA_HOME" "$temp/work"
[[ "$("$DSH_BIN" --version)" == 0.2.2-rc.5 ]]
sha256sum "$DOT_TGZ"
"$DSH_BIN" --profile dot-plan --from-default-profile web --dump-config > "$temp/base.yml"
install_dot(){
  "$DSH_BIN" plugin --profile dot-plan add "$1" --store-dir "$temp/store" --cache-dir "$temp/cache-pnpm" > "$temp/install.log" 2>&1 || { tail -16 "$temp/install.log"; exit 1; }
  node -e 'if(require(process.argv[1]).version!==process.argv[2])process.exit(1)' "$DSH_HOME/profiles/dot-plan/node_modules/dsh-dot-assistant/package.json" "$2"
}
cat > "$temp/probe.mjs" <<'PROBE'
import { randomUUID } from 'node:crypto'
import { existsSync,readFileSync,writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
export const name='dot-plan-test'
export const inject=['tools','sessionController','agents','sessions','approval','schedule']
const file=name=>fileURLToPath(new URL('./'+name,import.meta.url))
export function apply(ctx){
  assert.equal(process.env.DSH_HOME,file('dsh'))
  assert.match(file('work'),/dot-plan\.[\w]+\/work$/)
  const id='dot-test-'+randomUUID()
  ctx.on('approval/request',(req,next)=>req.callId===id?'allowed-once':next(),{prepend:true})
  async function check(){
    if(!existsSync(file('saved.json'))){
      const {sessionId}=await ctx.sessionController.create({cwd:file('work'),agentPreset:'standard'})
      const agent=ctx.agents.get(sessionId)
      const at=new Date(Date.now()+10000).toISOString().replace(/\.\d+Z$/,'Z')
      agent.session.append('turn/start',{turn:1})
      const args={at,text:'synthetic carry-over'}
      const result=(await ctx.tools.execute({agent,signal:AbortSignal.timeout(15000),calls:[
        {type:'tool-call',id,name:'dot_remind_at',arguments:JSON.stringify(args)}
      ]})).results[0].result
      agent.session.append('turn/end',{turn:1,reason:{kind:'completed'}})
      await ctx.sessions.flush(agent.session)
      const saved=JSON.parse(result.value)
      assert.ok(saved.ok && saved.id)
      assert.equal((await ctx.schedule.catalog()).find(x=>x.id===saved.id).lastDelivery,undefined)
      writeFileSync(file('saved.json'),JSON.stringify({id:saved.id,sessionId,at}))
      console.log('DOT_NATIVE_SAVED',at)
      return
    }
    const saved=JSON.parse(readFileSync(file('saved.json')))
    assert.ok(ctx.get('dotAssistant'))
    const {listSessionReminders}=await import(new URL('./dsh/profiles/dot-plan/node_modules/dsh-dot-assistant/src/schedule.mjs',import.meta.url))
    for(let i=0;i<100;i++){
      const rows=listSessionReminders(await ctx.schedule.catalog(),saved.sessionId)
      if(rows.length===1&&rows[0].lastDeliveredAt){
        assert.equal(rows[0].id,saved.id)
        assert.equal(rows[0].status,'ended')
        assert.ok(Date.parse(rows[0].lastDeliveredAt)>=Date.parse(saved.at))
        assert.ok((await ctx.sessionController.resolveAgent(saved.sessionId)).agent)
        console.log('DOT_NATIVE_UPGRADE_PASS',saved.at,rows[0].lastDeliveredAt)
        return
      }
      await wait(200)
    }
    throw Error('missing receipt')
  }
  setTimeout(()=>check().catch(e=>console.error('DOT_PLAN_FAILED',e)),1600)
}
PROBE
probe="$(node -p 'JSON.stringify(process.argv[1])' "$temp/probe.mjs")"
printf '%s\n' '- id: ui-settings-models' '  config:' '    credentialOnboarding: false' '- insert:' '    - id: dot-test' "      name: $probe" > "$temp/patch.yml"
run_host(){
  env -i PATH="$PATH" HOME="$HOME" DSH_HOME="$DSH_HOME" XDG_DATA_HOME="$XDG_DATA_HOME" XDG_CACHE_HOME="$XDG_CACHE_HOME" "$DSH_BIN" --profile dot-plan --patch "$temp/patch.yml" --no-open --host 127.0.0.1 --port 0 > "$temp/host.log" 2>&1 &
  pid=$!
  for i in $(seq 1 240); do
    if grep -q "$1" "$temp/host.log"; then grep "$1" "$temp/host.log"; stop; return 0; fi
    if grep -q DOT_PLAN_FAILED "$temp/host.log" || ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep .2
  done
  sed -E 's/\?token=[^[:space:]]+/?token=[redacted]/g' "$temp/host.log"|tail -22
  exit 1
}
echo "Plan upgrade $old -> 1.0.1"
install_dot "$DOT_PREVIEW" "$old"
run_host DOT_NATIVE_SAVED
node -e 'const deadline=Date.parse(require(process.argv[1]).at); if(Date.now()>=deadline) throw Error("late stop"); console.log("Host stopped",new Date().toISOString()); setTimeout(()=>{},deadline-Date.now()+1300)' "$temp/saved.json"
install_dot "$DOT_TGZ" 1.0.1
"$DSH_BIN" plugin --profile dot-plan peers check
run_host DOT_NATIVE_UPGRADE_PASS
