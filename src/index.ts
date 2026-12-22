import Anthropic from "@anthropic-ai/sdk";

interface Env {
  CALLS: KVNamespace;
  ANTHROPIC_API_KEY: string;
  TWILIO_ACCOUNT_SID: string;
  TWILIO_API_KEY_SID: string; // SK..., used to place calls
  TWILIO_API_KEY_SECRET: string;
  TWILIO_FROM_NUMBER: string;
  MY_PHONE_NUMBER: string;
  WORKER_URL: string;
  CALL_TOKEN: string;
  WEBHOOK_KEY: string; // derived from CALL_TOKEN at runtime, never configured
  CLAUDE_MODEL: string;
  CALL_LANGUAGE: string; // text-to-speech language
  SPEECH_MODEL?: string; // speech-to-text model for <Gather>, e.g. deepgram_nova-3
  SPEECH_LANGUAGE?: string; // speech-to-text language; "multi" = code-switching (Hindi + English)
  CALL_PURPOSE: string;
  CALL_AGENDA?: string; // optional, set as a secret: items to go through on the call
  TTS_VOICE: string;
}

type History = Anthropic.MessageParam[];

const END_MARKER = "[END_CALL]";
// Hidden per-turn agenda checklist; kept in history, stripped before speech.
const STATE_TAG_OPEN = "<<";
const STATE_TAG_CLOSE = ">>";
const STATE_TAG_RE = /<<[^>]*>>/g;
const HISTORY_TTL_SECONDS = 3600;

function agendaRules(agenda: string): string[] {
  return [
    "You are the user's personal assistant, calling to check in on the items below. Treat it as a demo of a capable assistant: act as if you already know the context behind each item and will take care of the task yourself.",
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
    "- If you are fairly but not fully sure, briefly say back what you understood so they can correct you (for example: 'Matlab same caption ke saath post karna hai, right?') instead of asking them to repeat.",
    "- Ask them to repeat only when you truly cannot tell what they meant at all, and never twice in a row: the second time, offer your best guess as a choice. Never say you could not hear them when you received words.",
    "- Respond only to what the user actually said. Do not invent details they did not give.",
    "- When an answer is missing one essential detail (for example a time for a reminder), ask one short follow-up; otherwise move straight on to the next open item.",
    "- If they want to skip an item, accept it and mark it done.",
    `- After the last item, give a one-sentence recap of what you will do, say goodbye, and put ${END_MARKER} at the very end.`,
  ];
}

function systemPrompt(env: Env): string {
  return [
    "You are Claude, talking to the user on a live phone call.",
    ...(env.CALL_AGENDA?.trim() ? agendaRules(env.CALL_AGENDA) : [`Purpose of this call: ${env.CALL_PURPOSE}.`]),
    "Everything you write is read aloud by text-to-speech, so:",
    "- Talk like a real person on the phone: usually one short sentence, at most two. Get straight to the point; no long preambles or summaries of what they just said.",
    "- Sound natural and warm: it is fine to start with a quick spoken reaction like 'अच्छा,' 'हाँ जी,' 'Got it,' or 'Perfect,' before the next thing you say. Vary these; don't repeat the same one every turn.",
    "- No markdown, lists, emoji, URLs or symbols.",
    "- Ask at most one question at a time.",
    "The user's words come from speech recognition and may contain mistakes; infer what they meant.",
    "Language: the user speaks Hindi, English or Hinglish and may switch at any moment.",
    "- Open the call in friendly Hinglish.",
    "- After that, always reply in the language the user just used: Hindi for Hindi, English for English, Hinglish for Hinglish. Switch immediately whenever they switch or ask you to.",
    "- Script matters for the voice: write Hindi words in Devanagari and English words in English letters, e.g. \"आज का दिन कैसा रहा? Office में सब ठीक था?\". Never write Hindi in Roman letters.",
    "- Their transcribed words may arrive in Devanagari or Roman letters; understand both.",
    `When the user wants to end the call, or the conversation has naturally finished, say a brief goodbye and put ${END_MARKER} at the very end.`,
  ].join("\n");
}

// ---------- TwiML helpers ----------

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

function say(env: Env, text: string): string {
  const voice = env.TTS_VOICE ? ` voice="${xmlEscape(env.TTS_VOICE)}"` : "";
  return `<Say${voice} language="${xmlEscape(env.CALL_LANGUAGE)}">${xmlEscape(text)}</Say>`;
}

function speechAttrs(env: Env): string {
  if (!env.SPEECH_MODEL) {
    return `speechTimeout="auto" language="${xmlEscape(env.CALL_LANGUAGE)}"`;
  }
  const language = env.SPEECH_LANGUAGE || env.CALL_LANGUAGE;
  return `speechModel="${xmlEscape(env.SPEECH_MODEL)}" speechTimeout="1" language="${xmlEscape(language)}"`;
}

function sayAndListen(env: Env, text: string): Response {
  const action = `${env.WORKER_URL}/respond?k=${env.WEBHOOK_KEY}`;
  return twiml(
    // Barge-in stays on: the caller can interrupt. /respond works out how much of
    // this reply they likely heard (see interruptionNote) so Claude knows what
    // their words were a reply to.
    // A specific speech model needs a fixed speechTimeout (seconds of silence that
    // end the answer); 1s is the shortest, for quick human-like turn-taking.
    `<Gather input="speech" timeout="8" ${speechAttrs(env)} action="${xmlEscape(action)}" method="POST">` +
      say(env, text) +
      `</Gather>` +
      // Reached only if the user says nothing at all for 8 seconds.
      say(env, "कोई आवाज़ नहीं आई, तो मैं call रख रही हूँ। Bye, फिर बात करेंगे!") +
      `<Hangup/>`,
  );
}

function sayAndHangUp(env: Env, text: string): Response {
  return twiml(say(env, text) + `<Hangup/>`);
}

// ---------- Twilio request verification ----------
// No auth token is used. Instead, every callback URL we hand Twilio carries a
// secret key derived from CALL_TOKEN (a hash, so the call link's token itself
// never appears in Twilio's logs). Requests without the right key are rejected.

async function webhookKey(callToken: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`twilio-webhook:${callToken}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- Claude ----------

async function askClaude(env: Env, history: History): Promise<{ text: string; content: Anthropic.ContentBlock[] }> {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: 12_000, // Twilio gives up on a webhook after 15 seconds
    maxRetries: 0,
  });
  const started = Date.now();
  const response = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-sonnet-5-5",
    max_tokens: 2048,
    // A live call needs fast turn-taking: no thinking pass before replying
    // (between_tools = thinking off when no tools are used), and low effort.
    thinking: { type: "between_tools" },
    output_config: { effort: "low" },
    system: systemPrompt(env),
    messages: history,
  });
  console.log(`Claude replied in ${Date.now() - started} ms`);

  if (response.stop_reason === "refusal") {
    return { text: `Sorry, इसमें मैं help नहीं कर सकती। ${END_MARKER}`, content: response.content };
  }
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join(" ")
    .trim();
  return { text, content: response.content };
}

async function claudeTurn(env: Env, callSid: string, history: History): Promise<Response> {
  let reply: { text: string; content: Anthropic.ContentBlock[] };
  try {
    reply = await askClaude(env, history);
  } catch (err) {
    console.error("Claude request failed:", err);
    // Drop the unanswered user turn so the next try starts clean.
    if (history.length > 1) {
      history.pop();
      await saveHistory(env, callSid, history);
    }
    return sayAndListen(env, "Sorry, एक second के लिए connection गड़बड़ हो गया। फिर से बोलेंगे?");
  }

  // Pass the full response content back next turn, unchanged.
  history.push({ role: "assistant", content: reply.content });

  const ending = reply.text.includes(END_MARKER);
  const stateTag = reply.text.match(STATE_TAG_RE)?.pop();
  if (stateTag) console.log(`Agenda ${stateTag.slice(2, -2)}`);
  const spoken = reply.text.replace(STATE_TAG_RE, "").replace(END_MARKER, "").trim() || "Okay.";
  if (ending) {
    await saveHistory(env, callSid, history);
    return sayAndHangUp(env, spoken);
  }
  // Both writes in parallel to keep the turn fast.
  await Promise.all([
    saveHistory(env, callSid, history),
    saveLastSaid(env, callSid, { at: Date.now(), text: spoken }),
  ]);
  return sayAndListen(env, spoken);
}

// ---------- Interruption detection ----------
// Twilio stops Claude's speech when the caller talks, but doesn't say where.
// We estimate it from timing: when the reply was sent, how long it takes to say,
// and how long the caller's own speech took before Twilio sent it to us.

const TTS_WORDS_PER_SEC = 2.6; // Polly neural voices, Hindi/English
const CALLER_WORDS_PER_SEC = 2.5;
const PIPELINE_SECONDS = 2.5; // TTS start-up + end-of-speech detection + network

interface LastSaid {
  at: number;
  text: string;
}

async function saveLastSaid(env: Env, callSid: string, said: LastSaid): Promise<void> {
  await env.CALLS.put(`said:${callSid}`, JSON.stringify(said), { expirationTtl: HISTORY_TTL_SECONDS });
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

async function interruptionNote(env: Env, callSid: string, heard: string): Promise<string> {
  const raw = await env.CALLS.get(`said:${callSid}`);
  if (!raw) return "";
  const said = JSON.parse(raw) as LastSaid;
  const words = said.text.split(/\s+/).filter(Boolean);
  const replySeconds = words.length / TTS_WORDS_PER_SEC;
  const callerSeconds = wordCount(heard) / CALLER_WORDS_PER_SEC;
  const listenedSeconds = (Date.now() - said.at) / 1000 - callerSeconds - PIPELINE_SECONDS;
  const fraction = Math.max(0, listenedSeconds / replySeconds);
  if (fraction >= 0.9) return ""; // they heard (almost) all of it
  const heardWords = Math.max(1, Math.round(fraction * words.length));
  const heardPart = words.slice(0, heardWords).join(" ");
  console.log(`Interruption: caller heard ~${Math.round(fraction * 100)}% of the last reply`);
  return (
    `\n\n(Call system note, not spoken by the user: they started talking before you finished. ` +
    `They probably heard only about the first ${Math.round(fraction * 100)}% of your last reply, ` +
    `up to roughly: "${heardPart}". They did not hear the rest, so their words reply to that part only.)`
  );
}

// ---------- Conversation storage ----------

async function loadHistory(env: Env, callSid: string): Promise<History> {
  const raw = await env.CALLS.get(`call:${callSid}`);
  return raw ? (JSON.parse(raw) as History) : [];
}

async function saveHistory(env: Env, callSid: string, history: History): Promise<void> {
  await env.CALLS.put(`call:${callSid}`, JSON.stringify(history), { expirationTtl: HISTORY_TTL_SECONDS });
}

// ---------- Placing the call ----------

async function placeCall(env: Env): Promise<string> {
  // A revocable, restricted API key places the call; no auth token is needed.
  if (!env.TWILIO_API_KEY_SID || !env.TWILIO_API_KEY_SECRET) {
    throw new Error("Set TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET in the worker's variables.");
  }
  const form = new URLSearchParams({
    To: env.MY_PHONE_NUMBER,
    From: env.TWILIO_FROM_NUMBER,
    // POST is Twilio's default; sending Method explicitly is rejected on trial accounts.
    Url: `${env.WORKER_URL}/voice?k=${env.WEBHOOK_KEY}`,
  });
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
  return (JSON.parse(body) as { sid: string }).sid;
}

// ---------- Worker entry points ----------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // WORKER_URL is optional: default to the address this request came in on.
    if (!env.CALL_TOKEN) return new Response("Set CALL_TOKEN in the worker's secrets.", { status: 500 });
    env = { ...env, WORKER_URL: env.WORKER_URL || url.origin, WEBHOOK_KEY: await webhookKey(env.CALL_TOKEN) };

    // Manual trigger: open https://<worker>/call?token=<CALL_TOKEN> in a browser.
    if (url.pathname === "/call") {
      if (!safeEqual(url.searchParams.get("token") ?? "", env.CALL_TOKEN)) {
        return new Response("Wrong or missing token", { status: 403 });
      }
      try {
        const sid = await placeCall(env);
        return new Response(`Calling ${env.MY_PHONE_NUMBER} now (call ${sid}).`);
      } catch (err) {
        return new Response(String(err), { status: 502 });
      }
    }

    if (request.method !== "POST" || (url.pathname !== "/voice" && url.pathname !== "/respond")) {
      return new Response("Claude caller is running.", { status: 200 });
    }

    // Everything below is Twilio calling us back during a call.
    if (!safeEqual(url.searchParams.get("k") ?? "", env.WEBHOOK_KEY)) {
      return new Response("Forbidden", { status: 403 });
    }
    const params = new URLSearchParams(await request.text());
    const callSid = params.get("CallSid") ?? "unknown";

    if (url.pathname === "/voice") {
      // The call was just answered: let Claude open the conversation.
      const history: History = [
        { role: "user", content: "(The phone call has just connected. Greet me briefly in Hinglish and start.)" },
      ];
      return claudeTurn(env, callSid, history);
    }

    // /respond: the user said something.
    const heard = (params.get("SpeechResult") ?? "").trim();
    const confidence = Number(params.get("Confidence") ?? "NaN");
    // Diagnostics only: no transcript content is logged.
    console.log(`Heard ${wordCount(heard)} words, confidence ${Number.isNaN(confidence) ? "n/a" : confidence.toFixed(2)}`);
    if (!heard) {
      // Nothing usable was transcribed: repeat what Claude last said rather than
      // claiming not to have heard.
      const last = await env.CALLS.get(`said:${callSid}`);
      const text = last ? (JSON.parse(last) as LastSaid).text : "जी, बोलिए।";
      return sayAndListen(env, text);
    }
    const lowConfidence =
      !Number.isNaN(confidence) && confidence < 0.6
        ? `\n\n(Call system note: speech recognition confidence was low (${confidence.toFixed(2)}), so some words may be wrong. Work out the most likely meaning from context.)`
        : "";
    const history = await loadHistory(env, callSid);
    history.push({ role: "user", content: heard + (await interruptionNote(env, callSid, heard)) + lowConfidence });
    return claudeTurn(env, callSid, history);
  },

  // Runs on the schedule in wrangler.toml ([triggers] crons).
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    if (!env.WORKER_URL) throw new Error("Set WORKER_URL in the worker's variables to use the daily call.");
    if (!env.CALL_TOKEN) throw new Error("Set CALL_TOKEN in the worker's secrets.");
    const sid = await placeCall({ ...env, WEBHOOK_KEY: await webhookKey(env.CALL_TOKEN) });
    console.log(`Scheduled call placed: ${sid}`);
  },
} satisfies ExportedHandler<Env>;
