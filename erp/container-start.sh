#!/bin/sh
set -eu

if [ "$(id -u)" = 0 ]; then
  mkdir -p "$ERP_DATA_DIR"
  chown node:node "$ERP_DATA_DIR"
  chmod 0700 "$ERP_DATA_DIR"
  for file in erp.sqlite erp.sqlite-wal erp.sqlite-shm; do
    if [ -f "$ERP_DATA_DIR/$file" ]; then
      chown node:node "$ERP_DATA_DIR/$file"
      chmod 0600 "$ERP_DATA_DIR/$file"
    fi
  done
  exec setpriv --reuid=node --regid=node --init-groups -- node /app/server.mjs
fi

exec node /app/server.mjs
