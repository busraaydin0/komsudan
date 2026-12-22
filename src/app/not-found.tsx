import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Sayfa bulunamadı — Komşudan" };

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--paper)] px-5">
      <div className="w-full max-w-sm rounded-3xl bg-[var(--card)] p-6 text-center shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
        <p className="text-xs tracking-wide text-[var(--muted)] uppercase">404</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl">Bu sayfa bulunamadı</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Bağlantı eski olabilir ya da sayfa taşınmış olabilir.</p>
        <Link
          href="/"
          className="k-press mt-5 block w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white"
        >
          Ana sayfaya dön
        </Link>
        <Link href="/yardim" className="mt-3 block text-xs text-[var(--muted)]">
          Yardım / SSS
        </Link>
      </div>
    </div>
  );
}
