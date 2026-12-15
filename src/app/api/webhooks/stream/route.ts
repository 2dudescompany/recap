import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { getStreamVideoClient } from "@/lib/stream-video";
import { getStreamChatServerClient } from "@/lib/stream-chat";
import { generateAgentReply } from "@/lib/grok";
import { inngest } from "@/inngest/client";

interface StreamWebhookEvent {
  type: string;
  call_cid?: string;
  call?: {
    id?: string;
    custom?: {
      meetingId?: string;
    };
  };
  call_transcription?: {
    url?: string;
  };
  call_recording?: {
    url?: string;
  };
  channel_id?: string;
  message?: {
    text?: string;
    user?: {
      id?: string;
    };
  };
}

function extractMeetingId(event: StreamWebhookEvent): string | null {
  if (event.call?.custom?.meetingId) {
    return event.call.custom.meetingId;
  }
  if (event.call?.id) {
    return event.call.id;
  }
  if (event.call_cid && event.call_cid.includes(":")) {
    return event.call_cid.split(":")[1] ?? null;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing x-signature header" },
      { status: 401 }
    );
  }

  const rawBody = await request.text();
  const streamVideo = getStreamVideoClient();

  const isValid = streamVideo.verifyWebhook(rawBody, signature);
  if (!isValid) {
    return NextResponse.json(
      { error: "Invalid Stream webhook signature" },
      { status: 401 }
    );
  }

  let event: StreamWebhookEvent;
  try {
    event = JSON.parse(rawBody) as StreamWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const admin = createAdminClient();
  const meetingId = extractMeetingId(event);

  switch (event.type) {
    case "call.session_started": {
      if (!meetingId) {
        return NextResponse.json({ error: "Missing meetingId" }, { status: 400 });
      }

      const { data: meeting } = await admin
        .from("meetings")
        .select("id, status, agent_id, agents!meetings_agent_id_fkey(id, name, instructions)")
        .eq("id", meetingId)
        .maybeSingle();

      if (!meeting) {
        return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
      }

      if (meeting.status === "upcoming") {
        await admin
          .from("meetings")
          .update({
            status: "active",
            started_at: new Date().toISOString(),
          })
          .eq("id", meetingId);
      }

      const agentRecord = Array.isArray(meeting.agents)
        ? meeting.agents[0]
        : meeting.agents;

      return NextResponse.json({
        received: true,
        meetingId,
        agentReady: Boolean(agentRecord?.instructions),
      });
    }

    case "call.session_ended": {
      if (!meetingId) {
        return NextResponse.json({ error: "Missing meetingId" }, { status: 400 });
      }

      await admin
        .from("meetings")
        .update({
          status: "processing",
          ended_at: new Date().toISOString(),
        })
        .eq("id", meetingId)
        .neq("status", "completed");

      return NextResponse.json({ received: true, meetingId, status: "processing" });
    }

    case "call.transcription_ready": {
      if (!meetingId) {
        return NextResponse.json({ error: "Missing meetingId" }, { status: 400 });
      }

      const transcriptUrl = event.call_transcription?.url;
      if (!transcriptUrl) {
        return NextResponse.json(
          { error: "Missing call_transcription.url" },
          { status: 400 }
        );
      }

      await admin
        .from("meetings")
        .update({
          transcript_url: transcriptUrl,
          status: "processing",
        })
        .eq("id", meetingId);

      await inngest.send({
        name: "meetings/processing",
        data: {
          meetingId,
          transcriptUrl,
        },
      });

      return NextResponse.json({
        received: true,
        meetingId,
        enqueued: "meetings/processing",
      });
    }

    case "call.recording_ready": {
      if (!meetingId) {
        return NextResponse.json({ error: "Missing meetingId" }, { status: 400 });
      }

      const recordingUrl = event.call_recording?.url;
      if (recordingUrl) {
        await admin
          .from("meetings")
          .update({ recording_url: recordingUrl })
          .eq("id", meetingId);
      }

      return NextResponse.json({ received: true, meetingId });
    }

    case "message.new": {
      const channelId = event.channel_id;
      const text = event.message?.text?.trim();
      const senderId = event.message?.user?.id;

      if (!channelId || !text || !senderId) {
        return NextResponse.json({ received: true });
      }

      const [{ data: meeting }, { data: participantRows }] = await Promise.all([
        admin
          .from("meetings")
          .select("id, user_id, agent_id, summary, agents!meetings_agent_id_fkey(id, name, instructions)")
          .eq("id", channelId)
          .maybeSingle(),
        admin
          .from("meeting_participants")
          .select("user_id")
          .eq("meeting_id", channelId),
      ]);

      if (!meeting || senderId === meeting.agent_id) {
        return NextResponse.json({ received: true });
      }

      const agentRecord = Array.isArray(meeting.agents)
        ? meeting.agents[0]
        : meeting.agents;

      if (!agentRecord) {
        return NextResponse.json({ received: true });
      }

      const participantIds = Array.from(
        new Set([
          senderId,
          meeting.user_id as string,
          ...((participantRows ?? []).map((p) => p.user_id as string)),
        ])
      );
      const { data: profiles } =
        participantIds.length > 0
          ? await admin
              .from("profiles")
              .select("id, full_name, email")
              .in("id", participantIds)
          : { data: [] };

      const profileMap = new Map<string, string>();
      for (const p of profiles ?? []) {
        const label = p.full_name || p.email?.split("@")[0];
        if (label) profileMap.set(p.id, label);
      }
      const currentSpeakerName = profileMap.get(senderId) || "Participant";
      const participantNames = Array.from(new Set(profileMap.values()));

      const streamChat = getStreamChatServerClient();
      const channel = streamChat.channel("messaging", channelId);
      const messagesState = await channel.query({ messages: { limit: 10 } });

      const history = (messagesState.messages ?? [])
        .filter((msg) => Boolean(msg.text))
        .map((msg) => ({
          role: (msg.user?.id === agentRecord.id ? "assistant" : "user") as
            | "assistant"
            | "user",
          content: msg.text ?? "",
          speakerName:
            msg.user?.id === agentRecord.id
              ? agentRecord.name
              : msg.user?.name ||
                (msg.user?.id ? profileMap.get(msg.user.id) : undefined) ||
                "Participant",
        }));

      const reply = await generateAgentReply({
        agentName: agentRecord.name,
        instructions: agentRecord.instructions,
        userMessage: text,
        history,
        meetingSummary: meeting.summary,
        currentSpeakerName,
        participantNames,
      });

      if (reply) {
        await channel.sendMessage({
          text: reply,
          user_id: agentRecord.id,
        });
      }

      return NextResponse.json({ received: true, replied: Boolean(reply) });
    }

    default:
      return NextResponse.json({ received: true, ignored: event.type });
  }
}
