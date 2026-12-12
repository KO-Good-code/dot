#!/usr/bin/env bash
# Reproduce a first-time DSH Web session with a synthetic workspace and no real credentials.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d "${TMPDIR:-/tmp}/dot-journey.XXXXXXXX")"
trap 'rm -rf -- "$temp"' EXIT
export HOME="$temp/home" DSH_HOME="$temp/dsh" XDG_DATA_HOME="$temp/data" XDG_CACHE_HOME="$temp/cache" npm_config_cache="$temp/npm"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
mkdir -p "$HOME/Atlas" "$HOME/Orchid" "$DSH_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
if [[ -z "${DSH_BIN:-}" ]]; then
  npm install --prefix "$temp/runtime" --no-audit --no-fund @deepseek-ai/dsh@0.2.2-rc.5
  export DSH_BIN="$temp/runtime/node_modules/.bin/dsh"
fi
[[ "$("$DSH_BIN" --version)" == '0.2.2-rc.5' ]]
"$DSH_BIN" --profile dot-flow --from-default-profile web --dump-config > "$temp/base.yml"
if [[ "${DOT_GIT:-0}" == 1 ]]; then
  # Disposable local Git transport test. Nothing is pushed or published.
  repo="$temp/dot"
  mkdir "$repo"
  (cd "$root" && cp -R src ui scripts test assets README.md README.en.md RELEASE.md REVISION.md CHANGELOG.md LICENSE cordis.patch.yml package.json package-lock.json .gitignore "$repo")
  (
    cd "$repo"
    git init -q
    git add .
    GIT_AUTHOR_DATE='2026-12-12T00:00:00Z' GIT_COMMITTER_DATE='2026-12-12T00:00:00Z' git -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm 'dot local transport test'
  )
  rev="$(git -C "$repo" rev-parse HEAD)"
  install="git+file://$repo#$rev"
  echo "Local Git revision $rev"
else
  if [[ -n "${DOT_TGZ:-}" ]]; then install="$DOT_TGZ"
  else
    (cd "$root" && npm pack --silent --pack-destination "$temp")
    install="$temp/dsh-dot-assistant-1.0.1.tgz"
  fi
  sha256sum "$install"
fi
"$DSH_BIN" plugin --profile dot-flow add "$install" --store-dir "$temp/store" --cache-dir "$temp/pnpm-cache" > "$temp/install.log" 2>&1 || { tail -30 "$temp/install.log"; exit 1; }
"$DSH_BIN" plugin --profile dot-flow peers check
target="$DSH_HOME/profiles/dot-flow"
cmp "$target/node_modules/dsh-dot-assistant/src/client.js" "$root/src/client.js"
cmp "$target/node_modules/dsh-dot-assistant/src/index.mjs" "$root/src/index.mjs"
if [[ "${DOT_GIT:-0}" == 1 ]]; then
  grep -q "$rev" "$target/pnpm-lock.yaml"
  echo DOT_GIT_PASS
fi
cd "$HOME/Atlas"
python3 -u "$root/scripts/journey.py" "$temp" "${1:-zh-CN}" "${2:-model}"

