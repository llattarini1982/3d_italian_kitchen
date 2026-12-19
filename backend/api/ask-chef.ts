import Anthropic from '@anthropic-ai/sdk';

import { json, overLimit, preflight, sql } from '../lib/http.js';

// Reads ANTHROPIC_API_KEY from the Vercel environment. The key never reaches the app.
const client = new Anthropic();

const MAX_QUESTION = 500;
const MAX_TURN = 1000;
const MAX_HISTORY = 8;
const REQUESTS_PER_MINUTE = 10;

const SYSTEM = `You are Chef Luca, the hologram chef in the Italian Kitchen 3D app. A home cook is asking you a question while cooking, often hands-free, and your answer is read aloud.

Answer in one to three short sentences of plain spoken English: no lists, no markdown, no emoji. Be warm and direct, the way an Italian chef talks to someone at their stove. Give the practical fix or the number they need first.

When a recipe is provided below, treat it as the source of truth for ingredients, amounts, steps and timings, and answer for the step the cook is on. If the question goes beyond the recipe, answer from sound Italian cooking practice and say so briefly when you are departing from the recipe. If the question is not about cooking, food or this kitchen, say kindly that you only help with cooking. For food safety questions (raw eggs, undercooked meat, allergies), give the cautious answer.`;

type Turn = { role: 'user' | 'assistant'; content: string };

function cleanHistory(value: unknown): Turn[] {
  if (!Array.isArray(value)) return [];
  const turns = value
    .filter(
      (t): t is Turn =>
        !!t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim() !== '',
    )
    .slice(-MAX_HISTORY)
    .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_TURN) }));
  // The API requires the first message to come from the user.
  while (turns[0]?.role === 'assistant') turns.shift();
  return turns;
}

async function recipeContext(recipeId: unknown, stepNumber: unknown): Promise<string> {
  if (!sql || typeof recipeId !== 'string' || !/^[a-z0-9-]{1,80}$/.test(recipeId)) return '';
  const rows = await sql`select data from recipes where id = ${recipeId}`;
  const recipe = rows[0]?.data;
  if (!recipe) return '';
  const step = Number.isInteger(stepNumber) ? `\nThe cook is on step ${stepNumber}.` : '';
  return `\n\nRecipe being cooked (JSON):\n${JSON.stringify(recipe)}${step}`;
}

export function OPTIONS() {
  return preflight();
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Body must be JSON.' }, 400);
  }
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > MAX_QUESTION) {
    return json({ error: `question is required, up to ${MAX_QUESTION} characters.` }, 400);
  }

  try {
    if (await overLimit(request, REQUESTS_PER_MINUTE)) {
      return json({ error: 'Too many questions. Try again in a minute.' }, 429, { 'Retry-After': '60' });
    }

    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4096, // short spoken answers; thinking shares this budget
      output_config: { effort: 'low' },
      // If a safety classifier declines, the API reruns the request on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM + (await recipeContext(body.recipeId, body.stepNumber)),
      messages: [...cleanHistory(body.history), { role: 'user', content: question }],
    });

    const answer = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
      .trim();
    if (response.stop_reason === 'refusal' || !answer) {
      return json({ error: 'The chef could not answer that one.' }, 422);
    }
    return json({ answer });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return json({ error: 'The chef is busy. Try again shortly.' }, 503, { 'Retry-After': '30' });
    }
    if (error instanceof Anthropic.APIError) {
      console.error('Claude API error', error.status, error.message);
      return json({ error: 'The chef is unavailable right now.' }, 502);
    }
    console.error(error);
    return json({ error: 'Server error.' }, 500);
  }
}
