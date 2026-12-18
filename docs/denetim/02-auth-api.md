# 02 — Kimlik doğrulama, yetkilendirme ve API katmanı denetimi

Kapsam: `src/lib/auth/*`, `orderAuth.ts`, `selfOrder.ts`, `src/lib/http/*`, `src/lib/validation/*`, `src/app/api/**`, `authService`, `staffAdminService`, `adminService`, `messageService` + `src/lib/moderation`, `photoService`, `passkey.ts`, `scripts/*.mjs`.
Yöntem: kod yollarını okuyarak doğrulama, ayrıca scratchpad'de geçici vitest çalıştırma (repo dosyasına dokunulmadı).

Özet: **Kritik 2 · Yüksek 5 · Orta 6 · Düşük 9**

Doğru çalışan kısımlar (bunlara dokunmayın): JWT `role` claim'i yok sayılıyor, kullanıcı her istekte DB'den okunuyor. Order/mesaj/bildirim/foto silme uçlarında taraf kontrolü var (`assertOrderVisible`, `requireOrderParty`, `row.user_id !== user.id`). `service_admin` sipariş, cüzdan yazma ve `/providers/me/*` uçlarına giremiyor. `ALLOW_SELF_ORDER` production'da okunmuyor. Upload'da path traversal yok (dosya adı DB'deki UUID'den kuruluyor, MIME magic-byte ile tespit ediliyor). OTP doğrulaması senkron çalıştığı için deneme sayacında yarış durumu yok.

---

## KRİTİK

### K1 — Hesabı silinen müşterinin siparişleri bir sonraki yeni kullanıcıya geçiyor (IDOR / veri sızıntısı)
- **Dosya:** `src/lib/services/authService.ts:119-123` (`attachOrphanOrders`), `src/lib/db/auth.ts:159-161`, `src/lib/db/auth.ts:284-286` (`unlinkUserOrders`), `authService.ts:199-212`
- **Problem:** Hesap silinince siparişler `user_id = NULL` yapılıyor. İlk kez OTP ile giren **her** yeni kullanıcı için `UPDATE orders SET user_id = ? WHERE user_id IS NULL` çalışıyor. Bu sorgu sahipsiz kalan **bütün** siparişleri o yeni kullanıcıya bağlıyor.
- **Senaryo:** Müşteri A hesabını siler. Ertesi gün tamamen ilgisiz B ilk kez giriş yapar. A'nın bütün siparişleri B'nin "Sipariş" sekmesinde çıkar: adres/pencere, mesajlar, fotoğraflar, teslim kodları, tutarlar. B bu siparişleri iptal edebilir, yorum yazabilir, itiraz açabilir.
- **Düzeltme:** `attachOrphanOrders` fonksiyonunu ve `verifyOtp` içindeki çağrısını tamamen silin (siparişler hep `user.id` ile oluşturuluyor, sahipsiz sipariş üretilmesi beklenmiyor). Hesap silmeyi Y1'deki gibi anonimleştirmeye çevirin ve `unlinkUserOrders` kullanmayın.

### K2 — Production'da OTP kodu yanıtta ve ekranda açıkça dönüyor: telefon numarasını bilen herkes o hesaba (admin dahil) girebilir
- **Dosya:** `src/lib/services/authService.ts:72` (`sms: "Komşudan giriş kodu: ${code} ..."`), `src/app/api/auth/otp/route.ts:13`, `src/app/api/auth/otp/request/route.ts:13`, `src/components/LoginGate.tsx:164`
- **Problem:** `demoCode` production'da gizleniyor ama `sms` alanı kodu her ortamda içeriyor ve arayüz bu alanı doğrudan gösteriyor. README de bunu "bilinen sınır" olarak not etmiş, yani `OTP_ECHO` korumasının hiçbir etkisi yok.
- **Senaryo:** `POST /api/auth/otp {"phone":"5XXXXXXXXX"}` isteğinin yanıtındaki `sms` metninde 6 haneli kod var. Bu kodla `/api/auth/verify` çağrılınca super_admin oturumu açılıyor, ardından cüzdan, kodsuz teslim onayı ve askıya alma gibi her işlem yapılabiliyor.
- **Düzeltme:** `requestOtp` dönüşünde kodu yalnız `echoOtp()` true ise ekleyin: `sms: echoOtp() ? \`... ${code} ...\` : "Kod telefonuna gönderildi."`. Gerçek SMS entegrasyonu yoksa production'da `sms` alanını hiç döndürmeyin. LoginGate'te `sms` yalnız `demo` doluysa gösterilsin. README'deki "sms metninde simülasyon kodu hâlâ durur" satırını kaldırın.

---

## YÜKSEK

### Y1 — Hesap silme pratikte her zaman 500 dönüyor ve yarım iş bırakıyor
- **Dosya:** `src/lib/services/authService.ts:199-212`, `src/lib/auth/routeAccount.ts:58-64`
- **Problem:** `DELETE FROM users` çalışırken `wallets`, `wallet_ledger`, `wallet_pending_earnings`, `messages.sender_id`, `disputes.opened_by`, `message_reports.reporter_id` tabloları hâlâ kullanıcıya FK ile bağlı (`foreign_keys=ON`). Cüzdan ekranını bir kez açmak bile (`getWallet` → `ensureWalletRow`) satır oluşturuyor. Scratchpad testinde sonuç `FOREIGN KEY constraint failed` oldu, kullanıcıya "Sunucu hatası." döndü. `deletePortfolioForUser` ise transaction **dışında** ve daha önce çalıştığı için foto dosyaları ve satırları kalıcı olarak siliniyor. Kısacası hesap silinmiyor ama fotoğraflar gidiyor. Ayrıca aktif sipariş ve rezerv bakiye kontrolü yok.
- **Senaryo:** Jüri "Hesabı sil" butonuna basar, ekranda "Sunucu hatası." çıkar ve avatar/portföy kaybolur.
- **Düzeltme:** Hard delete yerine anonimleştirin. Tek transaction içinde: `users` satırında `phone = 'deleted:'||id`, `name = full_name = ''`, `passkey_id = NULL`, `avatar_url = NULL`, `identity_verified = 0` yapın (gerekirse yeni bir `deleted_at` kolonu ekleyin). Oturumları ve refresh token'ları silin, bildirimleri silin, siparişlerin `user_id` değerini **koruyun**. Foto silmeyi de aynı transaction'a alın. `assertDeletable` içine şu kontrolleri ekleyin: açık sipariş (`status NOT IN ('completed','cancelled','rejected')`) varsa ya da `wallets.reserved > 0` veya `pending > 0` ise 409 `ACCOUNT_BUSY` ve mesaj "Açık siparişin veya bekleyen bakiyen varken hesap silinemez." `getAuth` ve `loadUser` silinmiş kullanıcıyı null döndürsün.

### Y2 — `.env.example` içindeki örnek JWT_SECRET kabul ediliyor, token sahteleme mümkün
- **Dosya:** `src/lib/auth/jwt.ts:11-19`, `.env.example:5`
- **Problem:** README `cp .env.example .env` diyor. Örnek değer (`change-me-to-a-long-random-string-at-least-32-chars`) 32 karakterden uzun olduğu için `requireJwtSecret` bunu geçiriyor. Gizli anahtar herkesin görebildiği bir metin olmuş oluyor.
- **Senaryo:** Saldırgan `{sub: "<hedef kullanıcı id>"}` içeren bir HS256 token'ı bu anahtarla imzalar ve `Authorization: Bearer` ile gönderir. Kullanıcı id'leri `customerId`, `providerId`, mesaj `senderId` ve geçmiş `actorId` alanlarında zaten açık; demo id'leri (`demo-musteri`, `staff-hizmet-admin`) ise sabit.
- **Düzeltme:** `requireJwtSecret` içinde değer `change-me` ile başlıyorsa veya .env.example'daki metne eşitse ve `NODE_ENV === "production"` ise hata fırlatın. `.env.example` değerini boş bırakıp yorum satırına `openssl rand -hex 32` yazın.

### Y3 — `npm run admin:create` (ve yanlışlıkla `demo:reset`) production DB'sine demo admini ve demo verisini yazıyor
- **Dosya:** `vitest.config.ts:18-23` (`NODE_ENV: adminCreate ? process.env.NODE_ENV || "development"`), `src/lib/db/seed.ts:135-146`, `scripts/demo-reset.mjs:10`
- **Problem:** `next start` NODE_ENV'i kendi içinde ayarlıyor, sunucu kabuğunda ise genelde `NODE_ENV` tanımlı olmuyor. README'deki `npm run admin:create -- 5XX super_admin` komutu bu durumda `development` modunda DB'yi açıyor ve `seedCatalog` çalışıyor. Sonuçta production DB'ye `staff-hizmet-admin` (5321100099, service_admin, `demo-staff-passkey`), `demo-admin-c1`/`c2` müşterileri ve demo siparişleri ekleniyor. `demo-reset.mjs` de yalnız kabuktaki `NODE_ENV`'e baktığı için production sunucusunda canlı DB'yi silip demo DB kurabiliyor. K2 ile birleşince herkes 5321100099 ile Hizmet Admini olabiliyor.
- **Düzeltme:** `vitest.config.ts` içinde adminCreate için `NODE_ENV: "production"` sabitleyin (admin:create ortamdan bağımsız olarak demo seed çalıştırmamalı). Alternatif olarak `seedCatalog`'a `KOMSU_NO_DEMO_SEED=1` bayrağı ekleyip `admin-create.mjs` içinde set edin. `demo-reset.mjs` için açık onay isteyin (`--yes-wipe` argümanı yoksa çıkış yapsın) ve DB'de `staff-hizmet-admin` dışında gerçek kullanıcı varsa reddetsin.

### Y4 — Müşterinin kapı/teslim/hasar fotoğrafları hizmet verenin herkese açık profilinde yayınlanıyor
- **Dosya:** `src/lib/services/photoService.ts:107-127` (`workPhotosForProvider` → `order_photos`), `src/app/api/providers/[id]/photos/route.ts:10-16` (oturumsuz), `src/lib/services/catalogService.ts:97`, `src/app/api/photos/[id]/route.ts:11-17`
- **Problem:** "İş fotoğrafları" portföyle birlikte o verenin **bütün sipariş fotoğraflarını** da içeriyor: `pickup`, `delivery`, `damage`, `dropoff`. Teslim fotoğrafı zorunlu ve müşterinin kapısını/daire numarasını gösteriyor. `/api/photos/[id]` uçlarında kimlik kontrolü yok, üstelik `Cache-Control: public, immutable` gönderiliyor.
- **Senaryo:** Oturum açmamış biri `GET /api/providers/<elif>/photos` isteğiyle Elif'in teslim ettiği müşterilerin kapı fotoğraflarını listeleyebiliyor.
- **Düzeltme:** `workPhotosForProvider` içinden `order_photos` sorgusunu çıkarın, yalnız `gallery_photos kind='portfolio'` kalsın. `/api/photos/[id]` içinde `order_photos` satırı bulunursa `getAuth` + `canSeeOrder(user, order)` kontrolü yapın, değilse 404 dönün. Bu fotoğraflar için `Cache-Control: private, no-store` gönderin. Portföy, avatar ve yorum fotoğrafları public kalabilir.

### Y5 — İtirazı, şikâyet edilen hizmet veren kendisi "çözüldü" diye kapatabiliyor
- **Dosya:** `src/lib/services/disputeService.ts:88-100` (`resolveDispute` → yalnız `requireOrderParty`), `src/app/api/disputes/[id]/route.ts`
- **Problem:** Siparişin her iki tarafı da itirazı `resolved` yapabiliyor. Dokümana göre kararı admin vermeli. `openDispute` (56-76) sipariş durumuna da bakmıyor: `pending` veya `cancelled` siparişe itiraz açılabiliyor. Sipariş `disputed` durumuna geçmiyor, rezerv de bloke edilmiyor.
- **Senaryo:** Müşteri "eksik çamaşır" itirazı açar, veren `PATCH /api/disputes/<id> {"status":"resolved"}` gönderir ve itiraz kapanır. Admin listesinde de kapalı görünür.
- **Düzeltme:** `resolveDispute` başına `assertSuperAdmin(user)` koyun (açan kişinin geri çekmesine izin verilecekse `existing.opened_by === user.id` istisnası eklenebilir). `openDispute` yalnız `ready`, `admin_pending` ve `completed` durumlarında (completed için de belirli bir süre içinde) izin versin, diğerlerinde 409 `INVALID_TRANSITION` "Bu aşamada itiraz açılamaz." dönsün.

---

## ORTA

### O1 — super_admin, müşteri adına "onay" adımlarını verebiliyor (müşteri rızası taklit ediliyor)
- **Dosya:** `src/lib/orders/orderAuth.ts:50-54` (`assertCustomerAction` içinde `isAdminActor` bypass'ı); kullanıldığı yerler: `handoffService.ts:54-68` (alım özeti onayı + alım kodunu aktif etme), `pickupConfirmService.ts:106-109` (boy/fiyat artışı onayı), `reviewService.ts:116` (yorum), `disputeService.ts:59`
- **Problem:** Fiyat artışı onayı, alım özeti onayı ve yorum, müşterinin rızası gereken işlemler. Admin bunları müşteri yerine verebiliyor, yorum da adminin adıyla verenin puanına yazılıyor.
- **Düzeltme:** `assertCustomerConsent(user,row)` adında, yalnız `isOrderCustomer` kontrolü yapan ve admin bypass'ı olmayan yeni bir fonksiyon ekleyin. `approvePickupSummary`, `respondPriceChange` ve `createReview` bunu kullansın. İptal ve itiraz için admin bypass'ı kalabilir.

### O2 — Teslim/alım kodunda sınırsız deneme: veren kodu tahmin ederek teslim etmeden ödemeyi tahsil edebilir
- **Dosya:** `src/lib/services/handoffService.ts:83-92`
- **Problem:** 5 hatalı denemeden sonra kod sadece yenileniyor, kilit yok. Her turda 5/10000 olasılık var ve tur sayısı sınırsız. Ortalama yaklaşık 10.000 istekle `completed` + `capturePayment` gerçekleşir. Teslim fotoğrafı herhangi bir fotoğrafla geçilebiliyor. `locked` alanı hiç set edilmiyor.
- **Düzeltme:** Rotasyon sayısını sayın. Örneğin 3 rotasyondan sonra (15 hatalı deneme) `locked = 1` yapın ve hata olarak "Kod kilitlendi, kodsuz teslim talebi aç veya destekle iletişime geç." dönün. Sipariş başına dakikada en fazla 5 deneme sınırı da koyun.

### O3 — "Kimlik doğrulandı" ve "cihaz kilidi" yalnızca istemcinin beyanına dayanıyor; production'da HTTP üzerinden sipariş verilemiyor
- **Dosya:** `src/lib/services/authService.ts:165-191`, `src/app/api/account/route.ts:10-12`, `src/app/api/auth/passkey/route.ts`, `src/lib/auth/routeAccount.ts:18-24`, `src/components/LoginGate.tsx:240`
- **Problem:** (a) `identity:true` + herhangi bir isim gönderilince `identity_verified = 1` oluyor. Sonradan `PATCH /api/me` veya `/api/account` ile isim serbestçe değişiyor ama rozet kalıyor, yani doğrulanmış rozetle başka biri gibi görünmek mümkün. (b) Passkey için WebAuthn imzası sunucuda doğrulanmıyor. `credentialId` herhangi bir ≥8 karakterlik string olabilir. `curl POST /api/auth/passkey {"credentialId":"xxxxxxxx"}` ile `requireReadyAccount` geçiliyor. `assertPasskey` de istemcinin gönderdiği id'yi karşılaştırmaktan ibaret. (c) Öte yandan production'da "pilot onay" butonu gizli. WebAuthn yalnız HTTPS veya localhost'ta çalıştığı için jüri demosu `npm start` ile `http://192.168.x.x` üzerinden yapılırsa hiçbir kullanıcı onboarding'i bitiremez ve sipariş veremez.
- **Düzeltme:** (a) `identity_verified=1` olan bir kullanıcının ismi değişirse `identity_verified = 0` yapın, ya da doğrulama sonrası isim değişikliğini 409 ile reddedin. (b) Sunumda ve README'de bunu açıkça "simülasyon" diye adlandırın. Gerçek doğrulama için `@simplewebauthn/server` ile challenge ve imza doğrulaması eklenir. (c) Demo production modunda yapılacaksa HTTPS (ör. `next start --experimental-https` ya da bir reverse proxy) kullanın, veya `PILOT_PASSKEY=1` gibi açık bir bayrakla pilot onayı production'da da etkinleştirin.

### O4 — Mesaj moderasyonu yaygın telefon ve e-posta yazımlarını yakalamıyor
- **Dosya:** `src/lib/moderation/personalInfo.ts:3-6`, `offPlatform.ts`
- **Problem (scratchpad testi, sonuç `allow`):** `"532 110 0090"`, `"0 (532) 110 00 90"`, `"numaram 532 1100090"`, `"5 3 2 1 1 0 0 0 9 0"`, `"532-11-00-090"`, `"ali at gmail com"`, `"vatsap yaz"`. Komisyonu atlatmak için platform dışına çıkma, pazaryerinin temel riski.
- **Düzeltme:** Mevcut regex'lere ek olarak metni `[\s().\-/]` ayırıcılarıyla birleştirip sadece rakamları alın ve `/(?:90)?0?5\d{9}/` arayın (rakam koşusu ≥10 ise). Saat ("14:00") ve adet gibi kısa sayılar etkilenmez. `\b(at|et)\b\s*(gmail|hotmail|outlook|yahoo)` → block. `vatsap|vatsapp|wtsp` kalıplarını HINTS listesine ekleyin.

### O5 — Kullanıcıya İngilizce Zod hata mesajları gidiyor
- **Dosya:** `src/lib/validation/auth.schema.ts:14-21` (`refreshToken min(16)`, `mePatchSchema min(2)`), `order.schema.ts:17-25` (tarih/saat regex'leri), `order.schema.ts:45-55` (`photoId`, `note min(3)`, `reason min(3)`), `message.schema.ts:5` (`clientMessageId min(8)`), `preferences.schema.ts`, `provider.schema.ts:4-8,66-71`, `src/app/api/orders/[id]/delay/route.ts:9-12`, `src/app/api/providers/me/capacity/route.ts:12-14`
- **Problem:** `parseValue` ilk issue'nun mesajını gösteriyor. Mesajı yazılmamış kurallar Zod v4 varsayılanına düşüyor, örneğin "Too small: expected string to have >=3 characters". Örnek: kodsuz teslim gerekçesine 2 harf yazmak.
- **Düzeltme:** Tek satırlık çözüm: `src/lib/validation/parse.ts` başına `import { z } from "zod"; import { tr } from "zod/v4/locales"; z.config(tr());` eklenmeli (`node_modules/zod/v4/locales/tr.js` mevcut). Ayrıca kullanıcıya görünen alanlara (gerekçe, not, tarih) özel Türkçe mesaj yazın.

### O6 — Askıya alınmış veren, herkese açık profil uçlarında görünmeye devam ediyor
- Sorun `getProviderPublic` (`providerService.ts:114-120`): askıya alınmış veren `/api/providers/[id]` ve `/packages` uçlarında hâlâ görünüyor. Sipariş yine reddediliyor ama profil açılıyor.
- **Düzeltme:** `getProviderPublic` içinde `row.suspended` ise 404 "Hizmet veren bulunamadı." dönün. İstisna: admin veya verenin kendisi (`/providers/me/profile`) için ayrı bir fonksiyon kullanın.

---

## DÜŞÜK

### D1 — Yanıt zarfı tutarsız (`{data}` / `{error}` standardı uygulanmamış)
- `src/app/api/account/route.ts:13`, `auth/passkey/route.ts:13`, `auth/session/route.ts:9-19`, `auth/verify/route.ts:14`, `auth/otp/route.ts:11` (`{ok, sms, demoCode}`), `catalog/route.ts:11`, `providers/[id]/photos/route.ts:13,27`, `orders/[id]/review/route.ts:45,57` hep çıplak JSON dönüyor. `photos/[id]` 404 durumunda düz metin olarak "Yok" dönüyor.
- **Düzeltme:** Hepsini `ok(...)` ile sarın. İstemci `unwrapEnvelope` kullandığı için geriye uyumlu, yine de `src/lib/api.ts:362,392,404,414` satırlarında `readJson<{account}>` yerine `unwrapEnvelope(readJson<...>)` yazın. `photos/[id]` 404 için `fail(new ApiError(404,"Fotoğraf yok.","NOT_FOUND"))` kullanın.

### D2 — Kopya ve ölü auth uçları; token'lar JSON gövdesinde dönüyor
- `auth/otp/request` ve `auth/otp` aynı işi yapıyor, `auth/otp/verify` ve `auth/verify` de öyle. İstemci yalnız `/api/auth/otp` ve `/api/auth/verify` kullanıyor. `otp/verify` ve `refresh` uçları `accessToken`/`refreshToken` değerlerini gövdede döndürüyor; bu, httpOnly çerezin XSS'e karşı sağladığı korumayı boşa çıkarıyor. 30 günlük `komsu_sid` oturum çerezi `getAuth` tarafından kabul edildiği için refresh rotasyonu fiilen işlevsiz.
- **Düzeltme:** `otp/request`, `otp/verify` ve `refresh` uçlarını silin (knip zaten yakalamalı). Tutulacaksa token'ları gövdeden çıkarın.

### D3 — `ApiError` kodu verilmeyen hatalar `"ERROR"` koduyla dönüyor; ham İngilizce enum kullanıcıya gösteriliyor
- `photoService.ts:57-58,133-143,160,166,234-236`, `reviewService.ts:115-126`, `orders/[id]/review/route.ts:56`. `orderService.ts:633` → "Fotoğraf türü dropoff, pickup veya damage olmalı." (ham enum, ayrıca `delivery` eksik).
- **Düzeltme:** Uygun kodları ekleyin (`VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`). Mesajı "Fotoğraf türü geçersiz." yapın.

### D4 — Yorum puanı `NaN` olunca yanlış hata dönüyor
- `orders/[id]/review/route.ts:31` → `Number(null)` = 0 sorun değil, ama `rating="abc"` için `Math.round(NaN)` `<1` ve `>5` kontrollerinin ikisini de geçiyor (`reviewService.ts:122-123`). INSERT `NOT NULL` hatası verince kullanıcı "Bu siparişe yorum zaten var." görüyor. Ayrıca fotoğraf geçersizse yorum kaydedilmiş oluyor ama 400 dönüyor; tekrar denenince 409 geliyor.
- **Düzeltme:** `if (!Number.isInteger(rating) || rating < 1 || rating > 5)`. Fotoğrafları yorum yazılmadan **önce** `sniff` ve boyut kontrolünden geçirin. Multipart olmayan istekte `req.formData()` TypeError fırlatıp 500 döndürüyor; bunu try/catch ile 400 yapın.

### D5 — Upload gövdesinde boyut sınırı yok (bellek tüketimi)
- `photoService.ts:69-80`: `req.formData()` / `req.arrayBuffer()` tüm gövdeyi belleğe alıyor, 2,5 MB kontrolü ondan sonra yapılıyor.
- **Düzeltme:** Önce `Number(req.headers.get("content-length")) > PHOTO_BYTES * 1.1` ise 413 "Fotoğraf 2,5 MB'ı geçemesin." dönün.

### D6 — Yetkisiz kişi PATCH ile sipariş varlığını öğrenebiliyor
- `orderService.ts:564-568`: taraf olmayan biri `PATCH /api/orders/<id>` gönderince 403 alıyor, GET ise 404 veriyor. Bu fark sipariş id'sinin var olup olmadığını ele veriyor.
- **Düzeltme:** `applyOrderAction` ve `applyStatus` başında `assertOrderVisible(user,row)` çağırın, yetki kontrolü bundan sonra gelsin. Aynı değişiklik `addOrderPhoto`, `delayOrder`, `requestDeliveryOverride` ve `confirmPickupAtDoor` için de yapılmalı.

### D7 — Oturum açmadan yazma işi tetikleniyor
- `src/app/api/orders/route.ts:13` (`expireStaleRequests()` `requireAuth`'tan önce çalışıyor), `providers/[id]/calendar/route.ts:9`.
- **Düzeltme:** `orders` GET'te çağrıyı `requireAuth` sonrasına taşıyın.

### D8 — Gizli anahtar karşılaştırmaları sabit zamanlı değil; Secure çerez proxy başlığına bağlı
- `payments/webhook/route.ts:20`, `expireOrdersService.ts:127-128`: `===` ile karşılaştırma yapılıyor. `cookieSecure.ts:6-8`: production'da `x-forwarded-proto` gelmezse çerez Secure olmadan gidiyor. Oturum token'ları DB'de düz metin (`sessions.token`).
- **Düzeltme:** `crypto.timingSafeEqual` kullanın. Production dağıtım notuna `COOKIE_SECURE=1` ekleyin. `sessions.token` değerini `hashToken` ile saklayın.

### D9 — OTP için IP/global rate limit yok, loglarda telefon numarası düz metin
- `authService.ts:58-65`: limitler yalnız numara başına uygulanıyor, `logger.warn({ phone })` numarayı açık yazıyor. Gerçek SMS bağlandığında maliyet ve SMS bombası riski doğar.
- **Düzeltme:** IP başına (`x-forwarded-for`) dakikada 5 ve saatte 30 istek sınırı koyun (bellek içi Map yeterli). Logda numarayı maskeleyin (`5XX***1234`).

---

## Önerilen düzeltme sırası
1. K1 + Y1 birlikte (anonimleştirerek silme, `attachOrphanOrders` kaldırılır)
2. K2 (OTP sızıntısı) + Y2 (JWT örnek anahtarı) + Y3 (admin:create demo seed)
3. Y4 (foto gizliliği) + Y5 (itiraz yetkisi)
4. O1–O5, ardından Düşük maddeler
