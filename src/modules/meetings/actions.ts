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
  MeetingStatus,
  MeetingWithAgent,
  TranscriptItem,
} from "@/types/database";
import type { ActionResponse } from "@/modules/agents/actions";

const meetingSchema = z.object({
  name: z.string().trim().min(2, "Meeting title must be at least 2 characters."),
  agentId: z.string().uuid("Please select a valid AI agent."),
});

export const getMeetings = cache(async function getMeetings(): Promise<MeetingWithAgent[]> {
  const user = await getCachedUser();
  if (!user) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meetings")
    .select("*, agents!meetings_agent_id_fkey(id, name, instructions)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as MeetingWithAgent[]) ?? [];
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
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return (data as MeetingWithAgent | null) ?? null;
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
    updates.started_at = new Date().toISOString();
  }
  if (status === "completed" || status === "processing") {
    updates.ended_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from("meetings")
    .update(updates)
    .eq("id", meetingId)
    .eq("user_id", user.id);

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

export async function getMeetingTranscript(
  meetingId: string
): Promise<TranscriptItem[]> {
  const meeting = await getMeetingById(meetingId);
  if (!meeting?.transcript_url) return [];

  try {
    const items = await fetchTranscriptItems(meeting.transcript_url);
    if (items.length === 0) return [];

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { data: profile } = user
      ? await supabase
          .from("profiles")
          .select("full_name, email")
          .eq("id", user.id)
          .maybeSingle()
      : { data: null };

    return items.map((item) => {
      if (item.speaker_id === meeting.agent_id) {
        return {
          ...item,
          speaker_name: meeting.agents?.name ?? "AI Agent",
          speaker_role: "agent",
        };
      }
      return {
        ...item,
        speaker_name: profile?.full_name || profile?.email || "You",
        speaker_role: "user",
      };
    });
  } catch {
    return [];
  }
}
