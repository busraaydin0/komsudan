# 01 — İş mantığı denetimi (sipariş, fiyat, takvim, acil, cüzdan, uyuşmazlık)

Kapsam: `src/lib/status.ts`, `services/{order,pickupConfirm,handoff,payment,wallet,capacity,calendar,delayOrder,expireOrders,dispute,deliveryOverride,review}Service.ts`, `db/{wallets,payments,orders,providerCapacity,orderItems}.ts`, `capacity/computeSchedule.ts`, `scheduling/*`, `pickupRules.ts`, `pricing*.ts`.
Repo'ya dokunulmadı. Bulguların çoğu `/tmp/claude-0/s/732867957861/scratchpad/t/audit*.test.ts` altındaki geçici vitest'lerle **doğrulandı** (“Kanıt” satırları bu testlerin çıktısı).

Özet: **Kritik 2 · Yüksek 8 · Orta 4 · Düşük 10**

---

## KRİTİK

### K1. Kapıda aynı ek iki satır yazılınca müşteri onayı atlanıyor, fiyat sessizce artıyor (ve onaylanmış özet sonradan değiştirilebiliyor)
- **Dosya:** `src/lib/pickupRules.ts:10-33` (`addonQtyExceeds` → `find` ilk satırı alıyor), `src/lib/services/pickupConfirmService.ts:34-104`, `src/lib/db/orders.ts:228-254`
- **Sorun:** `requiresPriceApproval` her ek için `confirmed.find(...)` ile yalnız **ilk** satırın adedine bakıyor. Hizmet veren `addons: [{yorgan,tek,1},{yorgan,tek,3}]` gönderince karşılaştırma 1 ≤ 1 → onay gerekmiyor; ama `quoteLaundry` iki satırı da topluyor ve `replaceAddonItems` iki satırı da yazıyor. Ayrıca `confirmPickupAtDoor` `accepted` durumunda sınırsız tekrar çağrılabiliyor ve `pickup_summary_approved_at` sıfırlanmıyor: müşteri özeti onayladıktan sonra veren özeti değiştirip alım kodunu girebiliyor.
- **Senaryo (kanıt):** Küçük + 1 yorgan sipariş, toplam 207 ₺. Veren kapıda yukarıdaki listeyi gönderdi → toplam **492 ₺**, `price_change = none`, rezerv otomatik 492'ye çekildi, teslimde bu tutar tahsil edilir.
- **Düzeltme:**
  1. Zod `pickupConfirmSchema` ve `createOrderSchema` içinde `addons` için `(addon,variant)` tekilliği zorunlu kıl (`superRefine`) **ve** `normalizeAddons` içinde aynı anahtarları topla (Map ile qty birleştir).
  2. `requiresPriceApproval`'da kural: `quote.total > row.total` **veya** boy/adet artışı → onay gerekir (tutar bazlı güvenlik ağı).
  3. `updateOrderPickupConfirm` her çağrıda `pickup_summary_approved_at = NULL` yapsın ve mevcut `pickup` handoff kodunu geçersiz kılsın; müşteri yeniden onaylasın.

### K2. Kabul edilmiş siparişten hiçbir çıkış yok: iptal, red, zaman aşımı yok → para kalıcı rezervde
- **Dosya:** `src/lib/status.ts:221-223` (`canCancel` yalnız `pending`), `src/lib/services/orderService.ts:599-608`, `src/lib/services/expireOrdersService.ts:112-122` (yalnız `pending`), `src/lib/services/pickupConfirmService.ts:94-100`
- **Sorun:** `accepted` (ve sonrası) durumdaki siparişi ne müşteri iptal edebiliyor ne veren reddedebiliyor; `accepted` için zaman aşımı da yok. Ürün dokümanı ise BR-019 (erteleme sonrası ücretsiz iptal) ve “boy reddi → ücretsiz iptal” istiyor. `cancel_free_hours` kolonu yazılıyor ama **hiçbir yerde okunmuyor**. Kapıda tutar artınca rezerv, müşteri onayından **önce** `authorizePaymentAndHold` ile artırılmaya çalışılıyor; bakiye yetmezse tüm işlem geri alınıyor, `price_change` hiç `pending` olmuyor. Müşteri ne onaylayabiliyor ne reddedebiliyor: kilitlenme.
- **Senaryo (kanıt):** Müşteri bakiyesi 200 ₺, küçük sipariş kabul edildi. Veren kapıda “büyük” girdi → `Bakiye yetersiz…` hatası veren tarafına düştü; durum `accepted`, `price_change none`. Müşteri reddi: “Bekleyen fiyat değişikliği yok”, müşteri iptali: “Bu aşamada iptal yok”, veren reddi: “Bu aşamada iptal yok”. Benzer şekilde veren kabul edip hiç gelmezse rezerv sonsuza dek kilitli kalır.
- **Düzeltme:**
  1. `canCancel(status, row)`: `pending` **veya** (`accepted` ve `pickup_confirmed_at IS NULL`) **veya** (`delay_count > 0` ve `status ∈ {accepted,dropped_off,washing,ironing,ready}` → ücretsiz iptal, BR-019). Veren için `reject` → `accepted` ve alım yapılmamışsa da izin ver (sebep zorunlu).
  2. `expireStaleRequests` içine: `accepted` ve `pickup_confirmed_at IS NULL` iken alım penceresi bitişi + N saat geçtiyse otomatik `cancelled` (`cancel_reason='provider_no_show'`), kapasite ve rezerv serbest.
  3. Kapıda rezerv artışını `confirmPickupAtDoor`'dan çıkar: tutar artıyorsa yalnız `price_change='pending'` + yeni total'i yaz; `respondPriceChange('approve')` içinde `authorizePaymentAndHold` çalışsın. Bakiye yetmezse müşteriye 402 dönsün, sipariş `pending` fiyat durumunda kalsın; müşteri yükleme yapıp tekrar onaylasın ya da reddetsin.

---

## YÜKSEK

### Y1. Acil siparişte teslim penceresi sınırsız; iade ölçütü seçilen pencereden bağımsız
- **Dosya:** `src/lib/services/orderService.ts:226-245, 362-380`, `src/lib/services/paymentService.ts:114-133`, `src/components/CustomerApp.tsx:484-488`
- **Sorun:** Acilde teslim tarihi için yalnız alt sınır var (`delivery.date >= alım+24 sa günü`), saat ve üst sınır yok. İade ise `completed_at > alım penceresi başlangıcı + 24 sa` ile otomatik. Müşterinin kendi seçtiği pencerede teslim eden veren zammı kaybediyor; ya da müşteri zamlı ödeyip pencereyi 5 gün sonraya koyabiliyor. Cumartesi acilinde teslim günü Pazar çıkıyor; Pazar pencere olmadığından en erken Pazartesi seçilebiliyor, yani iade her durumda tetikleniyor.
- **Senaryo (kanıt):** Alım 17.06 10:00 acil, teslim **22.06 18:00–20:00** kabul edildi. Seçilen pencerede teslim → `express_refund` otomatik çalışır. Ayrıca alım 10:00 için yarın 08:00 penceresi de seçilebiliyor (<24 sa).
- **Düzeltme:** `createLaundryOrder` acilde `delivery` penceresinin **bitişi** ≤ `pickupStart + 24 sa` (ve başlangıcı ≥ `pickupStart + işlem için asgari süre`) şartını koşsun; uygun pencere yoksa (örn. ertesi gün çalışma günü değilse) `EXPRESS_NO_DELIVERY_WINDOW` ile acili reddet. İade kuralı “seçilen teslim penceresi bitişi geçildiyse” olarak `paymentService.capturePayment`'ta pencere bitişine bağlansın. UI `minDeliveryDate`/`maxDeliveryDate` aynı hesabı kullansın.

### Y2. Acil talep, verenin 15 dakikası dolmadan otomatik reddediliyor ve verene “cevapsız” yazılıyor
- **Dosya:** `src/lib/services/expireOrdersService.ts:20, 92-100`, `src/lib/services/orderService.ts:369-372`, `src/lib/services/calendarService.ts:19`
- **Sorun:** Acil alım için en az 1 saat ön süre isteniyor; otomatik red ise “pencereye 1 saat kala” kuralıyla çalışıyor. Sonuç: pencere 60–75 dk sonra başlıyorsa verenin cevap süresi 0–15 dk arası. `expireOne` ayrıca `bumpExpiredCount` ile verenin risk sayacını artırıyor.
- **Senaryo (kanıt):** 08:58'de 10:00 penceresine acil sipariş, `respondBy` 09:13. 09:00:30'da süpürme → `rejected / expired`.
- **Düzeltme:** Acilde ön süre `respond 15 dk + cutoff` olmalı: `EXPRESS_TODAY_LEAD_MS = 75 dk` (hem `calendarService` hem `createLaundryOrder`) **veya** acilde cutoff'u 30 dk'ya indir (`PICKUP_CUTOFF_MS = row.express ? 30dk : 60dk`). Ayrıca `computeRespondBy` sonucu `min(respondBy, pickupStart − cutoff)` olarak kaydedilsin; cutoff kaynaklı redlerde `bumpExpiredCount` çağrılmasın, yalnız `respond_by` dolanlarda çağrılsın.

### Y3. Günlük kapasite düşürülünce kabul kalıcı olarak “Kapasite başka siparişle doldu” hatası veriyor
- **Dosya:** `src/lib/services/capacityService.ts:36-53, 119-145`, `src/lib/db/providerCapacity.ts:97-142`
- **Sorun:** Plan (`computeSchedule`) gün satırındaki **eski** `max_units` ile yapılıyor; rezerv (`tryReserveUnits`) ise **güncel** `halfUnitsPerDay` ile sınır koyuyor. `ensureCapacityDay` güncellemesi aynı transaction'da hata yüzünden geri alındığı için durum hiç düzelmiyor. Sipariş sonunda zaman aşımına düşüyor ve verenin cevapsız sayacı artıyor.
- **Senaryo (kanıt):** Kapasite 8 iken bir küçük sipariş kabul edildi; veren kapasiteyi 4'e indirdi; yeni “büyük” siparişte kabul 3 denemede de `CAPACITY_CONFLICT` verdi.
- **Düzeltme:** `loadDayUsage`/`loadDayUsageFromRows` `maxUnits`'i her zaman `settings.halfUnitsPerDay` olarak alsın (gün bazlı override yoksa), ya da `upsertCapacitySettings` sonrası gelecekteki `provider_capacity_days.max_units` satırlarını `UPDATE … SET max_units = ? WHERE provider_id=? AND date >= today` ile senkronla. Plan ve rezerv aynı kaynağı kullanmalı.

### Y4. Kapıda boy/ek artınca kapasite, acil kotası ve söz verilen tarih güncellenmiyor (overbooking)
- **Dosya:** `src/lib/services/pickupConfirmService.ts:84-100`, `src/lib/services/orderService.ts:589-597`
- **Sorun:** `machine_units` kapıda 3 → 9 olsa da `capacity_allocations` ve `provider_capacity_days.used_units` kabul anındaki değerde kalıyor. Acil siparişte kota aşılabiliyor, `promised_delivery_date` yeniden hesaplanmıyor.
- **Senaryo (kanıt):** K1 senaryosunda `machine_units = 9`, gün satırı `usedUnits = 3`, allocations `[{units:3}]`.
- **Düzeltme:** `confirmPickupAtDoor` (veya K2 düzeltmesiyle `respondPriceChange('approve')`) içinde birim değiştiyse aynı transaction'da `releaseOrderCapacity(eski)` → `reserveOrderCapacity(yeni line)` → `updateOrderCapacityCommit`. Rezerv başarısızsa `CAPACITY` ile reddet; acilde `units > kalan kota` ise boy artışına izin verme.

### Y5. Kabulde kesinleşen teslim tarihi, müşterinin seçtiği teslim randevusundan farklı olabiliyor; randevu güncellenmiyor, tarih Pazar'a düşebiliyor
- **Dosya:** `src/lib/services/orderService.ts:573-598`, `src/lib/capacity/computeSchedule.ts:338-342, 393-400`
- **Sorun:** BR-018 “sipariş anında tahmini, kabulde kesin”. Kabulde `reserveOrderCapacity` yeniden plan yapıyor ve araya giren siparişler yüzünden tarih kayabiliyor. Ama `appointments.delivery` (müşterinin seçtiği pencere) olduğu gibi kalıyor; kontrol yok, müşteriye bildirim yok. `deliveryDateFromLastWash` çalışma gününe/slot gününe bakmıyor, bu yüzden söz verilen tarih Pazar çıkabiliyor (KPI'da bir günlük sahte gecikme).
- **Senaryo (kanıt):** Günlük 4 birim, 3 adet “büyük” sipariş, hepsinin teslim randevusu 20.06. Kabulde söz verilen tarihler 20.06 / **21.06 (Pazar)** / 22.06, randevu ise üçünde de 20.06.
- **Düzeltme:** Kabulde `schedule.deliveryDate > delivery.date` ise ya kabulü `DELIVERY_SLIP` ile engelle (veren önce müşteriye yeni pencere önersin) ya da delivery appointment'ı ilk uygun pencereye taşı ve müşteriye bildirim gönder. `deliveryDateFromLastWash` sonucunu `nextWorkingOnOrAfter` + slot günü kontrolünden geçir.

### Y6. Teslim penceresi 7 günlük takvime ve o günün yıkama doluluğuna bağlı; hafta sonuna yakın alımlar hiç sipariş edilemiyor
- **Dosya:** `src/lib/services/orderService.ts:232-241`, `src/lib/services/calendarService.ts:41-94`, `src/components/CustomerApp.tsx:484-488`
- **Sorun:** (a) `assertCalendarWindow(delivery)` yalnız bugün+6 güne bakıyor. Alım 5. veya 6. günse (tam pakette 4.), asgari teslim günü takvim dışında kalıyor ve sipariş her zaman reddediliyor. Takvim bu alım pencerelerini yine de “seçilebilir” gösteriyor. (b) Teslim penceresinin seçilebilirliği o günün **yıkama** kapasitesine bağlı; yıkaması dolu bir gün teslim için de kapanıyor. (c) UI `minDeliveryDate = pickup.date` gönderiyor, yani BR-017'nin aksine teslim günü sistem tarafından hesaplanmıyor; müşteri yanlış gün seçip “Teslim penceresi işlem süresinden önce olamaz.” hatası alıyor.
- **Senaryo (kanıt):** Pazartesi 15.06, Elif. Cuma 19.06 ve Cumartesi 20.06 alımları, en geç teslim seçeneğiyle bile reddedildi.
- **Düzeltme:** Teslim pencereleri için ayrı bir `buildDeliveryWindows(providerId, fromDate, days=14)` yaz: yalnız slot ve lead time kuralı uygulansın, kapasite `status`'ü olmasın. `validateWindows` delivery için bunu kullansın. Planın `deliveryDate`'i API'den (`/api/providers/[id]/calendar?pickup=…&size=…`) dönsün, UI `minDeliveryDate` olarak bunu kullansın. Teslimi takvime sığmayan alım pencereleri `selectable=false` olsun.

### Y7. Uyuşmazlık akışı işlevsiz: veren müşterinin itirazını kapatabiliyor, DISPUTED durumuna ulaşılamıyor, para bloke olmuyor
- **Dosya:** `src/lib/services/disputeService.ts:56-100`, `src/lib/status.ts:40`, `src/lib/services/deliveryOverrideService.ts:51-69`
- **Sorun:** `resolveDispute` için `requireOrderParty` yeterli olduğundan **veren**, kendisine açılan itirazı kapatabiliyor. `openDispute` sipariş durumunu değiştirmiyor; `admin_pending → disputed` geçişi tanımlı ama hiçbir aksiyon onu çağırmıyor. Spec §5'teki “itiraz → DISPUTED, rezerv bloke, admin karar” uygulanmamış: `dispute_window_end` kontrol edilmiyor, açık itiraz varken admin kodsuz teslimi onaylayıp tahsil ettirebiliyor, tamamlanmış siparişte itiraz olsa da verenin bekleyen kazancı 24 saat sonra bakiyeye geçiyor. İtiraz her durumda (pending/cancelled dahil) açılabiliyor.
- **Senaryo:** Kodsuz teslim talebi → müşteri 24 saat içinde itiraz açar → veren `PATCH /api/disputes/:id` ile itirazı kapatır → admin onaylar → para verene geçer.
- **Düzeltme:** `resolveDispute` yalnız `assertSuperAdmin`. `openDispute`: `admin_pending` durumunda ve `now <= dispute_window_end` ise siparişi `disputed` yap (`recordTransition`), `admin_hold` açık kalsın. `completed` için bekleyen kazanç penceresi içinde açıldıysa `wallet_pending_earnings` satırına `held=1` koy, `releaseMaturedEarnings` bunu atlasın. Diğer durumlarda 409. `adminResolveOverride` açık itiraz varsa `DISPUTE_OPEN` ile reddetsin.

### Y8. Erteleme toplamda sınırsız; müşterinin ücretsiz iptal hakkı yok; randevu ve KPI bozuluyor
- **Dosya:** `src/lib/services/delayOrderService.ts:15-51`, `src/lib/db/admin.ts:146-151`
- **Sorun:** Spec BR-019: tarih “yalnız 72 saat üst sınırı içinde” ileri alınabilir. Kodda her çağrı ayrı 72 saat ekliyor, sayı sınırı yok. `cancel_free_hours` yazılıyor ama kullanılmıyor (bkz. K2). Delivery appointment taşınmıyor. KPI'daki “geciken” ölçümü ertelenmiş `promised_delivery_date`'i baz aldığı için erteleyen veren gecikmeli sayılmıyor.
- **Senaryo (kanıt):** 4 × 72 saat erteleme: 20.06 → **02.07** (12 gün), `delay_count = 4`; müşteri iptali “Bu aşamada iptal yok”.
- **Düzeltme:** İlk kabul tarihini ayrı kolonda (`original_promised_date`) sakla; yeni tarih ≤ `original + 72 sa` değilse 400. `extendHours < 24` ise gün değişmiyor, bu durumda reddet veya saat bazlı tut. K2'deki iptal kuralını `delay_count > 0` ile bağla. KPI gecikmesi `original_promised_date` ile hesaplansın. Delivery appointment'ı yeni güne taşı.

---

## ORTA

### O1. Kabul, süresi dolmuş taleplerde de geçiyor (PATCH'te lazy expiry yok)
- **Dosya:** `src/app/api/orders/[id]/route.ts:26-36`, `src/lib/services/orderService.ts:573-576`
- **Sorun:** Lazy expiry yalnız `GET /api/orders` ve takvimde çalışıyor. Veren detay ekranından (`GET /api/orders/:id`) `respond_by`'ı ya da alım cutoff'unu geçmiş bir talebi kabul edebiliyor.
- **Senaryo (kanıt):** `respondBy` 08:45, kabul 12:00'de başarılı.
- **Düzeltme:** `applyOrderAction('accept')` başında `if (shouldExpire(row, Date.now())) { expireOne(row.id, nowIso); throw ApiError(409, "Talep süresi doldu.", "EXPIRED"); }`. `shouldExpire` ve `expireOne`'ı export et.

### O2. “Duraklatılmış” (paused) veya doğrulaması reddedilmiş veren katalogda görünüyor ve sipariş alabiliyor
- **Dosya:** `src/lib/services/catalogService.ts:118-133`, `src/lib/services/orderService.ts:207-218`
- **Sorun:** `providersLive` yalnız `suspended` filtresi uyguluyor (`listProfilesInBox` ise `status='active'` ve `verification_status != 'rejected'` kontrol ediyor). `createOrder` da yalnız `suspended`'a bakıyor.
- **Düzeltme:** `createOrder`'da `profile.status === 'paused'` → 409 `PROVIDER_PAUSED`; `verification_status === 'rejected'` → 409. `providersLive` filtresine aynı iki koşulu ekle.

### O3. Handoff kodu transaction dışında “kullanıldı” işaretleniyor, tahsil hatasında sipariş kilitleniyor; kodsuz teslim onayı atomik değil
- **Dosya:** `src/lib/services/orderService.ts:500-553`, `src/lib/services/deliveryOverrideService.ts:58-68`
- **Sorun:** `verifyHandoffPin` → `markHandoffUsed`, `runOrderTx`'ten **önce** çalışıyor. Transaction içinde `capturePayment` hata atarsa (`HOLD_CAPTURE_MISMATCH` vb.) durum `ready` kalıyor ama kod `used`: müşteri kodu artık göremiyor, veren “Kod zaten kullanıldı” alıyor. Aynı şekilde `adminResolveOverride` override'ı `approved` + `ready` yazıp sonra ayrı bir çağrıda tamamlıyor; tamamlama başarısız olursa yarım durum kalıyor.
- **Düzeltme:** PIN doğrulamasını iki adıma böl. Yanlış kodda deneme sayacı transaction dışında artsın; doğru kodda `markHandoffUsed` `runOrderTx` içinde, status ve capture ile birlikte çalışsın. `adminResolveOverride`'ı tek `runOrderTx` içine al.

### O4. Kodsuz teslimde acil iadesi admin karar zamanına göre hesaplanıyor; kanıt fotoğrafı herhangi bir foto olabiliyor
- **Dosya:** `src/lib/services/deliveryOverrideService.ts:13-49, 66`, `src/lib/services/paymentService.ts:114-135`
- **Sorun:** `completeOrderOverride` → `capturePayment(at = admin onay anı)`. Veren 20. saatte teslim etse bile admin 30. saatte onaylarsa zam iade ediliyor (veren cezalanıyor). Tersi de mümkün. `photoId` yalnız siparişe ait mi diye kontrol ediliyor; alımdaki `dropoff` fotoğrafı da teslim kanıtı sayılıyor.
- **Düzeltme:** Override onayında `completed_at` olarak `delivery_override_requests.created_at` kullan (`capturePayment(orderId, ov.created_at)`; `markOrderCompletedAt` de bunu yazsın). `requestDeliveryOverride` fotoğrafın `kind === 'delivery'` olmasını şart koşsun.

---

## DÜŞÜK

### D1. Kapıda yeniden fiyatlama sipariş anlık fiyatı yerine canlı fiyat tablosunu kullanıyor
- `src/lib/services/pickupConfirmService.ts:64-70`, `src/lib/db/orderItems.ts:36-51`. Boy değişmese bile `quoteForProviderOrder` güncel `provider_prices`'tan hesaplıyor. Şu an fiyat tablosu UI'dan değiştirilemediği için gizli kalıyor; ileride fiyat düzenleme eklenince onaysız zam riski doğar. Size satırının `unit_price`'ı da güncellenmiyor (kalemler toplamla uyuşmuyor). **Düzeltme:** Değişmeyen satırlar için `order_items.unit_price`'ı kullan; size satırını `confirmed_size` ve yeni fiyatla güncelle.

### D2. Cevap süresi yalnız müsait saatlerde işlemiyor; hatırlatma gece gidebiliyor
- `src/lib/scheduling/respondBy.ts:69-80`. `respondBy = ilk açık an + 45 dk` düz ekleniyor, slot 10 dk sonra kapanıyorsa süre kapalı saate taşıyor. `respondReminderAt` `created_at`'ten hesaplandığı için gece verilen siparişte hatırlatma gece yarısı gidiyor. **Düzeltme:** Süreyi slot dakikaları üzerinden tüket; hatırlatmayı `firstWorkingInstant + süre/2` yap.

### D3. `approvePickupSummary` durum kontrolü yapmıyor, kullanılmış alım kodunu yeniden üretiyor
- `src/lib/services/handoffService.ts:54-68`. `dropped_off`/`washing`/`cancelled` durumunda da çağrılabiliyor; `upsertHandoffCode` `used_at`'i NULL yapıyor ve müşteriye yeniden “alım kodu” gösteriliyor. **Düzeltme:** `row.status === 'accepted'` şartı ve kod zaten kullanılmışsa 409.

### D4. Reddedilen kodsuz teslimden sonra ikinci talep 500 veriyor
- `db/migrations/0001…sql:263` (`order_id UNIQUE`), `src/lib/services/deliveryOverrideService.ts:24-26`. Kontrol yalnız `status === 'pending'` iken yapılıyor, INSERT UNIQUE hatasıyla 500 dönüyor. **Düzeltme:** Önceki talep varsa 409 “Kodsuz teslim hakkı kullanıldı” dön (spec: bir kez).

### D5. Durum grafiğinde tehlikeli, şu an erişilemeyen kenarlar var
- `src/lib/status.ts:34-36`. `pending → dropped_off`, `accepted → washing` (alım kodu ve kapı onayı atlanır), `dropped_off → cancelled` (çamaşır alındıktan sonra ödeme void). Bugün `applyOrderAction` bunları üretmiyor ama `canTransition` tek kapı olarak tanıtılıyor. **Düzeltme:** Bu kenarları sil; K2 kapsamında `accepted → cancelled/rejected` bilinçli olarak kalsın.

### D6. Kabulde kapasite rezervi ile durum geçişi ayrı transaction'larda
- `src/lib/services/orderService.ts:589-625`. `applyStatus` hata atarsa (`INVALID_TRANSITION` vb.) kapasite ayrılmış ama sipariş `pending` kalıyor (sızıntı). **Düzeltme:** Rezerv + `updateOrderCapacityCommit` + status update tek `runOrderTx` içinde olsun.

### D7. KPI gecikme ölçümü `updated_at`'e bakıyor
- `src/lib/db/admin.ts:146-151, 178-183, 294-311`, `src/lib/services/adminService.ts:83-92`. Tamamlanma sonrası herhangi bir update ölçümü kaydırır. **Düzeltme:** `completed_at` kullan.

### D8. Fiyat eksikliği 500 dönüyor
- `src/lib/pricingServer.ts:13-24` düz `Error("SIZE_PRICE"/"ADDON_PRICE")` atıyor. **Düzeltme:** `ApiError(400, "Bu boy/ek için fiyat tanımlı değil.", "PRICE_MISSING")`.

### D9. Teslim PIN'i sınırsız rotasyonla kaba kuvvete açık
- `src/lib/services/handoffService.ts:82-92`. Alan 8^4 = 4096, her rotasyonda 5 deneme hakkı ve rotasyon sınırı yok: veren ~800 rotasyonla müşterisiz `completed` yapıp parayı alabilir. **Düzeltme:** Sipariş başına toplam deneme/rotasyon limiti (örn. 3 rotasyon), sonrasında `locked=1` ve yalnız müşteri/admin yeni kod isteyebilsin.

### D10. `WALLET_PENDING_WAIT_MS` aslında saniye
- `src/lib/walletMethods.ts:29-36`. Değişken adı milisaniye diyor, kod `* 1000` ile saniye olarak yorumluyor (README “60 sn” diyor). Demo sırasında `60000` yazılırsa bekleme 16 saat olur. **Düzeltme:** `WALLET_PENDING_WAIT_SEC` olarak yeniden adlandır veya ms olarak yorumla.

---

## Doğrulananlar (sorun yok)
- Cüzdan defteri: hold/release/capture/express_refund toplamları tutarlı. `captureHold` rezerv ≠ tutar durumunda reddediyor. `creditOnCapture` idempotent. Acil iadesinde komisyon net üzerinden hesaplanıyor (K-010'a uygun).
- Yorum: `reviews.order_id UNIQUE` ve `completed` şartı var, çift yorum mümkün değil.
- Askıdaki verene yeni sipariş verilemiyor, açık siparişler etkilenmiyor (K-009'a uygun).
- better-sqlite3 senkron ve servisler arada `await` içermediği için tek process'te check-then-write yarışı yok.
- Saat dilimi: TR sabit +03:00. `isoDateInIstanbul`, `addCalendarDaysIso` ve gece yarısı sınırı doğru.
