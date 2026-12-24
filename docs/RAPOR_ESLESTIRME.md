# Öneri raporu ↔ uygulama eşleştirmesi

Kaynak: *Komşudan: Mahalle Ölçeğinde, Güven Odaklı Hizmet ve Çamaşır Paylaşım Platformu*, Bitirme Projesi Öneri Raporu (2026-2027 Güz).
Durum: **Tamam** = çalışıyor, demoda gösterilebilir · **Simülasyon** = akış çalışıyor, dış servis bağlı değil · **Değişti** = bilinçli olarak farklı yapıldı · **Sonraya** = MVP dışında kaldı.

## 1. Raporda söz verilenler

| Rapor bölümü | Raporda | Uygulamada | Durum |
|---|---|---|---|
| 2.1 | Üç paket: yalnız yıkama, yıkama + katlama, yıkama + ütü + katlama | `src/lib/laundry/packages.ts` (108 / 156 / 216 ₺ varsayılan, orta boy) | Tamam |
| 2.1 | Hizmet veren fiyatını platform aralığında belirler | Onboarding fiyat girişi, aralık kontrolü `priceGrid.ts` | Tamam |
| 2.1 | %10 komisyon | `COMMISSION = 0.1` (`src/lib/pricing.ts`) | Tamam |
| 2.1 | Uçtan uca sipariş akışı, durum makinesi | Onay bekliyor → kabul → kapı kontrolü → alım kodu → yıkama/ütü → hazır → teslim kodu → tamamlandı; yan yollar: red, iptal, süre dolumu, erteleme, kodsuz teslim/itiraz | Tamam |
| 2.1 | Güven ve risk modeli: QR + fotoğraf teslim kanıtı | 4 haneli alım/teslim kodu (15 hatalı denemede kilit) + kapı ve teslim fotoğrafı | Değişti |
| 2.1 | Risk skoru, tazminat çerçevesi | Yok. Yerine: kodsuz teslime 24 sa itiraz + süper admin kararı, gecikmede acil zammı iadesi | Sonraya |
| 2.1 | Pilot planı ve KPI'lar | Yönetim panelinde pilot KPI (tekrar sipariş, iptal, red, cevapsız talep, teslim sapması, komisyon) | Tamam |
| 2.2 (1) | Konum bazlı listeleme, müşteri seçimi, sipariş yaşam döngüsü | Harita + liste, filtre (kurutucu, acil), sıralama, mesafe | Tamam |
| 2.2 (2) | QR, fotoğraf, tartım ve kesin fiyat onayı | Tartı yerine boy (küçük/orta/büyük, makine sayısı); kapıda fotoğrafla boy kontrolü, değişirse müşteri onayı | Değişti |
| 2.2 (3) | Yıkama/ütü/teslim süreçleri, mesajlaşma, bildirimler | Sipariş içi mesaj, uygulama içi bildirim, telefon bildirimi (Web Push), bildirim tercihleri | Tamam |
| 2.2 (4) | Ödeme, uygulama içi bakiye, komisyon | Rezerv → tahsil → komisyon → 24 sa bekleyen kazanç → bakiye → IBAN/Papara çekimi | Simülasyon |
| 2.2 (4) | Puanlama, şikâyet | Yıldız + yorum; hizmet veren şikâyeti ve engelleme | Tamam |
| 2.2 (4) | Risk skoru | — | Sonraya |
| 2.2 (4) | Admin paneli | KPI, hizmet veren listesi, askıya alma, şikâyetler, destek talepleri, itiraz kararı (süper admin) | Tamam |
| 2.2 (5) | Kabul testleri | 379 otomatik test (81 dosya) + iki tur uçtan uca kullanıcı testi (ilk turda 52 bulgu) | Tamam |
| 2.2 (5) | Çukurambar pilotu (4 hafta, 5 hizmet veren) | Demo verisiyle test edildi; sahada pilot yapılmadı | Sonraya |
| 2.2 | Genişletilebilir yapı (yeni kategoriler) | Pilot kapsamı bilinçli olarak yalnız çamaşır; sabitler `src/lib/laundry/`, katmanlı yapı yeni kategoriye açık | Sonraya |
| 2.3 | Next.js + React + TypeScript, SQLite, JSON API, JWT/OTP, PWA | Next.js 16, React 19, TypeScript, better-sqlite3, jose (JWT), manifest + service worker | Tamam |
| 2.3 | Katmanlı mimari: PWA/UI → API Route → Service → DB → SQLite | Aynen: `src/app/api` → `src/lib/services` → `src/lib/db` | Tamam |
| 2.3 | Lisanslı ödeme kuruluşu API'si ile soyutlama | Cüzdan servisi ayrı katmanda; gerçek entegrasyon yok | Sonraya |
| 2.3 | KVKK'ya uygun kişisel veri | Aydınlatma metni, girişte açık onay, verilerimi indir, hesap silme (anonimleştirme), telefon maskeleme | Tamam |
| 1 | SMS OTP ve T.C. kimlik doğrulaması | OTP akışı + ad doğrulaması (e-Devlet/NFC simülasyonu) + cihaz kilidi (passkey); SMS ve kimlik servisi bağlı değil | Simülasyon |
| Prototip | Gel-al noktası | Kapıdan kapıya teslim; kapı adresi yalnız kabulden sonra görünür | Değişti |
| Prototip | Sadakat kartı ("Güvenilir", damga) | MVP'den çıkarıldı | Sonraya |

## 2. Raporda olmayan eklemeler

- Kodsuz teslim → müşteri itirazı (24 sa) → süper admin kararı → iki tarafa bildirim
- Teslim erteleme (en fazla 72 sa) ve ertelenince ücretsiz iptal
- Acil teslim (+%40), gecikirse zam kısmının iadesi; acil talebin 15 dk'da yanıtlanmaması
- Mesaj moderasyonu: küfür, telefon/IBAN/sosyal medya paylaşımı, platform dışı ödeme teklifleri
- Engelleme, şikâyet, bildirim tercihleri, numara değiştirme, verilerimi indir (KVKK md. 11)
- KVKK aydınlatma metni, kullanım koşulları, girişte onay; Yardım/SSS, destek talebi ve yönetimden yanıt
- Karanlık mod, sesler, çevrimdışı uyarısı, 404/hata sayfaları, uygulama içi onay pencereleri
- Hizmet verene müşterinin kapısına yol tarifi, haritada "Konumum"
- Docker ile tek komutta kurulum (`docs/TESLIM_VE_DOCKER.md`)

## 3. Raporun kendisinde düzeltilmesi iyi olacaklar (final raporu için)

- **Kaynak numaraları metinle uyuşmuyor:** 1. bölümde [1], [2], [3] mevcut platformlar için verilmiş ama listede bunlar Next.js, MDN PWA ve JWT; platformlar [5]–[7]. 2.3'te [5] ödeme kanunu için verilmiş ama [5] TaskRabbit; KVKK [6] olarak verilmiş ama [6] Handy, KVKK [9].
- **[2] ve [8] aynı kaynak** (MDN Progressive Web Apps).
- **Sektör komisyonu %15–20** iddiasının kaynağı yok.
- Zaman planı (Gantt), risk analizi ve ölçülebilir başarı ölçütleri ayrı başlık olarak yok; final raporunda bunlar ve mimari şeması eklenebilir.
