#!/bin/sh
set -e
# İlk açılışta (veritabanı yokken) DEMO_SEED=1 ise demo verisini yükle.
# demo:reset production'da bilerek çalışmaz; burada yalnız boş veritabanına, tek seferlik çalışır.
if [ "${DEMO_SEED:-0}" = "1" ] && [ ! -f /app/data/komsudan.db ]; then
  echo "Demo verisi yükleniyor (ilk açılış)…"
  NODE_ENV=development npm run demo:reset
fi

# Sunucu root olarak ÇALIŞMAZ: root yalnız diski hazırlar, sonra yetkisiz `node` kullanıcısına geçilir.
# Railway / compose volume'ü root sahipli bağlanır; bu yüzden sahiplik her açılışta node'a verilir.
if [ "$(id -u)" = "0" ] && id node >/dev/null 2>&1 && command -v setpriv >/dev/null 2>&1; then
  mkdir -p /app/data
  chown -R node:node /app/data /app/.next
  exec setpriv --reuid=node --regid=node --init-groups env HOME=/home/node "$@"
fi
echo "Uyarı: yetki düşürülemedi (setpriv veya node kullanıcısı yok); süreç mevcut kullanıcıyla çalışıyor."
exec "$@"
