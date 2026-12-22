import Link from "next/link";

const LINKS = [
  { href: "/yardim", label: "Yardım / SSS" },
  { href: "/yardim#destek", label: "Destek’e yaz" },
  { href: "/yardim#taleplerim", label: "Destek taleplerim ve yanıtlar" },
  { href: "/kvkk", label: "KVKK Aydınlatma Metni" },
  { href: "/kosullar", label: "Kullanım Koşulları" },
  { href: "/hakkinda", label: "Hakkında" },
] as const;

export function HelpLinksCard() {
  return (
    <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Yardım ve bilgi</h2>
      <ul className="mt-2 divide-y divide-[var(--line)]">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex items-center justify-between py-3 text-sm">
              {l.label}
              <span aria-hidden className="text-[var(--muted)]">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
