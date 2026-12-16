import type { SearchResponse } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message?: string) {
    super(message || `API error ${status}`);
  }
}

export type ClientThemeKey = "siqui" | "anyclub" | "apogee" | "custom";

export type Tenant = {
  name: string;
  slug: string;
  theme_key?: ClientThemeKey;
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
  url: string;
};

export type HubClient = {
  id: string;
  name: string;
  slug: string;
  hostname: string;
  url: string;
  theme_key: ClientThemeKey;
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
  elapsed_ms: number;
};

export type ImageVariant = "thumb" | "preview" | "full";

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

export const getHubClients = () => request<{ clients: HubClient[] }>("/hub/clients");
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

export function searchPublicEventFaces(eventId: string, base64TargetFace: string, tolerance = 0.6) {
  const cleanPayload = base64TargetFace.includes(",")
    ? base64TargetFace.split(",", 2)[1]
    : base64TargetFace;
  return request<PublicEventSearchResponse>(`/public/events/${encodeURIComponent(eventId)}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_face: cleanPayload, tolerance }),
  });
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
  download = false
): string {
  const params = new URLSearchParams({ size: variant });
  if (download) {
    params.set("download", "true");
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
};

export type EventDraft = { name: string; slug: string; description?: string | null };
export type PaletteColors = Record<"primary" | "secondary" | "accent" | "background" | "surface" | "text", string>;
export type AdminBranding = {
  palette: string | null;
  colors: Record<string, string>;
  logo_url: string | null;
  theme_version: number;
  theme_key?: ClientThemeKey;
  tagline?: string | null;
  instagram_url?: string | null;
  palettes: Record<string, PaletteColors>;
};
export type BrandingUpdatePayload = {
  palette?: string;
  colors?: PaletteColors;
  tagline?: string | null;
  instagram_url?: string | null;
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
