import { StreamChat } from "stream-chat";

let streamChatInstance: StreamChat | null = null;

export function getStreamChatServerClient(): StreamChat {
  if (!streamChatInstance) {
    const apiKey =
      process.env.NEXT_PUBLIC_STREAM_CHAT_API_KEY?.trim() ||
      process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim();
    const secretKey =
      process.env.STREAM_CHAT_SECRET_KEY?.trim() ||
      process.env.STREAM_VIDEO_SECRET_KEY?.trim();

    if (!apiKey || !secretKey) {
      throw new Error(
        "Missing Stream Chat API key or secret key environment variables"
      );
    }

    streamChatInstance = StreamChat.getInstance(apiKey, secretKey);
  }

  return streamChatInstance;
}

export function generateStreamChatToken(userId: string): string {
  const client = getStreamChatServerClient();
  return client.createToken(userId);
}

/**
 * Ensures the follow-up Q&A Stream Chat channel exists for a meeting
 * and registers both the user and the AI agent persona as channel members.
 */
export async function ensureMeetingFollowUpChannel(params: {
  meetingId: string;
  meetingName: string;
  userId: string;
  userName?: string;
  userAvatar?: string | null;
  agentId: string;
  agentName: string;
  summary?: string;
}) {
  const client = getStreamChatServerClient();

  await client.upsertUsers([
    {
      id: params.userId,
      name: params.userName || "User",
      role: "user",
      ...(params.userAvatar?.startsWith("http")
        ? { image: params.userAvatar }
        : {}),
    },
    {
      id: params.agentId,
      name: params.agentName,
      role: "admin",
    },
  ]);

  const channel = client.channel("messaging", params.meetingId, {
    created_by_id: params.userId,
    members: [params.userId, params.agentId],
  });

  await channel.create();
  await channel.addMembers([params.userId, params.agentId]).catch(() => {});

  if (params.summary) {
    await channel.sendMessage({
      text: `Meeting "${params.meetingName}" has finished processing. Ask me anything about our conversation or action items!`,
      user_id: params.agentId,
    });
  }

  return channel;
}
