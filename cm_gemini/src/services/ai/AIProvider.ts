import type { Character } from '../../types';

export type ChatTurn = { role: 'user' | 'assistant'; text: string };
export type AIReply = { reply: string; memorySummary: string };

export interface AIProvider {
  generateReply(
    character: Character,
    conversation: ChatTurn[],
    memorySummary?: string
  ): Promise<AIReply>;
}
