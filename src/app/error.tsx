"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--paper)] px-5">
      <div className="w-full max-w-sm rounded-3xl bg-[var(--card)] p-6 text-center shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
        <h1 className="font-[family-name:var(--font-display)] text-2xl">Bir şeyler ters gitti</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Beklenmeyen bir hata oldu. Siparişlerin ve cüzdanın etkilenmedi; tekrar deneyebilirsin.
        </p>
        {error.digest && <p className="mt-2 text-[11px] text-[var(--muted)]">Hata kodu: {error.digest}</p>}
        <button
          type="button"
          onClick={() => retry()}
          className="k-press mt-5 w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white"
        >
          Tekrar dene
        </button>
        <Link href="/" className="mt-3 block w-full rounded-full py-2.5 text-sm ring-1 ring-[var(--line)]">
          Ana sayfaya dön
        </Link>
      </div>
    </div>
  );
}
