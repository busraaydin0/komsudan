# Komşudan: güvenlik, ağ ve mimari (jüri hazırlığı)

Bu belge **koddaki duruma** göre yazıldı (güvenlik sertleştirmesi `e53938c` dahil). Her iddianın yanında dosya yolu var. Kodda olmayan bir şey için "var" denmez; eksikler **Sonraki adım** diye işaretli.

Okuma sırası: önce §6 (zayıf noktalar), sonra §5 (sorular), kalan bölümler ayrıntı.

İçindekiler:
1. [Mimari](#1-mimari)
2. [Ağ katmanı](#2-ağ-katmanı)
3. [Güvenlik](#3-güvenlik)
4. [OWASP Top 10 (2021) eşlemesi](#4-owasp-top-10-2021-eşlemesi)
5. [Hocanın sorabileceği sorular](#5-hocanın-sorabileceği-sorular)
6. [Zayıf noktalar ve dürüst cevaplar](#6-zayıf-noktalar-ve-dürüst-cevaplar)
7. [Sonraki adımlar](#7-sonraki-adımlar)
8. [Sunumdan önce 5 dakikalık kontrol](#8-sunumdan-önce-5-dakikalık-kontrol)

---

## 1. Mimari

**Tek cümle:** Tek bir Docker konteynerinde çalışan Next.js uygulaması (arayüz + JSON API birlikte), yanında aynı diskte duran SQLite dosyası ve fotoğraflar. HTTPS'i Railway'in önündeki proxy veriyor.

### 1.1 Katman şeması

```mermaid
flowchart TB
  subgraph Istemci["Telefon / tarayıcı (PWA)"]
    UI["React 19 arayüz<br/>src/components/**"]
    SW["Service worker<br/>public/sw.js"]
  end

  subgraph Railway["Railway"]
    EDGE["Edge proxy<br/>DNS + TLS sonlandırma<br/>sertifika Railway'de"]
    subgraph Konteyner["Docker konteyneri (node:22, next start, :3000, kullanıcı: node)"]
      PROXY["Proxy (eski adıyla middleware)<br/>src/proxy.ts<br/>CSP nonce + CSRF Origin kontrolü"]
      PAGES["App Router sayfaları<br/>src/app/**/page.tsx"]
      API["API route handler'ları<br/>src/app/api/**/route.ts"]
      AUTH["Kimlik / yetki<br/>src/lib/auth"]
      VAL["Zod doğrulama<br/>src/lib/validation"]
      SVC["İş kuralları<br/>src/lib/services"]
      MOD["Mesaj moderasyonu<br/>src/lib/moderation"]
      DBL["Veri erişimi<br/>src/lib/db (better-sqlite3)"]
    end
    VOL[("Kalıcı disk /app/data<br/>komsudan.db (SQLite, WAL)<br/>uploads/ (fotoğraflar)")]
  end

  PUSH["Tarayıcının push servisi<br/>(Google FCM / Mozilla / Apple)"]
  OSRM["router.project-osrm.org<br/>(yürüyüş rotası)"]
  TILES["tiles.openfreemap.org<br/>(harita karoları)"]

  UI -- "HTTPS (TLS)" --> EDGE
  EDGE -- "düz HTTP, Railway iç ağı<br/>X-Forwarded-Proto: https" --> PROXY
  PROXY --> PAGES
  PROXY --> API
  API --> AUTH --> VAL --> SVC
  SVC --> MOD
  SVC --> DBL --> VOL
  SVC -- "web-push, VAPID imzalı,<br/>içerik şifreli (HTTPS)" --> PUSH
  PUSH -- "işletim sisteminin<br/>açık tuttuğu bağlantı" --> SW
  SVC -- "HTTPS (sunucudan)" --> OSRM
  UI -- "HTTPS (tarayıcıdan)" --> TILES
```

Katman kuralı (`docs/mimari.md`): `route.ts` yalnız HTTP + yetki + zod yapar; iş kuralı `src/lib/services`'te, SQL yalnız `src/lib/db`'de. `src/server/` yok.

### 1.2 Bir isteğin yaşam döngüsü: sipariş verme (`POST /api/orders`)

```mermaid
sequenceDiagram
  autonumber
  participant T as Telefon (PWA)
  participant E as Railway edge
  participant X as proxy.ts
  participant R as route.ts
  participant A as auth
  participant Z as zod
  participant S as orderService
  participant D as SQLite
  participant P as Push servisi

  T->>E: POST /api/orders (TLS, çerezler: komsu_at / komsu_sid)
  E->>X: HTTP :3000 + X-Forwarded-Proto
  X-->>T: Origin başka siteyse 403 CSRF_BLOCKED
  X->>R: istek geçer
  R->>A: requireReadyAccount()
  A->>A: JWT doğrula (yalnız HS256, iss/aud), yoksa oturum çerezi
  A->>D: kullanıcıyı DB'den oku (rol, silinmiş mi, token iptal edilmiş mi)
  A-->>R: ad + kimlik + cihaz kilidi tamam değilse 403
  R->>Z: parseBody(createOrderSchema), gövde en fazla 64 KB
  Z-->>R: hatalıysa 400, büyükse 413
  R->>S: createOrder(body, user.id)
  S->>D: kontroller: admin mi, kendine mi, engelli mi, askıda mı, kapasite, pencere
  S->>S: fiyatı sunucu hesaplar (istemciden tutar gelmez)
  S->>D: BEGIN; orders + order_items + randevular; COMMIT
  S->>D: notifications satırı
  S-->>P: web-push (beklenmez; hata siparişi bozmaz)
  R-->>T: 201 { data: { order } }
```

Adım adım, kodla:

| Adım | Ne olur | Dosya |
|---|---|---|
| 1 | İstemci `fetch` ile JSON gönderir; çerezler aynı kökene otomatik gider | `src/lib/api.ts` |
| 2 | Edge TLS'i açar, isteği konteynerin 3000 portuna düz HTTP olarak iletir | Railway (kod dışı) |
| 3 | Proxy, production'da `/api` yazma isteğinin `Origin`'i kendi host'umuz değilse veya `Sec-Fetch-Site: cross-site` ise 403 döner (CSRF) | `src/proxy.ts`, `src/lib/http/securityHeaders.ts` (`isCrossSiteWrite`) |
| 4 | Next.js isteği `POST` fonksiyonuna yönlendirir | `src/app/api/orders/route.ts` |
| 5 | `requireReadyAccount` → `requireAuth` → `getAuth`: önce `Authorization: Bearer`, sonra `komsu_at` (JWT), sonra `komsu_sid` (oturum). Kullanıcı **her istekte DB'den** okunur; rol token'dan değil DB'den gelir, silinmiş hesap ve çıkıştan önce imzalanmış token reddedilir. Ad, kimlik beyanı ve cihaz kilidi yoksa 403 | `src/lib/auth/middleware.ts`, `src/lib/auth/routeAccount.ts`, `src/lib/services/authService.ts` (`loadUserForAccess`) |
| 6 | Gövde en fazla 64 KB okunur (akış kesilir), sonra zod şemasından geçer; tanımsız alanlar atılır, adres 5–200, not ≤500 karakter, tarih/saat biçimi zorunlu | `src/lib/http/body.ts`, `src/lib/validation/parse.ts`, `src/lib/validation/order.schema.ts` |
| 7 | İş kuralları: admin sipariş veremez, kendine sipariş yok, engellenmiş veren yok, askıdaki verene yok, kapasite ve takvim penceresi geçerli olmalı | `src/lib/services/orderService.ts` (`createOrder`, `createLaundryOrder`, `validateWindows`) |
| 8 | Tutar sunucuda `provider_prices` tablosundan hesaplanır | `quoteForProviderOrder` (`orderService.ts`), `src/lib/pricingServer.ts` |
| 9 | Sipariş, kalemler ve randevular **tek transaction'da** yazılır | `insertPendingOrder` → `runOrderTx` (`src/lib/db/orders.ts`) |
| 10 | Bildirim satırı yazılır, telefon bildirimi arkada gönderilir (`void`) | `src/lib/services/notificationService.ts` (`pushTo`), `src/lib/services/pushService.ts` |
| 11 | Cevap zarfı `{ data }` ya da `{ error: { code, message } }`; hata pino ile loglanır, iç hata ayrıntısı istemciye gitmez | `src/lib/http/response.ts` |

### 1.3 Veri modeli özeti

Şema `db/migrations/0001…0015.sql`. Uygulama açılırken eksik migration'lar sırayla uygulanır (`src/lib/db/migrate.ts`, kayıt `schema_migrations`). SQLite ayarları: WAL, `foreign_keys=ON`, `busy_timeout=5000` (`src/lib/db/client.ts`).

| Grup | Tablolar | Not |
|---|---|---|
| Kimlik | `users`, `otp_codes`, `sessions`, `refresh_tokens` | Rol + `super_admin` bayrağı `users`'ta; `users.tokens_revoked_at` (0016) çıkışta access JWT'leri iptal eder. OTP **HMAC-SHA256** (sunucu anahtarıyla), refresh ve oturum token'ı **SHA-256 özeti** olarak saklanır. |
| Hizmet veren | `providers`, `provider_profiles`, `service_packages`, `provider_prices`, `provider_addon_prices`, `provider_capacity_settings`, `provider_capacity_days`, `provider_stats`, `availability_slots` | Askı alanları `provider_profiles`'ta (0005). |
| Sipariş | `orders`, `order_items`, `order_status_history`, `appointments`, `handoff_codes`, `delivery_override_requests`, `disputes` | Durum makinesi `src/lib/status.ts`. Kapı adresi `orders.door_address` (0011). |
| Para (simülasyon) | `payments`, `wallets`, `wallet_ledger`, `wallet_pending_earnings` | Her hareket deftere yazılır. Gerçek ödeme yok. |
| İletişim | `conversations`, `messages`, `message_moderation_events`, `message_reports`, `notifications`, `push_subscriptions`, `support_requests` | |
| Güven | `reviews`, `order_photos`, `gallery_photos`, `user_blocks`, `provider_reports`, `admin_audit` | Yönetim işlemleri `admin_audit`'e (kim, ne, neden). |
| KVKK | `account_exports` (indirme limiti), terms kabul alanları (0009), `users.deleted_at` (0007) | |

---

## 2. Ağ katmanı

**Tek cümle:** Telefon ile Railway arasındaki her şey TLS ile şifreli; TLS Railway'in edge proxy'sinde biter, oradan konteynere Railway'in iç ağında düz HTTP gider. Uygulama tek konteyner, tek port: 3000.

### 2.1 Bir isteğin katman katman yolculuğu

| Katman (TCP/IP ↔ OSI) | Ne oluyor | Kimin sorumluluğu |
|---|---|---|
| Uygulama (L7): **DNS** | Telefon `…up.railway.app` adını kendi çözücüsüne sorar (operatör DNS'i / DoH). Cevap Railway edge'inin IP adresidir. | Railway DNS |
| Taşıma (L4): **TCP** | Telefon edge'e 443 portundan TCP bağlantısı açar (üçlü el sıkışma). Telefon operatörün NAT'ı (çoğu zaman CGNAT) arkasındadır; bağlantıyı **hep telefon başlatır**. | İşletim sistemi + Railway |
| Sunum/oturum (L5–6): **TLS** | ClientHello içinde **SNI** ile alan adı gider, edge doğru sertifikayı seçer. ECDHE anahtar değişimi (ileri gizlilik). Modern tarayıcıda TLS 1.3 (1-RTT), eski cihazda TLS 1.2. **ALPN** ile HTTP/2 ya da HTTP/1.1 seçilir. | Railway edge (sertifika ve sürüm bizim kodumuzda değil) |
| Uygulama (L7): **HTTP** | Şifre çözülmüş istek edge'de okunur, `X-Forwarded-For`, `X-Forwarded-Proto` vb. başlıklar eklenir. | Railway edge |
| Ters vekil → konteyner | Edge isteği Railway iç ağında konteynerin **3000** portuna düz HTTP olarak iletir. | Railway |
| Konteyner | `next start` `0.0.0.0:3000`'i dinler (`Dockerfile`: `PORT=3000`, `HOSTNAME=0.0.0.0`). Süreç root değil, `node` kullanıcısıyla çalışır (`docker/entrypoint.sh`, `setpriv`). Önce `src/proxy.ts` (CSRF + CSP), sonra sayfa ya da `route.ts`. Yanıtlara güvenlik başlıkları eklenir (`next.config.ts`). | Bizim kod |
| Disk | SQLite dosyası ve fotoğraflar `/app/data` (Railway Volume). Ağ üzerinden DB yok; DB süreç içi kütüphane. | Bizim kod + Railway Volume |

### 2.2 TLS nerede biter, ne anlama gelir?

- TLS **edge'de** sonlanır. Konteyner sertifika taşımaz, özel anahtar bizde yoktur; yenilemeyi Railway yapar.
- Sonuç 1: Railway (edge) trafiği **düz metin olarak görebilir**. Platforma güveniyoruz; bu bulut PaaS'larda standart modeldir (Heroku, Render, Fly da aynı).
- Sonuç 2: Edge → konteyner hattı şifresiz HTTP'dir ama Railway'in iç ağındadır, internete açık değildir. Konteynerin kendi açık portu dışarıdan doğrudan erişilebilir değildir; tek giriş edge'dir.
- Sonuç 3: Uygulama isteğin HTTPS ile geldiğini **kendisi bilemez**, edge'in eklediği `X-Forwarded-Proto` başlığına bakar.

### 2.3 `X-Forwarded-Proto` ve çerezin `Secure` bayrağı

`src/lib/auth/cookies.ts` her çerez yazışında `x-forwarded-proto` başlığını okur ve `src/lib/auth/cookieSecure.ts`'e verir:

- `COOKIE_SECURE=1/0` verilmişse o kullanılır (zorla aç/kapat).
- `NODE_ENV !== production` ise `Secure` kapalı (localhost/LAN HTTP'de çerez düşmesin).
- Production'da başlığın **ilk değeri** `https` ise `Secure` açık.

Railway'de bu yüzden ek ayar gerekmez; çerez otomatik `Secure`. Başlık sahte gönderilse bile etkisi yalnız o cevabın çerez bayrağıdır; kimlik doğrulamayı etkilemez. Aynı başlık proxy'de CSP'ye `upgrade-insecure-requests` eklenip eklenmeyeceğini de belirler.

İstemci IP'si yalnız **hız sınırı** için kullanılır (`src/lib/http/rateLimit.ts`, `clientIp`): önce edge'in yazdığı `X-Real-IP`, yoksa `X-Forwarded-For`'un **en sağdaki** değeri (vekil gerçek IP'yi sona ekler; istemcinin yazdığı sahte değerler solda kalır). Yetki kararlarında IP kullanılmaz.

Çerez bayrakları: `HttpOnly`, `SameSite=Lax`, `Path=/`, üretimde `Secure` (`cookies.ts`).

### 2.4 Portlar

| Port | Nerede | Not |
|---|---|---|
| 443/TCP | Railway edge, internete açık | HTTPS |
| 80/TCP | Railway edge | HTTP→HTTPS yönlendirmesi platformda; kodda yok (bkz. §8 ile kontrol et) |
| 3000/TCP | Konteyner içi | `next start`; yalnız edge'den erişilir |
| Giden 443 | Konteyner → push servisleri, `router.project-osrm.org` | `src/lib/services/pushService.ts`, `src/lib/services/doorRouteService.ts` |

Yerelde `docker compose` 3000'i bilgisayara açar ve HTTP'dir (`COOKIE_SECURE=0`, `docker-compose.yml`).

### 2.5 Neden tek konteyner + SQLite, sınırları ne?

- **Neden:** Pilot tek mahalle (Çukurambar), birkaç hizmet veren ve onlarca kullanıcı. SQLite süreç içinde çalışır: ağ gecikmesi yok, ayrı DB sunucusu/şifresi yok, yedek tek dosya. `better-sqlite3` senkron olduğu için Node'un tek iş parçacığında iki istek aynı anda yazamaz; yarış durumları (çift kod denemesi, çift kabul) bu sayede basitleşir.
- **Sınır 1, tek replika:** Dosya bir diske bağlı; ikinci konteyner açılamaz, yatay ölçekleme yok. Yeniden başlatma/deploy sırasında kısa kesinti olur.
- **Sınır 2, tek yazar:** SQLite aynı anda tek yazma işlemi yapar (WAL ile okumalar engellenmez). Pilot yükünde sorun değil (`docs/performans.md`).
- **Sınır 3, yedek yok:** Railway Volume'ün otomatik yedeği bu projede ayarlı değil, kodda yedek işi yok. Disk silinirse veri gider. **Sonraki adım.**
- **Sınır 4, bellek içi durum:** IP bazlı OTP limitleri (`src/lib/http/rateLimit.ts`) ve teslim kodu dakika limiti (`src/lib/services/handoffService.ts`) süreç belleğinde (`Map`) tutulur; yeniden başlatmada sıfırlanır, çok replika olsa paylaşılmaz. Numara başına OTP limitleri ve 5 deneme / 3 tur kod kilidi DB'de, onlar kaybolmaz.

### 2.6 Telefon bildirimi (Web Push) ağda nasıl gider?

Sunucu telefona **doğrudan bağlanamaz**: telefon NAT arkasında, genel IP'si yok, uygulama kapalı olabilir. Bu yüzden arada tarayıcının push servisi var.

1. Kullanıcı izin verince tarayıcı `public/sw.js`'i kaydeder ve push servisine abone olur (`src/lib/push/client.ts`). Abonelik bir **endpoint URL** (ör. FCM adresi) ve iki anahtar içerir: `p256dh` (tarayıcının ECDH açık anahtarı) ve `auth` (16 baytlık gizli değer).
2. Abonelik `POST /api/push/subscribe` ile sunucuya yazılır (`push_subscriptions` tablosu, `src/lib/db/pushSubscriptions.ts`).
3. Bildirim olunca `web-push` kütüphanesi (`src/lib/services/pushService.ts`):
   - Mesajı `p256dh` + `auth` ile **uçtan uca şifreler** (RFC 8291, aes128gcm). Push servisi (Google/Apple/Mozilla) içeriği okuyamaz.
   - İsteği **VAPID** ile imzalar (RFC 8292): sunucunun özel anahtarıyla ES256 JWT. Push servisi "bu abonelik bu sunucuya ait" diye doğrular; başkası bizim abonelerimize bildirim atamaz.
   - Endpoint'e HTTPS POST atar. 404/410 gelirse abonelik silinir.
4. Push servisi, işletim sisteminin zaten açık tuttuğu kalıcı bağlantı üzerinden telefona iletir; `sw.js` `push` olayında bildirimi gösterir.

Anahtarlar ortam değişkeninde (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `src/lib/push/vapid.ts`); yoksa push kapalıdır, uygulama içi bildirim yine çalışır.

Bildirim metninde teslim kodu **yok**: kod yenilendiğinde "sipariş ekranından bak" denir (`notifyHandoffCodeRotated`, `notificationService.ts`). Kilit ekranında kod görünmez.

### 2.7 Gerçek zamanlılık: WebSocket yok, akıllı polling + push

- WebSocket/SSE yok. Bildirimler 6 sn'de bir (`src/lib/notificationsStore.ts`, `POLL_MS = 6000`); sipariş, mesaj ve katalog 12–15 sn'de bir çekilir (`src/components/OrderThread.tsx`, `ProviderOrderCard.tsx`, `docs/performans.md`).
- Sekme arka plandaysa polling **durur** (`visibilitychange`, `src/lib/api.ts` `useVisiblePolling`); uygulama kapalıyken Web Push devreye girer.
- Neden: tek konteyner + Next.js route handler'larıyla en basit, proxy dostu, bağlantı durumu tutmayan çözüm. Pilot ölçeğinde 6–15 sn gecikme kabul edilebilir.

### 2.8 Service worker, önbellek ve çevrimdışı

- `public/sw.js` **önbellek yapmaz** (sayfa CSP'si de almaz; proxy eşleşmesinden hariç): `fetch` olayında isteği olduğu gibi ağa iletir. Görevi push bildirimi göstermek, bildirime tıklayınca ilgili siparişi açmak ve ses tercihini tutmak.
- Çevrimdışı mod yok; çevrimdışıyken kullanıcıya uyarı bandı gösterilir (`src/components/OfflineBanner.tsx`). Bilinçli: sipariş, kod ve para verisi bayat gösterilmemeli.
- PWA: `src/app/manifest.ts` (standalone, "Ana Ekrana Ekle").
- Statik dosyalar (`/_next/static`) Next.js'in varsayılan uzun ömürlü `Cache-Control` başlığıyla tarayıcıda önbelleğe girer. Özel sipariş fotoğrafları `private, no-store` ile döner (`src/app/api/photos/[id]/route.ts`).

### 2.9 Dışarıya giden bağlantılar (egress) ve üçüncü taraflar

| Kim çağırır | Nereye | Ne gider |
|---|---|---|
| Sunucu | Push servisi (FCM / Mozilla / Apple) | Şifreli bildirim |
| Sunucu | `router.project-osrm.org` (varsayılan; `OSRM_BASE_URL` ile kendi sunucumuza çevrilebilir) | Yalnız iki koordinat: başlangıç ve hedef kapı (yol tarifi için, `doorRouteService.ts`) |
| Tarayıcı | `tiles.openfreemap.org` | Harita karosu istekleri (kullanıcının IP'si ve baktığı bölge) |

OSRM'e giden URL yapılandırmadan gelen host ve iki sayı çiftinden oluşur (`Number.isFinite` kontrolü), kullanıcı host seçemez; SSRF'e açık değil. Push endpoint'leri yalnız bilinen push servislerine izinli (§3.6). Kapı koordinatının açık demo sunucusuna gitmesi KVKK açısından not edilmeli (§3.10).

---

## 3. Güvenlik

### 3.1 Giriş: telefon + SMS kodu (OTP)

Dosyalar: `src/lib/auth/otp.ts`, `src/lib/services/authService.ts` (`requestOtp`, `checkOtp`, `verifyOtp`), `src/lib/db/auth.ts`, `src/lib/http/rateLimit.ts`.

| Özellik | Değer | Yer |
|---|---|---|
| Kod | 6 hane, `crypto.randomInt(0, 1_000_000)` (kriptografik rastgele, 10⁶ olasılık) | `requestOtp` |
| Saklama | Düz kod saklanmaz; **HMAC-SHA256**(sunucu anahtarı, `otp:telefon:kod`). DB sızsa bile anahtar olmadan kod çevrimdışı denenemez | `hashOtp` |
| Karşılaştırma | Sabit zamanlı (`timingSafeEqual` tabanlı `safeEqual`) | `checkOtp`, `src/lib/auth/safeEqual.ts` |
| Ömür | 5 dakika | `OTP_TTL_MS` |
| Deneme | Kod başına 5 yanlış, sonra yeni kod gerekir | `OTP_MAX_ATTEMPTS` |
| Numara başına limit (DB, kalıcı) | Dakikada 1, saatte 5 kod | `OTP_PER_MINUTE`, `OTP_PER_HOUR` |
| IP başına limit (bellek) | Kod isteği 10/dk ve 60/saat; doğrulama 60/10 dk; numara değişikliği kullanıcı başına 10/saat | `assertOtpRequestRate`, `assertOtpVerifyRate` |
| Tek kullanım | Doğru kod `consumed_at` ile tüketilir | `consumeOtp` |
| Saklama süresi | 24 saatten eski OTP satırları her kod isteğinde silinir | `purgeOtpsBefore` |
| Telefon | Yalnız TR cep (5XX…), normalize edilir | `src/lib/phone.ts` |
| Log | Numara maskeli (`532***0001`); kodun kendisi hiç loglanmaz | `maskPhone` |

**Kaba kuvvet hesabı:** Saatte en fazla 5 kod × 5 deneme = **25 tahmin/saat/numara**. Başarı olasılığı saatte 25 / 1.000.000 = %0,0025, günde ~%0,06. Numara limiti DB'de olduğu için IP değiştirmek bu hızı artırmaz; IP limiti ise tek ağdan çok numaraya SMS bombasını ve taramayı keser.

**SMS gerçek değil:** SMS sağlayıcısı bağlı değil. `OTP_ECHO=1` (veya development) iken kod cevapta `demoCode` olarak döner ve ekranda görünür (`echoOtp`); production'da bu mod açıksa açılışta bir uyarı loglanır. Railway demosunda `OTP_ECHO=1` açık (`docs/CANLIYA_ALMA.md`). Bu modda **adresi ve demo numarasını bilen herkes o hesaba girebilir**, demo süper admin dahil. Bu demo içindir; gerçek kullanımda `OTP_ECHO` kapatılır, SMS sağlayıcısı bağlanır, `DEMO_SEED` kapatılır.

### 3.2 Oturum: JWT + sunucu tarafı oturum

Dosyalar: `src/lib/auth/jwt.ts`, `src/lib/auth/cookies.ts`, `src/lib/auth/middleware.ts`, `db/migrations/0016_auth_tokens_revoked.sql`.

- **Access token:** JWT, içinde `sub`, `role`, `iss=komsudan`, `aud=komsudan-app`, `iat`, `exp`. Ömür **15 dk**. `komsu_at` çerezi.
- **Doğrulama sabit:** `jwtVerify(..., { algorithms: ["HS256"], issuer, audience, requiredClaims: ["sub","iat","exp"] })`. Başlıktaki `alg` dikkate alınmaz: `alg=none`, başka algoritma, yanlış anahtar, issuer'sız token reddedilir (testli: `src/lib/auth/jwt.test.ts`).
- **İptal edilebilir JWT:** `users.tokens_revoked_at` (migration 0016). Çıkış ve numara değişikliğinde bu alana zaman yazılır; ondan önce imzalanmış access token'lar reddedilir (`loadUserForAccess`). Kullanıcı satırı zaten her istekte okunduğu için ek maliyeti yok. Test: `src/lib/auth/accessRevocation.test.ts`.
- **Refresh token:** 32 bayt rastgele, DB'de **SHA-256 özeti**, 30 gün, her kullanımda döner (eskisi iptal) (`rotateRefresh`). `komsu_rt` çerezi.
- **Oturum token'ı:** 24 bayt rastgele, 30 gün, `komsu_sid` çerezi. DB'de artık **SHA-256 özeti** saklanır (`insertSession`); geçişten önceki düz satırlar süreleri dolana kadar okunabilir. Web istemcisi pratikte bununla yaşar: access çerezi 15 dk sonra düşünce `getAuth` oturum çerezine bakar.
- **Token'lar yalnız çerezde:** `/api/auth/otp/verify` ve `/api/auth/refresh` artık token'ı JSON gövdesinde döndürmüyor; sayfada XSS olsa bile JavaScript token okuyamaz.
- **Anahtar:** `JWT_SECRET` ortam değişkeni, en az 32 karakter; yoksa uygulama açılmaz, örnek değer production'da reddedilir (`requireJwtSecret`). Aynı anahtar OTP HMAC'inde de kullanılır.
- **Rol token'a güvenilmez:** Token doğrulanınca kullanıcı DB'den yeniden okunur. Rol değişikliği ya da hesap silme anında etkili olur.
- **Session fixation yok:** Sunucu istemcinin önerdiği oturum kimliğini asla kabul etmez; her başarılı OTP'de yeni rastgele token üretir (`issueTokens`).
- **Eksik:** Refresh token yeniden kullanım tespiti (çalınan eski token'ı görünce tüm aileyi iptal etme) yok. **Sonraki adım.**

### 3.3 Cihaz kilidi (passkey / WebAuthn): ne yapıyor, ne yapmıyor

Dosyalar: `src/lib/passkey.ts`, `src/components/LoginGate.tsx`, `src/app/api/auth/passkey/route.ts`, `src/lib/services/authService.ts` (`enablePasskey`, `requestDeviceLockSms`).

**Dürüst durum (değişmedi):** Uygulama WebAuthn'un yalnız **kayıt** adımını tarayıcıda çalıştırır (`navigator.credentials.create`, platform doğrulayıcı, `userVerification: "required"`). Kullanıcı yüz/parmak izi ile cihazda bir anahtar çifti oluşturur. Ama:

- Challenge **tarayıcıda** üretiliyor, sunucuda değil.
- Sunucu yalnız `credentialId`'yi saklıyor; **açık anahtarı saklamıyor, imza doğrulamıyor**.
- Sonraki girişlerde `navigator.credentials.get` çağrılmıyor. Eskiden duran ve credential id'yi eşitlikle karşılaştırıp "doğrulama" gibi davranan `assert` dalı sertleştirmede **kaldırıldı** (UI zaten kullanmıyordu); kod yorumları da durumu açıkça yazıyor.

Bu yüzden cihaz kilidi **onboarding kapısıdır** ("sipariş vermeden önce bu cihazda biyometri onayı alındı"), kriptografik kimlik doğrulama faktörü değildir. Asıl kimlik doğrulama SMS kodudur. Biyometrisi olmayan cihazda yedek, SMS ile cihaz onayıdır; girişte son 10 dk içinde kod doğrulandıysa ikinci kod istenmez (`DEVICE_SMS_REUSE_MS`).

Sunucu tarafında zorunlu olan kısım: kimlik beyanı + cihaz kilidi tamam değilse sipariş API'si 403 döner (`requireReadyAccount`). Demo/pilot passkey kimlikleri production'da reddedilir.

**Sonraki adım:** Sunucuda tek kullanımlık challenge (5 dk), açık anahtar + sayaç saklama, kayıt ve girişte imza doğrulama (`@simplewebauthn/server`). O zaman passkey gerçek ikinci faktör ya da şifresiz giriş olur.

### 3.4 Yetkilendirme (kim neyi yapabilir)

Dosyalar: `src/lib/auth/middleware.ts`, `src/lib/auth/staff.ts`, `src/lib/orders/orderAuth.ts`, rol matrisi `docs/mimari.md`.

- Roller: `customer`, `provider`, `service_admin`, `admin` + `super_admin` bayrağı. **Rol yalnız DB'den**; hiçbir gövde alanı rol yazamaz (`accountPatchSchema` rolü kabul etmez).
- Her korumalı uç `requireAuth` / `requireStaffAdmin` / `requireReadyAccount` çağırır. `src/proxy.ts` yalnız CSRF ve CSP yapar; **yetki kontrolü proxy'de değil**, her route'ta açıkça yapılır.
- **Sahiplik (IDOR koruması):** Sipariş işlemleri `user.id === orders.user_id` (müşteri) veya `=== orders.provider_id` (veren) ile kontrol edilir; süper admin destek için geçer. Görme yetkisi yoksa **404** döner (siparişin varlığı da sızmaz) (`assertOrderVisible`).
- Müşteri rızası gereken adımlarda (alım özeti onayı, fiyat değişikliği, yorum) süper admin bile müşteri yerine işlem yapamaz (`assertCustomerConsent`).
- Cüzdan yazma: yönetim rolü yalnız süper admin ise (`assertWalletWriteAllowed`).
- Özel fotoğraflar (kapı, daire no) yalnız siparişin taraflarına; herkese açık profil yalnız portföy fotoğrafı gösterir (`readPhoto`, `src/lib/services/photoService.ts`).
- Tutar ve sipariş durumu istemciden alınmaz; durum geçişleri `canTransition` ile (`src/lib/status.ts`).
- Testler: `orderPermission.test.ts`, `photoPrivacy.test.ts`, `providerVisibility.test.ts`, `staffAdminService.test.ts`.

### 3.5 Teslim kodu (PIN) ve kaba kuvvet kilidi

Dosyalar: `src/lib/handoff/codegen.ts`, `src/lib/services/handoffService.ts`, `src/lib/db/handoffCodes.ts`.

- Amaç: çamaşırı alan/teslim eden kişinin gerçekten müşteriyle yüz yüze olduğunu kanıtlamak. Kod müşterinin ekranında, veren kapıda girer.
- 4 hane, alfabe `2–9` (karışan 0/1 yok) → 8⁴ = **4096** olasılık, `crypto.randomInt`.
- 5 yanlışta kod **yenilenir** ve müşteriye bildirilir; 3. turda (toplam 15 yanlış) **kalıcı kilit** (`HANDOFF_MAX_ROUNDS`, DB'de). Kilitlenince yalnız kodsuz teslim talebi → müşteri itirazı → süper admin kararı.
- Ek olarak sipariş+tür başına dakikada 5 deneme (bellek içi).
- Kodu deneyebilen tek kişi zaten o siparişin hizmet verenidir (yetki kontrolü önce). En kötü durumda tahmin olasılığı ≈ 15/4096 ≈ **%0,37**, ve her yanlış müşteriye görünür iz bırakır.
- Doğru kod, durum değişikliği ve tahsilatla **aynı transaction'da** "kullanıldı" işaretlenir; yanlış deneme sayacı transaction dışında artar ki geri alınmasın.
- Kod DB'de düz saklanır (müşteriye gösterilmesi gerektiği için). Bildirim metninde kod yok.

### 3.6 Girdi doğrulama, SQL injection, XSS, SSRF

- **Gövde boyutu:** JSON gövdesi en fazla **64 KB**, akış okunurken kesilir; `Content-Length` yalan söylese veya hiç olmasa (chunked) da sınır işler → 413 (`src/lib/http/body.ts`, `readBodyLimited`).
- **Zod:** Tüm gövdeler `parseBody` ile şemadan geçer (`src/lib/validation/*.schema.ts`). Geçersiz JSON → 400. Uzunluk sınırları (ad ≤200, adres ≤200, not ≤500, push endpoint ≤2000).
- **SQL injection:** Tüm sorgular `better-sqlite3` **prepared statement** (`?` / `@ad` parametreleri). Şablon dizesiyle kurulan SQL'lerde yalnız sabit kolon listeleri veya `?` yer tutucu dizileri birleştirilir (`src/lib/db/payments.ts`, `providerPrices.ts`, `admin.ts`); kullanıcı verisi SQL metnine girmez.
- **XSS, birinci katman:** React tüm metni varsayılan olarak kaçışlar. `dangerouslySetInnerHTML` yalnız sabit tema betiğinde (`src/app/layout.tsx`, artık nonce'lu); `innerHTML` yalnız sabit `<span>` için. Kullanıcı mesajı/yorumu HTML olarak basılmaz.
- **XSS, ikinci katman: CSP.** `src/proxy.ts` her sayfa isteğinde yeni 128-bit **nonce** üretir; politika `src/lib/http/securityHeaders.ts` (`pageCsp`):
  `script-src 'self' 'nonce-…' 'strict-dynamic'` (production'da `unsafe-inline`/`unsafe-eval` yok), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `connect-src`/`img-src` yalnız kendi alan adı + `tiles.openfreemap.org`, `worker-src 'self' blob:`; HTTPS'te `upgrade-insecure-requests`. API yanıtlarına `default-src 'none'` (`API_CSP`). Bilinçli kabul: `style-src 'unsafe-inline'` (React `style={}` ve MapLibre inline stil yazar; stil enjeksiyonu betik çalıştırmaz). Nonce gerektiği için sayfalar artık dinamik render edilir.
- **Diğer güvenlik başlıkları** (her yanıtta, `next.config.ts` → `staticSecurityHeaders`): `Strict-Transport-Security: max-age=63072000; includeSubDomains` (yalnız production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kamera ve konum yalnız kendi alan adı; mikrofon, ödeme, USB, seri port, Bluetooth kapalı), `Cross-Origin-Opener-Policy: same-origin`. `X-Powered-By` kapalı (`poweredByHeader: false`).
- **SSRF (push):** Push aboneliği yalnız HTTPS ve bilinen push servisleri: `fcm.googleapis.com`, `android.googleapis.com`, `web.push.apple.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` (`src/lib/validation/push.schema.ts`, `isAllowedPushEndpoint`; serviste de tekrar kontrol, `pushService.ts`). Testli.

### 3.7 CSRF ve CORS

- **Birinci katman:** Kimlik çerezleri `SameSite=Lax`: başka siteden gelen `POST/PATCH/DELETE` isteğine tarayıcı çerezi eklemez. Değiştiren tüm uçlar GET değil.
- **İkinci katman (yeni):** `src/proxy.ts` production'da `/api` altındaki POST/PUT/PATCH/DELETE isteklerinde `Origin` host'u `Host`/`X-Forwarded-Host` ile aynı değilse, `Origin: null` ise veya `Sec-Fetch-Site: cross-site` ise **403 `CSRF_BLOCKED`** döner (`isCrossSiteWrite`). Origin'siz istek (curl, sunucu) geçer; onlar zaten tarayıcı çerezi taşımaz. Ödeme webhook'u ve iç cron muaf; kendi gizli anahtarlarıyla korunur. Özel alan adı için `ALLOWED_ORIGIN_HOSTS`. Testli: `securityHeaders.test.ts`.
- API, CORS başlığı göndermez; başka kökenden gelen JavaScript cevabı okuyamaz (Same-Origin Policy).
- Clickjacking: `frame-ancestors 'none'` + `X-Frame-Options: DENY`.

### 3.8 Dosya yükleme

`src/lib/services/photoService.ts`, `src/lib/services/imageMetadata.ts`:

- Tür **içerikten** (magic byte) belirlenir: yalnız JPEG, PNG, WebP. Uzantıya/Content-Type'a güvenilmez.
- Boyut ≤ 2,5 MB; gövde **akış halinde sınırlı okunur** (`readBodyLimited`), `Content-Length` olmasa da kesilir (413).
- **Meta veri temizliği (yeni):** Diske yazmadan önce EXIF (GPS, cihaz modeli), XMP, IPTC, yorumlar ve PNG metin parçaları silinir; yeniden kodlama yok. JPEG'de yalnız Orientation korunur (foto yan dönmesin). Testli (`imageMetadata.test.ts`). Not: sertleştirmeden önce yüklenmiş dosyalar dönüştürülmedi.
- Dosya adı sunucuda rastgele (`randomUUID`), kullanıcı adı yola girmez (path traversal yok).
- Dosyalar `public/` altında değil `/app/data/uploads`'ta; yalnız `/api/photos/[id]` üzerinden, yetki kontrolüyle; yanıtta `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, API CSP.
- Sipariş başına 4, portföyde 16 fotoğraf sınırı.

### 3.9 Moderasyon ve kötüye kullanım

- Mesajlar gönderilmeden önce süzülür (`src/lib/moderation/messageModeration.ts`): küfür/hakaret, telefon/e-posta/IBAN/sosyal medya paylaşımı veya istenmesi, platform dışı ödeme teklifi, spam → **engellenir** ve kullanıcıya nedeni söylenir. Türkçe karakter ve harf oyunlarına karşı normalizasyon (`normalize.ts`). Olaylar `message_moderation_events`'e yazılır.
- Hız limitleri (DB tabanlı): mesaj dakikada 8 / saatte 40 (`messageService.ts`), destek talebi saatte 5, veri indirme saatte 3, şikâyet günde 1/veren.
- Engelleme ve şikâyet (`blockService.ts`), yönetimden askı (`admin_audit` ile).

### 3.10 KVKK

| İlke | Uygulamada | Yer |
|---|---|---|
| Aydınlatma + açık onay | Yeni hesapta KVKK metni ve koşullar kabul edilmeden hesap açılmaz; kabul kaydedilir | `verifyOtp` (`TERMS_REQUIRED`), `src/lib/db/terms.ts`, `/kvkk`, `/kosullar` |
| Veri minimizasyonu | Yalnız telefon, ad, (isteğe bağlı) ev konumu ve kapı adresi. E-posta, şifre, T.C. no **yok**. Fotoğraflardan EXIF/GPS silinir. OTP satırları 24 saatte temizlenir | `users` şeması, `imageMetadata.ts`, `purgeOtpsBefore` |
| Erişim hakkı (md. 11) | "Verilerimi indir": JSON, saatte 3 | `src/app/api/account/export/route.ts`, `accountExportService.ts` |
| Silme | Anonimleştirme, tek transaction: telefon `deleted:<id>`, ad/konum/passkey/avatar boşalır, kapı adresleri silinir, oturum/token/OTP/push aboneliği/bildirim silinir, yorumlar "Silinmiş hesap" olur, fotoğraf dosyaları commit sonrası silinir. Sipariş ve defter satırları (mali kayıt) kimliksiz kalır | `deleteAccount` (`authService.ts`) |
| Gizlilik | Kapı adresi yalnız kabulden sonra karşı tarafa; özel fotoğraflar `no-store`; loglarda telefon maskeli; sohbette kişisel bilgi paylaşımı engelli; `Referrer-Policy` ile tam URL üçüncü taraflara gitmez | |
| **Eksik** | Sunucu Railway'de (yurt dışı); kapı koordinatı varsayılan olarak açık OSRM demo sunucusuna gidiyor (`OSRM_BASE_URL` ile kendi sunucumuza çevrilebilir ama bu demoda ayarlı değil); harita karoları üçüncü taraftan. Gerçek pilotta: Türkiye'de barındırma veya yurt dışı aktarım için açık rıza, kendi OSRM'imiz | |

### 3.11 Loglama ve izleme

- `pino` ile JSON log, stdout'a (`src/lib/logger.ts`); Railway "View Logs"ta görünür. 4xx `warn`, 5xx `error` (`src/lib/http/response.ts`). İstemciye iç hata ayrıntısı gitmez ("Sunucu hatası.").
- Güvenlik olayları: OTP limit aşımı (maskeli numara), `OTP_ECHO` açık uyarısı, numara değişikliği, moderasyon engelleri, yönetim işlemleri (`admin_audit`). OTP ve token hiç loglanmaz.
- **Eksik:** Uygulama içi erişim logu, merkezi log saklama, alarm/uyarı, metrik. **Sonraki adım.**

### 3.12 Gizli bilgiler, bağımlılıklar ve dağıtım

- Gizli değerler (`JWT_SECRET`, `VAPID_PRIVATE_KEY`, webhook sırları) ortam değişkeninde; repoda yok (`.gitignore`, `.dockerignore` `.env`'i dışlar; yalnız `.env.example`).
- Ödeme webhook'u ve iç cron ucu paylaşılan sırla korunur (`x-callback-secret`, `x-internal-key`), karşılaştırma **sabit zamanlı** (`safeEqual`); webhook sırrı yoksa 501. Hâlâ gövde üzerinde HMAC imzası değil, paylaşılan sır. **Sonraki adım** (gerçek ödeme sağlayıcısı bağlanınca).
- Bağımlılıklar: `next` 16.5.3 (16.3.2'deki kritik/yüksek CVE'ler kapandı), `zod` ^4.6.7, `source-map-js` override. Sertleştirmede `npm audit --omit=dev` 0 açık; kalanlar yalnız geliştirme araçlarında (vitest vb.).
- Konteyner: `docker/entrypoint.sh` root olarak yalnız demo seed ve `/app/data` sahipliğini (`chown`) yapar, sonra `setpriv` ile **`node` kullanıcısına düşer**; sunucu root çalışmaz. `setpriv` veya `node` yoksa uyarı basıp eski davranışa döner. İlk Railway dağıtımında logda uyarı olmadığını kontrol et. İmaj hâlâ tam `node:22-bookworm` ve dev bağımlılıklarını içeriyor (**Sonraki adım:** çok aşamalı slim imaj).
- CI yok (`.github/workflows` yok); Railway `main`'e her push'ta derler. Kalite kapısı yerelde `npm run check` (lint + typecheck + 425 test + knip).

---

## 4. OWASP Top 10 (2021) eşlemesi

| # | Risk | Durum | Neden |
|---|---|---|---|
| A01 | Broken Access Control | **Karşılandı** | Her route'ta `requireAuth`; rol DB'den; sipariş sahipliği `orderAuth.ts`; görünmeyen sipariş 404; özel fotoğraf yetkili; tutar/durum istemciden gelmez; CSRF için SameSite=Lax + Origin/Sec-Fetch-Site kontrolü. Testlerle korunuyor. |
| A02 | Cryptographic Failures | **Karşılandı (pilot)** | TLS edge'de + HSTS; JWT HS256 sabit, ≥32 karakter sır; OTP sunucu anahtarlı HMAC; refresh ve oturum token'ı SHA-256; sır karşılaştırmaları sabit zamanlı. Kalan: DB diskte şifresiz, edge→konteyner hattı düz HTTP (platform iç ağı). |
| A03 | Injection (XSS dahil) | **Karşılandı** | Prepared statement; zod; React kaçışlama; nonce + `strict-dynamic` CSP. |
| A04 | Insecure Design | **Kısmen** | Kod kilidi, numara + IP hız limitleri, gövde boyut sınırı, sunucu fiyatı, kodsuz teslime itiraz süreci. Kalan: passkey sunucuda doğrulanmıyor; demo modda OTP ekranda; bazı limitler bellek içi. |
| A05 | Security Misconfiguration | **Karşılandı (pilot)** | CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy; `X-Powered-By` kapalı; konteyner root değil; `JWT_SECRET` zorunlu. Kalan: canlı demoda `OTP_ECHO=1` ve `DEMO_SEED=1` bilinçli açık. |
| A06 | Vulnerable and Outdated Components | **Kısmen** | Next 16.5.3, zod 4.6.7; üretim bağımlılıklarında `npm audit` 0 açık; lockfile + `npm ci`. Otomatik tarama (CI/Dependabot) yok. |
| A07 | Identification and Authentication Failures | **Kısmen** | OTP entropisi, HMAC, ömür, deneme + numara + IP limitleri; JWT alg/iss/aud sabit ve çıkışta iptal; token'lar yalnız HttpOnly çerezde; fixation yok. Kalan: gerçek SMS yok (demo), sunucu tarafı WebAuthn yok, refresh yeniden kullanım tespiti yok. |
| A08 | Software and Data Integrity Failures | **Kısmen** | Kilitli bağımlılık; para hareketleri transaction + defter. Webhook paylaşılan sır (HMAC imza değil); CI/imzalı build yok. |
| A09 | Security Logging and Monitoring Failures | **Kısmen** | pino JSON, maskeli telefon, `admin_audit`, moderasyon olayları. Alarm ve merkezi saklama yok. |
| A10 | Server-Side Request Forgery | **Karşılandı** | Push endpoint'i yalnız HTTPS + bilinen push hostları; OSRM host'u yapılandırmadan, kullanıcı yalnız sayısal koordinat verir. |

Pilot dışı (bilinçli): gerçek ödeme (PCI DSS kapsamı yok, para simülasyon), gerçek kimlik doğrulama (e-Devlet/NFC simülasyon), WAF.

---

## 5. Hocanın sorabileceği sorular

Biçim: **kalın satır = ilk söyleyeceğin cümle**, altı = gerekirse ayrıntı.

### 5.1 Ağ ve protokoller

**S1. HTTPS'i nasıl sağlıyorsunuz?**
**Railway'in edge proxy'si TLS'i sonlandırıyor; sertifikayı ve yenilemeyi platform yönetiyor.** Telefon ile edge arası TLS ile şifreli, edge'den konteynere Railway'in iç ağında düz HTTP. Uygulama HTTPS'ten geldiğini `X-Forwarded-Proto` başlığından anlayıp çerezi `Secure` yapıyor (`cookieSecure.ts`); production'da her yanıtta HSTS (2 yıl) var, tarayıcı sonraki girişlerde doğrudan HTTPS'e gidiyor.

**S2. TLS nerede bitiyor, bunun güvenlik sonucu ne?**
**Edge'de bitiyor; yani Railway trafiği düz görebilir ve iç hat şifresiz.** Bu PaaS'larda standart güven modeli; iç ağ internete açık değil, konteynerin portuna doğrudan erişim yok. Uçtan uca şifreleme isteseydik konteynerde de TLS açardık (mTLS veya kendi sertifikamız), pilotta gerek görmedik.

**S3. Sertifikayı kim veriyor, hangi TLS sürümü?**
**Railway veriyor; tarayıcıda kilit simgesinden veren kuruluşu gösterebilirim.** Modern telefonda TLS 1.3 ile bağlanıyor, eski cihazlar TLS 1.2'ye düşer. Sürümü `openssl s_client` ile gösterebilirim (§8). Sertifika ve şifre takımı seçimi platformda, kodumuzda değil.

**S4. HTTP/2 kullanıyor musunuz?**
**Tarayıcı–edge arası ALPN ile HTTP/2 (ya da 1.1) anlaşılıyor; edge–konteyner arası HTTP/1.1.** Bunu biz seçmiyoruz, edge yapıyor. DevTools → Network → Protocol sütununda `h2` görünür.

**S5. WebSocket var mı? Bildirimler gerçek zamanlı mı?**
**WebSocket yok; uygulama açıkken kısa aralıklı polling, kapalıyken Web Push.** Bildirimler 6 sn, sipariş ve mesajlar 12–15 sn'de bir çekiliyor ve sekme arka plandayken polling duruyor. Tek konteyner ve pilot ölçeği için en basit, proxy dostu çözüm. Ölçek büyürse SSE veya WebSocket'e geçeriz.

**S6. Sunucu, NAT arkasındaki telefona bildirimi nasıl gönderiyor?**
**Göndermiyor; tarayıcının push servisine (FCM/Apple/Mozilla) gönderiyor, o da telefonun zaten açık tuttuğu bağlantıdan iletiyor.** Telefonun genel IP'si yok, bağlantıyı hep telefon başlatır. Mesaj abonelik anahtarlarıyla uçtan uca şifreli (RFC 8291), istek VAPID ile imzalı (RFC 8292); push servisi içeriği okuyamaz.

**S7. DNS nasıl çalışıyor?**
**`…up.railway.app` alt alan adı Railway'in DNS'inde; telefon çözücüsüne sorup edge'in IP'sini alıyor.** Kendi alan adımızı bağlasaydık CNAME kaydıyla Railway'e yönlendirirdik, sertifikayı yine platform alırdı.

**S8. Hangi portlar açık?**
**Dışarıya yalnız edge'in 443 (ve yönlendirme için 80) portu; konteyner içte 3000'i dinliyor.** Konteynerin portu doğrudan internete açık değil. Sunucudan dışarı yalnız 443'e çıkış var: push servisleri ve OSRM. Konteyner içinde süreç root değil.

**S9. IPv6 destekliyor mu?**
**İstemci tarafı edge'in işi; uygulama konteyner içinde IPv4 `0.0.0.0:3000`'i dinliyor.** Telefon IPv6 ile edge'e gelebilir, edge bize iletir. Servisler arası özel ağ kullanmıyoruz (tek servis).

**S10. CDN var mı? Gecikme ne kadar?**
**CDN yok; statik dosyalar konteynerden uzun ömürlü önbellek başlığıyla geliyor, harita karoları openfreemap'ten.** Gecikme bölgeye bağlı; Railway bölgesini Türkiye'ye en yakın Avrupa bölgesi seçmek doğru. DB süreç içi olduğu için sunucu tarafı süre çok küçük: ölçümde sipariş oluşturma ~1,8 ms, sipariş listesi ~0,2 ms (`docs/performans.md`); toplam gecikmeyi ağ belirliyor. Sonraki adım: önüne Cloudflare gibi bir CDN/WAF.

**S11. `X-Forwarded-Proto` sahte gönderilirse?**
**`X-Forwarded-Proto` yalnız çerezin `Secure` bayrağını ve CSP'deki `upgrade-insecure-requests`'i etkiler, kimlik doğrulamayı etkilemez.** Konteynere edge dışından ulaşılamıyor. İstemci IP'si yalnız hız sınırında kullanılıyor: önce edge'in yazdığı `X-Real-IP`, yoksa `X-Forwarded-For`'un en sağdaki değeri; istemcinin uydurduğu soldaki değerler sayılmıyor (`rateLimit.ts`).

**S12. Service worker ne yapıyor, çevrimdışı çalışıyor mu?**
**Yalnız push bildirimi gösterip tıklayınca ilgili siparişi açıyor; önbellek yapmıyor, çevrimdışı mod yok.** Bilinçli: sipariş durumu, teslim kodu ve bakiye bayat gösterilmemeli. Çevrimdışıyken kullanıcıya uyarı çıkıyor.

**S13. Sunucu dışarıya hangi bağlantıları açıyor?**
**Push servislerine (şifreli bildirim) ve yol tarifi için OSRM'e (varsayılan `router.project-osrm.org`, `OSRM_BASE_URL` ile değiştirilebilir).** OSRM host'unu kullanıcı seçemez, yalnız sayısal koordinat verir. Push endpoint'i yalnız HTTPS ve bilinen push servisleri (FCM, Apple, Mozilla, Windows) olabilir; iç ağa ya da metadata servisine istek attırılamaz (SSRF kapalı, `push.schema.ts`).

**S14. CORS nasıl ayarlı?**
**CORS başlığı göndermiyoruz; tarayıcı başka kökenden gelen JavaScript'in cevabı okumasını engelliyor.** API ve arayüz aynı kökende, CORS'a ihtiyaç yok.

### 5.2 Güvenlik

**S15. Neden JWT? Neden oturum değil?**
**İkisini birlikte kullanıyoruz: 15 dk'lık JWT hızlı doğrulama için, sunucudaki oturum kaydı iptal edilebilirlik için.** JWT yalnız HS256 kabul ediyor, `iss`/`aud` sabit. Rolü her istekte DB'den yeniden okuyoruz; aynı satırdaki `tokens_revoked_at` sayesinde çıkış yapınca eski JWT'ler de anında geçersiz (migration 0016).

**S16. Token çalınırsa ne olur?**
**Çerezler HttpOnly, JavaScript okuyamaz ve token'lar artık hiçbir JSON cevabında yok; çalınsa bile çıkış ya da numara değişikliği hepsini anında iptal ediyor.** HTTPS'te `Secure` olduğu için düz HTTP'de gönderilmez. DB sızarsa da token elde edilemez: refresh ve oturum token'ları SHA-256 özet olarak duruyor. Eksik: dönen refresh'in yeniden kullanımını tespit edip tüm aileyi iptal etmek (**Sonraki adım**).

**S17. Session fixation mümkün mü?**
**Hayır; sunucu istemcinin verdiği oturum kimliğini kabul etmiyor, her girişte yeni rastgele token üretiyor.** Oturum token'ı 24 bayt `crypto.randomBytes`, `issueTokens` içinde.

**S18. SMS koduna kaba kuvvet?**
**Kod başına 5 deneme, numara başına saatte 5 kod: saatte en fazla 25 tahmin, başarı olasılığı %0,0025.** Kod 5 dk geçerli, tek kullanımlık, DB'de sunucu anahtarlı HMAC olarak duruyor ve sabit zamanlı karşılaştırılıyor. Numara limiti DB'de; ayrıca IP başına istek (10/dk, 60/saat) ve doğrulama (60/10 dk) limiti tek ağdan çok numaraya saldırıyı kesiyor.

**S19. OTP neden 6 hane?**
**10⁶ olasılık; deneme ve zaman limitleriyle birlikte sektör standardı (bankalar da 6 hane).** Daha uzun kod kullanıcıyı yorar, güvenliği asıl sağlayan deneme limiti.

**S20. SIM swap saldırısı?**
**SMS tabanlı her sistem gibi SIM swap'e karşı tek başına korumasız; bunun için cihaz kilidi adımı var ama bugün sunucuda kriptografik olarak doğrulanmıyor.** Hedef: passkey'i sunucuda doğrulayıp yeni cihazda girişte passkey veya bekleme süresi istemek. Numara değişikliği zaten yeni numaraya kod ister ve tüm oturumları kapatır.

**S21. MITM (ortadaki adam)?**
**Telefon–edge arası TLS; sertifika doğrulaması tarayıcıda, çerezler `Secure`, production'da HSTS var.** Saldırgan sahte Wi-Fi kursa bile geçerli sertifika üretemez. HSTS sayesinde siteyi bir kez açmış tarayıcı `http://` yazılsa bile doğrudan HTTPS'e gider (SSL stripping kapanır); preload listesinde değiliz, yani hiç açılmamış cihazda ilk istek teorik olarak hâlâ risk.

**S22. Replay (tekrar oynatma) saldırısı?**
**OTP tek kullanımlık ve 5 dk; teslim kodu bir kez kullanılınca "kullanıldı" işaretleniyor; refresh token her kullanımda değişiyor; çıkış access JWT'leri de iptal ediyor.** Yakalanmış bir istek TLS içinde olduğu için zaten görülemez. Çıkış yapılmamışsa access token 15 dk içinde tekrar kullanılabilir; bu JWT'nin doğası, kısa ömürle sınırlıyoruz.

**S23. Rate limit nerede?**
**İki seviyede: iş kuralı limitleri (OTP numara başına, mesaj, destek, veri indirme, şikâyet; DB'de) ve IP başına OTP limitleri (bellekte).** Teslim kodunun dakika limiti de bellekte. Bellek içi limitler tek süreç için yeterli ama yeniden başlatmada sıfırlanıyor ve çok replikada paylaşılmıyor. **Sonraki adım:** Redis veya edge seviyesinde (Cloudflare) genel rate limit.

**S24. DDoS'a karşı?**
**Uygulama seviyesinde yalnız hafifletme var: IP bazlı OTP limiti ve 64 KB gövde / 2,5 MB fotoğraf sınırı (büyük gövdeyle bellek tüketme kapalı). Hacimsel DDoS'a karşı platform altyapısına dayanıyoruz.** Tek konteyner olduğu için yoğun saldırıda servis durur. **Sonraki adım:** önüne Cloudflare (WAF + DDoS + rate limit), yatay ölçek için Postgres + birden çok replika.

**S25. XSS?**
**İki katman: React tüm metni kaçışlıyor, ayrıca her istekte yeni nonce'lu Content-Security-Policy var.** `script-src 'self' 'nonce-…' 'strict-dynamic'`: yalnız sunucunun o istek için işaretlediği betikler çalışır, enjekte edilmiş inline `<script>` veya yabancı alan adı çalışmaz (`src/proxy.ts`). Çerezler HttpOnly ve token'lar JSON'da yok, yani XSS olsa bile oturum çalınamaz. Bilinçli kabul: `style-src 'unsafe-inline'` (harita kütüphanesi inline stil yazıyor; stil betik çalıştırmaz).

**S26. CSRF?**
**İki katman: çerezler `SameSite=Lax`, ayrıca production'da `/api` yazma isteklerinde `Origin` ve `Sec-Fetch-Site` kontrolü.** Başka siteden gelen POST/PATCH/DELETE 403 `CSRF_BLOCKED` alıyor (`src/proxy.ts`). Ödeme webhook'u ve cron muaf; onlar tarayıcı çerezi kullanmaz, gizli anahtarla korunur.

**S27. SQL injection?**
**Tüm sorgular prepared statement; kullanıcı verisi SQL metnine hiç girmiyor.** Dinamik kurulan yerlerde yalnız `?` yer tutucuları ve sabit kolon adları birleştiriliyor. Ayrıca zod şeması tipi ve uzunluğu önceden sınırlıyor.

**S28. Neden şifre yok?**
**Şifre saklamamak, sızacak şifre olmaması demek; kimlik telefon sahipliğiyle (SMS kodu) kanıtlanıyor.** Mahalle uygulaması kullanıcıları için şifre unutma/yeniden kullanma sorunlarını ortadan kaldırıyor. Hedef: şifresiz giriş için sunucuda doğrulanan passkey.

**S29. Passkey nasıl çalışıyor?**
**Normalde: cihaz bir anahtar çifti üretir, özel anahtar cihazdan çıkmaz, sunucu açık anahtarla imzalı challenge'ı doğrular; bizde bugün yalnız kayıt adımı tarayıcıda yapılıyor, sunucu imza doğrulamıyor.** Yani cihaz kilidi sipariş öncesi biyometri onayı (onboarding kapısı), kriptografik faktör değil; asıl doğrulama SMS kodu. Eskiden "doğrulama" gibi görünen ama yalnız kimlik eşitliğine bakan uç sertleştirmede kaldırıldı ki yanıltıcı olmasın. Sunucu tarafı (`@simplewebauthn/server` ile challenge + açık anahtar + imza) bir sonraki adım. *(Bunu kendin söyle; hoca bulursa zor durumda kalırsın.)*

**S30. Veriler şifreli mi? (at rest)**
**İletimde evet (TLS + HSTS); diskte uygulama seviyesinde şifreleme yok, SQLite dosyası düz.** Hassas kısımlar özetli: OTP kodları sunucu anahtarlı HMAC, refresh ve oturum token'ları SHA-256. Şifre ve kart bilgisi hiç tutulmuyor, fotoğraflardan GPS siliniyor. **Sonraki adım:** SQLCipher veya yönetilen Postgres'in disk şifrelemesi, yedeklerin şifrelenmesi.

**S31. Teslim kodu neden 4 hane, yetmez mi?**
**4096 olasılık ama en fazla 15 deneme sonra kalıcı kilit; tahmin şansı %0,37 ve her yanlış müşteriye görünür.** Kodu deneyebilen tek kişi zaten o siparişin hizmet vereni. Kapıda sesli söylenecek kod kısa olmalı; güvenliği deneme limiti sağlıyor.

**S32. Dosya yükleme güvenli mi?**
**Tür içerikten (magic byte) kontrol ediliyor, yalnız JPEG/PNG/WebP, 2,5 MB akış sınırı, rastgele dosya adı, EXIF/GPS siliniyor, servis yetki kontrolüyle ve `nosniff` ile.** Dosyalar `public/` altında değil, doğrudan URL'den erişilemez. Meta veri temizliği yeniden kodlamadan yapılıyor; yalnız fotoğrafın yönü korunuyor.

**S33. Demoda kod ekranda görünüyor; herkes girebilir mi?**
**Evet, demo modunda (`OTP_ECHO=1`) adresi ve numarayı bilen girebilir; bu yüzden canlı adresi herkese açık paylaşmıyoruz.** Gerçek SMS sağlayıcısı bağlanınca `OTP_ECHO` kapanır ve kod hiçbir cevapta yer almaz (`echoOtp`). Demo verisi gerçek kişi verisi değil.

**S34. Başkasının siparişini görebilir miyim (IDOR)?**
**Hayır; her işlemde siparişin müşterisi ya da hizmet vereni olup olmadığın kontrol ediliyor, değilsen 404.** 404 dönmemizin sebebi siparişin varlığını da sızdırmamak. Bu kurallar `orderPermission.test.ts` gibi testlerle korunuyor.

**S35. Gizli anahtarlar nerede?**
**Railway ortam değişkenlerinde; repoda yok.** `JWT_SECRET` 32 karakterden kısaysa ya da örnek değerse uygulama hiç açılmıyor. Rastgele üretmiyoruz çünkü her yeniden başlatmada herkes oturumdan düşerdi.

### 5.3 Mimari

**S36. Neden monolit?**
**Tek kişilik ekip, tek pilot mahalle: tek dağıtım birimi, tek log, tek transaction sınırı.** Katmanlar kod içinde ayrık (`route → validation → services → db`), yani ileride servis ayırmak mümkün. Mikroservis bu ölçekte ağ, dağıtık transaction ve izleme yükü getirirdi.

**S37. Neden SQLite?**
**Süreç içi, sıfır yönetim, tek dosya; pilot yükü için fazlasıyla yeterli ve transaction'lar tam ACID.** WAL modunda okumalar yazmayı beklemiyor. `better-sqlite3` senkron olduğu için tek süreçte yarış durumu yok. Sınırı: tek sunucu, tek yazar.

**S38. Ölçekleme planı?**
**Önce dikey (daha büyük makine), sonra Postgres + birden çok konteyner + Redis.** SQL yalnız `src/lib/db/`'de, servis katmanı DB'den bağımsız; geçiş o klasörle sınırlı. Bellek içi limitler Redis'e, fotoğraflar nesne depolamaya (S3 uyumlu) taşınır.

**S39. Yedekleme var mı?**
**Hayır, bu dürüst bir eksik; veri Railway Volume'de tek kopya.** Plan: SQLite online backup API ile periyodik kopya (WAL dahil), şifreleyip nesne depolamaya yüklemek, geri yükleme provası. Postgres'e geçişte yönetilen yedek + PITR.

**S40. Gözlemlenebilirlik/loglama?**
**pino ile yapılandırılmış JSON log, Railway log ekranında; telefon numaraları maskeli, yönetim işlemleri `admin_audit`'te.** Metrik, alarm, dağıtık iz yok. Sonraki adım: log toplama (Loki/Datadog), hata izleme (Sentry), uptime kontrolü.

**S41. Test stratejisi?**
**Vitest ile 90 dosyada 425 test: iş kuralları, durum makinesi, yetki, para tutarlılığı, moderasyon, güvenlik.** Güvenlik testleri: JWT (`alg=none`, yanlış anahtar, issuer), çıkış sonrası token iptali, OTP, IP hız sınırı, gövde sınırı, CSP/CSRF başlıkları, push SSRF, EXIF silme, sipariş yetkisi, foto gizliliği, kod kilidi, hesap silme. Ayrıca iki tur uçtan uca kullanıcı testi. `npm run check` = lint + typecheck + test + knip.

**S42. CI/CD var mı?**
**CD var (Railway `main`'e her push'ta derleyip yayınlıyor), CI yok.** Testler yerelde `npm run check` ile çalışıyor. **Sonraki adım:** GitHub Actions'ta `npm run check` + `npm audit`, geçmeyen commit yayına çıkmasın.

**S43. Eşzamanlılık: iki veren aynı anda kabul ederse?**
**Tek süreç + senkron SQLite: istekler sırayla işleniyor, kabul + kapasite rezervi + durum değişikliği tek transaction.** Biri önce bitirir, diğeri durum geçişi kuralına takılır (409). Çok replikada bunu DB kilidi/optimistic locking ile çözmek gerekir.

**S44. Neden ayrı backend değil, Next.js API?**
**Aynı kökende arayüz + API: CORS yok, çerez basit, tek dağıtım.** Route handler'lar ince; iş kuralı `src/lib/services`'te framework'ten bağımsız, istenirse ayrı bir Node servisine taşınabilir.

### 5.4 KVKK ve etik

**S45. Hangi kişisel veriyi tutuyorsunuz?**
**Telefon, ad, isteğe bağlı ev konumu, kapı adresi, sipariş ve mesaj geçmişi; e-posta, şifre, T.C. no yok.** Kapı adresi karşı tarafa yalnız sipariş kabul edilince görünüyor.

**S46. Kullanıcı verisini nasıl siler/indirir?**
**Uygulamadan "Verilerimi indir" (JSON) ve "Hesabı sil" var.** Silme anonimleştirme: kişisel alanlar boşalır, oturumlar ve fotoğraflar silinir; mali kayıtlar kimliksiz kalır (yasal saklama). Açık sipariş veya bekleyen bakiye varken silme engelleniyor ki para kaybolmasın.

**S47. Veri yurt dışında mı?**
**Evet, demo Railway'de çalışıyor ve yol tarifi için koordinat varsayılan olarak açık OSRM sunucusuna gidiyor.** Demo verisiyle sorun değil. Kod hazır: `OSRM_BASE_URL` ile kendi OSRM sunucumuza çevrilebiliyor. Gerçek pilotta Türkiye'de barındırma ya da KVKK md. 9 kapsamında açık rıza gerekir.

**S48. Moderasyon yanlış engellerse? İfade özgürlüğü?**
**Engelleme nedeni kullanıcıya açıkça söyleniyor, olay kaydediliyor, şikâyet ve destek kanalı var.** Amaç dolandırıcılığı (platform dışı ödeme, IBAN) ve tacizi önlemek; adres ve kapı tarifi serbest.

**S49. Konum verisi?**
**Ev konumu isteğe bağlı ve hesap silinince siliniyor; kapı adresi yalnız kabul sonrası karşı tarafa.** Tarayıcı konum izni yalnız HTTPS'te çalışır, kullanıcı reddedebilir.


### 5.5 Sertleştirmeyle ilgili ek sorular

**S50. Clickjacking'e karşı?**
**Sayfa hiçbir çerçeveye konamaz: `frame-ancestors 'none'` ve `X-Frame-Options: DENY`.** İkisi birden, çünkü eski tarayıcılar yalnız X-Frame-Options'ı tanır.

**S51. CSP nonce nasıl çalışıyor?**
**Her sayfa isteğinde `src/proxy.ts` 128 bitlik rastgele bir nonce üretip CSP başlığına ve Next'in kendi betiklerine koyuyor; nonce'u olmayan betik çalışmıyor.** `strict-dynamic` ile bu betiklerin yüklediği parçalar da güvenilir sayılıyor, böylece alan adı listesi tutmak gerekmiyor. Nonce her istekte değiştiği için saldırgan tahmin edemez; bu yüzden sayfalar statik önbelleğe alınmıyor.

**S52. Kullandığınız kütüphanelerde açık var mı?**
**Sertleştirmede `npm audit` ile tarandı; Next 16.3.2'deki kritik/yüksek açıklar 16.5.3'e geçerek kapandı, üretim bağımlılıklarında açık kalmadı.** Kalanlar yalnız test araçlarında, çalışan sunucuya girmiyor. Eksik: bunu otomatik yapan CI/Dependabot.

**S53. IP'yi sahte `X-Forwarded-For` ile değiştirip limiti aşabilir miyim?**
**Hayır; önce edge'in kendisinin yazdığı `X-Real-IP`'ye, yoksa `X-Forwarded-For`'un en sağındaki (vekilin eklediği) değere bakıyoruz.** İstemcinin yazdığı değerler solda kalır ve sayılmaz. Ayrıca numara başına limitler IP'den bağımsız, DB'de.

**S54. Sunucu root olarak mı çalışıyor?**
**Hayır; konteyner açılışta yalnız disk sahipliğini ayarlamak için root, sonra `setpriv` ile yetkisiz `node` kullanıcısına geçiyor.** Uygulamada bir açık bulunsa bile saldırgan konteyner içinde root olmaz (`docker/entrypoint.sh`).

---

## 6. Zayıf noktalar ve dürüst cevaplar

Hoca bulmadan önce sen söyle: "Bilinçli pilot kapsamı, şu sırayla kapatacağız."

**Hâlâ açık olanlar:**

| Zayıf nokta | Dürüst cümle |
|---|---|
| Passkey sunucuda doğrulanmıyor | "Cihaz kilidi onboarding kapısı, kimlik doğrulama faktörü değil; yanıltıcı doğrulama ucunu kaldırdık, gerçek WebAuthn sonraki adım." |
| SMS simülasyon, canlı demoda `OTP_ECHO=1` | "Gerçek SMS sağlayıcısı yok; demo modunda kod ekranda, numarayı bilen girebilir. Canlı adresi kamuya açmıyoruz; üretimde kapanır." |
| Yedek yok | "Tek kopya; online backup + şifreli dış depolama planlı." |
| Tek konteyner, tek replika, SQLite | "Pilot için bilinçli; geçiş yolu Postgres + Redis + çok replika." |
| Bazı hız limitleri bellek içi (IP bazlı OTP, teslim kodu dakika limiti) | "Tek süreçte yeterli; yeniden başlatmada sıfırlanır, numara limitleri ve kod kilidi DB'de. Ölçekte Redis." |
| WAF / hacimsel DDoS koruması yok | "Gövde sınırı ve IP limiti var; edge seviyesinde koruma için Cloudflare planlı." |
| Diskte şifreleme yok | "İletim şifreli, token ve OTP'ler özetli; disk şifrelemesi sonraki adım." |
| CI yok | "Testler yerelde `npm run check`; GitHub Actions + Dependabot planlı." |
| Webhook HMAC değil | "Paylaşılan sır, sabit zamanlı karşılaştırma; gerçek ödeme sağlayıcısında imzalı webhook." |
| Docker imajı büyük (tam imaj + dev bağımlılıkları) | "Süreç root değil; slim çok aşamalı imaj sonraki adım." |
| Veri yurt dışında, OSRM varsayılanı üçüncü taraf | "Demo için; `OSRM_BASE_URL` hazır, gerçek pilotta Türkiye'de barındırma ve kendi OSRM." |
| Refresh token yeniden kullanım tespiti yok | "Rotasyon ve çıkışta iptal var; aile iptali sonraki adım." |

**Sertleştirmede kapatılanlar** (sorulursa "denetim yaptık, şunları düzelttik" diyebilirsin; commit `e53938c`):
CSP (nonce + `strict-dynamic`) ve HSTS / X-Frame-Options / nosniff / Referrer-Policy / Permissions-Policy, `X-Powered-By` kapalı; CSRF için Origin/Sec-Fetch-Site kontrolü; JWT algoritma sabitleme + `iss`/`aud` + çıkışta iptal; oturum token'ı özetli; OTP sunucu anahtarlı HMAC + sabit zamanlı karşılaştırma + IP limiti + 24 saatlik temizlik; webhook/cron sırrı sabit zamanlı; push SSRF allowlist'i; EXIF/GPS silme; gövde boyut sınırları; token'lar JSON gövdesinden çıkarıldı; sahte passkey doğrulama ucu kaldırıldı; konteyner root değil; Next 16.5.3 (kritik CVE'ler kapandı).

---

## 7. Sonraki adımlar

Öncelik sırasıyla:

1. **Sunucu tarafı WebAuthn:** tek kullanımlık challenge sunucuda, açık anahtar + sayaç DB'de, kayıt ve girişte imza doğrulama (`@simplewebauthn/server`).
2. **Gerçek SMS sağlayıcısı** (Netgsm, İleti Merkezi vb.), `OTP_ECHO` ve `DEMO_SEED` kapalı, demo admin numaraları gizli; teslim raporu için imzalı webhook.
3. **Yedek:** SQLite online backup, şifreli, dış depolama, düzenli geri yükleme provası.
4. **Edge koruması:** Cloudflare (WAF, DDoS, genel rate limit, bot koruması).
5. **Ölçek:** Postgres (yönetilen, disk şifreli, PITR), bellek içi limitler için Redis, fotoğraflar için S3 uyumlu depolama, çok replika.
6. **CI:** GitHub Actions'ta `npm run check` + `npm audit`, Dependabot; geçmeyen commit yayına çıkmasın.
7. **Küçük kod işleri:** refresh token yeniden kullanım tespiti, ödeme webhook'unda HMAC imza + zaman damgası, CSP ihlal raporu (`report-to`), slim çok aşamalı Docker imajı, `OSRM_BASE_URL`'i kendi sunucumuza ayarlamak.
8. **İzleme:** Sentry, merkezi log, uptime alarmı.
9. **Bağımsız sızma testi** (pentest) ve KVKK uyum incelemesi; Türkiye'de barındırma.

---

## 8. Sunumdan önce 5 dakikalık kontrol

Canlı adresi `HOST` yerine yaz. Çıktıları ekran görüntüsü alıp yedek slayta koymak iyi olur; hoca sorarsa "kontrol ettim" diyebilirsin.

```bash
HOST=komsudan-production.up.railway.app

# DNS: hangi IP'ye çözülüyor
dig +short $HOST

# TLS sürümü, şifre takımı, sertifikayı veren
openssl s_client -connect $HOST:443 -servername $HOST </dev/null 2>/dev/null \
  | grep -E 'Protocol|Cipher|issuer|subject'

# HTTP/2 anlaşılıyor mu; Strict-Transport-Security, Content-Security-Policy,
# X-Frame-Options, X-Content-Type-Options görünmeli, X-Powered-By görünmemeli
curl -sI --http2 https://$HOST | head -20

# HTTP → HTTPS yönlendirmesi var mı
curl -sI http://$HOST | head -5

```

Çerezler yalnız girişte yazılır; bayrakları tarayıcıda giriş yaptıktan sonra kontrol et (aşağıda).

Tarayıcıda: kilit simgesi → sertifika ayrıntısı; DevTools → Network → Protocol sütunu (`h2`); Application → Cookies (`komsu_sid`, `komsu_at` → HttpOnly, Secure, Lax).

CSRF kontrolünü göstermek istersen (403 `CSRF_BLOCKED` dönmeli):

```bash
curl -s -X POST https://$HOST/api/auth/otp/request -H 'Origin: https://evil.example' \
  -H 'Content-Type: application/json' -d '{"phone":"5321100090"}'
```

Railway loglarında `Uyarı: yetki düşürülemedi` satırı **olmamalı** (olursa süreç root çalışıyor demektir).

Sunum günü: demo bitince `OTP_ECHO=1` olan canlı adresi paylaşmaya devam etme; gerekirse Railway'de servisi durdur.
