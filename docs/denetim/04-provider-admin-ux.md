# 04 — Hizmet veren + Yönetim (Admin) UX / mantık denetimi

Kapsam: `ProviderDesk`, `ProviderOrderCard`, `ProviderCapacityPanel`, `ProviderPayoutPanel`, `LaundryProfile`, `LaundryOfferSetup`, `OnboardingRoleCard`, `Photos`, `AdminDesk`, `AccountScreen` (rol kısımları) ve çağırdıkları servis/route'lar.

Yöntem: kod okuma + uygulamayı ayrı bir DB ile (`KOMSU_DB_PATH=<scratch>/prov.db`, port 3101) çalıştırıp API + Playwright (390×844 mobil) ile canlı doğrulama. "✅ canlı doğrulandı" yazan bulgular ekranda/API'de tekrar üretildi. Ekran görüntüleri: `/tmp/claude-0/s/732867957861/scratchpad/audit/shots-provider/`. Repo dosyalarına dokunulmadı (yalnız test fotoğrafları git'e girmeyen `data/uploads/` altına yazıldı). Sunucu kapatıldı.

Özet: **Kritik 3 · Yüksek 9 · Orta 15 · Düşük 9 (toplam 36)**

---

## KRİTİK

### K1 — Elif kendi "Müşterinin gördüğü profil" kartını hiç göremiyor; masada yanlış uyarı çıkıyor ✅ canlı doğrulandı
- **Dosya:** `src/app/api/catalog/route.ts:12` (`providersLive(user?.id)`), `src/lib/services/catalogService.ts:132` (self filtresi), `src/components/ProviderDesk.tsx:168-176`
- **Kullanıcı ne görüyor:** Elif (5321100001) **Hizmet** sekmesinde profil/paket/fiyat/acil düzenleme kartını hiç görmüyor; en altta "Hizmet kartın burada görünmüyor. Keşifte 'Hizmet vermek istiyorum'u işaretleyip çamaşır paketini kaydet…" yazıyor (`shots-provider/elif-hizmet.png`). Sipariş kartlarında da veren adı boş: `KL-YY3C · · orta · …`.
- **Neden yanlış:** `/api/catalog`, oturumdaki kullanıcının kendi kartını K-011 (kendine sipariş yok) gereği listeden çıkarıyor. `ProviderDesk` ise "kendi kartım" bilgisini aynı katalogdan `providers.find(p => p.id === account.id)` ile arıyor → her zaman `undefined`. Sonuç: `LaundryProfile` `null` döner, uyarı her zaman görünür, `ProviderOrderCard` içindeki `p?.name` boş kalır. Demo 4. adımda jüri bunu doğrudan görür.
- **Düzeltme:** `ProviderDesk` kendi kartını katalogdan değil `GET /api/providers/me/profile`'dan (veya yeni bir `useMyProvider()` hook'u ile `getProviderPublic(user.id)` + `laundryPrices` + `capacity`) alsın; `LaundryProfile me={myProvider}`. Uyarı yalnız bu uç 404 dönerse gösterilsin. `ProviderOrderCard` başlığında veren adını tamamen kaldır (veren kendisi), paket adını `LAUNDRY_PACKAGES`'tan al.

### K2 — Veren fiyatı değiştiriyor ama müşterinin ödediği tutar değişmiyor; birim yanıltıcı ✅ canlı doğrulandı
- **Dosya:** `src/lib/services/providerService.ts:171-190` (`patchMyProfile`), `src/lib/services/providerService.ts:352-362` (`ensureLaundryOffer`), `src/lib/db/providerPrices.ts` (`ensureProviderPriceGrid`: ızgara 3 satırı varsa dokunmaz), `src/lib/laundryModel.ts:202-213` (`defaultSizePricesFromLegacy`: fiyat × 12), `src/components/LaundryProfile.tsx:311-331`, `src/components/laundry/onboarding/LaundryOfferSetup.tsx:56-86`
- **Kullanıcı ne görüyor:** Profilde "Yıkama + katlama ₺13/orta" yazıyor; aynı orta boy siparişin kartında `₺156` görünüyor. Fiyatı 13 → 40 yapıp kaydedince "Müşterinin göreceği profil kaydedildi" mesajı çıkıyor, ama `laundryPrices.sizes.katlama` (müşteriye gerçek fiyatı veren ızgara) aynı kalıyor: `{"kucuk":112,"orta":156,"buyuk":242…}`. Değişen tek şey müşteri listesindeki "₺40 / orta" etiketi. Etiket ile gerçek tutar artık tamamen birbirinden kopuyor.
- **Neden yanlış:** Fiyat iki yerde tutuluyor. Biri eski `price_per_kg/pricePerPiece` (etiket), öteki `provider_prices` (gerçek teklif). Kaydet yalnız ilkini güncelliyor. Onboarding'deki "Parça başı fiyatın ne?" sorusu ve "/orta" birimi de gerçek modelle (orta boy ≈ 90–420 ₺ platform aralığı) uyuşmuyor. Server zaten 1–80 sınırı koyuyor, kullanıcıyı ₺9–18 gibi gerçek dışı sayılara yönlendiriyor.
- **Düzeltme:** Veren UI'ı doğrudan boy ızgarasını düzenlesin: her açık paket için Küçük/Orta/Büyük ₺ alanları, sınırlar `PLATFORM_SIZE_PRICE`'tan (min/max etiketi göster). `patchMyProfile`/`ensureLaundryOffer` paket kaydederken `upsertProviderSizePrice` ile ızgarayı yazsın; `pricePerPiece`'ı orta boy fiyatına eşitleyin ki liste etiketi (`listPricedTag`) gerçek orta fiyatı göstersin. Metin: "Parça başı fiyatın ne?" → "Boy başına fiyatın (₺)". Zod mesajını yeni aralığa göre güncelle. Ayrıca paketler arası tutarlılık uyarısı: `yikama ≤ katlama ≤ tam` değilse kaydetmeden önce uyar.

### K3 — Yeni hizmet veren, kapasiteyi kaydetmeden görünmez; ekran bunu söylemiyor
- **Dosya:** `src/lib/services/catalogService.ts:131` (`p.capacity?.configured` filtresi), `src/components/ProviderCapacityPanel.tsx:16-31, 57-61` (`configured` okunuyor ama kullanılmıyor), `src/components/OnboardingFlow.tsx` (kapasite adımı yok)
- **Kullanıcı ne görüyor:** Jüri onboarding'de "hizmet ver"i seçip paketi ekliyor. Hizmet sekmesinde kapasite kartında "3 makine, Pzt–Cmt" gibi varsayılanlar dolu görünüyor, sanki ayar yapılmış gibi. Ama veren haritada yok, sipariş alamıyor. Üstelik K1'deki "Keşifte… işaretle" uyarısı yanlış yönlendiriyor.
- **Neden yanlış:** Sunucu `configured:false` döndürüyor, panel bunu gizliyor. Katalog ayarı yapılmamış vereni listelemiyor.
- **Düzeltme:** `fetchCapacity` `configured` alanını da dönsün. `false` ise panelin üstünde clay renkli bir uyarı göster: "Kapasiteyi kaydetmeden haritada görünmezsin." Paneli Hizmet sekmesinin en üstüne taşı ve kaydet butonunu vurgula. İsteğe bağlı: onboarding'e "Kapasite" adımı ekle (günlük makine + çalışma günleri) ve sonunda `PUT /api/providers/me/capacity` çağır.

---

## YÜKSEK

### Y1 — Kapı özeti beklenirken "Kapıda bırakıldı" düğmesi çıkıyor; basınca "Alım kodu gerekli." hatası veriyor ✅ canlı doğrulandı
- **Dosya:** `src/lib/status.ts:154` (`providerAdvanceLabel`), `src/components/laundry/provider/ProviderOrderCard.tsx:158-182`
- **Kullanıcı ne görüyor:** "Müşteri kapı özetini onaylayınca alım kodu açılır." yazısının hemen altında siyah bir "Kapıda bırakıldı" düğmesi duruyor. Basınca kırmızı "Alım kodu gerekli." çıkıyor (`card-waiting-click.png`).
- **Neden yanlış:** `accepted && pickupConfirmed && !priceChangePending` dalı, özet onaylanmamışken de etiket döndürüyor. Sunucu ise `dropped_off` için kod istiyor.
- **Düzeltme:** `providerAdvanceLabel`'daki 2. dalı kaldırın (`accepted` için tek geçerli etiket `needsPickupCode` → "Alım kodu ile teslim al"). Ya da kartta `waitingSummary` true iken advance düğmesini gizleyin.

### Y2 — "Foto + boy kaydet" kutusunda fotoğraf seçici yok; foto yoksa hata çıkıyor ✅ canlı doğrulandı
- **Dosya:** `ProviderOrderCard.tsx:183-240`, `src/lib/services/pickupConfirmService.ts:45-48`
- **Kullanıcı ne görüyor:** "Kapıda doğrula" kutusunda boy çipleri ve renk grubu var, fotoğraf alanı yok. Düğmeye basınca "Kapıda en az bir fotoğraf gerekli." çıkıyor. Fotoğrafı kutunun dışındaki "İş fotoğrafı" düğmesiyle yüklemek gerektiği hiçbir yerde yazmıyor.
- **Düzeltme:** Kutunun içine `PhotoAdd label="Kapı fotoğrafı"` koyun (`uploadOrderPhoto(order.id, file, "dropoff")`), yüklenen fotoğrafı küçük önizlemeyle gösterin. Kayıt düğmesi `order.photos.some(p => p.kind === "dropoff")` olana kadar disabled olsun, yanında "Önce fotoğraf çek" ipucu dursun. Düğme metni: "Boyu kaydet ve müşteriye gönder". Bu durumdaki genel "İş fotoğrafı" düğmesini gizleyin.

### Y3 — Boy büyütülünce (fiyat onayı beklerken) veren hiçbir açıklama görmüyor; tutar onaysız değişmiş gibi görünüyor ✅ canlı doğrulandı
- **Dosya:** `ProviderOrderCard.tsx:53-70, 120-135`
- **Kullanıcı ne görüyor:** Küçük siparişi kapıda Büyük girince kart yalnız "Kabul edildi · kucuk · 4 birim · ₺335" gösteriyor. Düğme ya da bilgi yok (`card-price-pending.png`). Başlıkta hâlâ eski boy (`order.size`) var, birim ve tutar yeni.
- **Düzeltme:** `order.priceChange === "pending"` iken "Müşteri yeni boyu (Büyük, ₺335) onaylıyor. Onaylarsa alım kodu açılır, reddederse sipariş iptal olur." bilgisi gösterin. Başlıkta `order.confirmedSize ?? order.size` kullanın, eski tutarı üstü çizili verin.

### Y4 — Sipariş kartında acil, cevap süresi, alım/teslim günü ve adres bilgisi yok
- **Dosya:** `ProviderOrderCard.tsx:115-135`
- **Kullanıcı ne görüyor:** Acil sipariş (24 sa, 15 dk içinde cevap) normal siparişten ayırt edilemiyor. `respondBy` geri sayımı yok. Satırda "18 Ara · Kapı teslim · 2026-12-19 10:00–12:00" yazıyor: ilk tarih oluşturma tarihi, "Kapı teslim" etiketi ise aslında **alım** penceresinin önünde. Teslim günü (`promisedDeliveryDate`/`delivery`) hiç yok. Müşteri adı ve adres/kapı notu da yok; veren nereye gideceğini bilmiyor.
- **Düzeltme:** Pending kartta: `order.express` ise clay renkli "ACİL · 24 sa" rozeti, `respondBy` varsa "Cevap için 12 dk" sayacı. Satırları "Alım: 19 Ara Cmt 10:00–12:00" / "Teslim: 22 Ara Sal 10:00–12:00 (söz verilen: …)" diye ayırın; ISO tarihi `toLocaleDateString("tr-TR",{weekday:"short",day:"numeric",month:"short"})` ile biçimleyin. Müşteri adı/mahallesi ve (kabul sonrası) adres notu API'de yoksa `toOrder`'a veren görünümü için ekleyin; en azından "Adres: Mesajlardan" yönlendirmesi koyun.

### Y5 — Teslimden sonra kazanç paneli eski kalıyor; bekleyen kazanç süresi dolunca da kendi yenilenmiyor ✅ canlı doğrulandı
- **Dosya:** `src/components/ProviderPayoutPanel.tsx:35-43`, `ProviderDesk.tsx:58-60`
- **Kullanıcı ne görüyor:** Kod girilip sipariş "Bitti" olunca "Bekleyen" ₺140'ta kalıyor, sayfa yenilenince ₺280 oluyor. "…itibarıyla kullanılabilir" saati geçse de bakiye sayfa yenilenene kadar ₺0 görünüyor. Demo 6. adımında sunucunun elle sayfa yenilemesi gerekiyor.
- **Düzeltme:** `ProviderPayoutPanel` bir `refreshKey` prop'u ya da `onReady(reload)` callback'i alsın; `ProviderDesk.reloadAll` bunu da çağırsın. `nextReleaseAt` varsa o ana `setTimeout` kurup `load()` çağırın (+1 sn). Ayrıca `useVisiblePolling(load, 15000)` kullanın.

### Y6 — Kapasite: günlük makineyi düzenlerken acil kontenjan sessizce 0'a düşüyor ✅ canlı doğrulandı
- **Dosya:** `src/components/ProviderCapacityPanel.tsx:101-108`
- **Kullanıcı ne görüyor:** Elif "4"ü silip "5" yazınca alan "05" oluyor ve **Acil kontenjan 1 → 0** düşüyor. Kaydederse acil kapanır; demo 2. adımda Elif listeden düşer.
- **Neden yanlış:** Boş input `Number("") = 0` → `halfUnitsPerDay 0` → `expressQuota = min(quota, 0)`. Kontrollü input ham metni tutmuyor.
- **Düzeltme:** İki alan için ham metni ayrı tutun (`useState<string>`). Clamp ve dönüşümü yalnız `onBlur` ve kaydette yapın. `expressQuota`'yı makine değişince otomatik düşürmeyin; kaydette `quota > half` ise "Acil kontenjan günlük makineyi aşamaz" hatası verin.

### Y7 — Kapasite hataları İngilizce çıkıyor; aralık dışı değerler UI'da engellenmiyor ✅ canlı doğrulandı
- **Dosya:** `src/app/api/providers/me/capacity/route.ts:10-16`, `ProviderCapacityPanel.tsx:94-112`
- **Kullanıcı ne görüyor:** 0,5 makine yazıp kaydedince "Too small: expected number to be >=2", 15 makine yazınca "Too big: expected number to be <=24", tüm günler kapalıyken (API'de) "Too small: expected array to have >=1 items".
- **Düzeltme:** Zod'a Türkçe mesaj yazın: `.min(2,"Günlük kapasite en az 1 makine.")`, `.max(24,"Günlük kapasite en fazla 12 makine.")`, `workingDays.min(1,"En az bir çalışma günü seç.")`, `maxUnitsPerOrder` için de aynısı. UI'da kaydetmeden önce aralığı denetleyip alanın altında hata gösterin.

### Y8 — Acil kontenjan = günlük makine yapılınca tüm normal pencereler kapanıyor, uyarı yok ✅ canlı doğrulandı
- **Dosya:** `ProviderCapacityPanel.tsx:130-153`, `src/lib/services/calendarService.ts:35-36`
- **Kullanıcı ne görüyor:** 1 makine/gün + 1 makine acil kaydedilince müşteri takviminde 7 günün tüm pencereleri seçilemez oluyor; veren bunun nedenini bilmiyor.
- **Düzeltme:** Panelde canlı özet: "Normal siparişlere kalan: X makine/gün". 0 olursa clay renkli uyarı: "Normal sipariş alamazsın." Ya da `expressQuota ≤ halfUnitsPerDay − 1` kuralı koyun (UI + `assertExpressQuota`).

### Y9 — Kodsuz teslim talebini çözecek arayüz yok; sipariş "Admin onayı"nda sonsuza kadar kalıyor
- **Dosya:** `ProviderOrderCard.tsx:319-358`, `src/lib/services/deliveryOverrideService.ts:51-69` (yalnız API: `POST /api/orders/[id]/delivery-override/resolve`, `assertSuperAdmin`), `src/components/AdminDesk.tsx` (ilgili ekran yok)
- **Kullanıcı ne görüyor:** Veren onay sormayan "Kodsuz teslim bildir (admin onayı)" düğmesine basınca sipariş `admin_pending` oluyor: "Kodsuz teslim inceleniyor; müşteri itiraz süresi açık." Ama ne Hizmet Admini (`service_admin`; yetkisi de yok) ne `super_admin` bu talebi görebiliyor ya da onaylayabiliyor. 24 saatlik itiraz süresi dolunca da otomatik tamamlanmıyor; ödeme ve kazanç asılı kalıyor.
- **Düzeltme:** (a) `AdminDesk`'e `super_admin` için "Kodsuz teslim talepleri" bölümü ekleyin: liste + fotoğraf + gerekçe + Onayla/Reddet + zorunlu neden. (b) `service_admin`'e "yalnız süper admin onaylar" notu gösterin. (c) Veren düğmesi `window.confirm` ya da iki adımlı onay kullansın: "Kodsuz teslim bildirimi admin incelemesine gider, ödeme bekler. Emin misin?" (d) İsteğe bağlı: `expireStaleRequests` içinde `dispute_window_end` geçmiş ve itiraz yoksa `completeOrderOverride` çalışsın.

---

## ORTA

### O1 — Askıya alınan veren bundan habersiz; yanlış uyarı görüyor ✅ canlı doğrulandı
- **Dosya:** `ProviderDesk.tsx:171-176`, `catalogService.ts:131`
- **Kullanıcı ne görüyor:** Admin Elif'i askıya alınca Elif'in masasında yalnız K1'deki "Keşifte… işaretle" metni var (`elif-suspended.png`). Askı ya da neden bilgisi yok.
- **Düzeltme:** `/api/providers/me/profile` `suspended`, `suspendedReason`, `suspendedAt` alanlarını dönsün. `ProviderDesk` en üstte "Hesabın askıda: {neden}. Yeni sipariş alamazsın; açık işlerin devam eder." bandı göstersin.

### O2 — Reddet (Red) için onay ve gerekçe yok
- **Dosya:** `ProviderOrderCard.tsx:148-155`
- **Neden yanlış:** Yıkıcı ve geri alınamaz bir işlem tek dokunuşla yapılıyor (müşterinin rezervi bırakılıyor). "Red" de kısa ve kaba duruyor.
- **Düzeltme:** Metni "Reddet" yapın; ikinci dokunuşta "Emin misin? Müşteriye bildirilir." onayı isteyin.

### O3 — Teslim formunda fotoğrafsız "Doğrula · tahsil et" aktif; iki ayrı foto düğmesi kafa karıştırıyor ✅ canlı doğrulandı
- **Dosya:** `ProviderOrderCard.tsx:249-318`
- **Kullanıcı ne görüyor:** `ready` durumunda hem "İş fotoğrafı" hem "Teslim fotoğrafı" var. "İş fotoğrafı" ile yüklenen kare teslim için sayılmıyor ("Teslim için en az bir teslim fotoğrafı gerekli."). Kod düğmesi fotoğraf yokken de aktif. Sayfa yenilenince `deliveryPhotoId` state'i sıfırlanıyor; fotoğraf yüklenmiş olsa bile "Kodsuz teslim bildir" disabled kalıyor. Yükleme sırasında iki düğme birlikte "Yükleniyor…" gösteriyor (ortak `busy`).
- **Düzeltme:** `ready` iken genel "İş fotoğrafı"nı gizleyin. `hasDeliveryPhoto = order.photos.some(p => p.kind === "delivery")` hesaplayın; kod düğmesi ve override `!hasDeliveryPhoto` iken disabled olsun. Override için `deliveryPhotoId ?? son delivery foto id` kullanın. "✓ Teslim fotoğrafı yüklendi" göstergesi ekleyin.

### O4 — Durum etiketleri veren açısından yanlış ya da belirsiz
- **Dosya:** `src/lib/status.ts:65-76, 153-157`
- **Kullanıcı ne görüyor:** Veren çamaşırı kapıdan aldıktan sonra rozette "Kapıda bırakıldı" (`dropped_off`) yazıyor, sanki iş kapıya bırakılmış gibi. Müşteri takibinde `accepted` için trackLabel "Teslim alındı" (henüz alınmadı). "Kabul" sonrasında sıradaki adım ipucu yok.
- **Düzeltme:** `dropped_off.label` → "Teslim alındı" (veren) / "Çamaşırın alındı" (müşteri); `accepted.trackLabel` → "Kabul edildi, alım bekleniyor". Her açık kartta tek satırlık bir "Sıradaki adım" ipucu: accepted → "Alım saatinde kapıya git, fotoğraf çek, boyu doğrula"; özet bekleniyor → "Müşteri onayı bekleniyor"; dropped_off → "Yıkamaya başlayınca bas"; ready → "Teslimde foto + kod".

### O5 — Kart başlığında iç terimler ve ham değerler ✅ canlı doğrulandı
- **Dosya:** `ProviderOrderCard.tsx:120-135`
- **Kullanıcı ne görüyor:** `KL-YY3C · · orta · 2 birim · Yıkama + katlama`, `₺156 · eline ₺140 · tutanakta`. "orta" küçük harf enum, "2 birim" yarım-makine iç birimi, "tutanakta" ödeme durumu için yanlış bir kelime.
- **Düzeltme:** `SIZE_LABELS[confirmedSize ?? size].title` + `halfUnitsToMachines(machineUnits)` "makine"; "eline" → "Net kazancın"; `authorized` → "Ödeme bloke", `captured` → "Tahsil edildi".

### O6 — Çalışma günleri takvime yansımıyor ✅ canlı doğrulandı
- **Dosya:** `src/lib/services/calendarService.ts:53-57`
- **Kullanıcı ne görüyor:** Elif Cumartesi'yi kapatıp kaydetse de müşteri takviminde Cumartesi pencereleri seçilebilir kalıyor ("Kapasite kaydedildi. Müşteriler takvim dolulukunu görür." mesajına rağmen).
- **Düzeltme:** `buildProviderCalendar` içinde `settings && !settings.workingDays.includes(dow)` ise o günü atlayın (ya da `status:"full"` yapın).

### O7 — Alım saatleri düzenlenemiyor; varsayılan pencereler çalışma günleriyle çelişiyor
- **Dosya:** `src/lib/services/providerService.ts:303-318` (yeni verene sabit Pzt–Cum 18–20 slotu), `src/app/api/providers/me/availability` (UI yok)
- **Neden yanlış:** Kapasite panelinde Cmt varsayılan olarak açık ama yeni verenin Cumartesi slotu yok. Veren müsaitlik saatini hiçbir ekrandan değiştiremiyor; spec'teki cevap süresi de bu saatlere bağlı.
- **Düzeltme:** Kapasite panelinin altına basit bir "Alım saatleri" düzenleyicisi koyun (gün × başlangıç/bitiş; mevcut `GET/POST /api/providers/me/availability`). Ya da en azından varsayılan slotları `workingDays` ile üretin.

### O8 — Erteleme (BR-019) için arayüz yok
- **Dosya:** `src/lib/services/delayOrderService.ts`, `src/app/api/orders/[id]/delay/route.ts`; `ProviderOrderCard` içinde karşılığı yok
- **Düzeltme:** Express olmayan ve `accepted…ready` durumundaki kartta "Teslimi ertele" ikincil düğmesi: saat (24/48/72) + zorunlu gerekçe + onay. Sonrasında `delayCount > 0` ise kartta "Ertelendi (1)" rozeti.

### O9 — Kapasite paneli metinleri yanlış ve teknik
- **Dosya:** `ProviderCapacityPanel.tsx:91-95, 77`
- **Kullanıcı ne görüyor:** "Günlük yarım-makine birimi. Orta = 2, büyük = 4, 5 makine = 10 birim." ve "Günlük makine (≈ yarım-makine × 2)". İkincisi matematik olarak ters (makine = yarım-birim ÷ 2). Başarı mesajında "dolulukunu" yazım hatası var.
- **Düzeltme:** Açıklama: "Günde kaç makine yıkayabilirsin? Küçük ≈ ½, Orta ≈ 1, Büyük ≈ 2 makine." Etiket: "Günlük makine sayısı". Mesaj: "Kapasite kaydedildi. Müşteriler takvimde doluluğunu görür."

### O10 — Kapasite yüklenirken ve yükleme hatasında varsayılanlar gösteriliyor; yanlışlıkla üzerine yazılabiliyor
- **Dosya:** `ProviderCapacityPanel.tsx:47-61`
- **Neden yanlış:** `fetchCapacity` hatası yutuluyor (`.catch(() => {})`); form 3 makine / Pzt–Cmt varsayılanıyla kalıyor. Kaydet basılırsa gerçek ayar bu değerlerle değişiyor. Yükleniyor durumu da yok.
- **Düzeltme:** `loading` state + iskelet ekleyin; hata olursa mesaj gösterip kaydet düğmesini disabled yapın.

### O11 — "Acil teslim" anahtarı ile acil kontenjan iki ayrı yerde ve birbirinden habersiz
- **Dosya:** `LaundryProfile.tsx:354-365`, `ProviderCapacityPanel.tsx:130-153`
- **Neden yanlış:** Acil açık + kontenjan 0 → acil listesinde hiç çıkmaz. Kontenjan > 0 + acil kapalı → kontenjan normal kapasiteden boşuna düşer. Demo 4. adımında jüri "acili nereden açıyorum?" diye sorar.
- **Düzeltme:** İkisini tek yerde toplayın (kapasite kartında "Acil teslim sunuyorum" anahtarı + açıkken kontenjan alanı). Ayrı kalacaksa her iki kartta karşılıklı uyarı gösterin ("Acil açık ama kontenjan 0: acil listesinde görünmezsin").

### O12 — Bekleyen kazancın açılma satırı toplamı tek saate bağlıyor ✅ canlı doğrulandı
- **Dosya:** `ProviderPayoutPanel.tsx:86-95`
- **Kullanıcı ne görüyor:** "₺280, 18.12.2026 20:57 itibarıyla kullanılabilir". Oysa o saatte yalnız ilk ₺140 açılıyor. Alttaki açıklama "24 saat sonra" diyor, demo ayarında ise süre 60 sn.
- **Düzeltme:** "Sıradaki: ₺140 · 20:57" biçiminde yalnız en yakın kaydın tutarını gösterin (API `nextReleaseAmount` dönsün). Açıklamadaki süreyi sunucudan gelen `pendingWaitMs` ile yazın.

### O13 — Admin: profil seçimi değişirken eski profil görünüyor; askı düğmesi yeni seçilen verene uygulanıyor; onay yok
- **Dosya:** `src/components/AdminDesk.tsx:49-65, 67-84, 170-205`
- **Neden yanlış:** B seçildiğinde `profile` A'nınki kalıyor (`setProfile(null)` yalnız seçim kaldırılınca çalışıyor). Kart A'nın adını ve istatistiklerini gösterirken "Askıya al" B'ye işliyor. Askıya alma onaysız ve tek dokunuşla yapılıyor. Neden metni sağlayıcılar arasında taşınıyor. Profil kartı listenin altında açılıyor; mobilde görünmeden kalıyor. Mevcut askı nedeni ve tarihi (`suspendedReason/At`) hiç gösterilmiyor.
- **Düzeltme:** `useEffect([selected])` başında `setProfile(null); setReason("")`. `chosen && profile && profile.providerId === chosen.id` koşulu. Profili seçilen satırın hemen altında açın ya da `scrollIntoView`. Askı için ikinci onay: "{ad} askıya alınsın mı? Haritadan düşer, açık işleri sürer." Askıdaysa "Askıda: {neden} · {tarih}" satırı.

### O14 — Admin KPI tanımları yanlış ya da belirsiz
- **Dosya:** `src/lib/services/adminService.ts:82-92`, `src/lib/db/admin.ts:145-152, 177-184, 286-311`, `AdminDesk.tsx:117-124`
- **Kullanıcı ne görüyor:** "Teslim farkı -40.5 sa".
- **Neden yanlış:** (a) Gerçek teslim anı olarak `updated_at` kullanılıyor. Tamamlanma sonrası her güncelleme bu değeri değiştirir; doğru alan `completed_at` (0006'da var). (b) Söz, teslim gününün 12:00'si sayılıyor; teslim penceresi sonu ya da gün sonu kullanılmalı. (c) "Gecikme" de `updated_at` ve **ertelenmiş** `promised_delivery_date` ile hesaplanıyor: veren erteledikçe gecikme sayılmıyor. (d) "İptal" yalnız `cancelled`; verenin "Red"leri hiçbir KPI'da yok. (e) Komisyon/gelir `payments.updated_at` ayına, sipariş sayıları `created_at` ayına göre; aylar karışabilir.
- **Düzeltme:** `completed_at` + teslim penceresi sonu (`appointments.delivery.window_end`) ile hesaplayın. Gecikmeyi ilk söz verilen tarihe göre sayın, ya da `delay_count > 0` olanları da gecikme sayın. KPI kartına "Red" ekleyin. Etiketleri açın: "Ort. teslim sapması (+ geç / − erken)", "Müşteri iptali", "Veren reddi". Yüzde biçimi Türkçe olsun: `%17` (`pct` → `` `%${…}` ``).

### O15 — Hizmet Admini'nin Hesap ekranında müşteri/veren öğeleri çıkıyor ✅ canlı doğrulandı
- **Dosya:** `src/components/AccountScreen.tsx:236-249, 436-437`, `AppShell.tsx` (`onEditDiscovery` admin'e de geçiyor)
- **Kullanıcı ne görüyor:** 5321100099 → Hesap: "Keşif tercihleri · Rol ve konum · Düzenle", bakiye yükleme paneli ("Bakiyeyi yükle", "Sipariş ya alınır (1) ya alınmaz (0)"), "İş karesi" fotoğrafları, "Pilot hizmet veren hesabı silinmez." (`admin-hesap.png`). README "yalnız Yönetim + Hesap (çıkış)" diyor.
- **Düzeltme:** `isStaffRole` ise `WalletPanel`, keşif kartı ve iş kareleri gizlensin. Silme metni "Yönetim hesabı buradan silinmez." olsun. Ayrıca `WalletPanel`'deki "(1)/(0)" teknik ifadesini kaldırın (müşteri tarafında da görünüyor).

---

## DÜŞÜK

### D1 — Boş durum metni veren için yanlış
- `ProviderDesk.tsx:101-104`: "Henüz sipariş yok. Haritadan bir katlayan seçip sipariş bırak." (verene sipariş vermesini söylüyor; "katlayan" eski terim). Açık iş yokken yalnız "Aylar" başlığı görünüyor. → "Henüz gelen sipariş yok. Kapasiten ve profilin kayıtlıysa müşteriler seni haritada görür." Açık iş 0 ise "Şu an açık iş yok." satırı ekleyin.

### D2 — Hizmet sekmesinde öncelik sırası
- `ProviderDesk.tsx:81-93`: Çekim formu (IBAN/Papara, tutar, düğme) "Gelen siparişler"in üstünde ve ekranın yarısını kaplıyor (`elif-hizmet.png`). → Sırayı "Açık iş özeti → Gelen siparişler → Kapasite → Profil → Kazanç/çekim" yapın; çekim formunu "Para çek" açılır bölümüne alın.

### D3 — Pending ve süresi dolan demo siparişleri
- `src/lib/db/seedDemo.ts:87-89`: `demo-live-pending` 45 dk, `demo-live-express` 2 sa sonra otomatik "cevapsız" oluyor (spec acil için 15 dk diyor). Jüri sunumu `demo:reset`'ten 45 dk sonraya kalırsa 4. adımdaki "Kabul" yapılamaz. → README demo bölümüne "demo:reset'i sunumdan hemen önce çalıştır" notu ekleyin, ya da seed'de pending `respond_by`'ı +6 sa yapın.

### D4 — Demo senaryosu 4. adımı tek başına yürümüyor
- README 4. adım "Kabul / yıkama / hazır" diyor. `demo-live-pending` kabul edilince kapı fotoğrafı + boy kaydı gerekiyor, **müşteri** özet onayı verip alım kodunu iletmeden yıkamaya geçilemiyor (seed'deki "1234" kodu müşteriye gösterilmiyor, çünkü `pickup_confirmed_at` boş). → README'yi şöyle düzeltin: "Kabul (pending) · `demo-live-washing` kartında Hazır · `demo-live-ready` kartında teslim foto + 5678". Ya da seed'de `demo-live-accepted` için `pickup_confirmed_at`/`pickup_summary_approved_at` doldurun ve README'de "alım kodu 1234" yazın.

### D5 — README 5. adım ifadesi
- "Askıya al → listeden düşer" — Yönetim listesinden düşmüyor ("askıda" etiketi alıyor), **müşteri haritasından** düşüyor. → "Askıya al → müşteri haritasından düşer, Yönetim listesinde 'askıda' görünür."

### D6 — "dikkat" rozetinin nedeni belirsiz
- `AdminDesk.tsx:154-158`: Neden işaretlendiği yazmıyor. → API `attentionReasons: ["cevapsız %20", "gecikme %33"]` dönsün, rozetin altında küçük metin olarak gösterilsin.

### D7 — Fiyat girişi
- `LaundryProfile.tsx:322-327` / `LaundryOfferSetup.tsx:78-83`: Alan boşaltılınca hemen 1'e dönüyor (5 yazmak için "15" yazıp başı silmek gerekiyor); 2 hane = 99'a izin veriyor, sunucu 80'de kesiyor. (K2 ile birlikte yeniden yazılacak.) → Ham metin state'i + blur'da doğrulama.

### D8 — Kapıda ek (yorgan/battaniye) düzeltilemiyor; renk grubu "kayıt" etiketi
- `ProviderOrderCard.tsx:200-226`: `addons: order.addons` sabit gönderiliyor; spec kapıda "boy + ekler" doğrulaması diyor. "Renk grubu (kayıt)" anlaşılmıyor. → Ek adetleri için +/- ekleyin; etiketi "Renk grubu sayısı" yapın.

### D9 — Küçük metin/terim tutarsızlıkları
- `WALLET_PENDING_WAIT_MS` saniye olarak okunuyor (`src/lib/walletMethods.ts:28-35`); adı `_MS` ama değer saniye. `WALLET_PENDING_WAIT_SEC` yapın ya da yoruma ve README'ye "saniye" diye yazın.
- `OnboardingRoleCard.tsx`: seçim durumu için `aria-pressed={on}` yok.
- `AdminDesk.tsx:101-109`: Ay seçici gelecek ayları da kabul ediyor → `max={istanbulYearMonth()}`.
- "Puan 5" → "4,8 ★" biçimi; `averageRating` 0 ise "—" doğru, ama `|| "—"` 0 puanı da "—" yapar (sorun değil, bilgi).

---

## Demo adımları 4–6 doğrulaması

| Adım | Durum | Not |
|---|---|---|
| 4 — Elif Hizmet, kapasite kartı, "Acil kontenjan (makine/gün)" | ⚠️ | Kart ve alan var; Elif = 1 makine/gün acil (seed `express_quota=2` yarım birim). Ancak profil kartı görünmüyor ve yanlış uyarı çıkıyor (K1). Makine alanı düzenlenince kontenjan sıfırlanıyor (Y6). |
| 4 — Kabul / yıkama / hazır | ⚠️ | Kabul çalışıyor. Yıkama ve hazır için müşterinin özeti onaylayıp alım kodu vermesi gerekiyor; senaryo `demo-live-washing` kartıyla yapılmalı (D4). Özet beklenirken çıkan "Kapıda bırakıldı" düğmesi hata veriyor (Y1). |
| 4 — Hazır teslim kodu 5678 | ✅ | `demo-live-ready` için 5678 seed ediliyor. Önce **Teslim fotoğrafı** yüklemek şart (O3). |
| 5 — Yönetim: KPI, liste, Elif "dikkat", Geciken acil, askı aç/kapa | ✅/⚠️ | Hepsi çalışıyor (`admin-elif.png`, `admin-suspended.png`). "Teslim farkı" negatif ve anlaşılmıyor (O14). Askı onaysız (O13). Elif askıdan habersiz (O1). |
| 6 — Yeni sipariş → teslim → bekleyen → bakiye | ⚠️ | Akış uçtan uca çalıştı (₺156 → net ₺140 bekleyen → 60 sn sonra bakiye). Ama panel kendini yenilemiyor; sayfa yenilemeden bakiye görünmüyor (Y5). |

## Ekran görüntüleri
`/tmp/claude-0/s/732867957861/scratchpad/audit/shots-provider/`: `elif-hizmet.png`, `card-accepted.png`, `card-waiting-summary.png`, `card-waiting-click.png`, `card-price-pending.png`, `card-ready.png`, `after-deliver.png`, `capacity.png`, `admin-1.png`, `admin-elif.png`, `admin-suspended.png`, `admin-hesap.png`, `elif-suspended.png`.
