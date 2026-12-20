export interface InboundChannelMessage {
  channel: 'telegram' | 'web' | 'webhook';
  externalUserId: string;
  chatId: string;
  text: string;
}

export interface ChatChannelAdapter {
  readonly channel: string;
  sendMessage(chatId: string, text: string): Promise<void>;
  handleInbound(payload: unknown): Promise<{ ok: boolean; handled?: boolean }>;
}
