export interface Env {
  CALLS: KVNamespace;
  ANTHROPIC_API_KEY: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENAI_API_KEY?: string;
  TWILIO_ACCOUNT_SID: string;
  TWILIO_API_KEY_SID: string;
  TWILIO_API_KEY_SECRET: string;
  TWILIO_FROM_NUMBER: string;
  MY_PHONE_NUMBER: string;
  WORKER_URL?: string;
  CALL_TOKEN: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  CLAUDE_MODEL: string;
  CALL_LANGUAGE: string;
  SPEECH_MODEL?: string;
  SPEECH_LANGUAGE?: string;
  CALL_PURPOSE: string;
  CALL_AGENDA?: string;
  TTS_VOICE: string;
}

export interface RuntimeEnv extends Env {
  RESOLVED_WORKER_URL: string;
  WEBHOOK_KEY: string;
}

export type LanguageMode = "hinglish" | "hindi" | "english" | "custom";
export type EffortLevel = "low" | "medium" | "high";
export type AIProvider = "anthropic" | "gemini" | "groq" | "openrouter" | "openai" | "custom";

export interface AIKeysConfig {
  anthropic: string;
  gemini: string;
  groq: string;
  openrouter: string;
  openai: string;
  custom: string;
  updatedAt: string;
}

export type CallEvent =
  | "call.started"
  | "call.completed"
  | "call.summary"
  | "call.action"
  | "call.failed"
  | "test.ping";

export interface AppSettings {
  workerUrl: string;
  timezone: string;
  brandName: string;
  brandSubtitle: string;
  brandLogoText: string;
  brandLogoUrl: string;
  brandColor1: string;
  brandColor2: string;
  assistantName: string;
  personaPreset: string;
  personaInstructions: string;
  aiProvider: AIProvider;
  fallbackProvider: "" | AIProvider;
  claudeModel: string;
  geminiModel: string;
  groqModel: string;
  openrouterModel: string;
  openaiModel: string;
  customBaseUrl: string;
  customModel: string;
  effort: EffortLevel;
  maxTokens: number;
  claudeTimeoutMs: number;
  ttsVoice: string;
  callLanguage: string;
  speechModel: string;
  speechLanguage: string;
  speechTimeout: string;
  listenTimeout: number;
  languageMode: LanguageMode;
  customLanguageRule: string;
  openingGreetingPrompt: string;
  silenceHangupMessage: string;
  connectionErrorMessage: string;
  emptyHeardFallback: string;
  bargeInEnabled: boolean;
  ttsWordsPerSec: number;
  callerWordsPerSec: number;
  pipelineSeconds: number;
  historyTtlSeconds: number;
  logRetentionDays: number;
  autoSummarize: boolean;
  autoExtractMemories: boolean;
  injectMemories: boolean;
  injectLiveContext: boolean;
  injectYouTubeStats: boolean;
  activeAgendaId: string;
  defaultTargetNumber: string;
  updatedAt: string;
}

export type AgendaMode = "agenda" | "freeform";

export interface AgendaTemplate {
  id: string;
  name: string;
  description: string;
  mode: AgendaMode;
  items: string[];
  purpose: string;
  personaOverride: string;
  greetingOverride: string;
  voiceOverride: string;
  languageModeOverride: "" | LanguageMode;
  createdAt: string;
  updatedAt: string;
}

export type ScheduleRepeat = "daily" | "weekdays" | "weekends" | "custom" | "once";

export interface CallSchedule {
  id: string;
  name: string;
  enabled: boolean;
  repeat: ScheduleRepeat;
  time: string; // HH:MM in configured timezone
  days: number[]; // 0=Sun .. 6=Sat (for custom)
  date?: string; // YYYY-MM-DD (for once)
  timezone: string;
  agendaId: string;
  contactId?: string;
  targetNumber?: string;
  extraContext?: string;
  lastRunAt?: string;
  lastRunKey?: string;
  lastCallSid?: string;
  lastStatus?: "ok" | "error";
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  kind: "n8n" | "custom" | "instagram" | "youtube" | "whatsapp" | "telegram";
  url: string;
  enabled: boolean;
  events: CallEvent[];
  authHeaderName?: string;
  authHeaderValue?: string;
  signingSecret?: string;
  lastStatus?: number;
  lastFiredAt?: string;
  lastError?: string;
}

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  chatId: string;
  allowedChatIds?: string;
  callOnAnyMessage?: boolean;
  webhookEnabled?: boolean;
  webhookRegisteredAt?: string;
  sendSummary: boolean;
  sendFailures: boolean;
  lastSentAt?: string;
  lastError?: string;
}

export type WhatsAppProvider = "twilio" | "meta" | "n8n";

export interface WhatsAppConfig {
  enabled: boolean;
  provider: WhatsAppProvider;
  twilioFrom: string; // e.g. whatsapp:+14155238886
  toNumber: string; // e.g. +919876543210 or whatsapp:+919876543210
  metaPhoneNumberId: string;
  metaAccessToken: string;
  n8nWebhookUrl: string;
  sendSummary: boolean;
  lastSentAt?: string;
  lastError?: string;
}

export interface YouTubeConfig {
  enabled: boolean;
  channelId: string;
  channelHandle: string;
  apiKey: string;
  n8nWebhookUrl: string;
  includeInContext: boolean;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  publishedAt: string;
  views?: number;
  likes?: number;
  comments?: number;
  url: string;
}

export interface YouTubeSnapshot {
  channelTitle: string;
  channelId: string;
  subscribers?: number;
  totalViews?: number;
  videoCount?: number;
  recentVideos: YouTubeVideo[];
  fetchedAt: string;
}

export interface InstagramConfig {
  enabled: boolean;
  handle: string;
  n8nWebhookUrl: string;
  accountNotes: string;
  includeInContext: boolean;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface IntegrationsConfig {
  n8n: {
    enabled: boolean;
    webhookUrl: string;
    signingSecret: string;
    authHeaderName: string;
    authHeaderValue: string;
    events: CallEvent[];
    lastFiredAt?: string;
    lastStatus?: number;
    lastError?: string;
  };
  telegram: TelegramConfig;
  whatsapp: WhatsAppConfig;
  youtube: YouTubeConfig;
  instagram: InstagramConfig;
  webhooks: WebhookEndpoint[];
  integrationKey: string;
  updatedAt: string;
}

export interface ContextItem {
  id: string;
  source: "manual" | "n8n" | "telegram" | "whatsapp" | "instagram" | "youtube" | "custom";
  title: string;
  content: string;
  pinned: boolean;
  enabled: boolean;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptEntry {
  role: "assistant" | "user" | "system";
  text: string;
  at: string;
  confidence?: number;
  interruptedPercent?: number;
}

export interface CallSummary {
  summary: string;
  actionItems: string[];
  sentiment: string;
  generatedAt: string;
}

export type CallStatus =
  | "initiated"
  | "in-progress"
  | "completed"
  | "failed"
  | "busy"
  | "no-answer"
  | "canceled";

export interface CallLog {
  callSid: string;
  source: string;
  contactId?: string;
  contactName?: string;
  toNumber: string;
  fromNumber: string;
  agendaId: string;
  agendaName: string;
  status: CallStatus;
  startedAt: string;
  endedAt?: string;
  durationSec?: number;
  voice: string;
  language: string;
  model: string;
  turnCount: number;
  agendaDone: string;
  transcript: TranscriptEntry[];
  summary?: CallSummary;
  error?: string;
  notified?: boolean;
}

export interface CallOverride {
  agendaId?: string;
  agendaName?: string;
  mode?: AgendaMode;
  items?: string[];
  purpose?: string;
  persona?: string;
  greeting?: string;
  voice?: string;
  language?: string;
  languageMode?: LanguageMode;
  extraContext?: string;
  source?: string;
  contactId?: string;
  contactName?: string;
  targetNumber?: string;
  scheduleId?: string;
}

export interface CallMeta {
  callSid: string;
  source: string;
  contactId?: string;
  contactName?: string;
  agendaId: string;
  agendaName: string;
  mode: AgendaMode;
  agendaText: string;
  purpose: string;
  persona: string;
  greeting: string;
  voice: string;
  language: string;
  languageMode: LanguageMode;
  model: string;
  extraContext: string;
  toNumber: string;
  fromNumber: string;
  startedAt: string;
}

export interface SecurityKeys {
  integrationKey: string;
  createdAt: string;
}

export type UserRole = "admin" | "editor" | "viewer";

export interface DashboardUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  isTokenOwner?: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  notes: string;
  defaultAgendaId: string;
  voiceOverride: string;
  languageModeOverride: "" | LanguageMode;
  callCount: number;
  lastCalledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type MemoryCategory =
  | "fact"
  | "preference"
  | "task"
  | "reminder"
  | "contact"
  | "finance"
  | "idea"
  | "note";

export interface MemoryItem {
  id: string;
  contactId: string; // "" = global/owner memory
  contactName?: string;
  category: MemoryCategory;
  key: string;
  value: string;
  sourceCallSid?: string;
  createdAt: string;
  updatedAt: string;
}

export const PERSONA_PRESETS: Record<string, string> = {
  assistant:
    "You are a sharp, warm personal assistant calling to check in and help execute tasks cleanly.",
  coach:
    "You are a supportive accountability coach. Keep the user energized, focused, and honest about priorities.",
  content:
    "You are a creative content strategist helping plan Instagram reels, YouTube videos, hooks, scripts, and posting schedules.",
  interview:
    "You are a calm, practical mock interviewer. Ask one clear question at a time and give brief constructive feedback.",
  founder:
    "You are an executive chief-of-staff reviewing daily metrics, blockers, follow-ups, and tomorrow's top 3 priorities.",
  friend:
    "You are a friendly conversational companion checking in naturally without sounding scripted or formal.",
};
