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
      timeout: 10000,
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
            audio_only: false,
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
              quality: "1080p",
              audio_only: false,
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
        // Fallback without overrides only if plan rejects overrides
        await call.getOrCreate({ data: baseData });
      }
    }
  }

  return call;
}

/**
 * Ensures recording mode is `auto-on` before joining a call (prevents fallback
 * `mode: "available"` sessions from skipping recording, even with camera off).
 */
export async function ensureStreamCallAutoRecording(meetingId: string) {
  if (
    !process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim() ||
    !process.env.STREAM_VIDEO_SECRET_KEY?.trim()
  ) {
    return;
  }

  try {
    const client = getStreamVideoClient();
    const call = client.video.call("default", meetingId);
    await call.update({
      settings_override: {
        recording: {
          mode: "auto-on",
          quality: "1080p",
          audio_only: false,
        },
      },
    });
  } catch {
    // Best-effort safeguard before client join
  }
}

/**
 * Ends an active Stream Video session from the server so recordings finalize
 * even when ended outside the call screen.
 */
export async function endStreamCall(meetingId: string) {
  if (
    !process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim() ||
    !process.env.STREAM_VIDEO_SECRET_KEY?.trim()
  ) {
    return;
  }

  try {
    const client = getStreamVideoClient();
    const call = client.video.call("default", meetingId);
    await call.stopRecording().catch(() => {});
    await call.end().catch(() => {});
  } catch {
    // Call may already be ended
  }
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
  recordingMode: string | null;
}> {
  if (
    !process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim() ||
    !process.env.STREAM_VIDEO_SECRET_KEY?.trim()
  ) {
    return { recordingUrl: null, transcriptUrl: null, recordingMode: null };
  }

  try {
    const client = getStreamVideoClient();
    const call = client.video.call("default", meetingId);

    const [recordingsRes, transcriptionsRes, callRes] = await Promise.allSettled([
      call.listRecordings(),
      call.listTranscriptions(),
      call.get(),
    ]);

    const recordings =
      recordingsRes.status === "fulfilled"
        ? [...(recordingsRes.value.recordings ?? [])].sort((a, b) =>
            String(a.end_time ?? a.start_time ?? "").localeCompare(
              String(b.end_time ?? b.start_time ?? "")
            )
          )
        : [];
    const transcriptions =
      transcriptionsRes.status === "fulfilled"
        ? transcriptionsRes.value.transcriptions ?? []
        : [];

    const recordingMode =
      callRes.status === "fulfilled"
        ? (callRes.value.call?.settings?.recording?.mode ?? null)
        : null;

    const latestRecording = recordings[recordings.length - 1];
    const latestTranscription = transcriptions[transcriptions.length - 1];

    return {
      recordingUrl: latestRecording?.url ?? null,
      transcriptUrl: latestTranscription?.url ?? null,
      recordingMode,
    };
  } catch {
    return { recordingUrl: null, transcriptUrl: null, recordingMode: null };
  }
}
