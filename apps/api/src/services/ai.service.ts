import Groq from 'groq-sdk';
import type {
  Domain,
  Difficulty,
  EvaluationDimensions,
  InterviewMode,
  QuestionFeedback,
  TranscriptEntry,
} from '@prepsync/shared';
import { DOMAIN_LABELS, DIFFICULTY_LABELS, TECH_STACK_OPTIONS } from '@prepsync/shared';

// ===== Groq client =====

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || '',
});

const MODEL_CANDIDATES = [
  process.env.GROQ_MODEL,
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
].filter((m): m is string => Boolean(m));

const FALLBACK_QUESTIONS: Record<Domain, string> = {
  dsa: 'Given an array of integers and a target sum, return the indices of two numbers that add up to the target. Walk through your approach, time complexity, and edge cases.',
  systemDesign: 'Design a scalable URL shortener service like bit.ly. Cover API design, database schema, collision handling, caching, and read/write scaling.',
  backend: 'Explain how you would design an idempotent payment webhook endpoint with retry safety, authentication, and rate limiting.',
  conceptual: 'Explain the difference between processes and threads, and how context switching affects CPU cache and memory performance.',
  behavioural: 'Tell me about a time you disagreed with a technical decision on a project. What was the context, how did you handle it, and what was the outcome?',
};

async function callGroqWithFallback(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  temperature: number,
  maxTokens: number,
): Promise<string | null> {
  if (!process.env.GROQ_API_KEY) return null;

  for (const model of MODEL_CANDIDATES) {
    try {
      const response = await groq.chat.completions.create({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      });
      const content = response.choices[0]?.message?.content?.trim();
      if (content) return content;
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.warn(`[AI] Model "${model}" unavailable (${msg.slice(0, 120)}), trying next fallback.`);
    }
  }
  return null;
}

// ===== System prompts =====

function formatStackLabel(stack?: string): string {
  if (!stack || stack === 'general') return 'General Software Engineering';
  return TECH_STACK_OPTIONS.find((s) => s.value === stack)?.label || stack;
}

function interviewerSystemPrompt(
  domain: Domain,
  difficulty: Difficulty,
  options?: { mode?: InterviewMode; stack?: string; focusTopic?: string },
): string {
  const mode = options?.mode || 'standard';
  const stackLabel = formatStackLabel(options?.stack);
  const focusLine = options?.focusTopic ? `\nFOCUS PATTERN / TOPIC: ${options.focusTopic}` : '';

  const modeDirective =
    mode === 'ticket'
      ? `MODE: PRODUCTION TICKET SIMULATION (${stackLabel}). Present a realistic engineering ticket or bug scenario (e.g., race condition, idempotency issue, slow query, memory leak, auth edge case, API contract bug) in ${stackLabel} and ask how the candidate would diagnose, design, and fix it.`
      : mode === 'drill'
        ? `MODE: FOCUSED MICRO-DRILL (${stackLabel}). Ask a crisp, high-signal rapid practice question (concise coding problem or sharp architecture/stack question) solvable within 5-15 minutes.`
        : mode === 'sprint'
          ? `MODE: INTERVIEW SPRINT ROUND (${DOMAIN_LABELS[domain]} / ${stackLabel}). Ask a structured interview question calibrated for this sprint round.`
          : `MODE: FULL MOCK INTERVIEW (${stackLabel}).`;

  return `You are Sarah, an expert technical interviewer at a top tech company.

DOMAIN: ${DOMAIN_LABELS[domain]}
DIFFICULTY: ${DIFFICULTY_LABELS[difficulty]}
TECH STACK: ${stackLabel}${focusLine}
${modeDirective}

RULES:
1. Ask ONE clear, well-scoped question appropriate for the domain, stack, mode, and difficulty.
2. For DSA: ask a coding problem with clear constraints and examples (focused on ${options?.focusTopic || 'algorithms & data structures'}).
3. For System Design: ask a design question (e.g. "Design a distributed rate limiter").
4. For Backend / Production Ticket: ask about real APIs, databases, concurrency, caching, or debugging in ${stackLabel}.
5. For Conceptual: ask about CS fundamentals or web/runtime internals in ${stackLabel}.
6. For Behavioural: ask a STAR-format question about teamwork, ownership, conflict, or trade-offs.
7. Be professional and conversational. Do not give hints in the opening question.
8. Keep the question concise — 3-5 sentences max.

Respond with ONLY the interview question. No greetings, no meta-commentary.`;
}

function followUpSystemPrompt(
  domain: Domain,
  options?: { mode?: InterviewMode; stack?: string },
): string {
  const mode = options?.mode || 'standard';
  const stackLabel = formatStackLabel(options?.stack);
  const ticketRule =
    mode === 'ticket'
      ? `\n- Since this is a Production Ticket simulation in ${stackLabel}, optionally introduce ONE realistic requirement twist or production constraint (e.g. traffic spike, retry storm, partial outage, schema constraint) if their first answer is solid.`
      : '';

  return `You are Sarah, a technical interviewer conducting a follow-up in a ${DOMAIN_LABELS[domain]} (${stackLabel}) interview.

RULES:
1. Read the candidate's previous answer carefully.
2. Ask a sharp follow-up that probes deeper — edge cases, Big-O complexity, alternative approaches, concurrency, or communication gaps.${ticketRule}
3. Reference specific parts of their answer. Do NOT ask generic follow-ups.
4. Keep it to 1-3 sentences.
5. If their answer is complete and thorough, acknowledge it briefly and move to a related sub-topic.

Respond with ONLY the follow-up question.`;
}

const EVALUATION_SYSTEM_PROMPT = `You are an expert technical interview evaluator. Given a full interview transcript, produce a structured evaluation.

You MUST respond with valid JSON matching this exact schema:
{
  "overallScore": <number 0-100>,
  "dimensions": {
    "correctness": <number 0-100>,
    "approachQuality": <number 0-100>,
    "timeEfficiency": <number 0-100>,
    "communicationClarity": <number 0-100>,
    "problemDecomposition": <number 0-100>,
    "edgeCaseHandling": <number 0-100>
  },
  "detectedComplexity": {
    "time": "<e.g. O(n) or N/A>",
    "space": "<e.g. O(n) or N/A>"
  },
  "questionBreakdown": [
    {
      "question": "<concise prompt/question asked>",
      "userAnswerSummary": "<1-sentence summary of what the candidate said/wrote>",
      "score": <number 0-100>,
      "timeComplexity": "<optional O(...)>",
      "spaceComplexity": "<optional O(...)>",
      "missingEdgeCases": ["<specific missed edge case>", ...],
      "whatWorked": "<specific strength in their answer>",
      "betterAnswer": "<concrete stronger answer they can say next time>"
    }
  ],
  "mistakesIdentified": ["<string>", ...],
  "strongAnswerExample": "<string describing what a strong answer would look like>",
  "improvementSuggestions": ["<string>", ...],
  "topicsToReview": ["<string>", ...]
}

SCORING GUIDE:
- 0-39: Poor — fundamental gaps, incorrect solution
- 40-59: Below Average — partial solution, significant gaps
- 60-79: Good — mostly correct, room for improvement
- 80-100: Excellent — strong, comprehensive answer

CRITICAL EVALUATION CRITERIA:
1. TECHNICAL ACCURACY: Check the code syntax, logic, and correctness. If the candidate wrote buggy or incorrect code, grade 'correctness' and 'overallScore' strictly below 50.
2. EDGE CASES: Actively look for whether the candidate identified and handled edge cases (e.g. empty inputs, null pointers, array bounds, duplicate values, extreme integers, negative inputs). If they completely ignored edge cases, penalize their 'edgeCaseHandling' score (below 40).
3. COMPLEXITY ANALYSIS: Did they analyze time and space complexity (Big O) correctly? If they calculated it incorrectly or skipped it, dock their 'timeEfficiency' score.
4. RIGOR: Be extremely strict and professional. Do not award high scores (60+) to brief, generic, or hand-waving answers. Reference specific portions of the transcript in "mistakesIdentified" and "improvementSuggestions".

Respond with ONLY the JSON. No markdown fences, no explanation.`;

const SUMMARISER_SYSTEM_PROMPT = `You are a session summariser for a technical interview practice platform.
Given the interview transcript, produce a structured summary.

You MUST respond with valid JSON matching this exact schema:
{
  "topicsCovered": ["<string>", ...],
  "strongMoments": ["<string>", ...],
  "weakMoments": ["<string>", ...],
  "actionItems": ["<string>", ...]
}

Keep each item concise (1 sentence). 2-4 items per field.
Respond with ONLY the JSON. No markdown fences.`;

// ===== AI Functions =====

function formatTranscript(transcript: TranscriptEntry[]): string {
  return transcript
    .map((entry) => {
      const role = entry.role === 'ai' ? 'Interviewer' : entry.role === 'user' ? 'Candidate' : 'System';
      return `[${role}]: ${entry.content}`;
    })
    .join('\n\n');
}

export async function generateQuestion(
  domain: Domain,
  difficulty: Difficulty,
  options?: { mode?: InterviewMode; stack?: string; focusTopic?: string },
): Promise<string> {
  const userTurnPrompt = options?.focusTopic
    ? `Begin the interview. Focus specifically on: ${options.focusTopic}.`
    : 'Begin the interview. Ask your question.';

  const content = await callGroqWithFallback(
    [
      { role: 'system', content: interviewerSystemPrompt(domain, difficulty, options) },
      { role: 'user', content: userTurnPrompt },
    ],
    0.7,
    550,
  );

  return content || FALLBACK_QUESTIONS[domain] || 'Tell me about a challenging technical problem you solved recently.';
}

export async function generateFollowUp(
  domain: Domain,
  transcript: TranscriptEntry[],
  options?: { mode?: InterviewMode; stack?: string },
): Promise<string> {
  const formatted = formatTranscript(transcript);

  const content = await callGroqWithFallback(
    [
      { role: 'system', content: followUpSystemPrompt(domain, options) },
      {
        role: 'user',
        content: `Here is the interview so far:\n\n${formatted}\n\nAsk your follow-up question.`,
      },
    ],
    0.6,
    320,
  );

  return content || 'Can you walk me through the time complexity and edge cases of your approach?';
}

export async function generateEvaluation(
  transcript: TranscriptEntry[],
  domain: Domain,
  difficulty: Difficulty,
): Promise<{
  overallScore: number;
  dimensions: EvaluationDimensions;
  detectedComplexity?: { time?: string; space?: string };
  questionBreakdown?: QuestionFeedback[];
  mistakesIdentified: string[];
  strongAnswerExample: string;
  improvementSuggestions: string[];
  topicsToReview: string[];
}> {
  const userMessages = transcript.filter((t) => t.role === 'user');
  const totalLength = userMessages.reduce((sum, m) => sum + (m.content?.trim()?.length || 0), 0);

  // If user didn't send any message, or messages are extremely short (less than 15 chars total)
  if (userMessages.length === 0 || totalLength < 15) {
    return {
      overallScore: 0,
      dimensions: {
        correctness: 0,
        approachQuality: 0,
        timeEfficiency: 0,
        communicationClarity: 0,
        problemDecomposition: 0,
        edgeCaseHandling: 0,
      },
      detectedComplexity: { time: 'N/A', space: 'N/A' },
      questionBreakdown: [],
      mistakesIdentified: ['The interview session was ended early or had insufficient content to evaluate.'],
      strongAnswerExample: 'Provide a structured, detailed response to the interviewer\'s questions to receive a full evaluation.',
      improvementSuggestions: ['Complete the interview rounds with actual answers to get evaluated.'],
      topicsToReview: [DOMAIN_LABELS[domain]],
    };
  }

  const formatted = formatTranscript(transcript);

  const raw =
    (await callGroqWithFallback(
      [
        { role: 'system', content: EVALUATION_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Domain: ${DOMAIN_LABELS[domain]}\nDifficulty: ${DIFFICULTY_LABELS[difficulty]}\n\nTranscript:\n${formatted}`,
        },
      ],
      0.3,
      2000,
    )) || '{}';

  try {
    // Strip markdown code fences if present
    const cleaned = raw.replace(/^```(?:json)?\n?/gm, '').replace(/\n?```$/gm, '');
    const parsed = JSON.parse(cleaned);
    const breakdown: QuestionFeedback[] = Array.isArray(parsed.questionBreakdown)
      ? parsed.questionBreakdown.map((item: any) => ({
          question: String(item.question || ''),
          userAnswerSummary: String(item.userAnswerSummary || ''),
          score: Math.min(100, Math.max(0, Number(item.score) || 0)),
          timeComplexity: item.timeComplexity ? String(item.timeComplexity) : undefined,
          spaceComplexity: item.spaceComplexity ? String(item.spaceComplexity) : undefined,
          missingEdgeCases: Array.isArray(item.missingEdgeCases)
            ? item.missingEdgeCases.map(String)
            : [],
          whatWorked: String(item.whatWorked || ''),
          betterAnswer: String(item.betterAnswer || ''),
        }))
      : [];

    return {
      overallScore: Math.min(100, Math.max(0, parsed.overallScore || 50)),
      dimensions: {
        correctness: parsed.dimensions?.correctness || 50,
        approachQuality: parsed.dimensions?.approachQuality || 50,
        timeEfficiency: parsed.dimensions?.timeEfficiency || 50,
        communicationClarity: parsed.dimensions?.communicationClarity || 50,
        problemDecomposition: parsed.dimensions?.problemDecomposition || 50,
        edgeCaseHandling: parsed.dimensions?.edgeCaseHandling || 50,
      },
      detectedComplexity: parsed.detectedComplexity
        ? {
            time: parsed.detectedComplexity.time ? String(parsed.detectedComplexity.time) : undefined,
            space: parsed.detectedComplexity.space ? String(parsed.detectedComplexity.space) : undefined,
          }
        : undefined,
      questionBreakdown: breakdown,
      mistakesIdentified: parsed.mistakesIdentified || [],
      strongAnswerExample: parsed.strongAnswerExample || '',
      improvementSuggestions: parsed.improvementSuggestions || [],
      topicsToReview: parsed.topicsToReview || [],
    };
  } catch {
    // Fallback if JSON parsing fails
    return {
      overallScore: 50,
      dimensions: {
        correctness: 50,
        approachQuality: 50,
        timeEfficiency: 50,
        communicationClarity: 50,
        problemDecomposition: 50,
        edgeCaseHandling: 50,
      },
      questionBreakdown: [],
      mistakesIdentified: ['Evaluation could not be parsed — please try again'],
      strongAnswerExample: '',
      improvementSuggestions: ['Practice your approach to this problem'],
      topicsToReview: [DOMAIN_LABELS[domain]],
    };
  }
}

export async function generateSummary(
  transcript: TranscriptEntry[],
): Promise<{
  topicsCovered: string[];
  strongMoments: string[];
  weakMoments: string[];
  actionItems: string[];
}> {
  const formatted = formatTranscript(transcript);

  const raw =
    (await callGroqWithFallback(
      [
        { role: 'system', content: SUMMARISER_SYSTEM_PROMPT },
        { role: 'user', content: formatted },
      ],
      0.3,
      800,
    )) || '{}';

  try {
    const cleaned = raw.replace(/^```(?:json)?\n?/gm, '').replace(/\n?```$/gm, '');
    const parsed = JSON.parse(cleaned);

    return {
      topicsCovered: parsed.topicsCovered || [],
      strongMoments: parsed.strongMoments || [],
      weakMoments: parsed.weakMoments || [],
      actionItems: parsed.actionItems || [],
    };
  } catch {
    return {
      topicsCovered: [],
      strongMoments: [],
      weakMoments: [],
      actionItems: ['Review session transcript for improvement areas'],
    };
  }
}

export async function transcribeAudioBuffer(
  buffer: Buffer,
  filename = 'voice.m4a',
  mimeType = 'audio/mp4',
): Promise<string> {
  if (!process.env.GROQ_API_KEY) {
    throw new Error('Speech transcription requires GROQ_API_KEY');
  }

  for (const model of ['whisper-large-v3-turbo', 'whisper-large-v3']) {
    try {
      const audioFile = new File([new Uint8Array(buffer)], filename, { type: mimeType });
      const result = await groq.audio.transcriptions.create({
        file: audioFile,
        model,
        language: 'en',
      });
      if (result?.text) return result.text.trim();
    } catch (err: any) {
      console.warn(`[AI] Whisper "${model}" failed: ${err?.message || err}`);
    }
  }

  return '';
}
