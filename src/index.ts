import { renderDashboardPage, renderLoginPage } from "./dashboard";
import {
  deleteTelegramWebhook,
  emitEvent,
  extractAndSaveMemories,
  fetchYouTubeStats,
  generateCallSummary,
  handleTelegramWebhook,
  postWebhook,
  sendTelegramMessage,
  sendWhatsAppMessage,
  setTelegramWebhook,
  TelegramUpdate,
} from "./integrations";
import { generateLLMReply, listProviderModels } from "./llm";
import { runDueSchedules } from "./scheduler";
import {
  buildRuntimeEnv,
  createSession,
  deleteCallLog,
  deleteSessionByRawToken,
  ensureEnvSeedAdmin,
  ensureWorkerUrlSaved,
  getAgendas,
  getAIKeys,
  getCallLog,
  getContacts,
  getContextItems,
  getIntegrations,
  getMemories,
  getSchedules,
  getSessionByRawToken,
  getSettings,
  getUsers,
  getYouTubeSnapshot,
  hashPassword,
  listCallLogs,
  normalizeMemoryKey,
  normalizePhone,
  randomToken,
  resolveSecretUpdate,
  safeEqual,
  sanitizeAIKeysForClient,
  sanitizeIntegrationsForClient,
  sanitizeUser,
  saveAgendas,
  saveAIKeys,
  saveCallLog,
  saveContacts,
  saveContextItems,
  saveIntegrations,
  saveMemories,
  saveSchedules,
  saveSettings,
  saveUsers,
  uid,
  upsertMemory,
  verifyPassword,
} from "./store";
import {
  AgendaTemplate,
  AIKeysConfig,
  AIProvider,
  AuthSession,
  CallEvent,
  CallOverride,
  CallSchedule,
  Contact,
  ContextItem,
  DashboardUser,
  Env,
  IntegrationsConfig,
  MemoryCategory,
  MemoryItem,
  RuntimeEnv,
  UserRole,
} from "./types";
import {
  handleStatusCallback,
  handleVoiceRespond,
  handleVoiceStart,
  placeCall,
} from "./voice";

const SESSION_COOKIE = "ccy_session";

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(extraHeaders || {}),
    },
  });
}

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function parseCookie(header: string | null, name: string): string {
  if (!header) return "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}

async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

async function getAdminSession(request: Request, env: Env): Promise<AuthSession | null> {
  const cookieVal = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
  if (!cookieVal) return null;
  return getSessionByRawToken(env, cookieVal);
}

function hasRole(session: AuthSession, allowed: UserRole[]): boolean {
  return allowed.includes(session.role);
}

async function isIntegrationAuthorized(request: Request, env: Env): Promise<boolean> {
  if (await getAdminSession(request, env)) return true;
  const apiKey = (request.headers.get("X-API-Key") || "").trim();
  const auth = request.headers.get("Authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const candidate = apiKey || bearer;
  if (!candidate) return false;
  const cfg = await getIntegrations(env);
  if (cfg.integrationKey && safeEqual(candidate, cfg.integrationKey)) return true;
  if (safeEqual(candidate, env.CALL_TOKEN)) return true;
  return false;
}

function sessionCookieHeader(tokenHash: string, isHttps: boolean, clear = false): string {
  const maxAge = clear ? 0 : 86400 * 30;
  return (
    `${SESSION_COOKIE}=${clear ? "" : encodeURIComponent(tokenHash)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}` +
    (isHttps ? "; Secure" : "")
  );
}

async function handleApi(
  request: Request,
  url: URL,
  env: RuntimeEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const isHttps = url.protocol === "https:";

  // ---------- Auth (Email + Password only; CALL_TOKEN admin login disabled) ----------
  if (path === "/api/auth/login" && method === "POST") {
    const body = await readJson<{ email?: string; password?: string }>(request);
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    if (!email || !password) {
      return json({ error: "Enter both email and password." }, 400);
    }
    const users = await ensureEnvSeedAdmin(env);
    const user = users.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.active || !(await verifyPassword(password, user.passwordHash))) {
      return json({ error: "Invalid email or password." }, 401);
    }
    user.lastLoginAt = new Date().toISOString();
    await saveUsers(env, users);
    const { rawToken, session } = await createSession(env, {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
    ctx.waitUntil(ensureWorkerUrlSaved(env, url.origin));
    return json({ ok: true, user: session }, 200, {
      "Set-Cookie": sessionCookieHeader(rawToken, isHttps),
    });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    const cookieVal = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
    if (cookieVal) await deleteSessionByRawToken(env, cookieVal);
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookieHeader("", isHttps, true) });
  }

  // Telegram Bot inbound webhook (verified via X-Telegram-Bot-Api-Secret-Token header)
  if (path === "/api/telegram/webhook" && method === "POST") {
    const secretHeader = (request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "").trim();
    const update = await readJson<TelegramUpdate>(request);
    const result = await handleTelegramWebhook(env, secretHeader, update, placeCall, ctx);
    return new Response(result.body, { status: result.status });
  }

  // ---------- External / Ecosystem Endpoints (accept X-API-Key OR Admin Session) ----------
  if (path === "/api/integrations/trigger" && method === "POST") {
    if (!(await isIntegrationAuthorized(request, env))) {
      return json({ error: "Unauthorized. Provide X-API-Key or Bearer token." }, 401);
    }
    const body = await readJson<CallOverride>(request);
    try {
      const res = await placeCall(
        env,
        { ...body, source: body.source || "webhook" },
        ctx,
      );
      return json({ ok: true, ...res });
    } catch (err) {
      return json({ error: String(err) }, 502);
    }
  }

  if (path === "/api/context" && method === "POST") {
    if (!(await isIntegrationAuthorized(request, env))) {
      return json({ error: "Unauthorized." }, 401);
    }
    const body = await readJson<{
      source?: ContextItem["source"];
      title?: string;
      content?: string;
      pinned?: boolean;
      ttlHours?: number;
    }>(request);
    const title = (body.title || "").trim();
    const content = (body.content || "").trim();
    if (!title || !content) return json({ error: "title and content are required." }, 400);
    const now = new Date().toISOString();
    const item: ContextItem = {
      id: uid("ctx"),
      source: body.source || "custom",
      title: title.slice(0, 120),
      content: content.slice(0, 2000),
      pinned: Boolean(body.pinned),
      enabled: true,
      expiresAt:
        body.ttlHours && Number(body.ttlHours) > 0
          ? new Date(Date.now() + Number(body.ttlHours) * 3600_000).toISOString()
          : undefined,
      createdAt: now,
      updatedAt: now,
    };
    const items = await getContextItems(env);
    items.unshift(item);
    const saved = await saveContextItems(env, items);
    return json({ ok: true, item, items: saved });
  }

  if (path === "/api/calls" && method === "GET") {
    if (!(await isIntegrationAuthorized(request, env))) {
      return json({ error: "Unauthorized." }, 401);
    }
    const limit = Number(url.searchParams.get("limit") || "50");
    return json({ calls: await listCallLogs(env, limit) });
  }

  // External / Ecosystem Memory DB API (GET/POST with X-API-Key or Admin Session)
  if (path === "/api/memories" && method === "GET") {
    if (!(await isIntegrationAuthorized(request, env))) {
      return json({ error: "Unauthorized." }, 401);
    }
    return json({ memories: await getMemories(env) });
  }

  if (path === "/api/memories" && method === "POST") {
    const sess = await getAdminSession(request, env);
    if (sess && !hasRole(sess, ["admin", "editor"])) {
      return json({ error: "Viewer role is read-only." }, 403);
    }
    if (!sess && !(await isIntegrationAuthorized(request, env))) {
      return json({ error: "Unauthorized." }, 401);
    }
    const body = await readJson<{
      contactId?: string;
      contactName?: string;
      category?: MemoryCategory;
      key?: string;
      value?: string;
    }>(request);
    if (!body.key?.trim() || !body.value?.trim()) {
      return json({ error: "Both key and value are required." }, 400);
    }
    const res = await upsertMemory(env, {
      contactId: body.contactId || "",
      contactName: body.contactName || undefined,
      category: body.category || "fact",
      key: body.key,
      value: body.value,
    });
    return json({ ok: true, memory: res.item, updated: res.updated, memories: res.items });
  }

  // ---------- Everything below requires authenticated dashboard session ----------
  const session = await getAdminSession(request, env);
  if (!session) {
    return json({ error: "Unauthorized." }, 401);
  }

  // Enforce write permissions: viewers are read-only; editors can operate calls/agendas/schedules/context
  const isAdminOnly =
    path.startsWith("/api/users") ||
    path.startsWith("/api/ai/keys") ||
    path.startsWith("/api/telegram/") ||
    path === "/api/ai/models" ||
    path === "/api/integrations/rotate-key" ||
    path === "/api/backup" ||
    (path === "/api/settings" && method === "PUT") ||
    (path === "/api/integrations" && method === "PUT");
  if (isAdminOnly && !hasRole(session, ["admin"])) {
    return json({ error: "Admin permission required." }, 403);
  }
  const isReadMethod = method === "GET" || path === "/api/bootstrap";
  if (!isReadMethod && !hasRole(session, ["admin", "editor"])) {
    return json({ error: "Viewer role is read-only." }, 403);
  }

  if (path === "/api/bootstrap" && method === "GET") {
    ctx.waitUntil(ensureWorkerUrlSaved(env, url.origin));
    const [settings, agendas, schedules, integrations, calls, context, contacts, memories, youtubeSnapshot, rawUsers, rawAiKeys] =
      await Promise.all([
        getSettings(env),
        getAgendas(env),
        getSchedules(env),
        getIntegrations(env),
        listCallLogs(env, 50),
        getContextItems(env),
        getContacts(env),
        getMemories(env),
        getYouTubeSnapshot(env),
        hasRole(session, ["admin"]) ? ensureEnvSeedAdmin(env) : Promise.resolve([] as DashboardUser[]),
        hasRole(session, ["admin"]) ? getAIKeys(env) : Promise.resolve(null),
      ]);
    const sanInt = sanitizeIntegrationsForClient(integrations);
    if (!hasRole(session, ["admin"])) sanInt.integrationKey = "";
    return json({
      currentUser: {
        userId: session.userId,
        name: session.name,
        email: session.email,
        role: session.role,
      },
      users: hasRole(session, ["admin"]) ? rawUsers.map(sanitizeUser) : [],
      aiKeys: rawAiKeys ? sanitizeAIKeysForClient(rawAiKeys, env) : null,
      settings,
      agendas,
      schedules,
      integrations: sanInt,
      calls,
      context,
      contacts,
      memories,
      youtubeSnapshot,
    });
  }

  // ---------- Users CRUD (admin only) ----------
  if (path === "/api/users" && method === "GET") {
    const users = await ensureEnvSeedAdmin(env);
    return json({ users: users.map(sanitizeUser) });
  }

  if (path === "/api/users" && method === "POST") {
    const body = await readJson<{
      name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
    }>(request);
    const name = (body.name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const role: UserRole =
      body.role === "admin" || body.role === "editor" || body.role === "viewer"
        ? body.role
        : "editor";
    if (!name || !email || !email.includes("@")) {
      return json({ error: "Valid name and email are required." }, 400);
    }
    if (password.length < 8) {
      return json({ error: "Password must be at least 8 characters." }, 400);
    }
    const users = await ensureEnvSeedAdmin(env);
    if (users.some((u) => u.email.toLowerCase() === email)) {
      return json({ error: "A user with this email already exists." }, 409);
    }
    const now = new Date().toISOString();
    const created: DashboardUser = {
      id: uid("usr"),
      name,
      email,
      role,
      active: true,
      passwordHash: await hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };
    users.push(created);
    await saveUsers(env, users);
    return json({ ok: true, user: sanitizeUser(created), users: users.map(sanitizeUser) });
  }

  if (path.startsWith("/api/users/") && method === "PUT") {
    const id = decodeURIComponent(path.slice("/api/users/".length));
    const body = await readJson<{
      name?: string;
      role?: UserRole;
      active?: boolean;
      password?: string;
    }>(request);
    const users = await ensureEnvSeedAdmin(env);
    const idx = users.findIndex((u) => u.id === id);
    if (idx === -1) return json({ error: "User not found." }, 404);
    const target = users[idx];
    const nextRole: UserRole =
      body.role === "admin" || body.role === "editor" || body.role === "viewer"
        ? body.role
        : target.role;
    const nextActive = body.active !== undefined ? Boolean(body.active) : target.active;
    const remainingActiveAdmins = users.filter(
      (u) => u.id !== id && u.role === "admin" && u.active,
    ).length;
    if (target.role === "admin" && target.active && (nextRole !== "admin" || !nextActive)) {
      if (remainingActiveAdmins === 0) {
        return json({ error: "Cannot disable or demote the last active admin." }, 400);
      }
    }
    if (body.password !== undefined) {
      if (body.password.length < 8) {
        return json({ error: "Password must be at least 8 characters." }, 400);
      }
      target.passwordHash = await hashPassword(body.password);
    }
    if (body.name !== undefined && body.name.trim()) target.name = body.name.trim();
    target.role = nextRole;
    target.active = nextActive;
    target.updatedAt = new Date().toISOString();
    await saveUsers(env, users);
    return json({ ok: true, users: users.map(sanitizeUser) });
  }

  if (path.startsWith("/api/users/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/users/".length));
    const users = await ensureEnvSeedAdmin(env);
    const target = users.find((u) => u.id === id);
    if (!target) return json({ error: "User not found." }, 404);
    const remainingActiveAdmins = users.filter(
      (u) => u.id !== id && u.role === "admin" && u.active,
    ).length;
    if (target.role === "admin" && target.active && remainingActiveAdmins === 0) {
      return json({ error: "Cannot delete the last active admin." }, 400);
    }
    const next = users.filter((u) => u.id !== id);
    await saveUsers(env, next);
    return json({ ok: true, users: next.map(sanitizeUser) });
  }

  if (path === "/api/call" && method === "POST") {
    const body = await readJson<CallOverride>(request);
    try {
      const res = await placeCall(
        env,
        { ...body, source: body.source || "dashboard" },
        ctx,
      );
      return json({ ok: true, ...res });
    } catch (err) {
      return json({ error: String(err) }, 502);
    }
  }

  // Settings
  if (path === "/api/settings" && method === "PUT") {
    const patch = await readJson<Record<string, unknown>>(request);
    const settings = await saveSettings(env, patch);
    return json({ ok: true, settings });
  }

  // Agendas CRUD
  if (path === "/api/agendas" && method === "GET") {
    return json({ agendas: await getAgendas(env) });
  }

  if (path === "/api/agendas" && method === "POST") {
    const body = await readJson<Partial<AgendaTemplate>>(request);
    const agendas = await getAgendas(env);
    const now = new Date().toISOString();
    const created: AgendaTemplate = {
      id: uid("ag"),
      name: (body.name || "New Agenda").trim(),
      description: (body.description || "").trim(),
      mode: body.mode === "freeform" ? "freeform" : "agenda",
      items: Array.isArray(body.items) ? body.items.map(String).filter((s) => s.trim()) : [],
      purpose: (body.purpose || "").trim(),
      personaOverride: (body.personaOverride || "").trim(),
      greetingOverride: (body.greetingOverride || "").trim(),
      voiceOverride: (body.voiceOverride || "").trim(),
      languageModeOverride: (body.languageModeOverride || "") as AgendaTemplate["languageModeOverride"],
      createdAt: now,
      updatedAt: now,
    };
    agendas.push(created);
    await saveAgendas(env, agendas);
    return json({ ok: true, created, agendas });
  }

  if (path === "/api/agendas" && method === "PUT") {
    const body = await readJson<Partial<AgendaTemplate>>(request);
    if (!body.id) return json({ error: "Agenda id is required." }, 400);
    const agendas = await getAgendas(env);
    const idx = agendas.findIndex((a) => a.id === body.id);
    if (idx === -1) return json({ error: "Agenda not found." }, 404);
    agendas[idx] = {
      ...agendas[idx],
      name: body.name !== undefined ? String(body.name).trim() || "Untitled" : agendas[idx].name,
      description:
        body.description !== undefined ? String(body.description).trim() : agendas[idx].description,
      mode: body.mode === "freeform" || body.mode === "agenda" ? body.mode : agendas[idx].mode,
      items: Array.isArray(body.items)
        ? body.items.map(String).map((s) => s.trim()).filter(Boolean)
        : agendas[idx].items,
      purpose: body.purpose !== undefined ? String(body.purpose).trim() : agendas[idx].purpose,
      personaOverride:
        body.personaOverride !== undefined
          ? String(body.personaOverride).trim()
          : agendas[idx].personaOverride,
      greetingOverride:
        body.greetingOverride !== undefined
          ? String(body.greetingOverride).trim()
          : agendas[idx].greetingOverride,
      voiceOverride:
        body.voiceOverride !== undefined
          ? String(body.voiceOverride).trim()
          : agendas[idx].voiceOverride,
      languageModeOverride:
        body.languageModeOverride !== undefined
          ? (body.languageModeOverride as AgendaTemplate["languageModeOverride"])
          : agendas[idx].languageModeOverride,
      updatedAt: new Date().toISOString(),
    };
    await saveAgendas(env, agendas);
    return json({ ok: true, agendas });
  }

  if (path.startsWith("/api/agendas/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/agendas/".length));
    const agendas = await getAgendas(env);
    if (agendas.length <= 1) return json({ error: "At least one agenda is required." }, 400);
    const next = agendas.filter((a) => a.id !== id);
    await saveAgendas(env, next);
    const settings = await getSettings(env);
    if (settings.activeAgendaId === id) {
      await saveSettings(env, { activeAgendaId: next[0].id });
    }
    return json({ ok: true, agendas: next });
  }

  // ---------- Contacts Directory & Batch Calling ----------
  if (path === "/api/contacts" && method === "GET") {
    return json({ contacts: await getContacts(env) });
  }

  if (path === "/api/contacts" && method === "POST") {
    const body = await readJson<Partial<Contact>>(request);
    const name = (body.name || "").trim();
    const phone = normalizePhone(body.phone || "");
    if (!name || !/^\+\d{7,15}$/.test(phone)) {
      return json({ error: "Valid name and phone number (e.g. +919876543210 or 10 digits) are required." }, 400);
    }
    const contacts = await getContacts(env);
    const now = new Date().toISOString();
    const created: Contact = {
      id: uid("cnt"),
      name: name.slice(0, 80),
      phone,
      relationship: (body.relationship || "").trim().slice(0, 40),
      notes: (body.notes || "").trim().slice(0, 1000),
      defaultAgendaId: (body.defaultAgendaId || "").trim(),
      voiceOverride: (body.voiceOverride || "").trim(),
      languageModeOverride: (body.languageModeOverride || "") as Contact["languageModeOverride"],
      callCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    contacts.unshift(created);
    await saveContacts(env, contacts);
    return json({ ok: true, contact: created, contacts });
  }

  if (path === "/api/contacts/batch-call" && method === "POST") {
    const body = await readJson<{
      contactIds?: string[];
      agendaId?: string;
      voice?: string;
      extraContext?: string;
    }>(request);
    const ids = Array.isArray(body.contactIds) ? body.contactIds.slice(0, 20) : [];
    if (ids.length === 0) return json({ error: "Select at least one contact." }, 400);
    const results: Array<{ contactId: string; name?: string; ok: boolean; callSid?: string; error?: string }> = [];
    for (const contactId of ids) {
      try {
        const res = await placeCall(
          env,
          {
            contactId,
            agendaId: body.agendaId || undefined,
            voice: body.voice || undefined,
            extraContext: body.extraContext || undefined,
            source: "batch-call",
          },
          ctx,
        );
        results.push({ contactId, name: res.contactName, ok: true, callSid: res.callSid });
      } catch (err) {
        results.push({ contactId, ok: false, error: String(err instanceof Error ? err.message : err).slice(0, 200) });
      }
    }
    return json({ ok: true, results, contacts: await getContacts(env) });
  }

  if (path.startsWith("/api/contacts/") && method === "PUT") {
    const id = decodeURIComponent(path.slice("/api/contacts/".length));
    const body = await readJson<Partial<Contact>>(request);
    const contacts = await getContacts(env);
    const idx = contacts.findIndex((c) => c.id === id);
    if (idx === -1) return json({ error: "Contact not found." }, 404);
    const nextPhone = body.phone !== undefined ? normalizePhone(body.phone) : contacts[idx].phone;
    if (!/^\+\d{7,15}$/.test(nextPhone)) {
      return json({ error: "Enter a valid phone number (e.g. +919876543210)." }, 400);
    }
    contacts[idx] = {
      ...contacts[idx],
      name: body.name !== undefined ? String(body.name).trim().slice(0, 80) || contacts[idx].name : contacts[idx].name,
      phone: nextPhone,
      relationship: body.relationship !== undefined ? String(body.relationship).trim().slice(0, 40) : contacts[idx].relationship,
      notes: body.notes !== undefined ? String(body.notes).trim().slice(0, 1000) : contacts[idx].notes,
      defaultAgendaId: body.defaultAgendaId !== undefined ? String(body.defaultAgendaId).trim() : contacts[idx].defaultAgendaId,
      voiceOverride: body.voiceOverride !== undefined ? String(body.voiceOverride).trim() : contacts[idx].voiceOverride,
      languageModeOverride:
        body.languageModeOverride !== undefined
          ? (body.languageModeOverride as Contact["languageModeOverride"])
          : contacts[idx].languageModeOverride,
      updatedAt: new Date().toISOString(),
    };
    await saveContacts(env, contacts);
    return json({ ok: true, contact: contacts[idx], contacts });
  }

  if (path.startsWith("/api/contacts/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/contacts/".length));
    const next = (await getContacts(env)).filter((c) => c.id !== id);
    await saveContacts(env, next);
    return json({ ok: true, contacts: next });
  }

  // Schedules CRUD
  if (path === "/api/schedules" && method === "POST") {
    const body = await readJson<Partial<CallSchedule>>(request);
    if (!body.time || !/^\d{1,2}:\d{2}$/.test(body.time)) {
      return json({ error: "Valid time (HH:MM) is required." }, 400);
    }
    const schedules = await getSchedules(env);
    const settings = await getSettings(env);
    const now = new Date().toISOString();
    const created: CallSchedule = {
      id: uid("sch"),
      name: (body.name || "Scheduled Call").trim(),
      enabled: body.enabled !== false,
      repeat: body.repeat || "daily",
      time: body.time.trim(),
      days: Array.isArray(body.days) ? body.days.map(Number).filter((d) => d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
      date: body.date || undefined,
      timezone: (body.timezone || settings.timezone || "Asia/Kolkata").trim(),
      agendaId: body.agendaId || settings.activeAgendaId,
      contactId: body.contactId?.trim() || undefined,
      targetNumber: body.targetNumber?.trim() || undefined,
      extraContext: body.extraContext?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    schedules.unshift(created);
    await saveSchedules(env, schedules);
    return json({ ok: true, created, schedules });
  }

  if (path.startsWith("/api/schedules/") && method === "PUT") {
    const id = decodeURIComponent(path.slice("/api/schedules/".length));
    const body = await readJson<Partial<CallSchedule>>(request);
    const schedules = await getSchedules(env);
    const idx = schedules.findIndex((s) => s.id === id);
    if (idx === -1) return json({ error: "Schedule not found." }, 404);
    schedules[idx] = {
      ...schedules[idx],
      ...body,
      id,
      updatedAt: new Date().toISOString(),
    };
    await saveSchedules(env, schedules);
    return json({ ok: true, schedules });
  }

  if (path.startsWith("/api/schedules/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/schedules/".length));
    const next = (await getSchedules(env)).filter((s) => s.id !== id);
    await saveSchedules(env, next);
    return json({ ok: true, schedules: next });
  }

  // Memory DB edit/delete + extract from past call
  if (path.startsWith("/api/memories/") && method === "PUT") {
    const id = decodeURIComponent(path.slice("/api/memories/".length));
    const body = await readJson<Partial<MemoryItem>>(request);
    const items = await getMemories(env);
    const idx = items.findIndex((m) => m.id === id);
    if (idx === -1) return json({ error: "Memory not found." }, 404);
    items[idx] = {
      ...items[idx],
      category: body.category || items[idx].category,
      key: body.key !== undefined ? normalizeMemoryKey(body.key) || items[idx].key : items[idx].key,
      value: body.value !== undefined ? String(body.value).trim().slice(0, 600) : items[idx].value,
      contactId: body.contactId !== undefined ? body.contactId : items[idx].contactId,
      contactName: body.contactName !== undefined ? body.contactName : items[idx].contactName,
      updatedAt: new Date().toISOString(),
    };
    await saveMemories(env, items);
    return json({ ok: true, memory: items[idx], memories: items });
  }

  if (path.startsWith("/api/memories/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/memories/".length));
    const next = (await getMemories(env)).filter((m) => m.id !== id);
    await saveMemories(env, next);
    return json({ ok: true, memories: next });
  }

  if (path.startsWith("/api/calls/") && path.endsWith("/extract-memories") && method === "POST") {
    const sid = decodeURIComponent(path.slice("/api/calls/".length, -"/extract-memories".length));
    const log = await getCallLog(env, sid);
    if (!log) return json({ error: "Call not found." }, 404);
    const result = await extractAndSaveMemories(env, log);
    return json({ ok: true, ...result });
  }

  // Calls history actions
  if (path.startsWith("/api/calls/") && path.endsWith("/summarize") && method === "POST") {
    const sid = decodeURIComponent(path.slice("/api/calls/".length, -"/summarize".length));
    const log = await getCallLog(env, sid);
    if (!log) return json({ error: "Call not found." }, 404);
    const summary = await generateCallSummary(env, log);
    if (!summary) return json({ error: "Could not generate summary (check transcript & Claude key)." }, 502);
    log.summary = summary;
    const settings = await getSettings(env);
    await saveCallLog(env, log, settings.logRetentionDays);
    ctx.waitUntil(emitEvent(env, "call.summary", { call: log, summary }, log));
    return json({ ok: true, summary });
  }

  if (path.startsWith("/api/calls/") && method === "DELETE") {
    const sid = decodeURIComponent(path.slice("/api/calls/".length));
    await deleteCallLog(env, sid);
    return json({ ok: true });
  }

  // Integrations
  if (path === "/api/integrations" && method === "GET") {
    return json({ integrations: sanitizeIntegrationsForClient(await getIntegrations(env)) });
  }

  if (path === "/api/integrations" && method === "PUT") {
    const body = await readJson<Partial<IntegrationsConfig>>(request);
    const cur = await getIntegrations(env);

    if (body.n8n) {
      cur.n8n = {
        ...cur.n8n,
        enabled: Boolean(body.n8n.enabled),
        webhookUrl: (body.n8n.webhookUrl ?? cur.n8n.webhookUrl).trim(),
        authHeaderName: (body.n8n.authHeaderName ?? cur.n8n.authHeaderName).trim(),
        signingSecret: resolveSecretUpdate(body.n8n.signingSecret, cur.n8n.signingSecret),
        authHeaderValue: resolveSecretUpdate(body.n8n.authHeaderValue, cur.n8n.authHeaderValue),
        events: Array.isArray(body.n8n.events)
          ? (body.n8n.events as CallEvent[])
          : cur.n8n.events,
      };
    }

    if (body.telegram) {
      cur.telegram = {
        ...cur.telegram,
        enabled: Boolean(body.telegram.enabled),
        botToken: resolveSecretUpdate(body.telegram.botToken, cur.telegram.botToken),
        chatId: (body.telegram.chatId ?? cur.telegram.chatId).trim(),
        allowedChatIds: (body.telegram.allowedChatIds ?? cur.telegram.allowedChatIds ?? "").trim(),
        callOnAnyMessage:
          body.telegram.callOnAnyMessage !== undefined
            ? Boolean(body.telegram.callOnAnyMessage)
            : cur.telegram.callOnAnyMessage !== false,
        sendSummary: Boolean(body.telegram.sendSummary),
        sendFailures: Boolean(body.telegram.sendFailures),
      };
    }

    if (body.whatsapp) {
      cur.whatsapp = {
        ...cur.whatsapp,
        enabled: Boolean(body.whatsapp.enabled),
        provider: body.whatsapp.provider || cur.whatsapp.provider,
        twilioFrom: (body.whatsapp.twilioFrom ?? cur.whatsapp.twilioFrom).trim(),
        toNumber: (body.whatsapp.toNumber ?? cur.whatsapp.toNumber).trim(),
        metaPhoneNumberId: (body.whatsapp.metaPhoneNumberId ?? cur.whatsapp.metaPhoneNumberId).trim(),
        metaAccessToken: resolveSecretUpdate(
          body.whatsapp.metaAccessToken,
          cur.whatsapp.metaAccessToken,
        ),
        n8nWebhookUrl: (body.whatsapp.n8nWebhookUrl ?? cur.whatsapp.n8nWebhookUrl).trim(),
        sendSummary: Boolean(body.whatsapp.sendSummary),
      };
    }

    if (body.youtube) {
      cur.youtube = {
        ...cur.youtube,
        enabled: Boolean(body.youtube.enabled),
        channelId: (body.youtube.channelId ?? cur.youtube.channelId).trim(),
        channelHandle: (body.youtube.channelHandle ?? cur.youtube.channelHandle).trim(),
        apiKey: resolveSecretUpdate(body.youtube.apiKey, cur.youtube.apiKey),
        n8nWebhookUrl: (body.youtube.n8nWebhookUrl ?? cur.youtube.n8nWebhookUrl).trim(),
        includeInContext: Boolean(body.youtube.includeInContext),
      };
    }

    if (body.instagram) {
      cur.instagram = {
        ...cur.instagram,
        enabled: Boolean(body.instagram.enabled),
        handle: (body.instagram.handle ?? cur.instagram.handle).trim(),
        n8nWebhookUrl: (body.instagram.n8nWebhookUrl ?? cur.instagram.n8nWebhookUrl).trim(),
        accountNotes: body.instagram.accountNotes ?? cur.instagram.accountNotes,
        includeInContext: Boolean(body.instagram.includeInContext),
      };
    }

    if (Array.isArray(body.webhooks)) {
      cur.webhooks = body.webhooks.map((w) => {
        const existing = cur.webhooks.find((e) => e.id === w.id);
        return {
          ...w,
          id: w.id || uid("wh"),
          name: (w.name || "Webhook").trim(),
          url: (w.url || "").trim(),
          enabled: Boolean(w.enabled),
          events: Array.isArray(w.events) && w.events.length > 0 ? w.events : ["call.completed", "call.summary"],
          authHeaderValue: resolveSecretUpdate(w.authHeaderValue, existing?.authHeaderValue || ""),
          signingSecret: resolveSecretUpdate(w.signingSecret, existing?.signingSecret || ""),
        };
      });
    }

    await saveIntegrations(env, cur);
    return json({ ok: true, integrations: sanitizeIntegrationsForClient(cur) });
  }

  if (path === "/api/integrations/rotate-key" && method === "POST") {
    const cur = await getIntegrations(env);
    cur.integrationKey = randomToken("ccy_int");
    await saveIntegrations(env, cur);
    return json({ ok: true, integrations: sanitizeIntegrationsForClient(cur) });
  }

  if (path === "/api/integrations/test" && method === "POST") {
    const body = await readJson<{ target?: string; webhookId?: string }>(request);
    const cur = await getIntegrations(env);
    const now = new Date().toISOString();
    const samplePayload = {
      event: "test.ping",
      timestamp: now,
      source: "claude-calls-you-dashboard",
      message: "Hello! Your Claude Calls You integration is connected.",
    };

    if (body.target === "n8n") {
      if (!cur.n8n.webhookUrl) return json({ ok: false, error: "Set n8n Webhook URL first." });
      const r = await postWebhook(cur.n8n.webhookUrl, samplePayload, {
        signingSecret: cur.n8n.signingSecret,
        authHeaderName: cur.n8n.authHeaderName,
        authHeaderValue: cur.n8n.authHeaderValue,
      });
      cur.n8n.lastFiredAt = now;
      cur.n8n.lastStatus = r.status;
      cur.n8n.lastError = r.ok ? "" : r.error;
      await saveIntegrations(env, cur);
      return json(r);
    }

    if (body.target === "telegram") {
      const r = await sendTelegramMessage(
        cur.telegram,
        "✅ Claude Calls You connected!\nYour call summaries and alerts will appear here.",
      );
      cur.telegram.lastSentAt = now;
      cur.telegram.lastError = r.ok ? "" : r.error;
      await saveIntegrations(env, cur);
      return json(r);
    }

    if (body.target === "whatsapp") {
      const r = await sendWhatsAppMessage(
        env,
        cur.whatsapp,
        "✅ Claude Calls You connected! WhatsApp call summaries are active.",
      );
      cur.whatsapp.lastSentAt = now;
      cur.whatsapp.lastError = r.ok ? "" : r.error;
      await saveIntegrations(env, cur);
      return json(r);
    }

    if (body.target === "instagram") {
      if (!cur.instagram.n8nWebhookUrl) {
        return json({ ok: false, error: "Set Instagram n8n Webhook URL first." });
      }
      const r = await postWebhook(cur.instagram.n8nWebhookUrl, {
        ...samplePayload,
        channel: "instagram",
        handle: cur.instagram.handle,
      });
      cur.instagram.lastSyncedAt = now;
      cur.instagram.lastError = r.ok ? "" : r.error;
      await saveIntegrations(env, cur);
      return json(r);
    }

    if (body.target === "webhook" && body.webhookId) {
      const wh = cur.webhooks.find((w) => w.id === body.webhookId);
      if (!wh) return json({ ok: false, error: "Webhook not found." }, 404);
      const r = await postWebhook(wh.url, samplePayload, {
        signingSecret: wh.signingSecret,
        authHeaderName: wh.authHeaderName,
        authHeaderValue: wh.authHeaderValue,
      });
      wh.lastFiredAt = now;
      wh.lastStatus = r.status;
      wh.lastError = r.ok ? "" : r.error;
      await saveIntegrations(env, cur);
      return json(r);
    }

    return json({ ok: false, error: "Unknown test target." }, 400);
  }

  if (path === "/api/telegram/set-webhook" && method === "POST") {
    const body = await readJson<{ botToken?: string; chatId?: string; allowedChatIds?: string; callOnAnyMessage?: boolean }>(request);
    if (body.botToken || body.chatId !== undefined) {
      const cur = await getIntegrations(env);
      cur.telegram.botToken = resolveSecretUpdate(body.botToken, cur.telegram.botToken);
      if (body.chatId !== undefined) cur.telegram.chatId = body.chatId.trim();
      if (body.allowedChatIds !== undefined) cur.telegram.allowedChatIds = body.allowedChatIds.trim();
      if (body.callOnAnyMessage !== undefined) cur.telegram.callOnAnyMessage = Boolean(body.callOnAnyMessage);
      cur.telegram.enabled = true;
      await saveIntegrations(env, cur);
    }
    const r = await setTelegramWebhook(env, env.RESOLVED_WORKER_URL || url.origin);
    const updated = sanitizeIntegrationsForClient(await getIntegrations(env));
    return json({ ...r, integrations: updated }, r.ok ? 200 : 400);
  }

  if (path === "/api/telegram/delete-webhook" && method === "POST") {
    const r = await deleteTelegramWebhook(env);
    const updated = sanitizeIntegrationsForClient(await getIntegrations(env));
    return json({ ...r, integrations: updated }, r.ok ? 200 : 400);
  }

  if (path === "/api/youtube/sync" && method === "POST") {
    const r = await fetchYouTubeStats(env);
    return json(r, r.ok ? 200 : 400);
  }

  // AI Provider API Keys (admin only, masked on read, never included in backups)
  if (path === "/api/ai/keys" && method === "GET") {
    return json({ aiKeys: sanitizeAIKeysForClient(await getAIKeys(env), env) });
  }

  if (path === "/api/ai/keys" && method === "PUT") {
    const body = await readJson<Partial<AIKeysConfig>>(request);
    const cur = await getAIKeys(env);
    cur.anthropic = resolveSecretUpdate(body.anthropic, cur.anthropic);
    cur.gemini = resolveSecretUpdate(body.gemini, cur.gemini);
    cur.groq = resolveSecretUpdate(body.groq, cur.groq);
    cur.openrouter = resolveSecretUpdate(body.openrouter, cur.openrouter);
    cur.openai = resolveSecretUpdate(body.openai, cur.openai);
    cur.custom = resolveSecretUpdate(body.custom, cur.custom);
    await saveAIKeys(env, cur);
    return json({ ok: true, aiKeys: sanitizeAIKeysForClient(cur, env) });
  }

  if (path === "/api/ai/models" && method === "POST") {
    const body = await readJson<{
      provider?: AIProvider;
      apiKey?: string;
      baseUrl?: string;
    }>(request);
    const settings = await getSettings(env);
    const provider: AIProvider = body.provider || settings.aiProvider || "gemini";
    const keyOverride =
      body.apiKey && !body.apiKey.startsWith("••••") && body.apiKey.trim() !== "__CLEAR__"
        ? body.apiKey.trim()
        : undefined;
    try {
      const models = await listProviderModels({
        env,
        settings,
        provider,
        apiKeyOverride: keyOverride,
        baseUrlOverride: body.baseUrl?.trim() || undefined,
      });
      return json({ ok: true, provider, models });
    } catch (err) {
      return json({ ok: false, error: String(err instanceof Error ? err.message : err).slice(0, 300) }, 502);
    }
  }

  // Unified AI Provider diagnostic test (also aliased at /api/claude/test)
  if ((path === "/api/ai/test" || path === "/api/claude/test") && method === "POST") {
    const body = await readJson<{
      provider?: AIProvider;
      model?: string;
      apiKey?: string;
      baseUrl?: string;
    }>(request);
    const settings = await getSettings(env);
    const provider: AIProvider = body.provider || settings.aiProvider || "anthropic";
    const isAdmin = hasRole(session, ["admin"]);
    const keyOverride =
      isAdmin && body.apiKey && !body.apiKey.startsWith("••••") && body.apiKey.trim() !== "__CLEAR__"
        ? body.apiKey.trim()
        : undefined;
    const started = Date.now();
    try {
      const res = await generateLLMReply({
        env,
        settings,
        provider,
        model: body.model?.trim() || undefined,
        apiKeyOverride: keyOverride,
        baseUrlOverride: body.baseUrl?.trim() || undefined,
        system: "",
        history: [{ role: "user", content: "Reply with OK only." }],
        maxTokens: 256,
        timeoutMs: settings.claudeTimeoutMs || 12_000,
      });
      return json({
        ok: true,
        provider: res.provider,
        model: res.model,
        latencyMs: Date.now() - started,
        reply: res.text,
      });
    } catch (err) {
      return json({
        ok: false,
        provider,
        model: body.model || "",
        latencyMs: Date.now() - started,
        error: String(err instanceof Error ? err.message : err).slice(0, 400),
      }, 502);
    }
  }

  // Context items management
  if (path === "/api/context/clear" && method === "POST") {
    const kept = (await getContextItems(env)).filter((c) => c.pinned);
    await saveContextItems(env, kept);
    return json({ ok: true, items: kept });
  }

  if (path.startsWith("/api/context/") && method === "PUT") {
    const id = decodeURIComponent(path.slice("/api/context/".length));
    const body = await readJson<Partial<ContextItem>>(request);
    const items = await getContextItems(env);
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return json({ error: "Not found" }, 404);
    items[idx] = { ...items[idx], ...body, id, updatedAt: new Date().toISOString() };
    await saveContextItems(env, items);
    return json({ ok: true, items });
  }

  if (path.startsWith("/api/context/") && method === "DELETE") {
    const id = decodeURIComponent(path.slice("/api/context/".length));
    const items = (await getContextItems(env)).filter((i) => i.id !== id);
    await saveContextItems(env, items);
    return json({ ok: true, items });
  }

  // Backup Export / Import (excludes raw secrets for safety)
  if (path === "/api/backup" && method === "GET") {
    const [settings, agendas, schedules, context, contacts, memories, integrations] = await Promise.all([
      getSettings(env),
      getAgendas(env),
      getSchedules(env),
      getContextItems(env),
      getContacts(env),
      getMemories(env),
      getIntegrations(env),
    ]);
    return json({
      version: 4,
      exportedAt: new Date().toISOString(),
      settings,
      agendas,
      schedules,
      context,
      contacts,
      memories,
      integrations: sanitizeIntegrationsForClient(integrations),
    });
  }

  if (path === "/api/backup" && method === "POST") {
    const body = await readJson<{
      settings?: Record<string, unknown>;
      agendas?: AgendaTemplate[];
      schedules?: CallSchedule[];
      context?: ContextItem[];
      contacts?: Contact[];
      memories?: MemoryItem[];
    }>(request);
    if (body.settings) await saveSettings(env, body.settings);
    if (Array.isArray(body.agendas) && body.agendas.length > 0) await saveAgendas(env, body.agendas);
    if (Array.isArray(body.schedules)) await saveSchedules(env, body.schedules);
    if (Array.isArray(body.context)) await saveContextItems(env, body.context);
    if (Array.isArray(body.contacts)) await saveContacts(env, body.contacts);
    if (Array.isArray(body.memories)) await saveMemories(env, body.memories);
    return json({ ok: true });
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!env.CALL_TOKEN) {
      return new Response("Set CALL_TOKEN in the worker's secrets.", { status: 500 });
    }

    const rEnv = await buildRuntimeEnv(env, url.origin);

    // Admin Dashboard UI
    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      const [session, settings] = await Promise.all([
        getAdminSession(request, env),
        getSettings(env),
      ]);
      const branding = {
        brandName: settings.brandName,
        brandSubtitle: settings.brandSubtitle,
        brandLogoText: settings.brandLogoText,
        brandLogoUrl: settings.brandLogoUrl,
        brandColor1: settings.brandColor1,
        brandColor2: settings.brandColor2,
      };
      if (!session) return html(renderLoginPage(branding));
      ctx.waitUntil(ensureWorkerUrlSaved(env, url.origin));
      return html(renderDashboardPage(branding));
    }

    // REST API routes
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, url, rEnv, ctx);
    }

    // Manual call trigger: GET https://<worker>/call?token=<CALL_TOKEN>[&agendaId=...&context=...]
    if (url.pathname === "/call") {
      if (!safeEqual(url.searchParams.get("token") ?? "", env.CALL_TOKEN)) {
        return new Response("Wrong or missing token", { status: 403 });
      }
      try {
        const res = await placeCall(
          rEnv,
          {
            agendaId: url.searchParams.get("agendaId") || undefined,
            extraContext: url.searchParams.get("context") || undefined,
            voice: url.searchParams.get("voice") || undefined,
            source: "manual",
          },
          ctx,
        );
        return new Response(`Calling ${res.toNumber} now (call ${res.callSid}).`);
      } catch (err) {
        return new Response(String(err), { status: 502 });
      }
    }

    // Twilio webhooks
    if (
      request.method === "POST" &&
      (url.pathname === "/voice" || url.pathname === "/respond" || url.pathname === "/status")
    ) {
      if (!safeEqual(url.searchParams.get("k") ?? "", rEnv.WEBHOOK_KEY)) {
        return new Response("Forbidden", { status: 403 });
      }
      const params = new URLSearchParams(await request.text());
      if (url.pathname === "/status") {
        return handleStatusCallback(rEnv, params, ctx);
      }
      const callSid = params.get("CallSid") ?? "unknown";
      if (url.pathname === "/voice") {
        return handleVoiceStart(rEnv, callSid);
      }
      return handleVoiceRespond(rEnv, callSid, params, ctx);
    }

    return new Response("Claude caller is running.", { status: 200 });
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (!env.CALL_TOKEN) throw new Error("Set CALL_TOKEN in the worker's secrets.");
    const rEnv = await buildRuntimeEnv(env);
    const results = await runDueSchedules(rEnv, (e, override) => placeCall(e, override, ctx));
    if (results.length > 0) {
      console.log("Scheduled runs:", JSON.stringify(results));
    }
  },
} satisfies ExportedHandler<Env>;
