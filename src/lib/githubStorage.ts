import type {
  Accommodation,
  Booking,
  Category,
  DayAccommodation,
  Expense,
  Flight,
  ItineraryAlternative,
  ItineraryItem,
  PackingItem,
  Trip,
  UserProfile,
} from '../types/trip';

export interface GitHubUser {
  id: string;
  login: string;
  name: string;
  avatarUrl: string;
  email: string;
}

export interface GitHubAuthConfig {
  mode: 'github' | 'local';
  token: string;
  owner: string;
  repo: string;
  user: GitHubUser;
}

export interface IndexStoreData {
  version: number;
  profile: UserProfile | null;
  categories: Category[];
  trips: Trip[];
}

export interface TripBundleData {
  tripId: string;
  flights: Flight[];
  accommodations: Accommodation[];
  bookings: Booking[];
  itinerary: ItineraryItem[];
  alternatives: ItineraryAlternative[];
  dayAccommodations: DayAccommodation[];
  expenses: Expense[];
  packingItems: PackingItem[];
}

const AUTH_STORAGE_KEY = 'trip_github_auth_v1';
const INDEX_CACHE_KEY = 'trip_store_index_v1';
const TRIP_CACHE_PREFIX = 'trip_store_bundle_v1_';
const GITHUB_API_BASE = 'https://api.github.com';

export const DEFAULT_SEED_CATEGORIES: Category[] = [
  { Category_ID: 'cat-food-breakfast', Main_Category: '餐飲', Sub_Category: '早餐', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-food-lunch', Main_Category: '餐飲', Sub_Category: '午餐', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-food-dinner', Main_Category: '餐飲', Sub_Category: '晚餐', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-food-cafe', Main_Category: '餐飲', Sub_Category: '下午茶', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-food-snack', Main_Category: '餐飲', Sub_Category: '其他小食或飲品', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-flight', Main_Category: '交通', Sub_Category: '機票', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-rail', Main_Category: '交通', Sub_Category: '鐵路', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-car', Main_Category: '交通', Sub_Category: '租賃汽車', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-taxi', Main_Category: '交通', Sub_Category: '的士或Uber', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-bus', Main_Category: '交通', Sub_Category: '巴士', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-tr-other', Main_Category: '交通', Sub_Category: '其他公共交通', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-stay-hotel', Main_Category: '住宿', Sub_Category: '酒店', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-stay-bnb', Main_Category: '住宿', Sub_Category: '民宿/Airbnb', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-spot-ticket', Main_Category: '景點', Sub_Category: '門票', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-spot-tour', Main_Category: '景點', Sub_Category: '旅遊團', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-shop-daily', Main_Category: '購物', Sub_Category: '日用品', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-shop-gift', Main_Category: '購物', Sub_Category: '伴手禮', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-other-ins', Main_Category: '其他', Sub_Category: '旅遊保險', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
  { Category_ID: 'cat-other-misc', Main_Category: '其他', Sub_Category: '其他', Is_Active: 'TRUE', Created_At: '', Updated_At: '' },
];

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function getAuthConfig(): GitHubAuthConfig | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitHubAuthConfig;
    if (parsed && parsed.user && parsed.mode) return parsed;
  } catch {
    // ignore malformed auth cache
  }
  return null;
}

export function setAuthConfig(config: GitHubAuthConfig | null): void {
  try {
    if (config) localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(config));
    else localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function startLocalOnlySession(displayName = '本機旅人'): GitHubAuthConfig {
  const config: GitHubAuthConfig = {
    mode: 'local',
    token: '',
    owner: '',
    repo: '',
    user: {
      id: 'local-user',
      login: 'local',
      name: displayName.trim() || '本機旅人',
      avatarUrl: '',
      email: 'local@device',
    },
  };
  setAuthConfig(config);
  return config;
}

async function ghFetch(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${GITHUB_API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
}

export async function connectGitHubRepo(tokenInput: string, repoInput: string): Promise<GitHubAuthConfig> {
  const token = tokenInput.trim();
  if (!token) throw new Error('請輸入 GitHub Personal Access Token');

  const userRes = await ghFetch('/user', token);
  if (!userRes.ok) {
    if (userRes.status === 401) throw new Error('GitHub Token 無效或已過期');
    throw new Error(`無法驗證 GitHub 帳號 (${userRes.status})`);
  }
  const ghUser = await userRes.json() as { id: number; login: string; name?: string; avatar_url?: string; email?: string };

  const cleanRepoInput = (repoInput.trim() || 'trip-webapp-data').replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const parts = cleanRepoInput.split('/').filter(Boolean);
  const owner = parts.length >= 2 ? parts[0] : ghUser.login;
  const repo = parts.length >= 2 ? parts[1] : (parts[0] || 'trip-webapp-data');

  const repoRes = await ghFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, token);
  if (repoRes.status === 404) {
    if (owner.toLowerCase() !== ghUser.login.toLowerCase()) {
      throw new Error(`找不到儲存庫 ${owner}/${repo}，且無法自動建立他人帳號下的 Repo`);
    }
    const createRes = await ghFetch('/user/repos', token, {
      method: 'POST',
      body: JSON.stringify({
        name: repo,
        private: true,
        auto_init: true,
        description: 'Trip-WebApp private travel data repository',
      }),
    });
    if (!createRes.ok) {
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(`無法建立私有 Repo「${repo}」：${(errBody as { message?: string }).message || createRes.status}`);
    }
  } else if (!repoRes.ok) {
    throw new Error(`無法存取 Repo ${owner}/${repo} (${repoRes.status})，請確認 Token 具備該 Repo 的讀寫權限`);
  }

  const config: GitHubAuthConfig = {
    mode: 'github',
    token,
    owner,
    repo,
    user: {
      id: String(ghUser.id),
      login: ghUser.login,
      name: ghUser.name || ghUser.login,
      avatarUrl: ghUser.avatar_url || '',
      email: ghUser.email || `${ghUser.login}@users.noreply.github.com`,
    },
  };
  setAuthConfig(config);
  // Clear stale remote SHA cache on new sign-in
  shaCache.clear();
  return config;
}

// ── Remote GitHub File Cache + Write-Coalescing Queue ──────

const shaCache = new Map<string, string>();
const writeTimers = new Map<string, number>();
const writeChains = new Map<string, Promise<void>>();
const pendingPayloads = new Map<string, { content: string; message: string }>();

async function getRemoteFile(
  config: GitHubAuthConfig,
  filePath: string,
): Promise<{ content: string; sha: string } | null> {
  const res = await ghFetch(
    `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${filePath}`,
    config.token,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`讀取 GitHub 檔案失敗 (${filePath}: ${res.status})`);
  const data = await res.json() as { content?: string; sha: string };
  shaCache.set(filePath, data.sha);
  return {
    content: data.content ? base64ToUtf8(data.content) : '',
    sha: data.sha,
  };
}

async function putRemoteFile(
  config: GitHubAuthConfig,
  filePath: string,
  content: string,
  message: string,
): Promise<void> {
  const attemptPut = async (sha?: string): Promise<Response> => {
    return ghFetch(
      `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${filePath}`,
      config.token,
      {
        method: 'PUT',
        body: JSON.stringify({
          message,
          content: utf8ToBase64(content),
          ...(sha ? { sha } : {}),
        }),
      },
    );
  };

  let currentSha = shaCache.get(filePath);
  if (!currentSha) {
    const existing = await getRemoteFile(config, filePath).catch(() => null);
    currentSha = existing?.sha;
  }

  let res = await attemptPut(currentSha);
  if (res.status === 409 || res.status === 422) {
    // Re-fetch latest SHA and retry once
    const latest = await getRemoteFile(config, filePath).catch(() => null);
    res = await attemptPut(latest?.sha);
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`寫入 GitHub 失敗 (${filePath})：${(err as { message?: string }).message || res.status}`);
  }
  const saved = await res.json() as { content?: { sha?: string } };
  if (saved?.content?.sha) {
    shaCache.set(filePath, saved.content.sha);
  }
}

function scheduleGitHubWrite(filePath: string, content: string, message: string): void {
  const config = getAuthConfig();
  if (!config || config.mode !== 'github') return;

  pendingPayloads.set(filePath, { content, message });
  const existingTimer = writeTimers.get(filePath);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }

  const timer = window.setTimeout(() => {
    writeTimers.delete(filePath);
    const payload = pendingPayloads.get(filePath);
    if (!payload) return;
    pendingPayloads.delete(filePath);

    const prevChain = writeChains.get(filePath) || Promise.resolve();
    const nextChain = prevChain
      .catch(() => {})
      .then(async () => {
        const latestConfig = getAuthConfig();
        if (!latestConfig || latestConfig.mode !== 'github') return;
        await putRemoteFile(latestConfig, filePath, payload.content, payload.message);
      });
    writeChains.set(filePath, nextChain);
  }, 350);

  writeTimers.set(filePath, timer);
}

export async function flushPendingGitHubWrites(): Promise<void> {
  const entries = Array.from(writeTimers.entries());
  for (const [filePath, timer] of entries) {
    window.clearTimeout(timer);
    writeTimers.delete(filePath);
    const payload = pendingPayloads.get(filePath);
    if (!payload) continue;
    pendingPayloads.delete(filePath);
    const config = getAuthConfig();
    if (config && config.mode === 'github') {
      const prev = writeChains.get(filePath) || Promise.resolve();
      const next = prev.catch(() => {}).then(() => putRemoteFile(config, filePath, payload.content, payload.message));
      writeChains.set(filePath, next);
    }
  }
  await Promise.all(Array.from(writeChains.values()));
}

// ── Index Store (Trips, Categories, Profile) ───────────────

let indexLoadedFromRemote = false;
const loadedTripIds = new Set<string>();

function createDefaultIndex(): IndexStoreData {
  const auth = getAuthConfig();
  const ts = new Date().toISOString();
  return {
    version: 1,
    profile: auth ? {
      User_ID: auth.user.id,
      Display_Name: auth.user.name,
      Created_At: ts,
      Updated_At: ts,
    } : null,
    categories: DEFAULT_SEED_CATEGORIES.map(c => ({ ...c })),
    trips: [],
  };
}

export function readLocalIndex(): IndexStoreData {
  try {
    const raw = localStorage.getItem(INDEX_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as IndexStoreData;
      return {
        version: 1,
        profile: parsed.profile || null,
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories
          : DEFAULT_SEED_CATEGORIES.map(c => ({ ...c })),
        trips: Array.isArray(parsed.trips) ? parsed.trips : [],
      };
    }
  } catch {
    // ignore corrupted cache
  }
  return createDefaultIndex();
}

export function writeLocalIndex(data: IndexStoreData, commitMessage = 'chore(trip-data): update index'): void {
  try {
    localStorage.setItem(INDEX_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
  scheduleGitHubWrite('index.json', JSON.stringify(data, null, 2), commitMessage);
}

export async function ensureIndexLoaded(forceRefresh = false): Promise<IndexStoreData> {
  const local = readLocalIndex();
  const config = getAuthConfig();
  if (!config || config.mode !== 'github') return local;
  if (indexLoadedFromRemote && !forceRefresh) return local;

  try {
    const remote = await getRemoteFile(config, 'index.json');
    indexLoadedFromRemote = true;
    if (remote && remote.content) {
      const parsed = JSON.parse(remote.content) as IndexStoreData;
      const merged: IndexStoreData = {
        version: 1,
        profile: parsed.profile || local.profile,
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories
          : DEFAULT_SEED_CATEGORIES.map(c => ({ ...c })),
        trips: Array.isArray(parsed.trips) ? parsed.trips : [],
      };
      localStorage.setItem(INDEX_CACHE_KEY, JSON.stringify(merged));
      return merged;
    }
    // First-time repo initialization: push initial index.json
    await putRemoteFile(config, 'index.json', JSON.stringify(local, null, 2), 'chore(trip-data): initialize index.json');
  } catch (e) {
    console.warn('GitHub index sync fallback to local cache:', e);
  }
  return local;
}

// ── Per-Trip Bundle Store (trips/{tripId}.json) ────────────

function createEmptyTripBundle(tripId: string): TripBundleData {
  return {
    tripId,
    flights: [],
    accommodations: [],
    bookings: [],
    itinerary: [],
    alternatives: [],
    dayAccommodations: [],
    expenses: [],
    packingItems: [],
  };
}

export function readLocalTripBundle(tripId: string): TripBundleData {
  try {
    const raw = localStorage.getItem(`${TRIP_CACHE_PREFIX}${tripId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TripBundleData>;
      return { ...createEmptyTripBundle(tripId), ...parsed, tripId };
    }
  } catch {
    // ignore corrupted cache
  }
  return createEmptyTripBundle(tripId);
}

export function writeLocalTripBundle(
  tripId: string,
  bundle: TripBundleData,
  commitMessage = `chore(trip-data): update trip ${tripId.slice(0, 8)}`,
): void {
  try {
    localStorage.setItem(`${TRIP_CACHE_PREFIX}${tripId}`, JSON.stringify(bundle));
  } catch {
    // ignore quota errors
  }
  scheduleGitHubWrite(`trips/${tripId}.json`, JSON.stringify(bundle, null, 2), commitMessage);
}

export async function ensureTripBundleLoaded(tripId: string, forceRefresh = false): Promise<TripBundleData> {
  const local = readLocalTripBundle(tripId);
  const config = getAuthConfig();
  if (!config || config.mode !== 'github') return local;
  if (loadedTripIds.has(tripId) && !forceRefresh) return local;

  try {
    const remote = await getRemoteFile(config, `trips/${tripId}.json`);
    loadedTripIds.add(tripId);
    if (remote && remote.content) {
      const parsed = JSON.parse(remote.content) as Partial<TripBundleData>;
      const merged: TripBundleData = { ...createEmptyTripBundle(tripId), ...parsed, tripId };
      localStorage.setItem(`${TRIP_CACHE_PREFIX}${tripId}`, JSON.stringify(merged));
      return merged;
    }
  } catch (e) {
    console.warn(`GitHub trip ${tripId} sync fallback to local cache:`, e);
  }
  return local;
}

export function resetRemoteSyncFlags(): void {
  indexLoadedFromRemote = false;
  loadedTripIds.clear();
  shaCache.clear();
}
