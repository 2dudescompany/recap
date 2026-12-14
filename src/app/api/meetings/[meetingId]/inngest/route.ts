import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { inngest } from "@/inngest/client";
import { fetchStreamCallArtifacts } from "@/lib/stream-video";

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

  const { data: meeting, error } = await supabase
    .from("meetings")
    .select("id, transcript_url")
    .eq("id", meetingId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  let transcriptUrl = meeting.transcript_url;
  if (!transcriptUrl) {
    const artifacts = await fetchStreamCallArtifacts(meetingId);
    transcriptUrl = artifacts.transcriptUrl;
  }

  try {
    const result = await inngest.send({
      name: "meetings/processing",
      data: {
        meetingId,
        transcriptUrl: transcriptUrl ?? "",
      },
    });

    await supabase
      .from("meetings")
      .update({ status: "processing" })
      .eq("id", meetingId)
      .eq("user_id", user.id);

    return NextResponse.json({
      queued: true,
      ids: result.ids,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to send event to Inngest. Make sure `npm run inngest` is running or INNGEST_EVENT_KEY is set.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
