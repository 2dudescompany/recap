import { notFound, redirect } from "next/navigation";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { getMeetingById, getMeetingTranscript } from "@/modules/meetings/actions";
import { VideoCallView } from "@/modules/meetings/ui/video-call-view";

export default async function CallPage({
  params,
}: {
  params: Promise<{ meetingId: string }>;
}) {
  const { meetingId } = await params;

  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const [meeting, initialTranscript, profile] = await Promise.all([
    getMeetingById(meetingId),
    getMeetingTranscript(meetingId),
    getCachedProfile(user.id),
  ]);

  if (!meeting) {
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
