import { generateWithFallback, getProviderModel } from "./llm";
import {
  getAgendas,
  getContacts,
  getContextItems,
  getIntegrations,
  getMemories,
  getSchedules,
  getSettings,
  getYouTubeSnapshot,
  hmacSha256Hex,
  listCallLogs,
  normalizeMemoryKey,
  normalizePhone,
  safeEqual,
  saveContextItems,
  saveIntegrations,
  saveMemories,
  saveSchedules,
  saveSettings,
  saveYouTubeSnapshot,
  sha256Hex,
  uid,
  upsertMemory,
} from "./store";
import {
  AIProvider,
  CallEvent,
  CallLog,
  CallOverride,
  CallSchedule,
  CallSummary,
  Env,
  IntegrationsConfig,
  MemoryCategory,
  MemoryItem,
  RuntimeEnv,
  ScheduleRepeat,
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
  replyMarkup?: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const targetChatId = (overrideChatId || cfg.chatId || "").trim();
  if (!cfg.botToken || !targetChatId) {
    return { ok: false, error: "Bot token and Chat ID are required." };
  }
  try {
    const payload: Record<string, unknown> = {
      chat_id: targetChatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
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

async function answerTelegramCallback(
  botToken: string,
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text: text?.slice(0, 180) }),
    });
  } catch {
    // non-fatal
  }
}

const TELEGRAM_BOT_COMMANDS = [
  { command: "menu", description: "Open tappable control buttons" },
  { command: "call", description: "Call me now (optional note)" },
  { command: "callto", description: "Call a contact or phone number" },
  { command: "callwith", description: "Call using a specific agenda" },
  { command: "ask", description: "Chat with AI (uses Memory DB)" },
  { command: "remember", description: "Save fact: /remember key: value" },
  { command: "forget", description: "Delete memory by key" },
  { command: "memories", description: "List or search Memory DB" },
  { command: "schedules", description: "List scheduled calls" },
  { command: "schedule", description: "Add schedule: HH:MM daily Name" },
  { command: "contacts", description: "List saved contacts" },
  { command: "addcontact", description: "Add contact: Name Phone [Tag]" },
  { command: "agendas", description: "List call agendas" },
  { command: "useagenda", description: "Switch default agenda" },
  { command: "context", description: "Push live note: title: text" },
  { command: "history", description: "Recent calls & AI summaries" },
  { command: "youtube", description: "Latest YouTube channel stats" },
  { command: "status", description: "AI model & system stats" },
  { command: "help", description: "Show all commands" },
];

export async function setTelegramCommands(botToken: string): Promise<void> {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: TELEGRAM_BOT_COMMANDS }),
    });
  } catch {
    // non-fatal
  }
}

const TG_MENU_MARKUP = {
  inline_keyboard: [
    [
      { text: "📞 Call Me Now", callback_data: "act:call" },
      { text: "📜 Last Calls", callback_data: "act:history" },
    ],
    [
      { text: "📋 Agendas", callback_data: "act:agendas" },
      { text: "⏰ Schedules", callback_data: "act:schedules" },
    ],
    [
      { text: "👥 Contacts", callback_data: "act:contacts" },
      { text: "🧠 Memories", callback_data: "act:memories" },
    ],
    [
      { text: "📺 YouTube", callback_data: "act:youtube" },
      { text: "📊 Status", callback_data: "act:status" },
    ],
  ],
};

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
        allowed_updates: ["message", "callback_query"],
        drop_pending_updates: true,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      cfg.telegram.lastError = data.description || `HTTP ${res.status}`;
      await saveIntegrations(env, cfg);
      return { ok: false, error: cfg.telegram.lastError };
    }
    await setTelegramCommands(cfg.telegram.botToken);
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
  callback_query?: {
    id?: string;
    data?: string;
    message?: { chat?: { id?: number | string } };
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

  // Handle inline keyboard button taps
  const cb = update.callback_query;
  const isCallback = Boolean(cb?.data && cb?.message?.chat?.id !== undefined);
  const chatId = isCallback
    ? String(cb!.message!.chat!.id)
    : update.message?.chat?.id !== undefined
      ? String(update.message.chat.id)
      : "";
  const callbackMap: Record<string, string> = {
    "act:call": "/call",
    "act:history": "/history",
    "act:agendas": "/agendas",
    "act:schedules": "/schedules",
    "act:contacts": "/contacts",
    "act:memories": "/memories",
    "act:youtube": "/youtube",
    "act:status": "/status",
  };
  const text = isCallback
    ? callbackMap[cb!.data!] || "/menu"
    : (update.message?.text || "").trim();
  if (!chatId || !text) return { status: 200, body: "OK" };

  if (isCallback && cb?.id) {
    const ack = answerTelegramCallback(cfg.telegram.botToken, cb.id);
    if (ctx) ctx.waitUntil(ack);
    else await ack;
  }

  const allowed = getAllowedTelegramChatIds(cfg.telegram);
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

  const reply = (body: string, markup?: Record<string, unknown>) =>
    sendTelegramMessage(cfg.telegram, body, chatId, markup);

  const lower = text.toLowerCase();
  const cmd = lower.split(/\s+/)[0].split("@")[0];
  const args = text.slice(text.split(/\s+/)[0].length).trim();

  if (cmd === "/menu") {
    await reply("🎛️ Control Panel — tap any button or send a message to trigger a call:", TG_MENU_MARKUP);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/start" || cmd === "/help") {
    await reply(
      [
        "📞 Claude Calls You — Full Remote Control",
        "",
        "Send ANY normal message and I'll call your phone right away with that context!",
        "",
        "Calling:",
        "/call [note] — Call me now",
        "/callto <name or +91...> [note] — Call a contact",
        "/callwith <agenda> | [note] — Call with specific agenda",
        "",
        "AI & Memory DB:",
        "/ask <question> — Chat here (uses Memory DB & context)",
        "/remember <key>: <value> — Save/update memory",
        "/forget <key> — Delete memory",
        "/memories [search] — View/search memories",
        "",
        "Schedules & Data:",
        "/schedules — List schedules",
        "/schedule <HH:MM> <daily|weekdays|weekends|once> <Name>",
        "/pause <name> · /resume <name> · /delschedule <name>",
        "/contacts · /addcontact <Name> <Phone> [Tag] | [Notes]",
        "/agendas · /useagenda <name>",
        "/context <title>: <content> — Push live call note",
        "/history — Last 5 calls & summaries",
        "/youtube — Live synced YouTube stats",
        "/provider <gemini|groq|openrouter|anthropic|openai>",
        "/voice <Polly.Kajal-Neural|Polly.Aditi|...>",
        "/status — System overview · /menu — Buttons",
        "",
        `Your Chat ID: ${chatId}`,
      ].join("\n"),
      TG_MENU_MARKUP,
    );
    return { status: 200, body: "OK" };
  }

  if (cmd === "/status") {
    const [settings, calls, memories, contacts, schedules] = await Promise.all([
      getSettings(env),
      listCallLogs(env, 100),
      getMemories(env),
      getContacts(env),
      getSchedules(env),
    ]);
    const prov = settings.aiProvider || "anthropic";
    const model = getProviderModel(settings, prov, env);
    const activeSch = schedules.filter((s) => s.enabled).length;
    await reply(
      [
        "✅ System Online",
        `AI: ${prov}:${model}`,
        settings.fallbackProvider ? `Fallback: ${settings.fallbackProvider}` : "",
        `Voice: ${settings.ttsVoice} (${settings.callLanguage})`,
        `Calls logged: ${calls.length}`,
        `Memories: ${memories.length} | Contacts: ${contacts.length}`,
        `Schedules: ${activeSch} active / ${schedules.length} total`,
        `Timezone: ${settings.timezone}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    return { status: 200, body: "OK" };
  }

  if (cmd === "/history" || cmd === "/lastcall") {
    const calls = await listCallLogs(env, 5);
    if (!calls.length) {
      await reply("No calls logged yet.");
      return { status: 200, body: "OK" };
    }
    const lines = calls.map((c, i) => {
      const who = c.contactName ? `${c.contactName} (${c.toNumber})` : c.toNumber;
      const sum = c.summary?.summary ? `\n   ${c.summary.summary.slice(0, 140)}` : "";
      const err = c.error ? `\n   ⚠️ ${c.error.slice(0, 120)}` : "";
      return `${i + 1}. ${c.agendaName} — ${c.status} (${c.durationSec || 0}s, ${c.turnCount} turns)\n   To: ${who} · ${c.model}${sum}${err}`;
    });
    await reply("📜 Recent Calls:\n\n" + lines.join("\n\n"));
    return { status: 200, body: "OK" };
  }

  if (cmd === "/youtube") {
    const snap = await getYouTubeSnapshot(env);
    if (!snap) {
      await reply("No YouTube snapshot yet. Sync once in /admin → Ecosystem Hub → YouTube.");
      return { status: 200, body: "OK" };
    }
    const vids = (snap.recentVideos || [])
      .slice(0, 3)
      .map((v) => `• ${v.title} (${v.views ?? "?"} views)`)
      .join("\n");
    await reply(
      `📺 ${snap.channelTitle}\nSubs: ${snap.subscribers ?? "—"} | Views: ${snap.totalViews ?? "—"} | Videos: ${snap.videoCount ?? "—"}\n${vids ? `\nLatest:\n${vids}` : ""}`,
    );
    return { status: 200, body: "OK" };
  }

  if (cmd === "/ask") {
    if (!args) {
      await reply("Usage: /ask <question>\nExample: /ask mera Rahul ka budget kya saved tha?");
      return { status: 200, body: "OK" };
    }
    try {
      const [settings, liveCtx] = await Promise.all([
        getSettings(env),
        buildLiveContextBlock(env),
      ]);
      const aiRes = await generateWithFallback({
        env,
        settings,
        maxTokens: 500,
        timeoutMs: 14_000,
        system:
          `You are ${settings.assistantName || "Claude"}, the user's personal assistant replying on Telegram. Be crisp, warm, and reply in the same language (Hindi/English/Hinglish).\n` +
          (liveCtx ? `\nYour context & long-term memory database:\n${liveCtx}` : ""),
        history: [{ role: "user", content: args }],
      });
      await reply(aiRes.text);
    } catch (err) {
      await reply(`❌ AI error: ${String(err instanceof Error ? err.message : err).slice(0, 250)}`);
    }
    return { status: 200, body: "OK" };
  }

  if (cmd === "/contacts") {
    const contacts = await getContacts(env);
    if (!contacts.length) {
      await reply("No contacts saved yet. Use /addcontact Name +91XXXXXXXXXX [Tag]");
    } else {
      await reply(
        "👥 Contacts:\n" +
          contacts
            .slice(0, 25)
            .map((c) => `• ${c.name} — ${c.phone}${c.relationship ? ` (${c.relationship})` : ""}`)
            .join("\n"),
      );
    }
    return { status: 200, body: "OK" };
  }

  if (cmd === "/addcontact") {
    if (!args) {
      await reply("Format: /addcontact Name Phone [Tag] | [Notes]\nExample: /addcontact Amit 9876543210 Client | website redesign");
      return { status: 200, body: "OK" };
    }
    const [left, notesPart] = args.split("|");
    const tokens = left.trim().split(/\s+/);
    if (tokens.length < 2) {
      await reply("Format: /addcontact Name Phone [Tag] | [Notes]");
      return { status: 200, body: "OK" };
    }
    const phoneIdx = tokens.findIndex((t) => /^\+?\d[\d\-]{6,}$/.test(t));
    if (phoneIdx < 1) {
      await reply("Include a valid phone number after the name.");
      return { status: 200, body: "OK" };
    }
    const name = tokens.slice(0, phoneIdx).join(" ").trim();
    const phone = normalizePhone(tokens[phoneIdx]);
    if (!/^\+\d{7,15}$/.test(phone)) {
      await reply("Invalid phone number. Example: +919876543210 or 9876543210");
      return { status: 200, body: "OK" };
    }
    const relationship = tokens.slice(phoneIdx + 1).join(" ").trim();
    const notes = (notesPart || "").trim();
    const contacts = await getContacts(env);
    const now = new Date().toISOString();
    contacts.unshift({
      id: uid("cnt"),
      name,
      phone,
      relationship,
      notes,
      defaultAgendaId: "",
      voiceOverride: "",
      languageModeOverride: "",
      callCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    const saved = contacts;
    await env.CALLS.put("cfg:contacts", JSON.stringify(saved.slice(0, 500)));
    await reply(`✅ Contact saved: ${name} (${phone})${relationship ? ` [${relationship}]` : ""}`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/agendas") {
    const [agendas, settings] = await Promise.all([getAgendas(env), getSettings(env)]);
    await reply(
      "📋 Agendas:\n" +
        agendas
          .map(
            (a) =>
              `• ${a.name}${a.id === settings.activeAgendaId ? " ⭐ (Default)" : ""} — ${a.mode === "agenda" ? `${a.items.length} items` : "freeform"}`,
          )
          .join("\n"),
    );
    return { status: 200, body: "OK" };
  }

  if (cmd === "/useagenda") {
    if (!args) {
      await reply("Usage: /useagenda <agenda name>");
      return { status: 200, body: "OK" };
    }
    const agendas = await getAgendas(env);
    const hit = agendas.find((a) => a.name.toLowerCase().includes(args.toLowerCase()));
    if (!hit) {
      await reply(`Agenda "${args}" not found. Send /agendas to view list.`);
      return { status: 200, body: "OK" };
    }
    await saveSettings(env, { activeAgendaId: hit.id });
    await reply(`⭐ Default agenda switched to: ${hit.name}`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/schedules") {
    const [schedules, agendas] = await Promise.all([getSchedules(env), getAgendas(env)]);
    if (!schedules.length) {
      await reply("No schedules yet. Use:\n/schedule 20:00 daily Evening Review");
      return { status: 200, body: "OK" };
    }
    await reply(
      "⏰ Schedules:\n" +
        schedules
          .map((s) => {
            const ag = agendas.find((a) => a.id === s.agendaId);
            return `• ${s.enabled ? "🟢" : "⏸️"} ${s.name} — ${s.time} (${s.repeat})${ag ? ` · ${ag.name}` : ""}`;
          })
          .join("\n"),
    );
    return { status: 200, body: "OK" };
  }

  if (cmd === "/schedule") {
    const m = /^(\d{1,2}:\d{2})\s+(daily|weekdays|weekends|once)\s+(.+)$/i.exec(args);
    if (!m) {
      await reply("Format: /schedule <HH:MM> <daily|weekdays|weekends|once> <Name>\nExample: /schedule 20:00 daily Night Review");
      return { status: 200, body: "OK" };
    }
    const settings = await getSettings(env);
    const schedules = await getSchedules(env);
    const now = new Date().toISOString();
    const repeat = m[2].toLowerCase() as ScheduleRepeat;
    const sch: CallSchedule = {
      id: uid("sch"),
      name: m[3].trim(),
      enabled: true,
      repeat,
      time: m[1],
      days: [1, 2, 3, 4, 5],
      date: repeat === "once" ? now.slice(0, 10) : undefined,
      timezone: settings.timezone || "Asia/Kolkata",
      agendaId: settings.activeAgendaId,
      createdAt: now,
      updatedAt: now,
    };
    schedules.unshift(sch);
    await saveSchedules(env, schedules);
    await reply(`⏰ Schedule created: ${sch.name} at ${sch.time} (${sch.repeat}, ${sch.timezone})`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/pause" || cmd === "/resume" || cmd === "/delschedule") {
    if (!args) {
      await reply(`Usage: ${cmd} <schedule name>`);
      return { status: 200, body: "OK" };
    }
    const schedules = await getSchedules(env);
    const idx = schedules.findIndex(
      (s) => s.id === args || s.name.toLowerCase().includes(args.toLowerCase()),
    );
    if (idx < 0) {
      await reply(`Schedule "${args}" not found. Send /schedules to check.`);
      return { status: 200, body: "OK" };
    }
    const name = schedules[idx].name;
    if (cmd === "/delschedule") {
      schedules.splice(idx, 1);
      await saveSchedules(env, schedules);
      await reply(`🗑️ Deleted schedule: ${name}`);
    } else {
      schedules[idx].enabled = cmd === "/resume";
      schedules[idx].updatedAt = new Date().toISOString();
      await saveSchedules(env, schedules);
      await reply(`${cmd === "/resume" ? "🟢 Resumed" : "⏸️ Paused"}: ${name}`);
    }
    return { status: 200, body: "OK" };
  }

  if (cmd === "/memories") {
    const q = args.toLowerCase();
    const memories = (await getMemories(env)).filter(
      (m) => !q || (m.key + " " + m.value + " " + m.category).toLowerCase().includes(q),
    );
    if (!memories.length) {
      await reply(q ? `No memories matching "${args}".` : "Memory DB is empty. Use /remember key: value");
    } else {
      await reply(
        `🧠 Memories${q ? ` ("${args}")` : ""}:\n` +
          memories
            .slice(0, 15)
            .map((m) => `• ${m.key}: ${m.value}`)
            .join("\n"),
      );
    }
    return { status: 200, body: "OK" };
  }

  if (cmd === "/remember") {
    const sep = args.indexOf(":") >= 0 ? ":" : args.indexOf("=") >= 0 ? "=" : "";
    if (!sep) {
      await reply("Format: /remember <key>: <value>\nExample: /remember gym_time: 7 AM daily");
      return { status: 200, body: "OK" };
    }
    const idx = args.indexOf(sep);
    const key = args.slice(0, idx).trim();
    const val = args.slice(idx + 1).trim();
    if (!key || !val) {
      await reply("Format: /remember <key>: <value>");
      return { status: 200, body: "OK" };
    }
    const saved = await upsertMemory(env, { category: "note", key, value: val });
    await reply(`🧠 ${saved.updated ? "Updated" : "Saved"}: ${saved.item.key} = ${saved.item.value}`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/forget") {
    if (!args) {
      await reply("Usage: /forget <key>");
      return { status: 200, body: "OK" };
    }
    const norm = normalizeMemoryKey(args);
    const memories = await getMemories(env);
    const next = memories.filter(
      (m) => normalizeMemoryKey(m.key) !== norm && !m.key.toLowerCase().includes(args.toLowerCase()),
    );
    if (next.length === memories.length) {
      await reply(`Memory "${args}" not found.`);
      return { status: 200, body: "OK" };
    }
    await saveMemories(env, next);
    await reply(`🗑️ Removed ${memories.length - next.length} memory item(s) matching "${args}".`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/context") {
    const sep = args.indexOf(":");
    if (sep < 1) {
      await reply("Format: /context <title>: <content>\nExample: /context DMs: 4 brand deals waiting");
      return { status: 200, body: "OK" };
    }
    const title = args.slice(0, sep).trim();
    const content = args.slice(sep + 1).trim();
    const now = new Date().toISOString();
    const items = await getContextItems(env);
    items.unshift({
      id: uid("ctx"),
      source: "telegram",
      title,
      content,
      pinned: false,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });
    await saveContextItems(env, items);
    await reply(`⚡ Live context added: ${title}\n(Assistant will know this on your next call.)`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/provider") {
    const valid: AIProvider[] = ["gemini", "groq", "openrouter", "anthropic", "openai", "custom"];
    const picked = args.toLowerCase() as AIProvider;
    if (!valid.includes(picked)) {
      await reply(`Usage: /provider <${valid.join("|")}>`);
      return { status: 200, body: "OK" };
    }
    await saveSettings(env, { aiProvider: picked });
    await reply(`🤖 Active AI provider switched to: ${picked}`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/voice") {
    if (!args) {
      await reply("Usage: /voice Polly.Kajal-Neural (or Polly.Aditi, Polly.Raveena, Polly.Matthew-Neural)");
      return { status: 200, body: "OK" };
    }
    await saveSettings(env, { ttsVoice: args });
    await reply(`🎙️ Voice updated to: ${args}`);
    return { status: 200, body: "OK" };
  }

  if (cmd === "/callwith") {
    const [agNameRaw, notePart] = args.split("|");
    const agName = (agNameRaw || "").trim();
    if (!agName) {
      await reply("Format: /callwith <agenda name> | [optional note]");
      return { status: 200, body: "OK" };
    }
    const agendas = await getAgendas(env);
    const hit = agendas.find((a) => a.name.toLowerCase().includes(agName.toLowerCase()));
    if (!hit) {
      await reply(`Agenda "${agName}" not found. Send /agendas to check.`);
      return { status: 200, body: "OK" };
    }
    try {
      const res = await placeCallFn(
        env,
        {
          agendaId: hit.id,
          extraContext: (notePart || "").trim() || undefined,
          source: "telegram-bot",
        },
        ctx,
      );
      await reply(`📞 Calling ${res.toNumber} with "${hit.name}"!`);
    } catch (err) {
      await reply(`❌ Call failed: ${String(err instanceof Error ? err.message : err).slice(0, 250)}`);
    }
    return { status: 200, body: "OK" };
  }

  if (cmd === "/callto") {
    const spaceIdx = args.indexOf(" ");
    const targetRaw = spaceIdx >= 0 ? args.slice(0, spaceIdx).trim() : args;
    const note = spaceIdx >= 0 ? args.slice(spaceIdx + 1).trim() : "";
    if (!targetRaw) {
      await reply("Usage: /callto <name or +91...> [note]");
      return { status: 200, body: "OK" };
    }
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
  const isCallCmd = cmd === "/call";
  if (isCallCmd || (!text.startsWith("/") && cfg.telegram.callOnAnyMessage !== false)) {
    const note = isCallCmd ? args : text;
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

  await reply("Unknown command. Send /menu for buttons or /help for all commands.");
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

  // Telegram summary/failure/action alerts
  if (cfg.telegram.enabled && cfg.telegram.botToken && cfg.telegram.chatId) {
    if (event === "call.action" && payload.action && typeof payload.action === "object") {
      const a = payload.action as {
        type?: string;
        contactName?: string;
        to?: string;
        phone?: string;
        message?: string;
      };
      const r = await sendTelegramMessage(
        cfg.telegram,
        `📤 Action fired during call!\nType: ${a.type || "whatsapp"}\nTo: ${a.contactName || a.to || "unknown"} (${a.phone || "no phone"})\nMessage: ${a.message || ""}`,
      );
      cfg.telegram.lastSentAt = envelope.timestamp;
      cfg.telegram.lastError = r.ok ? "" : r.error || "Send failed";
      dirty = true;
    } else if (log) {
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
