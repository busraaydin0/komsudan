import type { LaundryPackageId, OrderPackageId } from "./laundry/packages";
import type { OrderStatusId } from "./status";
import type { LaundrySize, OrderAddonLine, PriceChangeStatus } from "./laundryModel";

export type PackageId = LaundryPackageId;
export type { OrderPackageId };
export type DropMethod = "kapi";
/** Alımda kim yol alır: yıkayan müşteriden alır, ya da müşteri yıkayana bırakır. */
export type HandoffMode = "provider_picks" | "customer_drops";
export type DryingType = "makine" | "ip" | "ikisi";
export type MapMode = "2d" | "3d";
export type TrustTier = "yeni" | "kurucu" | "guvenilir";

export type { OrderStatusId } from "./status";

export type LngLat = { lng: number; lat: number };

export type ServicePackage = {
  id: PackageId;
  title: string;
  blurb: string;
  /** Liste kartı: orta boy fiyatı (geriye dönük alan adı). */
  pricePerPiece: number;
};

/** Müşteri tarafında anlık teklif için katalogdan gelir; sunucu kaynağı provider_prices. */
export type LaundryPriceGrid = {
  sizes: Partial<Record<PackageId, Partial<Record<LaundrySize, number>>>>;
  addons: Record<string, number>;
};

export type FulfillmentType = "dropoff";

/** `work`: yıkama/kurutma vb. sırasında çekilen iş fotoğrafı (kapı kanıtı değildir). */
export type OrderPhotoKind = "dropoff" | "pickup" | "damage" | "delivery" | "work";

export type WorkPhoto = {
  id: string;
  url: string;
  createdAt: string;
  kind?: OrderPhotoKind | string;
};

export type OrderStatusEvent = {
  id: string;
  from: string | null;
  to: string;
  actorId: string | null;
  actorRole: string | null;
  note: string | null;
  createdAt: string;
};

export type RatingBreakdown = {
  overall: number;
  count: number;
  quality: number | null;
  timeliness: number | null;
  communication: number | null;
  repeatRate: number | null;
};

export type Review = {
  id: string;
  providerId: string;
  orderId: string | null;
  rating: number;
  body: string;
  author: string;
  createdAt: string;
  photos?: WorkPhoto[];
  quality?: number | null;
  timeliness?: number | null;
  communication?: number | null;
  wouldRepeat?: boolean | null;
};


export type Provider = {
  id: string;
  name: string;
  neighborhood: string;
  loc: LngLat;
  rating: number;
  reviews: number;
  ratingBreakdown?: RatingBreakdown;
  packages: ServicePackage[];
  laundryPrices?: LaundryPriceGrid;
  capacity?: ProviderCapacitySummary;
  hasDryer: boolean;
  /** Yoksa müşteri `hasDryer` ile kurutucu / boş görür. */
  dryingType?: DryingType;
  express: boolean;
  trust: TrustTier;
  drops: DropMethod[];
  slots: string[];
  bio: string;
  avatarUrl?: string | null;
  workPhotos: WorkPhoto[];
  recentReviews: Review[];
  categoryId?: string;
};

export type ProviderCapacitySummary = {
  configured: boolean;
  maxUnitsPerOrder: number;
  earliestDelivery: string | null;
  earliestDeliveryLabel: string | null;
  /** Paket başına en erken teslim etiketi (O9/D4: kartta gösterilen paketle aynı). */
  earliestDeliveryByPackage?: Partial<Record<PackageId, string | null>>;
  weekLoad: { date: string; freeRatio: number; usedRatio: number }[];
  weekTone: "ok" | "low" | "full";
  todayFreeUnits: number;
  todayExpressFreeUnits: number;
  expressQuota: number;
  /** Bugün acil ön süreye uyan açık alım penceresi + kontenjan var mı. */
  expressPickupOpenToday: boolean;
};

export type PaymentStatus = "authorized" | "captured" | "voided";

export type AppPayment = {
  id: string;
  orderId: string;
  amount: number;
  commission: number;
  status: PaymentStatus;
  providerReference: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Order = {
  id: string;
  providerId: string;
  packageId: OrderPackageId;
  size: LaundrySize;
  confirmedSize: LaundrySize | null;
  addons: OrderAddonLine[];
  machineUnits: number;
  express: boolean;
  drop: DropMethod;
  handoff: HandoffMode;
  slot: string;
  pickup: AppointmentWindow | null;
  delivery: AppointmentWindow | null;
  respondBy: string | null;
  note: string;
  fulfillmentType?: FulfillmentType;
  total: number;
  commission: number;
  status: OrderStatusId;
  createdAt: string;
  photos: WorkPhoto[];
  review: Review | null;
  /** KL-XXXX — iki tarafta görünür. */
  publicCode: string | null;
  /** Yalnız müşteri API'sinde, aktifken. */
  pickupHandoffCode: string | null;
  returnHandoffCode: string | null;
  pickupSummaryApprovedAt: string | null;
  adminHold: boolean;
  disputeWindowEnd: string | null;
  paymentStatus: PaymentStatus;
  paidAt: string | null;
  payment?: AppPayment;
  customerId?: string | null;
  /** Yalnız veren görünümünde, kabulden sonra. */
  customerName?: string | null;
  customerNeighborhood?: string | null;
  /** O15: kapı kontrolü bu andan önce yapılamaz (alım penceresi − erken varış payı). */
  /** Kapı adresi: müşteriye her zaman; verene kabulden teslime kadar (Y10). */
  doorAddress?: string | null;
  /** Müşteri bırakacaksa, kabulden sonra yıkayanın kapı noktası. */
  providerLat?: number | null;
  providerLng?: number | null;
  /** Yalnız veren görünümünde, alım veya teslim sırasında kapı noktası. */
  customerLat?: number | null;
  customerLng?: number | null;
  deliveryMode?: "door" | "point";
  priceChange: PriceChangeStatus;
  colorGroups: number | null;
  pickupConfirmedAt: string | null;
  cancelReason: string | null;
  estimatedDeliveryDate: string | null;
  promisedDeliveryDate: string | null;
  /** Kabulde ilk söz verilen gün; erteleme üst sınırı (≤ +72 sa) ve KPI bunu baz alır. */
  originalPromisedDate: string | null;
  delayCount: number;
  /** Son erteleme gerekçesi (veren yazdı; müşteri kartında da görünür). */
  delayReason: string | null;
  /** Acil 24 sa aşıldıysa müşteriye iade edilen acil ücreti (₺). */
  expressRefund: number;
  /** İptal/red gerekçesi (serbest metin; `cancelReason` makine kodudur). */
  cancelNote: string | null;
  /** Müşteri ücretsiz iptal edebilir mi (sunucu `canCancel` ile aynı kural). */
  canCustomerCancel: boolean;
  /** İptal ertelemeden doğan ücretsiz iptal: düğme "Ücretsiz iptal (tarih değişti)". */
  delayFreeCancel: boolean;
  /** Veren reddedebilir mi (pending; ya da accepted + kapı doğrulaması yok → gerekçe zorunlu). */
  canProviderReject: boolean;
  /** İtiraz durumu (liste uçlarında null). */
  dispute: OrderDisputeState | null;
  /** Kodsuz teslim talebi durumu (liste uçlarında null). */
  deliveryOverrideStatus: "pending" | "approved" | "rejected" | null;
  /** Verenin kodsuz teslim gerekçesi (liste uçlarında null). */
  deliveryOverrideNote: string | null;
  updatedAt?: string;
};

export type OrderDisputeState = {
  /** Açık itiraz varsa id'si. */
  openId: string | null;
  openedBy: string | null;
  /** Müşteri şu an itiraz açabilir mi (durum + süre penceresi). */
  canOpen: boolean;
  /** İtirazın açılabileceği son an (admin_pending: dispute_window_end; completed: bekleyen kazanç vadesi). */
  openUntil: string | null;
};

export type AppointmentWindow = {
  date: string;
  windowStart: string;
  windowEnd: string;
};

export type CreateOrderInput = {
  providerId: string;
  packageId?: PackageId;
  size: LaundrySize;
  addons?: OrderAddonLine[];
  drop: DropMethod;
  handoff?: HandoffMode;
  pickup: AppointmentWindow;
  delivery: AppointmentWindow;
  note: string;
  express?: boolean;
  /** Kapı adresi (bina / daire / kapı notu). API'de zorunlu. */
  address?: string;
};

export type AppNotification = {
  id: string;
  orderId: string | null;
  type: string;
  title: string;
  body: string;
  channel: string;
  readAt: string | null;
  createdAt: string;
};

export type WalletSnapshot = {
  balance: number;
  reserved?: number;
  pending?: number;
  total?: number;
  nextReleaseAt?: string | null;
  nextReleaseAmount?: number;
  pendingWaitMs?: number;
  canPay: 0 | 1;
  canWithdraw?: 0 | 1;
  methods: { id: string; label: string; hint: string }[];
  payoutMethods?: { id: string; label: string; hint: string }[];
};

export type WalletActivity = {
  id: string;
  amount: number;
  kind: string;
  method: string | null;
  orderId: string | null;
  createdAt: string;
};

export type PreferredIntent = "seek" | "offer" | "both";

export type Account = {
  id: string;
  phone: string;
  name: string;
  identityVerified: boolean;
  passkeyEnabled: boolean;
  role: "customer" | "provider" | "admin" | "service_admin";
  avatarUrl?: string | null;
  preferredCategoryIds: string[];
  preferredIntent: PreferredIntent | null;
  onboardingCompletedAt: string | null;
  homeLat: number | null;
  homeLng: number | null;
  homeNeighborhood: string | null;
  /** Yalnız süper adminde true; karar kuyruğu bu hesaplarda istenir. */
  superAdmin?: boolean;
};

export type OrderMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  warning: boolean;
  readAt: string | null;
  deleted: boolean;
  createdAt: string;
};

export type OrderConversation = {
  id: string;
  orderId: string;
  status: "open" | "closed" | "blocked";
  createdAt: string;
  updatedAt: string;
};

export type MessageInboxThread = {
  orderId: string;
  peerName: string;
  title: string;
  status: string;
  preview: string;
  /** Konuşmada en az bir mesaj var mı (boş sohbetler listede ayrı gruplanır). */
  hasMessages: boolean;
  unread: number;
  updatedAt: string;
  conversationStatus: OrderConversation["status"];
};
