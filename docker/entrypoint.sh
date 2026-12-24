#!/bin/sh
set -e
# İlk açılışta (veritabanı yokken) DEMO_SEED=1 ise demo verisini yükle.
# demo:reset production'da bilerek çalışmaz; burada yalnız boş veritabanına, tek seferlik çalışır.
if [ "${DEMO_SEED:-0}" = "1" ] && [ ! -f /app/data/komsudan.db ]; then
  echo "Demo verisi yükleniyor (ilk açılış)…"
  NODE_ENV=development npm run demo:reset
fi
exec "$@"
