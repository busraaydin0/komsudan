#!/bin/sh
set -e

# JWT_SECRET verilmediyse (ör. jüri .env oluşturmadan `docker compose up` dedi): ilk açılışta rastgele
# üret, kalıcı diske yaz, sonraki açılışlarda aynısını kullan. Railway gibi ortamlarda kendi değişkenin geçerli.
if [ "${#JWT_SECRET}" -lt 32 ]; then
  mkdir -p /app/data
  if [ ! -s /app/data/.jwt_secret ]; then
    node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > /app/data/.jwt_secret
    chmod 600 /app/data/.jwt_secret
    echo "JWT_SECRET verilmedi: rastgele üretildi ve /app/data/.jwt_secret dosyasına kaydedildi."
  fi
  JWT_SECRET="$(cat /app/data/.jwt_secret)"
  export JWT_SECRET
fi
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
