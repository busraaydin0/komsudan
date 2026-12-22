import type { Metadata } from "next";
import Link from "next/link";
import pkg from "../../../package.json";
import { InfoPage, InfoSection } from "@/components/info/InfoPage";

export const metadata: Metadata = {
  title: "Hakkında — Komşudan",
  description: "Komşudan: Çukurambar’da komşudan çamaşır yıkama. Bitirme projesi pilotu.",
};

export default function AboutPage() {
  return (
    <InfoPage title="Hakkında" lead="Bitirme projesi · Çukurambar pilotu">
      <InfoSection title="Komşudan">
        <p>
          Çamaşırını eve kimse girmeden, kapıda yüz yüze teslimle yakındaki bir komşuya bırak; yıkansın,
          katlansın, ütülensin, kapına dönsün. Pilot yalnız Ankara Çukurambar’da ve yalnız çamaşır yıkama için
          çalışır; ödemeler simülasyondur.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-[var(--sand)] px-3 py-2">
            <dt className="text-xs text-[var(--muted)]">Uygulama</dt>
            <dd>Komşudan</dd>
          </div>
          <div className="rounded-2xl bg-[var(--sand)] px-3 py-2">
            <dt className="text-xs text-[var(--muted)]">Sürüm</dt>
            <dd className="tabular-nums">v{pkg.version}</dd>
          </div>
        </dl>
      </InfoSection>
      <InfoSection title="Teknoloji">
        <ul>
          <li>Next.js (App Router) + React 19, Tailwind CSS 4; telefona eklenebilen web uygulaması (PWA).</li>
          <li>SQLite (better-sqlite3) ve sıralı SQL migration’ları; zod ile istek doğrulama.</li>
          <li>SMS kodu + JWT oturum, cihaz kilidi (WebAuthn passkey); MapLibre + OpenFreeMap harita.</li>
          <li>Kapasite makine birimiyle planlanır; teslim günü sistem tarafından hesaplanır.</li>
        </ul>
      </InfoSection>
      <InfoSection title="Bağlantılar">
        <ul>
          <li>
            <Link href="/yardim" className="underline">
              Yardım / SSS ve Destek
            </Link>
          </li>
          <li>
            <Link href="/kvkk" className="underline">
              KVKK Aydınlatma Metni
            </Link>
          </li>
          <li>
            <Link href="/kosullar" className="underline">
              Kullanım Koşulları
            </Link>
          </li>
        </ul>
      </InfoSection>
    </InfoPage>
  );
}
