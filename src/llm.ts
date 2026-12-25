import Anthropic from "@anthropic-ai/sdk";
import { getAIKeys } from "./store";
import { AIKeysConfig, AIProvider, AppSettings, Env } from "./types";

export interface SimpleMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLMResult {
  text: string;
  provider: AIProvider;
  model: string;
  contentBlocks?: Anthropic.ContentBlock[];
  refusal?: boolean;
  usedFallback?: boolean;
}

const OPENAI_BASE_URLS: Record<Exclude<AIProvider, "anthropic" | "gemini" | "custom">, string> = {
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
};

export function getProviderModel(settings: AppSettings, provider: AIProvider, env: Env): string {
  switch (provider) {
    case "gemini":
      return (settings.geminiModel || "gemini-3.8-flash").trim();
    case "groq":
      return (settings.groqModel || "openai/gpt-oss-120b").trim();
    case "openrouter":
      return (settings.openrouterModel || "meta-llama/llama-3.3-70b-instruct:free").trim();
    case "openai":
      return (settings.openaiModel || "gpt-4o-mini").trim();
    case "custom":
      return (settings.customModel || "").trim();
    case "anthropic":
    default:
      return (settings.claudeModel || env.CLAUDE_MODEL || "claude-sonnet-5-5").trim();
  }
}

export function resolveProviderApiKey(
  provider: AIProvider,
  keys: AIKeysConfig,
  env: Env,
): string {
  switch (provider) {
    case "gemini":
      return (keys.gemini || env.GEMINI_API_KEY || "").trim();
    case "groq":
      return (keys.groq || env.GROQ_API_KEY || "").trim();
    case "openrouter":
      return (keys.openrouter || env.OPENROUTER_API_KEY || "").trim();
    case "openai":
      return (keys.openai || env.OPENAI_API_KEY || "").trim();
    case "custom":
      return (keys.custom || "").trim();
    case "anthropic":
    default:
      return (keys.anthropic || env.ANTHROPIC_API_KEY || "").trim();
  }
}

export function normalizeMessages(history: Anthropic.MessageParam[]): SimpleMessage[] {
  const out: SimpleMessage[] = [];
  for (const msg of history) {
    let text = "";
    if (typeof msg.content === "string") {
      text = msg.content.trim();
    } else if (Array.isArray(msg.content)) {
      const parts: string[] = [];
      for (const b of msg.content) {
        if (b && typeof b === "object" && b.type === "text" && "text" in b && typeof b.text === "string") {
          parts.push(b.text);
        }
      }
      text = parts.join(" ").trim();
    }
    if (!text) continue;
    const role: "user" | "assistant" = msg.role === "assistant" ? "assistant" : "user";
    const last = out[out.length - 1];
    if (last && last.role === role) {
      last.content += "\n" + text;
    } else {
      out.push({ role, content: text });
    }
  }
  return out;
}

async function callAnthropic(opts: {
  apiKey: string;
  model: string;
  system: string;
  rawHistory: Anthropic.MessageParam[];
  maxTokens: number;
  timeoutMs: number;
  effort: AppSettings["effort"];
}): Promise<LLMResult> {
  const client = new Anthropic({
    apiKey: opts.apiKey,
    timeout: opts.timeoutMs,
    maxRetries: 0,
  });
  const response = await client.messages.create({
    model: opts.model,
    max_tokens: opts.maxTokens,
    thinking: { type: "between_tools" },
    output_config: { effort: opts.effort || "low" },
    system: opts.system || undefined,
    messages: opts.rawHistory,
  });
  if (response.stop_reason === "refusal") {
    return {
      text: "Sorry, इसमें मैं help नहीं कर सकती। [END_CALL]",
      provider: "anthropic",
      model: opts.model,
      contentBlocks: response.content,
      refusal: true,
    };
  }
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join(" ")
    .trim();
  return { text, provider: "anthropic", model: opts.model, contentBlocks: response.content };
}

async function callGemini(opts: {
  apiKey: string;
  model: string;
  system: string;
  messages: SimpleMessage[];
  maxTokens: number;
  timeoutMs: number;
}): Promise<LLMResult> {
  const contents = opts.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  if (contents.length === 0) {
    contents.push({ role: "user", parts: [{ text: "Hello" }] });
  }
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      maxOutputTokens: Math.min(opts.maxTokens, 2048),
      temperature: 0.7,
    },
  };
  if (opts.system.trim()) {
    body.systemInstruction = { parts: [{ text: opts.system }] };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": opts.apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs),
  });
  const rawText = await res.text();
  if (!res.ok) {
    let detail = rawText.slice(0, 300);
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string } };
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // keep raw
    }
    throw new Error(`Gemini ${res.status}: ${detail}`);
  }
  const data = JSON.parse(rawText) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts || [])
    .map((p) => p.text || "")
    .join(" ")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  if (!text) {
    throw new Error(`Gemini returned empty reply (finishReason: ${candidate?.finishReason || "unknown"})`);
  }
  return { text, provider: "gemini", model: opts.model };
}

async function callOpenAICompat(opts: {
  provider: Exclude<AIProvider, "anthropic" | "gemini">;
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  messages: SimpleMessage[];
  maxTokens: number;
  timeoutMs: number;
}): Promise<LLMResult> {
  const base = opts.baseUrl.replace(/\/+$/, "");
  if (!base || !/^https?:\/\//.test(base)) {
    throw new Error(`Invalid base URL for ${opts.provider}.`);
  }
  if (!opts.model) {
    throw new Error(`Model name is empty for ${opts.provider}.`);
  }
  const chatMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (opts.system.trim()) chatMessages.push({ role: "system", content: opts.system });
  for (const m of opts.messages) chatMessages.push({ role: m.role, content: m.content });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${opts.apiKey}`,
  };
  if (opts.provider === "openrouter") {
    headers["X-Title"] = "Claude Calls You";
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: opts.model,
      messages: chatMessages,
      max_tokens: Math.min(opts.maxTokens, 2048),
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs),
  });
  const rawText = await res.text();
  if (!res.ok) {
    let detail = rawText.slice(0, 300);
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string } | string };
      if (typeof parsed.error === "string") detail = parsed.error;
      else if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // keep raw
    }
    throw new Error(`${opts.provider} ${res.status}: ${detail}`);
  }
  const data = JSON.parse(rawText) as {
    choices?: Array<{
      finish_reason?: string;
      message?: { content?: string; reasoning?: string };
    }>;
  };
  const choice = data.choices?.[0];
  const rawContent = (choice?.message?.content || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  if (!rawContent) {
    throw new Error(
      `${opts.provider} returned empty reply (finish_reason: ${choice?.finish_reason || "unknown"}).`,
    );
  }
  return { text: rawContent, provider: opts.provider, model: opts.model };
}

export async function generateLLMReply(opts: {
  env: Env;
  settings: AppSettings;
  provider?: AIProvider;
  model?: string;
  apiKeyOverride?: string;
  baseUrlOverride?: string;
  system: string;
  history: Anthropic.MessageParam[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<LLMResult> {
  const keys = await getAIKeys(opts.env);
  const provider: AIProvider = opts.provider || opts.settings.aiProvider || "anthropic";
  const model = (opts.model || getProviderModel(opts.settings, provider, opts.env)).trim();
  const apiKey = (opts.apiKeyOverride || resolveProviderApiKey(provider, keys, opts.env)).trim();
  if (!apiKey) {
    throw new Error(`No API key configured for ${provider}. Add it in Voice, Language & AI.`);
  }
  const maxTokens = opts.maxTokens || opts.settings.maxTokens || 1024;
  const timeoutMs = opts.timeoutMs || opts.settings.claudeTimeoutMs || 12_000;

  if (provider === "anthropic") {
    return callAnthropic({
      apiKey,
      model,
      system: opts.system,
      rawHistory: opts.history,
      maxTokens,
      timeoutMs,
      effort: opts.settings.effort || "low",
    });
  }

  const normalized = normalizeMessages(opts.history);
  if (provider === "gemini") {
    return callGemini({
      apiKey,
      model,
      system: opts.system,
      messages: normalized,
      maxTokens,
      timeoutMs,
    });
  }

  const baseUrl =
    provider === "custom"
      ? (opts.baseUrlOverride || opts.settings.customBaseUrl || "").trim()
      : OPENAI_BASE_URLS[provider];

  return callOpenAICompat({
    provider,
    baseUrl,
    apiKey,
    model,
    system: opts.system,
    messages: normalized,
    maxTokens,
    timeoutMs,
  });
}

export async function generateWithFallback(opts: {
  env: Env;
  settings: AppSettings;
  system: string;
  history: Anthropic.MessageParam[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<LLMResult> {
  const primary: AIProvider = opts.settings.aiProvider || "anthropic";
  try {
    return await generateLLMReply({ ...opts, provider: primary });
  } catch (primaryErr) {
    const fallback = opts.settings.fallbackProvider;
    if (!fallback || fallback === primary) throw primaryErr;

    const keys = await getAIKeys(opts.env);
    const fbKey = resolveProviderApiKey(fallback, keys, opts.env);
    if (!fbKey) throw primaryErr;

    console.warn(
      `Primary AI (${primary}) failed, switching to fallback (${fallback}):`,
      String(primaryErr instanceof Error ? primaryErr.message : primaryErr).slice(0, 160),
    );
    const res = await generateLLMReply({
      ...opts,
      provider: fallback,
      // Keep fallback timeout bounded so Twilio doesn't time out at 15s
      timeoutMs: Math.min(opts.timeoutMs || 8000, 8000),
    });
    return { ...res, usedFallback: true };
  }
}

export async function listProviderModels(opts: {
  env: Env;
  settings: AppSettings;
  provider: AIProvider;
  apiKeyOverride?: string;
  baseUrlOverride?: string;
}): Promise<string[]> {
  const keys = await getAIKeys(opts.env);
  const apiKey = (
    opts.apiKeyOverride || resolveProviderApiKey(opts.provider, keys, opts.env)
  ).trim();
  if (!apiKey) {
    throw new Error(`Add an API key for ${opts.provider} first.`);
  }

  if (opts.provider === "gemini") {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Gemini models API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    return (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => (m.name || "").replace(/^models\//, ""))
      .filter(Boolean)
      .slice(0, 60);
  }

  if (opts.provider === "anthropic") {
    return [
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
      "claude-sonnet-4-6",
      "claude-haiku-4-5",
      "claude-opus-5-5",
    ];
  }

  const base = (
    opts.provider === "custom"
      ? opts.baseUrlOverride || opts.settings.customBaseUrl
      : OPENAI_BASE_URLS[opts.provider]
  ).replace(/\/+$/, "");
  if (!base || !/^https?:\/\//.test(base)) {
    throw new Error(`Enter a valid Base URL for ${opts.provider}.`);
  }
  const res = await fetch(`${base}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`${opts.provider} models API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { data?: Array<{ id?: string }> };
  return (data.data || [])
    .map((m) => m.id || "")
    .filter(Boolean)
    .sort()
    .slice(0, 80);
}
