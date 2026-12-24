import Link from "next/link";
import type { ReactNode } from "react";
import { KomsudanLogo } from "@/components/KomsudanLogo";
import { BackToApp } from "@/components/info/BackToApp";

export const INFO_LINKS = [
  { href: "/yardim", label: "Yardım / SSS" },
  { href: "/kvkk", label: "KVKK Aydınlatma Metni" },
  { href: "/kosullar", label: "Kullanım Koşulları" },
  { href: "/hakkinda", label: "Hakkında" },
] as const;

/** Statik bilgi sayfaları (KVKK, koşullar, yardım, hakkında) için ortak iskelet. */
export function InfoPage({
  title,
  lead,
  pilotNotice = false,
  updated,
  children,
}: {
  title: string;
  lead?: string;
  pilotNotice?: boolean;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-[var(--paper)] px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Komşudan ana sayfa">
            <KomsudanLogo />
          </Link>
          <BackToApp />
        </div>
        <h1 className="mt-6 font-[family-name:var(--font-display)] text-3xl leading-tight">{title}</h1>
        {lead && <p className="mt-2 text-sm text-[var(--muted)]">{lead}</p>}
        {updated && <p className="mt-1 text-xs text-[var(--muted)]">Son güncelleme: {updated}</p>}
        {pilotNotice && (
          <p className="mt-4 rounded-2xl bg-[var(--sand)] px-4 py-3 text-sm ring-1 ring-[var(--line)]">
            <strong>Bitirme projesi / pilot — hukuki danışmanlık yerine geçmez.</strong> Bu metin Komşudan
            Çukurambar pilotunun gerçek işleyişini anlatmak için hazırlanmıştır; ticari kullanımdan önce bir
            hukukçu tarafından gözden geçirilmelidir.
          </p>
        )}
        <div className="mt-6 space-y-4">{children}</div>
        <nav className="mt-10 flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
          {INFO_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex min-h-10 items-center underline-offset-2 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <h2 className="font-[family-name:var(--font-display)] text-xl">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed [&_li]:ml-4 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </div>
    </section>
  );
}
