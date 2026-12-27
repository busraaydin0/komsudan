# Teslim ve çalıştırma (Docker)

Komşudan tek bir Node.js sunucusudur (Next.js `next start`) ve veriyi SQLite dosyasında (`data/`) tutar.
Serverless platformlarda (Vercel vb.) çalışmaz; kalıcı diski olan bir makine ister.

## 1. Docker ile (önerilen, tek komut)

Gerekenler: **Docker Desktop** (Mac veya Windows) ya da Docker Engine + Compose eklentisi (Linux).
Başka hiçbir şey kurmak gerekmez (Node.js, npm vb. konteynerin içinde).

**Mac / Linux (Terminal):**
```bash
cd komsudan
docker compose up --build
```

**Windows (PowerShell veya Komut İstemi):**
```powershell
cd komsudan
docker compose up --build
```

`.env` dosyası gerekmez: `JWT_SECRET` verilmezse konteyner ilk açılışta rastgele bir anahtar üretir ve
`komsudan-data` volume'una kaydeder (sonraki açılışlarda aynısını kullanır). Kendi anahtarını vermek
istersen `.env.example`'ı `.env` olarak kopyalayıp `JWT_SECRET=` satırını doldur.

Windows notları:
- Docker Desktop WSL 2 altyapısıyla çalışır; ilk kurulumda Docker Desktop bunu kendisi önerir.
- İlk derleme internet bağlantısıyla birkaç dakika sürer (Node imajı ve bağımlılıklar iner).
- Kabuk betikleri `.gitattributes` ile LF satır sonunda tutulur; depoyu Windows'ta `git clone` ile
  almak da sorun çıkarmaz.

Tarayıcıda: http://localhost:3000

- İlk açılışta demo hesapları ve siparişleri kendiliğinden yüklenir (`DEMO_SEED=1`, yalnız veritabanı boşsa).
- Giriş kodu ekranda görünür (`OTP_ECHO=1`): gerçek SMS sağlayıcısı bağlı değildir.
- Veriler `komsudan-data` adlı Docker volume'unda kalır. Demo siparişlerinin saatleri **ilk açılış anına** göre
  kurulur (bekleyen talep 6 saat sonra düşer). Sunumdan hemen önce sıfırdan başlat:
  `docker compose down -v && docker compose up`
- İmaj `next start` ile **production** modunda çalışır. Bu yüzden:
  - bekleyen kazanç her zaman **24 saatte** kullanılabilir olur (`WALLET_PENDING_WAIT_MS` yok sayılır);
    60 sn'lik canlı demo için Docker'sız `npm run dev` kullan (bölüm 2);
  - geliştirmeye özel "pilot onay" ve "hediye bakiyesi" düğmeleri görünmez (demo hesaplar zaten hazır).

Demo hesapları:

| Rol | Telefon |
|---|---|
| Müşteri | 5321100090 |
| Hizmet veren (Elif) | 5321100001 |
| Hizmet admini | 5321100099 |
| Süper admin (itiraz kararı) | 5321100098 |

Demo pazartesi–cumartesi 08:00–17:00 arasında en iyi sonucu verir (acil teslim bugün alım ister).
Adım adım jüri senaryosu: [DEMO_SENARYOSU.md](DEMO_SENARYOSU.md).

## 2. Docker olmadan

Node.js 20.9+ gerekir (22 önerilir).

```bash
npm ci
cp .env.example .env   # JWT_SECRET doldur (openssl rand -hex 32); WALLET_PENDING_WAIT_MS=60 ekle
# Windows: copy .env.example .env
npm run demo:reset
npm run dev            # http://localhost:3000 (reset'ten sonra başlat)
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
