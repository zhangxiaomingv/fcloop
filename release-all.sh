#!/usr/bin/env bash
# 三端统一发布：引擎 + Skill → GitHub fcloop；网站 → GitHub fcloop-site + fcloop.com
# 用法：./release-all.sh ["提交说明"]    （不传说明则用 "release: vX.Y.Z"）
set -euo pipefail
export FCLOOP_RELEASE_RUNNING=1  # 防止 post-commit 钩子递归触发

KIT_DIR="$(cd "$(dirname "$0")" && pwd)"
SITE_DIR="${SITE_DIR:-$HOME/fc-engine-site}"
PROXY="${HTTPS_PROXY:-http://127.0.0.1:7892}"
WRANGLER="${WRANGLER:-$HOME/ai-relay/node_modules/.bin/wrangler}"
SKILL_LINK="$HOME/.claude/skills/fcloop"
msg="${1:-}"

cd "$KIT_DIR"
VER="$(node -p "require('./package.json').version")"
KIT_VER="$(node -p "require('./fc-kit.json').version")"
if [ "$VER" != "$KIT_VER" ]; then
  echo "版本不一致：package.json=$VER  fc-kit.json=$KIT_VER，请先改一致" >&2
  exit 1
fi
echo "== 发布 fcloop v$VER"

# Skill 版本标记 + 网站 Worker 版本号同步；Skill 用软链指向引擎仓库
sed -i -E "s/<!-- skill-version: [^>]* -->/<!-- skill-version: $VER -->/" "$KIT_DIR/skill/fcloop/SKILL.md"
if [ ! -f "$SITE_DIR/worker/index.js" ]; then
  echo "找不到站点目录：$SITE_DIR" >&2
  exit 1
fi
perl -0pi -e "s/const SITE_VERSION = '[^']*';/const SITE_VERSION = '$VER';/" "$SITE_DIR/worker/index.js"
mkdir -p "$HOME/.claude/skills"
if [ ! -L "$SKILL_LINK" ] && [ -e "$SKILL_LINK" ]; then
  echo "警告：$SKILL_LINK 不是软链，未覆盖（请手动处理）" >&2
else
  ln -sfn "$KIT_DIR/skill/fcloop" "$SKILL_LINK"
fi
node --check "$SITE_DIR/worker/index.js"

# 1) 引擎 + Skill
if [ "${SKIP_TEST:-0}" != "1" ]; then npm test --silent; fi
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "${msg:-release: v$VER}"
fi
if git rev-parse -q --verify "refs/tags/v$VER" >/dev/null; then
  echo "tag v$VER 已存在，跳过打标（新版本请先升版本号）"
else
  git tag -a "v$VER" -m "fcloop v$VER"
fi
HTTPS_PROXY="$PROXY" HTTP_PROXY="$PROXY" git push origin master --tags

# 2) 网站 + Worker
cd "$SITE_DIR"
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "${msg:-release: v$VER}"
fi
HTTPS_PROXY="$PROXY" HTTP_PROXY="$PROXY" git push origin master
"$WRANGLER" deploy

# 3) 线上校验
sleep 2
ONLINE="$(curl -s -m 15 https://fcloop.com/api/status | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).version||"")}catch{console.log("")}})')"
if [ "$ONLINE" != "$VER" ]; then
  echo "校验失败：线上版本 '$ONLINE' != v$VER" >&2
  exit 1
fi
echo "== 三端已同步 v$VER：GitHub fcloop + GitHub fcloop-site + fcloop.com；Skill -> $SKILL_LINK"
