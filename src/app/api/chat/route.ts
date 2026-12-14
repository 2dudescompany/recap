import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { generateAgentTurn, type AgentTurnMessage } from "@/lib/grok";
import { formatTranscriptForPrompt } from "@/modules/meetings/ai-processing";
import {
  encodeTranscriptDataUrl,
  fetchTranscriptItems,
  parseSummaryAndQuestions,
} from "@/modules/meetings/utils";
import type { TranscriptItem } from "@/types/database";

interface ChatRequestBody {
  meetingId: string;
  message?: string;
  audioBase64?: string;
  audioMimeType?: string;
  history?: AgentTurnMessage[];
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: ChatRequestBody;
  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const hasText = Boolean(body.message?.trim());
  const hasAudio = Boolean(body.audioBase64 && body.audioMimeType);

  if (!body.meetingId || (!hasText && !hasAudio)) {
    return NextResponse.json(
      { error: "meetingId and either message or audio are required" },
      { status: 400 }
    );
  }

  const [{ data: meeting, error }, { data: profile }] = await Promise.all([
    supabase
      .from("meetings")
      .select(
        "id, name, summary, status, started_at, transcript_url, agents!meetings_agent_id_fkey(id, name, instructions)"
      )
      .eq("id", body.meetingId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (error || !meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const agent = Array.isArray(meeting.agents)
    ? meeting.agents[0]
    : meeting.agents;

  if (!agent) {
    return NextResponse.json(
      { error: "Associated AI agent not found" },
      { status: 404 }
    );
  }

  const userName =
    profile?.full_name ||
    profile?.email ||
    user.email?.split("@")[0] ||
    "You";

  try {
    const existingItems: TranscriptItem[] = meeting.transcript_url
      ? await fetchTranscriptItems(meeting.transcript_url).catch(() => [])
      : [];

    const { summary: cleanSummary } = parseSummaryAndQuestions(meeting.summary);
    const transcriptContext =
      existingItems.length > 0
        ? formatTranscriptForPrompt(existingItems, userName, agent.name, agent.id)
        : "";

    const combinedContext = [
      `Meeting Title: ${meeting.name}`,
      `Participants: ${userName} (User) and ${agent.name} (AI Agent)`,
      cleanSummary ? `Meeting Summary:\n${cleanSummary}` : "",
      transcriptContext ? `Call Transcript:\n${transcriptContext}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const result = await generateAgentTurn({
      agentName: agent.name,
      instructions: agent.instructions,
      userMessage: body.message?.trim(),
      audio: hasAudio
        ? {
            base64: body.audioBase64!,
            mimeType: body.audioMimeType!,
          }
        : undefined,
      history: body.history ?? [],
      meetingSummary: combinedContext || null,
    });

    const userText = (result.transcript ?? body.message ?? "").trim();
    const assistantText = result.reply.trim();

    // Persist live call exchanges incrementally so transcript_url is never lost
    if (
      (userText || assistantText) &&
      (meeting.status === "upcoming" || meeting.status === "active")
    ) {
      try {
        const baseTs = meeting.started_at
          ? Math.max(
              0,
              Math.round(
                (Date.now() - new Date(meeting.started_at).getTime()) / 1000
              )
            )
          : existingItems.length * 10;

        const nextItems: TranscriptItem[] = [...existingItems];
        if (userText) {
          nextItems.push({
            speaker_id: user.id,
            speaker_name: userName,
            speaker_role: "user",
            type: "utterance",
            text: userText,
            start_ts: baseTs,
          });
        }
        if (assistantText) {
          nextItems.push({
            speaker_id: agent.id,
            speaker_name: agent.name,
            speaker_role: "agent",
            type: "utterance",
            text: assistantText,
            start_ts: baseTs + 1,
          });
        }

        await supabase
          .from("meetings")
          .update({
            transcript_url: encodeTranscriptDataUrl(nextItems),
          })
          .eq("id", meeting.id)
          .eq("user_id", user.id);
      } catch (persistErr) {
        console.warn("Unable to persist live transcript turn:", persistErr);
      }
    }

    return NextResponse.json({
      reply: result.reply,
      transcript: result.transcript,
      agentName: agent.name,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate AI response";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
