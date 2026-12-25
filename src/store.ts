import {
  AgendaTemplate,
  AIKeysConfig,
  AppSettings,
  AuthSession,
  CallLog,
  CallMeta,
  CallSchedule,
  Contact,
  ContextItem,
  DashboardUser,
  Env,
  IntegrationsConfig,
  MemoryItem,
  PublicUser,
  RuntimeEnv,
  YouTubeSnapshot,
} from "./types";

const KEYS = {
  settings: "cfg:settings",
  agendas: "cfg:agendas",
  schedules: "cfg:schedules",
  integrations: "cfg:integrations",
  context: "cfg:context",
  contacts: "cfg:contacts",
  memories: "cfg:memories",
  aiKeys: "cfg:ai_keys",
  users: "cfg:users",
  session: (hash: string) => `sess:${hash}`,
  youtubeSnapshot: "cache:youtube_snapshot",
  callIndex: "calllogs:index",
  callLog: (sid: string) => `calllog:${sid}`,
  callMeta: (sid: string) => `callmeta:${sid}`,
  callHistory: (sid: string) => `call:${sid}`,
  lastSaid: (sid: string) => `said:${sid}`,
};

const MAX_CALL_INDEX = 100;
const MAX_CONTEXT_ITEMS = 60;
export const MASK_PREFIX = "••••";

export function uid(prefix = "id"): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function randomToken(prefix = "ccy"): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function webhookKey(callToken: string): Promise<string> {
  return sha256Hex(`twilio-webhook:${callToken}`);
}

export async function sessionKey(callToken: string): Promise<string> {
  return sha256Hex(`dashboard-session:${callToken}`);
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function maskSecret(value: string | undefined): string {
  if (!value) return "";
  if (value.length <= 6) return `${MASK_PREFIX}${value.slice(-2)}`;
  return `${MASK_PREFIX}${value.slice(-4)}`;
}

export function resolveSecretUpdate(incoming: unknown, existing: string): string {
  if (incoming === undefined || incoming === null) return existing;
  if (typeof incoming !== "string") return existing;
  const trimmed = incoming.trim();
  if (trimmed === "__CLEAR__") return "";
  if (trimmed === "" || trimmed.startsWith(MASK_PREFIX)) return existing;
  return trimmed;
}

export function defaultSettings(env: Env): AppSettings {
  return {
    workerUrl: (env.WORKER_URL || "").replace(/\/+$/, ""),
    timezone: "Asia/Kolkata",
    brandName: "Claude Calls You",
    brandSubtitle: "Ecosystem Command Center",
    brandLogoText: "CC",
    brandLogoUrl: "",
    brandColor1: "#6366f1",
    brandColor2: "#10b981",
    assistantName: "Claude",
    personaPreset: "assistant",
    personaInstructions: "",
    aiProvider: "anthropic",
    fallbackProvider: "",
    claudeModel: env.CLAUDE_MODEL || "claude-sonnet-5-5",
    geminiModel: "gemini-3.8-flash",
    groqModel: "openai/gpt-oss-120b",
    openrouterModel: "meta-llama/llama-3.3-70b-instruct:free",
    openaiModel: "gpt-4o-mini",
    customBaseUrl: "",
    customModel: "",
    effort: "low",
    maxTokens: 2048,
    claudeTimeoutMs: 12_000,
    ttsVoice: env.TTS_VOICE || "Polly.Kajal-Neural",
    callLanguage: env.CALL_LANGUAGE || "hi-IN",
    speechModel: env.SPEECH_MODEL ?? "deepgram_nova-3",
    speechLanguage: env.SPEECH_LANGUAGE ?? "multi",
    speechTimeout: "1",
    listenTimeout: 8,
    languageMode: "hinglish",
    customLanguageRule: "",
    openingGreetingPrompt: "(The phone call has just connected. Greet me briefly in Hinglish and start.)",
    silenceHangupMessage: "कोई आवाज़ नहीं आई, तो मैं call रख रही हूँ। Bye, फिर बात करेंगे!",
    connectionErrorMessage: "Sorry, एक second के लिए connection गड़बड़ हो गया। फिर से बोलेंगे?",
    emptyHeardFallback: "जी, बोलिए।",
    bargeInEnabled: true,
    ttsWordsPerSec: 2.6,
    callerWordsPerSec: 2.5,
    pipelineSeconds: 2.5,
    historyTtlSeconds: 3600,
    logRetentionDays: 30,
    autoSummarize: true,
    autoExtractMemories: true,
    injectMemories: true,
    injectLiveContext: true,
    injectYouTubeStats: true,
    activeAgendaId: "default-checkin",
    defaultTargetNumber: env.MY_PHONE_NUMBER || "",
    updatedAt: new Date().toISOString(),
  };
}

export function defaultAgendas(env: Env): AgendaTemplate[] {
  const now = new Date().toISOString();
  const envAgendaLines = (env.CALL_AGENDA || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);

  const items: AgendaTemplate[] = [];

  if (envAgendaLines.length > 0) {
    items.push({
      id: "default-checkin",
      name: "Default CALL_AGENDA (from Cloudflare)",
      description: "Imported automatically from your CALL_AGENDA secret.",
      mode: "agenda",
      items: envAgendaLines,
      purpose: env.CALL_PURPOSE || "",
      personaOverride: "",
      greetingOverride: "",
      voiceOverride: "",
      languageModeOverride: "",
      createdAt: now,
      updatedAt: now,
    });
  } else {
    items.push({
      id: "default-checkin",
      name: "Daily Check-In",
      description: "Friendly evening review of your day, wins, and tomorrow's plan.",
      mode: "freeform",
      items: [
        "How did your day go overall?",
        "What is the most important thing you got done today?",
        "What is your #1 priority for tomorrow?",
      ],
      purpose:
        env.CALL_PURPOSE ||
        "a friendly daily check-in: ask how my day went, what I got done, and what I plan for tomorrow",
      personaOverride: "",
      greetingOverride: "",
      voiceOverride: "",
      languageModeOverride: "",
      createdAt: now,
      updatedAt: now,
    });
  }

  items.push(
    {
      id: "content-ecosystem",
      name: "Content & Creator Briefing",
      description: "Plan Instagram reels, YouTube uploads, and pending comments/DMs.",
      mode: "agenda",
      items: [
        "Any YouTube video or Short idea ready to script today?",
        "What Instagram reel or post should go out next?",
        "Any important comments, DMs, or brand inquiries to reply to?",
        "What automation or n8n workflow should we update next?",
      ],
      purpose: "review content pipeline for YouTube and Instagram",
      personaOverride:
        "You are a sharp creative producer helping manage YouTube, Instagram, and creator automations.",
      greetingOverride: "",
      voiceOverride: "",
      languageModeOverride: "",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "morning-focus",
      name: "Morning Kickoff Checklist",
      description: "Fast 2-minute plan to lock in priorities before starting work.",
      mode: "agenda",
      items: [
        "Top 3 must-win tasks for today",
        "Any meetings, calls, or deadlines to watch out for",
        "What single distraction should you avoid today",
      ],
      purpose: "quick morning planning checklist",
      personaOverride:
        "You are an energetic executive assistant helping lock in the day's top 3 priorities fast.",
      greetingOverride: "",
      voiceOverride: "",
      languageModeOverride: "",
      createdAt: now,
      updatedAt: now,
    },
  );

  return items;
}

export function defaultIntegrations(): IntegrationsConfig {
  return {
    n8n: {
      enabled: false,
      webhookUrl: "",
      signingSecret: "",
      authHeaderName: "",
      authHeaderValue: "",
      events: ["call.completed", "call.summary", "call.action", "call.failed"],
    },
    telegram: {
      enabled: false,
      botToken: "",
      chatId: "",
      allowedChatIds: "",
      callOnAnyMessage: true,
      webhookEnabled: false,
      sendSummary: true,
      sendFailures: true,
    },
    whatsapp: {
      enabled: false,
      provider: "twilio",
      twilioFrom: "",
      toNumber: "",
      metaPhoneNumberId: "",
      metaAccessToken: "",
      n8nWebhookUrl: "",
      sendSummary: true,
    },
    youtube: {
      enabled: false,
      channelId: "",
      channelHandle: "",
      apiKey: "",
      n8nWebhookUrl: "",
      includeInContext: true,
    },
    instagram: {
      enabled: false,
      handle: "",
      n8nWebhookUrl: "",
      accountNotes: "",
      includeInContext: true,
    },
    webhooks: [],
    integrationKey: "",
    updatedAt: new Date().toISOString(),
  };
}

export async function getSettings(env: Env): Promise<AppSettings> {
  const defaults = defaultSettings(env);
  const raw = await env.CALLS.get(KEYS.settings);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      workerUrl: (parsed.workerUrl || defaults.workerUrl || "").replace(/\/+$/, ""),
      defaultTargetNumber: parsed.defaultTargetNumber || defaults.defaultTargetNumber,
    };
  } catch {
    return defaults;
  }
}

export async function saveSettings(env: Env, patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings(env);
  const next: AppSettings = {
    ...current,
    ...patch,
    workerUrl: (patch.workerUrl ?? current.workerUrl).replace(/\/+$/, ""),
    maxTokens: clampInt(patch.maxTokens ?? current.maxTokens, 128, 4096),
    claudeTimeoutMs: clampInt(patch.claudeTimeoutMs ?? current.claudeTimeoutMs, 3000, 14000),
    listenTimeout: clampInt(patch.listenTimeout ?? current.listenTimeout, 3, 25),
    historyTtlSeconds: clampInt(patch.historyTtlSeconds ?? current.historyTtlSeconds, 300, 86400 * 30),
    logRetentionDays: clampInt(patch.logRetentionDays ?? current.logRetentionDays, 1, 365),
    ttsWordsPerSec: clampNum(patch.ttsWordsPerSec ?? current.ttsWordsPerSec, 1.0, 5.0),
    callerWordsPerSec: clampNum(patch.callerWordsPerSec ?? current.callerWordsPerSec, 1.0, 5.0),
    pipelineSeconds: clampNum(patch.pipelineSeconds ?? current.pipelineSeconds, 0, 8.0),
    updatedAt: new Date().toISOString(),
  };
  await env.CALLS.put(KEYS.settings, JSON.stringify(next));
  return next;
}

export async function getAgendas(env: Env): Promise<AgendaTemplate[]> {
  const raw = await env.CALLS.get(KEYS.agendas);
  if (!raw) return defaultAgendas(env);
  try {
    const list = JSON.parse(raw) as AgendaTemplate[];
    return Array.isArray(list) && list.length > 0 ? list : defaultAgendas(env);
  } catch {
    return defaultAgendas(env);
  }
}

export async function saveAgendas(env: Env, agendas: AgendaTemplate[]): Promise<AgendaTemplate[]> {
  await env.CALLS.put(KEYS.agendas, JSON.stringify(agendas));
  return agendas;
}

export async function getSchedules(env: Env): Promise<CallSchedule[]> {
  const raw = await env.CALLS.get(KEYS.schedules);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as CallSchedule[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveSchedules(env: Env, schedules: CallSchedule[]): Promise<CallSchedule[]> {
  await env.CALLS.put(KEYS.schedules, JSON.stringify(schedules));
  return schedules;
}

export async function getIntegrations(env: Env): Promise<IntegrationsConfig> {
  const defaults = defaultIntegrations();
  const raw = await env.CALLS.get(KEYS.integrations);
  let parsed: Partial<IntegrationsConfig> = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Partial<IntegrationsConfig>;
    } catch {
      parsed = {};
    }
  }
  const merged: IntegrationsConfig = {
    ...defaults,
    ...parsed,
    n8n: { ...defaults.n8n, ...(parsed.n8n || {}) },
    telegram: { ...defaults.telegram, ...(parsed.telegram || {}) },
    whatsapp: { ...defaults.whatsapp, ...(parsed.whatsapp || {}) },
    youtube: { ...defaults.youtube, ...(parsed.youtube || {}) },
    instagram: { ...defaults.instagram, ...(parsed.instagram || {}) },
    webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
    integrationKey: parsed.integrationKey || "",
  };
  if (!merged.integrationKey) {
    merged.integrationKey = randomToken("ccy_int");
    await env.CALLS.put(KEYS.integrations, JSON.stringify(merged));
  }
  return merged;
}

export async function saveIntegrations(
  env: Env,
  cfg: IntegrationsConfig,
): Promise<IntegrationsConfig> {
  cfg.updatedAt = new Date().toISOString();
  await env.CALLS.put(KEYS.integrations, JSON.stringify(cfg));
  return cfg;
}

export function sanitizeIntegrationsForClient(cfg: IntegrationsConfig) {
  return {
    n8n: {
      ...cfg.n8n,
      signingSecret: maskSecret(cfg.n8n.signingSecret),
      authHeaderValue: maskSecret(cfg.n8n.authHeaderValue),
      hasSigningSecret: Boolean(cfg.n8n.signingSecret),
      hasAuthHeaderValue: Boolean(cfg.n8n.authHeaderValue),
    },
    telegram: {
      ...cfg.telegram,
      botToken: maskSecret(cfg.telegram.botToken),
      hasBotToken: Boolean(cfg.telegram.botToken),
    },
    whatsapp: {
      ...cfg.whatsapp,
      metaAccessToken: maskSecret(cfg.whatsapp.metaAccessToken),
      hasMetaAccessToken: Boolean(cfg.whatsapp.metaAccessToken),
    },
    youtube: {
      ...cfg.youtube,
      apiKey: maskSecret(cfg.youtube.apiKey),
      hasApiKey: Boolean(cfg.youtube.apiKey),
    },
    instagram: { ...cfg.instagram },
    webhooks: cfg.webhooks.map((w) => ({
      ...w,
      authHeaderValue: maskSecret(w.authHeaderValue),
      signingSecret: maskSecret(w.signingSecret),
      hasAuthHeaderValue: Boolean(w.authHeaderValue),
      hasSigningSecret: Boolean(w.signingSecret),
    })),
    integrationKey: cfg.integrationKey,
    updatedAt: cfg.updatedAt,
  };
}

export async function getContextItems(env: Env): Promise<ContextItem[]> {
  const raw = await env.CALLS.get(KEYS.context);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as ContextItem[];
    if (!Array.isArray(list)) return [];
    const now = Date.now();
    return list.filter((item) => !item.expiresAt || Date.parse(item.expiresAt) > now);
  } catch {
    return [];
  }
}

export async function saveContextItems(env: Env, items: ContextItem[]): Promise<ContextItem[]> {
  const trimmed = items.slice(0, MAX_CONTEXT_ITEMS);
  await env.CALLS.put(KEYS.context, JSON.stringify(trimmed));
  return trimmed;
}

export async function getYouTubeSnapshot(env: Env): Promise<YouTubeSnapshot | null> {
  const raw = await env.CALLS.get(KEYS.youtubeSnapshot);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as YouTubeSnapshot;
  } catch {
    return null;
  }
}

export async function saveYouTubeSnapshot(env: Env, snap: YouTubeSnapshot): Promise<void> {
  await env.CALLS.put(KEYS.youtubeSnapshot, JSON.stringify(snap), { expirationTtl: 86400 * 7 });
}

export async function getCallIndex(env: Env): Promise<string[]> {
  const raw = await env.CALLS.get(KEYS.callIndex);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as string[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function getCallLog(env: Env, callSid: string): Promise<CallLog | null> {
  const raw = await env.CALLS.get(KEYS.callLog(callSid));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CallLog;
  } catch {
    return null;
  }
}

export async function saveCallLog(
  env: Env,
  log: CallLog,
  retentionDays = 30,
): Promise<void> {
  const ttl = clampInt(retentionDays * 86400, 3600, 86400 * 365);
  await env.CALLS.put(KEYS.callLog(log.callSid), JSON.stringify(log), { expirationTtl: ttl });
  const index = await getCallIndex(env);
  if (!index.includes(log.callSid)) {
    index.unshift(log.callSid);
    await env.CALLS.put(KEYS.callIndex, JSON.stringify(index.slice(0, MAX_CALL_INDEX)));
  }
}

export async function deleteCallLog(env: Env, callSid: string): Promise<void> {
  await Promise.all([
    env.CALLS.delete(KEYS.callLog(callSid)),
    env.CALLS.delete(KEYS.callMeta(callSid)),
    env.CALLS.delete(KEYS.callHistory(callSid)),
    env.CALLS.delete(KEYS.lastSaid(callSid)),
  ]);
  const index = await getCallIndex(env);
  const next = index.filter((id) => id !== callSid);
  await env.CALLS.put(KEYS.callIndex, JSON.stringify(next));
}

export async function listCallLogs(env: Env, limit = 50): Promise<CallLog[]> {
  const index = await getCallIndex(env);
  const slice = index.slice(0, Math.min(limit, MAX_CALL_INDEX));
  const results = await Promise.all(slice.map((sid) => getCallLog(env, sid)));
  return results.filter((x): x is CallLog => Boolean(x));
}

export async function getCallMeta(env: Env, callSid: string): Promise<CallMeta | null> {
  const raw = await env.CALLS.get(KEYS.callMeta(callSid));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CallMeta;
  } catch {
    return null;
  }
}

export async function saveCallMeta(
  env: Env,
  meta: CallMeta,
  ttlSeconds = 3600,
): Promise<void> {
  await env.CALLS.put(KEYS.callMeta(meta.callSid), JSON.stringify(meta), {
    expirationTtl: Math.max(300, ttlSeconds),
  });
}

export async function buildRuntimeEnv(
  env: Env,
  fallbackOrigin?: string,
): Promise<RuntimeEnv> {
  const settings = await getSettings(env);
  const resolvedUrl = (env.WORKER_URL || settings.workerUrl || fallbackOrigin || "").replace(
    /\/+$/,
    "",
  );
  return {
    ...env,
    RESOLVED_WORKER_URL: resolvedUrl,
    WEBHOOK_KEY: await webhookKey(env.CALL_TOKEN),
  };
}

export async function ensureWorkerUrlSaved(env: Env, origin: string): Promise<void> {
  if (!origin || !/^https?:\/\//.test(origin)) return;
  const settings = await getSettings(env);
  if (!settings.workerUrl) {
    await saveSettings(env, { workerUrl: origin.replace(/\/+$/, "") });
  }
}

export function clampInt(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

// ---------- Users, Passwords (PBKDF2-SHA256) & Sessions ----------

const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored || !password) return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || salt.length < 8) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return safeEqual(bytesToHex(new Uint8Array(bits)), expectedHex);
}

export function sanitizeUser(u: DashboardUser): PublicUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastLoginAt: u.lastLoginAt,
  };
}

export async function getUsers(env: Env): Promise<DashboardUser[]> {
  const raw = await env.CALLS.get(KEYS.users);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as DashboardUser[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function saveUsers(env: Env, users: DashboardUser[]): Promise<DashboardUser[]> {
  await env.CALLS.put(KEYS.users, JSON.stringify(users));
  return users;
}

export async function ensureEnvSeedAdmin(env: Env): Promise<DashboardUser[]> {
  const users = await getUsers(env);
  const email = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = env.ADMIN_PASSWORD || "";
  if (!email || !password) return users;
  const existing = users.find((u) => u.email.toLowerCase() === email);
  if (existing) return users;
  const now = new Date().toISOString();
  const admin: DashboardUser = {
    id: uid("usr"),
    name: "Admin",
    email,
    role: "admin",
    active: true,
    passwordHash: await hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  users.unshift(admin);
  await saveUsers(env, users);
  return users;
}

export async function createSession(
  env: Env,
  session: Omit<AuthSession, "createdAt" | "expiresAt">,
  ttlDays = 30,
): Promise<{ rawToken: string; session: AuthSession }> {
  const rawToken = randomToken("ses");
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const full: AuthSession = {
    ...session,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlDays * 86400_000).toISOString(),
  };
  await env.CALLS.put(KEYS.session(tokenHash), JSON.stringify(full), {
    expirationTtl: ttlDays * 86400,
  });
  return { rawToken, session: full };
}

export async function getSessionByRawToken(
  env: Env,
  rawToken: string,
): Promise<AuthSession | null> {
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const raw = await env.CALLS.get(KEYS.session(tokenHash));
  if (!raw) return null;
  try {
    const sess = JSON.parse(raw) as AuthSession;
    if (Date.parse(sess.expiresAt) <= Date.now()) {
      await env.CALLS.delete(KEYS.session(tokenHash));
      return null;
    }
    if (!sess.isTokenOwner) {
      const users = await getUsers(env);
      const user = users.find((u) => u.id === sess.userId);
      if (!user || !user.active) return null;
      return { ...sess, role: user.role, name: user.name, email: user.email };
    }
    return sess;
  } catch {
    return null;
  }
}

export async function deleteSessionByRawToken(env: Env, rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  await env.CALLS.delete(KEYS.session(tokenHash));
}

// ---------- Contacts Directory ----------

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("+")) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\d{11,15}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export async function getContacts(env: Env): Promise<Contact[]> {
  const raw = await env.CALLS.get(KEYS.contacts);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as Contact[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function saveContacts(env: Env, contacts: Contact[]): Promise<Contact[]> {
  await env.CALLS.put(KEYS.contacts, JSON.stringify(contacts.slice(0, 500)));
  return contacts.slice(0, 500);
}

// ---------- Long-Term Memory Database ----------

const MAX_MEMORIES = 250;

export async function getMemories(env: Env): Promise<MemoryItem[]> {
  const raw = await env.CALLS.get(KEYS.memories);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as MemoryItem[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function saveMemories(env: Env, items: MemoryItem[]): Promise<MemoryItem[]> {
  const trimmed = items.slice(0, MAX_MEMORIES);
  await env.CALLS.put(KEYS.memories, JSON.stringify(trimmed));
  return trimmed;
}

export function normalizeMemoryKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export async function upsertMemory(
  env: Env,
  input: {
    contactId?: string;
    contactName?: string;
    category?: MemoryItem["category"];
    key: string;
    value: string;
    sourceCallSid?: string;
  },
): Promise<{ item: MemoryItem; items: MemoryItem[]; updated: boolean }> {
  const items = await getMemories(env);
  const contactId = (input.contactId || "").trim();
  const key = normalizeMemoryKey(input.key) || input.key.trim().slice(0, 60);
  const value = input.value.trim().slice(0, 600);
  const category: MemoryItem["category"] = input.category || "fact";
  const now = new Date().toISOString();

  const existingIdx = items.findIndex(
    (m) => (m.contactId || "") === contactId && normalizeMemoryKey(m.key) === normalizeMemoryKey(key),
  );
  if (existingIdx >= 0) {
    items[existingIdx] = {
      ...items[existingIdx],
      category,
      key,
      value,
      contactName: input.contactName ?? items[existingIdx].contactName,
      sourceCallSid: input.sourceCallSid ?? items[existingIdx].sourceCallSid,
      updatedAt: now,
    };
    const [moved] = items.splice(existingIdx, 1);
    items.unshift(moved);
    await saveMemories(env, items);
    return { item: moved, items, updated: true };
  }

  const created: MemoryItem = {
    id: uid("mem"),
    contactId,
    contactName: input.contactName || undefined,
    category,
    key,
    value,
    sourceCallSid: input.sourceCallSid || undefined,
    createdAt: now,
    updatedAt: now,
  };
  items.unshift(created);
  await saveMemories(env, items);
  return { item: created, items, updated: false };
}

// ---------- AI Provider API Keys (never included in backups) ----------

export function defaultAIKeys(): AIKeysConfig {
  return {
    anthropic: "",
    gemini: "",
    groq: "",
    openrouter: "",
    openai: "",
    custom: "",
    updatedAt: new Date().toISOString(),
  };
}

export async function getAIKeys(env: Env): Promise<AIKeysConfig> {
  const defaults = defaultAIKeys();
  const raw = await env.CALLS.get(KEYS.aiKeys);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<AIKeysConfig>;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export async function saveAIKeys(env: Env, keys: AIKeysConfig): Promise<AIKeysConfig> {
  keys.updatedAt = new Date().toISOString();
  await env.CALLS.put(KEYS.aiKeys, JSON.stringify(keys));
  return keys;
}

export function sanitizeAIKeysForClient(keys: AIKeysConfig, env: Env) {
  return {
    anthropic: maskSecret(keys.anthropic),
    gemini: maskSecret(keys.gemini),
    groq: maskSecret(keys.groq),
    openrouter: maskSecret(keys.openrouter),
    openai: maskSecret(keys.openai),
    custom: maskSecret(keys.custom),
    hasKey: {
      anthropic: Boolean(keys.anthropic || env.ANTHROPIC_API_KEY),
      gemini: Boolean(keys.gemini || env.GEMINI_API_KEY),
      groq: Boolean(keys.groq || env.GROQ_API_KEY),
      openrouter: Boolean(keys.openrouter || env.OPENROUTER_API_KEY),
      openai: Boolean(keys.openai || env.OPENAI_API_KEY),
      custom: Boolean(keys.custom),
    },
    source: {
      anthropic: keys.anthropic ? "dashboard" : env.ANTHROPIC_API_KEY ? "cloudflare-secret" : "none",
      gemini: keys.gemini ? "dashboard" : env.GEMINI_API_KEY ? "cloudflare-secret" : "none",
      groq: keys.groq ? "dashboard" : env.GROQ_API_KEY ? "cloudflare-secret" : "none",
      openrouter: keys.openrouter ? "dashboard" : env.OPENROUTER_API_KEY ? "cloudflare-secret" : "none",
      openai: keys.openai ? "dashboard" : env.OPENAI_API_KEY ? "cloudflare-secret" : "none",
      custom: keys.custom ? "dashboard" : "none",
    },
    updatedAt: keys.updatedAt,
  };
}
