"use client";

/** Çoklu seçim kartı: seçiliyken dolu onay işareti + "Seçili" etiketi (yalnız çerçeve rengi yetmiyor). */
export function OnboardingRoleCard({
  on,
  title,
  hint,
  onClick,
}: {
  on: boolean;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onClick}
      className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition-colors ${
        on ? "bg-[var(--sand)] ring-2 ring-[var(--clay)]" : "bg-[var(--paper)] ring-[var(--line)]"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[12px] font-bold ${
          on ? "bg-[var(--clay)] text-white" : "ring-1 ring-[var(--muted)]"
        }`}
      >
        {on ? "✓" : ""}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-medium">
          {title}
          {on ? <span className="text-[10px] font-medium tracking-wide text-[var(--clay)] uppercase">Seçili</span> : null}
        </span>
        <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span>
      </span>
    </button>
  );
}
