import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getMeetingById } from "@/modules/meetings/actions";
import { VideoCallView } from "@/modules/meetings/ui/video-call-view";

export default async function CallPage({
  params,
}: {
  params: Promise<{ meetingId: string }>;
}) {
  const { meetingId } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [meeting, { data: profile }] = await Promise.all([
    getMeetingById(meetingId),
    supabase
      .from("profiles")
      .select("full_name, email, avatar_url")
      .eq("id", user.id)
      .maybeSingle(),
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

  return (
    <VideoCallView
      meeting={meeting}
      userId={user.id}
      userName={userName}
      userAvatar={userAvatar}
    />
  );
}
