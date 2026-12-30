# Komşudan: sunumda gelebilecek sorular ve cevaplar

Bu belge jürinin ürün, iş modeli, süreç ve proje yönetimi üzerine sorabileceği soruları kapsar.
Ağ, güvenlik ve mimari ayrıntıları (54 soru) [GUVENLIK_VE_MIMARI.md](GUVENLIK_VE_MIMARI.md) belgesinde.
Burada onların en olası 10 tanesinin kısa cevabı da var (bölüm 6).

Cevaplar birinci tekil şahısla, sunumda söylenecek gibi yazıldı. Kısa tut: önce bir cümlelik cevap, soran isterse ayrıntı.

---

## 1. Proje ve problem

**S1. Projeyi bir cümleyle anlatır mısın?**
Aynı mahallede vakti olmayanlarla evden gelir arayan komşuları, çamaşır gibi ev işlerinde güvenli biçimde buluşturan bir platform. Pilot kapsamı yalnız çamaşır yıkama ve Ankara Çukurambar.

**S2. Neden çamaşır?**
Sık tekrarlanan, ölçülebilir (boy, makine sayısı) ve eve girmeyi gerektirmeyen bir iş. "Eve kimse girmez" ilkesini en kolay uygulayabildiğim hizmet bu. Yemek ya da tamir gibi işlerin riski ve mevzuatı daha ağır, onları sonraya bıraktım.

**S3. Neden Çukurambar?**
Yoğun çalışan nüfusu yüksek, yürüme mesafesinde konut yoğunluğu var. Pilotu 3 km yarıçaplı bir alanda (Çukurambar, Söğütözü, Kızılırmak) sınırlı tuttum ki güven ve teslim süresi ölçülebilsin.

**S4. Hedef kullanıcın kim?**
İki taraf var. Müşteri: çamaşıra vakit ayıramayan çalışanlar. Hizmet veren: çocuk bakımı gibi nedenlerle dışarıda çalışamayan, evden ek gelir arayan, bu işte deneyimli komşular.

**S5. Mevcut uygulamalardan farkın ne?**
Mevcut platformlar profesyonel firmalara yönelik ve sektörde yaklaşık %15–20 komisyon alıyor. Komşudan mahalle ölçeğinde, bireysel hizmet verene göre tasarlandı: %10 komisyon, kapıda kod ve fotoğrafla el değiştirme, adres yalnız kabulden sonra görünür.

**S6. "Eve kimse girmez" ne demek, pratikte nasıl işliyor?**
Çamaşır kapıda el değiştiriyor. Ya hizmet veren müşterinin kapısına gelip alıyor ya da müşteri hizmet verenin kapısına bırakıyor. Teslimde de aynısı. Her el değiştirmede fotoğraf ve 4 haneli kod var.

---

## 2. İş modeli ve para

**S7. Platform nasıl para kazanıyor?**
Teslimde tahsil edilen tutardan %10 komisyon. Örnek: ₺216'lık siparişten platforma ₺22 kalır, hizmet verene ₺194.

**S8. Fiyatı kim belirliyor?**
Hizmet veren, platformun belirlediği alt-üst aralıkta kendisi belirliyor. Aralık, çok düşük fiyatla haksız rekabeti ve fahiş fiyatı engellemek için.

**S9. Para ne zaman el değiştiriyor?**
Sipariş verilince tutar müşterinin bakiyesinden ayrılıyor (bloke). Teslim kodu girilince tahsil ediliyor. Hizmet verenin kazancı önce "bekleyen" oluyor, 24 saatlik itiraz süresi bitince çekilebilir bakiyeye geçiyor.

**S10. Neden 24 saat bekleme?**
Kodsuz teslim gibi durumlarda müşterinin itiraz hakkı 24 saat. Para o süre içinde hizmet verene geçmiş olsaydı, itiraz haklı çıktığında geri almak zorlaşırdı.

**S11. Acil teslim nedir?**
24 saatte teslim, fiyata %40 ek. Hizmet veren geç kalırsa ek kısım müşteriye otomatik iade ediliyor. Yalnız acil kontenjanı açık olan hizmet verenler alabiliyor.

**S12. Ödeme gerçek mi?**
Hayır, simülasyon. Bakiye, tahsil ve IBAN'a çekim çalışıyor ama gerçek para hareketi yok. Gerçek ödeme için lisanslı bir ödeme kuruluşu gerekir (Türkiye'de 6493 sayılı Kanun). Kod katmanı buna hazır: ödeme işlemleri tek bir serviste toplu.

**S13. Pazar büyüklüğü ne, kaç kullanıcı bekliyorsun?**
Elimde saha verisi yok, tahmin uydurmak istemem. Pilotun amacı tam olarak bunu ölçmek: 4 hafta, 5 hizmet veren, davetli kullanıcılar. Başarı ölçütü tekrar sipariş oranının en az %20 olması.

---

## 3. Güven ve süreç

**S14. Yabancı birine çamaşırımı neden vereyim?**
Güveni dört yerden kuruyorum: kim olduğun (SMS kodu, ad doğrulaması, cihaz kilidi), çamaşırın kimde olduğu (kod ve fotoğraf), ne ödendiği (tutar sunucuda, teslimde tahsil) ve ne konuşulduğu (mesajlar uygulama içinde, moderasyon). Ayrıca puan ve yorum var.

**S15. Hizmet veren çamaşırı kötü yıkarsa ya da zarar verirse?**
Kapı fotoğrafı alımda, teslim fotoğrafı teslimde kanıt olarak saklanıyor. Müşteri yorum ve puan bırakır, şikâyet açar. Yönetim gerekirse hizmet vereni askıya alır. Tazminat çerçevesi ve risk skoru öneri raporundaydı ama bilinçli olarak sonraya bıraktım; bunu sınırlar slaytında açıkça söylüyorum.

**S16. Çamaşır kaybolursa?**
Alım kodu girilmeden çamaşır hizmet verene geçmiş sayılmaz, teslim kodu girilmeden de müşteriye. Kim, ne zaman, hangi kodla aldı, hepsi kayıtlı. Kodsuz teslim bildirilirse müşterinin 24 saat itiraz hakkı var, kararı süper admin veriyor.

**S17. Kapıda boy farklı çıkarsa?**
Hizmet veren kapıda fotoğraf çekip gerçek boyu giriyor. Fiyat artıyorsa yeni tutar müşterinin onayına gidiyor. Müşteri reddederse sipariş ücretsiz iptal oluyor. Müşteri onaylamadan fiyat artamıyor.

**S18. Hizmet veren siparişi kabul etmezse?**
Cevap süresi var. Süre dolarsa ya da reddederse ayrılan tutar müşteriye iade ediliyor ve başka hizmet veren seçmesi öneriliyor.

**S19. Gecikirse?**
Hizmet veren gerekçe yazarak erteleyebilir, en fazla 72 saat. Müşteri ertelemeden sonra ücretsiz iptal edebilir. Acil teslimde gecikirse ek ücret iade edilir.

**S20. Taraflar telefon numarası paylaşıp platform dışına çıkarsa?**
Mesajlarda telefon numarası, IBAN ve "platform dışında anlaşalım" kalıpları otomatik engelleniyor. Tam önlemek mümkün değil; ama dışarıda anlaşan kod, fotoğraf, itiraz ve ödeme güvencesini kaybediyor. Platformun değeri bu güvence.

**S21. Adresim herkese görünüyor mu?**
Hayır. Kapı adresi hizmet verene yalnız siparişi kabul ettikten sonra görünüyor.

---

## 4. Öneri raporundan değişenler

**S22. Raporda QR vardı, neden 4 haneli koda geçtin?**
QR her iki tarafın da kamerayı açıp okutmasını istiyor; kapıda, elde çamaşır torbasıyla bu zor. 4 haneli kod sesle söylenebiliyor. Kaba kuvvete karşı her turda 5 hatalı denemede kod yenileniyor, toplam 15 hatada kilitleniyor; 10.000 olasılıkta tahmin şansı çok düşük.

**S23. Raporda tartım vardı, neden boy?**
Bireysel hizmet verenin evinde hassas tartı yok, ölçüm tartışmalı olur. Boy (küçük, orta, büyük, makine sayısı) kapıda fotoğrafla doğrulanabiliyor ve müşteri anlıyor.

**S24. Gel-al noktası neden kalktı?**
Kullanıcı testinde kapıdan kapıya teslim daha doğal geldi. Gel-al noktası ayrıca bir mekân anlaşması gerektiriyordu.

**S25. Risk skoru ve tazminat neden yok?**
Bunları anlamlı kurmak için gerçek veri gerekiyor; demo verisiyle kurulan bir skor yanıltıcı olurdu. Yerine kodsuz teslimde itiraz ve gecikmede ücret iadesini koydum. Pilottan veri geldikten sonra eklenecek.

**S26. Pilot neden yapılmadı?**
Gerçek para ve gerçek SMS olmadan sahada pilot etik ve hukuki olarak doğru olmazdı. Sistemi demo verisiyle uçtan uca ve iki tur eleştirel kullanıcı testiyle doğruladım. Pilot sonraki adım.

---

## 5. Ekranlar ve kullanım

**S27. Neden mobil uygulama değil de web?**
PWA seçtim: telefonda ana ekrana ekleniyor, uygulama gibi açılıyor, bildirim alıyor. Mağaza onayı beklemeden iPhone ve Android'de aynı kodla çalışıyor. Bitirme projesi süresinde iki ayrı uygulama yazmak yerine tek kodu sağlam yapmayı tercih ettim.

**S28. Yaşlı ya da teknolojiye uzak biri kullanabilir mi?**
Giriş yalnız telefon numarası ve SMS kodu, şifre yok. Her adımda tek bir ana buton var, metinler sade Türkçe. Bu kitleyle ayrı bir kullanılabilirlik testi yapmadım; pilotta ölçülecekler arasında.

**S29. Admin ne görüyor?**
Hizmet admini KPI'ları (sipariş, tamamlanma, itiraz), hizmet veren listesini, şikâyetleri ve destek taleplerini görüyor, gerekirse askıya alıyor. Süper admin bunlara ek olarak itirazlarda son kararı veriyor. Para hareketini etkileyen karar tek bir üst yetkide.

---

## 6. Teknik: en olası 10 soru (kısa)

Ayrıntılar [GUVENLIK_VE_MIMARI.md](GUVENLIK_VE_MIMARI.md) bölüm 5'te.

**S30. Mimarin ne?**
Katmanlı tek uygulama (monolit): proxy, API route, servis, veri. Next.js içinde, tek Docker konteynerde, Railway'de çalışıyor. Veri SQLite'ta, kalıcı diskte.

**S31. Neden SQLite, ölçeklenir mi?**
Pilot ölçeğinde yeter, ayrı veritabanı sunucusu gerektirmiyor, transaction destekliyor. Sınırı tek yazıcı olması; ama yazma işlemlerinde kullanıcı başına hız sınırı var ve sipariş başına birkaç yazma yapılıyor. Büyürken SQL zaten veri katmanında toplu olduğu için Postgres'e geçmek o katmanı değiştirmek demek.

**S32. Kaç kullanıcı kaldırır?**
Production kopyasında yük testi yaptım (autocannon). Gerçek kullanıma benzeyen karışık yükte tek sunucu saniyede yaklaşık 450 istek kaldırıyor, 100 eşzamanlı bağlantıya kadar hatasız. Açık bir ekran saniyede ~0,2 istek ürettiği için bu, aynı anda 1.000–2.000 aktif kullanıcı demek; pilotun yaklaşık 100 katı. Tavan işlemci (Node.js tek çekirdek). Veritabanında yalnız demo verisi vardı; veri büyüdükçe en ağır işlem olan sipariş listesi yavaşlar.

**S33. Oturum nasıl tutuluyor?**
İmzalı JWT, JavaScript'in erişemediği HttpOnly ve Secure bir çerezde. Sunucuda oturum kaydı da var, çıkışta anahtar anında iptal ediliyor.

**S34. Şifre neden yok?**
Telefon ve SMS kodu ile giriş; isteyen cihaz kilidi (yüz, parmak izi) ekliyor. Şifre yoksa şifre sızıntısı da, zayıf şifre de yok.

**S35. SQL injection, XSS?**
SQL her yerde parametreli. Gelen her istek zod şemasıyla denetleniyor. XSS'e karşı React çıktıyı kaçırıyor, ayrıca her istekte yeni nonce'lu CSP var.

**S36. Başkasının siparişini görebilir miyim?**
Hayır. Her kayıtta sunucu sahiplik ve rol kontrolü yapıyor; taraf olmayan siparişin varlığını bile göremiyor (404).

**S37. Gerçek zamanlı mı?**
WebSocket yok. Açık ekran birkaç saniyede bir yeniliyor, önemli olaylarda telefona Web Push bildirimi gidiyor. Pilot için yeterli ve daha basit.

**S38. Demoda giriş kodu ekranda; herkes girebilir mi?**
Evet, demo modunda gerçek SMS sağlayıcısı olmadığı için. Bu yüzden canlı adresi yalnız jüriyle paylaşıyorum. Gerçekte kod SMS ile gelir, numara ve IP başına sınır var.

**S39. Veriler yedekleniyor mu?**
Hayır, bu bilinçli bir eksik; sınırlar slaytında yazıyor. Gerçek kullanımda şifreli, düzenli yedek ilk işlerden.

---

## 7. Test, kalite ve yöntem

**S40. Nasıl test ettin?**
Üç katman: 433 otomatik test (92 dosya: iş kuralları, yetki, güvenlik, cüzdan, moderasyon); her değişiklikte lint, tip kontrolü ve ölü kod taramasıyla birlikte çalışıyor. Sonra eleştirel kullanıcı gözüyle uçtan uca test: ilk turda 52 bulgu (3 kritik, 11 yüksek), ikinci turda kritik ve yüksek bulguların hepsi düzelmişti. Son olarak telefonda gerçek kullanım.

**S41. Hangi yöntemle geliştirdin?**
Kısa döngülerle: bir özellik, testleri, kullanıcı gözüyle deneme, düzeltme. Her değişiklik GitHub'da ayrı commit; büyük değişiklikler pull request ile birleşti. Proje günlüğü `docs/PROJE_GUNLUGU.md`'de.

**S42. Yapay zekâ araçları kullandın mı?**
Kendi durumuna göre dürüstçe cevapla. Önerilen çerçeve: "Kod yazarken yapay zekâ asistanlarından (Cursor, Claude) yararlandım. Problemi, iş kurallarını, mimariyi ve güven mekanizmalarını ben tasarladım; asistanın ürettiği her değişikliği okudum, testlerle ve kendim kullanarak doğruladım. Hangi kararın neden alındığını açıklayabilirim." Sonra bir karar örneği ver (QR yerine kod, tartı yerine boy, ödemenin teslimde tahsili).

**S43. En zorlandığın kısım?**
Örnek cevap: para ve durum geçişlerinin birlikte doğru kalması. Bir sipariş iptal edilirken kapasite, bloke tutar ve kod aynı anda geri alınmalı. Bunları tek transaction'da yapıp her yan yol için test yazdım.

**S44. Bir hatayı nasıl buldun ve düzelttin, örnek?**
Örnek: telefondan büyük fotoğraf yüklenirken hata alınıyordu. Telefon kamerası 3–15 MB fotoğraf üretiyor, sınır 2,5 MB. Fotoğrafı yüklemeden önce telefonda küçültüp JPEG'e çevirdim; bu sırada konum bilgisi de siliniyor.

**S45. Kodu nasıl teslim ediyorsun, hoca nasıl çalıştırır?**
GitHub'da açık depo. Docker kurulu her bilgisayarda (Windows, Mac, Linux) tek komut: `docker compose up --build`. İlk açılışta demo verisi ve anahtar kendiliğinden oluşuyor. Adımlar `docs/TESLIM_VE_DOCKER.md`'de.

---

## 8. Hukuk ve etik

**S46. KVKK'ya nasıl uyuyorsun?**
Aydınlatma metni ve açık onay girişte. Kullanıcı verilerini indirebiliyor, hesabını silebiliyor. Adres yalnız gereken tarafa, gereken anda görünüyor. Fotoğraflardan konum bilgisi siliniyor, T.C. kimlik numarası saklanmıyor. Metinler bitirme projesi kapsamında taslak; gerçek kullanımda hukuki inceleme gerekir.

**S47. Hizmet verenin vergisi, sigortası?**
Bu projenin kapsamı dışında ve bunu açıkça söylüyorum. Gerçek kullanıma geçmeden önce bireysel hizmet verenlerin vergi ve sosyal güvenlik durumu için hukuki danışmanlık gerekir.

**S48. Platform bir şey olursa sorumlu mu?**
Pilot için kullanım koşullarında platform aracı konumunda. Sorumluluk ve tazminat çerçevesi sonraki adımlarda; şu an kanıt (fotoğraf, kod kaydı) ve itiraz mekanizması var.

---

## 9. Ölçek ve gelecek

**S49. Başka mahallelere nasıl yayılır?**
Pilot bölgesi kodda tek bir yapılandırma (`src/lib/laundry/pilot.ts`). Yeni mahalle yeni sınır ve hizmet veren demek. Önce Çukurambar'da tekrar sipariş oranını doğrulamak gerekiyor.

**S50. Yeni kategoriler (yemek, tamir) nasıl eklenir?**
Önce düşük riskli, eve girmeyi gerektirmeyen hizmetler. Kategoriler bilinçli olarak pilot dışında tutuldu; her kategori kendi güven ve fiyat kurallarını ister. Risk skoru ve tazminat çerçevesi onlardan önce gelmeli.

**S51. Yapay zekâ fotoğraf denetimi ne yapacak?**
Kapı ve teslim fotoğrafı yüklenince bir model kontrol edecek: çamaşır görünüyor mu, boy tahmini girilen boyla tutuyor mu, fotoğraf bulanık ya da uygunsuz mu. İtirazda yönetime ikinci göz olacak.

**S52. Gerçeğe geçmek için ilk üç adım?**
1. Gerçek SMS sağlayıcısı ve lisanslı ödeme kuruluşu. 2. Şifreli yedek, otomatik test hattı (CI) ve izleme. 3. Çukurambar'da 4 haftalık pilot.

---

## 10. Zor ya da tuzak sorular

**S53. Bu bir iş fikri mi, mühendislik projesi mi?**
İkisi de. Mühendislik tarafı güveni yazılımla kurmak: durum makinesi, para akışı, kod ve kilit, yetki, güvenlik başlıkları, testler. Ürün tarafı bunun gerçek bir ihtiyaca oturması.

**S54. Bunu büyük bir şirket yarın yapsa?**
Büyük platformların modeli profesyonel firmalar ve yüksek komisyon. Mahalle ölçeğinde bireysel hizmet verene göre kurulmuş güven ve düşük komisyon farklı bir konum. Ama bu bir varsayım; pilot onu sınamak için.

**S55. Neden bu kadar çok şey simülasyon?**
SMS, ödeme ve kimlik doğrulama sözleşme, lisans ve maliyet gerektiren dış hizmetler. Bitirme projesinde bunların arayüzünü ve akışını eksiksiz kurdum, gerçek sağlayıcıyı bağlamak tek bir katmanı değiştirmek. Hangilerinin simülasyon olduğunu sunumda kendim söylüyorum.

**S56. Demo sırasında bir şey bozulursa?**
Yedek ekran kaydı hazır. Canlı sürüm Railway'de, yerel Docker sürümü de bilgisayarımda çalışıyor.

**S57. Neden sadece bir kategori, kapsam dar değil mi?**
Bilinçli. Bir kategoriyi uçtan uca, para ve güvenle birlikte sağlam yapmak, beş kategoriyi yarım yapmaktan daha değerli. Mimari yeni kategoriye açık.

---

## Sunumda dikkat

- Bilmediğin bir sayıyı uydurma: "Ölçmedim, pilotta ölçülecek" iyi bir cevap.
- Eksikleri jüriden önce sen söyle (sınırlar slaytı). Sorulduğunda savunmaya geçme: "Evet, bilinçli bıraktım, çünkü …".
- Teknik soruda önce tek cümle, sonra "İsterseniz ayrıntısını anlatayım."
- Canlı demoda giriş kodu ekranda; adresi yalnız jüriyle paylaş.
