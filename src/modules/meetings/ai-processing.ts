import { generateChatCompletion } from "@/lib/grok";
import type { QuestionnaireItem, TranscriptItem } from "@/types/database";

const SUMMARY_SYSTEM_PROMPT = `
You are an expert summarizer for Recap AI. You write readable, concise, structured markdown content summarizing the conversation between the participant(s) and the AI agent.

Use the following structure and exact section headings:

### Overview
Write one cohesive narrative paragraph summarizing what the participants (refer to them by name) discussed, the core advice or concepts covered, and the overarching theme of the session.

### Notes
Break down the conversation into thematic sections with timestamp ranges derived from the transcript (e.g., #### Topic Title (00:00 - 01:00)).
Under each topic heading, include 2-4 concise bullet points (- ) capturing the key insights, examples, and takeaways discussed.
`.trim();

function sanitizeQuestions(raw: unknown): QuestionnaireItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: QuestionnaireItem[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item.question !== "string" || !Array.isArray(item.options)) {
      continue;
    }
    const options = item.options
      .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
      .slice(0, 4);
    if (options.length < 2) continue;

    const rawIndex =
      typeof item.correctIndex === "number" ? Math.floor(item.correctIndex) : 0;
    const correctIndex =
      rawIndex >= 0 && rawIndex < options.length ? rawIndex : 0;

    valid.push({
      id: typeof item.id === "string" && item.id ? item.id : `q-${i + 1}`,
      question: item.question.trim(),
      options,
      correctIndex,
      explanation:
        typeof item.explanation === "string" && item.explanation.trim()
          ? item.explanation.trim()
          : `The correct answer is "${options[correctIndex]}".`,
    });
  }

  return valid;
}

export function formatTranscriptForPrompt(
  items: TranscriptItem[],
  userName: string,
  agentName: string,
  agentId: string
): string {
  return items
    .map((item) => {
      const speaker =
        item.speaker_name ||
        (item.speaker_id === agentId ? agentName : userName);
      const ts =
        typeof item.start_ts === "number"
          ? `[${String(Math.floor(item.start_ts / 60)).padStart(2, "0")}:${String(
              Math.floor(item.start_ts % 60)
            ).padStart(2, "0")}] `
          : "";
      return `${ts}${speaker}: ${item.text}`;
    })
    .join("\n");
}

export async function generateMeetingSummary(params: {
  meetingName: string;
  userName?: string;
  agentName: string;
  agentInstructions: string;
  transcriptText: string;
}): Promise<string> {
  const participantLabel = params.userName || "the user";
  if (!params.transcriptText.trim()) {
    return `### Overview\nSession "${params.meetingName}" between ${participantLabel} and ${params.agentName} concluded without recorded spoken or typed turns.\n\n### Notes\n#### Session Preparation (00:00 - 00:00)\n- Agent persona: ${params.agentName}\n- Instructions: ${params.agentInstructions}\n- Start a call and speak or send a message to generate detailed timestamped notes.`;
  }

  const userPrompt = [
    `Meeting Title: ${params.meetingName}`,
    `Participants: ${participantLabel} (User) and ${params.agentName} (AI Agent)`,
    `AI Agent Instructions: ${params.agentInstructions}`,
    `Timestamped Transcript:\n${params.transcriptText}`,
  ].join("\n\n");

  return generateChatCompletion({
    systemPrompt: SUMMARY_SYSTEM_PROMPT,
    userMessage: userPrompt,
    temperature: 0.3,
  });
}

export async function generateMeetingQuestions(params: {
  meetingName: string;
  agentName: string;
  agentInstructions: string;
  sourceContent: string;
  count?: number;
}): Promise<QuestionnaireItem[]> {
  const count = params.count ?? 5;

  const systemPrompt = `
You are an assessment designer for Recap AI. Create ${count} clear multiple-choice review questions based on the provided meeting/learning session so the user can test their understanding.

Respond ONLY with a valid JSON array (no markdown fences) where each item has:
- "id": string (e.g. "q-1")
- "question": string
- "options": array of 4 concise answer strings
- "correctIndex": integer 0..3
- "explanation": concise explanation referencing what was discussed in the session
`.trim();

  const userPrompt = [
    `Session: ${params.meetingName}`,
    `AI Persona: ${params.agentName} (${params.agentInstructions})`,
    `Content:\n${params.sourceContent}`,
  ].join("\n\n");

  const raw = await generateChatCompletion({
    systemPrompt,
    userMessage: userPrompt,
    temperature: 0.4,
  });

  const stripped = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(stripped);
    return sanitizeQuestions(parsed);
  } catch {
    const arrayMatch = stripped.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      try {
        return sanitizeQuestions(JSON.parse(arrayMatch[0]));
      } catch {
        return [];
      }
    }
    return [];
  }
}
