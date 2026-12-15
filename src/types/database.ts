export type SubscriptionStatus =
  | "active"
  | "authenticated"
  | "pending"
  | "halted"
  | "cancelled";

export type MeetingStatus =
  | "upcoming"
  | "active"
  | "completed"
  | "processing"
  | "cancelled";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  cashfree_order_id: string | null;
  cashfree_cf_order_id: string | null;
  plan_id: string | null;
  status: SubscriptionStatus;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
}

export interface Agent {
  id: string;
  user_id: string;
  name: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

export type MeetingParticipantRole = "host" | "participant";

export interface MeetingParticipantProfile {
  user_id: string;
  role: MeetingParticipantRole;
  joined_at: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
}

export interface Meeting {
  id: string;
  user_id: string;
  agent_id: string;
  name: string;
  status: MeetingStatus;
  invite_token?: string | null;
  started_at: string | null;
  ended_at: string | null;
  transcript_url: string | null;
  recording_url: string | null;
  summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface MeetingWithAgent extends Meeting {
  agents: Pick<Agent, "id" | "name" | "instructions"> | null;
  participants?: MeetingParticipantProfile[];
}

export interface TranscriptItem {
  speaker_id: string;
  speaker_name?: string;
  speaker_role?: "user" | "agent";
  type?: string;
  text: string;
  start_ts?: number;
  stop_ts?: number;
}

export interface QuestionnaireItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
