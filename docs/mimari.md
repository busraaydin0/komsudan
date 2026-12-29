# Komşudan — mimari (çamaşır pilot)

Tek ürün: **Çamaşır Yıkama**, Çukurambar pilotu. Eve girilmez; teslim **kapı** (`drop: "kapi"`). Tutar ve sipariş durumu istemciden alınmaz.

## Katmanlar

```
src/app/api/**/route.ts  →  src/lib/validation  →  src/lib/services  →  src/lib/db
```

| Dizin | Sorumluluk |
|--------|------------|
| `src/app/api/` | HTTP, auth, zod, JSON zarfı (`lib/http/response`). İş kuralı ve SQL yok. |
| `src/lib/validation/` | Zod şemaları, `parseBody`. |
| `src/lib/services/` | Sipariş SM, fiyat, sağlayıcı, ödeme, katalog, foto, bildirim. |
| `src/lib/db/` | `better-sqlite3`, migration, sorgular. |
| `src/lib/auth/` | JWT, OTP, `requireAuth`, `routeAccount`. |
| `src/lib/moderation/` | Mesaj moderasyonu. |
| `src/lib/laundry/` | Pilot sabitleri: paket (`yikama` / `katlama` / `tam`), boy, ek, pilot alanı. **Kategori registry yok.** |
| `src/components/` | PWA; büyük ekranlar `components/laundry/**`. |
| `src/lib/types.ts` | Paylaşılan tipler. |

`src/server/` kullanılmaz (tarihsel; silindi).

Cevap zarfı: `{ "data": … }` veya `{ "error": { "code", "message" } }`.

## Veri modeli (özet)

Migration zinciri: `db/migrations/0001_….sql` (şema), `0002` (kapasite düzeltmesi), `0003` (eski çok-kategori tablo/kayıt temizliği), `0004` (cüzdan kademeleri), `0005` (Hizmet Admini / askı / audit). İlk açılışta migrate + seed (`src/lib/db/seed.ts`, `seedCatalogData.ts`).

- **users** — telefon, rol (`customer` / `provider` / `admin` / `service_admin`), `super_admin` bayrağı, onboarding, tercihler (`preferred_category_ids` pilot için `["camasir"]`).
- **providers** — `id` + JSON `payload` (liste kartı); **provider_profiles**, **service_packages**, **provider_prices**, **provider_addon_prices**, kapasite günleri.
- **orders** — durum, boy, makine birimi, fiyat, ödeme durumu, handoff alanları.
- **order_items** — boy + ek satırları.
- **appointments** — alım/teslim pencereleri.
- **payments**, **wallets**, **wallet_ledger**, **wallet_pending_earnings** — simüle authorize/capture + kademeli bakiye.
  `wallets.balance` kullanılabilir, `reserved` sipariş rezervi, `pending` teslim sonrası bekleyen kazanç. Hold: balance→reserved; iptal: reserved→balance; teslimde müşteri reserved düşer, hizmet veren `pending` + net (%10 komisyon düşülmüş). 24 saat sonra `pending`→`balance` (`wallet_pending_earnings.available_at`). Her hareket `wallet_ledger`.
- **reviews**, **disputes**, **messages**, **notifications**, **order_photos**.
- **provider_profiles.suspended / suspended_at / suspended_reason** — Hizmet Admini askısı (keşif dışı, yeni sipariş yok).
- **admin_audit** — askı/açma (kim, ne, neden, ne zaman).

SQLite: WAL, `foreign_keys=ON`, migrate/seed yalnızca process ilk açılışında.

## Sipariş durum makinesi

Kaynak: `src/lib/status.ts`, geçişler `canTransition` + `src/lib/services/orderService.ts` (`applyStatus`).

Durumlar (İngilizce id, UI Türkçe; spec eşlemesi `docs/URUN_REFERANS_v0.3.md` §3): `pending` → `accepted` → `dropped_off` (PICKUP) → `washing` → `ironing` → `ready` → `completed`; yan: `rejected`, `cancelled`, `disputed`.

`ready` hem READY hem RETURNING’dir; teslim kodu bu aşamada aktif.

`admin_pending`: kodsuz teslim için ek durum, yeni yaşam döngüsü değil, terminal değil (`ready` → `admin_pending` → `completed` | `disputed`; süper admin kararına kadar bekleme).

Paket `tam` için ütü adımı (`ironing`) takip çizgisinde görünür.

## Kararlar

| Konu | Karar |
|------|--------|
| Deploy | Kalıcı `next start`; Vercel/serverless yok (SQLite tek dosya). |
| Ölçek | İleride Turso/Postgres; SQL yalnız `src/lib/db/`. |
| Kategori | Sabit çamaşır; `/api/categories` ve `service_categories` tablosu yok. |
| Fiyat | Sunucuda `provider_prices` + `quoteLaundry`; istemci tutar göndermez. Acil zam `EXPRESS_BUMP` (0.40) yalnız `orders.express`; paket `express_surcharge_pct` fiyatı etkilemez. |
| Acil (3a + 3b-lite) | Müşteri anahtarı; katalog `express`; alım bugün; teslim alım+24 sa; cevap 15 dk. Kota `express_quota` / `used_express_units` (K-010). Liste ve create: kalan kota. Geciken acilde zam iadesi (`express_refund`). 18:00 dönüşü (BR-025) uygulanmaz. |
| Keşif | Harita + `/api/catalog`; onboarding rol/konum/offer. |
| Kapı yolu | `POST /api/orders/[id]/door-route`: hedefi sunucu seçer. `provider_picks` + `accepted` ve her `ready` yıkayana, müşteri kapısı. `customer_drops` + `accepted` müşteriye, yıkayan kapısı. İstemci hedef göndermez. Yol tarifi isteğe bağlı; alım kodu ve yıkamaya geçiş konuma varış beklemez. |
| Kendine sipariş (K-011) | `createOrder`: `user_id === provider_id` → 403 `SELF_ORDER`. Keşif `providersLive(viewerId)` kendi kartını gizler. `ALLOW_SELF_ORDER=1` yalnız `NODE_ENV !== production`. |
| Sipariş yetkisi (K-012/K-013) | İşlem bazlı; `REQUIRE_PROVIDER_TO_MUTATE` yok. Kimlik: `user.id === orders.provider_id` veya `user_id`. Sipariş mutasyonu: hizmet veren **veya** `super_admin` bayrağı. Veren: kabul, red, alım/teslim kodu, washing/ironing/ready, erteleme, iş fotoğrafı. Müşteri: alım özeti, boy artışı, iptal, yorum, uyuşmazlık açma. Mesaj: iki taraf. Görme: yalnız taraf veya super_admin. Yanlış işlem 403 `FORBIDDEN` “Bu işlemi yapma yetkiniz yok.” `ALLOW_SELF_ORDER` açıkken aynı hesap her iki kimliği de taşır. |
| Roller (K-013) | Aşağıdaki matris. Rol ve `super_admin` yalnız DB’den; HTTP/OTP/profil gövdesi rol yazamaz. `requireAuth` içinde `role===admin` bypass yok. |
| Yönetim | `GET /api/admin/providers`, `GET /api/admin/providers/[id]/monthly?month=`, `GET /api/admin/kpi?month=`, `POST /api/admin/providers/[id]/suspend`. Yetki `requireStaffAdmin` (`service_admin` veya `super_admin`). Admin hesabı: `npm run admin:create` (production’da da, audit + cüzdan). Demo admin/passkey yalnız `NODE_ENV !== production`. |
| Fotoğraf yükleme | JPEG/PNG/WebP, 2,5 MB. iOS `filename*` Node form parser’ını düşürür; sunucu başlığı sadeleştirir. |
| OTP | Geliştirmede `demoCode`; prod’da gerçek SMS henüz yok. |
| TypeScript | `strict: true`; `any` / `@ts-ignore` yok (knip + `npm run check`). |

### Rol matrisi (K-013)

| | Müşteri | Veren | `service_admin` | `super_admin` (`role=admin` + bayrak) |
|--|---------|-------|-----------------|----------------------------------------|
| Keşif / sipariş oluşturma | evet | evet (başkasına) | hayır `ADMIN_CANNOT_ORDER` | hayır `ADMIN_CANNOT_ORDER` |
| `/api/admin/*` (liste, aylık, KPI, askı) | hayır | hayır | evet | evet |
| Sipariş durumu, kod, foto, erteleme | hayır (kendi iptal/özet hariç) | kendi işi | hayır 403 | evet |
| Ödeme yükleme / çekim | kendi cüzdanı | kendi cüzdanı | hayır 403 | evet |
| Kodsuz teslim kararı | hayır | talep açar | hayır | evet |
| `/api/providers/me/*` | hayır | evet | hayır | hayır |
| UI | Harita/Sipariş/… | + Hizmet | yalnız Yönetim + Hesap | yalnız Yönetim + Hesap |

Performans ölçümü: `docs/performans.md`, `npm test -- src/lib/perf/benchmark.test.ts`.
