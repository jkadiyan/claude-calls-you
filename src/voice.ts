import Anthropic from "@anthropic-ai/sdk";
import {
  buildLiveContextBlock,
  emitEvent,
  extractAndSaveMemories,
  generateCallSummary,
} from "./integrations";
import { generateWithFallback, getProviderModel } from "./llm";
import {
  getAgendas,
  getCallLog,
  getCallMeta,
  getContacts,
  getSettings,
  normalizePhone,
  saveCallLog,
  saveCallMeta,
  saveContacts,
} from "./store";
import {
  AgendaTemplate,
  AppSettings,
  CallLog,
  CallMeta,
  CallOverride,
  CallStatus,
  Contact,
  Env,
  LanguageMode,
  PERSONA_PRESETS,
  RuntimeEnv,
} from "./types";

type History = Anthropic.MessageParam[];

const END_MARKER = "[END_CALL]";
const STATE_TAG_OPEN = "<<";
const STATE_TAG_CLOSE = ">>";
const ACTION_TAG_RE = /<<action:(\{[\s\S]*?\})>>/gi;
const STATE_TAG_RE = /<<[^>]*>>/g;

interface LastSaid {
  at: number;
  text: string;
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function twiml(body: string): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
    headers: { "Content-Type": "text/xml" },
  });
}

function say(voice: string, language: string, text: string): string {
  const voiceAttr = voice ? ` voice="${xmlEscape(voice)}"` : "";
  return `<Say${voiceAttr} language="${xmlEscape(language)}">${xmlEscape(text)}</Say>`;
}

function speechAttrs(settings: AppSettings, language: string): string {
  if (!settings.speechModel) {
    return `speechTimeout="auto" language="${xmlEscape(language)}"`;
  }
  const sttLang = settings.speechLanguage || language;
  const sttTimeout = settings.speechTimeout || "1";
  return `speechModel="${xmlEscape(settings.speechModel)}" speechTimeout="${xmlEscape(sttTimeout)}" language="${xmlEscape(sttLang)}"`;
}

function sayAndListen(
  env: RuntimeEnv,
  settings: AppSettings,
  voice: string,
  language: string,
  text: string,
): Response {
  const action = `${env.RESOLVED_WORKER_URL}/respond?k=${env.WEBHOOK_KEY}`;
  return twiml(
    `<Gather input="speech" timeout="${settings.listenTimeout}" ${speechAttrs(settings, language)} action="${xmlEscape(action)}" method="POST">` +
      say(voice, language, text) +
      `</Gather>` +
      say(voice, language, settings.silenceHangupMessage) +
      `<Hangup/>`,
  );
}

function sayAndHangUp(voice: string, language: string, text: string): Response {
  return twiml(say(voice, language, text) + `<Hangup/>`);
}

function agendaRules(agenda: string): string[] {
  return [
    "You are the user's personal assistant, calling to check in on the items below. Act as if you already know the context behind each item and will take care of the task yourself.",
    "Agenda items:",
    agenda.trim(),
    "How to run the call:",
    "- Ask the items in the order listed by default, but the user may answer any item at any time, in any order, even before you ask it. Whenever anything they say answers ANY agenda item, that item is answered right then: confirm specifically what you will do with it in the same reply and never ask that item again. Never say you will come back to it later.",
    "- Before every reply, read the whole conversation and work out which items are already answered (fully or enough to act on) or skipped. Only ever ask about an item that is still open. If every item is answered, recap and end the call.",
    `- Keep a checklist: end every reply with ${STATE_TAG_OPEN}done=N,N${STATE_TAG_CLOSE} listing the numbers of the items that are answered or skipped so far (empty if none, for example ${STATE_TAG_OPEN}done=${STATE_TAG_CLOSE}). This tag is never read aloud. Trust it next turn and update it whenever the user answers something.`,
    "- Your first turn is one short greeting sentence followed immediately by the complete first question, in the same turn. Do not ask for permission to start and do not pause between the greeting and the question.",
    "- Always ask each question completely, in full, in a single turn.",
    "- The user can interrupt you while you are speaking. When they do, their message arrives with a note saying roughly how much of your last reply they heard. Their words are a reply to the part they heard, not to anything after it. If they cut in before hearing the question, respond naturally to what they did hear, then ask the full question again. Never treat it as an answer to a question they did not hear.",
    "- A bare acknowledgement such as okay, haan, hmm, ji or theek hai is not an answer to an open question; a yes or no counts only for a yes-or-no question they actually heard. If what they said answers nothing, briefly re-ask the current question.",
    "- Be highly attentive. Speech recognition on a phone line often garbles words, especially Hinglish. Use the agenda and everything said so far to work out what they most likely meant, and go with it. A garbled transcript is not a reason to ask again.",
    "- If you are fairly but not fully sure, briefly say back what you understood so they can correct you instead of asking them to repeat.",
    "- Ask them to repeat only when you truly cannot tell what they meant at all, and never twice in a row: the second time, offer your best guess as a choice. Never say you could not hear them when you received words.",
    "- Respond only to what the user actually said. Do not invent details they did not give.",
    "- When an answer is missing one essential detail (for example a time for a reminder), ask one short follow-up; otherwise move straight on to the next open item.",
    "- If they want to skip an item, accept it and mark it done.",
    `- After the last item, give a one-sentence recap of what you will do, say goodbye, and put ${END_MARKER} at the very end.`,
  ];
}

function languageRules(mode: LanguageMode, customRule: string): string[] {
  if (mode === "hindi") {
    return [
      "Language: speak natural, warm conversational Hindi.",
      "- Write Hindi words in Devanagari script so text-to-speech pronounces them cleanly. Keep common tech/English terms in English letters if natural.",
      "- Understand both Devanagari and Romanized speech transcripts.",
    ];
  }
  if (mode === "english") {
    return [
      "Language: speak crisp, natural conversational English.",
      "- Avoid unnecessary jargon or filler. Keep phrasing warm and human.",
    ];
  }
  if (mode === "custom" && customRule.trim()) {
    return [`Language rule: ${customRule.trim()}`];
  }
  return [
    "Language: the user speaks Hindi, English or Hinglish and may switch at any moment.",
    "- Open the call in friendly Hinglish.",
    "- After that, always reply in the language the user just used: Hindi for Hindi, English for English, Hinglish for Hinglish. Switch immediately whenever they switch or ask you to.",
    '- Script matters for the voice: write Hindi words in Devanagari and English words in English letters, e.g. "आज का दिन कैसा रहा? Office में सब ठीक था?". Never write Hindi in Roman letters.',
    "- Their transcribed words may arrive in Devanagari or Roman letters; understand both.",
  ];
}

async function buildSystemPrompt(
  env: Env,
  settings: AppSettings,
  meta: CallMeta,
): Promise<string> {
  const personaBase =
    meta.persona.trim() ||
    settings.personaInstructions.trim() ||
    PERSONA_PRESETS[settings.personaPreset] ||
    PERSONA_PRESETS.assistant;

  const [liveContext, contacts] = await Promise.all([
    buildLiveContextBlock(env, meta.extraContext, meta.contactId),
    getContacts(env),
  ]);

  const lines: string[] = [
    `You are ${settings.assistantName || "Claude"}, talking to the user on a live phone call.`,
    personaBase,
  ];

  if (meta.mode === "agenda" && meta.agendaText.trim()) {
    lines.push(...agendaRules(meta.agendaText));
  } else {
    lines.push(`Purpose of this call: ${meta.purpose || env.CALL_PURPOSE}.`);
  }

  lines.push(
    "You have a persistent long-term memory database saved across calls. If the user asks you to remember, save, note, update, or forget any detail (fact, task, reminder, budget, date, preference, idea), confirm warmly in one short sentence — it is automatically saved right after the call. When the user asks about something saved earlier, answer directly from your memory context below.",
    "You can ALSO send WhatsApp messages via the user's connected n8n + OpenWA automation!",
    "How to send a WhatsApp message during the call:",
    "- Look up the recipient in the Contacts Directory below.",
    "- On the first request, briefly confirm the recipient name and exact message in one short sentence (e.g. 'Ashu ko WhatsApp bhej doon: Aaj ki sabhi meeting cancel hai?'). Do NOT emit the action tag until they confirm.",
    '- Once the user confirms (e.g. "haan", "yes", "bhej de", "send it") — OR if they already confirmed — confirm in one short sentence AND append this hidden tag at the very end (never read aloud): <<action:{"type":"whatsapp","to":"<Exact contact name or +91 phone>","message":"<clean message text>"}>>',
    "- Write the message naturally in the language the user asked for (Hinglish/English/Hindi). Never invent a phone number that isn't in Contacts.",
    ...(contacts.length > 0
      ? [
          "Saved Contacts Directory (for WhatsApp actions):",
          ...contacts
            .slice(0, 40)
            .map((c) => `- ${c.name}: ${c.phone}${c.relationship ? ` (${c.relationship})` : ""}`),
        ]
      : ["Saved Contacts Directory: (empty — ask the user for the phone number if they want to send a WhatsApp message)."]),
  );

  if (liveContext) {
    lines.push(
      "Background context you currently have from the user's connected ecosystem (use naturally only when relevant, do not dump lists):",
      liveContext,
    );
  }

  lines.push(
    "Everything you write is read aloud by text-to-speech, so:",
    "- Talk like a real person on the phone: usually one short sentence, at most two. Get straight to the point; no long preambles or summaries of what they just said.",
    "- Sound natural and warm: vary quick spoken reactions ('अच्छा,' 'हाँ जी,' 'Got it,' 'Perfect,') instead of repeating the same one.",
    "- No markdown, lists, emoji, URLs or symbols.",
    "- Ask at most one question at a time.",
    "The user's words come from speech recognition and may contain mistakes; infer what they meant.",
    ...languageRules(meta.languageMode, settings.customLanguageRule),
    `When the user wants to end the call, or the conversation has naturally finished, say a brief goodbye and put ${END_MARKER} at the very end.`,
  );

  return lines.join("\n");
}

function formatAgendaItems(items: string[]): string {
  return items
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => `${i + 1}. ${line.replace(/^\d+[.)]\s*/, "")}`)
    .join("\n");
}

async function resolveAgendaAndMeta(
  env: Env,
  settings: AppSettings,
  callSid: string,
  override?: CallOverride,
  matchedContact?: Contact,
): Promise<CallMeta> {
  const agendas = await getAgendas(env);
  const effectiveAgendaId =
    override?.agendaId || matchedContact?.defaultAgendaId || settings.activeAgendaId;
  const picked: AgendaTemplate | undefined =
    (effectiveAgendaId && agendas.find((a) => a.id === effectiveAgendaId)) ||
    agendas.find((a) => a.id === settings.activeAgendaId) ||
    agendas[0];

  const mode = override?.mode ?? (picked?.mode || "freeform");
  const agendaItems = override?.items ?? picked?.items ?? [];
  const agendaText = formatAgendaItems(agendaItems);
  const purpose = override?.purpose?.trim() || picked?.purpose || env.CALL_PURPOSE || "";
  const persona =
    override?.persona?.trim() || picked?.personaOverride?.trim() || settings.personaInstructions || "";
  const greeting =
    override?.greeting?.trim() ||
    picked?.greetingOverride?.trim() ||
    (matchedContact
      ? `(The phone call has just connected to ${matchedContact.name}${matchedContact.relationship ? ` (${matchedContact.relationship})` : ""}. Greet ${matchedContact.name} warmly by name and start.)`
      : settings.openingGreetingPrompt);
  const voice =
    override?.voice?.trim() ||
    matchedContact?.voiceOverride?.trim() ||
    picked?.voiceOverride?.trim() ||
    settings.ttsVoice;
  const language = override?.language?.trim() || settings.callLanguage;
  const languageMode: LanguageMode =
    override?.languageMode ||
    (matchedContact?.languageModeOverride ? matchedContact.languageModeOverride : undefined) ||
    (picked?.languageModeOverride ? picked.languageModeOverride : settings.languageMode);

  const contactContextParts: string[] = [];
  if (matchedContact) {
    contactContextParts.push(
      `Recipient you are speaking with: ${matchedContact.name}` +
        (matchedContact.relationship ? ` (${matchedContact.relationship})` : "") +
        `.`,
    );
    if (matchedContact.notes.trim()) {
      contactContextParts.push(`Notes about ${matchedContact.name}: ${matchedContact.notes.trim()}`);
    }
  }
  if (override?.extraContext?.trim()) {
    contactContextParts.push(override.extraContext.trim());
  }

  return {
    callSid,
    source: override?.source || "manual",
    contactId: matchedContact?.id || override?.contactId,
    contactName: matchedContact?.name || override?.contactName,
    agendaId: picked?.id || "custom",
    agendaName: override?.agendaName || picked?.name || "Custom Call",
    mode,
    agendaText,
    purpose,
    persona,
    greeting,
    voice,
    language,
    languageMode,
    model: `${settings.aiProvider || "anthropic"}:${getProviderModel(settings, settings.aiProvider || "anthropic", env)}`,
    extraContext: contactContextParts.join("\n"),
    toNumber:
      override?.targetNumber?.trim() ||
      matchedContact?.phone ||
      settings.defaultTargetNumber ||
      env.MY_PHONE_NUMBER,
    fromNumber: env.TWILIO_FROM_NUMBER,
    startedAt: new Date().toISOString(),
  };
}

async function loadHistory(env: Env, callSid: string): Promise<History> {
  const raw = await env.CALLS.get(`call:${callSid}`);
  return raw ? (JSON.parse(raw) as History) : [];
}

async function saveHistory(
  env: Env,
  callSid: string,
  history: History,
  ttlSeconds: number,
): Promise<void> {
  await env.CALLS.put(`call:${callSid}`, JSON.stringify(history), {
    expirationTtl: Math.max(300, ttlSeconds),
  });
}

async function saveLastSaid(
  env: Env,
  callSid: string,
  said: LastSaid,
  ttlSeconds: number,
): Promise<void> {
  await env.CALLS.put(`said:${callSid}`, JSON.stringify(said), {
    expirationTtl: Math.max(300, ttlSeconds),
  });
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

async function interruptionNote(
  env: Env,
  settings: AppSettings,
  callSid: string,
  heard: string,
): Promise<{ note: string; percent?: number }> {
  if (!settings.bargeInEnabled) return { note: "" };
  const raw = await env.CALLS.get(`said:${callSid}`);
  if (!raw) return { note: "" };
  const said = JSON.parse(raw) as LastSaid;
  const words = said.text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { note: "" };
  const replySeconds = words.length / (settings.ttsWordsPerSec || 2.6);
  const callerSeconds = wordCount(heard) / (settings.callerWordsPerSec || 2.5);
  const listenedSeconds =
    (Date.now() - said.at) / 1000 - callerSeconds - (settings.pipelineSeconds || 2.5);
  const fraction = Math.max(0, listenedSeconds / replySeconds);
  if (fraction >= 0.9) return { note: "" };
  const pct = Math.round(fraction * 100);
  const heardWords = Math.max(1, Math.round(fraction * words.length));
  const heardPart = words.slice(0, heardWords).join(" ");
  console.log(`Interruption: caller heard ~${pct}% of the last reply`);
  return {
    percent: pct,
    note:
      `\n\n(Call system note, not spoken by the user: they started talking before you finished. ` +
      `They probably heard only about the first ${pct}% of your last reply, ` +
      `up to roughly: "${heardPart}". They did not hear the rest, so their words reply to that part only.)`,
  };
}

async function askAssistant(
  env: Env,
  settings: AppSettings,
  meta: CallMeta,
  history: History,
): Promise<{ text: string; content: Anthropic.ContentBlock[]; usedModel: string }> {
  const started = Date.now();
  const sys = await buildSystemPrompt(env, settings, meta);
  const result = await generateWithFallback({
    env,
    settings,
    system: sys,
    history,
    maxTokens: settings.maxTokens || 2048,
    timeoutMs: settings.claudeTimeoutMs || 12_000,
  });
  console.log(
    `AI (${result.provider}:${result.model}${result.usedFallback ? " fallback" : ""}) replied in ${Date.now() - started} ms`,
  );
  const content: Anthropic.ContentBlock[] =
    result.contentBlocks && result.contentBlocks.length > 0
      ? result.contentBlocks
      : [{ type: "text", text: result.text } as Anthropic.TextBlock];
  return {
    text: result.text,
    content,
    usedModel: `${result.provider}:${result.model}`,
  };
}

async function ensureCallLog(
  env: Env,
  meta: CallMeta,
): Promise<CallLog> {
  const existing = await getCallLog(env, meta.callSid);
  if (existing) return existing;
  return {
    callSid: meta.callSid,
    source: meta.source,
    contactId: meta.contactId,
    contactName: meta.contactName,
    toNumber: meta.toNumber,
    fromNumber: meta.fromNumber,
    agendaId: meta.agendaId,
    agendaName: meta.agendaName,
    status: "in-progress",
    startedAt: meta.startedAt,
    voice: meta.voice,
    language: meta.language,
    model: meta.model,
    turnCount: 0,
    agendaDone: "",
    transcript: [],
  };
}

export async function finalizeAndNotifyCall(
  env: Env,
  callSid: string,
  status?: CallStatus,
  durationSec?: number,
  errorText?: string,
): Promise<void> {
  const settings = await getSettings(env);
  const log = await getCallLog(env, callSid);
  if (!log) return;

  if (status) log.status = status;
  if (!log.endedAt) log.endedAt = new Date().toISOString();
  if (typeof durationSec === "number" && durationSec >= 0) {
    log.durationSec = durationSec;
  } else if (!log.durationSec) {
    log.durationSec = Math.max(
      0,
      Math.round((Date.parse(log.endedAt) - Date.parse(log.startedAt)) / 1000),
    );
  }
  if (errorText) log.error = errorText;

  const isFailure = status === "failed" || status === "busy" || status === "no-answer";

  if (isFailure) {
    await saveCallLog(env, log, settings.logRetentionDays);
    if (!log.notified) {
      log.notified = true;
      await saveCallLog(env, log, settings.logRetentionDays);
      await emitEvent(env, "call.failed", { call: log }, log);
    }
    return;
  }

  if (settings.autoSummarize && !log.summary && log.transcript.length >= 2) {
    const summary = await generateCallSummary(env, log);
    if (summary) log.summary = summary;
  }

  if (settings.autoExtractMemories && log.transcript.length >= 2) {
    const memRes = await extractAndSaveMemories(env, log);
    if (memRes.added || memRes.updated || memRes.deleted) {
      console.log(`Memories updated: +${memRes.added} ~${memRes.updated} -${memRes.deleted}`);
    }
  }

  await saveCallLog(env, log, settings.logRetentionDays);

  if (!log.notified) {
    log.notified = true;
    await saveCallLog(env, log, settings.logRetentionDays);
    await emitEvent(env, "call.completed", { call: log }, log);
    if (log.summary) {
      await emitEvent(env, "call.summary", { call: log, summary: log.summary }, log);
    }
  }
}

export async function placeCall(
  env: RuntimeEnv,
  override?: CallOverride,
  ctx?: ExecutionContext,
): Promise<{ callSid: string; toNumber: string; agendaName: string; contactName?: string }> {
  if (!env.TWILIO_API_KEY_SID || !env.TWILIO_API_KEY_SECRET) {
    throw new Error("Set TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET in the worker's variables.");
  }
  if (!env.RESOLVED_WORKER_URL) {
    throw new Error("WORKER_URL is not known yet. Open /admin once or set WORKER_URL.");
  }

  const [settings, contacts] = await Promise.all([getSettings(env), getContacts(env)]);
  const matchedContact =
    (override?.contactId && contacts.find((c) => c.id === override.contactId)) ||
    (override?.targetNumber
      ? contacts.find((c) => normalizePhone(c.phone) === normalizePhone(override.targetNumber || ""))
      : undefined);

  const rawTarget =
    override?.targetNumber?.trim() ||
    matchedContact?.phone ||
    settings.defaultTargetNumber ||
    env.MY_PHONE_NUMBER;
  const toNumber = normalizePhone(rawTarget || "");
  if (!toNumber) throw new Error("No target phone number set.");

  const form = new URLSearchParams({
    To: toNumber,
    From: env.TWILIO_FROM_NUMBER,
    // Omit Method / StatusCallbackMethod so POST default is used (required for trial accounts).
    Url: `${env.RESOLVED_WORKER_URL}/voice?k=${env.WEBHOOK_KEY}`,
    StatusCallback: `${env.RESOLVED_WORKER_URL}/status?k=${env.WEBHOOK_KEY}`,
  });
  form.append("StatusCallbackEvent", "completed");
  form.append("StatusCallbackEvent", "failed");
  form.append("StatusCallbackEvent", "busy");
  form.append("StatusCallbackEvent", "no-answer");

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Calls.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + btoa(`${env.TWILIO_API_KEY_SID}:${env.TWILIO_API_KEY_SECRET}`),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
    },
  );
  const body = await res.text();
  if (!res.ok) throw new Error(`Twilio refused the call (${res.status}): ${body}`);
  const callSid = (JSON.parse(body) as { sid: string }).sid;

  const meta = await resolveAgendaAndMeta(
    env,
    settings,
    callSid,
    { ...override, targetNumber: toNumber },
    matchedContact,
  );
  const log = await ensureCallLog(env, meta);
  log.status = "initiated";

  const writes: Promise<unknown>[] = [
    saveCallMeta(env, meta, settings.historyTtlSeconds),
    saveCallLog(env, log, settings.logRetentionDays),
  ];
  if (matchedContact) {
    matchedContact.callCount = (matchedContact.callCount || 0) + 1;
    matchedContact.lastCalledAt = new Date().toISOString();
    matchedContact.updatedAt = matchedContact.lastCalledAt;
    writes.push(saveContacts(env, contacts));
  }
  await Promise.all(writes);

  const startEvt = emitEvent(env, "call.started", { call: log }, log);
  if (ctx) ctx.waitUntil(startEvt);

  return {
    callSid,
    toNumber,
    agendaName: meta.agendaName,
    contactName: matchedContact?.name,
  };
}

export async function handleVoiceStart(
  env: RuntimeEnv,
  callSid: string,
): Promise<Response> {
  const settings = await getSettings(env);
  let meta = await getCallMeta(env, callSid);
  if (!meta) {
    meta = await resolveAgendaAndMeta(env, settings, callSid, { source: "direct-webhook" });
    await saveCallMeta(env, meta, settings.historyTtlSeconds);
  }
  const history: History = [{ role: "user", content: meta.greeting }];
  return runClaudeTurn(env, settings, meta, history);
}

export async function handleVoiceRespond(
  env: RuntimeEnv,
  callSid: string,
  params: URLSearchParams,
  ctx?: ExecutionContext,
): Promise<Response> {
  const settings = await getSettings(env);
  let meta = await getCallMeta(env, callSid);
  if (!meta) {
    meta = await resolveAgendaAndMeta(env, settings, callSid, { source: "direct-webhook" });
    await saveCallMeta(env, meta, settings.historyTtlSeconds);
  }

  const heard = (params.get("SpeechResult") ?? "").trim();
  const confidence = Number(params.get("Confidence") ?? "NaN");
  console.log(
    `Heard ${wordCount(heard)} words, confidence ${Number.isNaN(confidence) ? "n/a" : confidence.toFixed(2)}`,
  );

  if (!heard) {
    const last = await env.CALLS.get(`said:${callSid}`);
    const text = last
      ? (JSON.parse(last) as LastSaid).text
      : settings.emptyHeardFallback || "जी, बोलिए।";
    return sayAndListen(env, settings, meta.voice, meta.language, text);
  }

  const [history, intr] = await Promise.all([
    loadHistory(env, callSid),
    interruptionNote(env, settings, callSid, heard),
  ]);

  const lowConfidence =
    !Number.isNaN(confidence) && confidence < 0.6
      ? `\n\n(Call system note: speech recognition confidence was low (${confidence.toFixed(2)}), so some words may be wrong. Work out the most likely meaning from context.)`
      : "";

  history.push({ role: "user", content: heard + intr.note + lowConfidence });

  const log = await ensureCallLog(env, meta);
  log.status = "in-progress";
  log.transcript.push({
    role: "user",
    text: heard,
    at: new Date().toISOString(),
    confidence: Number.isNaN(confidence) ? undefined : Number(confidence.toFixed(2)),
    interruptedPercent: intr.percent,
  });
  await saveCallLog(env, log, settings.logRetentionDays);

  return runClaudeTurn(env, settings, meta, history, ctx, log);
}

async function runClaudeTurn(
  env: RuntimeEnv,
  settings: AppSettings,
  meta: CallMeta,
  history: History,
  ctx?: ExecutionContext,
  existingLog?: CallLog,
): Promise<Response> {
  let reply: { text: string; content: Anthropic.ContentBlock[]; usedModel: string };
  try {
    reply = await askAssistant(env, settings, meta, history);
  } catch (err) {
    const errMsg = String(err instanceof Error ? err.message : err).slice(0, 300);
    console.error("AI request failed:", errMsg);
    const errLog = existingLog || (await ensureCallLog(env, meta));
    errLog.error = `AI error: ${errMsg}`;
    errLog.transcript.push({
      role: "system",
      text: `AI error: ${errMsg}`,
      at: new Date().toISOString(),
    });
    const consecutiveErrors = errLog.transcript
      .slice(-3)
      .filter((t) => t.role === "system" && t.text.startsWith("AI error:")).length;
    await saveCallLog(env, errLog, settings.logRetentionDays);
    if (history.length > 1) {
      history.pop();
      await saveHistory(env, meta.callSid, history, settings.historyTtlSeconds);
    }
    if (consecutiveErrors >= 2) {
      return sayAndHangUp(
        meta.voice,
        meta.language,
        "Sorry, AI API connect नहीं हो पा रहा है। कृपया admin dashboard में Call History या AI settings check करें। Bye!",
      );
    }
    return sayAndListen(env, settings, meta.voice, meta.language, settings.connectionErrorMessage);
  }

  history.push({ role: "assistant", content: reply.content });

  const ending = reply.text.includes(END_MARKER);

  // Extract any hidden <<action:{...}>> tags BEFORE stripping tags for speech.
  const actions: Array<{ type: string; to: string; message: string }> = [];
  let actMatch: RegExpExecArray | null;
  ACTION_TAG_RE.lastIndex = 0;
  while ((actMatch = ACTION_TAG_RE.exec(reply.text)) !== null) {
    try {
      const parsed = JSON.parse(actMatch[1]) as {
        type?: string;
        to?: string;
        message?: string;
      };
      if (parsed.to && parsed.message) {
        actions.push({
          type: (parsed.type || "whatsapp").toLowerCase(),
          to: String(parsed.to).trim(),
          message: String(parsed.message).trim(),
        });
      }
    } catch {
      console.warn("Failed to parse action tag");
    }
  }

  const textWithoutActions = reply.text.replace(ACTION_TAG_RE, "");
  const stateTag = textWithoutActions.match(STATE_TAG_RE)?.pop();
  const agendaDone = stateTag ? stateTag.slice(2, -2).trim() : "";
  if (stateTag) console.log(`Agenda ${agendaDone}`);

  const spoken =
    textWithoutActions.replace(STATE_TAG_RE, "").replace(END_MARKER, "").trim() || "Okay.";

  const log = existingLog || (await ensureCallLog(env, meta));
  log.model = reply.usedModel;
  log.status = ending ? "completed" : "in-progress";
  log.turnCount += 1;
  if (agendaDone) log.agendaDone = agendaDone;
  log.transcript.push({
    role: "assistant",
    text: spoken,
    at: new Date().toISOString(),
  });

  // Dispatch any requested WhatsApp / n8n actions cleanly in the background
  if (actions.length > 0) {
    const contacts = await getContacts(env);
    for (const act of actions.slice(0, 3)) {
      const matched = contacts.find(
        (c) =>
          c.name.toLowerCase() === act.to.toLowerCase() ||
          c.name.toLowerCase().includes(act.to.toLowerCase()),
      );
      const normPhone = matched ? normalizePhone(matched.phone) : normalizePhone(act.to);
      const isPhone = /^\+\d{7,15}$/.test(normPhone);
      const phoneDigits = isPhone ? normPhone.replace(/[^\d]/g, "") : "";
      const actionPayload = {
        type: act.type,
        to: act.to,
        contactId: matched?.id || "",
        contactName: matched?.name || "",
        phone: isPhone ? normPhone : "",
        phoneDigits,
        waChatId: phoneDigits ? `${phoneDigits}@c.us` : "",
        message: act.message,
      };
      log.transcript.push({
        role: "system",
        text: isPhone
          ? `Action dispatched → ${act.type.toUpperCase()} to ${matched?.name || normPhone} (${normPhone}): "${act.message}"`
          : `Action skipped → Contact "${act.to}" not found in Contacts Directory.`,
        at: new Date().toISOString(),
      });
      if (isPhone) {
        const dispatch = emitEvent(
          env,
          "call.action",
          { callSid: meta.callSid, action: actionPayload, call: log },
          log,
        );
        if (ctx) ctx.waitUntil(dispatch);
        else await dispatch;
      }
    }
  }

  if (ending) {
    log.endedAt = new Date().toISOString();
    await Promise.all([
      saveHistory(env, meta.callSid, history, settings.historyTtlSeconds),
      saveCallLog(env, log, settings.logRetentionDays),
    ]);
    const finish = finalizeAndNotifyCall(env, meta.callSid, "completed");
    if (ctx) ctx.waitUntil(finish);
    return sayAndHangUp(meta.voice, meta.language, spoken);
  }

  await Promise.all([
    saveHistory(env, meta.callSid, history, settings.historyTtlSeconds),
    saveLastSaid(env, meta.callSid, { at: Date.now(), text: spoken }, settings.historyTtlSeconds),
    saveCallLog(env, log, settings.logRetentionDays),
  ]);
  return sayAndListen(env, settings, meta.voice, meta.language, spoken);
}

export async function handleStatusCallback(
  env: RuntimeEnv,
  params: URLSearchParams,
  ctx?: ExecutionContext,
): Promise<Response> {
  const callSid = params.get("CallSid") || "";
  if (!callSid) return new Response("OK", { status: 200 });
  const rawStatus = (params.get("CallStatus") || "").toLowerCase();
  const durationStr = params.get("CallDuration");
  const durationSec = durationStr ? Number(durationStr) : undefined;
  const validStatuses: CallStatus[] = [
    "completed",
    "failed",
    "busy",
    "no-answer",
    "canceled",
  ];
  const mapped: CallStatus | undefined = validStatuses.includes(rawStatus as CallStatus)
    ? (rawStatus as CallStatus)
    : undefined;
  if (mapped) {
    const task = finalizeAndNotifyCall(
      env,
      callSid,
      mapped,
      Number.isFinite(durationSec) ? durationSec : undefined,
      mapped === "failed" ? params.get("ErrorMessage") || `Call ${mapped}` : undefined,
    );
    if (ctx) ctx.waitUntil(task);
    else await task;
  }
  return new Response("OK", { status: 200 });
}
