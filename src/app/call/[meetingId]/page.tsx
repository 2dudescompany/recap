import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { getMeetingById, getMeetingTranscript } from "@/modules/meetings/actions";
import { joinMeetingByInvite } from "@/modules/meetings/invite";
import { VideoCallView } from "@/modules/meetings/ui/video-call-view";

export default async function CallPage({
  params,
  searchParams,
}: {
  params: Promise<{ meetingId: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const [{ meetingId }, { invite }] = await Promise.all([
    params,
    searchParams,
  ]);

  const user = await getCachedUser();

  if (!user) {
    const nextTarget = invite
      ? `/call/${meetingId}?invite=${encodeURIComponent(invite)}`
      : `/call/${meetingId}`;
    redirect(`/login?next=${encodeURIComponent(nextTarget)}`);
  }

  let inviteError: string | null = null;
  if (invite) {
    const joinResult = await joinMeetingByInvite({
      meetingId,
      userId: user.id,
      inviteToken: invite,
    });
    if (!joinResult.joined && joinResult.error) {
      inviteError = joinResult.error;
    }
  }

  const [meeting, initialTranscript, profile] = await Promise.all([
    getMeetingById(meetingId),
    getMeetingTranscript(meetingId),
    getCachedProfile(user.id),
  ]);

  if (!meeting) {
    if (inviteError) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4">
            <h1 className="text-lg font-semibold">Unable to join meeting</h1>
            <p className="text-sm text-slate-400">{inviteError}</p>
            <Link
              href="/meetings"
              className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 transition-colors"
            >
              Go to My Meetings
            </Link>
          </div>
        </div>
      );
    }
    notFound();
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

  const initialTurns = initialTranscript
    .filter((item) => Boolean(item.text?.trim()))
    .map((item) => ({
      role: (item.speaker_role === "agent" ? "assistant" : "user") as
        | "assistant"
        | "user",
      content: item.text,
      timestampSec: item.start_ts,
      speakerId: item.speaker_id,
      speakerName: item.speaker_name,
    }));

  return (
    <VideoCallView
      meeting={meeting}
      userId={user.id}
      userName={userName}
      userAvatar={userAvatar}
      initialTurns={initialTurns}
    />
  );
}
