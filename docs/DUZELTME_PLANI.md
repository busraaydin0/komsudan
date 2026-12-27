# Komşudan — Bitirme öncesi düzeltme planı

Tarih: 18 Aralık 2026 · Hazırlayan: Claude Code (4 paralel denetim ajanı)

Bu belge, projenin dört açıdan yapılan denetiminin birleşik özetidir ve **Cursor'a sırayla verilecek hazır prompt'lar** içerir. Ayrıntılı bulgular (dosya:satır, senaryo, kanıt) `docs/denetim/` altında:

| Rapor | Kapsam | Kritik | Yüksek | Orta | Düşük |
|---|---|---|---|---|---|
| [01-business-logic.md](denetim/01-business-logic.md) | Sipariş durumu, fiyat, takvim, acil, cüzdan, itiraz | 2 | 8 | 4 | 10 |
| [02-auth-api.md](denetim/02-auth-api.md) | Giriş, yetki, API, güvenlik | 2 | 5 | 6 | 9 |
| [03-customer-ux.md](denetim/03-customer-ux.md) | Müşteri arayüzü (uygulama mobilde çalıştırılarak) | 5 | 14 | 16 | 10 |
| [04-provider-admin-ux.md](denetim/04-provider-admin-ux.md) | Hizmet veren + Yönetim arayüzü (canlı) | 3 | 9 | 15 | 9 |

Raporlar arasında çakışan bulgular aşağıdaki prompt'larda **tek iş** olarak birleştirildi (ör. "fiyat iki yerde tutuluyor" üç raporda geçiyor → Prompt 1).

**Başlangıç durumu:** `npm run check` yeşil (lint, typecheck, 168/168 test). Knip yalnız `listOpenPendingEarnings` (src/lib/db/wallets.ts:164) için kullanılmayan export uyarısı veriyor.

**Sağlam bulunanlar (dokunmayın):** cüzdan defteri tutarlı (hold/release/capture/iade toplamları, capture idempotent, acil iadesinde komisyon K-010'a uygun); çift yorum engelli; askıdaki verene yeni sipariş gidemiyor; JWT'deki rol yok sayılıp DB'den okunuyor; sipariş/mesaj/bildirim uçlarında taraf kontrolü var; upload'da path traversal yok; saat dilimi ve gün sınırı hesapları doğru.

---

## A. Sunumdan önce kod yazmadan yapılacaklar (kontrol listesi)

Bunlar kod düzeltilmese bile demonun çökmesini önler.

- [ ] **Demoyu 08:00–17:00 arasında yap.** Acil teslim "bugün alım" demek; akşam saatlerinde (a) acil filtresinde Elif kalıyor ama seçilebilir alım penceresi yok, (b) seed'deki acil sipariş girişte "Yanıt gelmedi… iptal edildi" bildirimiyle düşüyor. (Kalıcı çözüm: Prompt 5.)
- [ ] **`npm run demo:reset`'i sunumdan hemen önce çalıştır.** Seed'deki bekleyen sipariş 6 sa, acil sipariş 15 dk sonra otomatik "cevapsız" oluyor. Güncel adımlar: [DEMO_SENARYOSU.md](DEMO_SENARYOSU.md).
- [ ] **`.env` içinde `WALLET_PENDING_WAIT_MS=60` yaz (60000 değil).** Değişkenin adı ms dese de kod **saniye** okuyor; 60000 yazılırsa bekleme 16 saat olur.
- [ ] **`npm run dev` ile ve `http://localhost:3000` üzerinden sun.** Production modunda (`npm start`) pilot onay butonu gizli; LAN IP'si (http://192.168…) üzerinden açılırsa passkey çalışmaz ve hiçbir yeni kullanıcı onboarding'i bitiremez.
- [ ] **İnternet bağlantısını kontrol et.** Harita karoları dış sunuculardan geliyor; ağ yoksa harita bej boş alan olarak kalıyor. Yedek olarak liste görünümünü göstermeye hazır ol.
- [ ] **Demo 4. adımı README'deki gibi yürümez:** bekleyen siparişi kabul eden Elif, müşteri kapı özetini onaylayıp alım kodunu vermeden yıkamaya geçemez. Demoda: *bekleyen siparişi kabul et → yıkanan siparişte "Hazır" → hazır siparişte önce **Teslim fotoğrafı** yükle, sonra kod `5678`*. (README düzeltmesi: Prompt 0.)
- [ ] **Bakiye/kazanç ekranı kendini yenilemiyor:** demo 6. adımda teslimden sonra sayfayı elle yenile. (Kalıcı çözüm: Prompt 6.)
- [ ] Elif'in kapasite kartında **günlük makine alanını düzenleme** — sayıyı silip yazınca acil kontenjan sessizce 0'a düşüyor ve Elif acil listesinden çıkıyor. (Prompt 14.)

---

## B. Cursor'a verilecek prompt'lar

**Nasıl kullanılır:** Her prompt'u sırayla, ayrı bir Cursor oturumunda/sohbetinde ver. Her iş bitince `npm run check` çalıştır ve commit'le. Prompt'lar kendi başına anlaşılır yazıldı; Cursor'a ilgili rapor dosyasını da (`@docs/denetim/…`) eklersen daha isabetli olur.

Her prompt'un başına bu ortak kuralı ekleyebilirsin:

```
Kurallar: Bu repo Next.js 16 (eğitim verindekinden farklı; node_modules/next/dist/docs/ rehberine bak). Pilot kapsam yalnız çamaşır. Backend katmanı src/lib/{auth,db,services,validation,moderation,http}; src/server/ kullanma. Kod İngilizce, arayüz metni Türkçe. Tutar ve sipariş durumu istemciden gelmez, sunucu hesaplar. Değişiklikten sonra `npm run check` yeşil olmalı; davranış değişikliği için src/lib/services altında vitest testi ekle.
```

### Öncelik sırası

| Sprint | Prompt | Konu | Neden önce |
|---|---|---|---|
| **0 – Demo kırıcılar** | 0 | README demo senaryosu | 5 dk, jürinin izleyeceği akışı doğrular |
| | 1 | Fiyat tek kaynaktan | Jüri ₺18 görüp ₺216 öder |
| | 2 | Elif kendi profilini görmüyor | Demo 4. adımda yanlış uyarı |
| | 3 | Sipariş seçimi atlıyor, bildirim yanlış yere gidiyor | Yeni sipariş verince eski sipariş açılıyor |
| | 4 | Teslim gününü sistem hesaplasın | Ürün kuralı (BR-017) arayüzde yok; sipariş gönderince hata |
| | 5 | Acil teslim saate bağımlılığı + seed | Akşam demoda çıkmaz ve iptal bildirimi |
| | 6 | Veren sipariş kartı (kapı akışı) | Hata veren düğme, foto seçici yok |
| | 7 | Durum etiketleri, terimler, Türkçe hata mesajları | "Teslim alındı" kabulde, "tutanak", İngilizce Zod |
| **1 – Güvenlik ve para** | 8 | OTP sızıntısı, JWT örnek anahtarı, admin:create seed | Production'da herkes her hesaba girer |
| | 9 | Hesap silme | Silinen hesabın siparişleri yeni kullanıcıya geçiyor; silme 500 veriyor |
| | 10 | Kapıda onaysız fiyat artışı | 207 ₺ → 492 ₺ müşteri onayı olmadan |
| | 11 | İptal/çıkış kuralları | Kabul edilen siparişten çıkış yok, para kilitli |
| | 12 | İtiraz + kodsuz teslim akışı | Veren itirazı kendisi kapatıyor; admin ekranı yok |
| | 13 | Müşteri fotoğrafı gizliliği | Kapı fotoğrafları herkese açık |
| | 14 | Kapasite paneli ve takvim | Kontenjan sıfırlanıyor, çalışma günleri yok sayılıyor |
| **2 – Cila** | 15 | Müşteri takip ve ödeme ekranı | Tarih yok, hata gösterilmiyor |
| | 16 | Yönetim masası ve KPI | "-40.5 sa", yanlış profilde askı düğmesi |
| | 17 | Teslim kodu güvenliği ve transaction | Kaba kuvvet, yarım kalan durumlar |
| | 18 | Mesajlar, bildirim merkezi, moderasyon | Ham kodlar, boş sohbet |
| | 19 | Müşteri "Hizmet" sekmesi, onboarding, filtre | Müşteri para çekme formu görüyor |

---

### Sprint 0 — Demo kırıcılar

#### Prompt 0 — README demo senaryosunu gerçek akışa uydur

```
README.md "Demo" ve "8–10 dk senaryo" bölümlerini gerçek davranışa göre düzelt (kod değiştirme):
1. Başa not ekle: "Demo 08:00–17:00 arasında yapılmalı (acil = bugün alım). demo:reset'i sunumdan hemen önce çalıştır; seed'deki bekleyen sipariş 45 dk, acil sipariş 2 sa sonra cevapsız düşer."
2. `WALLET_PENDING_WAIT_MS` değerinin saniye olduğunu açıkça yaz (60 = 60 sn).
3. 4. adımı şöyle yaz: "Bekleyen siparişi Kabul et. Yıkanan siparişte (demo-live-washing) Hazır'a bas. Hazır siparişte (demo-live-ready) önce Teslim fotoğrafı yükle, sonra müşteri kodu 5678 ile teslim et." Kabul edilen bir siparişin yıkamaya geçmesi için müşterinin kapı özetini onaylayıp alım kodunu vermesi gerektiğini bir cümleyle açıkla.
4. 5. adımda "Askıya al → listeden düşer" ifadesini "Askıya al → müşteri haritasından düşer, Yönetim listesinde 'askıda' etiketiyle kalır" yap.
5. "Bilinen sınırlar"a: "Demo `npm run dev` + localhost ile yapılır; production modunda pilot onay gizli ve passkey HTTPS ister." ekle.
```

#### Prompt 1 — Fiyatı tek kaynaktan göster ve düzenlet

Kaynak: 03-K1, 04-K2, 03-Y11, 04-D7

```
Sorun: Fiyat iki yerde tutuluyor. Eski `price_per_kg` / `pricePerPiece` alanı listede ve kartta etiket olarak gösteriliyor ("₺18 / orta"), gerçek teklif ise `provider_prices` ızgarasından geliyor (orta = ₺216; seed `defaultSizePricesFromLegacy` ile ×12 yapıyor). Veren profilde fiyatı değiştirince yalnız eski alan güncelleniyor, müşterinin ödediği değişmiyor. Onboarding "Parça başı fiyatın ne?" diye 2 haneli değer soruyor, sunucu 1–80 ile sınırlıyor.

Yapılacaklar:
1. Müşteri UI'ında `pricePerPiece` kullanımını tamamen kaldır. `src/lib/laundry/customerUi.ts` içindeki `listPrice`/`listPricedTag` gerçek ızgaradan hesaplasın: `p.laundryPrices.sizes[pkg].orta` (öncelik `tam`, yoksa açık paketlerin en düşük orta fiyatı). `CustomerNearbyList.tsx`, `CustomerProviderSheet.tsx` paket satırları ve `src/lib/laundry/nearbySort.ts` fiyat sıralaması bunu kullansın. Etiket "₺216 / orta boy" biçiminde.
2. Veren tarafı (`src/components/LaundryProfile.tsx`, `src/components/laundry/onboarding/LaundryOfferSetup.tsx`): her açık paket için Küçük / Orta / Büyük ₺ alanları; min/max `PLATFORM_SIZE_PRICE`'tan gelsin ve alanın altında yazsın. Input ham metni state'te tutsun, doğrulama blur ve kaydette yapılsın (şu an boşaltınca 1'e atlıyor).
3. Sunucu (`src/lib/services/providerService.ts` `patchMyProfile` ve `ensureLaundryOffer`): paket kaydında `upsertProviderSizePrice` ile ızgarayı yaz. Geriye uyum için `price_per_kg`'yi orta boy fiyatına eşitle. `src/lib/validation/provider.schema.ts` aralığını ve Türkçe mesajı yeni modele göre güncelle.
4. Kaydetmeden önce `yikama ≤ katlama ≤ tam` değilse uyarı göster (engelleme değil).
5. Test: veren orta fiyatı değiştirince `quoteLaundry` toplamı ve katalogdaki etiket aynı değeri versin.
```

#### Prompt 2 — Hizmet veren kendi kartını katalogdan değil kendi profil ucundan alsın

Kaynak: 04-K1, 04-O1

```
Sorun: `/api/catalog` oturumdaki kullanıcının kendi kartını (kendine sipariş yok kuralı, K-011) listeden çıkarıyor. `src/components/ProviderDesk.tsx` (~168. satır) "kendi kartım"ı aynı katalogdan `providers.find(p => p.id === account.id)` ile arıyor ve hep undefined buluyor. Sonuç: Elif (5321100001) profil/paket/fiyat düzenleme kartını hiç görmüyor; altta yanlış "Hizmet kartın burada görünmüyor… Keşifte işaretle" uyarısı çıkıyor; sipariş kartlarında veren adı boş ("KL-YY3C · · orta").

Yapılacaklar:
1. `src/lib/api.ts`'e `useMyProvider()` hook'u ekle: `GET /api/providers/me/profile` (laundryPrices ve capacity dahil). Uç bu alanları dönmüyorsa genişlet.
2. `ProviderDesk` `LaundryProfile me={myProvider}` kullansın; uyarıyı yalnız bu uç 404 dönerse göster.
3. `ProviderOrderCard` başlığından veren adını kaldır (veren kendisi). Paket adını `LAUNDRY_PACKAGES`'tan al.
4. Profil ucu `suspended`, `suspendedReason`, `suspendedAt` dönsün. Askıdaysa ProviderDesk en üstte şu bandı göstersin: "Hesabın askıda: {neden}. Yeni sipariş alamazsın; açık işlerin devam eder."
```

#### Prompt 3 — Seçilen sipariş korunmalı; bildirimler doğru yere götürmeli

Kaynak: 03-K3, 03-Y12

```
Sorun 1: `src/components/CustomerApp.tsx` (~152–171) orders effect'i `[pane, myOrders]` bağımlılığıyla çalışıyor. `useOrders` 12 sn'de bir yeni dizi verdiği için her poll'da `setActiveId(prefer.id)` yapılıyor. Sonuç: (a) yeni sipariş verilince o sipariş değil eski "Hazır" sipariş (KL-EADY, kod 5678) açılıyor; (b) kullanıcı başka sipariş seçse de 12 sn içinde geri atlıyor.
Düzeltme: Varsayılanı yalnız `activeId` boşsa veya listede yoksa seç. `place()` başarılı olunca bir `pendingFocusId` ref'ine yeni sipariş id'sini yaz; effect önce ona baksın. Test için mantığı küçük bir saf fonksiyona çıkar (`pickActiveOrderId(prev, orders, pendingFocus)`) ve vitest yaz.

Sorun 2: `src/components/AppShell.tsx` (~131–140) `openNotice` bildirimin `orderId`'sini kullanmıyor.
Düzeltme: `order_message` → `setChatOrderId(n.orderId); go("mesaj")`. Müşteri sipariş tipleri (order_accepted|ready|completed|rejected|cancelled|expired|delayed, handoff_code, delivery_override) → CustomerApp'e `focusOrderId` prop'u ver ve `go("siparis")`. Hizmet veren tipleri (order_created, order_respond_reminder) → `go("hizmet")`.
```

#### Prompt 4 — Teslim gününü sistem hesaplasın (BR-017)

Kaynak: 03-K2, 01-Y6, 01-Y1, 03-O9, 03-Y13

```
Sorun: Ürün kuralı BR-017/BR-032: teslim GÜNÜNÜ sistem hesaplar, müşteri yalnız saat penceresini seçer. Şu an `src/components/CustomerApp.tsx:484-488` `minDeliveryDate = pickup.date` gönderiyor; takvim alım gününden itibaren her günü seçtiriyor, sunucu (`orderService.ts` ~239) 48/72 sa öncesini "Teslim penceresi işlem süresinden önce olamaz." ile reddediyor. Ayrıca: teslim penceresi 7 günlük takvime bağlı olduğu için Cuma/Cumartesi alımları hiç sipariş edilemiyor; teslim penceresi o günün yıkama kapasitesi dolu diye kapanıyor; kartlardaki "En erken teslim" hizmet verenin çalışmadığı bir günü (Pazar) gösteriyor; acilde teslim penceresinin üst sınırı yok.

Yapılacaklar:
1. `src/lib/services/calendarService.ts`'e `buildDeliveryWindows(providerId, fromDate, days=14)` ekle: yalnız çalışma slotu + lead time; kapasite durumu yok (teslim makine harcamaz). `orderService.validateWindows` teslim için bunu kullansın.
2. `/api/providers/[id]/calendar`'a `pickupDate, windowStart, packageId, size, addons, express` parametreleri ekle; sunucu `scheduleLine + planOrder` ile `deliveryDate` hesaplayıp dönsün, sonuç ilk çalışma/slot gününe yuvarlansın (`nextWorkingOnOrAfter`).
3. UI teslim adımında "Teslim günü: 22 Ara Salı (sistem hesapladı)" yazsın ve yalnız o günün (doluysa sonraki ilk uygun günün) pencerelerini göstersin. Teslimi takvime sığmayan alım pencereleri `selectable=false` olsun.
4. Acil: teslim penceresi BİTİŞİ ≤ alım başlangıcı + 24 sa olmalı; uygun pencere yoksa `EXPRESS_NO_DELIVERY_WINDOW` (Türkçe mesaj) ile acili reddet. `paymentService.capturePayment`'taki acil iade kuralı "seçilen teslim penceresinin bitişi geçildiyse" olsun.
5. `capacityService` "en erken teslim" probu ilk SEÇİLEBİLİR alım penceresinden başlasın ve aynı yuvarlamayı kullansın; hesaplanamıyorsa satırı gizle.
6. Testler: Cuma alımı → Pazartesi teslim; yorganlı tam paket → +24 sa; dolu yıkama günü teslim için açık; acil teslim üst sınırı.
```

#### Prompt 5 — Acil teslimi saate dayanıklı yap, demo seed'ini `now`'a göre kur

Kaynak: 03-K4, 03-K5, 01-Y2, 04-D3, 04-D4

```
1. `src/lib/laundry/customerUi.ts` `canListForExpress` yalnız kotaya bakıyor. `capacityService.capacitySummary`'ye `expressPickupOpenToday` ekle (bugün başlangıcı ≥ now + acil ön süre olan slot var mı) ve filtre bunu şart koşsun. `AppointmentCalendar.tsx`'te seçilebilir pencere yoksa şunu göster: "Bugün acil alım için uygun pencere kalmadı. Acil teslim yarın 08:00'den itibaren seçilebilir." Bugünün geçmiş pencerelerini listeleme.
2. Acil 15 dk cevap süresi, "pencereye 1 saat kala otomatik red" kuralıyla çakışıyor (siparişler 2,5 dk'da düşüyor). Acil ön süreyi `75 dk` yap (`calendarService` ve `createLaundryOrder` aynı sabiti kullansın). `computeRespondBy` sonucu `min(respondBy, pickupStart − cutoff)` olarak kaydedilsin. `expireOrdersService` yalnız `respond_by` dolanlarda `bumpExpiredCount` çağırsın, cutoff kaynaklı redlerde çağırmasın.
3. `src/lib/db/seedDemo.ts`: acil demo siparişinin alım penceresini `now`'a göre hesapla (bugün açık ilk pencere; yoksa acil siparişi seed etme). Bekleyen siparişin `respond_by`'ını +6 sa yap. `demo-live-accepted` için `pickup_confirmed_at` ve `pickup_summary_approved_at` doldur ki alım kodu 1234 müşteride görünsün. Demo sipariş kodlarını `generatePublicCode` ile üret ("KL-EADY", "KL-PTED" gibi kesik kelimeler yerine).
4. Bildirim metnindeki "Sağlayıcı" kelimesini "Hizmet veren" yap (`notificationService.ts` ~180).
```

#### Prompt 6 — Hizmet veren sipariş kartı: kapı akışı, bilgi, yenileme

Kaynak: 04-Y1, Y2, Y3, Y4, Y5, O2, O3, O5

```
Dosyalar: src/components/laundry/provider/ProviderOrderCard.tsx, src/lib/status.ts, src/components/ProviderPayoutPanel.tsx, src/components/ProviderDesk.tsx

1. `status.ts` `providerAdvanceLabel`: `accepted` için tek geçerli eylem "Alım kodu ile teslim al". Müşteri özetini onaylamadan çıkan "Kapıda bırakıldı" düğmesini kaldır (basınca "Alım kodu gerekli." veriyor).
2. "Kapıda doğrula" kutusuna `PhotoAdd label="Kapı fotoğrafı"` koy (`uploadOrderPhoto(order.id, file, "dropoff")`) ve önizleme göster. Kaydet düğmesi `order.photos.some(p => p.kind === "dropoff")` olana kadar disabled olsun, metni "Boyu kaydet ve müşteriye gönder". Bu durumda genel "İş fotoğrafı" düğmesini gizle.
3. `priceChange === "pending"` iken şu bilgiyi göster: "Müşteri yeni boyu (Büyük, ₺335) onaylıyor. Onaylarsa alım kodu açılır, reddederse sipariş iptal olur." Başlıkta `confirmedSize ?? size` olsun, eski tutar üstü çizili.
4. `ready` iken: genel "İş fotoğrafı"nı gizle; `hasDeliveryPhoto = order.photos.some(p => p.kind === "delivery")`; kod düğmesi ve kodsuz teslim `!hasDeliveryPhoto` iken disabled; "✓ Teslim fotoğrafı yüklendi" göstergesi. Kodsuz teslim için `deliveryPhotoId ?? son delivery foto id` kullan. Yükleme `busy` state'leri ayrı olsun.
5. Bilgi satırları: acilse clay renkli "ACİL · 24 sa" rozeti ve `respondBy` geri sayımı ("Cevap için 12 dk"). "Alım: 19 Ara Cmt 10:00–12:00" / "Teslim: 22 Ara Sal 10:00–12:00". ISO tarih yerine `toLocaleDateString("tr-TR", {weekday:"short", day:"numeric", month:"short"})`. Kabul sonrası müşteri adı ve mahalle (API'de yoksa `toOrder` veren görünümüne ekle).
6. Başlıktaki iç terimler: "orta" → `SIZE_LABELS[...].title`, "2 birim" → `halfUnitsToMachines` ile "≈1 makine", "eline ₺140" → "Net kazancın ₺140", "tutanakta" → "Ödeme bloke" / "Tahsil edildi".
7. "Red" → "Reddet", ikinci dokunuşta onay iste: "Emin misin? Müşteriye bildirilir."
8. Her açık kartta tek satırlık "Sıradaki adım" ipucu (accepted: "Alım saatinde kapıya git, fotoğraf çek, boyu doğrula"; özet bekleniyor: "Müşteri onayı bekleniyor"; dropped_off: "Yıkamaya başlayınca bas"; ready: "Teslimde fotoğraf + kod").
9. `ProviderPayoutPanel` ProviderDesk'in `reloadAll`'ı ile birlikte yenilensin; `nextReleaseAt` varsa o ana `setTimeout` ile `load()` kur; ayrıca 15 sn görünür-sekme polling'i ekle. Açılma satırında yalnız sıradaki kaydın tutarını göster ("Sıradaki: ₺140 · 20:57"; API `nextReleaseAmount` dönsün).
```

#### Prompt 7 — Durum etiketleri, tek terim sözlüğü, Türkçe hata mesajları

Kaynak: 03-Y3, 03-O1, 03-O2, 03-O3, 03-Y7, 04-O4, 04-O9, 04-D1, 02-O5, 02-D3

```
1. `src/lib/validation/parse.ts` başına: `import { z } from "zod"; import { tr } from "zod/v4/locales"; z.config(tr());` (node_modules/zod/v4/locales/tr.js var). Kullanıcının gördüğü alanlara özel Türkçe mesaj yaz: kapasite (`.min(2,"Günlük kapasite en az 1 makine.")`, `.max(24,"Günlük kapasite en fazla 12 makine.")`, `workingDays.min(1,"En az bir çalışma günü seç.")`), gerekçe/not min(3), tarih/saat regex'leri.
2. `src/lib/status.ts`: accepted → label "Kabul edildi", trackLabel "Kabul edildi · alım bekleniyor". dropped_off → müşteri için "Çamaşırın alındı", veren için "Teslim alındı" (kapıya bırakma yasak olduğu için "Kapıda bırakıldı" kullanma). `trackSteps`'e dropped_off adımı ekle.
3. `src/lib/noticeCopy.ts` ve `notificationService.ts`: accepted → "{KL} kabul edildi. Alım: {pencere}". ready → "{KL} teslime hazır" ("katlanmış/ütülü" yalnız ilgili pakette). Bildirimlerde iç id yerine `public_code`.
4. Terim sözlüğü: rol için her yerde "hizmet veren" ("katlayan", "sağlayıcı", "kişi" kalmasın; "komşu" yalnız pazarlama metninde). Para blokesi için "ayrılan tutar (rezerv)"; "tutanak" ve "ön otorizasyon" kelimelerini kaldır. Kullanıcıya yarım-makine birimi gösterme, her yerde `halfUnitsToMachines` ("≈1 makine").
5. `CustomerCheckoutSheet.tsx`: "Ödeme 1 · alınır" → "Bakiyen ₺2.540 · Bu sipariş için ₺216 ayrılacak; teslim kodunda ödenir." `WalletPanel.tsx`: "Sipariş ya alınır (1) ya alınmaz (0)" → "Sipariş verince tutar bakiyende ayrılır. Teslimde ödenir, iptalde geri döner." Ek etiketleri: `{tek:"Tek kişilik", cift:"Çift kişilik"}`; `capitalize` kaldır ("Cift" hatası).
6. `ProviderCapacityPanel.tsx`: "Günlük makine (≈ yarım-makine × 2)" → "Günlük makine sayısı"; açıklama "Günde kaç makine yıkayabilirsin? Küçük ≈ ½, Orta ≈ 1, Büyük ≈ 2 makine."; "dolulukunu" → "doluluğunu". ProviderDesk boş durum: "Henüz gelen sipariş yok. Kapasiten ve profilin kayıtlıysa müşteriler seni haritada görür."
7. `ApiError` kodu verilmeyen yerlerde (`photoService`, `reviewService`) uygun kod ver; "Fotoğraf türü dropoff, pickup veya damage olmalı." → "Fotoğraf türü geçersiz.". `pricingServer.ts` düz `Error` yerine `ApiError(400,"Bu boy/ek için fiyat tanımlı değil.","PRICE_MISSING")`.
```

---

### Sprint 1 — Güvenlik ve para

#### Prompt 8 — OTP sızıntısı, örnek JWT anahtarı, admin:create

Kaynak: 02-K2, 02-Y2, 02-Y3

```
1. `src/lib/services/authService.ts:72`: `sms` alanı kodu her ortamda içeriyor ve `LoginGate.tsx:164` bunu gösteriyor; production'da telefon numarasını bilen herkes (super_admin dahil) giriş yapabiliyor. Kodu yalnız `echoOtp()` true iken ekle; değilse `sms: "Kod telefonuna gönderildi."`. LoginGate kodu yalnız `demoCode` doluysa göstersin. README "Bilinen sınırlar"daki "sms metninde simülasyon kodu hâlâ durur" satırını kaldır. Test: production + OTP_ECHO yokken yanıtta 6 haneli kod geçmesin.
2. `src/lib/auth/jwt.ts` `requireJwtSecret`: production'da değer `change-me` ile başlıyorsa veya `.env.example`'daki metne eşitse hata fırlat. `.env.example`'da değeri boş bırak, yoruma `openssl rand -hex 32` yaz.
3. `vitest.config.ts` adminCreate dalında `NODE_ENV` yoksa "development"a düşüyor; production DB'ye demo admin (5321100099), demo müşteriler ve siparişler yazılıyor. admin:create için seed'i tamamen kapat (`KOMSU_NO_DEMO_SEED=1` bayrağı `seedCatalog`'da okunsun ve `scripts/admin-create.mjs` set etsin). `scripts/demo-reset.mjs` `--yes-wipe` argümanı olmadan çalışmasın.
```

#### Prompt 9 — Hesap silmeyi anonimleştirmeye çevir

Kaynak: 02-K1, 02-Y1

```
Sorun: Hesap silinince siparişlerin `user_id`'si NULL yapılıyor (`src/lib/db/auth.ts` `unlinkUserOrders`), ilk kez giren HER yeni kullanıcıda `attachOrphanOrders` (`authService.ts:119-123`) sahipsiz tüm siparişleri ona bağlıyor; yeni kullanıcı eski müşterinin adres, mesaj, kod ve fotoğraflarını görüp işlem yapabiliyor. Ayrıca DELETE FROM users, wallets/wallet_ledger/messages/disputes FK'leri yüzünden `FOREIGN KEY constraint failed` ile 500 veriyor, fotoğraflar ise transaction dışında önceden silindiği için kayboluyor.

Yapılacaklar:
1. `attachOrphanOrders` fonksiyonunu ve çağrısını sil. `unlinkUserOrders` kullanma.
2. Silmeyi tek transaction'da anonimleştirme yap: yeni migration ile `users.deleted_at`; `phone = 'deleted:'||id`, `name = full_name = ''`, `passkey_id = NULL`, `avatar_url = NULL`, `identity_verified = 0`; oturum/refresh token/bildirim satırlarını sil; foto silmeyi aynı transaction'a al; siparişlerin `user_id`'si korunsun.
3. `assertDeletable`: açık sipariş varsa veya `wallets.reserved > 0` / `pending > 0` ise 409 `ACCOUNT_BUSY` "Açık siparişin veya bekleyen bakiyen varken hesap silinemez."
4. `getAuth`/`loadUser` silinmiş kullanıcıyı null döndürsün.
5. Test: A siler → B ilk kez girer → B'nin sipariş listesi boş; cüzdanı olan kullanıcı silinebilir (500 yok).
```

#### Prompt 10 — Kapıda onaysız fiyat artışını kapat

Kaynak: 01-K1, 01-K2 (3. madde), 01-Y4, 01-D1

```
Sorun: `src/lib/pickupRules.ts` `addonQtyExceeds` `find` ile yalnız İLK satıra bakıyor. Veren kapıda aynı eki iki satır gönderirse (`[{yorgan,tek,1},{yorgan,tek,3}]`) onay gerekmiyor ama fiyat iki satırı topluyor: 207 ₺ → 492 ₺, `price_change = none`. Ayrıca `confirmPickupAtDoor` tekrar çağrılınca müşterinin özet onayı sıfırlanmıyor. Tutar artınca rezerv müşteri onayından ÖNCE artırılıyor; bakiye yetmezse sipariş kilitleniyor. Kapıda boy büyüyünce kapasite, acil kotası ve söz verilen tarih güncellenmiyor.

Yapılacaklar:
1. `order.schema.ts`'de `addons` için (addon, variant) tekilliği (`superRefine`), `normalizeAddons` aynı anahtarları toplasın.
2. `requiresPriceApproval`: `quote.total > row.total` VEYA boy/adet artışı → onay gerekir.
3. `updateOrderPickupConfirm` her çağrıda `pickup_summary_approved_at = NULL` yapsın ve aktif pickup handoff kodunu geçersiz kılsın.
4. Rezerv artışını `confirmPickupAtDoor`'dan çıkar: yalnız `price_change='pending'` + yeni toplam yazılsın. `respondPriceChange('approve')` içinde `authorizePaymentAndHold` çalışsın; bakiye yetmezse müşteriye 402 + "Bakiye yükle" (sipariş pending fiyat durumunda kalsın).
5. Onay anında birim değiştiyse aynı transaction'da `releaseOrderCapacity(eski)` → `reserveOrderCapacity(yeni)` → `updateOrderCapacityCommit`; rezerv olmazsa `CAPACITY` hatası; acilde kota aşılıyorsa boy artışını reddet.
6. Değişmeyen satırlar için canlı ızgara yerine `order_items.unit_price` kullan.
7. Testler: çift satır → onay gerekir; onaydan sonra özet değişirse yeniden onay; bakiye yetersizken kilitlenme yok.
```

#### Prompt 11 — İptal ve çıkış kuralları (BR-019)

Kaynak: 01-K2, 01-Y8, 03-Y14, 03-Y5, 01-D5

```
Sorun: `status.ts` `canCancel` yalnız `pending`. Kabul edilmiş siparişi ne müşteri iptal edebiliyor ne veren reddedebiliyor; zaman aşımı yok (veren gelmezse rezerv sonsuza dek kilitli). `cancel_free_hours` yazılıyor ama hiç okunmuyor. Erteleme sınırsız (4 × 72 sa = 12 gün). Gecikme bildirimi "ücretsiz iptal edebilirsin" diyor ama iptal 409 veriyor.

Yapılacaklar:
1. `canCancel(status, row)`: `pending` VEYA (`accepted` ve `pickup_confirmed_at IS NULL`) VEYA (`delay_count > 0` ve çamaşır henüz kapıdan alınmamış) → ücretsiz iptal. Veren için `accepted` + alım yapılmamışsa gerekçeli red. Sunucu ve UI aynı fonksiyonu kullansın; düğme metni "Ücretsiz iptal (tarih değişti)".
2. `expireStaleRequests`: `accepted` + `pickup_confirmed_at IS NULL` + alım penceresi bitişi + 2 sa geçtiyse otomatik `cancelled` (`cancel_reason='provider_no_show'`), kapasite ve rezerv serbest, müşteriye bildirim.
3. Erteleme: yeni migration ile `original_promised_date`; yeni tarih ≤ original + 72 sa değilse 400. Delivery appointment'ı yeni güne taşı. KPI gecikmesi `original_promised_date` ile hesaplansın.
4. Müşteri takibi: `rejected` için `cancelReason === "EXPIRED"` ise "Hizmet veren süresinde yanıt vermedi", değilse "Hizmet veren kabul etmedi"; altında "Başka hizmet veren seç" düğmesi (haritaya dön, paket/boy ön seçili).
5. `status.ts` grafiğinden kullanılmayan tehlikeli kenarları sil: pending→dropped_off, accepted→washing, dropped_off→cancelled.
```

#### Prompt 12 — İtiraz ve kodsuz teslim akışını tamamla

Kaynak: 01-Y7, 02-Y5, 03-Y1, 04-Y9, 01-O4, 01-D4, 02-O1

```
1. `disputeService.resolveDispute`: yalnız `assertSuperAdmin` (açan kişi kendi itirazını geri çekebilir). Şu an şikâyet edilen veren itirazı kendisi kapatabiliyor.
2. `openDispute`: yalnız `ready`, `admin_pending` (ve `now <= dispute_window_end`) ve bekleyen kazanç süresi içindeki `completed` siparişlerde; diğerlerinde 409 "Bu aşamada itiraz açılamaz.". `admin_pending`'de siparişi `disputed` yap; `completed`'da ilgili `wallet_pending_earnings` satırını `held=1` yap ve `releaseMaturedEarnings` atlasın. `adminResolveOverride` açık itiraz varken `DISPUTE_OPEN` ile reddetsin.
3. Müşteri arayüzü: `src/lib/api.ts`'e `postDispute(orderId, reason)`; `CustomerOrderTrack.tsx` kodsuz teslim kartında süre içindeyken "İtiraz et" düğmesi + gerekçe alanı + sonuç mesajı ("itiraz edebilirsin" yazıyor ama düğme yok).
4. `AdminDesk.tsx`: super_admin için "Kodsuz teslim talepleri" bölümü (liste, fotoğraf, gerekçe, Onayla/Reddet, zorunlu neden). service_admin'e "Yalnız süper admin onaylar" notu.
5. Veren "Kodsuz teslim bildir" düğmesine onay ekle. Override için fotoğraf `kind === 'delivery'` olmalı. Onayda `completed_at` ve acil iade hesabı talebin `created_at` zamanına göre yapılsın. İkinci talepte 500 yerine 409 "Kodsuz teslim hakkı kullanıldı.". İtiraz süresi dolmuş ve itiraz yoksa `expireStaleRequests` otomatik tamamlasın.
6. `orderAuth.ts`: `assertCustomerConsent` ekle (admin bypass'ı yok). `approvePickupSummary`, `respondPriceChange`, `createReview` bunu kullansın; super_admin müşteri yerine onay/yorum veremesin.
```

#### Prompt 13 — Müşteri fotoğraflarını gizle, askıdaki vereni gizle

Kaynak: 02-Y4, 02-O6, 01-O2

```
1. `src/lib/services/photoService.ts` `workPhotosForProvider` sipariş fotoğraflarını (pickup/delivery/damage/dropoff: müşterinin kapısı, daire no) verenin herkese açık profilinde yayınlıyor. Yalnız `gallery_photos kind='portfolio'` kalsın.
2. `/api/photos/[id]`: `order_photos` satırıysa `getAuth` + `canSeeOrder` kontrolü, yoksa 404; `Cache-Control: private, no-store`. Portföy/avatar/yorum fotoğrafları public kalabilir. 404 düz metin yerine `{error}` zarfı.
3. `providerService.getProviderPublic`: askıdaki veren için 404 "Hizmet veren bulunamadı." (verenin kendisi ve admin için ayrı fonksiyon).
4. `createOrder` ve `catalogService.providersLive`: `status === 'paused'` → 409 `PROVIDER_PAUSED`, `verification_status === 'rejected'` → 409; katalogda da gösterme.
```

#### Prompt 14 — Kapasite paneli ve takvim

Kaynak: 04-K3, 04-Y6, 04-Y7, 04-Y8, 04-O6, 04-O7, 04-O10, 04-O11, 01-Y3

```
Dosyalar: src/components/ProviderCapacityPanel.tsx, src/lib/services/calendarService.ts, capacityService.ts, src/lib/db/providerCapacity.ts, LaundryProfile.tsx

1. Kapasite kaydedilmeden veren katalogda görünmüyor ama panel varsayılanları kaydedilmiş gibi gösteriyor. `fetchCapacity` `configured` dönsün; false ise panelin üstünde: "Kapasiteni kaydetmeden haritada görünmezsin." Paneli Hizmet sekmesinin üstüne taşı.
2. Sayı alanları ham metni `useState<string>` ile tutsun; clamp yalnız blur ve kaydette. Makine sayısı değişince acil kontenjanı otomatik düşürme ("4"ü silip "5" yazınca kontenjan 1→0 oluyor). Kaydette `quota > günlük` ise hata göster.
3. Canlı özet: "Normal siparişlere kalan: X makine/gün"; acil kontenjan günlük kapasiteye eşitse uyarı ver ya da `expressQuota ≤ halfUnitsPerDay − 1` kuralı koy (UI + `assertExpressQuota`).
4. Yükleniyor durumu ve iskelet ekle; `fetchCapacity` hatası yutulmasın, hata varken Kaydet disabled olsun (şu an varsayılanlar gerçek ayarın üzerine yazılabiliyor).
5. "Acil teslim" anahtarı (LaundryProfile) ile acil kontenjanı tek yerde, kapasite kartında topla.
6. `calendarService.buildProviderCalendar`: `workingDays`'de olmayan günleri atla (Cumartesi kapatılsa da müşteri takviminde açık kalıyor).
7. Basit "Alım saatleri" düzenleyici (gün × başlangıç/bitiş; mevcut `GET/POST /api/providers/me/availability`), en azından varsayılan slotları `workingDays`'ten üret.
8. Kapasite düşürülünce kabul kalıcı `CAPACITY_CONFLICT` veriyor: plan eski gün satırındaki `max_units`'i, rezerv yeni ayarı kullanıyor. `upsertCapacitySettings` sonrası bugünden itibaren gün satırlarını senkronla veya `loadDayUsage` her zaman `settings.halfUnitsPerDay` kullansın. Test ekle.
```

---

### Sprint 2 — Cila

#### Prompt 15 — Müşteri sipariş takibi ve ödeme ekranı

Kaynak: 03-Y2, Y4, Y6, Y8, O4, O10, O13, D10, O8

```
CustomerOrderTrack.tsx:
- Başlık altına "Alım: 19 Ara Cmt 10:00–12:00" ve "Teslim: 22 Ara Sal 10:00–12:00 (kesin/tahmini)"; acilse "Acil · 24 sa" rozeti; `delayCount > 0` ise "Teslim ileri alındı: yeni tarih …"; `expressRefund > 0` ise "24 saat aşıldı · acil ücreti iade edildi: +₺40" (alanı Order tipine ekle).
- Eylem düğmelerinin altında `{err && <p role="alert">…}`; 402'de "Bakiye yükle" bağlantısı.
- Fiyat farkında: "Sipariş: Orta (₺216) → Kapıda: Büyük (₺335). Fark +₺119."; reddet düğmesi "Reddet (ücretsiz iptal)".
CustomerApp.tsx: sipariş çipleri "{publicCode} · {durum}" biçiminde, aktifler önde; "· yorum" yerine "Yorum bekliyor". `openProvider`, geri ve pencere değişiminde `setErr("")`.
CustomerCheckoutSheet.tsx: "Siparişi bırak" `!pickup || !delivery || bakiye yetersiz || placeBlockReason` iken disabled ve metni nedeni söylesin ("Alım penceresi seç" …). Bakiye eksikse "₺X eksik · Bakiye yükle" cüzdana götürsün (checkout state korunsun). Basmadan önce "Sipariş alınmadı" yazısı çıkmasın. Fiyat dökümü: "Orta boy ₺216 · Yorgan (tek) ₺95 · Acil +₺86 = ₺397"; ek ve boy kartlarında birim fiyat. "1 · Alım" çipinde seçilen pencere özeti.
```

#### Prompt 16 — Yönetim masası ve KPI

Kaynak: 04-O13, O14, O15, D6, D9; 01-D7

```
AdminDesk.tsx:
- Seçim değişince `setProfile(null); setReason("")`; kartı yalnız `profile.providerId === chosen.id` iken göster (şu an A'nın profili görünürken askı düğmesi B'ye işliyor). Profili seçilen satırın altında aç veya `scrollIntoView`.
- Askı için onay: "{ad} askıya alınsın mı? Haritadan düşer, açık işleri sürer."; askıdaysa "Askıda: {neden} · {tarih}".
- "dikkat" rozetinin altında neden (API `attentionReasons`: "cevapsız %20", "gecikme %33").
- Ay seçicide `max={istanbulYearMonth()}`.
KPI (src/lib/db/admin.ts, adminService.ts):
- Teslim anı `updated_at` değil `completed_at`; söz = teslim penceresi sonu (gün ortası değil). "-40.5 sa" sorunu.
- Gecikme ilk söz verilen tarihe göre (Prompt 11'deki `original_promised_date`).
- Kartlar: "Müşteri iptali", "Veren reddi" ayrı; "Ort. teslim sapması (+ geç / − erken)"; yüzde biçimi "%17".
AccountScreen.tsx: staff rolünde WalletPanel, keşif kartı ve iş kareleri gizlensin; metin "Yönetim hesabı buradan silinmez."
```

#### Prompt 17 — Teslim/alım kodu güvenliği ve atomiklik

Kaynak: 02-O2, 01-D9, 01-O3, 01-O1, 01-D3, 01-D6, 02-D6

```
1. `handoffService` kod denemesi: 3 rotasyondan (15 hatalı deneme) sonra `locked = 1`, mesaj "Kod kilitlendi; kodsuz teslim talebi aç veya destekle iletişime geç." Sipariş başına dakikada 5 deneme.
2. PIN doğrulaması: yanlış kodda sayaç transaction dışında artsın; doğru kodda `markHandoffUsed` `runOrderTx` içinde status + capture ile birlikte çalışsın. `adminResolveOverride` tek `runOrderTx`.
3. Kabulde kapasite rezervi + `updateOrderCapacityCommit` + durum güncellemesi tek transaction.
4. `applyOrderAction('accept')` başında `shouldExpire` kontrolü (süresi dolmuş talep kabul edilebiliyor) → `expireOne` + 409 "Talep süresi doldu."
5. `approvePickupSummary` yalnız `status === 'accepted'` ve kod kullanılmamışsa.
6. `applyOrderAction`, `applyStatus`, `addOrderPhoto`, `delayOrder`, `requestDeliveryOverride`, `confirmPickupAtDoor` başında `assertOrderVisible` (taraf olmayan için 403 yerine 404).
```

#### Prompt 18 — Mesajlar, bildirim merkezi, moderasyon

Kaynak: 03-Y9, 03-O14, 02-O4, 03-D7

```
1. `messageService.ts` ~126: konuşma başlığı `${public_code} · ${paket başlığı}` ("Sipariş · katlama" yerine).
2. OrderThread.tsx: boşken "Henüz mesaj yok. Alım saati veya kapı tarifi için yaz."; balonlarda HH:mm; yeni mesajda en alta kaydır; "Kaldır" için onay; `window.prompt` yerine küçük bildir formu ve "Bildirildi" mesajı. MessagesScreen alt başlığı "Sipariş başına bir konuşma."
3. NoticeCenter.tsx: "Örnek bildirimi göster" yalnız development'ta; "gerçek push yok" açıklamasını kaldır.
4. `src/lib/moderation/personalInfo.ts`: ayırıcıları (`[\s().\-/]`) silip rakam koşusunda `/(?:90)?0?5\d{9}/` ara; `\b(at|et)\b\s*(gmail|hotmail|outlook|yahoo)` engelle; `vatsap|vatsapp|wtsp` ipuçlarına ekle. Testler: "532 110 0090", "0 (532) 110 00 90", "ali at gmail com", "vatsap yaz" engellensin; "14:00" ve "2 yorgan" engellenmesin.
5. `/api/notifications` 4 bileşende ayrı ayrı 6 sn'de bir çekiliyor; tek bir context'e topla.
```

#### Prompt 19 — Müşteri "Hizmet" sekmesi, onboarding, filtre ve boş durumlar

Kaynak: 03-Y10, O5, O6, O7, O11, O16, D9

```
1. AppShell/ProviderDesk: hizmet veren profili olmayan hesapta para çekme ve kapasite formu yerine tek kart: "Komşularına çamaşır hizmeti ver → Başla" (onboarding'i offer işaretli aç).
2. OnboardingFlow: edit modunda "Vazgeç" hiçbir şey kaydetmeden kapatsın; adımlara "← Geri"; son düğme niyete göre ("Hizmet masasına geç"); GPS seçilince mahalle "Konumum".
3. Checkout'taki "Acil teslim" düğmesi uygun olmayan verende disabled + gerekçe ("Bu hizmet verenin bugün acil kontenjanı yok"); seçimleri silip listeye atma.
4. "Kurutucu var" filtresi açık kartı boşaltıyor: `selected` için filtrelenmemiş listeyi kullan veya filtre çiplerini sheet açıkken gizle.
5. Boş/hata durumları: liste "Bu filtrelerle uygun hizmet veren yok. [Filtreleri kaldır]"; takvim "Takvim yüklenemedi [Tekrar dene]"; `useCatalog` try/catch + err state; harita karo hatasında "Harita yüklenemedi; liste aşağıda".
6. Karşılama: "Çevrende 8 hizmet veren bu hafta sipariş alıyor." `?tab=yonetim` staff olmayanda "harita"ya düşsün.
```

### Düşük öncelik (zaman kalırsa)

Ayrıntı raporlarda: puan biçimi `4,8` (tr-TR); giriş ekranında Enter ile gönderme ve bozuk cümleler (`LoginGate.tsx`); erişilebilirlik (not alanı etiketi, +/− düğmeleri 44 px, `aria-pressed`); İzinler "Kapalı"yken "Tarayıcı ayarından aç"; cüzdan hareketlerinde tarih + KL kodu ve seed cüzdan tutarlılığı; yanıt zarfı `{data}` tutarsızlığı ve kopya auth uçları (`otp/request`, `otp/verify`, `refresh`); yorum puanı NaN; upload'da `content-length` sınırı; `timingSafeEqual`; OTP'de IP limiti ve logda numara maskeleme; `WALLET_PENDING_WAIT_MS` → `_SEC`; cevap süresinin yalnız çalışma saatinde işlemesi; knip'teki `listOpenPendingEarnings`.

---

## C. Jüri sorularına hazırlık: dürüstçe söylenecek sınırlar

Bunları "bilinçli kapsam dışı / simülasyon" diye sen söylersen artı puan olur. Jüri bulursa eksik sayılır.

- **Ödeme simülasyon.** Cüzdan defteri gerçek bir hold → capture → release modeli (ve testlerle tutarlı), ama gerçek ödeme ve çekim yok.
- **Kimlik doğrulama ve passkey simülasyon.** Sunucu WebAuthn imzasını doğrulamıyor; üretimde `@simplewebauthn/server` eklenmesi gerekir.
- **SMS simülasyon.** OTP kodu geliştirmede ekranda görünüyor (Prompt 8'den sonra production'da görünmez).
- **Tek process + SQLite** bilinçli bir tercih (kalıcı `next start`, serverless değil); better-sqlite3 senkron olduğu için tek process'te yarış durumu yok.
- **Mesaj moderasyonu** kural tabanlı; atlatılabilir (Prompt 18 sonrası en yaygın yazımlar yakalanır).
- README'deki MVP dışı maddeler (gel-al noktası, tartım, halı, BR-025 kota dönüşü) zaten yazılı; bunlara atıf yap.

Güçlü yanlar (sunumda vurgula): sunucu tarafında hesaplanan fiyat ve durum, rol/kimlik bazlı sipariş yetkisi (K-012/K-013), kendine sipariş engeli, 42 test dosyası / 168 test, numaralı migration'lar, para defterinin tutarlılık testleri, acil teslim kota + iade kuralı.
