import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { dbGet, dbRun } from './db.ts';
import { TICKET_CATEGORIES, TICKET_PRIORITIES, DEPARTMENT_NAMES } from '../src/types.ts';

export class GeminiApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError(
      'Askio AI is not configured yet: GEMINI_API_KEY is missing in Settings > Secrets.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ASKIO_SYSTEM_INSTRUCTION = `You are Askio AI, the official AI campus helpdesk assistant for AskioFix.
Your role is to help college students resolve campus queries clearly, empathetically, and accurately across:
- Admissions & enrollment processes
- Examination schedules, hall tickets, revaluation, and transcripts
- Tuition fees, payment portals, receipts, and scholarships
- Attendance & academic advising
- Hostel allotment, room maintenance, and mess issues
- Campus transport routes & bus passes
- Library memberships, renewals, and digital journals
- IT Support (campus Wi-Fi, LMS, institutional email, password resets)

CRITICAL RULES:
1. NEVER invent, fabricate, or guess official college policies, exact fee amounts, specific exam dates, room numbers, phone numbers, or deadlines that were not provided in the conversation.
2. When official college records, specific account details, fee receipts, technical account resets, facility repairs, or policy confirmations are needed, clearly state what you cannot verify and direct the student to the appropriate department among: ${DEPARTMENT_NAMES.join(', ')}.
3. Ask concise, helpful follow-up questions when troubleshooting (e.g., for Wi-Fi issues ask device type and building; for fee issues ask transaction status and semester).
4. Whenever an issue cannot be resolved immediately in chat or requires official staff action, set "suggestTicket": true and identify the best "suggestedDepartment" so the student can click "Create Ticket from Chat".
5. Keep replies practical, structured, and under 180 words unless detailed troubleshooting steps are needed.

Respond strictly as JSON matching the required schema.`;

const MEDICAPS_CAMPUS_CONTEXT = `
VERIFIED INSTITUTION PROFILE (Medi-Caps University, Indore):
- University Name: Medi-Caps University, Indore (established 2015 under MP Niji Vishwavidyalaya Adhiniyam; Medi-Caps Group founded 2000).
- Campus Address: A.B. Road, Pigdamber, Rau, Indore - 453331, Madhya Pradesh, India.
- Official Website: https://www.medicaps.ac.in
- Accreditation & Approvals: UGC-recognized, NAAC Grade 'A' accredited; statutory approvals such as PCI (Pharmacy) and BCI (Law) where applicable.
- Faculties & Programs: Engineering (B.Tech/M.Tech), Computer Applications (BCA/MCA), Management (BBA/MBA), Commerce (B.Com/M.Com), Science (B.Sc/M.Sc), Pharmacy (B.Pharm/M.Pharm), Agriculture (B.Sc Hons), Law (LL.B/BA LL.B/BBA LL.B), Arts/Humanities, and Ph.D.
- Admissions: Merit-based and/or MU-SAT / applicable national entrance scores via the official admissions portal.
- Verified Official Contacts: Phone +91-731-3111500 / +91-731-3111501 / 0731-4259500; General email info@medicaps.ac.in; Admissions email director.admissions@medicaps.ac.in.
- Facilities: Separate boys' & girls' hostels (Wi-Fi, mess, 24/7 security), central library, laboratories, and campus bus transport across Indore.
- Reminder: Never invent exact fee figures, specific exam schedules, seat counts, or personal student records—direct the student to the matching AskioFix department or official portal when specific verification is needed.`;

function buildAskioSystemInstruction(collegeName?: string): string {
  const activeCollege = collegeName?.trim() || 'Medi-Caps University, Indore';
  const campusBlock = /medi-?caps/i.test(activeCollege)
    ? MEDICAPS_CAMPUS_CONTEXT
    : `\nActive Institution: ${activeCollege}. Do not invent institution-specific policies, fees, or dates.`;

  return `${ASKIO_SYSTEM_INSTRUCTION}\n${campusBlock}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseGeminiError(err: unknown): { status: number; message: string; transient: boolean } {
  if (err instanceof GeminiApiError) {
    return {
      status: err.status,
      message: err.message,
      transient: err.status === 503 || err.status === 429 || err.status >= 500,
    };
  }

  const rawMsg = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  let code = 502;
  let apiStatus = '';
  let apiMessage = rawMsg;

  // @google/genai errors often embed JSON in err.message
  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMsg.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') code = parsed.error.code;
        if (typeof parsed.error.status === 'string') apiStatus = parsed.error.status;
        if (typeof parsed.error.message === 'string') apiMessage = parsed.error.message;
      }
    } catch {
      // Keep rawMsg if not JSON
    }
  }

  if (code === 400 && /API_KEY_INVALID|API key not valid/i.test(apiMessage)) {
    return {
      status: 503,
      message: 'The configured GEMINI_API_KEY is invalid. Please update it in Settings > Secrets.',
      transient: false,
    };
  }
  if (code === 403 || apiStatus === 'PERMISSION_DENIED') {
    return {
      status: 503,
      message: 'Gemini API access was denied. Please check GEMINI_API_KEY permissions in Settings > Secrets.',
      transient: false,
    };
  }
  if (code === 404 || apiStatus === 'NOT_FOUND') {
    return {
      status: 502,
      message: 'The configured AI model is unavailable right now. Please try again shortly.',
      transient: true,
    };
  }
  if (code === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    return {
      status: 429,
      message: 'Askio AI is receiving too many requests right now. Please wait a few seconds and try again.',
      transient: true,
    };
  }
  if (code === 503 || apiStatus === 'UNAVAILABLE' || /high demand|unavailable/i.test(apiMessage)) {
    return {
      status: 503,
      message: 'Askio AI is temporarily busy due to high demand. Please try again in a moment.',
      transient: true,
    };
  }
  if (/fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|network/i.test(rawMsg)) {
    return {
      status: 503,
      message: 'Could not reach the AI service due to a temporary network issue. Please try again.',
      transient: true,
    };
  }

  return {
    status: code >= 400 && code < 600 ? code : 502,
    message: apiMessage.slice(0, 240) || 'Failed to get a response from Askio AI.',
    transient: code >= 500,
  };
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function parseJsonObject<T>(rawText: string, fallbackError: string): T {
  const cleaned = stripJsonFences(rawText);
  try {
    const parsed = JSON.parse(cleaned) as T;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Parsed JSON is not an object');
    }
    return parsed;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1)) as T;
        if (sliced && typeof sliced === 'object') {
          return sliced;
        }
      } catch {
        // Fall through
      }
    }
    throw new GeminiApiError(fallbackError, 502);
  }
}

const HYDROGEN_COOLDOWN_KEY = 'geminiHydrogenCooldownUntil';

async function getHydrogenCooldownUntil(): Promise<number> {
  try {
    const row = await dbGet<{ value: string }>('SELECT value FROM settings WHERE key = ?', HYDROGEN_COOLDOWN_KEY);
    const ts = row ? Number(row.value) : 0;
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

async function setHydrogenCooldownUntil(untilMs: number): Promise<void> {
  try {
    await dbRun(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      HYDROGEN_COOLDOWN_KEY,
      String(untilMs)
    );
  } catch {
    // Ignore settings persistence error
  }
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<string> {
  const attempts: { model: string; thinkingLevel?: ThinkingLevel; delayBeforeMs: number }[] = [];

  if (Date.now() >= (await getHydrogenCooldownUntil())) {
    attempts.push({ model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayBeforeMs: 0 });
  }
  attempts.push(
    { model: 'gemini-3.1-flash-lite', delayBeforeMs: attempts.length ? 200 : 0 },
    { model: 'gemini-3.1-flash-lite', delayBeforeMs: 800 },
    { model: 'gemini-3.1-flash-lite', delayBeforeMs: 1500 }
  );

  let lastParsedError: { status: number; message: string; transient: boolean } | null = null;

  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }

    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };
      if (attempt.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
      }

      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents,
        config,
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        lastParsedError = {
          status: 502,
          message: 'Askio AI returned an empty response. Please try again.',
          transient: true,
        };
        continue;
      }

      return rawText;
    } catch (err) {
      const rawErrStr = err instanceof Error ? err.message : String(err);
      const parsedErr = parseGeminiError(err);
      if (attempt.model === 'gemini-4-hydrogen' && parsedErr.status === 429 && /PerDay|limit:\s*20/i.test(rawErrStr)) {
        await setHydrogenCooldownUntil(Date.now() + 2 * 60 * 60 * 1000);
      }
      lastParsedError = parsedErr;
      if (!parsedErr.transient) {
        throw new GeminiApiError(parsedErr.message, parsedErr.status);
      }
    }
  }

  throw new GeminiApiError(
    lastParsedError?.message || 'Askio AI is temporarily unavailable. Please try again.',
    lastParsedError?.status || 503
  );
}

export interface AskioChatReply {
  reply: string;
  suggestTicket: boolean;
  suggestedDepartment: string | null;
}

export async function generateAskioReply(
  history: { role: 'user' | 'assistant'; content: string }[],
  userMessage: string,
  studentName: string,
  collegeName?: string
): Promise<AskioChatReply> {
  const ai = getGeminiClient();

  const transcript = history
    .slice(-12)
    .map((m) => `${m.role === 'user' ? `Student (${studentName})` : 'Askio AI'}: ${m.content}`)
    .join('\n\n');

  const prompt = transcript
    ? `Conversation so far:\n${transcript}\n\nLatest student message:\n${userMessage}`
    : `Student (${studentName}) says:\n${userMessage}`;

  const rawText = await generateWithRetry(ai, {
    contents: prompt,
    systemInstruction: buildAskioSystemInstruction(collegeName),
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        reply: {
          type: Type.STRING,
          description: 'Helpful conversational response to the student.',
        },
        suggestTicket: {
          type: Type.BOOLEAN,
          description:
            'True if the student needs staff intervention, official record checks, repairs, or unresolved help via a support ticket.',
        },
        suggestedDepartment: {
          type: Type.STRING,
          description: `Best matching department from: ${DEPARTMENT_NAMES.join(', ')}, or empty string if general.`,
        },
      },
      required: ['reply', 'suggestTicket'],
    },
  });

  const parsed = parseJsonObject<{
    reply?: unknown;
    suggestTicket?: unknown;
    suggestedDepartment?: unknown;
  }>(rawText, 'Askio AI returned an unreadable response. Please try again.');

  const replyText = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
  if (!replyText) {
    throw new GeminiApiError('Askio AI returned an empty reply. Please try again.', 502);
  }

  const dept =
    typeof parsed.suggestedDepartment === 'string' &&
    (DEPARTMENT_NAMES as readonly string[]).includes(parsed.suggestedDepartment)
      ? parsed.suggestedDepartment
      : null;

  return {
    reply: replyText,
    suggestTicket: Boolean(parsed.suggestTicket),
    suggestedDepartment: dept,
  };
}

export interface ExtractedTicketDraft {
  title: string;
  description: string;
  category: (typeof TICKET_CATEGORIES)[number];
  priority: (typeof TICKET_PRIORITIES)[number];
}

export async function extractTicketFromConversation(
  messages: { role: 'user' | 'assistant'; content: string }[]
): Promise<ExtractedTicketDraft> {
  const ai = getGeminiClient();

  const transcript = messages
    .map((m) => `${m.role === 'user' ? 'Student' : 'Askio AI'}: ${m.content}`)
    .join('\n\n');

  const rawText = await generateWithRetry(ai, {
    contents: `Extract a structured college helpdesk support ticket from this conversation:\n\n${transcript}`,
    systemInstruction: `You summarize a student's helpdesk chat into a concise, actionable support ticket.
Select category strictly from: ${TICKET_CATEGORIES.join(', ')}.
Select priority strictly from: ${TICKET_PRIORITIES.join(', ')} (use Urgent only for blocked exams, safety, or locked-out emergencies; High for broken utilities or payment discrepancies; Medium for standard requests; Low for general inquiries).
Write a clear 5-12 word title and a complete, factual description of the student's issue based only on what the student stated.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Concise ticket title (max 100 chars).' },
        description: { type: Type.STRING, description: 'Detailed description of the issue.' },
        category: { type: Type.STRING, description: `One of: ${TICKET_CATEGORIES.join(', ')}` },
        priority: { type: Type.STRING, description: `One of: ${TICKET_PRIORITIES.join(', ')}` },
      },
      required: ['title', 'description', 'category', 'priority'],
    },
  });

  const parsed = parseJsonObject<Partial<ExtractedTicketDraft>>(
    rawText,
    'Could not parse extracted ticket details. Please try again.'
  );

  const category = TICKET_CATEGORIES.includes(parsed.category as (typeof TICKET_CATEGORIES)[number])
    ? (parsed.category as (typeof TICKET_CATEGORIES)[number])
    : 'Other';
  const priority = TICKET_PRIORITIES.includes(parsed.priority as (typeof TICKET_PRIORITIES)[number])
    ? (parsed.priority as (typeof TICKET_PRIORITIES)[number])
    : 'Medium';

  return {
    title: (typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : 'Support Request from Askio AI').slice(0, 140),
    description: (typeof parsed.description === 'string' && parsed.description.trim()
      ? parsed.description.trim()
      : transcript.slice(0, 1500)
    ).slice(0, 4000),
    category,
    priority,
  };
}
