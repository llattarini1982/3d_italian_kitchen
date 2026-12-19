import { chefKnowledge, fallbackAnswer } from '@/data/chefKnowledge';
import { API_URL } from '@/runtime/environment';

export type ChefReply = {
  answer: string;
  source: 'local' | 'ai';
};

export type ChefTurn = { role: 'user' | 'assistant'; content: string };

export type ChefContext = {
  recipeId?: string;
  /** 1-based step the cook is on. */
  stepNumber?: number;
  /** Earlier turns of this conversation, oldest first. */
  history?: ChefTurn[];
};

const TIMEOUT_MS = 20000;

function localAnswer(question: string): string {
  const normalized = question.trim().toLowerCase();
  const match = chefKnowledge.find((entry) => entry.keywords.some((keyword) => normalized.includes(keyword)));
  return match?.answer ?? fallbackAnswer;
}

/**
 * Ask the Chef entry point, and the only place the app talks to the AI backend.
 * With EXPO_PUBLIC_API_URL set it asks the server (which holds the API key);
 * offline, unconfigured, or on any server error it answers from local knowledge.
 */
export async function answerQuestion(question: string, context: ChefContext = {}): Promise<ChefReply> {
  if (API_URL) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${API_URL}/api/ask-chef`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, ...context, history: context.history?.slice(-8) }),
        signal: controller.signal,
      });
      const data = response.ok ? await response.json() : null;
      if (typeof data?.answer === 'string' && data.answer.trim()) {
        return { answer: data.answer.trim(), source: 'ai' };
      }
    } catch {
      // Offline, timed out, or bad response: fall through to local knowledge.
    } finally {
      clearTimeout(timer);
    }
  }
  return { answer: localAnswer(question), source: 'local' };
}
