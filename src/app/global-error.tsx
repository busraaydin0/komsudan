"use client";

/** Kök layout çöktüğünde: global stiller yüklenmez, renkler satır içi. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="tr">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f3ece1",
          color: "#1c1712",
          fontFamily: "system-ui, sans-serif",
          padding: "1.25rem",
        }}
      >
        <title>Hata — Komşudan</title>
        <div
          style={{
            maxWidth: 360,
            width: "100%",
            background: "#fbf7f0",
            border: "1px solid #e0d4c4",
            borderRadius: 24,
            padding: 24,
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: 22, margin: 0 }}>Komşudan şu an açılamadı</h1>
          <p style={{ fontSize: 14, color: "#6b5e52" }}>
            Beklenmeyen bir hata oldu. Biraz sonra tekrar dene.
            {error.digest ? ` (Hata kodu: ${error.digest})` : ""}
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              width: "100%",
              border: 0,
              borderRadius: 999,
              padding: "12px 0",
              background: "#c45c26",
              color: "#fff",
              fontSize: 14,
              marginTop: 8,
            }}
          >
            Tekrar dene
          </button>
          {/* Kök layout çöktüğü için istemci yönlendirmesi yerine tam sayfa yükleme. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ display: "block", marginTop: 12, fontSize: 14, color: "#1a6b63" }}>
            Ana sayfaya dön
          </a>
        </div>
      </body>
    </html>
  );
}
