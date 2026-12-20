export interface LlmToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  providerMeta?: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens?: number;
  totalTokens?: number;
}

export type LlmChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface LlmChatRequest {
  system: string;
  messages: LlmChatMessage[];
  tools: LlmToolSchema[];
  signal?: AbortSignal;
}

export interface LlmChatResponse {
  text: string;
  toolCalls: LlmToolCall[];
  usage?: LlmUsage;
  model?: string;
}

export interface LlmProvider {
  readonly id: string;
  chat(request: LlmChatRequest): Promise<LlmChatResponse>;
}

export type StudioAgentProviderKind =
  | 'openai'
  | 'openai-compatible'
  | 'gemini'
  | 'anthropic'
  | 'webhook'
  | 'disabled';

export interface StudioAgentRuntimeConfig {
  provider: StudioAgentProviderKind;
  model: string;
  designModel?: string;
  baseUrl?: string;
  apiKey?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  webPublicUrl: string;
  telegramEnabled: boolean;
}
