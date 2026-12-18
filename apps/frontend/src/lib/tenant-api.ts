import type { SearchResponse } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message?: string) {
    super(message || `API error ${status}`);
  }
}

export type ClientThemeKey = "siqui" | "anyclub" | "apogee" | "custom";
export type TenantCategory = "esportes" | "festas" | "comunidades" | "corporativo";
export type DeliveryMode = "free" | "paid";

export type BundleTier = {
  min_qty: number;
  unit_price_cents: number;
};

export type Tenant = {
  name: string;
  slug: string;
  theme_key?: ClientThemeKey;
  category?: TenantCategory;
  listed_on_hub?: boolean;
  tagline?: string | null;
  instagram_url?: string | null;
  hub_url?: string | null;
  branding: {
    logo_url: string | null;
    colors: Record<string, string>;
    theme_version: number;
    palette?: string | null;
  };
};

export type SessionInfo = {
  authenticated?: boolean;
  user_id: string;
  email?: string | null;
  display_name?: string | null;
  role?: "owner" | "admin" | null;
};

export type HubEventSummary = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  photo_count: number;
  faces_count: number;
  index_status: "idle" | "indexing" | "ready" | "failed";
  indexed_at: string | null;
  delivery_mode?: DeliveryMode;
  url: string;
};

export type HubClient = {
  id: string;
  name: string;
  slug: string;
  hostname: string;
  url: string;
  theme_key: ClientThemeKey;
  category?: TenantCategory;
  tagline: string | null;
  instagram_url: string | null;
  branding: {
    logo_url: string | null;
    palette: string | null;
    colors: Record<string, string>;
    theme_version: number;
  };
  published_event_count: number;
  recent_events: HubEventSummary[];
};

export type HubSignupPayload = {
  name: string;
  slug: string;
  owner_email: string;
  password: string;
  category: TenantCategory;
  listed_on_hub: boolean;
};

export type HubSignupResponse = {
  tenant_id: string;
  name: string;
  slug: string;
  hostname: string;
  category: TenantCategory;
  listed_on_hub: boolean;
  url: string;
  panel_url: string;
};

export type PublicEvent = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  photo_count: number;
  faces_count: number;
  index_status: "idle" | "indexing" | "ready" | "failed";
  indexed_at: string | null;
  created_at: string | null;
  delivery_mode?: DeliveryMode;
  watermark_enabled?: boolean;
  price_per_photo_cents?: number;
  bundle_pricing?: BundleTier[];
  retention_days?: number;
  expires_at?: string | null;
  preview_file_ids?: string[];
};

export type PublicEventSearchMatch = {
  file_id: string;
  file_name: string;
  confidence: number;
  needs_review?: boolean;
  download_url?: string | null;
  thumbnail_url?: string | null;
};

export type PublicEventSearchResponse = {
  event_id: string;
  folder_id: string;
  total_photos: number;
  matches: PublicEventSearchMatch[];
  selfies_used?: number;
  elapsed_ms: number;
};

export type PublicOrderItem = {
  file_id: string;
  file_name: string;
  unit_price_cents: number;
};

export type PublicOrder = {
  order_id: string;
  event_id: string;
  buyer_email: string;
  buyer_name: string | null;
  status: "pending" | "paid" | "cancelled" | "expired";
  subtotal_cents: number;
  platform_fee_cents: number;
  total_cents: number;
  fee_passed_to_buyer: boolean;
  gateway_name: string;
  gateway_reference: string | null;
  pix_code: string | null;
  created_at: string | null;
  paid_at: string | null;
  items: PublicOrderItem[];
  download_grant?: string;
};

export type ImageVariant = "thumb" | "preview" | "full";

export function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function calculateCartPricing(
  itemCount: number,
  unitPriceCents: number,
  bundlePricing: BundleTier[] = [],
  feeRate = 0.1,
  passFeeToBuyer = true
) {
  let effectiveUnit = unitPriceCents;
  for (const tier of [...bundlePricing].sort((a, b) => a.min_qty - b.min_qty)) {
    if (itemCount >= tier.min_qty && tier.unit_price_cents <= effectiveUnit) {
      effectiveUnit = tier.unit_price_cents;
    }
  }
  const subtotal = effectiveUnit * itemCount;
  const platformFee = Math.round(subtotal * feeRate);
  const total = passFeeToBuyer ? subtotal + platformFee : subtotal;
  return { effectiveUnit, subtotal, platformFee, total };
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (typeof payload?.detail === "string") {
        detail = payload.detail;
      }
    } catch {
      detail = undefined;
    }
    throw new ApiError(response.status, detail);
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

function readCsrfCookie(): string {
  const cookies = (typeof document !== "undefined" ? document.cookie : "").split("; ");
  const entry =
    cookies.find((value) => value.startsWith("__Host-fm_csrf=")) ||
    cookies.find((value) => value.startsWith("fm_csrf="));
  if (!entry) {
    throw new Error("CSRF cookie missing");
  }
  return decodeURIComponent(entry.slice(entry.indexOf("=") + 1));
}

function csrfHeaders(): Record<string, string> {
  return { "X-CSRF-Token": readCsrfCookie() };
}

export const getHubClients = (category?: TenantCategory | null) =>
  request<{ clients: HubClient[] }>(
    category ? `/hub/clients?category=${encodeURIComponent(category)}` : "/hub/clients"
  );

export const signupHubTenant = (payload: HubSignupPayload) =>
  request<HubSignupResponse>("/hub/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

export const getTenant = () => request<Tenant>("/tenant/context");
export const getSession = () => request<SessionInfo>("/session");
export const createChallenge = () => request<{ nonce: string }>("/session/challenge", { method: "POST" });

export const loginWithGoogle = (credential: string) =>
  request<{ authenticated: boolean }>("/session/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id_token: credential }),
  });

export const loginWithPassword = (email: string, password: string) =>
  request<{ authenticated: boolean }>("/session/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

export function logout() {
  return request<void>("/session", { method: "DELETE", headers: csrfHeaders() });
}

export const listPublicEvents = () => request<{ events: PublicEvent[] }>("/public/events");
export const getPublicEvent = (slugOrId: string) =>
  request<PublicEvent>(`/public/events/${encodeURIComponent(slugOrId)}`);

function stripDataUrlPrefix(value: string): string {
  return value.includes(",") ? value.split(",", 2)[1] : value;
}

export function searchPublicEventFaces(
  eventId: string,
  base64TargetFace: string | string[],
  tolerance = 0.6,
  consentAccepted = true
) {
  const payload = Array.isArray(base64TargetFace)
    ? {
        target_faces: base64TargetFace.map(stripDataUrlPrefix),
        tolerance,
        consent_accepted: consentAccepted,
      }
    : {
        target_face: stripDataUrlPrefix(base64TargetFace),
        tolerance,
      };
  return request<PublicEventSearchResponse>(`/public/events/${encodeURIComponent(eventId)}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function requestPhotoRemoval(
  eventId: string,
  payload: { file_id: string; requester_contact: string; reason?: string | null }
) {
  return request<{ id: string; status: string }>(
    `/public/events/${encodeURIComponent(eventId)}/removal-requests`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function createPublicOrder(
  eventId: string,
  payload: { file_ids: string[]; buyer_email: string; buyer_name?: string | null; fee_passed_to_buyer?: boolean }
) {
  return request<PublicOrder>(`/public/events/${encodeURIComponent(eventId)}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function confirmMockOrder(eventId: string, orderId: string) {
  return request<PublicOrder>(
    `/public/events/${encodeURIComponent(eventId)}/orders/${encodeURIComponent(orderId)}/confirm-mock`,
    { method: "POST" }
  );
}

export function groupSearchResults(result: PublicEventSearchResponse): SearchResponse {
  const normalized: SearchResponse = {
    folder_id: result.event_id,
    total_photos: result.total_photos,
    elapsed_ms: result.elapsed_ms,
    matches: [],
    review: [],
  };
  for (const match of result.matches) {
    const group = match.needs_review ? normalized.review : normalized.matches;
    group.push({
      file_id: match.file_id,
      file_name: match.file_name,
      confidence: match.confidence,
      download_url: match.download_url || undefined,
      thumbnail_url: match.thumbnail_url || undefined,
    });
  }
  return normalized;
}

export function getPublicEventImageUrl(
  eventId: string,
  fileId: string,
  variant: ImageVariant = "thumb",
  download = false,
  grantToken?: string | null
): string {
  const params = new URLSearchParams({ size: variant });
  if (download) {
    params.set("download", "true");
  }
  if (grantToken) {
    params.set("grant", grantToken);
  }
  return `/api/v1/public/events/${encodeURIComponent(eventId)}/images/${encodeURIComponent(fileId)}?${params.toString()}`;
}

export type DriveIndexRun = {
  id: string;
  folder_id: string;
  state: "indexing" | "ready" | "failed";
  listed: number;
  with_face: number;
  no_face: number;
  failed: number;
  remaining: number;
};

export type DriveIndexFailure = {
  file_id: string;
  file_name: string;
  error_code: string;
};

export type AdminEvent = {
  id: string;
  name: string;
  slug: string;
  status: "draft" | "published" | "closed";
  description: string | null;
  drive_folder_id: string | null;
  drive_index_run: DriveIndexRun | null;
  photo_count: number;
  faces_count: number;
  index_status: "idle" | "indexing" | "ready" | "failed";
  indexed_at: string | null;
  created_at: string;
  updated_at: string;
  delivery_mode: DeliveryMode;
  watermark_enabled: boolean;
  price_per_photo_cents: number;
  bundle_pricing: BundleTier[];
  retention_days: number;
  expires_at: string | null;
  search_count: number;
  zero_result_count: number;
  download_count: number;
  orders_paid_count: number;
  revenue_cents: number;
  pending_removals_count: number;
};

export type AdminEventPhoto = {
  file_id: string;
  file_name: string;
  source_type: "drive" | "upload";
  faces_count: number;
};

export type AdminRemovalRequest = {
  id: string;
  file_id: string;
  requester_contact: string;
  reason: string | null;
  status: "pending" | "resolved" | "dismissed";
  created_at: string | null;
  resolved_at: string | null;
};

export type AdminOrderSummary = {
  order_id: string;
  buyer_email: string;
  buyer_name: string | null;
  status: string;
  subtotal_cents: number;
  platform_fee_cents: number;
  total_cents: number;
  created_at: string | null;
  paid_at: string | null;
  items_count: number;
};

export type EventDraft = {
  name: string;
  slug: string;
  description?: string | null;
  delivery_mode?: DeliveryMode;
  watermark_enabled?: boolean;
  price_per_photo_cents?: number;
  bundle_pricing?: BundleTier[];
  retention_days?: number;
};

export type PaletteColors = Record<"primary" | "secondary" | "accent" | "background" | "surface" | "text", string>;
export type AdminBranding = {
  palette: string | null;
  colors: Record<string, string>;
  logo_url: string | null;
  theme_version: number;
  theme_key?: ClientThemeKey;
  tagline?: string | null;
  instagram_url?: string | null;
  category?: TenantCategory;
  listed_on_hub?: boolean;
  palettes: Record<string, PaletteColors>;
};
export type BrandingUpdatePayload = {
  palette?: string;
  colors?: PaletteColors;
  tagline?: string | null;
  instagram_url?: string | null;
  category?: TenantCategory;
  listed_on_hub?: boolean;
};

const json = { "Content-Type": "application/json" };
const adminEvent = (id: string) => `/admin/events/${encodeURIComponent(id)}`;
export const getAdminAccess = () => request<{ role: "owner" | "admin" }>("/admin/access");
export const listAdminEvents = () => request<{ events: AdminEvent[] }>("/admin/events");
export const createAdminEvent = (draft: EventDraft) =>
  request<AdminEvent>("/admin/events", { method: "POST", headers: { ...csrfHeaders(), ...json }, body: JSON.stringify(draft) });
export const updateAdminEvent = (id: string, changes: Partial<EventDraft>) =>
  request<AdminEvent>(adminEvent(id), { method: "PATCH", headers: { ...csrfHeaders(), ...json }, body: JSON.stringify(changes) });
export const deleteAdminEvent = (id: string) =>
  request<void>(adminEvent(id), { method: "DELETE", headers: csrfHeaders() });
export const setAdminEventStatus = (id: string, action: "publish" | "unpublish" | "close") =>
  request<AdminEvent>(`${adminEvent(id)}/${action}`, { method: "POST", headers: csrfHeaders() });
export const indexAdminEventDrive = (id: string, driveLink: string, accessToken?: string | null) =>
  request<{ event: AdminEvent; total_files: number; message: string }>(`${adminEvent(id)}/drive`, {
    method: "POST",
    headers: { ...csrfHeaders(), ...json },
    body: JSON.stringify({ drive_link: driveLink, access_token: accessToken || null }),
  });

export function uploadAdminEventPhotos(id: string, files: File[]) {
  const data = new FormData();
  for (const file of files) {
    data.append("files", file);
  }
  return request<{
    event: AdminEvent;
    uploaded: { file_id: string; file_name: string; faces_count: number }[];
    failed: { file_name: string; error: string }[];
  }>(`${adminEvent(id)}/photos`, {
    method: "POST",
    headers: csrfHeaders(),
    body: data,
  });
}

export const listAdminEventPhotos = (id: string) =>
  request<{ photos: AdminEventPhoto[] }>(`${adminEvent(id)}/photos`);

export const deleteAdminEventPhoto = (eventId: string, fileId: string) =>
  request<AdminEvent>(`${adminEvent(eventId)}/photos/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: csrfHeaders(),
  });

export const listAdminRemovalRequests = (id: string) =>
  request<{ requests: AdminRemovalRequest[] }>(`${adminEvent(id)}/removal-requests`);

export const resolveAdminRemovalRequest = (
  eventId: string,
  requestId: string,
  action: "remove_photo" | "dismiss"
) =>
  request<{ id: string; status: string }>(
    `${adminEvent(eventId)}/removal-requests/${encodeURIComponent(requestId)}/resolve`,
    {
      method: "POST",
      headers: { ...csrfHeaders(), ...json },
      body: JSON.stringify({ action }),
    }
  );

export const listAdminEventOrders = (id: string) =>
  request<{ orders: AdminOrderSummary[] }>(`${adminEvent(id)}/orders`);

const adminDriveRun = (eventId: string, runId: string) =>
  `${adminEvent(eventId)}/drive/${encodeURIComponent(runId)}`;
export const listDriveIndexFailures = (eventId: string, runId: string) =>
  request<{ files: DriveIndexFailure[] }>(`${adminDriveRun(eventId, runId)}/failures`);
export const retryAdminDriveRun = (eventId: string, runId: string, accessToken?: string | null) =>
  request<AdminEvent>(`${adminDriveRun(eventId, runId)}/retry`, {
    method: "POST",
    headers: { ...csrfHeaders(), ...json },
    body: JSON.stringify({ access_token: accessToken || null }),
  });
export const getAdminBranding = () => request<AdminBranding>("/admin/branding");
export const updateAdminBranding = (update: string | BrandingUpdatePayload) => {
  const payload = typeof update === "string" ? { palette: update } : update;
  return request<AdminBranding>("/admin/branding", {
    method: "PUT",
    headers: { ...csrfHeaders(), ...json },
    body: JSON.stringify(payload),
  });
};
export const getAdminPaletteSuggestion = () =>
  request<{ colors: PaletteColors }>("/admin/branding/palette-suggestion");
export function uploadAdminLogo(logo: File) {
  const data = new FormData();
  data.append("logo", logo);
  return request<AdminBranding>("/admin/branding/logo", { method: "PUT", headers: csrfHeaders(), body: data });
}
export const deleteAdminLogo = () => request<AdminBranding>("/admin/branding/logo", { method: "DELETE", headers: csrfHeaders() });
