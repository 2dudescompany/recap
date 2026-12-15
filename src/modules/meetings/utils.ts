import type { QuestionnaireItem, TranscriptItem } from "@/types/database";

const QUIZ_MARKER_START = "\n\n<!--MEET_AI_QUIZ:";
const QUIZ_MARKER_END = "-->";

export function parseJsonl<T>(rawText: string): T[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as T];
      } catch {
        return [];
      }
    });
}

export function encodeTranscriptDataUrl(items: TranscriptItem[]): string {
  const jsonl = items.map((item) => JSON.stringify(item)).join("\n");
  return `data:application/x-ndjson;charset=utf-8,${encodeURIComponent(jsonl)}`;
}

export async function fetchTranscriptItems(
  transcriptUrl: string
): Promise<TranscriptItem[]> {
  if (transcriptUrl.startsWith("data:")) {
    const commaIndex = transcriptUrl.indexOf(",");
    if (commaIndex === -1) return [];
    const header = transcriptUrl.slice(0, commaIndex);
    const payload = transcriptUrl.slice(commaIndex + 1);
    const rawText = header.includes(";base64")
      ? Buffer.from(payload, "base64").toString("utf8")
      : decodeURIComponent(payload);
    return rawText.trim() ? parseJsonl<TranscriptItem>(rawText) : [];
  }

  const response = await fetch(transcriptUrl);
  if (!response.ok) return [];
  const text = await response.text();
  return text.trim() ? parseJsonl<TranscriptItem>(text) : [];
}

export function serializeSummaryAndQuestions(
  summary: string,
  questions: QuestionnaireItem[]
): string {
  const cleanSummary = summary.trim();
  if (!questions || questions.length === 0) {
    return cleanSummary;
  }
  const safeJson = JSON.stringify(questions).replace(/-->/g, "--\\u003e");
  return `${cleanSummary}${QUIZ_MARKER_START}${safeJson}${QUIZ_MARKER_END}`;
}

export function parseSummaryAndQuestions(rawSummary?: string | null): {
  summary: string;
  questions: QuestionnaireItem[];
} {
  if (!rawSummary) {
    return { summary: "", questions: [] };
  }

  const startIdx = rawSummary.indexOf(QUIZ_MARKER_START);
  if (startIdx === -1) {
    return { summary: rawSummary.trim(), questions: [] };
  }

  const endIdx = rawSummary.indexOf(
    QUIZ_MARKER_END,
    startIdx + QUIZ_MARKER_START.length
  );
  const summary = rawSummary.slice(0, startIdx).trim();

  if (endIdx === -1) {
    return { summary, questions: [] };
  }

  const rawJson = rawSummary
    .slice(startIdx + QUIZ_MARKER_START.length, endIdx)
    .trim();

  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return {
        summary,
        questions: parsed as QuestionnaireItem[],
      };
    }
  } catch {
    // Ignore malformed quiz payload and still render summary cleanly
  }

  return { summary, questions: [] };
}

export function buildMeetingInvitePath(
  meetingId: string,
  inviteToken?: string | null
): string {
  if (!inviteToken) return `/call/${meetingId}`;
  return `/call/${meetingId}?invite=${encodeURIComponent(inviteToken)}`;
}
