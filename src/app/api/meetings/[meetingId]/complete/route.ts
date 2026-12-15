import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import type { AgentTurnMessage } from "@/lib/grok";
import { endStreamCall, fetchStreamCallArtifacts } from "@/lib/stream-video";
import type { TranscriptItem } from "@/types/database";
import {
  encodeTranscriptDataUrl,
  fetchTranscriptItems,
  parseSummaryAndQuestions,
  serializeSummaryAndQuestions,
} from "@/modules/meetings/utils";
import {
  formatTranscriptForPrompt,
  generateMeetingQuestions,
  generateMeetingSummary,
} from "@/modules/meetings/ai-processing";

interface CompleteMeetingBody {
  turns?: Array<
    AgentTurnMessage & {
      timestampSec?: number;
      speakerId?: string;
      speakerName?: string;
    }
  >;
  regenerateSummary?: boolean;
  keepLive?: boolean;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ meetingId: string }> }
) {
  const { meetingId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: CompleteMeetingBody = {};
  try {
    body = (await request.json()) as CompleteMeetingBody;
  } catch {
    // Allow empty body when completing from Meeting Details page
  }

  const [{ data: meeting, error }, { data: profile }, { data: participantRows }] =
    await Promise.all([
      supabase
        .from("meetings")
        .select("*, agents!meetings_agent_id_fkey(id, name, instructions)")
        .eq("id", meetingId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("meeting_participants")
        .select("user_id")
        .eq("meeting_id", meetingId),
    ]);

  if (error || !meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const participantIds = Array.from(
    new Set([
      meeting.user_id as string,
      ...((participantRows ?? []).map((p) => p.user_id as string)),
    ])
  );
  const { data: participantProfiles } =
    participantIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", participantIds)
      : { data: [] };

  const agent = Array.isArray(meeting.agents)
    ? meeting.agents[0]
    : meeting.agents;

  const agentId = agent?.id ?? meeting.agent_id;
  const agentName = agent?.name ?? "AI Agent";
  const agentInstructions = agent?.instructions ?? "Helpful AI assistant.";
  const userName =
    profile?.full_name ||
    profile?.email ||
    user.email?.split("@")[0] ||
    "You";
  const allParticipantNames = (participantProfiles ?? [])
    .map((p) => p.full_name || p.email?.split("@")[0])
    .filter((name): name is string => Boolean(name));
  const summaryParticipantLabel =
    allParticipantNames.length > 0 ? allParticipantNames.join(", ") : userName;

  const incomingTurns = Array.isArray(body.turns)
    ? body.turns.filter((t) => Boolean(t.content?.trim()))
    : [];
  const hasIncomingUserTurn = incomingTurns.some((t) => t.role === "user");

  if (!body.keepLive) {
    await endStreamCall(meetingId);
  }

  const streamArtifacts = await fetchStreamCallArtifacts(meetingId);

  let transcriptItems: TranscriptItem[] = [];
  let transcriptUrl: string | null =
    meeting.transcript_url ?? streamArtifacts.transcriptUrl;
  const recordingUrl: string | null =
    streamArtifacts.recordingUrl ?? meeting.recording_url ?? null;

  const existingDbItems = meeting.transcript_url
    ? await fetchTranscriptItems(meeting.transcript_url).catch(() => [])
    : [];

  if (
    incomingTurns.length > 0 &&
    (hasIncomingUserTurn || !transcriptUrl) &&
    incomingTurns.length >= existingDbItems.length
  ) {
    transcriptItems = incomingTurns.map((turn, idx) => ({
      speaker_id:
        turn.role === "assistant"
          ? agentId
          : turn.speakerId || user.id,
      speaker_name:
        turn.role === "assistant"
          ? agentName
          : turn.speakerName || userName,
      speaker_role: turn.role === "assistant" ? "agent" : "user",
      type: "utterance",
      text: turn.content.trim(),
      start_ts: turn.timestampSec ?? idx * 10,
    }));
    transcriptUrl = encodeTranscriptDataUrl(transcriptItems);
  } else if (existingDbItems.length > 0) {
    transcriptItems = existingDbItems;
  } else if (transcriptUrl) {
    transcriptItems = await fetchTranscriptItems(transcriptUrl);
  }

  // Exiting without ending: persist recorded turns so far and keep meeting live (`active`)
  if (body.keepLive) {
    const { error: pauseError } = await supabase
      .from("meetings")
      .update({
        status: "active",
        started_at: meeting.started_at ?? new Date().toISOString(),
        ended_at: null,
        transcript_url: transcriptUrl,
        recording_url: recordingUrl,
      })
      .eq("id", meetingId);

    if (pauseError) {
      return NextResponse.json(
        { error: pauseError.message },
        { status: 500 }
      );
    }

    revalidatePath("/meetings");
    revalidatePath(`/meetings/${meetingId}`);
    revalidatePath("/", "layout");

    return NextResponse.json({
      status: "active",
      keptLive: true,
      transcriptCount: transcriptItems.length,
    });
  }

  const transcriptText = formatTranscriptForPrompt(
    transcriptItems,
    userName,
    agentName,
    agentId
  );

  const existingParsed = parseSummaryAndQuestions(meeting.summary);

  let summaryText = body.regenerateSummary ? "" : existingParsed.summary;
  if (!summaryText) {
    try {
      summaryText = await generateMeetingSummary({
        meetingName: meeting.name,
        userName: summaryParticipantLabel,
        agentName,
        agentInstructions,
        transcriptText,
      });
    } catch (err) {
      console.error("Failed to generate meeting summary:", err);
      summaryText = `### Overview\nSession "${meeting.name}" between ${summaryParticipantLabel} and ${agentName} completed.\n\n### Notes\n#### Session Summary\n${
        transcriptText
          ? `- Recorded ${transcriptItems.length} conversation turns.`
          : "- No conversation turns recorded."
      }`;
    }
  }

  let questions = existingParsed.questions;
  const questionSource =
    transcriptText ||
    summaryText ||
    `Meeting "${meeting.name}" with ${agentName} (${agentInstructions})`;

  if (questions.length === 0 && questionSource.trim()) {
    try {
      questions = await generateMeetingQuestions({
        meetingName: meeting.name,
        agentName,
        agentInstructions,
        sourceContent: questionSource,
        count: 5,
      });
    } catch (err) {
      console.error("Failed to generate questionnaire:", err);
    }
  }

  const serializedSummary = serializeSummaryAndQuestions(summaryText, questions);

  const { error: updateError } = await supabase
    .from("meetings")
    .update({
      status: "completed",
      ended_at: meeting.ended_at ?? new Date().toISOString(),
      transcript_url: transcriptUrl,
      recording_url: recordingUrl,
      summary: serializedSummary,
    })
    .eq("id", meetingId);

  if (updateError) {
    return NextResponse.json(
      { error: updateError.message },
      { status: 500 }
    );
  }

  revalidatePath("/meetings");
  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/", "layout");

  return NextResponse.json({
    status: "completed",
    summary: summaryText,
    questions,
    questionsCount: questions.length,
    transcriptCount: transcriptItems.length,
  });
}
