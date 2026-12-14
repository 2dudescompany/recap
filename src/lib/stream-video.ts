import { StreamClient } from "@stream-io/node-sdk";

let streamVideoClient: StreamClient | null = null;

export function getStreamVideoClient(): StreamClient {
  if (!streamVideoClient) {
    const apiKey = process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY;
    const secretKey = process.env.STREAM_VIDEO_SECRET_KEY;

    if (!apiKey || !secretKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_STREAM_VIDEO_API_KEY or STREAM_VIDEO_SECRET_KEY"
      );
    }

    streamVideoClient = new StreamClient(apiKey, secretKey, {
      timeout: 5000,
    });
  }

  return streamVideoClient;
}

/**
 * Creates/upserts a Stream Video call configured for automatic transcription and recording.
 */
export async function createStreamVideoCall(params: {
  meetingId: string;
  userId: string;
  agentId: string;
  agentName: string;
  meetingName: string;
}) {
  const client = getStreamVideoClient();

  await client.upsertUsers([
    {
      id: params.agentId,
      name: params.agentName,
      role: "user",
      custom: { type: "ai-agent" },
    },
  ]);

  const call = client.video.call("default", params.meetingId);
  const baseData = {
    created_by_id: params.userId,
    custom: {
      meetingId: params.meetingId,
      meetingName: params.meetingName,
      agentId: params.agentId,
      agentName: params.agentName,
    },
  };

  try {
    await call.getOrCreate({
      data: {
        ...baseData,
        settings_override: {
          transcription: {
            mode: "auto-on",
            closed_caption_mode: "auto-on",
            language: "en",
          },
          recording: {
            mode: "auto-on",
            quality: "1080p",
          },
        },
      },
    });
  } catch {
    try {
      await call.getOrCreate({
        data: {
          ...baseData,
          settings_override: {
            recording: {
              mode: "auto-on",
            },
          },
        },
      });
    } catch {
      // Fallback without recording/transcription overrides if not enabled on plan
      await call.getOrCreate({ data: baseData });
    }
  }

  return call;
}

export function generateStreamVideoToken(userId: string): string {
  const client = getStreamVideoClient();
  const expirationTime = Math.floor(Date.now() / 1000) + 60 * 60; // 1 hour
  const issuedAt = Math.floor(Date.now() / 1000) - 60;
  return client.generateUserToken({
    user_id: userId,
    exp: expirationTime,
    iat: issuedAt,
  });
}

/**
 * Fetches any Stream Cloud recordings or transcriptions generated for a call
 * directly via Stream's Video API (works locally without webhooks).
 */
export async function fetchStreamCallArtifacts(meetingId: string): Promise<{
  recordingUrl: string | null;
  transcriptUrl: string | null;
}> {
  if (
    !process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim() ||
    !process.env.STREAM_VIDEO_SECRET_KEY?.trim()
  ) {
    return { recordingUrl: null, transcriptUrl: null };
  }

  try {
    const client = getStreamVideoClient();
    const call = client.video.call("default", meetingId);

    const [recordingsRes, transcriptionsRes] = await Promise.allSettled([
      call.listRecordings(),
      call.listTranscriptions(),
    ]);

    const recordings =
      recordingsRes.status === "fulfilled"
        ? recordingsRes.value.recordings ?? []
        : [];
    const transcriptions =
      transcriptionsRes.status === "fulfilled"
        ? transcriptionsRes.value.transcriptions ?? []
        : [];

    const latestRecording = recordings[recordings.length - 1];
    const latestTranscription = transcriptions[transcriptions.length - 1];

    return {
      recordingUrl: latestRecording?.url ?? null,
      transcriptUrl: latestTranscription?.url ?? null,
    };
  } catch {
    return { recordingUrl: null, transcriptUrl: null };
  }
}
