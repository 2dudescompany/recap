import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  ensureStreamCallAutoRecording,
  generateStreamVideoToken,
} from "@/lib/stream-video";
import {
  ensureMeetingFollowUpChannel,
  generateStreamChatToken,
} from "@/lib/stream-chat";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let meetingId: string | undefined;
  try {
    const body = (await request.json()) as { meetingId?: string };
    meetingId = body?.meetingId;
  } catch {
    // Empty body is valid when only requesting tokens
  }

  try {
    if (meetingId) {
      const { data: meeting } = await supabase
        .from("meetings")
        .select("id, name, agent_id, agents!meetings_agent_id_fkey(id, name)")
        .eq("id", meetingId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (meeting) {
        await ensureStreamCallAutoRecording(meeting.id);

        const agent = Array.isArray(meeting.agents)
          ? meeting.agents[0]
          : meeting.agents;

        if (agent) {
          try {
            await ensureMeetingFollowUpChannel({
              meetingId: meeting.id,
              meetingName: meeting.name,
              userId: user.id,
              userName:
                user.user_metadata?.full_name ??
                user.user_metadata?.name ??
                user.email?.split("@")[0] ??
                "User",
              agentId: agent.id,
              agentName: agent.name,
            });
          } catch (channelErr) {
            console.warn("Unable to ensure Stream Chat channel:", channelErr);
          }
        }
      }
    }

    const videoToken = generateStreamVideoToken(user.id);
    const chatToken = generateStreamChatToken(user.id);

    return NextResponse.json({
      userId: user.id,
      videoToken,
      chatToken,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate Stream tokens";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
