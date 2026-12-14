"use server";

import { cache } from "react";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import { getCachedUser } from "@/lib/request-cache";
import { checkSubscriptionAndLimits } from "@/lib/subscription-gating";
import type { Agent } from "@/types/database";

const agentSchema = z.object({
  name: z.string().trim().min(2, "Agent name must be at least 2 characters."),
  instructions: z
    .string()
    .trim()
    .min(10, "Instructions must be at least 10 characters."),
});

export interface ActionResponse<T = undefined> {
  data?: T;
  error?: string;
  upgradeRequired?: boolean;
}

export const getAgents = cache(async function getAgents(): Promise<Agent[]> {
  const user = await getCachedUser();
  if (!user) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agents")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as Agent[]) ?? [];
});

export async function createAgent(input: {
  name: string;
  instructions: string;
}): Promise<ActionResponse<Agent>> {
  const parsed = agentSchema.safeParse(input);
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

  const gate = await checkSubscriptionAndLimits(user.id, "agents");
  if (!gate.allowed) {
    return {
      error: gate.reason,
      upgradeRequired: true,
    };
  }

  const { data, error } = await supabase
    .from("agents")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      instructions: parsed.data.instructions,
    })
    .select()
    .single();

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/agents");
  revalidatePath("/");
  return { data: data as Agent };
}

export async function deleteAgent(agentId: string): Promise<ActionResponse> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized." };

  const { error } = await supabase
    .from("agents")
    .delete()
    .eq("id", agentId)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/agents");
  revalidatePath("/meetings");
  revalidatePath("/");
  return {};
}
