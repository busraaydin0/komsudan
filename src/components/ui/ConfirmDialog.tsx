"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "@/lib/useBackClose";

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger": geri alınamaz işlem (kırmızı buton). */
  tone?: "default" | "danger";
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

/**
 * Tarayıcının ham `confirm()` penceresi yerine uygulama içi onay.
 * Kullanım: `const [confirm, confirmDialog] = useConfirm();` → JSX'e `{confirmDialog}`; `if (!(await confirm({...}))) return;`
 */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...opts, resolve });
      }),
    [],
  );

  const close = useCallback(
    (ok: boolean) => {
      pending?.resolve(ok);
      setPending(null);
    },
    [pending],
  );

  return [confirm, pending ? <ConfirmDialog key="confirm" {...pending} onClose={close} /> : null];
}

function ConfirmDialog({
  title,
  body,
  confirmLabel = "Onayla",
  cancelLabel = "Vazgeç",
  tone = "default",
  onClose,
}: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Telefonun geri tuşu = Vazgeç.
  useBackClose(true, () => onClose(false));

  useEffect(() => {
    // Geri alınamaz işlemde odak "Vazgeç"te: yanlışlıkla Enter/Git onaylamasın.
    (tone === "danger" ? cancelRef : okRef).current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, tone]);

  // body'ye taşınır: sekme kapsayıcıları (z-10) kendi yığın bağlamını kurduğu için alt sekme çubuğu
  // (z-50) aksi hâlde diyaloğun düğmelerini örtüyordu.
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
      <button
        type="button"
        aria-label={cancelLabel}
        className="absolute inset-0 bg-[rgba(28,23,18,0.4)]"
        onClick={() => onClose(false)}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="k-confirm-title"
        className="k-rise relative w-full max-w-sm rounded-3xl bg-[var(--card)] p-5 shadow-[var(--shadow-pop)] ring-1 ring-[var(--line)]"
      >
        <h2 id="k-confirm-title" className="font-[family-name:var(--font-display)] text-xl">
          {title}
        </h2>
        {body ? <div className="mt-2 text-sm text-[var(--muted)]">{body}</div> : null}
        <div className="mt-5 flex gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onClose(false)}
            className="k-press min-h-11 flex-1 rounded-full py-2.5 text-sm ring-1 ring-[var(--line)]"
          >
            {cancelLabel}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => onClose(true)}
            className={`k-press min-h-11 flex-1 rounded-full py-2.5 text-sm font-medium text-white ${
              tone === "danger" ? "bg-[var(--load-full)]" : "bg-[var(--teal)]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
