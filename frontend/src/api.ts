import type { CatalogFilters, ClientLead, ClientLeadPayload, DevCard, DevCardHistory, HostedSiteFile, ProjectItem, SubdomainCheck, TokenResponse, User, WebCredentials } from "./types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";
const TOKEN_KEY = "devcard_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  // Let the browser set multipart boundaries for FormData uploads.
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    let detail = "Request failed";
    try {
      const payload = await response.json();
      detail = payload.detail || detail;
    } catch {
      detail = response.statusText || detail;
    }
    throw new Error(Array.isArray(detail) ? detail.map((item) => item.msg).join(", ") : detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export const AuthApi = {
  register: (payload: { email: string; password: string; name: string }) =>
    api<TokenResponse>("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload: { login: string; password: string }) =>
    api<TokenResponse>("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  telegram: (initData: string) =>
    api<TokenResponse>("/auth/telegram", { method: "POST", body: JSON.stringify({ init_data: initData }) }),
  webCredentials: () => api<WebCredentials>("/auth/web-credentials", { method: "POST" }),
  me: () => api<User>("/auth/me")
};

export const DevCardApi = {
  mine: () => api<DevCard>("/devcards/me"),
  mineList: () => api<DevCard[]>("/devcards/mine"),
  create: (payload: { display_name?: string; theme?: string }) =>
    api<DevCard>("/devcards", { method: "POST", body: JSON.stringify(payload) }),
  byId: (id: number) => api<DevCard>(`/devcards/${id}`),
  save: (payload: Partial<DevCard>, id?: number) =>
    api<DevCard>(id ? `/devcards/${id}` : "/devcards/me", { method: "PUT", body: JSON.stringify(payload) }),
  history: (id?: number) => api<DevCardHistory[]>(id ? `/devcards/${id}/history` : "/devcards/me/history"),
  leads: () => api<ClientLead[]>("/devcards/me/leads"),
  publicList: () => api<DevCard[]>("/devcards/public"),
  publicTop: () => api<DevCard[]>("/devcards/public/top"),
  publicCatalog: (filters: CatalogFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.skill) params.set("skill", filters.skill);
    if (filters.price) params.set("price", filters.price);
    if (filters.language) params.set("language", filters.language);
    if (filters.telegram) params.set("telegram", filters.telegram);
    if (filters.verified) params.set("verified", "true");
    if (filters.favorites) params.set("favorites", "true");
    if (filters.sort) params.set("sort", filters.sort);
    filters.filter?.forEach((item) => params.append("filter", item));
    const query = params.toString();
    return api<DevCard[]>(`/devcards/public/catalog${query ? `?${query}` : ""}`);
  },
  publicBySlug: (slug: string, projectKey?: string | null) =>
    api<DevCard>(`/devcards/public/${slug}${projectKey ? `?project_key=${encodeURIComponent(projectKey)}` : ""}`),
  publicByDomain: (host: string, projectKey?: string | null) =>
    api<DevCard>(`/devcards/public-domain?host=${encodeURIComponent(host)}${projectKey ? `&project_key=${encodeURIComponent(projectKey)}` : ""}`),
  importGithubProjects: (username: string) => api<ProjectItem[]>(`/devcards/github/projects?username=${encodeURIComponent(username)}`),
  checkSubdomain: (value: string, cardId?: number) =>
    api<SubdomainCheck>(`/devcards/subdomain/check?value=${encodeURIComponent(value)}${cardId ? `&card_id=${cardId}` : ""}`),
  setSubdomain: (id: number, subdomain: string | null) =>
    api<DevCard>(`/devcards/${id}/subdomain`, { method: "PUT", body: JSON.stringify({ subdomain }) }),
  siteFiles: (id: number) => api<HostedSiteFile[]>(`/devcards/${id}/site`),
  saveSiteFile: (id: number, payload: HostedSiteFile) =>
    api<DevCard>(`/devcards/${id}/site/file`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteSiteFile: (id: number, path: string) =>
    api<DevCard>(`/devcards/${id}/site/file?path=${encodeURIComponent(path)}`, { method: "DELETE" }),
  setHostedSite: (id: number, enabled: boolean) =>
    api<DevCard>(`/devcards/${id}/site/settings`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api<{ url: string }>("/devcards/upload", { method: "POST", body: form });
  },
  submitLead: (slug: string, payload: ClientLeadPayload) =>
    api<{ ok: boolean }>(`/devcards/public/${slug}/lead`, { method: "POST", body: JSON.stringify(payload) }),
  favorite: (slug: string) =>
    api<{ ok: boolean; is_favorited: boolean }>(`/devcards/public/${slug}/favorite`, { method: "POST" }),
  unfavorite: (slug: string) =>
    api<{ ok: boolean; is_favorited: boolean }>(`/devcards/public/${slug}/favorite`, { method: "DELETE" }),
  report: (slug: string, payload: { reason: string; details: string; contact?: string | null }) =>
    api<{ ok: boolean }>(`/devcards/public/${slug}/report`, { method: "POST", body: JSON.stringify(payload) }),
  trackClick: (slug: string) => api<{ ok: boolean }>(`/devcards/public/${slug}/click`, { method: "POST" })
};

export const AdminApi = {
  overview: () => api<Record<string, number>>("/admin/overview"),
  users: () => api<User[]>("/admin/users"),
  cards: () => api<DevCard[]>("/admin/devcards"),
  patchUser: (id: number, payload: Partial<User>) =>
    api<User>(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  patchCard: (id: number, payload: Partial<DevCard>) =>
    api<DevCard>(`/admin/devcards/${id}`, { method: "PATCH", body: JSON.stringify(payload) })
};
