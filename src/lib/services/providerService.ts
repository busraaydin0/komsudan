import { publicPersonName } from "@/lib/validation/personName";
import { ApiError } from "@/lib/errors";
import { blockedIdsFor } from "@/lib/services/blockService";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import { PILOT_AREA } from "@/lib/laundry/pilot";
import { dryingBlurb, hasDryerFrom } from "@/lib/drying";
import { haversineKm } from "@/lib/geo/distance";
import { isStaffRole, isSuperAdminUser } from "@/lib/auth/staff";
import { setUserRole } from "@/lib/db/auth";
import {
  catalogProviderExists,
  countSlots,
  getProfile,
  insertCatalogProvider,
  insertSlot,
  listPackages,
  listProfilesInBox,
  listSlots,
  patchCatalogPayload,
  updateProfileFields,
  upsertPackage,
  upsertProfile,
  deactivateOtherPackages,
  type PackageRow,
  type ProfileRow,
  type SlotRow,
} from "@/lib/db/providers";
import { ratingBreakdown, ratingForProvider } from "@/lib/services/reviewService";
import { EXPRESS_BUMP } from "@/lib/pricing";
import { writePackageSizePrices } from "@/lib/db/providerPrices";
import { resolvePackageSizePrices } from "@/lib/laundry/priceGrid";
import type { DropMethod, DryingType, PackageId, Provider, ServicePackage } from "@/lib/types";
import type { AuthUser } from "@/lib/auth/types";

/** Paket fiyatı: orta boy zorunlu; küçük/büyük gelmezse ortadan türetilir. */
type PackagePriceInput = { id: PackageId; orta: number; kucuk?: number; buyuk?: number };

/**
 * Gerçek teklif kaynağı provider_prices ızgarasıdır. Eski price_per_kg / pricePerPiece
 * alanı geriye uyum için orta boy fiyatına eşitlenir.
 */
function savePackagePrices(providerId: string, packages: PackagePriceInput[]) {
  for (const pack of packages) {
    writePackageSizePrices(providerId, pack.id, resolvePackageSizePrices(pack));
  }
}

export type NearbyQuery = {
  lat?: number;
  lng?: number;
  radius?: number;
};

function toPackage(row: PackageRow) {
  return {
    id: row.id,
    providerId: row.provider_id,
    name: row.name,
    pricePerKg: row.price_per_kg,
    minOrderAmount: row.min_order_amount,
    expressAvailable: Boolean(row.express_available),
    expressSurchargePct: row.express_surcharge_pct,
  };
}

function toSlot(row: SlotRow) {
  return {
    id: row.id,
    providerId: row.provider_id,
    dayOfWeek: row.day_of_week,
    startTime: row.start_time,
    endTime: row.end_time,
    deliveryMode: row.delivery_mode,
  };
}

function toPublic(row: ProfileRow, origin?: { lat: number; lng: number }) {
  const live = ratingForProvider(row.user_id, {
    rating: row.rating_avg,
    reviews: row.rating_count,
  });
  const provider = {
    id: row.user_id,
    fullName: row.full_name,
    bio: row.bio ?? "",
    avatarUrl: row.avatar_url,
    neighborhood: row.neighborhood ?? "",
    lat: row.lat,
    lng: row.lng,
    hasDryer: Boolean(row.has_dryer),
    isFounder: Boolean(row.is_founder),
    verificationStatus: row.verification_status,
    status: row.status,
    ratingAvg: live.rating,
    ratingCount: live.reviews,
    rating: ratingBreakdown(row.user_id, live),
    completedOrders: row.completed_orders,
    commissionRate: row.commission_rate,
    packages: listPackages(row.user_id).map(toPackage),
    availability: listSlots(row.user_id).map(toSlot),
    distanceKm: origin
      ? Math.round(haversineKm(origin, { lat: row.lat, lng: row.lng }) * 1000) / 1000
      : undefined,
  };
  return provider;
}

function bbox(lat: number, lng: number, radiusKm: number) {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return {
    south: lat - dLat,
    north: lat + dLat,
    west: lng - dLng,
    east: lng + dLng,
  };
}

export function listNearby(query: NearbyQuery, viewerId?: string | null) {
  const blocked = blockedIdsFor(viewerId);
  const lat = query.lat ?? PILOT_AREA.center.lat;
  const lng = query.lng ?? PILOT_AREA.center.lng;
  const radius = query.radius ?? PILOT_AREA.radiusKm;
  const origin = { lat, lng };
  const rows = listProfilesInBox(bbox(lat, lng, radius));
  return rows
    .map((row) => toPublic(row, origin))
    .filter((p) => (p.distanceKm ?? Infinity) <= radius && !blocked.has(p.id))
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
}

/** Herkese açık profil: reddedilmiş veya askıdaki veren yokmuş gibi (404). */
export function getProviderPublic(id: string) {
  const row = getProfile(id);
  if (!row || row.verification_status === "rejected" || row.suspended) {
    throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  }
  return toPublic(row);
}

/** Verenin kendi paneli (/providers/me/profile): askıda veya duraklatılmış olsa da görür. */
export function getProviderSelf(id: string) {
  const row = getProfile(id);
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  return toPublic(row);
}

/** Yeni sipariş öncesi: duraklatılmış veya doğrulaması reddedilmiş veren sipariş almaz. */
export function assertProviderOrderable(id: string) {
  const row = getProfile(id);
  if (!row) return;
  if (row.status === "paused") {
    throw new ApiError(409, "Bu hizmet veren şu an sipariş almıyor.", "PROVIDER_PAUSED");
  }
  if (row.verification_status === "rejected") {
    throw new ApiError(409, "Bu hizmet veren sipariş alamıyor.", "PROVIDER_REJECTED");
  }
}

export function listProviderPackages(id: string) {
  getProviderPublic(id);
  return listPackages(id).map(toPackage);
}

function assertNotStaffProvider(user: AuthUser) {
  if (isStaffRole(user.role) || isSuperAdminUser(user)) {
    throw new ApiError(403, "Yönetim hesabı hizmet veren olamaz.", "FORBIDDEN");
  }
}

export function requireProvider(user: AuthUser) {
  assertNotStaffProvider(user);
  const row = getProfile(user.id);
  if (!row) throw new ApiError(403, "Hizmet veren profilin yok.", "FORBIDDEN");
  if (user.role !== "provider") {
    setUserRole(user.id, "provider");
  }
  return row;
}

export function patchMyProfile(
  user: AuthUser,
  patch: {
    bio?: string;
    lat?: number;
    lng?: number;
    neighborhood?: string;
    hasDryer?: boolean;
    dryingType?: DryingType;
    status?: "active" | "paused";
    categoryId?: string;
    express?: boolean;
    drops?: DropMethod[];
    packages?: PackagePriceInput[];
  },
) {
  requireProvider(user);
  if (patch.packages) {
    assertUniquePackages(patch.packages);
  }
  const hasDryer =
    patch.hasDryer ?? (patch.dryingType !== undefined ? hasDryerFrom(patch.dryingType) : undefined);
  const row = updateProfileFields(user.id, {
    ...patch,
    hasDryer,
  });
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");

  if (patch.packages) {
    const express = patch.express ?? false;
    for (const pack of patch.packages) {
      const meta = LAUNDRY_PACKAGES.find((p) => p.id === pack.id)!;
      upsertPackage({
        id: `${user.id}:${pack.id}`,
        provider_id: user.id,
        name: meta.title,
        price_per_kg: pack.orta,
        min_order_amount: 0,
        // Fiyat katalog express + EXPRESS_BUMP; bu alanlar fiyatı etkilemez (K-008).
        express_available: express ? 1 : 0,
        express_surcharge_pct: express ? EXPRESS_BUMP : 0,
        is_active: 1,
      });
    }
    deactivateOtherPackages(
      user.id,
      patch.packages.map((p) => `${user.id}:${p.id}`),
    );
    savePackagePrices(user.id, patch.packages);
  }

  const catalogPacks: ServicePackage[] | undefined = patch.packages
    ? patch.packages.map((p) => {
        const meta = LAUNDRY_PACKAGES.find((x) => x.id === p.id)!;
        return { id: p.id, title: meta.title, blurb: meta.blurb, pricePerPiece: p.orta };
      })
    : undefined;
  patchCatalogPayload(user.id, {
    ...(catalogPacks ? { packages: catalogPacks } : {}),
    ...(patch.express !== undefined ? { express: patch.express } : {}),
    ...(patch.drops ? { drops: ["kapi"] as DropMethod[] } : {}),
    ...(patch.dryingType
      ? { dryingType: patch.dryingType, hasDryer: hasDryerFrom(patch.dryingType) }
      : {}),
  });
  return toPublic(row);
}

function assertUniquePackages(packages: { id: PackageId }[]) {
  const ids = new Set(packages.map((p) => p.id));
  if (ids.size !== packages.length) {
    throw new ApiError(400, "Aynı paket iki kez seçilemez.", "VALIDATION_ERROR");
  }
}

const DEFAULT_SLOTS = [
  "Bugün 18:00–19:00",
  "Bugün 19:00–20:00",
  "Yarın 09:00–10:00",
  "Yarın 12:00–13:00",
  "Yarın 18:00–19:00",
];

function ensureDirectoryEntry(
  user: AuthUser,
  input: {
    lat: number;
    lng: number;
    neighborhood: string;
    bio: string;
    hasDryer: boolean;
    packages: ServicePackage[];
    dryingType?: DryingType;
  },
) {
  const neighborhood = input.neighborhood.trim() || PILOT_AREA.label;
  assertNotStaffProvider(user);
  setUserRole(user.id, "provider");
  const existing = getProfile(user.id);
  const bio = existing?.bio?.trim() ? existing.bio : input.bio;
  if (!existing) {
    upsertProfile({
      userId: user.id,
      bio,
      lat: input.lat,
      lng: input.lng,
      neighborhood,
      hasDryer: input.hasDryer,
      isFounder: false,
      ratingAvg: 0,
      ratingCount: 0,
      avatarUrl: user.avatarUrl,
    });
  } else {
    updateProfileFields(user.id, {
      bio,
      lat: input.lat,
      lng: input.lng,
      neighborhood,
      hasDryer: input.hasDryer,
    });
  }

  const drops: DropMethod[] = ["kapi"];
  const payload: Provider = {
    id: user.id,
    name: publicPersonName(user.name || "Komşu"),
    neighborhood,
    loc: { lat: input.lat, lng: input.lng },
    rating: 0,
    reviews: 0,
    packages: input.packages,
    hasDryer: input.hasDryer,
    dryingType: input.dryingType,
    express: false,
    trust: "yeni",
    drops,
    slots: DEFAULT_SLOTS,
    bio,
    avatarUrl: user.avatarUrl,
    workPhotos: [],
    recentReviews: [],
  };

  if (!catalogProviderExists(user.id)) {
    insertCatalogProvider({
      id: user.id,
      payload: { ...payload },
    });
  } else {
    patchCatalogPayload(user.id, {
      packages: input.packages,
      hasDryer: input.hasDryer,
      dryingType: input.dryingType,
      loc: payload.loc,
      neighborhood,
      bio,
      name: payload.name,
      drops,
    });
  }

  if (countSlots(user.id) === 0) {
    for (const day of [1, 2, 3, 4, 5]) {
      insertSlot({
        providerId: user.id,
        dayOfWeek: day,
        startTime: "18:00",
        endTime: "20:00",
        deliveryMode: "door",
      });
    }
  }
  const row = getProfile(user.id);
  if (!row) throw new ApiError(500, "Profil oluşturulamadı.", "INTERNAL");
  return toPublic(row);
}

export function ensureLaundryOffer(
  user: AuthUser,
  input: {
    dryingType: DryingType;
    packages: PackagePriceInput[];
    lat: number;
    lng: number;
    neighborhood: string;
  },
) {
  assertUniquePackages(input.packages);
  const catalogPacks: ServicePackage[] = input.packages.map((pack) => {
    const meta = LAUNDRY_PACKAGES.find((p) => p.id === pack.id);
    if (!meta) throw new ApiError(400, "Paket bulunamadı.", "VALIDATION_ERROR");
    return { id: pack.id, title: meta.title, blurb: meta.blurb, pricePerPiece: pack.orta };
  });
  const row = ensureDirectoryEntry(user, {
    lat: input.lat,
    lng: input.lng,
    neighborhood: input.neighborhood,
    bio: dryingBlurb(input.dryingType),
    hasDryer: hasDryerFrom(input.dryingType),
    packages: catalogPacks,
    dryingType: input.dryingType,
  });
  for (const pack of input.packages) {
    const meta = LAUNDRY_PACKAGES.find((p) => p.id === pack.id)!;
    upsertPackage({
      id: `${user.id}:${pack.id}`,
      provider_id: user.id,
      name: meta.title,
      price_per_kg: pack.orta,
      min_order_amount: 0,
      express_available: 0, // fiyatı etkilemez (K-008)
      express_surcharge_pct: 0,
      is_active: 1,
    });
  }
  deactivateOtherPackages(
    user.id,
    input.packages.map((p) => `${user.id}:${p.id}`),
  );
  savePackagePrices(user.id, input.packages);
  return row;
}

export function ensureServiceOffer(
  user: AuthUser,
  input: {
    categoryId?: string;
    dryingType?: DryingType;
    packages?: PackagePriceInput[];
    lat: number;
    lng: number;
    neighborhood: string;
  },
) {
  void input.categoryId;
  if (!input.dryingType || !input.packages?.length) {
    throw new ApiError(400, "Çamaşır için kurutma tipi ve paket yaz.", "VALIDATION_ERROR");
  }
  return ensureLaundryOffer(user, {
    dryingType: input.dryingType,
    packages: input.packages,
    lat: input.lat,
    lng: input.lng,
    neighborhood: input.neighborhood,
  });
}

export function listMyAvailability(user: AuthUser) {
  requireProvider(user);
  return listSlots(user.id).map(toSlot);
}

export function addMyAvailability(
  user: AuthUser,
  input: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    deliveryMode: "door" | "point" | "both";
  },
) {
  requireProvider(user);
  if (input.endTime <= input.startTime) {
    throw new ApiError(400, "Bitiş saati başlangıçtan sonra olmalı.", "VALIDATION_ERROR");
  }
  return toSlot(
    insertSlot({
      providerId: user.id,
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      deliveryMode: input.deliveryMode,
    }),
  );
}

