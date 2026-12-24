# Teslim ve çalıştırma (Docker)

Komşudan tek bir Node.js sunucusudur (Next.js `next start`) ve veriyi SQLite dosyasında (`data/`) tutar.
Serverless platformlarda (Vercel vb.) çalışmaz; kalıcı diski olan bir makine ister.

## 1. Docker ile (önerilen, tek komut)

Gerekenler: Docker Desktop (Mac/Windows) veya Docker Engine (Linux).

```bash
cp .env.example .env
# .env içinde JWT_SECRET'i doldur (en az 32 karakter):
#   openssl rand -hex 32
docker compose up --build
```

Tarayıcıda: http://localhost:3000

- İlk açılışta demo hesapları ve siparişleri kendiliğinden yüklenir (`DEMO_SEED=1`, yalnız veritabanı boşsa).
- Giriş kodu ekranda görünür (`OTP_ECHO=1`): gerçek SMS sağlayıcısı bağlı değildir.
- Veriler `komsudan-data` adlı Docker volume'unda kalır. Demoyu sıfırdan başlatmak için:
  `docker compose down -v && docker compose up`

Demo hesapları:

| Rol | Telefon |
|---|---|
| Müşteri | 5321100090 |
| Hizmet veren (Elif) | 5321100001 |
| Hizmet admini | 5321100099 |
| Süper admin (itiraz kararı) | 5321100098 |

Demo 08:00–17:00 arasında en iyi sonucu verir (acil teslim bugün alım ister).

## 2. Docker olmadan

Node.js 22 gerekir.

```bash
npm ci
cp .env.example .env   # JWT_SECRET doldur, WALLET_PENDING_WAIT_MS=60 ekle
npm run demo:reset
npm run dev            # http://localhost:3000
```

Testler: `npm run check` (lint, typecheck, vitest, knip).

## 3. Telefonda uygulama gibi (PWA)

Uygulamanın manifesti, ikonu ve service worker'ı vardır. HTTPS adresinde açılınca:

- iPhone: Safari → Paylaş → **Ana Ekrana Ekle**. Telefon bildirimi yalnız böyle eklenince gelir (iOS 16.4+).
- Android: Chrome → **Uygulamayı yükle**.

Konum, kamera, bildirim ve yüz/parmak izi tarayıcıda yalnız HTTPS'te (veya `localhost`'ta) çalışır.
Sunucuya koyarken önüne HTTPS veren bir ters vekil (ör. Caddy) koy ve `COOKIE_SECURE`'u kaldır
(production + HTTPS'te çerez otomatik güvenli olur). Telefon bildirimi için `VAPID_*` anahtarlarını üret:
`npx web-push generate-vapid-keys`.

## 4. Simülasyon olan kısımlar (jüriye açıkça)

- **SMS:** kod ekranda gösterilir; gerçek SMS sağlayıcısı yok.
- **Ödeme:** bakiye ve çekim simülasyondur; gerçek para hareketi yok.
- **KVKK / koşullar:** bitirme projesi kapsamında taslaktır; hukuki danışmanlık yerine geçmez.
