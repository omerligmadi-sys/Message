import type { Character } from '../../types';
import type { AIProvider, AIReply, ChatTurn } from './AIProvider';

/**
 * Calls the Netlify Function. The Gemini API key is never sent to the browser.
 * The function returns both the character's reply and an updated local-memory summary.
 */
export class OpenAIProvider implements AIProvider {
  async generateReply(
    character: Character,
    conversation: ChatTurn[],
    memorySummary = ''
  ): Promise<AIReply> {
    const response = await fetch('/.netlify/functions/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ character, conversation: conversation.slice(-40), memorySummary })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : 'The AI service could not complete the reply.');
    }
    if (typeof data.reply !== 'string' || typeof data.memorySummary !== 'string') {
      throw new Error('The AI service returned an unexpected response.');
    }
    return { reply: data.reply, memorySummary: data.memorySummary };
  }
}
