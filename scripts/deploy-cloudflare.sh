#!/usr/bin/env bash
set -e

echo "=== [1/5] 检查环境与基础配置 ==="
echo "Node Version: $(node -v)"
echo "NPM Version: $(npm -v)"
echo "Current User: $(whoami 2>/dev/null || id -u 2>/dev/null || echo 'unknown')"

if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  echo "错误: 缺少 CLOUDFLARE_API_TOKEN 环境变量，请在 CI 密钥配置或运行环境中注入。" >&2
  exit 1
fi
export CLOUDFLARE_API_TOKEN
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-c9bd81d548281ed42de6ced9c0eaa9cd}"
export CI=true

# 配置国内 npm 镜像源加速下载
npm config set registry https://registry.npmmirror.com

echo "=== [2/5] 隔离安装用户级 pnpm 与 wrangler ==="
# 配置用户级全局目录，彻底避免 CI 非 root 运行环境报 EACCES: permission denied
mkdir -p "$HOME/.npm-global"
npm config set prefix "$HOME/.npm-global"
export PATH="$HOME/.npm-global/bin:$PATH"

# 安装全平台全 Node 版本 (18/20/22) 兼容的 pnpm 与 wrangler@3
npm install -g pnpm@9.15.5 wrangler@3 --registry=https://registry.npmmirror.com

echo "pnpm version: $(pnpm -v)"
echo "wrangler version: $(wrangler -v)"

echo "=== [3/5] 安装项目依赖 ==="
pnpm config set engine-strict false
pnpm install --no-frozen-lockfile

echo "=== [4/5] 构建 contracts 与 console-web ==="
pnpm --filter @jingcang/contracts build
pnpm --filter @jingcang/console-web build

# 确保 SPA 路由重定向规则
if [ ! -f apps/console-web/dist/_redirects ]; then
  echo "/* /index.html 200" > apps/console-web/dist/_redirects
fi

echo "=== [5/5] 发布至 Cloudflare Pages ==="
BRANCH="${GITEE_BRANCH:-}"
if [ -z "$BRANCH" ] || [ "$BRANCH" = "HEAD" ]; then
  BRANCH="$(git branch --show-current 2>/dev/null || true)"
fi
if [ -z "$BRANCH" ] || [ "$BRANCH" = "HEAD" ]; then
  BRANCH="main"
fi

echo "目标构建分支: $BRANCH"

if [ "$BRANCH" = "main" ]; then
  echo ">>> 发布 PC 测试项目到 Cloudflare Pages (jingcang-pc)..."
  wrangler pages deploy apps/console-web/dist --project-name jingcang-pc --branch main --commit-dirty
else
  echo ">>> 发布移动端项目到 Cloudflare Pages (jingcang-mobile)..."
  wrangler pages deploy apps/console-web/dist --project-name jingcang-mobile --branch "$BRANCH" --commit-dirty
fi

echo "=== 部署任务圆满完成！==="
