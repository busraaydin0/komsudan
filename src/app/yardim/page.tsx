import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { InfoPage, InfoSection } from "@/components/info/InfoPage";
import { SupportForm } from "@/components/info/SupportForm";

export const metadata: Metadata = {
  title: "Yardım ve SSS — Komşudan",
  description: "Komşudan’da sipariş, teslim kodu, iptal, acil teslim, cüzdan ve hizmet verme hakkında sık sorulanlar.",
};

type Faq = { q: string; a: ReactNode };

const CUSTOMER: Faq[] = [
  {
    q: "Nasıl sipariş veririm?",
    a: "Haritada yakındaki bir komşuyu seç, paketi (yıkama, yıkama+katlama veya yıkama+ütü+katlama) ve boyu (Küçük ≈ yarım makine, Orta ≈ 1, Büyük ≈ 2 makine) belirle, çamaşırı komşunun kapından mı alacağını yoksa senin mi onun kapısına götüreceğini, 2 saatlik alım penceresini ve teslim saatini seç. Tutar cüzdanından rezerve edilir; komşun kabul edince sipariş kesinleşir.",
  },
  {
    q: "Teslim günü nasıl hesaplanır?",
    a: "Teslim gününü sistem hesaplar: alımdan itibaren yıkama ve yıkama+katlama 48 saat, ütülü paket 72 saat, yorgan/battaniye eklenirse +24 saat. Hizmet verenin çalışma günleri ve günlük makine kapasitesi dolarsa iş sonraki günlere yayılır, teslim yine tek seferde yapılır. Sipariş anındaki tarih tahminidir, kabulde kesinleşir. Saat penceresini sen seçersin.",
  },
  {
    q: "Çamaşırı kendim götürebilir miyim?",
    a: "Evet. Sipariş verirken “Ben götürüp bırakayım”ı seçersen alım penceresinde çamaşırı hizmet verenin kapısına sen götürürsün; yol tarifi sana çıkar, bina ve zil için Mesajlar’dan yazabilirsin. Kapıda çamaşır sayılıp fotoğraflanır ve alım kodunu sen söylersin. Temiz çamaşırı her iki yöntemde de hizmet veren senin kapına getirir.",
  },
  {
    q: "Alım ve teslim kodu ne işe yarar?",
    a: "Kodlar senin telefonunda durur, hizmet veren kapıda girer. Alımda çamaşır sayılıp fotoğraflanır, özeti onaylarsın ve alım kodunu söylersin. Teslimde tek kullanımlık teslim kodunu verirsin; kod yalnız sipariş hazır olduğunda çalışır. Kodu kimseyle önceden paylaşma.",
  },
  {
    q: "Kapıda boy değişirse ne olur?",
    a: "Hizmet veren çamaşırı görünce daha büyük boy girerse yeni fiyat ekranına düşer; sen onaylamadan alım tamamlanamaz. Onaylarsan rezerv yeni tutara güncellenir (bakiye yetmezse yükleme istenir). Onaylamazsan siparişi ücretsiz iptal edebilirsin.",
  },
  {
    q: "İptal ve iade nasıl işler?",
    a: "Hizmet veren kabul etmeden önce ve kabulden sonra alım kapıda onaylanana kadar iptal ücretsizdir. Hizmet veren teslim tarihini ertelediyse (toplamda en fazla 72 saat) yine ücretsiz iptal edebilirsin. Alım penceresinin bitiminden 2 saat sonrasına kadar çamaşır el değiştirmezse (komşun gelmezse ya da götürmeyi seçtiysen sen götürmezsen) sipariş kendiliğinden ücretsiz iptal olur. İptal ve redlerde rezerv cüzdanına döner.",
  },
  {
    q: "Acil teslim nedir?",
    a: "Bugün alım için, acil kontenjanı olan komşularda seçilebilir. Fiyat %40 fazladır ve teslim, alım penceresinin başlangıcından itibaren 24 saat içinde yapılır. 24 saat kaçarsa acil ek ücret kısmı teslimde cüzdanına iade edilir. Acil sipariş ertelenemez.",
  },
  {
    q: "Kapıda değildim, kodsuz teslim edildi. İtiraz edebilir miyim?",
    a: "Evet. Hizmet veren kodsuz teslim talebi açtığında (fotoğraf, konum ve saatle) 24 saat içinde sipariş ekranından itiraz edebilirsin. İtiraz açıkken hizmet verenin kazancı bekletilir; yönetim kayıtlara bakıp karar verir.",
  },
  {
    q: "Cüzdan ve rezerv ne demek?",
    a: "Pilotta ödemeler simülasyondur; gerçek para çekilmez. Cüzdanına (simüle) yükleme yaparsın; sipariş verince tutar rezerve olur, yani harcanmaz ama kullanılamaz. Teslim kodu girilince rezerv tahsil edilir; iptal ve redde geri döner. Müşteriden ek hizmet bedeli alınmaz.",
  },
];

const PROVIDER: Faq[] = [
  {
    q: "Nasıl hizmet veren olurum?",
    a: "Hizmet sekmesinden keşif adımını aç, “Hizmet vermek istiyorum”u işaretle ve çamaşır paketlerini, fiyatlarını kaydet. Kartın haritada görünür. Aynı hesapla müşteri olarak da sipariş verebilirsin.",
  },
  {
    q: "Müşteri çamaşırı kendisi getirirse ne yapmalıyım?",
    a: "Sipariş kartında alım yöntemi yazar. Müşteri getirecekse alım penceresinde kapında ol; çamaşırı say, fotoğrafla ve müşterinin söylediği alım kodunu gir. Müşteri pencerenin bitiminden 2 saat sonrasına kadar gelmezse sipariş ücretsiz iptal olur. Teslimi her iki yöntemde de sen müşterinin kapısına yaparsın.",
  },
  {
    q: "Kapasiteyi nasıl ayarlarım?",
    a: "Kapasite makine cinsindendir: günlük makine sayını, çalışma günlerini ve tek siparişte alabileceğin üst sınırı girersin. İstersen günlük kapasitenin bir kısmını acil kontenjan olarak ayırırsın; kontenjan 0 ise acil sipariş gelmez. Kapasite sipariş kabul edildiğinde ayrılır.",
  },
  {
    q: "Talebe ne kadar sürede cevap vermeliyim?",
    a: "Standart talepte 45, acilde 15 dakika. Süre dolarsa ya da alım penceresine 1 saat kala kabul etmediysen talep otomatik reddedilir. Sık cevapsızlık ve gecikme aylık profilinde görünür; yönetim hesabı askıya alabilir.",
  },
  {
    q: "Teslim tarihini erteleyebilir miyim?",
    a: "Gerekçe yazarak 24–72 saat arası erteleyebilirsin; toplam erteleme ilk söz verilen tarihten en fazla 72 saattir. Ertelemede müşteri ücretsiz iptal edebilir. Acil siparişler ertelenemez.",
  },
  {
    q: "Kazancım ne zaman bakiyeye geçer?",
    a: "Teslim kodu girildiğinde müşterinin ödediği toplamdan %10 komisyon ayrılır, kalan tutar bekleyen bakiyene düşer ve 24 saat sonra kullanılabilir olur. Bu sürede açılan itirazda kazanç karar verilene kadar bekletilir.",
  },
];

const ACCOUNT: Faq[] = [
  {
    q: "Hesabımı nasıl silerim?",
    a: (
      <>
        Hesap sekmesindeki <strong>Hesabı kapat</strong> bölümünden. Telefonun, adın, profilin ve
        oturumların silinir; geçmiş siparişler adsız kalır. Açık siparişin veya bekleyen bakiyen varken silme
        yapılamaz. Kullanılabilir bakiyen varsa önce çekmen ya da vazgeçtiğini açıkça onaylaman istenir. Uygulamadan
        hizmet veren olduysan da hesabını silebilirsin; kartın haritadan kalkar. Yalnız davetli pilot hizmet veren
        hesapları için Destek’e yaz. Ayrıntı:{" "}
        <Link href="/kvkk" className="underline">
          KVKK Aydınlatma Metni
        </Link>
        .
      </>
    ),
  },
];

function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="divide-y divide-[var(--line)]">
      {items.map((f) => (
        <details key={f.q} className="group py-3">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
            {f.q}
            <span aria-hidden className="text-[var(--muted)] transition-transform group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{f.a}</div>
        </details>
      ))}
    </div>
  );
}

export default function HelpPage() {
  return (
    <InfoPage title="Yardım ve SSS" lead="Sık sorulanlar ve Destek ile iletişim.">
      <InfoSection title="Müşteri">
        <FaqList items={CUSTOMER} />
      </InfoSection>
      <InfoSection title="Hizmet veren">
        <FaqList items={PROVIDER} />
      </InfoSection>
      <InfoSection title="Hesap">
        <FaqList items={ACCOUNT} />
      </InfoSection>
      <section id="destek" className="scroll-mt-6 rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
        <h2 className="font-[family-name:var(--font-display)] text-xl">Destek ile iletişim</h2>
        <p className="mt-1 mb-4 text-sm text-[var(--muted)]">
          Cevabını bulamadıysan yaz. Giriş yapmış olman gerekir; saatte en fazla 5 talep gönderebilirsin.
        </p>
        <SupportForm />
      </section>
    </InfoPage>
  );
}
