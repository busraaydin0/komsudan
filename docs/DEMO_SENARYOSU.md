# Canlı demo senaryosu (≈4 dakika)

Jüri önünde tek siparişi baştan sona yürütürüz: müşteri sipariş verir, Elif kapıdan alır, yıkar, teslim eder,
para Elif'in cüzdanına geçer; sonra yönetim tarafı. Adımlar `npm run demo:reset` sonrasıyla birebir denendi
(tıklama süresi ≈45 sn; konuşmayla 4 dk).

## 0. Hazırlık (sunumdan 10–30 dk önce)

1. `.env` dosyasında şu üç satır olsun:

   ```
   JWT_SECRET=<openssl rand -hex 32 çıktısı>
   WALLET_PENDING_WAIT_MS=60      # saniye: kazanç 60 sn sonra kullanılabilir (60000 yazma)
   PICKUP_EARLY_MINUTES=1440      # yeni siparişin kapı kontrolü alım saatini beklemesin
   ```

   `PICKUP_EARLY_MINUTES` olmadan yeni siparişin kapı fotoğrafı ancak alım penceresinden 30 dk önce açılır
   (ekranda "Kapı kontrolü … itibarıyla" yazar) ve demo 2. adımda durur.
2. `npm run demo:reset`, **sonra** `npm run dev`. Sunucu açıkken reset yaptıysan sunucuyu kapatıp yeniden başlat
   (eski veritabanı dosyasını tutmaya devam eder).
3. Üç tarayıcı penceresi aç, yan yana koy (biri normal, biri gizli pencere, biri başka Chrome profili). Her birinde
   `http://localhost:3000`, izin kartında **Şimdi değil**, numarayı yaz, koşul kutusunu işaretle, **SMS kodu al**;
   kod ekranda yazar ("SMS simülasyonu"), kutuya yaz, **Doğrula**.
   - Pencere A: Müşteri `5321100090` (Deniz Kaya). Telefon görünümü için DevTools › cihaz modu (iPhone).
   - Pencere B: Elif `5321100001`. Girişten sonra alttan **Hizmet** sekmesine geç.
   - Pencere C: Hizmet Admini `5321100099`.
   Aynı numaraya dakikada bir kod gider; yanlış yazarsan 60 sn beklersin. Bu yüzden girişleri önceden yap.
4. Masaüstünde bir fotoğraf dosyası hazır olsun (kapı ve teslim fotoğrafı için; telefonda kamera açılır).
5. İnternet olsun (harita karoları `tiles.openfreemap.org`'dan gelir). Yoksa "Harita yüklenemedi; hizmet verenler
   listede" yazar, liste ve tüm akış yine çalışır.

**Saat:** Pazartesi–cumartesi **08:00–17:00** en iyisi. Ayrıntı ve diğer saatler: [aşağıda](#saat-ve-gün-etkisi).

## 1. Müşteri sipariş verir (≈50 sn) — Pencere A

| Tıkla | Söyle |
|---|---|
| Karşılama kartında **Haritayı aç** | "Müşteri Çukurambar'da. Yakındaki 8 komşu puan ve fiyatla listeleniyor; sistem kimseyi atamaz, müşteri seçer." |
| Listede **Elif Y.** (⭐ 4.9 · 9 değerlendirme) | "Elif'in profili: üç paket, orta boy fiyatı, gerçek müşteri yorumları." |
| **Devam · boy ve teslimat** → **Orta** | "Boy kapıda doğrulanacak; tutarı sunucu hesaplar, istemciden fiyat gelmez." |
| Alım takviminde **en yakın** pencere (ilk saat düğmesi) | "Alımı müşteri seçer…" |
| Teslim takviminde bir pencere | "…teslim gününü sistem kapasiteye göre hesaplar, müşteri yalnız saati seçer." |
| Kapı adresi zaten dolu → **Siparişi ver** | "Bakiyeden ₺216 ayrıldı; para teslim kodunda geçecek." |

İsteğe bağlı (+15 sn, pzt–cmt ≈08:00–16:45): listeye dönüp **Acil teslim** çipine dokun → yalnız Elif kalır
("acil kontenjanı olan tek komşu; 24 saatte teslim, %40 zamlı, geç kalırsa zam iade").

Sipariş takip ekranı açılır: **Onay bekliyor**, sipariş kodu `KL-XXXX`.

## 2. Elif kabul eder, kapıda doğrular, alım kodunu girer (≈60 sn) — Pencere B ↔ A

| Pencere | Tıkla | Söyle |
|---|---|---|
| B | En üstteki yeni karta (aynı `KL-` kodu) **Kabul et** | "Elif süre dolmadan kabul ya da red verir; adresi ancak kabul edince görür." |
| B | **Kapı fotoğrafı** → dosyayı seç → **Gerçek boy: Orta** → **Boyu kaydet ve müşteriye gönder** | "Eve kimse girmez: kapıda fotoğraf ve boy. Boy farklıysa yeni tutar müşterinin onayına gider." |
| A | Birkaç saniyede bildirim gelir: **Kapı özeti hazır** (gelmezse **Sipariş** sekmesi) → **Özeti onayla** | "Müşteri özeti onaylayınca 4 haneli **alım kodu** açılır." |
| B | Kodu karttaki kutuya yaz → **Alım kodu ile teslim al** | "Çamaşır yüz yüze ve kodla el değiştirdi." |

## 3. Yıkama → hazır → teslim (≈40 sn) — Pencere B ↔ A

| Pencere | Tıkla | Söyle |
|---|---|---|
| B | **Yıkamaya geç** → **Ütüye geç** → **Hazır** | "Müşteri her aşamayı takipte görür." |
| B | **Teslim fotoğrafı** → dosyayı seç (✓ yüklendi) | "Teslim fotoğrafı zorunlu." |
| A | Sipariş ekranında **TESLİM KODU** görünür | "Müşteri kodu kapıda söyler." |
| B | Kodu yaz → **Doğrula · tahsil et** | "Kod girildi: sipariş bitti, ₺216 tahsil edildi, %10 komisyon düştü." |
| B | Alttan **Hesap** | "Elif'in net ₺194 kazancı **Bekleyen**de. Gerçekte 24 saat, demoda 60 sn." |

## 4. Yorum ve kazancın bakiyeye geçmesi (≈30 sn) — Pencere A, sonra B

| Pencere | Tıkla | Söyle |
|---|---|---|
| A | Teslim edilen siparişte dört satırda da 5. yıldız, **Evet**, kısa yorum → **Değerlendirmeyi gönder** | "Genel puanın yanında kalite, zamanlama ve iletişim ayrı puanlanır; profildeki ortalama gerçek yorumlardan hesaplanır." |
| B | (60 sn dolunca) **Hesap** sekmesine yeniden dokun | "Bekleyen ₺194 artık **Kullanılabilir**; Elif çekim yapabilir (simülasyon)." |

60 sn dolmadıysa 5. adıma geç, sonunda B'ye dönüp göster. Hesap ekranı kendini yenilemez: sekmeye yeniden dokun.

## 5. Yönetim (≈50 sn) — Pencere C

| Tıkla | Söyle |
|---|---|
| (Hizmet Admini açık) | "Hizmet Admini sipariş veremez, para işlemi yapamaz; yalnız pilotu izler: tekrar sipariş, iptal, cevapsız talep, teslim sapması." |
| Listede **Elif Y. · dikkat · gecikme %25** satırına dokun | "Gecikmesi olan veren işaretlenir; aylık profilde sipariş, iptal, geç teslim, geç acil, ciro ve doluluk." |
| **Neden** kutusuna "Üst üste geç teslim; görüşme yapılacak." → **Askıya al** → onayda **Askıya al** | "Askıdaki veren müşteri haritasından düşer, açık işleri sürer." (İstersen A'da listeyi göster.) |
| **Neden**'e "Görüşme yapıldı." → **Askıyı kaldır** → onay | Demo verisini eski haline getir. |
| Alttan **Hesap** → **Çıkış yap**; Süper Admin `5321100098` ile gir | "Para ve itiraz kararlarını yalnız süper admin verir." |
| **Açık itirazlar › KL-DM2E** (Can Demir: "Bir gömlek eksik geldi") → **İtirazı kapat** → onay | "İtiraz kapanınca bekletilen ödeme hizmet verene serbest kalır." |

İsteğe bağlı (süre kalırsa): **Destek talepleri**nde Burcu Aksoy'un talebine **Yanıtla ve kapat**.

## Yedek planlar

| Sorun | Ne yap |
|---|---|
| 2. adımda "Kapı kontrolü … itibarıyla" yazıyor | `.env`'de `PICKUP_EARLY_MINUTES=1440` yok ya da sunucu yeniden başlatılmadı. Hemen yedek: listedeki hazır **Kabul edildi** kartında alım kodu **1234** ile **Alım kodu ile teslim al**; 3. adıma geç. |
| Bildirim gelmiyor / ekran eski | Sekmeye yeniden dokun ya da sayfayı yenile (bildirim 6 sn, sipariş listesi 12 sn'de bir yenilenir). |
| "Tekrar gönder (60 sn)" | Aynı numaraya dakikada bir kod. Bekle ya da önceden açık pencereyi kullan. |
| Harita gelmiyor | İnternet yok; liste görünümüyle devam. |
| Yeni sipariş takılırsa | Hazır seed siparişleri: **Yıkanıyor** kartında **Hazır**; **Hazır** kartında teslim fotoğrafı + müşteri teslim kodu **5678**. Yorum için müşteride **Yorum bekliyor** siparişleri var. |
| Kodsuz teslim göstermek istersen | Elif'te seed **Hazır** kartı (teslim günü bugün): teslim fotoğrafı + gerekçe → **Kodsuz teslim bildir (admin onayı)**; Süper Admin'de **Kodsuz teslim talepleri** › karar notu → **Onayla/Reddet**. |
| Bir şey bozulduysa | `Ctrl+C`, `npm run demo:reset`, `npm run dev`, yeniden giriş (≈1 dk). |

## Saat ve gün etkisi

Seed verisi `demo:reset` anına göre üretilir; saat düğmeleri Elif'in pazartesi–cumartesi 08:00–20:00 çalışma
saatlerinden gelir (pazar kapalı).

| Ne | Ne zaman çalışır |
|---|---|
| Yeni normal sipariş | Her zaman; en yakın alım bir sonraki uygun pencere (bugün ≥ 2 sa sonra ya da ertesi çalışma günü). |
| Yeni siparişin kapı kontrolü (`PICKUP_EARLY_MINUTES=1440`) | Seçilen alım 24 saat içindeyse. Cumartesi ~16:00 sonrası ve pazar 08:00 öncesi en yakın alım pazartesi sabahı olduğundan açılmaz → yedek plan (kod 1234). |
| Acil teslim (filtre ve acil sipariş) | Bugün başlangıcı ≥ 75 dk sonra olan pencere varsa: pzt–cmt ≈ 08:00–16:45. 18:00'de "Bugün acil alım için uygun pencere kalmadı" yazar. |
| Seed acil sipariş (`demo-live-express`) | Yalnız acil pencere açıkken kurulur ve **15 dk** sonra cevapsız düşer: acili canlı göstereceksen kendin oluştur. |
| Seed bekleyen sipariş | 6 saat açık kalır. |
| Seed kabul edilmiş sipariş (kod 1234) | Alım penceresi reset saatinde başlar (2 saat); kodu her saatte girilebilir. |
| Bekleyen kazanç → kullanılabilir | `WALLET_PENDING_WAIT_MS` saniye sonra (yalnız `npm run dev`; Docker/üretimde 24 saat). |

Hizmet Admini KPI'larındaki "Ort. teslim sapması" eksi çıkabilir: canlı demoda siparişi söz verilen günden günler
önce teslim ettik (eksi = erken).
