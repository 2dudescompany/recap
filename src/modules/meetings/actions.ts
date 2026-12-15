"use server";

import { cache } from "react";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import { getCachedUser } from "@/lib/request-cache";
import { checkSubscriptionAndLimits } from "@/lib/subscription-gating";
import { createStreamVideoCall } from "@/lib/stream-video";
import { ensureMeetingFollowUpChannel } from "@/lib/stream-chat";
import { fetchTranscriptItems } from "@/modules/meetings/utils";
import type {
  Meeting,
  MeetingParticipantProfile,
  MeetingParticipantRole,
  MeetingStatus,
  MeetingWithAgent,
  TranscriptItem,
} from "@/types/database";
import type { ActionResponse } from "@/modules/agents/actions";

const meetingSchema = z.object({
  name: z.string().trim().min(2, "Meeting title must be at least 2 characters."),
  agentId: z.string().uuid("Please select a valid AI agent."),
});

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function attachMeetingParticipants(
  supabase: ServerSupabaseClient,
  meetings: MeetingWithAgent[]
): Promise<MeetingWithAgent[]> {
  if (meetings.length === 0) return meetings;

  const meetingIds = meetings.map((m) => m.id);
  const { data: participantRows, error: participantsError } = await supabase
    .from("meeting_participants")
    .select("meeting_id, user_id, role, joined_at")
    .in("meeting_id", meetingIds)
    .order("joined_at", { ascending: true });

  const userIds = new Set<string>(meetings.map((m) => m.user_id));
  if (!participantsError && participantRows) {
    for (const row of participantRows) {
      userIds.add(row.user_id as string);
    }
  }

  const profileMap = new Map<
    string,
    { full_name: string | null; email: string | null; avatar_url: string | null }
  >();

  if (userIds.size > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email, avatar_url")
      .in("id", Array.from(userIds));

    for (const p of profiles ?? []) {
      profileMap.set(p.id, {
        full_name: p.full_name,
        email: p.email,
        avatar_url: p.avatar_url,
      });
    }
  }

  const byMeeting = new Map<string, MeetingParticipantProfile[]>();
  if (!participantsError && participantRows) {
    for (const row of participantRows) {
      const mId = row.meeting_id as string;
      const uId = row.user_id as string;
      const prof = profileMap.get(uId);
      const list = byMeeting.get(mId) ?? [];
      list.push({
        user_id: uId,
        role: (row.role === "host" ? "host" : "participant") as MeetingParticipantRole,
        joined_at: row.joined_at as string,
        full_name: prof?.full_name ?? null,
        email: prof?.email ?? null,
        avatar_url: prof?.avatar_url ?? null,
      });
      byMeeting.set(mId, list);
    }
  }

  return meetings.map((meeting) => {
    const list = [...(byMeeting.get(meeting.id) ?? [])];
    if (!list.some((p) => p.user_id === meeting.user_id)) {
      const hostProf = profileMap.get(meeting.user_id);
      list.unshift({
        user_id: meeting.user_id,
        role: "host",
        joined_at: meeting.created_at,
        full_name: hostProf?.full_name ?? null,
        email: hostProf?.email ?? null,
        avatar_url: hostProf?.avatar_url ?? null,
      });
    } else {
      list.sort((a, b) => {
        if (a.role === b.role) return a.joined_at.localeCompare(b.joined_at);
        return a.role === "host" ? -1 : 1;
      });
    }
    return {
      ...meeting,
      participants: list,
    };
  });
}

export const getMeetings = cache(async function getMeetings(): Promise<MeetingWithAgent[]> {
  const user = await getCachedUser();
  if (!user) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meetings")
    .select("*, agents!meetings_agent_id_fkey(id, name, instructions)")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return attachMeetingParticipants(
    supabase,
    (data as MeetingWithAgent[]) ?? []
  );
});

export const getMeetingById = cache(async function getMeetingById(
  meetingId: string
): Promise<MeetingWithAgent | null> {
  const user = await getCachedUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meetings")
    .select("*, agents!meetings_agent_id_fkey(id, name, instructions)")
    .eq("id", meetingId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) return null;

  const [withParticipants] = await attachMeetingParticipants(supabase, [
    data as MeetingWithAgent,
  ]);
  return withParticipants ?? null;
});

export async function createMeeting(input: {
  name: string;
  agentId: string;
}): Promise<ActionResponse<Meeting>> {
  const parsed = meetingSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.errors[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Unauthorized." };
  }

  const gate = await checkSubscriptionAndLimits(user.id, "meetings");
  if (!gate.allowed) {
    return {
      error: gate.reason,
      upgradeRequired: true,
    };
  }

  const { data: agent } = await supabase
    .from("agents")
    .select("id, name")
    .eq("id", parsed.data.agentId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!agent) {
    return { error: "Selected AI agent not found." };
  }

  const { data: meeting, error } = await supabase
    .from("meetings")
    .insert({
      user_id: user.id,
      agent_id: agent.id,
      name: parsed.data.name,
      status: "upcoming",
    })
    .select()
    .single();

  if (error || !meeting) {
    return { error: error?.message ?? "Failed to create meeting." };
  }

  if (
    process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY &&
    process.env.STREAM_VIDEO_SECRET_KEY
  ) {
    try {
      await createStreamVideoCall({
        meetingId: meeting.id,
        userId: user.id,
        agentId: agent.id,
        agentName: agent.name,
        meetingName: meeting.name,
      });
    } catch (streamError) {
      console.warn("Stream call provisioning skipped/failed:", streamError);
    }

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
    } catch (chatError) {
      console.warn("Stream chat channel provisioning skipped/failed:", chatError);
    }
  }

  revalidatePath("/meetings");
  revalidatePath("/");
  return { data: meeting as Meeting };
}

export async function updateMeetingStatus(
  meetingId: string,
  status: MeetingStatus
): Promise<ActionResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized." };

  const updates: Record<string, unknown> = { status };
  if (status === "active") {
    const { data: existing } = await supabase
      .from("meetings")
      .select("started_at")
      .eq("id", meetingId)
      .maybeSingle();
    updates.started_at = existing?.started_at ?? new Date().toISOString();
    updates.ended_at = null;
  }
  if (status === "completed" || status === "processing") {
    updates.ended_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from("meetings")
    .update(updates)
    .eq("id", meetingId);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/meetings");
  revalidatePath("/");
  return {};
}

export async function deleteMeeting(
  meetingId: string
): Promise<ActionResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized." };

  const { error } = await supabase
    .from("meetings")
    .delete()
    .eq("id", meetingId)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/meetings");
  revalidatePath("/");
  return {};
}

export async function leaveSharedMeeting(
  meetingId: string
): Promise<ActionResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized." };

  const { error } = await supabase
    .from("meeting_participants")
    .delete()
    .eq("meeting_id", meetingId)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/meetings");
  revalidatePath("/");
  return {};
}

export async function getMeetingTranscript(
  meetingId: string
): Promise<TranscriptItem[]> {
  const meeting = await getMeetingById(meetingId);
  if (!meeting?.transcript_url) return [];

  try {
    const items = await fetchTranscriptItems(meeting.transcript_url);
    if (items.length === 0) return [];

    const participantNameMap = new Map<string, string>();
    for (const p of meeting.participants ?? []) {
      const label = p.full_name || p.email || "Participant";
      participantNameMap.set(p.user_id, label);
    }

    const missingSpeakerIds = Array.from(
      new Set(
        items
          .map((item) => item.speaker_id)
          .filter(
            (id): id is string =>
              Boolean(id) &&
              id !== meeting.agent_id &&
              !participantNameMap.has(id)
          )
      )
    );

    if (missingSpeakerIds.length > 0) {
      const supabase = await createClient();
      const { data: extraProfiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", missingSpeakerIds);

      for (const p of extraProfiles ?? []) {
        participantNameMap.set(p.id, p.full_name || p.email || "Participant");
      }
    }

    return items.map((item) => {
      if (item.speaker_id === meeting.agent_id || item.speaker_role === "agent") {
        return {
          ...item,
          speaker_name: meeting.agents?.name ?? item.speaker_name ?? "AI Agent",
          speaker_role: "agent",
        };
      }
      return {
        ...item,
        speaker_name:
          participantNameMap.get(item.speaker_id) ||
          item.speaker_name ||
          "Participant",
        speaker_role: "user",
      };
    });
  } catch {
    return [];
  }
}
