# Komşudan: güvenlik, ağ ve mimari (jüri hazırlığı)

Bu belge **koddaki duruma** göre yazıldı (commit `4496780`). Her iddianın yanında dosya yolu var. Kodda olmayan bir şey için "var" denmez; eksikler **Sonraki adım** diye işaretli.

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
    subgraph Konteyner["Docker konteyneri (node:22, next start, :3000)"]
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
  EDGE -- "düz HTTP, Railway iç ağı<br/>X-Forwarded-Proto: https" --> PAGES
  EDGE --> API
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
  participant R as route.ts
  participant A as auth
  participant Z as zod
  participant S as orderService
  participant D as SQLite
  participant P as Push servisi

  T->>E: POST /api/orders (TLS, çerezler: komsu_at / komsu_sid)
  E->>R: HTTP :3000 + X-Forwarded-Proto
  R->>A: requireReadyAccount()
  A->>A: JWT HS256 doğrula, yoksa oturum çerezi
  A->>D: kullanıcıyı DB'den oku (rol, silinmiş mi)
  A-->>R: ad + kimlik + cihaz kilidi tamam değilse 403
  R->>Z: parseBody(createOrderSchema)
  Z-->>R: hatalıysa 400 VALIDATION_ERROR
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
| 3 | Next.js isteği `POST` fonksiyonuna yönlendirir | `src/app/api/orders/route.ts` |
| 4 | `requireReadyAccount` → `requireAuth` → `getAuth`: önce `Authorization: Bearer`, sonra `komsu_at` (JWT), sonra `komsu_sid` (oturum). Kullanıcı **her istekte DB'den** okunur; rol token'dan değil DB'den gelir, silinmiş hesap reddedilir. Ad, kimlik beyanı ve cihaz kilidi yoksa 403 | `src/lib/auth/middleware.ts`, `src/lib/auth/routeAccount.ts`, `src/lib/services/authService.ts` (`loadUser`) |
| 5 | Gövde zod şemasından geçer; tanımsız alanlar atılır, adres 5–200, not ≤500 karakter, tarih/saat biçimi zorunlu | `src/lib/validation/order.schema.ts`, `src/lib/validation/parse.ts` |
| 6 | İş kuralları: admin sipariş veremez, kendine sipariş yok, engellenmiş veren yok, askıdaki verene yok, kapasite ve takvim penceresi geçerli olmalı | `src/lib/services/orderService.ts` (`createOrder`, `createLaundryOrder`, `validateWindows`) |
| 7 | Tutar sunucuda `provider_prices` tablosundan hesaplanır | `quoteForProviderOrder` (`orderService.ts`), `src/lib/pricingServer.ts` |
| 8 | Sipariş, kalemler ve randevular **tek transaction'da** yazılır | `insertPendingOrder` → `runOrderTx` (`src/lib/db/orders.ts`) |
| 9 | Bildirim satırı yazılır, telefon bildirimi arkada gönderilir (`void`) | `src/lib/services/notificationService.ts` (`pushTo`), `src/lib/services/pushService.ts` |
| 10 | Cevap zarfı `{ data }` ya da `{ error: { code, message } }`; hata pino ile loglanır, iç hata ayrıntısı istemciye gitmez | `src/lib/http/response.ts` |

### 1.3 Veri modeli özeti

Şema `db/migrations/0001…0015.sql`. Uygulama açılırken eksik migration'lar sırayla uygulanır (`src/lib/db/migrate.ts`, kayıt `schema_migrations`). SQLite ayarları: WAL, `foreign_keys=ON`, `busy_timeout=5000` (`src/lib/db/client.ts`).

| Grup | Tablolar | Not |
|---|---|---|
| Kimlik | `users`, `otp_codes`, `sessions`, `refresh_tokens` | Rol + `super_admin` bayrağı `users`'ta. OTP ve refresh token **özet (SHA-256)** olarak saklanır; oturum token'ı düz. |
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
| Konteyner | `next start` `0.0.0.0:3000`'i dinler (`Dockerfile`: `PORT=3000`, `HOSTNAME=0.0.0.0`). Next.js isteği sayfaya ya da `route.ts`'e yönlendirir. | Bizim kod |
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

Railway'de bu yüzden ek ayar gerekmez; çerez otomatik `Secure`. Başlık sahte gönderilse bile etkisi yalnız o cevabın çerez bayrağıdır; kimlik doğrulamayı etkilemez. `X-Forwarded-For` (istemci IP'si) kodda hiç kullanılmıyor.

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
- **Sınır 4, bellek içi durum:** Teslim kodu dakika limiti `Map` ile tutulur (`src/lib/services/handoffService.ts`); süreç yeniden başlayınca sıfırlanır, çok replika olsa paylaşılmaz. (Kalıcı 5 deneme / 3 tur kilidi DB'de, o kaybolmaz.)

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

- `public/sw.js` **önbellek yapmaz**: `fetch` olayında isteği olduğu gibi ağa iletir. Görevi push bildirimi göstermek, bildirime tıklayınca ilgili siparişi açmak ve ses tercihini tutmak.
- Çevrimdışı mod yok; çevrimdışıyken kullanıcıya uyarı bandı gösterilir (`src/components/OfflineBanner.tsx`). Bilinçli: sipariş, kod ve para verisi bayat gösterilmemeli.
- PWA: `src/app/manifest.ts` (standalone, "Ana Ekrana Ekle").
- Statik dosyalar (`/_next/static`) Next.js'in varsayılan uzun ömürlü `Cache-Control` başlığıyla tarayıcıda önbelleğe girer. Özel sipariş fotoğrafları `private, no-store` ile döner (`src/app/api/photos/[id]/route.ts`).

### 2.9 Dışarıya giden bağlantılar (egress) ve üçüncü taraflar

| Kim çağırır | Nereye | Ne gider |
|---|---|---|
| Sunucu | Push servisi (FCM / Mozilla / Apple) | Şifreli bildirim |
| Sunucu | `router.project-osrm.org` | Hizmet verenin konumu ve hedef kapının koordinatı (yol tarifi için, `doorRouteService.ts`) |
| Tarayıcı | `tiles.openfreemap.org` | Harita karosu istekleri (kullanıcının IP'si ve baktığı bölge) |

OSRM'e giden URL sabit bir host ve iki sayı çiftinden oluşur (`Number.isFinite` kontrolü), yani o çağrı SSRF'e açık değil. Ama kapı koordinatının açık bir demo sunucusuna gitmesi KVKK açısından not edilmeli (§3.10).

---

## 3. Güvenlik

### 3.1 Giriş: telefon + SMS kodu (OTP)

Dosyalar: `src/lib/auth/otp.ts`, `src/lib/services/authService.ts` (`requestOtp`, `checkOtp`, `verifyOtp`), `src/lib/db/auth.ts`.

| Özellik | Değer | Yer |
|---|---|---|
| Kod | 6 hane, `crypto.randomInt(0, 1_000_000)` (kriptografik rastgele, 10⁶ olasılık) | `requestOtp` |
| Saklama | Düz kod saklanmaz; `SHA-256(telefon:kod)` | `hashOtp` |
| Ömür | 5 dakika | `OTP_TTL_MS` |
| Deneme | Kod başına 5 yanlış, sonra yeni kod gerekir | `OTP_MAX_ATTEMPTS` |
| Gönderim limiti | Aynı numaraya dakikada 1, saatte 5 kod | `OTP_PER_MINUTE`, `OTP_PER_HOUR` |
| Tek kullanım | Doğru kod `consumed_at` ile tüketilir | `consumeOtp` |
| Telefon | Yalnız TR cep (5XX…), normalize edilir | `src/lib/phone.ts` |
| Log | Numara maskeli (`532***0001`) | `maskPhone` |

**Kaba kuvvet hesabı:** Saatte en fazla 5 kod × 5 deneme = **25 tahmin/saat/numara**. Başarı olasılığı saatte 25 / 1.000.000 = %0,0025, günde ~%0,06. Limit numara başınadır; saldırgan IP değiştirse de aynı numara için hız artmaz.

**SMS gerçek değil:** SMS sağlayıcısı bağlı değil. `OTP_ECHO=1` (veya development) iken kod cevapta `demoCode` olarak döner ve ekranda görünür (`echoOtp`). Railway demosunda `OTP_ECHO=1` açık (`docs/CANLIYA_ALMA.md`). Bu modda **adresi ve demo numarasını bilen herkes o hesaba girebilir**, demo süper admin dahil. Bu demo içindir; gerçek kullanımda `OTP_ECHO` kapatılır ve SMS sağlayıcısı bağlanır.

### 3.2 Oturum: JWT + sunucu tarafı oturum

Dosyalar: `src/lib/auth/jwt.ts`, `src/lib/auth/cookies.ts`, `src/lib/auth/middleware.ts`.

- **Access token:** JWT, `HS256` (jose), içinde yalnız `sub` (kullanıcı id) ve `role`. Ömür **15 dk**. `komsu_at` çerezi.
- **Refresh token:** 32 bayt rastgele, DB'de **SHA-256 özeti**, 30 gün, her kullanımda döner (eskisi iptal) (`rotateRefresh`). `komsu_rt` çerezi.
- **Oturum token'ı:** 24 bayt rastgele, DB `sessions` tablosunda, 30 gün. `komsu_sid` çerezi. Web istemcisi pratikte bununla yaşar: access çerezi 15 dk sonra düşünce `getAuth` oturum çerezine bakar.
- **Anahtar:** `JWT_SECRET` ortam değişkeni, en az 32 karakter; yoksa uygulama açılmaz, örnek değer production'da reddedilir (`requireJwtSecret`).
- **Rol token'a güvenilmez:** Token doğrulanınca kullanıcı DB'den yeniden okunur (`loadUser`). Rol değişikliği ya da hesap silme anında etkili olur.
- **İptal:** Çıkış → oturum silinir, refresh iptal (`logoutUser`). Numara değişince tüm oturumlar kapanır (`confirmPhoneChange`). Hesap silinince oturum ve token'lar silinir.
- **Session fixation yok:** Sunucu istemcinin önerdiği oturum kimliğini asla kabul etmez; her başarılı OTP'de yeni rastgele token üretir (`issueTokens`).
- Uyarı: `/api/auth/refresh` ve `/api/auth/otp/verify` token'ları JSON gövdesinde de döner (mobil/API istemcisi için). Web istemcisi bunları kullanmıyor (`/api/auth/verify` yalnız hesap döner), ama XSS olursa bu uç token sızdırabilir. **Sonraki adım:** web için gövdeden token'ı kaldırmak.

### 3.3 Cihaz kilidi (passkey / WebAuthn): ne yapıyor, ne yapmıyor

Dosyalar: `src/lib/passkey.ts`, `src/components/LoginGate.tsx`, `src/lib/services/authService.ts` (`enablePasskey`, `assertPasskey`, `requestDeviceLockSms`).

**Dürüst durum:** Bugünkü uygulama WebAuthn'un **kayıt** adımını tarayıcıda çalıştırır (`navigator.credentials.create`, platform doğrulayıcı, `userVerification: "required"`). Yani kullanıcı yüz/parmak izi ile cihazda bir anahtar çifti oluşturur. Ama:

- Challenge **tarayıcıda** üretiliyor, sunucuda değil.
- Sunucu yalnız `credentialId`'yi saklıyor; **açık anahtarı saklamıyor, imza doğrulamıyor** (attestation/assertion doğrulaması yok).
- Sonraki girişlerde `navigator.credentials.get` çağrılmıyor.

Bu yüzden cihaz kilidi şu an **"sipariş vermeden önce bu cihazda biyometri onayı alındı" adımı**dır (kullanıcı varlığı + niyet), kriptografik ikinci faktör değildir. Asıl kimlik doğrulama SMS kodudur. Biyometrisi olmayan cihazda yedek, SMS ile cihaz onayıdır; girişte son 10 dk içinde kod doğrulandıysa ikinci kod istenmez (`DEVICE_SMS_REUSE_MS`).

Sunucu tarafında zorunlu olan kısım: kimlik beyanı + cihaz kilidi tamam değilse sipariş API'si 403 döner (`requireReadyAccount`). Demo/pilot passkey kimlikleri production'da reddedilir.

**Sonraki adım:** Sunucuda challenge üret, açık anahtarı sakla, kayıt ve girişte imzayı doğrula (ör. `@simplewebauthn/server`). O zaman passkey gerçek ikinci faktör ya da şifresiz giriş olur.

### 3.4 Yetkilendirme (kim neyi yapabilir)

Dosyalar: `src/lib/auth/middleware.ts`, `src/lib/auth/staff.ts`, `src/lib/orders/orderAuth.ts`, rol matrisi `docs/mimari.md`.

- Roller: `customer`, `provider`, `service_admin`, `admin` + `super_admin` bayrağı. **Rol yalnız DB'den**; hiçbir gövde alanı rol yazamaz (`accountPatchSchema` rolü kabul etmez).
- Her korumalı uç `requireAuth` / `requireStaffAdmin` / `requireReadyAccount` çağırır. Next.js `middleware`/`proxy` dosyası yok; kontrol her route'ta açıkça yapılır.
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
- 5 yanlışta kod **yenilenir** ve müşteriye bildirilir; 3. turda (toplam 15 yanlış) **kalıcı kilit** (`HANDOFF_MAX_ROUNDS`). Kilitlenince yalnız kodsuz teslim talebi → müşteri itirazı → süper admin kararı.
- Ek olarak sipariş+tür başına dakikada 5 deneme (bellek içi).
- Kodu deneyebilen tek kişi zaten o siparişin hizmet verenidir (yetki kontrolü önce). En kötü durumda tahmin olasılığı ≈ 15/4096 ≈ **%0,37**, ve her yanlış müşteriye görünür iz bırakır.
- Doğru kod, durum değişikliği ve tahsilatla **aynı transaction'da** "kullanıldı" işaretlenir; yanlış deneme sayacı transaction dışında artar ki geri alınmasın.
- Kod DB'de düz saklanır (müşteriye gösterilmesi gerektiği için).

### 3.6 Girdi doğrulama, SQL injection, XSS

- **Zod:** Tüm gövdeler `parseBody` ile şemadan geçer (`src/lib/validation/*.schema.ts`). Geçersiz JSON → 400. Uzunluk sınırları (ad ≤200, adres ≤200, not ≤500, push endpoint ≤2000).
- **SQL injection:** Tüm sorgular `better-sqlite3` **prepared statement** (`?` / `@ad` parametreleri). Şablon dizesiyle kurulan SQL'lerde yalnız sabit kolon listeleri veya `?` yer tutucu dizileri birleştirilir (`src/lib/db/payments.ts`, `providerPrices.ts`, `admin.ts`); kullanıcı verisi SQL metnine girmez.
- **XSS:** React tüm metni varsayılan olarak kaçışlar. `dangerouslySetInnerHTML` yalnız sabit tema betiğinde (`src/app/layout.tsx`); `innerHTML` yalnız sabit `<span>` için (`MapCanvas.tsx`, `DoorRouteSheet.tsx`). Kullanıcı mesajı/yorumu HTML olarak basılmaz.
- **Eksik:** Content-Security-Policy ve diğer güvenlik başlıkları bu commit'te **yok** (`next.config.ts`'te `headers()` yok). Paralel dalda ekleniyor; birleşmeden "var" deme.

### 3.7 CSRF ve CORS

- Kimlik çerezleri `SameSite=Lax`: başka siteden gelen `POST/PATCH/DELETE` isteğine tarayıcı çerezi **eklemez**. Tüm değiştiren uçlar POST/PATCH/DELETE; GET uçları veri değiştirmez (yalnız süresi dolan talepleri kapatan zararsız bakım işi çalışır).
- API, CORS başlığı göndermez; başka kökenden gelen JavaScript cevabı okuyamaz (Same-Origin Policy).
- Ayrı CSRF token'ı yok. **Sonraki adım:** değiştiren uçlarda `Origin` başlığı kontrolü (savunma derinliği).

### 3.8 Dosya yükleme

`src/lib/services/photoService.ts`:

- Tür **içerikten** (magic byte) belirlenir: yalnız JPEG, PNG, WebP. Uzantıya/Content-Type'a güvenilmez.
- Boyut ≤ 2,5 MB; gövde okunmadan önce `Content-Length` kontrolü (413).
- Dosya adı sunucuda rastgele (`randomUUID`), kullanıcı adı yola girmez (path traversal yok).
- Dosyalar `public/` altında değil `/app/data/uploads`'ta; yalnız `/api/photos/[id]` üzerinden, yetki kontrolüyle servis edilir.
- Sipariş başına 4, portföyde 16 fotoğraf sınırı.
- **Eksik:** EXIF (GPS dahil) silinmiyor; `X-Content-Type-Options: nosniff` yok. **Sonraki adım.**

### 3.9 Moderasyon ve kötüye kullanım

- Mesajlar gönderilmeden önce süzülür (`src/lib/moderation/messageModeration.ts`): küfür/hakaret, telefon/e-posta/IBAN/sosyal medya paylaşımı veya istenmesi, platform dışı ödeme teklifi, spam → **engellenir** ve kullanıcıya nedeni söylenir. Türkçe karakter ve harf oyunlarına karşı normalizasyon (`normalize.ts`). Olaylar `message_moderation_events`'e yazılır.
- Hız limitleri (DB tabanlı): mesaj dakikada 8 / saatte 40 (`messageService.ts`), destek talebi saatte 5, veri indirme saatte 3, şikâyet günde 1/veren.
- Engelleme ve şikâyet (`blockService.ts`), yönetimden askı (`admin_audit` ile).

### 3.10 KVKK

| İlke | Uygulamada | Yer |
|---|---|---|
| Aydınlatma + açık onay | Yeni hesapta KVKK metni ve koşullar kabul edilmeden hesap açılmaz; kabul kaydedilir | `verifyOtp` (`TERMS_REQUIRED`), `src/lib/db/terms.ts`, `/kvkk`, `/kosullar` |
| Veri minimizasyonu | Yalnız telefon, ad, (isteğe bağlı) ev konumu ve kapı adresi. E-posta, şifre, T.C. no **yok** | `users` şeması |
| Erişim hakkı (md. 11) | "Verilerimi indir": JSON, saatte 3 | `src/app/api/account/export/route.ts`, `accountExportService.ts` |
| Silme | Anonimleştirme, tek transaction: telefon `deleted:<id>`, ad/konum/passkey/avatar boşalır, kapı adresleri silinir, oturum/token/OTP/push aboneliği/bildirim silinir, yorumlar "Silinmiş hesap" olur, fotoğraf dosyaları commit sonrası silinir. Sipariş ve defter satırları (mali kayıt) kimliksiz kalır | `deleteAccount` (`authService.ts`) |
| Gizlilik | Kapı adresi yalnız kabulden sonra karşı tarafa; özel fotoğraflar `no-store`; loglarda telefon maskeli; sohbetle kişisel bilgi paylaşımı engelli | |
| **Eksik** | Sunucu Railway'de (yurt dışı); kapı koordinatı OSRM demo sunucusuna gidiyor; eski OTP kayıtları için saklama süresi/temizlik işi yok; EXIF silinmiyor. Gerçek pilotta: Türkiye'de barındırma veya yurt dışı aktarım için açık rıza, kendi OSRM'imiz, saklama politikası | |

### 3.11 Loglama ve izleme

- `pino` ile JSON log, stdout'a (`src/lib/logger.ts`); Railway "View Logs"ta görünür. 4xx `warn`, 5xx `error` (`src/lib/http/response.ts`). İstemciye iç hata ayrıntısı gitmez ("Sunucu hatası.").
- Güvenlik olayları: OTP limit aşımı (maskeli numara), numara değişikliği, moderasyon engelleri, yönetim işlemleri (`admin_audit`).
- **Eksik:** Uygulama içi erişim logu, merkezi log saklama, alarm/uyarı, metrik. **Sonraki adım.**

### 3.12 Gizli bilgiler ve dağıtım

- Gizli değerler (`JWT_SECRET`, `VAPID_PRIVATE_KEY`, webhook sırları) ortam değişkeninde; repoda yok (`.gitignore`, `.dockerignore` `.env`'i dışlar; yalnız `.env.example`).
- Ödeme webhook'u ve iç cron ucu paylaşılan sırla korunur (`x-callback-secret`, `x-internal-key`); webhook sırrı yoksa 501 döner (`src/app/api/payments/webhook/route.ts`, `expireOrdersService.ts`). HMAC imza değil, düz karşılaştırma. **Sonraki adım.**
- Docker imajı tam `node:22-bookworm`, dev bağımlılıklarıyla, **root** kullanıcıyla çalışır (`Dockerfile`'da `USER` yok). **Sonraki adım:** çok aşamalı, slim, `USER node`.
- CI yok (`.github/workflows` yok); Railway `main`'e her push'ta derler. Kalite kapısı yerelde `npm run check` (lint + typecheck + test + knip).

---

## 4. OWASP Top 10 (2021) eşlemesi

| # | Risk | Durum | Neden |
|---|---|---|---|
| A01 | Broken Access Control | **Karşılandı** | Her route'ta `requireAuth`; rol DB'den; sipariş sahipliği `orderAuth.ts`; görünmeyen sipariş 404; özel fotoğraf yetkili; tutar/durum istemciden gelmez. Testlerle korunuyor. |
| A02 | Cryptographic Failures | **Kısmen** | TLS edge'de; JWT HS256 + ≥32 karakter sır; OTP ve refresh token SHA-256. Ama: DB diskte şifresiz, oturum token'ı düz, OTP özetinde sunucu sırrı yok (DB sızarsa 6 haneli kod kolay bulunur, ama kod 5 dk ömürlü ve tek kullanımlık). |
| A03 | Injection | **Karşılandı** | Prepared statement; zod; React kaçışlama. |
| A04 | Insecure Design | **Kısmen** | Kod kilidi, hız limitleri, sunucu fiyatı, kodsuz teslime itiraz süreci iyi tasarım. Ama passkey sunucuda doğrulanmıyor; demo modda OTP ekranda. |
| A05 | Security Misconfiguration | **Kısmen** | `JWT_SECRET` zorunlu ve örnek değer reddedilir; Secure çerez otomatik. Eksik: CSP/HSTS/X-Frame-Options/nosniff başlıkları, `X-Powered-By` açık, konteyner root. |
| A06 | Vulnerable and Outdated Components | **Kısmen** | Güncel sürümler (Next 16, React 19, zod 4), `package-lock.json` + `npm ci`. Otomatik `npm audit`/Dependabot/CI yok. |
| A07 | Identification and Authentication Failures | **Kısmen** | OTP entropisi, ömür, deneme ve gönderim limitleri, oturum iptali, fixation yok. Eksik: gerçek SMS, IP bazlı limit, refresh token yeniden kullanım tespiti, sunucu tarafı WebAuthn. |
| A08 | Software and Data Integrity Failures | **Kısmen** | Kilitli bağımlılık; para hareketleri transaction + defter. Webhook HMAC değil; CI/imzalı build yok. |
| A09 | Security Logging and Monitoring Failures | **Kısmen** | pino JSON, maskeli telefon, `admin_audit`, moderasyon olayları. Alarm ve merkezi saklama yok. |
| A10 | Server-Side Request Forgery | **Kısmen** | OSRM çağrısı sabit host + sayısal koordinat (güvenli). Ama push aboneliğinde endpoint herhangi bir URL olabiliyor (`push.schema.ts`: yalnız `z.string().url()`); sunucu oraya POST atar. **Sonraki adım:** yalnız `https` ve bilinen push servisi hostları. |

Pilot dışı (bilinçli): gerçek ödeme (PCI DSS kapsamı yok, para simülasyon), gerçek kimlik doğrulama (e-Devlet/NFC simülasyon), WAF.

---

## 5. Hocanın sorabileceği sorular

Biçim: **kalın satır = ilk söyleyeceğin cümle**, altı = gerekirse ayrıntı.

### 5.1 Ağ ve protokoller

**S1. HTTPS'i nasıl sağlıyorsunuz?**
**Railway'in edge proxy'si TLS'i sonlandırıyor; sertifikayı ve yenilemeyi platform yönetiyor.** Telefon ile edge arası TLS ile şifreli, edge'den konteynere Railway'in iç ağında düz HTTP. Uygulama HTTPS'ten geldiğini `X-Forwarded-Proto` başlığından anlayıp çerezi `Secure` yapıyor (`cookieSecure.ts`).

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
**Dışarıya yalnız edge'in 443 (ve yönlendirme için 80) portu; konteyner içte 3000'i dinliyor.** Konteynerin portu doğrudan internete açık değil. Sunucudan dışarı yalnız 443'e çıkış var: push servisleri ve OSRM.

**S9. IPv6 destekliyor mu?**
**İstemci tarafı edge'in işi; uygulama konteyner içinde IPv4 `0.0.0.0:3000`'i dinliyor.** Telefon IPv6 ile edge'e gelebilir, edge bize iletir. Servisler arası özel ağ kullanmıyoruz (tek servis).

**S10. CDN var mı? Gecikme ne kadar?**
**CDN yok; statik dosyalar konteynerden uzun ömürlü önbellek başlığıyla geliyor, harita karoları openfreemap'ten.** Gecikme bölgeye bağlı; Railway bölgesini Türkiye'ye en yakın Avrupa bölgesi seçmek doğru. DB süreç içi olduğu için sunucu tarafı süre çok küçük: ölçümde sipariş oluşturma ~1,8 ms, sipariş listesi ~0,2 ms (`docs/performans.md`); toplam gecikmeyi ağ belirliyor. Sonraki adım: önüne Cloudflare gibi bir CDN/WAF.

**S11. `X-Forwarded-Proto` sahte gönderilirse?**
**Yalnız o cevaptaki çerezin `Secure` bayrağı etkilenir, kimlik doğrulama etkilenmez.** Konteynere edge dışından ulaşılamıyor. İstemci IP'si (`X-Forwarded-For`) hiçbir kararda kullanılmıyor.

**S12. Service worker ne yapıyor, çevrimdışı çalışıyor mu?**
**Yalnız push bildirimi gösterip tıklayınca ilgili siparişi açıyor; önbellek yapmıyor, çevrimdışı mod yok.** Bilinçli: sipariş durumu, teslim kodu ve bakiye bayat gösterilmemeli. Çevrimdışıyken kullanıcıya uyarı çıkıyor.

**S13. Sunucu dışarıya hangi bağlantıları açıyor?**
**Push servislerine (şifreli bildirim) ve yol tarifi için `router.project-osrm.org`'a.** OSRM URL'i sabit host + sayısal koordinat olduğu için SSRF'e açık değil. Push endpoint'i şu an herhangi bir URL olabiliyor; **Sonraki adım:** bilinen push hostlarıyla sınırlamak.

**S14. CORS nasıl ayarlı?**
**CORS başlığı göndermiyoruz; tarayıcı başka kökenden gelen JavaScript'in cevabı okumasını engelliyor.** API ve arayüz aynı kökende, CORS'a ihtiyaç yok.

### 5.2 Güvenlik

**S15. Neden JWT? Neden oturum değil?**
**İkisini birlikte kullanıyoruz: 15 dk'lık JWT hızlı doğrulama için, sunucudaki oturum kaydı iptal edilebilirlik için.** JWT'de yalnız kullanıcı id ve rol var, ama rolü her istekte DB'den yeniden okuyoruz; yani token'daki rol değişse bile yetki DB'ye göre. Çıkış ve numara değişikliği sunucu oturumunu siler.

**S16. Token çalınırsa ne olur?**
**Çerezler HttpOnly, JavaScript okuyamaz; çalınsa bile access token 15 dk geçerli, oturum çıkışla veya numara değişikliğiyle sunucudan iptal edilir.** HTTPS'te `Secure` olduğu için düz HTTP'de gönderilmez. Refresh token DB'de özet olarak duruyor, her kullanımda dönüyor. Eksik: dönen refresh'in yeniden kullanımını tespit edip tüm aileyi iptal etmek (**Sonraki adım**).

**S17. Session fixation mümkün mü?**
**Hayır; sunucu istemcinin verdiği oturum kimliğini kabul etmiyor, her girişte yeni rastgele token üretiyor.** Oturum token'ı 24 bayt `crypto.randomBytes`, `issueTokens` içinde.

**S18. SMS koduna kaba kuvvet?**
**Kod başına 5 deneme, numara başına saatte 5 kod: saatte en fazla 25 tahmin, başarı olasılığı %0,0025.** Kod 5 dk geçerli ve tek kullanımlık, DB'de düz değil SHA-256 özet. Limit numara bazlı olduğu için IP değiştirmek işe yaramaz.

**S19. OTP neden 6 hane?**
**10⁶ olasılık; deneme ve zaman limitleriyle birlikte sektör standardı (bankalar da 6 hane).** Daha uzun kod kullanıcıyı yorar, güvenliği asıl sağlayan deneme limiti.

**S20. SIM swap saldırısı?**
**SMS tabanlı her sistem gibi SIM swap'e karşı tek başına korumasız; bunun için cihaz kilidi adımı var ama bugün sunucuda kriptografik olarak doğrulanmıyor.** Hedef: passkey'i sunucuda doğrulayıp yeni cihazda girişte passkey veya bekleme süresi istemek. Numara değişikliği zaten yeni numaraya kod ister ve tüm oturumları kapatır.

**S21. MITM (ortadaki adam)?**
**Telefon–edge arası TLS; sertifika doğrulaması tarayıcıda, ve çerezler `Secure`.** Saldırgan sahte Wi-Fi kursa bile geçerli sertifika üretemez. HSTS başlığı kodda yok (**Sonraki adım**), yani kullanıcı adresi `http://` ile yazarsa ilk istek teorik olarak yakalanabilir (SSL stripping). HTTP→HTTPS yönlendirmesini platform yapıyor; §8'deki komutla doğrula.

**S22. Replay (tekrar oynatma) saldırısı?**
**OTP tek kullanımlık ve 5 dk; teslim kodu bir kez kullanılınca "kullanıldı" işaretleniyor; refresh token her kullanımda değişiyor.** Yakalanmış bir istek TLS içinde olduğu için zaten görülemez. Access token 15 dk içinde tekrar kullanılabilir; bu JWT'nin doğası, kısa ömürle sınırlıyoruz.

**S23. Rate limit nerede?**
**Uygulama içinde, iş kuralı bazında: OTP, kod denemesi, mesaj, destek, veri indirme, şikâyet.** Çoğu DB tabanlı (yeniden başlatmada kaybolmaz), teslim kodunun dakika limiti bellek içi. IP bazlı/edge seviyesinde genel limit yok (**Sonraki adım**: Cloudflare/edge rate limit veya Redis).

**S24. DDoS'a karşı?**
**Uygulama seviyesinde korumamız yok; platformun altyapı korumasına dayanıyoruz.** Tek konteyner olduğu için yoğun saldırıda servis durur. **Sonraki adım:** önüne Cloudflare (WAF + DDoS + rate limit), IP bazlı limit, yatay ölçek için Postgres + birden çok replika.

**S25. XSS?**
**React tüm metni otomatik kaçışlıyor; kullanıcı verisini HTML olarak basan yer yok.** Tek `dangerouslySetInnerHTML` sabit tema betiği. Çerezler HttpOnly. CSP başlığı bu commit'te yok, paralel dalda ekleniyor; eklenince savunma derinliği olacak.

**S26. CSRF?**
**Çerezler `SameSite=Lax`: başka siteden gelen POST/PATCH/DELETE'e tarayıcı çerez eklemiyor.** Değiştiren tüm uçlar GET değil. Ayrı CSRF token'ı yok; **Sonraki adım** `Origin` kontrolü.

**S27. SQL injection?**
**Tüm sorgular prepared statement; kullanıcı verisi SQL metnine hiç girmiyor.** Dinamik kurulan yerlerde yalnız `?` yer tutucuları ve sabit kolon adları birleştiriliyor. Ayrıca zod şeması tipi ve uzunluğu önceden sınırlıyor.

**S28. Neden şifre yok?**
**Şifre saklamamak, sızacak şifre olmaması demek; kimlik telefon sahipliğiyle (SMS kodu) kanıtlanıyor.** Mahalle uygulaması kullanıcıları için şifre unutma/yeniden kullanma sorunlarını ortadan kaldırıyor. Hedef: şifresiz giriş için sunucuda doğrulanan passkey.

**S29. Passkey nasıl çalışıyor?**
**Normalde: cihaz bir anahtar çifti üretir, özel anahtar cihazdan çıkmaz, sunucu açık anahtarla imzalı challenge'ı doğrular; bizde bugün kayıt adımı tarayıcıda yapılıyor ama sunucu imzayı doğrulamıyor.** Yani şu anki "cihaz kilidi" sipariş öncesi biyometri onayı adımı, kriptografik ikinci faktör değil; asıl doğrulama SMS kodu. Sunucu tarafını (`@simplewebauthn/server` ile challenge + imza doğrulama) bir sonraki adım olarak planladık. *(Bunu kendin söyle; hoca bulursa zor durumda kalırsın.)*

**S30. Veriler şifreli mi? (at rest)**
**İletimde evet (TLS); diskte uygulama seviyesinde şifreleme yok, SQLite dosyası düz.** Hassas kısımlar özetli: OTP kodları ve refresh token'lar SHA-256. Şifre ve kart bilgisi hiç tutulmuyor. **Sonraki adım:** SQLCipher veya yönetilen Postgres'in disk şifrelemesi, yedeklerin şifrelenmesi.

**S31. Teslim kodu neden 4 hane, yetmez mi?**
**4096 olasılık ama en fazla 15 deneme sonra kalıcı kilit; tahmin şansı %0,37 ve her yanlış müşteriye görünür.** Kodu deneyebilen tek kişi zaten o siparişin hizmet vereni. Kapıda sesli söylenecek kod kısa olmalı; güvenliği deneme limiti sağlıyor.

**S32. Dosya yükleme güvenli mi?**
**Tür içerikten (magic byte) kontrol ediliyor, yalnız JPEG/PNG/WebP, 2,5 MB, rastgele dosya adı, servis yetki kontrolüyle.** Dosyalar `public/` altında değil, doğrudan URL'den erişilemez. Eksik: EXIF/GPS temizliği ve `nosniff` başlığı (**Sonraki adım**).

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
**Vitest ile 85 dosyada yaklaşık 400 test: iş kuralları, durum makinesi, yetki, para tutarlılığı, moderasyon.** Güvenlik testleri: JWT, OTP, çerez bayrağı, sipariş yetkisi, foto gizliliği, kod kilidi, hesap silme. Ayrıca iki tur uçtan uca kullanıcı testi yapıldı. `npm run check` = lint + typecheck + test + knip.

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
**Evet, demo Railway'de çalışıyor ve yol tarifi için koordinat açık OSRM sunucusuna gidiyor.** Demo verisiyle sorun değil; gerçek pilotta Türkiye'de barındırma ya da KVKK md. 9 kapsamında açık rıza, kendi OSRM sunucumuz gerekir.

**S48. Moderasyon yanlış engellerse? İfade özgürlüğü?**
**Engelleme nedeni kullanıcıya açıkça söyleniyor, olay kaydediliyor, şikâyet ve destek kanalı var.** Amaç dolandırıcılığı (platform dışı ödeme, IBAN) ve tacizi önlemek; adres ve kapı tarifi serbest.

**S49. Konum verisi?**
**Ev konumu isteğe bağlı ve hesap silinince siliniyor; kapı adresi yalnız kabul sonrası karşı tarafa.** Tarayıcı konum izni yalnız HTTPS'te çalışır, kullanıcı reddedebilir.

---

## 6. Zayıf noktalar ve dürüst cevaplar

Hoca bulmadan önce sen söyle: "Bilinçli pilot kapsamı, şu sırayla kapatacağız."

| Zayıf nokta | Dürüst cümle |
|---|---|
| Passkey sunucuda doğrulanmıyor | "Cihaz kilidi şu an biyometri onay adımı; imza doğrulaması bir sonraki adım." |
| SMS simülasyon, demoda kod ekranda | "Gerçek SMS sağlayıcısı yok; demo modunda kod ekranda, canlı adresi kamuya açmıyoruz." |
| Güvenlik başlıkları (CSP, HSTS, X-Frame-Options, nosniff) yok | "Bu sürümde yok, ayrı dalda ekleniyor." (Birleşmişse: "eklendi") |
| Yedek yok | "Tek kopya; online backup + şifreli dış depolama planlı." |
| Tek konteyner, tek replika, SQLite | "Pilot için bilinçli; geçiş yolu Postgres + Redis + çok replika." |
| IP bazlı limit / WAF / DDoS koruması yok | "İş kuralı limitleri var; edge seviyesinde koruma için Cloudflare planlı." |
| Diskte şifreleme yok | "İletim şifreli, hassas token'lar özetli; disk şifrelemesi sonraki adım." |
| Push endpoint'i her URL'yi kabul ediyor (SSRF) | "Bilinen push hostlarıyla sınırlayacağız." |
| Token'lar bazı JSON cevaplarında da dönüyor | "Web istemcisi kullanmıyor; web için kaldıracağız." |
| EXIF temizliği yok | "Yüklenen fotoğraftan GPS verisi silinecek." |
| Konteyner root, CI yok | "Slim imaj + `USER node` + GitHub Actions planlı." |
| Veri yurt dışında, OSRM üçüncü taraf | "Demo için; gerçek pilotta Türkiye'de barındırma ve kendi OSRM." |

---

## 7. Sonraki adımlar

Öncelik sırasıyla:

1. **Sunucu tarafı WebAuthn:** challenge sunucuda, açık anahtar DB'de, kayıt ve girişte imza doğrulama (`@simplewebauthn/server`).
2. **Gerçek SMS sağlayıcısı** (Netgsm, İleti Merkezi vb.), `OTP_ECHO` kapalı; teslim raporu için **imzalı webhook** (HMAC + zaman damgası, sabit zamanlı karşılaştırma).
3. **Güvenlik başlıkları:** CSP (nonce'lu, `report-uri`/`report-to` ile ihlal raporu), HSTS, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; `poweredByHeader: false`.
4. **Edge koruması:** Cloudflare (WAF, DDoS, IP bazlı rate limit, bot koruması); OTP isteğine IP + cihaz bazlı limit (SMS pompalama dolandırıcılığına karşı).
5. **Yedek:** SQLite online backup, şifreli, dış depolama, düzenli geri yükleme provası.
6. **Ölçek:** Postgres (yönetilen, disk şifreli, PITR), bellek içi limitler için Redis, fotoğraflar için S3 uyumlu depolama, çok replika.
7. **Küçük kod düzeltmeleri:** push endpoint allowlist, web cevaplarından token'ı çıkarma, refresh yeniden kullanım tespiti, oturum token'ını özetli saklama, OTP özetine sunucu sırrı (HMAC), EXIF temizliği, eski OTP kayıtlarını silen saklama işi, `Origin` kontrolü.
8. **Dağıtım:** çok aşamalı slim Docker imajı, `USER node`; GitHub Actions'ta `npm run check` + `npm audit`; Dependabot.
9. **İzleme:** Sentry, merkezi log, uptime alarmı.
10. **Bağımsız sızma testi** (pentest) ve KVKK uyum incelemesi; Türkiye'de barındırma, kendi OSRM sunucusu.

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

# HTTP/2 anlaşılıyor mu, hangi başlıklar dönüyor (HSTS, CSP var mı)
curl -sI --http2 https://$HOST | head -20

# HTTP → HTTPS yönlendirmesi var mı
curl -sI http://$HOST | head -5

```

Çerezler yalnız girişte yazılır; bayrakları tarayıcıda giriş yaptıktan sonra kontrol et (aşağıda).

Tarayıcıda: kilit simgesi → sertifika ayrıntısı; DevTools → Network → Protocol sütunu (`h2`); Application → Cookies (`komsu_sid`, `komsu_at` → HttpOnly, Secure, Lax).

Sunum günü: demo bitince `OTP_ECHO=1` olan canlı adresi paylaşmaya devam etme; gerekirse Railway'de servisi durdur.
