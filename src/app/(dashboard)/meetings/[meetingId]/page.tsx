import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { fetchStreamCallArtifacts } from "@/lib/stream-video";
import {
  getMeetingById,
  getMeetingTranscript,
} from "@/modules/meetings/actions";
import { MeetingDetailView } from "@/modules/meetings/ui/meeting-detail-view";

export default async function MeetingDetailPage({
  params,
}: {
  params: Promise<{ meetingId: string }>;
}) {
  const { meetingId } = await params;

  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const supabase = await createClient();
  const [initialMeeting, initialTranscript, profile] = await Promise.all([
    getMeetingById(meetingId),
    getMeetingTranscript(meetingId),
    getCachedProfile(user.id),
  ]);

  let meeting = initialMeeting;
  let transcript = initialTranscript;

  if (!meeting) {
    notFound();
  }

  // Opportunistically pull Stream Cloud recordings/transcriptions on page load
  if (
    (meeting.status === "completed" || meeting.status === "processing") &&
    (!meeting.recording_url || !meeting.transcript_url)
  ) {
    const artifacts = await Promise.race([
      fetchStreamCallArtifacts(meetingId),
      new Promise<{ recordingUrl: null; transcriptUrl: null }>((resolve) =>
        setTimeout(() => resolve({ recordingUrl: null, transcriptUrl: null }), 500)
      ),
    ]);

    const updates: Record<string, string> = {};
    if (!meeting.recording_url && artifacts.recordingUrl) {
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

      meeting = {
        ...meeting,
        recording_url: updates.recording_url ?? meeting.recording_url,
        transcript_url: updates.transcript_url ?? meeting.transcript_url,
      };
      if (updates.transcript_url) {
        transcript = await getMeetingTranscript(meetingId);
      }
    }
  }

  const userName =
    profile?.full_name ||
    profile?.email ||
    user.email?.split("@")[0] ||
    "User";
  const userAvatar = profile
    ? (profile.avatar_url ?? null)
    : (user.user_metadata?.avatar_url as string | undefined) ||
      (user.user_metadata?.picture as string | undefined) ||
      null;

  return (
    <MeetingDetailView
      meeting={meeting}
      transcript={transcript}
      userId={user.id}
      userName={userName}
      userAvatar={userAvatar}
    />
  );
}
