import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection } from "@/components/info/InfoPage";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni — Komşudan",
  description: "Komşudan Çukurambar pilotunda hangi kişisel verilerin, neden ve ne kadar süre işlendiği.",
};

export default function KvkkPage() {
  return (
    <InfoPage
      title="KVKK Aydınlatma Metni"
      lead="6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) md. 10 uyarınca bilgilendirme."
      updated="Aralık 2026 · sürüm 2026-12-pilot-1"
      pilotNotice
    >
      <InfoSection title="1. Veri sorumlusu">
        <p>
          Komşudan, Ankara Çukurambar’da komşular arasında çamaşır yıkama hizmetini eşleştiren bir bitirme
          projesi pilotudur. Pilot süresince veri sorumlusu proje ekibidir. Başvurular uygulama içindeki{" "}
          <Link href="/yardim#destek" className="underline">
            Destek formu
          </Link>{" "}
          üzerinden “Kişisel veriler (KVKK)” konusu seçilerek yapılır.
        </p>
      </InfoSection>

      <InfoSection title="2. İşlenen kişisel veriler">
        <ul>
          <li>
            <strong>Kimlik ve iletişim:</strong> cep telefonu numarası, ad soyad. TC kimlik numarası
            saklanmaz; kimlik doğrulama pilotta simülasyondur.
          </li>
          <li>
            <strong>Konum:</strong> mahalle bilgisi ve haritada seçtiğin ev konumu (enlem/boylam). Konum yalnız
            yakındaki hizmet verenleri göstermek ve kapı adresini eşleştirmek için kullanılır. Hizmet verenin kapı
            konumu, müşteri çamaşırı kendisi götürmeyi seçtiyse yalnız o siparişin alımı sürerken müşteriye yol
            tarifi için gösterilir.
          </li>
          <li>
            <strong>Görsel kayıtlar:</strong> alım ve teslim sırasında kapıda çekilen çamaşır/teslim
            fotoğrafları, hasar fotoğrafları, değerlendirme fotoğrafları ve profil fotoğrafı.
          </li>
          <li>
            <strong>Yazışmalar:</strong> sipariş bazlı mesajlar ve mesaj şikâyetleri.
          </li>
          <li>
            <strong>İşlem ve finans:</strong> siparişler, alım/teslim kodu kullanımı, itirazlar, cüzdan
            hareketleri (yükleme, rezerv, kazanç, iade, çekim talebi). Pilotta ödemeler simülasyondur; kart
            numarası alınmaz ve saklanmaz.
          </li>
          <li>
            <strong>Güvenlik:</strong> cihaz kilidi (passkey) kimliği, oturum ve yenileme anahtarlarının
            özetleri, SMS kodu deneme sayıları. Yüz veya parmak izi görüntüsü sunucuya gelmez; kilidi
            telefonun açar.
          </li>
          <li>
            <strong>Tercihler:</strong> bildirim ve kullanım tercihleri, değerlendirme ve puanlar.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="3. İşleme amaçları">
        <ul>
          <li>Hesap açma, giriş ve hesabın sana ait olduğunu doğrulama.</li>
          <li>Siparişi oluşturma, hizmet verenle eşleştirme, alım/teslim gününü ve kapasiteyi planlama.</li>
          <li>Kapıda yüz yüze teslimi alım ve teslim kodlarıyla güvenceye alma; uyuşmazlıkta kanıt sunma.</li>
          <li>Cüzdan, komisyon, iade ve kazanç hesaplarını tutma.</li>
          <li>Müşteri ile hizmet veren arasındaki yazışmayı sağlama, kötüye kullanımı önleme.</li>
          <li>Destek taleplerini yanıtlama, hizmet verenleri denetleme (askıya alma dahil) ve pilot ölçümleri.</li>
        </ul>
      </InfoSection>

      <InfoSection title="4. Hukuki sebepler (KVKK md. 5)">
        <ul>
          <li>
            <strong>Sözleşmenin kurulması ve ifası (md. 5/2-c):</strong> hesap, sipariş, kod, fotoğraf, mesaj
            ve cüzdan verileri.
          </li>
          <li>
            <strong>Hukuki yükümlülük (md. 5/2-ç):</strong> işlem kayıtlarının mevzuatın öngördüğü süre
            saklanması (ticari aşamada).
          </li>
          <li>
            <strong>Bir hakkın tesisi, kullanılması veya korunması (md. 5/2-e):</strong> itiraz ve kodsuz
            teslim uyuşmazlıklarında fotoğraf, konum ve saat kayıtları.
          </li>
          <li>
            <strong>Meşru menfaat (md. 5/2-f):</strong> güvenlik kayıtları, SMS kodu ve destek talebi sınırları,
            hizmet kalitesi ölçümü.
          </li>
          <li>
            <strong>Açık rıza (md. 5/1):</strong> cihazın konum, kamera ve bildirim izinleri; bunları istediğin
            zaman telefon ayarlarından geri alabilirsin.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="5. Aktarım">
        <p>
          Sipariş verdiğinde adın, siparişin, kapı konumun ve fotoğraflar yalnız o siparişin hizmet vereniyle
          paylaşılır. Çamaşırı kendin götürmeyi seçersen hizmet verenin kapı konumu da yalnız alım süresince
          sana gösterilir. Telefon numarası iki tarafa da gösterilmez, iletişim uygulama içi mesajla olur. Veriler pilot sunucusunda
          tutulur; reklam veya pazarlama amacıyla üçüncü kişilere aktarılmaz. Harita karoları açık kaynaklı bir
          harita sunucusundan (OpenFreeMap) yüklenir; bu istekte konum bilgin değil, yalnız görüntülenen harita
          bölgesi iletilir. Kanunen yetkili kurumların talebi saklıdır.
        </p>
      </InfoSection>

      <InfoSection title="6. Saklama süresi">
        <ul>
          <li>Hesap verileri hesabın açık kaldığı sürece saklanır.</li>
          <li>
            Hesabını sildiğinde telefon, ad, profil fotoğrafı, ev konumu, cihaz kilidi, oturumlar, bildirimler
            ve galeri fotoğrafları silinir; değerlendirmelerin anonimleşir.
          </li>
          <li>
            Geçmiş siparişler, sipariş fotoğrafları, mesajlar ve cüzdan hareketleri hizmet verenin kayıtları ve
            olası uyuşmazlıklar için adsız biçimde kalır. Ticari aşamada bu kayıtlar ilgili mevzuattaki süre
            dolunca silinir veya anonimleştirilir.
          </li>
          <li>SMS kodları kısa süre geçerlidir ve hesap silinince temizlenir.</li>
          <li>Pilot sona erdiğinde test verileri proje raporu için anonimleştirilir.</li>
        </ul>
      </InfoSection>

      <InfoSection title="7. Hakların (KVKK md. 11)">
        <p>Veri sorumlusuna başvurarak şunları isteyebilirsin:</p>
        <ul>
          <li>Kişisel verilerinin işlenip işlenmediğini öğrenme ve işlenmişse bilgi talep etme,</li>
          <li>işleme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,</li>
          <li>yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme,</li>
          <li>eksik veya yanlış işlenmişse düzeltilmesini isteme,</li>
          <li>md. 7 şartları çerçevesinde silinmesini veya yok edilmesini isteme,</li>
          <li>düzeltme ve silme işlemlerinin aktarılan üçüncü kişilere bildirilmesini isteme,</li>
          <li>münhasıran otomatik sistemlerle analiz sonucu aleyhine bir sonuç çıkmasına itiraz etme,</li>
          <li>kanuna aykırı işleme nedeniyle zarara uğrarsan zararın giderilmesini talep etme.</li>
        </ul>
        <p>
          Hesabını uygulamada <strong>Hesap → Hesabı kapat</strong> bölümünden kendin silebilirsin. Diğer
          talepler için Destek formunu kullan; başvurular en geç 30 gün içinde yanıtlanır (KVKK md. 13).
        </p>
      </InfoSection>
    </InfoPage>
  );
}
