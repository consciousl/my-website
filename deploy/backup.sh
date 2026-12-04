#!/usr/bin/env bash
# 简单的 JSON 数据备份脚本。建议以 root 身份通过 cron 每天执行。
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/knowledge-blog}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/knowledge-blog}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"

install -d -m 700 "$BACKUP_DIR"

if [[ ! -f "$APP_DIR/data/posts.json" ]]; then
  echo "找不到 $APP_DIR/data/posts.json，跳过备份" >&2
  exit 1
fi

cp --preserve=mode,timestamps "$APP_DIR/data/posts.json" "$BACKUP_DIR/posts-$STAMP.json"
find "$BACKUP_DIR" -type f -name 'posts-*.json' -mtime "+$KEEP_DAYS" -delete

echo "备份完成：$BACKUP_DIR/posts-$STAMP.json"
