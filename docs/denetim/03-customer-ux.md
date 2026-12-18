# 03 — Müşteri deneyimi (UI) denetimi

Kapsam: giriş → keşif (onboarding) → harita/liste → hizmet veren kartı → sipariş (checkout) → sipariş takibi → mesaj → hesap/cüzdan → bildirimler.
Yöntem: kod okuma ve API rotalarıyla karşılaştırma. Ayrıca repo'nun scratch kopyasında (`demo:reset` + `next dev`, 390×844 mobil Playwright) uçtan uca test yapıldı. Test saati 18 Ara 2026, İstanbul 23:51. Repo dosyalarına dokunulmadı; repodaki `data/komsudan.db` değişmedi. Ekran görüntüleri: `/tmp/claude-0/s/732867957861/scratchpad/audit/shots-customer/`.

Özet: **5 Kritik, 14 Yüksek, 16 Orta, 10 Düşük**.

---

## KRİTİK

### K1. Listede ve hizmet veren kartında gösterilen fiyat, gerçek fiyatın yaklaşık 1/12'si
- **Dosya:** `src/lib/laundry/customerUi.ts:27-41` (`listPrice`, `listPricedTag`), `src/components/laundry/customer/CustomerNearbyList.tsx:138`, `src/components/laundry/customer/CustomerProviderSheet.tsx:231`, `src/lib/laundry/nearbySort.ts:219-227`
- **Kullanıcının gördüğü:** Listede "Elif Y. … ₺18 / orta". Kartta "Yıkama + ütü + katlama ₺18/orta". Boy seçiminde (Orta) alt toplam **₺216** çıkıyor. Testte birebir doğrulandı (seed: Elif tam/orta = 216 ₺).
- **Neden yanlış:** `pricePerPiece`, `service_packages.price_per_kg` alanından gelen eski "parça fiyatı". Gerçek fiyat `provider_prices` tablosunda (`p.laundryPrices.sizes[pkg].orta`) duruyor; sunucu da onu kullanıyor (`defaultSizePricesFromLegacy`: ×12). "Fiyat azdan çoğa" sıralaması da yanlış alana göre yapılıyor. Jüri demonun 2. adımında karttaki ₺18 ile ödeme ekranındaki ₺216'yı yan yana görür.
- **Düzeltme:** `listPrice(p)` şöyle olsun: `p.laundryPrices?.sizes.tam?.orta ?? min(Object.values(p.laundryPrices.sizes).map(s => s.orta))`. CustomerProviderSheet'te paket satırında `tl(p.laundryPrices?.sizes[pack.id]?.orta)` gösterilsin ve "/orta boy" yazsın. Müşteri UI'ında `pricePerPiece` hiç kullanılmasın.

### K2. Teslim takvimi geçersiz günleri sunuyor; sipariş ancak gönderildikten sonra hata veriyor
- **Dosya:** `src/components/CustomerApp.tsx:484-488` (`minDeliveryDate = pickup.date`), `src/components/laundry/customer/CustomerCheckoutSheet.tsx:187-195`, sunucu tarafı `src/lib/services/orderService.ts:239-241`
- **Kullanıcının gördüğü:** Alım 19 Ara seçildikten sonra teslim için 19 Ara'dan itibaren bütün pencereler seçilebiliyor. 19 Ara teslim seçilip "Siparişi bırak"a basılınca şu hata çıkıyor: **"Teslim penceresi işlem süresinden önce olamaz."** Hangi günün geçerli olduğunu kullanıcı tahmin etmek zorunda (testte doğrulandı).
- **Neden yanlış:** Ürün dokümanı (BR-017/BR-032): teslim **gününü sistem hesaplar**, müşteri yalnız saat penceresini seçer. Sunucu `planOrder → plan.deliveryDate` (48/72 sa, yorgan +24, büyük siparişin güne yayılması) değerini zorunlu tutuyor ama UI bu tarihi bilmiyor. Takvim 7 gün olduğundan, örneğin ütülü + yorganlı ve geç alımlı siparişte geçerli gün hiç listelenmiyor ve boş başlık kalıyor.
- **Düzeltme:** Takvim API'sine (`/api/providers/[id]/calendar`) `pickupDate, windowStart, packageId, size, addons, express` parametreleri eklensin. Sunucu `scheduleLine + planOrder` ile `deliveryDate` döndürsün. UI teslim adımında "Teslim günü: 22 Ara Salı (sistem hesapladı)" yazsın ve yalnız o günün (veya o günden sonraki ilk çalışma gününün) pencerelerini göstersin. Gün 7 günlük takvimin dışına düşüyorsa takvim o günü kapsayacak şekilde genişletilsin. Express için mevcut `expressDeliveryDate` kalabilir.

### K3. Yeni sipariş verildikten sonra o sipariş değil eski "Hazır" sipariş açılıyor; seçilen sipariş her 12 sn'de geri atlıyor
- **Dosya:** `src/components/CustomerApp.tsx:152-171` (orders pane effect), `:241-243`, `src/lib/api.ts:52-72` (12 sn polling)
- **Kullanıcının gördüğü:** (a) Sipariş verildikten sonra Sipariş sekmesi açılıyor ama ekranda yeni sipariş (KL-D827) yerine **KL-EADY / teslim kodu 5678** görünüyor. Kullanıcı siparişinin oluşup oluşmadığını anlamıyor. (b) Çiplerden başka bir sipariş seçildiğinde (ör. KL-RESS) en geç 12 sn sonra ekran yeniden KL-EADY'ye dönüyor. İkisi de testte doğrulandı.
- **Neden yanlış:** Effect `[pane, myOrders]` bağımlılığıyla çalışıyor. `useOrders` her poll'da yeni bir dizi set ediyor, effect her seferinde `setActiveId(prefer.id)` yapıyor. `place()` içindeki `setActiveId(order.id)` da `onPlacedOrder → go("siparis")` sonrası bu effect tarafından eziliyor.
- **Düzeltme:** Effect yalnız `activeId` boşsa veya listede yoksa varsayılanı seçsin: `if (activeId && myOrders.some(o => o.id === activeId)) { setSheet("track"); return; }`. Bağımlılık `[pane]` + `myOrders.length` yapılsın ya da bir `userPicked` ref'i tutulsun. `place()` içinde `onPlacedOrder` çağrılmadan önce bir `pendingFocusId` ref'i set edilsin ve effect önce ona baksın.

### K4. Acil teslim akşam saatlerinde çıkmaza giriyor (demonun 2. adımı)
- **Dosya:** `src/lib/laundry/customerUi.ts:90-94` (`canListForExpress`), `src/components/AppointmentCalendar.tsx:280-289`, `src/lib/services/capacityService.ts:216-220`
- **Kullanıcının gördüğü:** Saat 23:51'de "Acil teslim" açıldığında Elif listede kalıyor. Sipariş ekranında alım takvimi yalnız bugünün geçmiş (hepsi pasif, soluk) pencerelerini gösteriyor. Hiçbir açıklama yok ve devam etmek mümkün değil (`10-express-checkout.png`).
- **Neden yanlış:** Liste filtresi yalnız kotaya bakıyor; bugün başlangıcına ≥1 saat kalmış bir alım penceresinin kalıp kalmadığını kontrol etmiyor. Sunucu `EXPRESS_NOT_TODAY` / `EXPRESS_LEAD_TIME` ile zaten reddedecek.
- **Düzeltme:** `capacitySummary`'ye `expressPickupOpenToday: boolean` eklensin (bugün `start >= now+1h` olan bir slot var mı) ve `canListForExpress` bunu şart koşsun. Takvimde `days.length===0` veya hiç seçilebilir pencere yoksa şu mesaj gösterilsin: "Bugün acil alım için uygun pencere kalmadı. Acil teslim yarın 08:00'den itibaren seçilebilir."

### K5. Demo verisi saate bağlı: akşam yapılan demoda ilk ekranda "iptal" bildirimi çıkıyor ve acil sipariş düşüyor
- **Dosya:** `src/lib/db/seedDemo.ts:211-220` (`demo-live-express`), `src/lib/services/notificationService.ts:171-181`
- **Kullanıcının gördüğü:** Giriş yapılır yapılmaz üstte şu toast beliriyor: **"Yanıt gelmedi — Sağlayıcı süresinde yanıt vermedi; sipariş iptal edildi."** Seed'deki acil sipariş (KL-RESS) lazy expiry ile anında `rejected` oluyor (`04-home.png`).
- **Neden yanlış:** Seed'deki acil siparişin alım penceresi sabit bir saat olarak yazılmış. "Alım penceresine 1 saat kala kabul yoksa otomatik red" kuralı akşam demosunda tetikleniyor. Jüri ilk ekranda bir hata/iptal mesajı görüyor.
- **Düzeltme:** `seedDemo` acil siparişin alım penceresini `now`'a göre hesaplasın (bugün açık olan ilk pencere, yoksa siparişi hiç seed etmesin). README'ye "Demo 08:00–17:00 arası yapılmalı (acil = bugün alım)" notu eklensin. Bildirim metnindeki "Sağlayıcı" kelimesi "Hizmet veren" olsun (bkz. O1).

---

## YÜKSEK

### Y1. "İtiraz edebilirsin" yazıyor ama itiraz düğmesi yok
- **Dosya:** `src/components/laundry/customer/CustomerOrderTrack.tsx:168-176`; API `src/app/api/orders/[id]/disputes/route.ts` var ama `src/lib/api.ts` içinde istemci fonksiyonu yok
- **Kullanıcının gördüğü:** Kodsuz teslim kartında "… tarihine kadar itiraz edebilirsin" yazıyor, ama yapılabilecek hiçbir şey yok.
- **Neden yanlış:** Doküman §5 24 saat itiraz hakkı tanıyor. Arayüzdeki tek yol çıkmaz sokak.
- **Düzeltme:** `postDispute(orderId, reason)` eklensin. Kartta `adminHold && now < disputeWindowEnd` iken "İtiraz et" düğmesi olsun; kısa gerekçe alanı ve başarı/hata mesajı gösterilsin.

### Y2. Sipariş takibinde alım/teslim günü ve saati hiç görünmüyor
- **Dosya:** `src/components/laundry/customer/CustomerOrderTrack.tsx:51-58`
- **Kullanıcının gördüğü:** Takip ekranında yalnız kod, hizmet veren, boy ve tutar var. Ne zaman alınacağı, ne zaman teslim edileceği, acil olup olmadığı ve ileri alındıysa yeni tarih görünmüyor.
- **Neden yanlış:** `order.pickup`, `order.delivery`, `promisedDeliveryDate`, `estimatedDeliveryDate`, `express` ve `delayCount` alanları API'de mevcut. Kapıda bekleyecek müşteri için en önemli bilgi bu.
- **Düzeltme:** Başlığın altına iki satır eklensin: "Alım: 19 Ara Cmt 10:00–12:00" ve "Teslim: 22 Ara Sal 10:00–12:00 (kesin/tahmini)". Acil siparişte "Acil · 24 sa" rozeti, `delayCount>0` ise "Teslim ileri alındı: yeni tarih …" uyarısı gösterilsin.

### Y3. Durum adları yanlış ve çelişkili ("Teslim alındı", "Kapıda bırakıldı")
- **Dosya:** `src/lib/status.ts:65-76`, `:233-239`; `src/lib/noticeCopy.ts:53-57`
- **Kullanıcının gördüğü:** Sipariş yalnız **kabul edildiğinde** takip çubuğu "**Teslim alındı**" diyor ve alt metin de "Teslim alındı" (KL-PTED'de doğrulandı), oysa çamaşır henüz kapıdan alınmadı. `dropped_off` rozeti "Kapıda bırakıldı" diyor; bu, "kapıya bırakma yok" kuralıyla çelişiyor. "Teslim" kelimesi hem alım hem teslim için kullanılıyor. Kabul bildirimi "alındı. Yıkama sırasına girdi" diyor (henüz alınmadı). Hazır bildirimi "katlanmış" diyor (Sadece yıkama paketinde katlama yok).
- **Düzeltme:** `accepted` → label "Kabul edildi", trackLabel "Kabul edildi · alım bekleniyor". `dropped_off` → label/trackLabel "Kapıdan alındı". `trackSteps`'e `dropped_off` adımı eklensin (`trackHighlightStatus` artık onu `accepted`'a eşlemesin). Bildirimler: accepted → "{KL} kabul edildi. Alım: {pencere}". ready → "{KL} teslime hazır" (pakete göre "katlanmış"/"ütülü" yalnız ilgili pakette).

### Y4. Takip ekranındaki işlem hataları kullanıcıya hiç gösterilmiyor
- **Dosya:** `src/components/laundry/customer/CustomerOrderTrack.tsx:44` (`err`), `:76-79`, `:97-99`, `:136-138`, `:260-262`. `err` yalnız `ReviewComposer`'a (completed) geçiriliyor.
- **Kullanıcının gördüğü:** İptal, "Özeti onayla" veya fiyat farkını onaylama başarısız olursa (ör. 402 bakiye yetersiz, 409 durum değişti) düğme yeniden aktifleşiyor ama hiçbir mesaj çıkmıyor.
- **Düzeltme:** Bileşende eylem düğmelerinin altında `{err && <p role="alert" className="text-[var(--clay)]">{err}</p>}` render edilsin. Fiyat farkında 402 dönerse "Bakiye yükle" bağlantısı gösterilsin.

### Y5. Reddedilen veya süresi dolan sipariş "iptal edildi" olarak gösteriliyor; alternatif önerilmiyor
- **Dosya:** `src/components/laundry/customer/CustomerOrderTrack.tsx:110-115`; `src/lib/status.ts:107-111`
- **Kullanıcının gördüğü:** Hizmet veren cevap vermediğinde veya reddettiğinde de "Sipariş iptal edildi" yazıyor. Takip çubuğu "İptal" gösteriyor. Sonraki adım yok.
- **Neden yanlış:** Doküman §4: süre dolunca "müşteriye aynı tarih için diğer uygun hizmet verenler önerilir". Bildirimde "N komşu daha müsait" deniyor ama ekranda yok.
- **Düzeltme:** `status==="rejected"` için `cancelReason==="EXPIRED"` ise "Hizmet veren süresinde yanıt vermedi", değilse "Hizmet veren kabul etmedi" yazılsın. Altına "Başka hizmet veren seç" düğmesi konsun (`onBackToMap` + aynı paket/boy ön seçili).

### Y6. Sipariş çipleri ayırt edilemiyor
- **Dosya:** `src/components/CustomerApp.tsx:503-520`
- **Kullanıcının gördüğü:** Çipler "Bekliyor, Bekliyor, Kabul edildi, Yıkanıyor, Hazır, Reddedildi, Bitti · yorum, Reddedildi, Bitti · yorum" şeklinde. Aynı etiketli çiplerin hangi siparişe ait olduğu belli değil. "· yorum" ifadesi anlaşılmıyor.
- **Düzeltme:** Çip metni `{publicCode} · {statusLabel}` olsun (ör. "KL-D827 · Bekliyor"). Aktifler önde, kapanmışlar sonda sıralansın. "· yorum" yerine "Yorum bekliyor" yazılsın.

### Y7. Kullanıcıya geliştirici jargonu gösteriliyor: "Ödeme 1 · alınır / 0 · alınmaz"
- **Dosya:** `src/components/laundry/customer/CustomerCheckoutSheet.tsx:217-219`, `src/components/WalletPanel.tsx:95-97`
- **Kullanıcının gördüğü:** "2 makine birimi. Bakiye ₺2.540. Ödeme 1 · alınır." ve cüzdanda "Sipariş ya alınır (1) ya alınmaz (0)."
- **Düzeltme:** Ödeme ekranında: "Bakiyen ₺2.540 · Bu sipariş için ₺216 ayrılacak; teslim kodunda ödenir." Cüzdanda: "Sipariş verince tutar bakiyende ayrılır (Rezerv). Teslimde ödenir, iptalde geri döner."

### Y8. "Siparişi bırak" düğmesi sipariş geçersizken de aktif; bakiye uyarısı yanlış zamanda "Sipariş alınmadı" diyor
- **Dosya:** `src/components/laundry/customer/CustomerCheckoutSheet.tsx:143-145`, `:204-207`, `:222-229`; `src/lib/walletMethods.ts:13-14`; `src/lib/laundry/customerUi.ts:129-131` (`checkoutMeta` her zaman true)
- **Kullanıcının gördüğü:** Pencere seçilmemişken, tek sipariş limiti aşılmışken ya da bakiye yetersizken düğme turuncu ve aktif. Bakiye yetersizse kullanıcı daha düğmeye basmadan "Bakiye yetersiz. **Sipariş alınmadı.**" yazısı çıkıyor. Ayrıca `payGate===0` iken diğer hatalar gizleniyor (satır 207). Bakiye yüklemeye doğrudan geçiş yok.
- **Düzeltme:** `disabled={placing || !pickup || !delivery || payGate===0 || !!placeBlockReason(...)}`. Düğme metni nedeni söylesin ("Alım penceresi seç", "Teslim penceresi seç", "Bakiye yetersiz"). Bakiye eksikse "₺X eksik · Bakiye yükle" düğmesi Hesap sekmesine (cüzdana) götürsün; checkout state'i korunuyor (CustomerApp mount kalıyor). `checkoutMeta` ve "İnceleme sonrası" kalıntıları kaldırılsın.

### Y9. Mesajlar: başlıkta ham paket kodu görünüyor, sohbet ekranı eksik
- **Dosya:** `src/lib/services/messageService.ts:126` → `src/components/MessagesScreen.tsx:50,85`; `src/components/OrderThread.tsx:188-230`
- **Kullanıcının gördüğü:** Konuşma listesinde "Elif Y. · **Sipariş · tam** / **Sipariş · katlama**" × 9 satır, hepsi aynı görünüyor. Sohbet açılınca boş ekranda yalnız "Gönder" düğmesi var. Mesajlarda saat ve gönderen bilgisi yok. Liste en alta kaymıyor. "Kaldır" onay sormadan siliyor. "Bildir" `window.prompt` kullanıyor ve başarı mesajı göstermiyor. Alt başlık "Siparişlerin konuşmaları burada. Kartların içinde değil." cümlesi geliştirici notu gibi duruyor.
- **Düzeltme:** Başlık `${public_code} · ${LAUNDRY_PACKAGES.find(id).title}` olsun. Boş sohbette "Henüz mesaj yok. Alım saati veya kapı tarifi için yaz." gösterilsin. Her balonda `HH:mm` olsun. Yeni mesajda `scrollTop = scrollHeight` yapılsın. "Kaldır" için `confirm` istensin. Bildirince "Bildirildi" mesajı gösterilsin. Alt başlık "Sipariş başına bir konuşma." olsun.

### Y10. Saf müşteri "Hizmet" sekmesinde hizmet veren masasını (para çekme, kapasite formu) görüyor
- **Dosya:** `src/components/AppShell.tsx:212-222`; `src/components/ProviderDesk.tsx:103,173`
- **Kullanıcının gördüğü:** Demo müşteri "Hizmet" sekmesinde "Açık iş 0", **"Tümünü çek · Çek ₺2.324"** (yüklediği bakiyeyi çekme), makine kapasitesi formu ve "Henüz sipariş yok. Haritadan bir **katlayan** seçip sipariş bırak." görüyor. Asıl açıklama ("Hizmet kartın burada görünmüyor…") sayfanın en altında (`17-hizmet-as-customer.png`).
- **Düzeltme:** Hizmet veren profili olmayan hesaplar için ProviderDesk yerine tek bir kart gösterilsin: "Komşularına çamaşır hizmeti ver → Başla" (`onEditDiscovery`, offer işaretli). Para çekme ve kapasite panelleri yalnız profil varsa render edilsin. "katlayan" → "hizmet veren".

### Y11. Onboarding'deki fiyat alanı yanıltıcı ve etkisiz
- **Dosya:** `src/components/laundry/onboarding/LaundryOfferSetup.tsx:451-481`, `src/components/OnboardingFlow.tsx:28-32`, `src/lib/validation/provider.schema.ts:24`, `src/lib/db/providerPrices.ts:118-139`
- **Kullanıcının gördüğü:** "Parça başı fiyatın ne? … ₺/orta boy" sorusunda varsayılanlar 9/13/18 ₺ ve alan en fazla 2 hane kabul ediyor. Gerçek orta boy fiyatı bunun ×12'si olarak yazılıyor (18 → 216 ₺). Kullanıcı 85–99 girerse sondaki "Haritaya geç"te ham doğrulama hatası çıkıyor: "Parça fiyatı 1–80 ₺.". Tercihler sonradan düzenlenirse yeni fiyat yalnız eski `price_per_kg` alanına yazılıyor, gerçek fiyat ızgarası (`provider_prices`) değişmiyor.
- **Düzeltme:** Onboarding'de doğrudan **orta boy TL fiyatı** sorulsun (`PLATFORM_SIZE_PRICE[pkg].orta` aralığında, örn. 90–320, 3 hane). Değer `upsertProviderSizePrice` ile yazılsın. Ya da fiyat adımı onboarding'den kaldırılıp "Fiyatlarını Hizmet sekmesinde gir" denilsin. Etiket "Parça başı" değil "Orta boy (≈1 makine) fiyatı" olsun.

### Y12. Bildirime dokununca yanlış yere gidiliyor
- **Dosya:** `src/components/AppShell.tsx:131-140`
- **Kullanıcının gördüğü:** Mesaj bildirimi ilgili sohbeti değil konuşma listesini açıyor (`chatOrderId` set edilmiyor). Sipariş bildirimi Sipariş sekmesini açıyor ama ilgili siparişi seçmiyor (K3'teki "Hazır" sipariş açılıyor). `handoff_code` ("Teslim kodu yenilendi") ve `delivery_override` ("Kodsuz teslim") bildirimleri **Hesap**'a götürüyor. Hizmet verene giden `order_created` ve `order_respond_reminder` bildirimleri müşteri "Sipariş" sekmesine götürüyor, "Hizmet"e değil.
- **Düzeltme:** `openNotice(n)` içinde `n.orderId` kullanılsın. `order_message` → `setChatOrderId(n.orderId); go("mesaj")`. Müşteriye ait sipariş tipleri (`order_accepted|ready|completed|rejected|cancelled|expired|delayed`, `handoff_code`, `delivery_override`) → CustomerApp'e `focusOrderId` prop'u geçirilip `go("siparis")`. Hizmet verene ait tipler (`order_created`, `order_respond_reminder`) → `go("hizmet")`.

### Y13. "En erken teslim" hizmet verenin çalışmadığı bir günü gösteriyor
- **Dosya:** `src/lib/services/capacityService.ts:203-224` → `src/lib/capacity/display.ts:33`
- **Kullanıcının gördüğü:** Bütün kartlarda "En erken teslim: 20 Ara Paz" yazıyor, ama takvimde 20 Ara (Pazar) yok; o gün teslim seçilemiyor.
- **Neden yanlış:** Probe, bugünün alım pencerelerinin geçmiş olmasını ve teslim gününde çalışma saati olup olmadığını hesaba katmıyor.
- **Düzeltme:** Probe ilk **seçilebilir** alım penceresinden başlasın, `deliveryDate` slotu olan ilk güne yuvarlansın (K2'deki aynı hesap). Hesaplanamıyorsa satır hiç gösterilmesin.

### Y14. Gecikme bildirimi "ücretsiz iptal edebilirsin" diyor ama iptal mümkün değil
- **Dosya:** `src/lib/services/notificationService.ts:189-191`; `src/lib/status.ts:221-223` (`canCancel` yalnız pending); `src/lib/services/orderService.ts:604-608`; `CustomerOrderTrack.tsx:246`
- **Kullanıcının gördüğü:** "Teslim tarihi güncellendi … İstersen ücretsiz iptal edebilirsin." bildirimi geliyor, ama siparişte iptal düğmesi yok; API de 409 "Bu aşamada iptal yok." döndürüyor.
- **Neden yanlış:** BR-019: hizmet veren tarihi ileri alırsa müşteri ücretsiz iptal edebilir.
- **Düzeltme:** `canCancel(status, delayCount)` → `status==="pending" || (delayCount>0 && status==="accepted")` (çamaşır henüz kapıdan alınmamışken). Hem sunucu hem UI bu fonksiyonu kullansın. İptal düğmesi metni "Ücretsiz iptal (tarih değişti)" olsun.

---

## ORTA

### O1. Terim karmaşası (hizmet veren / komşu / sağlayıcı / katlayan / kişi; tutanak / rezerv / ön otorizasyon)
- **Dosya:** `notificationService.ts:180` ("Sağlayıcı"), `ProviderDesk.tsx:103` ("katlayan"), `CustomerApp.tsx:367` ("kişi"), `customerUi.ts:97` ("Bu komşu"), `CustomerOrderTrack.tsx:182,234` ("tutanak"), `:252` ve `noticeCopy.ts:64-65` ("Ön otorizasyon"), `WalletPanel.tsx:80` ("Rezerv")
- **Neden yanlış:** "Tutanak" Türkçede "resmi kayıt/zabıt" demek; para blokesi anlamına gelmiyor. Aynı kavram için üç farklı kelime kullanılıyor.
- **Düzeltme:** Rol için tek terim seçilsin: "hizmet veren" (resmi), "komşu" yalnız pazarlama metinlerinde. Para için tek terim: "ayrılan tutar (rezerv)". "tutanak" ve "ön otorizasyon" kelimelerinin hepsi değiştirilsin.

### O2. "Cift" yazım hatası ve ham ek kodları
- **Dosya:** `CustomerCheckoutSheet.tsx:112,118` (`capitalize` + `kind`/`variant` id'leri)
- **Kullanıcının gördüğü:** "Yorgan: Tek / **Cift**", "Battaniye". Ayrıca `capitalize`, Türkçe i/İ dönüşümünü yanlış yapabilir.
- **Düzeltme:** Etiket haritası: `{tek:"Tek kişilik", cift:"Çift kişilik"}`, `{yorgan:"Yorgan", battaniye:"Battaniye"}`. `capitalize` kaldırılsın.

### O3. "Makine birimi" çelişkili gösteriliyor
- **Dosya:** `CustomerCheckoutSheet.tsx:108,216`; `noticeCopy.ts:24`
- **Kullanıcının gördüğü:** "Orta ≈ 1 makine" seçilince altta "**2 makine birimi**" yazıyor. "Her ek 2 makine birimi" deniyor, oysa doküman "her adet ≈1 makine" diyor.
- **Düzeltme:** Kullanıcıya her yerde `halfUnitsToMachines(units)` gösterilsin: "≈1 makine", "her ek ≈1 makine". Yarım-makine birimi yalnız iç kullanımda kalsın.

### O4. Ödeme ekranında fiyat dökümü yok, ek fiyatları gizli
- **Dosya:** `CustomerCheckoutSheet.tsx:107-142, 209-221`
- **Kullanıcının gördüğü:** Yorgan eklendiğinde toplam artıyor ama ekin fiyatı hiçbir yerde yazmıyor. Acilde +%40'ın kaç TL olduğu belli değil.
- **Düzeltme:** Ek satırlarında birim fiyat (`p.laundryPrices.addons[key]`) gösterilsin. Toplamın üstüne kısa döküm eklensin: "Orta boy ₺216 · Yorgan (tek) ₺95 · Acil +₺86 = ₺397". Boy kartlarında da fiyat yazsın.

### O5. Sipariş ekranındaki "Acil teslim" düğmesi uygun olmayan hizmet verende kullanıcıyı sessizce listeye atıyor
- **Dosya:** `CustomerApp.tsx:464-473`; `CustomerCheckoutSheet.tsx:146-154`
- **Kullanıcının gördüğü:** Acil desteği/kotası olmayan bir hizmet verende "Acil teslim"e basınca boy, ek ve not seçimleri kayboluyor ve liste açılıyor. Neden olduğu söylenmiyor. `p.express` false olsa bile düğme görünüyor.
- **Düzeltme:** `!canListForExpress(p, units)` ise düğme pasif olsun ve yanında gerekçe yazsın ("Bu hizmet verenin bugün acil kontenjanı yok"). Atma davranışı kaldırılsın.

### O6. Boş durum ve hata durumu ekranları eksik
- **Dosya:** `CustomerNearbyList.tsx:85-145` (filtre sonucu 0 → boş liste); `AppointmentCalendar.tsx:263-289` (fetch hatası veya gün yok → yalnız başlık); `OrderThread.tsx:188`; `api.ts:41-45` (`useCatalog` try/catch yok → ilk istek düşerse iskelet sonsuza kadar kalıyor)
- **Düzeltme:** Liste için "Bu filtrelerle uygun hizmet veren yok. [Filtreleri kaldır]". Takvim için "Takvim yüklenemedi [Tekrar dene]" / "Bu hafta uygun pencere yok". `useCatalog` içine try/catch ve `err` state'i eklensin.

### O7. Hizmet veren kartı açıkken "Kurutucu var" filtresi açılırsa ekran boş kalıyor
- **Dosya:** `CustomerApp.tsx:305-315`, `:443-500`
- **Kullanıcının gördüğü:** Seçili hizmet verende kurutucu yoksa filtre açılınca `selected` undefined oluyor. Sheet `provider/checkout` durumunda kalıyor ve içi boş görünüyor; ekranda yalnız tutamaç kalıyor.
- **Düzeltme:** `selected` için `providers` listesi kullanılsın (filtre yalnız listeyi etkilesin). Ya da acil düğmesindeki gibi seçim temizlenip `setSheet("list")` yapılsın. Filtre çipleri provider/checkout sheet'i açıkken gizlensin.

### O8. Eski hata mesajı başka hizmet verende de görünüyor
- **Dosya:** `CustomerApp.tsx:88, 449-453, 497`
- **Düzeltme:** `openProvider`, `onBack` ve pencere değişiminde `setErr("")` çağrılsın.

### O9. Teslim penceresi, yıkama kapasitesi dolu diye kapatılıyor
- **Dosya:** `src/lib/services/calendarService.ts:41-89`, `orderService.ts:234-235`
- **Neden yanlış:** Teslim makine kapasitesi harcamaz. Kapasitesi "dolu" olan günde teslim penceresi seçilemiyor, sunucu da reddediyor.
- **Düzeltme:** Teslim için ayrı bir kontrol eklensin (`assertDeliveryWindow`): yalnız çalışma slotu ve süre kontrolü yapılsın, `status` hep `ok` olsun.

### O10. Kapıda fiyat değişince eski ve yeni tutar karşılaştırılmıyor
- **Dosya:** `CustomerOrderTrack.tsx:60-109`
- **Kullanıcının gördüğü:** "Güncel tutar ₺X. Onaylamazsan sipariş iptal olur." yazıyor; hangi boyun/ekin değiştiği ve eski tutar görünmüyor.
- **Düzeltme:** "Sipariş: Orta (₺216) → Kapıda: Büyük (₺335). Fark +₺119." gösterilsin. Kapıda belirlenen boy için `order.confirmedSize` kullanılsın. Reddetme butonunun metni "Reddet (ücretsiz iptal)" olsun.

### O11. Keşif/onboarding düzenlerken geri dönüş yok; "Şimdi değil" tercihleri kaydedip kapatıyor
- **Dosya:** `OnboardingFlow.tsx:94-105, 130-147, 302-314`; `AppShell.tsx:152-166`
- **Kullanıcının gördüğü:** Haritadaki "← Hizmet al / ver" bağlantısı tam ekran onboarding'i açıyor; "Vazgeç/Geri" yok. "Şimdi değil" tercihleri (değişmiş niyetle) kaydedip kapatıyor. Adımlar arasında geri dönülemiyor. Yalnız hizmet vermek isteyen biri için son düğme "Haritaya geç" diyor (aslında Hizmet sekmesine gidiyor). "Konumumu kullan" GPS nereyi gösterirse göstersin mahalleyi "Çukurambar" yapıyor.
- **Düzeltme:** AppShell'den `onCancel` prop'u verilsin; edit modunda "Vazgeç" hiçbir şey kaydetmeden kapatsın. Adımlara "← Geri" eklensin. Son düğme metni niyete göre değişsin ("Hizmet masasına geç"). GPS seçildiğinde mahalle "Konumum" diye etiketlensin.

### O12. Cüzdan hareketlerinde tarih ve sipariş bilgisi yok; demo verisinde cüzdan ile siparişler tutarsız
- **Dosya:** `WalletPanel.tsx:152-163`; `src/lib/db/seedDemo.ts`
- **Kullanıcının gördüğü:** Hareketler "Sipariş −₺216 / Yükleme +₺2.500 / Acil iade +₺40" şeklinde; tarih ve sipariş kodu yok. Seed'deki açık siparişler "Bakiyede ₺180 tutanak" diyor ama cüzdandaki Rezerv yalnız yeni verilen siparişi (₺216) içeriyor. Tamamlanan siparişler "Ödeme alındı ₺220" diyor ama cüzdanda karşılığı olan bir tahsil satırı yok.
- **Düzeltme:** Her satırda `whenTr(row.at)` ve `KL-xxxx` gösterilsin. Seed, demo siparişleri için `holdForOrder`/capture ledger satırlarını da yazsın (ya da toplamlar seed'de tutarlı hale getirilsin).

### O13. Acil siparişin takip ekranında acil olduğu ve yapılan iade görünmüyor
- **Dosya:** `CustomerOrderTrack.tsx`
- **Kullanıcının gördüğü:** KL-LATE (geciken acil) siparişinde ne "Acil" bilgisi ne de "Acil iade +₺40" var; iade yalnız cüzdanda görünüyor. Demo senaryosunun 3. adımı bu ilişkiyi anlatmak istiyor.
- **Düzeltme:** `order.express` rozeti eklensin. `order.expressRefund>0` ise "24 saat aşıldı · acil ücreti iade edildi: +₺40" yazılsın (alan Order tipine eklenmeli).

### O14. Bildirim merkezinde geliştirici metinleri ve iç kimlikler
- **Dosya:** `NoticeCenter.tsx:99-109`; `noticeCopy.ts:431-443` + `notificationService.ts:55-63` (`orderId: row.id`)
- **Kullanıcının gördüğü:** "Telefon gibi buradan bak… gerçek push yok." metni ve herkese açık "Örnek bildirimi göster" düğmesi. Bildirim gövdelerinde "k-1a2b3c4d alındı" / "demo-live-ready …" gibi iç kimlikler görünüyor, oysa ekranda KL-xxxx kodu kullanılıyor.
- **Düzeltme:** Örnek düğmesi yalnız `NODE_ENV!=="production"` iken gösterilsin; açıklama metni kaldırılsın. Bildirim metinlerinde `row.public_code ?? "Siparişin"` kullanılsın.

### O15. Harita internet olmadan boş kalıyor (demo riski)
- **Dosya:** `MapCanvas.tsx:17-19, 337` (Carto raster + OpenFreeMap)
- **Kullanıcının gördüğü:** Ağ yoksa veya kısıtlıysa harita bej boş bir alan, pinler havada kalıyor (bu ortamda karolar engellendiği için bu doğrudan gözlendi).
- **Düzeltme:** Demo öncesi ağ kontrolü yapılsın. Pilot alanı için düşük zoom statik yedek bir görüntü (`public/`) ya da karo hatasında "Harita yüklenemedi; liste aşağıda" mesajı eklensin.

### O16. Karşılama metni yanıltıcı: "Çevrende 8 kişi şu anda müsait"
- **Dosya:** `CustomerApp.tsx:106, 365-367`
- **Neden yanlış:** Sayı "haftası tamamen dolu olmayan" hizmet verenleri sayıyor; "şu anda" müsait anlamına gelmiyor. "kişi" terimi de tutarsız.
- **Düzeltme:** "Çevrende 8 hizmet veren bu hafta sipariş alıyor."

---

## DÜŞÜK

- **D1.** Puan biçimi tutarsız: listede "⭐ 5.0", kartta "⭐ 5". Ondalık ayırıcı nokta (tr: virgül). `CustomerProviderSheet.tsx:193`, `CustomerNearbyList.tsx:132` → `rating.toLocaleString("tr-TR",{minimumFractionDigits:1})`.
- **D2.** Demo sipariş kodları kesik İngilizce kelimelere benziyor ("KL-EADY", "KL-PTED", "KL-DING", "KL-IRED"). `seedDemo.ts` gerçekçi kodlar üretsin (`generatePublicCode`).
- **D3.** Giriş: Enter ile gönderme yok (`<form>` yok). Kimlik adımındaki "kapı bırakma için adın doğrulanır" ifadesi "kapıya bırakma yok" kuralıyla çelişiyor. "Numara, kimlik ve yüz kilidi bunun için. Komşun işler…" cümlesi bozuk. `LoginGate.tsx:384-406, 387-389, 452`.
- **D4.** Erişilebilirlik: not alanının etiketi yok (yalnız placeholder) (`CustomerCheckoutSheet.tsx:197`). Ek +/− düğmeleri `px-2` (~24 px) ve `aria-label="Artır"` bağlam içermiyor (hangi ek olduğu yok). Sıralama çipleri `py-1` ile 44 px'in altında.
- **D5.** Hesap > İzinler: durum "Kapalı" (denied) iken "İzin ver" düğmesine basmak hiçbir şey yapmıyor. Denied durumunda "Tarayıcı ayarından aç" yazısı gösterilsin (`AccountScreen.tsx:213`).
- **D6.** Hesap ekranında müşteriye "İş karesi" (hizmet veren fotoğrafı) ve hiçbir etkisi olmayan "SMS simülasyonu" kutusu gösteriliyor (`AccountScreen.tsx:512-517, 564-567`).
- **D7.** `/api/notifications` dört bileşende ayrı ayrı 6 sn'de bir poll ediliyor (NoticeCenter, AppNotice, TabBar, AccountScreen). Bunun yerine tek bir context kullanılsın (`api.ts:77-104`).
- **D8.** Alım takviminde bugünün geçmiş pencereleri soluk olarak listeleniyor. Seçilemeyen geçmiş pencereler hiç gösterilmesin (`AppointmentCalendar.tsx:299-328`).
- **D9.** `?tab=yonetim` adresi staff olmayan kullanıcıda boş ekran açıyor (`AppShell.tsx:83`). Staff olmayan biri için "yonetim" → "harita" olsun.
- **D10.** Sipariş ekranında teslim adımına geçince seçilen alım penceresi görünmüyor. "1 · Alım" çipinde "19 Ara 10–12" özeti yazsın (`CustomerCheckoutSheet.tsx:161-177`).

---

## Demo senaryosu (README "8–10 dk") müşteri adımları: kontrol

| Adım | Sonuç |
|---|---|
| 1. 5321100090 + ekrandaki OTP | Çalışıyor. Akşam saatinde ilk ekranda "Yanıt gelmedi … iptal edildi" toast'u çıkıyor (K5). Harita karoları internete bağlı (O15). |
| 2. Acil teslim → yalnız Elif | Liste filtresi çalışıyor. Ama karttaki fiyat ₺18, ödeme ekranında ₺216 (K1). Akşam saatinde alım penceresi kalmıyor (K4). Teslim penceresinde yanlış gün seçilince hata çıkıyor (K2). |
| 3. Sipariş sekmesi + Hesap → cüzdan "Acil iade" | Cüzdanda "Acil iade +₺40" görünüyor ✓. Sipariş çipleri ayırt edilemiyor ve seçim 12 sn'de geri atlıyor (Y6, K3). Takipte acil/iade bilgisi yok (O13). |
| 6. Yeni sipariş → teslim | Yeni sipariş verilince ekran "Hazır" siparişe atlıyor (K3). Teslim günü hatası (K2). |

## Test notu
- Çalıştırma scratch kopyada yapıldı (`/tmp/claude-0/s/732867957861/scratchpad/audit/app`, `node_modules` hardlink, `.env` scratch'te). Dev sunucusu (port 3917) kapatıldı. Repodaki `data/komsudan.db` oluşturulmadı ve değişmedi. `git status` temiz.
- Not: repoda `npm run demo:reset` çalıştırılırsa `data/komsudan.db` silinip yeniden kurulur (yedek `data/backups/` altına alınır).
- Playwright scriptleri: `/tmp/claude-0/s/732867957861/scratchpad/audit/pw/flow*.js`.
