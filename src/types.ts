export type ApiFormat = 'openai' | 'anthropic' | 'gemini';

export interface CustomHeaderEntry {
  id: string;
  key: string;
  value: string;
}

export interface ProviderProfile {
  id: string;
  name: string;
  apiFormat: ApiFormat;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  availableModels: string[];
  customHeaders: CustomHeaderEntry[];
  rememberKey: boolean;
  lastTestedAt?: string;
  lastTestLatencyMs?: number;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'text';
  dataUrl?: string; // for images
  textContent?: string; // for text/code files
  size: number;
}

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  attachments?: MessageAttachment[];
  createdAt: string;
  model?: string;
  profileName?: string;
  durationMs?: number;
  usage?: TokenUsage;
  error?: string;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  personaId?: string;
  systemPrompt?: string;
}

export interface ChatSettings {
  temperature: number;
  topP: number;
  maxTokens: number;
  contextLimit: number;
  stream: boolean;
  systemPrompt: string;
  personaId: string;
  theme: 'light' | 'dark';
}

export interface ProviderPreset {
  id: string;
  name: string;
  apiFormat: ApiFormat;
  baseUrl: string;
  suggestedModels: string[];
  note: string;
}

export interface PersonaPreset {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
}

export interface StarterPrompt {
  id: string;
  category: string;
  title: string;
  preview?: string;
  prompt: string;
  personaId: string;
}

export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'usage'; promptTokens?: number; completionTokens?: number; totalTokens?: number }
  | { type: 'error'; message: string }
  | { type: 'done' };
