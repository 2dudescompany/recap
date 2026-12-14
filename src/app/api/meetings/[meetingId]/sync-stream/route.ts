import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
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
    .select("id, recording_url, transcript_url")
    .eq("id", meetingId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const artifacts = await fetchStreamCallArtifacts(meetingId);

  const updates: Record<string, string> = {};
  if (artifacts.recordingUrl) {
    updates.recording_url = artifacts.recordingUrl;
  }
  if (!meeting.transcript_url && artifacts.transcriptUrl) {
    updates.transcript_url = artifacts.transcriptUrl;
  }

  if (Object.keys(updates).length > 0) {
    await supabase
      .from("meetings")
      .update(updates)
      .eq("id", meetingId)
      .eq("user_id", user.id);
  }

  const finalRecordingUrl =
    artifacts.recordingUrl ?? meeting.recording_url ?? null;

  let message: string | null = null;
  if (!finalRecordingUrl) {
    message =
      artifacts.recordingMode && artifacts.recordingMode !== "auto-on"
        ? `No Stream recording exists for this past call (recording mode on Stream was "${artifacts.recordingMode}" instead of "auto-on"). New calls automatically enable recording even when your camera is off.`
        : "Stream is still processing the recording or no recording was captured. Click \"Check for Recording\" again in 15–30 seconds.";
  }

  return NextResponse.json({
    recordingUrl: finalRecordingUrl,
    transcriptUrl: meeting.transcript_url ?? artifacts.transcriptUrl ?? null,
    recordingMode: artifacts.recordingMode,
    message,
  });
}
