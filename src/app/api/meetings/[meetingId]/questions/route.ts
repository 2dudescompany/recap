import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  fetchTranscriptItems,
  parseSummaryAndQuestions,
  serializeSummaryAndQuestions,
} from "@/modules/meetings/utils";
import {
  formatTranscriptForPrompt,
  generateMeetingQuestions,
} from "@/modules/meetings/ai-processing";

export async function POST(
  _request: NextRequest,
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

  const [{ data: meeting, error }, { data: profile }] = await Promise.all([
    supabase
      .from("meetings")
      .select("*, agents!meetings_agent_id_fkey(id, name, instructions)")
      .eq("id", meetingId)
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

  const agentId = agent?.id ?? meeting.agent_id;
  const agentName = agent?.name ?? "AI Agent";
  const agentInstructions = agent?.instructions ?? "Helpful AI assistant.";
  const userName =
    profile?.full_name ||
    profile?.email ||
    user.email?.split("@")[0] ||
    "You";

  const parsedSummary = parseSummaryAndQuestions(meeting.summary);
  const transcriptItems = meeting.transcript_url
    ? await fetchTranscriptItems(meeting.transcript_url)
    : [];

  const transcriptText = formatTranscriptForPrompt(
    transcriptItems,
    userName,
    agentName,
    agentId
  );

  const sourceContent = [
    transcriptText ? `Transcript:\n${transcriptText}` : "",
    parsedSummary.summary ? `Summary:\n${parsedSummary.summary}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  if (!sourceContent.trim()) {
    return NextResponse.json(
      {
        error:
          "Complete a conversation first so questions can be generated from the session.",
      },
      { status: 400 }
    );
  }

  try {
    const questions = await generateMeetingQuestions({
      meetingName: meeting.name,
      agentName,
      agentInstructions,
      sourceContent,
      count: 5,
    });

    if (questions.length === 0) {
      return NextResponse.json(
        { error: "Unable to generate questions from this session." },
        { status: 500 }
      );
    }

    const updatedSummary = serializeSummaryAndQuestions(
      parsedSummary.summary,
      questions
    );

    const { error: updateError } = await supabase
      .from("meetings")
      .update({ summary: updatedSummary })
      .eq("id", meetingId)
      .eq("user_id", user.id);

    if (updateError) {
      return NextResponse.json(
        { error: updateError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ questions });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate questions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
