import { revalidatePath } from "next/cache";
import { timingSafeEqual } from "crypto";
import { createAdminClient } from "@/utils/supabase/admin";
import { ensureMeetingFollowUpChannel } from "@/lib/stream-chat";

function tokensMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies a shareable invite token and adds the authenticated user as a
 * participant of the meeting so it appears on both accounts' dashboards and
 * meeting lists.
 */
export async function joinMeetingByInvite(params: {
  meetingId: string;
  userId: string;
  inviteToken?: string | null;
}): Promise<{ joined: boolean; alreadyMember: boolean; error?: string }> {
  const admin = createAdminClient();

  const { data: meeting, error } = await admin
    .from("meetings")
    .select(
      "id, user_id, name, agent_id, invite_token, agents!meetings_agent_id_fkey(id, name)"
    )
    .eq("id", params.meetingId)
    .maybeSingle();

  if (error || !meeting) {
    return {
      joined: false,
      alreadyMember: false,
      error: "Meeting not found.",
    };
  }

  if (meeting.user_id === params.userId) {
    await admin
      .from("meeting_participants")
      .upsert(
        {
          meeting_id: meeting.id,
          user_id: params.userId,
          role: "host",
        },
        { onConflict: "meeting_id,user_id", ignoreDuplicates: true }
      );
    return { joined: true, alreadyMember: true };
  }

  const { data: existingParticipant } = await admin
    .from("meeting_participants")
    .select("id")
    .eq("meeting_id", meeting.id)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (existingParticipant) {
    return { joined: true, alreadyMember: true };
  }

  const providedToken = params.inviteToken?.trim() ?? "";
  const expectedToken = (meeting as { invite_token?: string | null }).invite_token?.trim() ?? "";

  if (!providedToken || !expectedToken || !tokensMatch(expectedToken, providedToken)) {
    return {
      joined: false,
      alreadyMember: false,
      error: "A valid meeting invite link is required to join this meeting.",
    };
  }

  const { error: upsertError } = await admin
    .from("meeting_participants")
    .upsert(
      [
        {
          meeting_id: meeting.id,
          user_id: meeting.user_id,
          role: "host",
        },
        {
          meeting_id: meeting.id,
          user_id: params.userId,
          role: "participant",
        },
      ],
      { onConflict: "meeting_id,user_id", ignoreDuplicates: true }
    );

  if (upsertError) {
    return {
      joined: false,
      alreadyMember: false,
      error: upsertError.message,
    };
  }

  const agent = Array.isArray(meeting.agents)
    ? meeting.agents[0]
    : meeting.agents;

  if (
    agent &&
    (process.env.NEXT_PUBLIC_STREAM_CHAT_API_KEY ||
      process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY)
  ) {
    const { data: guestProfile } = await admin
      .from("profiles")
      .select("full_name, email, avatar_url")
      .eq("id", params.userId)
      .maybeSingle();

    try {
      await ensureMeetingFollowUpChannel({
        meetingId: meeting.id,
        meetingName: meeting.name,
        userId: params.userId,
        userName:
          guestProfile?.full_name ||
          guestProfile?.email?.split("@")[0] ||
          "Guest",
        userAvatar: guestProfile?.avatar_url,
        agentId: agent.id,
        agentName: agent.name,
      });
    } catch (chatErr) {
      console.warn("Unable to add invited user to Stream Chat channel:", chatErr);
    }
  }

  revalidatePath("/meetings");
  revalidatePath(`/meetings/${meeting.id}`);
  revalidatePath("/");

  return { joined: true, alreadyMember: false };
}
