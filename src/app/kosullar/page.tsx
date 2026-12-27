import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection } from "@/components/info/InfoPage";

export const metadata: Metadata = {
  title: "Kullanım Koşulları — Komşudan",
  description: "Komşudan Çukurambar pilotunda sipariş, teslim, iptal, iade ve itiraz kuralları.",
};

export default function TermsPage() {
  return (
    <InfoPage
      title="Kullanım Koşulları"
      lead="Komşudan’ı kullanarak aşağıdaki koşulları kabul etmiş olursun."
      updated="Aralık 2026 · sürüm 2026-12-pilot-1"
      pilotNotice
    >
      <InfoSection title="1. Taraflar ve platformun rolü">
        <p>
          Komşudan, çamaşır yıkama hizmeti almak isteyen müşterilerle bu hizmeti evinde veren komşuları
          (hizmet veren) bir araya getiren bir <strong>aracı platformdur</strong>. Hizmeti hizmet veren
          sunar; Komşudan eşleştirme, takvim, kod, mesaj ve cüzdan altyapısını sağlar. Pilot yalnız Ankara
          Çukurambar’da ve yalnız çamaşır yıkama (yıkama, yıkama+katlama, yıkama+ütü+katlama) için geçerlidir.
        </p>
      </InfoSection>

      <InfoSection title="2. Hesap">
        <ul>
          <li>Hesap cep telefonu ve SMS koduyla açılır; ad soyad doğrulanır ve cihaz kilidi bağlanır.</li>
          <li>Tek hesapla hem müşteri hem hizmet veren olabilirsin; hesabın ve kodların sende kalır.</li>
          <li>Hesabını Hesap ekranından silebilirsin. Açık siparişin veya bekleyen bakiyen varsa silme yapılamaz.</li>
        </ul>
      </InfoSection>

      <InfoSection title="3. Alım ve teslim: eve girilmez">
        <ul>
          <li>
            Alım için iki yöntem vardır ve sipariş verirken seçilir: hizmet veren alım penceresinde müşterinin
            kapısına gelip çamaşırı alır <strong>ya da</strong> müşteri çamaşırı alım penceresinde hizmet verenin
            kapısına götürür. Temiz çamaşırı her iki yöntemde de hizmet veren müşterinin kapısına getirir.
          </li>
          <li>
            Hizmet veren müşterinin, müşteri de hizmet verenin evine girmez; çamaşır her zaman kapıda, yüz yüze
            el değiştirir. Müşteri götürmeyi seçtiyse hizmet verenin kapı konumu yalnız o siparişin alımı için
            yol tarifinde gösterilir.
          </li>
          <li>
            Alımda (hangi kapıda olursa olsun) hizmet veren çamaşırı sayar, fotoğraflar ve boyu girer; müşteri alım özetini onaylar ve
            telefonundaki <strong>alım kodunu</strong> söyler.
          </li>
          <li>
            Kapıda belirlenen boy siparişteki boydan büyükse fiyat farkını müşteri onaylamadan alım
            tamamlanamaz; onaylamazsan sipariş ücretsiz iptal edilir.
          </li>
          <li>
            Teslimde müşteri, telefonundaki tek kullanımlık <strong>teslim kodunu</strong> verir; hizmet veren
            teslim fotoğrafı çeker. Kod deneme sınırlıdır; sınır aşılırsa kod yenilenir ve sonunda kilitlenir.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="4. Sipariş, kabul ve teslim günü">
        <ul>
          <li>
            Alım için 2 saatlik pencereyi sen seçersin; teslim gününü sistem paket süresine ve hizmet verenin
            kapasitesine göre hesaplar, teslim saat penceresini sen seçersin.
          </li>
          <li>
            Hizmet veren talebe standartta 45 dakika, acilde 15 dakika içinde cevap verir. Cevap gelmezse ya da
            alım penceresine 1 saat kala kabul edilmemişse talep otomatik reddedilir ve rezerv serbest kalır.
          </li>
          <li>Kapasite ve kesin teslim tarihi kabulde belirlenir.</li>
          <li>
            Kabul edilen siparişte çamaşır alım penceresi bitiminden 2 saat sonrasına kadar el değiştirmezse
            sipariş ücretsiz iptal olur ve rezerv serbest kalır: kapıdan alımda hizmet veren gelmemiş, müşterinin
            götüreceği siparişte müşteri götürmemiş sayılır.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="5. İptal ve iade">
        <ul>
          <li>Hizmet veren kabul etmeden önce siparişi ücretsiz iptal edebilirsin.</li>
          <li>Kabulden sonra, alım kapıda onaylanana kadar iptal yine ücretsizdir.</li>
          <li>
            Hizmet veren teslim tarihini gerekçeyle ileri alabilir; toplam erteleme ilk söz verilen tarihten en
            fazla 72 saattir. Tarih ertelenirse siparişi ücretsiz iptal edebilirsin.
          </li>
          <li>
            Hizmet veren, alım onaylanmadan önce siparişi gerekçe yazarak reddedebilir. İptal ve redlerde
            rezerv tutarı cüzdanına geri döner; komisyon alınmaz.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="6. Acil teslim">
        <ul>
          <li>
            Acil teslim yalnız bugün alım için ve acil kontenjanı olan hizmet verenlerde seçilebilir; fiyat
            normal fiyatın %40 fazlasıdır.
          </li>
          <li>Teslim, alım penceresinin başlangıcından itibaren 24 saat içinde yapılır; acil sipariş ertelenemez.</li>
          <li>24 saat kaçırılırsa acil ek ücret kısmı teslimde cüzdanına iade edilir.</li>
        </ul>
      </InfoSection>

      <InfoSection title="7. Kodsuz teslim ve itiraz">
        <ul>
          <li>
            Kapıda kimse yoksa hizmet veren kodsuz teslim talebi açar (fotoğraf, konum, saat). Bu durumda
            müşterinin <strong>24 saat itiraz hakkı</strong> vardır.
          </li>
          <li>
            İtiraz açılırsa hizmet verenin kazancı bekletilir ve karar yönetim tarafından verilir: ya teslim
            onaylanır ya da sipariş kodlu teslime döner.
          </li>
          <li>Tamamlanmış siparişte kazanç bakiyeye geçmeden itiraz açılırsa kazanç yine bekletilir.</li>
        </ul>
      </InfoSection>

      <InfoSection title="8. Ödeme ve cüzdan (pilotta simülasyon)">
        <ul>
          <li>
            <strong>Pilotta tüm ödemeler simülasyondur;</strong> gerçek para çekilmez, kart bilgisi alınmaz.
          </li>
          <li>
            Sipariş tutarı cüzdanından rezerve edilir; kapıda boy kesinleşince rezerv güncellenir, teslim kodu
            girilince tahsil edilir. Müşteriden ek hizmet bedeli alınmaz.
          </li>
          <li>
            Komşudan, müşterinin ödediği toplamdan %10 komisyon ayırır; net tutar hizmet verenin bekleyen
            bakiyesine düşer ve 24 saat sonra kullanılabilir olur.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="9. Hizmet veren yükümlülükleri ve askıya alma">
        <ul>
          <li>Hizmet veren, kapasitesini, çalışma günlerini ve fiyatlarını doğru tutmakla yükümlüdür.</li>
          <li>Çamaşırı özenle yıkar, hasar varsa fotoğrafla bildirir, söz verilen günde teslim eder.</li>
          <li>
            Cevapsızlık, gecikme veya şikâyet durumunda Hizmet Admini hesabı askıya alabilir. Askıdaki hizmet
            veren listede görünmez ve yeni sipariş alamaz; açık siparişleri tamamlanır.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="10. Kullanım kuralları ve sorumluluk">
        <ul>
          <li>Mesajlarda hakaret, taciz ve platform dışı ödeme teklifi yasaktır; mesajlar şikâyet edilebilir.</li>
          <li>Değerli eşya, para veya tehlikeli madde çamaşırla teslim edilmemelidir.</li>
          <li>
            Komşudan aracı olduğundan hizmetin kendisinden doğan zararlarda öncelikle hizmet veren sorumludur;
            Komşudan uyuşmazlıkta kayıtları ve fotoğrafları sunarak çözüme yardım eder.
          </li>
        </ul>
      </InfoSection>

      <InfoSection title="11. Değişiklik ve iletişim">
        <p>
          Koşullar değişirse yeni sürüm bir sonraki girişte onayına sunulur. Kişisel veriler için{" "}
          <Link href="/kvkk" className="underline">
            KVKK Aydınlatma Metni
          </Link>
          ’ne bakabilir, sorularını{" "}
          <Link href="/yardim#destek" className="underline">
            Destek formu
          </Link>{" "}
          ile iletebilirsin.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
