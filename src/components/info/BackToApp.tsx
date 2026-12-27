"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { appReturnUrl } from "@/lib/appReturn";

/** Bilgi sayfasından uygulamada kalınan sekmeye dönüş (Hesap'tan gelindiyse Hesap'a). */
export function BackToApp() {
  const [href, setHref] = useState("/");
  useEffect(() => {
    setHref(appReturnUrl());
  }, []);
  return (
    <Link
      href={href}
      className="-mr-2 inline-flex min-h-11 items-center rounded-full px-2 text-sm text-[var(--teal)]"
    >
      ← Uygulamaya dön
    </Link>
  );
}
