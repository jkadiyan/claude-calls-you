import { generateWithFallback, getProviderModel } from "./llm";
import {
  getAgendas,
  getContacts,
  getContextItems,
  getIntegrations,
  getMemories,
  getSettings,
  getYouTubeSnapshot,
  hmacSha256Hex,
  listCallLogs,
  normalizeMemoryKey,
  normalizePhone,
  safeEqual,
  saveIntegrations,
  saveMemories,
  saveYouTubeSnapshot,
  sha256Hex,
  uid,
  upsertMemory,
} from "./store";
import {
  CallEvent,
  CallLog,
  CallOverride,
  CallSummary,
  Env,
  IntegrationsConfig,
  MemoryCategory,
  MemoryItem,
  RuntimeEnv,
  YouTubeSnapshot,
  YouTubeVideo,
} from "./types";

function isValidHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export async function postWebhook(
  url: string,
  payload: unknown,
  opts?: {
    signingSecret?: string;
    authHeaderName?: string;
    authHeaderValue?: string;
  },
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!url || !isValidHttpUrl(url)) {
    return { ok: false, status: 0, error: "Invalid webhook URL" };
  }
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "claude-calls-you/2.0",
  };
  if (opts?.signingSecret) {
    headers["X-Claude-Signature"] = `sha256=${await hmacSha256Hex(opts.signingSecret, body)}`;
  }
  if (opts?.authHeaderName && opts?.authHeaderValue) {
    headers[opts.authHeaderName] = opts.authHeaderValue;
  }
  try {
    const res = await fetch(url, { method: "POST", headers, body });
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 200);
      return { ok: false, status: res.status, error: txt || `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: String(err).slice(0, 200) };
  }
}

export async function sendTelegramMessage(
  cfg: IntegrationsConfig["telegram"],
  text: string,
  overrideChatId?: string,
): Promise<{ ok: boolean; error?: string }> {
  const targetChatId = (overrideChatId || cfg.chatId || "").trim();
  if (!cfg.botToken || !targetChatId) {
    return { ok: false, error: "Bot token and Chat ID are required." };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: targetChatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      return { ok: false, error: `Telegram ${res.status}: ${body}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

export async function telegramWebhookSecret(
  botToken: string,
  integrationKey: string,
): Promise<string> {
  return (await sha256Hex(`tg-wh:${botToken}:${integrationKey}`)).slice(0, 48);
}

export function getAllowedTelegramChatIds(cfg: IntegrationsConfig["telegram"]): string[] {
  const ids = new Set<string>();
  const primary = (cfg.chatId || "").trim();
  if (primary) ids.add(primary);
  for (const part of (cfg.allowedChatIds || "").split(",")) {
    const cleaned = part.trim();
    if (cleaned) ids.add(cleaned);
  }
  return [...ids];
}

export async function setTelegramWebhook(
  env: Env,
  workerUrl: string,
): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  const cfg = await getIntegrations(env);
  if (!cfg.telegram.botToken) {
    return { ok: false, error: "Save your Telegram Bot Token first." };
  }
  if (!workerUrl || !/^https:\/\//.test(workerUrl)) {
    return { ok: false, error: "A public HTTPS Worker URL is required by Telegram." };
  }
  const secret = await telegramWebhookSecret(cfg.telegram.botToken, cfg.integrationKey);
  const webhookUrl = `${workerUrl.replace(/\/+$/, "")}/api/telegram/webhook`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secret,
        allowed_updates: ["message"],
        drop_pending_updates: true,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      cfg.telegram.lastError = data.description || `HTTP ${res.status}`;
      await saveIntegrations(env, cfg);
      return { ok: false, error: cfg.telegram.lastError };
    }
    cfg.telegram.enabled = true;
    cfg.telegram.webhookEnabled = true;
    cfg.telegram.webhookRegisteredAt = new Date().toISOString();
    cfg.telegram.lastError = "";
    await saveIntegrations(env, cfg);
    return { ok: true, webhookUrl };
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

export async function deleteTelegramWebhook(
  env: Env,
): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getIntegrations(env);
  if (!cfg.telegram.botToken) return { ok: false, error: "No Telegram Bot Token saved." };
  try {
    const res = await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/deleteWebhook`, {
      method: "POST",
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    cfg.telegram.webhookEnabled = false;
    await saveIntegrations(env, cfg);
    return data.ok ? { ok: true } : { ok: false, error: data.description || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

export interface TelegramUpdate {
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: number | string; type?: string };
    from?: { id?: number | string; first_name?: string; username?: string };
  };
}

export async function handleTelegramWebhook(
  env: RuntimeEnv,
  secretHeader: string,
  update: TelegramUpdate,
  placeCallFn: (
    e: RuntimeEnv,
    override: CallOverride,
    ctx?: ExecutionContext,
  ) => Promise<{ callSid: string; toNumber: string; agendaName: string; contactName?: string }>,
  ctx?: ExecutionContext,
): Promise<{ status: number; body: string }> {
  const cfg = await getIntegrations(env);
  if (!cfg.telegram.botToken) return { status: 404, body: "Not configured" };

  const expected = await telegramWebhookSecret(cfg.telegram.botToken, cfg.integrationKey);
  if (!secretHeader || !safeEqual(secretHeader, expected)) {
    return { status: 403, body: "Forbidden" };
  }

  const msg = update.message;
  const chatId = msg?.chat?.id !== undefined ? String(msg.chat.id) : "";
  const text = (msg?.text || "").trim();
  if (!chatId || !text) return { status: 200, body: "OK" };

  const allowed = getAllowedTelegramChatIds(cfg.telegram);
  // Require configured Chat ID allowlist so strangers can't trigger phone calls
  if (allowed.length === 0 || !allowed.includes(chatId)) {
    if (text.startsWith("/start") || text.startsWith("/help")) {
      await sendTelegramMessage(
        cfg.telegram,
        `🔒 Unauthorized chat.\nYour Chat ID is: ${chatId}\nAdd this Chat ID inside /admin → Ecosystem Hub → Telegram Bot.`,
        chatId,
      );
    }
    return { status: 200, body: "Ignored" };
  }

  const reply = (body: string) => sendTelegramMessage(cfg.telegram, body, chatId);

  const lower = text.toLowerCase();
  if (lower === "/start" || lower === "/help") {
    await reply(
      [
        "📞 Claude Calls You — Bot Ready!",
        "",
        "Send ANY message and I will call your phone right away with that message as context.",
        "",
        "Commands:",
        "/call — Call me now (default agenda)",
        "/call <note> — Call me with context",
        "/callto <name or +91...> [note] — Call a contact",
        "/remember <key>: <value> — Save to Memory DB",
        "/memories — Show recent memories",
        "/contacts — List saved contacts",
        "/agendas — List agenda templates",
        "/status — Bot & AI status",
        "",
        `Your Chat ID: ${chatId}`,
      ].join("\n"),
    );
    return { status: 200, body: "OK" };
  }

  if (lower === "/status") {
    const [settings, calls, memories, contacts] = await Promise.all([
      getSettings(env),
      listCallLogs(env, 100),
      getMemories(env),
      getContacts(env),
    ]);
    const prov = settings.aiProvider || "anthropic";
    const model = getProviderModel(settings, prov, env);
    await reply(
      `✅ Online\nAI: ${prov}:${model}\nCalls logged: ${calls.length}\nMemories: ${memories.length}\nContacts: ${contacts.length}`,
    );
    return { status: 200, body: "OK" };
  }

  if (lower === "/contacts") {
    const contacts = await getContacts(env);
    if (!contacts.length) {
      await reply("No contacts saved yet. Add them in /admin → Contacts.");
    } else {
      await reply(
        "👥 Contacts:\n" +
          contacts
            .slice(0, 20)
            .map((c) => `• ${c.name} — ${c.phone}${c.relationship ? ` (${c.relationship})` : ""}`)
            .join("\n"),
      );
    }
    return { status: 200, body: "OK" };
  }

  if (lower === "/agendas") {
    const agendas = await getAgendas(env);
    await reply(
      "📋 Agendas:\n" +
        agendas.map((a) => `• ${a.name} (${a.mode === "agenda" ? `${a.items.length} items` : "freeform"})`).join("\n"),
    );
    return { status: 200, body: "OK" };
  }

  if (lower === "/memories") {
    const memories = await getMemories(env);
    if (!memories.length) {
      await reply("Memory DB is empty. Use /remember key: value or tell me during a call.");
    } else {
      await reply(
        "🧠 Recent Memories:\n" +
          memories
            .slice(0, 12)
            .map((m) => `• ${m.key}: ${m.value}`)
            .join("\n"),
      );
    }
    return { status: 200, body: "OK" };
  }

  if (lower.startsWith("/remember ")) {
    const rest = text.slice("/remember ".length).trim();
    const sep = rest.indexOf(":") >= 0 ? ":" : rest.indexOf("=") >= 0 ? "=" : "";
    if (!sep) {
      await reply("Format: /remember <key>: <value>\nExample: /remember gym_time: 7 AM daily");
      return { status: 200, body: "OK" };
    }
    const idx = rest.indexOf(sep);
    const key = rest.slice(0, idx).trim();
    const val = rest.slice(idx + 1).trim();
    if (!key || !val) {
      await reply("Format: /remember <key>: <value>");
      return { status: 200, body: "OK" };
    }
    const saved = await upsertMemory(env, { category: "note", key, value: val });
    await reply(`🧠 ${saved.updated ? "Updated" : "Saved"}: ${saved.item.key} = ${saved.item.value}`);
    return { status: 200, body: "OK" };
  }

  if (lower.startsWith("/callto ")) {
    const rest = text.slice("/callto ".length).trim();
    const spaceIdx = rest.indexOf(" ");
    const targetRaw = spaceIdx >= 0 ? rest.slice(0, spaceIdx).trim() : rest;
    const note = spaceIdx >= 0 ? rest.slice(spaceIdx + 1).trim() : "";
    const contacts = await getContacts(env);
    const matched = contacts.find(
      (c) =>
        c.name.toLowerCase() === targetRaw.toLowerCase() ||
        c.name.toLowerCase().includes(targetRaw.toLowerCase()),
    );
    const normalized = normalizePhone(targetRaw);
    const isPhone = /^\+\d{7,15}$/.test(normalized);
    if (!matched && !isPhone) {
      await reply(`Contact "${targetRaw}" not found. Send /contacts to see names or pass +91XXXXXXXXXX.`);
      return { status: 200, body: "OK" };
    }
    try {
      const res = await placeCallFn(
        env,
        {
          contactId: matched?.id,
          targetNumber: matched ? undefined : normalized,
          extraContext: note || undefined,
          source: "telegram-bot",
        },
        ctx,
      );
      await reply(
        `📞 Calling ${res.contactName ? `${res.contactName} (${res.toNumber})` : res.toNumber} now!\nCall SID: ${res.callSid}`,
      );
    } catch (err) {
      await reply(`❌ Call failed: ${String(err instanceof Error ? err.message : err).slice(0, 250)}`);
    }
    return { status: 200, body: "OK" };
  }

  // /call command OR any plain text message (when callOnAnyMessage is enabled)
  const isCallCmd = lower === "/call" || lower.startsWith("/call ");
  if (isCallCmd || (!text.startsWith("/") && cfg.telegram.callOnAnyMessage !== false)) {
    const note = isCallCmd ? text.slice(5).trim() : text;
    try {
      const res = await placeCallFn(
        env,
        {
          extraContext: note
            ? `The user just messaged you on Telegram asking for this call: "${note}". Start right away addressing what they wrote.`
            : undefined,
          source: "telegram-bot",
        },
        ctx,
      );
      await reply(
        `📞 Calling ${res.toNumber} now!` +
          (note ? `\nContext: ${note.slice(0, 120)}` : "") +
          `\nAgenda: ${res.agendaName}`,
      );
    } catch (err) {
      await reply(`❌ Call failed: ${String(err instanceof Error ? err.message : err).slice(0, 250)}`);
    }
    return { status: 200, body: "OK" };
  }

  await reply("Unknown command. Send /help to see options, or send any normal message to trigger a call.");
  return { status: 200, body: "OK" };
}

function normalizeWhatsAppAddress(num: string): string {
  const cleaned = num.trim();
  if (!cleaned) return "";
  return cleaned.startsWith("whatsapp:") ? cleaned : `whatsapp:${cleaned}`;
}

export async function sendWhatsAppMessage(
  env: Env,
  cfg: IntegrationsConfig["whatsapp"],
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  const bodyText = text.slice(0, 1500);
  if (cfg.provider === "n8n") {
    if (!cfg.n8nWebhookUrl) return { ok: false, error: "WhatsApp n8n webhook URL missing." };
    const r = await postWebhook(cfg.n8nWebhookUrl, {
      channel: "whatsapp",
      to: cfg.toNumber,
      message: bodyText,
      timestamp: new Date().toISOString(),
    });
    return r.ok ? { ok: true } : { ok: false, error: r.error || `HTTP ${r.status}` };
  }

  if (cfg.provider === "meta") {
    if (!cfg.metaPhoneNumberId || !cfg.metaAccessToken || !cfg.toNumber) {
      return { ok: false, error: "Meta Phone Number ID, Access Token, and To number required." };
    }
    const toDigits = cfg.toNumber.replace(/[^\d]/g, "");
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.metaPhoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cfg.metaAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: toDigits,
            type: "text",
            text: { body: bodyText },
          }),
        },
      );
      if (!res.ok) {
        return { ok: false, error: `Meta ${res.status}: ${(await res.text()).slice(0, 250)}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err).slice(0, 200) };
    }
  }

  // Default: Twilio WhatsApp (reuses existing restricted Twilio key — needs WhatsApp/Messaging permission)
  const from = normalizeWhatsAppAddress(cfg.twilioFrom);
  const to = normalizeWhatsAppAddress(cfg.toNumber || env.MY_PHONE_NUMBER);
  if (!from || !to) return { ok: false, error: "Twilio WhatsApp From and To numbers required." };
  try {
    const form = new URLSearchParams({ From: from, To: to, Body: bodyText });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + btoa(`${env.TWILIO_API_KEY_SID}:${env.TWILIO_API_KEY_SECRET}`),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
      },
    );
    if (!res.ok) {
      return { ok: false, error: `Twilio WhatsApp ${res.status}: ${(await res.text()).slice(0, 250)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 200) };
  }
}

export async function fetchYouTubeStats(env: Env): Promise<{
  ok: boolean;
  snapshot?: YouTubeSnapshot;
  error?: string;
}> {
  const cfg = await getIntegrations(env);
  const yt = cfg.youtube;
  if (!yt.apiKey) {
    return { ok: false, error: "Add a YouTube Data API v3 key to sync live channel stats." };
  }
  const channelParam = yt.channelId
    ? `id=${encodeURIComponent(yt.channelId.trim())}`
    : yt.channelHandle
      ? `forHandle=${encodeURIComponent(yt.channelHandle.trim().replace(/^@/, ""))}`
      : "";
  if (!channelParam) {
    return { ok: false, error: "Add a Channel ID (UC...) or Handle (@name)." };
  }

  try {
    const chUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${channelParam}&key=${encodeURIComponent(yt.apiKey)}`;
    const chRes = await fetch(chUrl);
    if (!chRes.ok) {
      const msg = `YouTube API ${chRes.status}: ${(await chRes.text()).slice(0, 200)}`;
      yt.lastError = msg;
      await saveIntegrations(env, cfg);
      return { ok: false, error: msg };
    }
    const chData = (await chRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: { title?: string };
        statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    };
    const ch = chData.items?.[0];
    if (!ch) {
      yt.lastError = "Channel not found.";
      await saveIntegrations(env, cfg);
      return { ok: false, error: "Channel not found." };
    }

    const recentVideos: YouTubeVideo[] = [];
    const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
    if (uploadsId) {
      const plUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=5&playlistId=${encodeURIComponent(uploadsId)}&key=${encodeURIComponent(yt.apiKey)}`;
      const plRes = await fetch(plUrl);
      if (plRes.ok) {
        const plData = (await plRes.json()) as {
          items?: Array<{
            snippet?: {
              title?: string;
              publishedAt?: string;
              resourceId?: { videoId?: string };
            };
          }>;
        };
        const ids = (plData.items || [])
          .map((i) => i.snippet?.resourceId?.videoId)
          .filter((x): x is string => Boolean(x));

        const statsMap = new Map<
          string,
          { viewCount?: string; likeCount?: string; commentCount?: string }
        >();
        if (ids.length > 0) {
          const vsUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(ids.join(","))}&key=${encodeURIComponent(yt.apiKey)}`;
          const vsRes = await fetch(vsUrl);
          if (vsRes.ok) {
            const vsData = (await vsRes.json()) as {
              items?: Array<{
                id: string;
                statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
              }>;
            };
            for (const v of vsData.items || []) statsMap.set(v.id, v.statistics || {});
          }
        }

        for (const item of plData.items || []) {
          const vid = item.snippet?.resourceId?.videoId;
          if (!vid) continue;
          const st = statsMap.get(vid);
          recentVideos.push({
            id: vid,
            title: item.snippet?.title || "Untitled",
            publishedAt: item.snippet?.publishedAt || "",
            views: st?.viewCount ? Number(st.viewCount) : undefined,
            likes: st?.likeCount ? Number(st.likeCount) : undefined,
            comments: st?.commentCount ? Number(st.commentCount) : undefined,
            url: `https://youtube.com/watch?v=${vid}`,
          });
        }
      }
    }

    const snapshot: YouTubeSnapshot = {
      channelTitle: ch.snippet?.title || "YouTube Channel",
      channelId: ch.id,
      subscribers: ch.statistics?.subscriberCount ? Number(ch.statistics.subscriberCount) : undefined,
      totalViews: ch.statistics?.viewCount ? Number(ch.statistics.viewCount) : undefined,
      videoCount: ch.statistics?.videoCount ? Number(ch.statistics.videoCount) : undefined,
      recentVideos,
      fetchedAt: new Date().toISOString(),
    };

    await saveYouTubeSnapshot(env, snapshot);
    yt.lastSyncedAt = snapshot.fetchedAt;
    yt.lastError = "";
    await saveIntegrations(env, cfg);

    return { ok: true, snapshot };
  } catch (err) {
    const msg = String(err).slice(0, 200);
    yt.lastError = msg;
    await saveIntegrations(env, cfg);
    return { ok: false, error: msg };
  }
}

export async function buildLiveContextBlock(
  env: Env,
  extraContext?: string,
  contactId?: string,
): Promise<string> {
  const [settings, cfg, items, ytSnap, memories] = await Promise.all([
    getSettings(env),
    getIntegrations(env),
    getContextItems(env),
    getYouTubeSnapshot(env),
    getMemories(env),
  ]);

  const sections: string[] = [];

  if (settings.injectMemories && memories.length > 0) {
    const scoped = memories
      .filter((m) => !m.contactId || (contactId && m.contactId === contactId))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 40);
    if (scoped.length > 0) {
      const memLines = scoped.map((m) => {
        const who = m.contactId ? `[${m.contactName || "contact"}] ` : "";
        return `- ${who}(${m.category}) ${m.key}: ${m.value}`;
      });
      sections.push(
        "Long-term memory database (facts, details, tasks, preferences saved from previous calls — recall them accurately whenever the user asks, and confirm clearly whenever the user asks you to save/update/forget something so it gets saved after the call):\n" +
          memLines.join("\n"),
      );
    }
  }

  if (extraContext?.trim()) {
    sections.push(`Call-specific context:\n${extraContext.trim()}`);
  }

  if (settings.injectLiveContext) {
    const active = items.filter((i) => i.enabled);
    if (active.length > 0) {
      active.sort((a, b) => Number(b.pinned) - Number(a.pinned));
      const lines = active.slice(0, 12).map((i) => `- [${i.source}] ${i.title}: ${i.content}`);
      sections.push(`Live ecosystem updates:\n${lines.join("\n")}`);
    }
  }

  if (cfg.instagram.enabled && cfg.instagram.includeInContext && cfg.instagram.accountNotes.trim()) {
    sections.push(
      `Instagram (@${cfg.instagram.handle.replace(/^@/, "") || "account"}) notes:\n${cfg.instagram.accountNotes.trim()}`,
    );
  }

  if (settings.injectYouTubeStats && cfg.youtube.enabled && cfg.youtube.includeInContext && ytSnap) {
    const latest = ytSnap.recentVideos
      .slice(0, 3)
      .map((v) => `"${v.title}" (${v.views ?? "?"} views, ${v.comments ?? "?"} comments)`)
      .join("; ");
    sections.push(
      `YouTube (${ytSnap.channelTitle}): ${ytSnap.subscribers ?? "?"} subscribers, ${ytSnap.totalViews ?? "?"} total views, ${ytSnap.videoCount ?? "?"} videos.` +
        (latest ? ` Latest videos: ${latest}.` : ""),
    );
  }

  return sections.join("\n\n");
}

export async function extractAndSaveMemories(
  env: Env,
  log: CallLog,
): Promise<{ added: number; updated: number; deleted: number; items: MemoryItem[] }> {
  const empty = { added: 0, updated: 0, deleted: 0, items: [] as MemoryItem[] };
  if (!log.transcript || log.transcript.length === 0) return empty;
  const settings = await getSettings(env);
  const transcriptText = log.transcript
    .filter((t) => t.role !== "system")
    .map((t) => `${t.role === "assistant" ? settings.assistantName : "User"}: ${t.text}`)
    .join("\n");
  if (!transcriptText.trim()) return empty;

  const existing = await getMemories(env);
  const scopeContactId = log.contactId || "";
  const existingScoped = existing
    .filter((m) => (m.contactId || "") === scopeContactId)
    .slice(0, 40)
    .map((m) => `- ${m.key} (${m.category}): ${m.value}`)
    .join("\n");

  const prompt = [
    "Extract ONLY durable facts, details, preferences, tasks, reminders, budgets, dates, names, ideas, or updates that the USER explicitly asked to remember or clearly shared for future calls.",
    "Do NOT save greetings, filler, small talk, or assistant questions.",
    "If the user updated an existing fact, reuse the exact existing key with action='upsert'.",
    "If the user asked to forget/delete an existing fact, return action='delete' with that key.",
    'Return ONLY a valid JSON array (or [] if nothing worth saving), e.g.: [{"action":"upsert","category":"finance","key":"rahul_website_budget","value":"₹25,000 approved"}]',
    "Allowed categories: fact, preference, task, reminder, contact, finance, idea, note.",
    existingScoped ? `Existing memory keys:\n${existingScoped}` : "Existing memory keys: (none)",
  ].join("\n");

  try {
    const res = await generateWithFallback({
      env,
      settings,
      maxTokens: 900,
      timeoutMs: 15_000,
      system: prompt,
      history: [{ role: "user", content: transcriptText }],
    });
    const arrMatch = res.text.match(/\[[\s\S]*\]/);
    if (!arrMatch) return empty;
    const ops = JSON.parse(arrMatch[0]) as Array<{
      action?: string;
      category?: string;
      key?: string;
      value?: string;
    }>;
    if (!Array.isArray(ops) || ops.length === 0) return empty;

    const validCats: MemoryCategory[] = [
      "fact",
      "preference",
      "task",
      "reminder",
      "contact",
      "finance",
      "idea",
      "note",
    ];
    let added = 0;
    let updated = 0;
    let deleted = 0;
    const now = new Date().toISOString();

    for (const op of ops.slice(0, 15)) {
      const rawKey = (op.key || "").trim();
      if (!rawKey) continue;
      const normKey = normalizeMemoryKey(rawKey);
      if (!normKey) continue;

      const idx = existing.findIndex(
        (m) => (m.contactId || "") === scopeContactId && normalizeMemoryKey(m.key) === normKey,
      );
      if (op.action === "delete") {
        if (idx >= 0) {
          existing.splice(idx, 1);
          deleted++;
        }
        continue;
      }

      const val = (op.value || "").trim().slice(0, 600);
      if (!val) continue;
      const cat: MemoryCategory = validCats.includes(op.category as MemoryCategory)
        ? (op.category as MemoryCategory)
        : "fact";

      if (idx >= 0) {
        existing[idx] = {
          ...existing[idx],
          category: cat,
          key: normKey,
          value: val,
          sourceCallSid: log.callSid,
          updatedAt: now,
        };
        const [moved] = existing.splice(idx, 1);
        existing.unshift(moved);
        updated++;
      } else {
        existing.unshift({
          id: uid("mem"),
          contactId: scopeContactId,
          contactName: log.contactName || undefined,
          category: cat,
          key: normKey,
          value: val,
          sourceCallSid: log.callSid,
          createdAt: now,
          updatedAt: now,
        });
        added++;
      }
    }

    if (added || updated || deleted) {
      await saveMemories(env, existing);
    }
    return { added, updated, deleted, items: existing };
  } catch (err) {
    console.error("Memory extraction failed:", err);
    return empty;
  }
}

export async function generateCallSummary(env: Env, log: CallLog): Promise<CallSummary | null> {
  if (!log.transcript || log.transcript.length === 0) return null;
  const settings = await getSettings(env);
  const transcriptText = log.transcript
    .filter((t) => t.role !== "system")
    .map((t) => `${t.role === "assistant" ? settings.assistantName : "User"}: ${t.text}`)
    .join("\n");
  if (!transcriptText.trim()) return null;

  try {
    const res = await generateWithFallback({
      env,
      settings,
      maxTokens: 600,
      timeoutMs: 15_000,
      system:
        'Summarize this phone call transcript concisely in English (preserving important Hindi/Hinglish proper nouns). Return ONLY valid JSON with keys: {"summary": "2-3 sentence summary", "actionItems": ["short item"], "sentiment": "positive|neutral|stressed|productive"}',
      history: [{ role: "user", content: transcriptText }],
    });
    const raw = res.text.trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]) as {
      summary?: string;
      actionItems?: string[];
      sentiment?: string;
    };
    return {
      summary: (parsed.summary || "").trim() || "Call completed.",
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.map((x) => String(x).trim()).filter(Boolean)
        : [],
      sentiment: (parsed.sentiment || "neutral").trim(),
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.error("Summary generation failed:", err);
    return null;
  }
}

export function formatCallNotificationText(log: CallLog): string {
  const lines: string[] = [
    `📞 Call Summary — ${log.agendaName || "Claude Call"}`,
    `Status: ${log.status} | Turns: ${log.turnCount}` +
      (log.durationSec ? ` | Duration: ${log.durationSec}s` : "") +
      (log.source ? ` | Source: ${log.source}` : ""),
  ];
  if (log.agendaDone) lines.push(`Agenda Done: ${log.agendaDone}`);
  if (log.summary) {
    lines.push("", log.summary.summary);
    if (log.summary.actionItems.length > 0) {
      lines.push("", "Action Items:");
      for (const item of log.summary.actionItems) lines.push(`• ${item}`);
    }
  } else if (log.error) {
    lines.push("", `Error: ${log.error}`);
  }
  return lines.join("\n");
}

export async function emitEvent(
  env: Env,
  event: CallEvent,
  payload: Record<string, unknown>,
  log?: CallLog,
): Promise<void> {
  const cfg = await getIntegrations(env);
  let dirty = false;
  const envelope = {
    event,
    timestamp: new Date().toISOString(),
    ...payload,
  };

  // Primary n8n webhook
  if (cfg.n8n.enabled && cfg.n8n.webhookUrl && cfg.n8n.events.includes(event)) {
    const r = await postWebhook(cfg.n8n.webhookUrl, envelope, {
      signingSecret: cfg.n8n.signingSecret,
      authHeaderName: cfg.n8n.authHeaderName,
      authHeaderValue: cfg.n8n.authHeaderValue,
    });
    cfg.n8n.lastFiredAt = envelope.timestamp;
    cfg.n8n.lastStatus = r.status;
    cfg.n8n.lastError = r.ok ? "" : r.error || `HTTP ${r.status}`;
    dirty = true;
  }

  // Custom / ecosystem webhooks
  for (const wh of cfg.webhooks) {
    if (!wh.enabled || !wh.url || !wh.events.includes(event)) continue;
    const r = await postWebhook(wh.url, envelope, {
      signingSecret: wh.signingSecret,
      authHeaderName: wh.authHeaderName,
      authHeaderValue: wh.authHeaderValue,
    });
    wh.lastFiredAt = envelope.timestamp;
    wh.lastStatus = r.status;
    wh.lastError = r.ok ? "" : r.error || `HTTP ${r.status}`;
    dirty = true;
  }

  // Telegram summary/failure alerts
  if (cfg.telegram.enabled && cfg.telegram.botToken && cfg.telegram.chatId && log) {
    const shouldSend =
      (event === "call.summary" && cfg.telegram.sendSummary) ||
      (event === "call.failed" && cfg.telegram.sendFailures);
    if (shouldSend) {
      const r = await sendTelegramMessage(cfg.telegram, formatCallNotificationText(log));
      cfg.telegram.lastSentAt = envelope.timestamp;
      cfg.telegram.lastError = r.ok ? "" : r.error || "Send failed";
      dirty = true;
    }
  }

  // WhatsApp summary
  if (cfg.whatsapp.enabled && cfg.whatsapp.sendSummary && log && event === "call.summary") {
    const r = await sendWhatsAppMessage(env, cfg.whatsapp, formatCallNotificationText(log));
    cfg.whatsapp.lastSentAt = envelope.timestamp;
    cfg.whatsapp.lastError = r.ok ? "" : r.error || "Send failed";
    dirty = true;
  }

  if (dirty) {
    await saveIntegrations(env, cfg);
  }
}
