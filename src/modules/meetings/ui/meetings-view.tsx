"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Link2,
  Loader2,
  LogOut,
  PhoneOff,
  Plus,
  Search,
  Trash2,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import type { Agent, MeetingStatus, MeetingWithAgent } from "@/types/database";
import { deleteMeeting, leaveSharedMeeting } from "@/modules/meetings/actions";
import { buildMeetingInvitePath } from "@/modules/meetings/utils";
import { formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { CreateMeetingDialog } from "@/modules/meetings/ui/create-meeting-dialog";

interface MeetingsViewProps {
  meetings: MeetingWithAgent[];
  agents: Agent[];
  isPro: boolean;
  currentUserId: string;
}

const STATUS_BADGE_MAP: Record<
  MeetingStatus,
  {
    label: string;
    className: string;
    Icon: typeof Clock;
  }
> = {
  upcoming: {
    label: "Upcoming",
    className:
      "bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400",
    Icon: Clock,
  },
  active: {
    label: "Live",
    className:
      "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
    Icon: Video,
  },
  processing: {
    label: "Processing",
    className: "bg-muted text-muted-foreground border-border",
    Icon: Loader2,
  },
  completed: {
    label: "Done",
    className:
      "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
    Icon: CheckCircle2,
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-destructive/10 text-destructive border-destructive/20",
    Icon: XCircle,
  },
};

export function MeetingsView({
  meetings,
  agents,
  isPro,
  currentUserId,
}: MeetingsViewProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [agentFilter, setAgentFilter] = useState<string>("all");

  const ownedMeetings = useMemo(
    () => meetings.filter((m) => m.user_id === currentUserId),
    [meetings, currentUserId]
  );

  const filteredMeetings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings.filter((meeting) => {
      if (q && !meeting.name.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== "all" && meeting.status !== statusFilter) {
        return false;
      }
      if (agentFilter !== "all" && meeting.agent_id !== agentFilter) {
        return false;
      }
      return true;
    });
  }, [meetings, searchQuery, statusFilter, agentFilter]);

  async function handleDelete(meetingId: string) {
    setDeletingId(meetingId);
    await deleteMeeting(meetingId);
    setDeletingId(null);
    router.refresh();
  }

  async function handleLeaveShared(meetingId: string) {
    setDeletingId(meetingId);
    await leaveSharedMeeting(meetingId);
    setDeletingId(null);
    router.refresh();
  }

  async function handleCopyInvite(meeting: MeetingWithAgent) {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}${buildMeetingInvitePath(
      meeting.id,
      meeting.invite_token
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(meeting.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === meeting.id ? null : prev));
      }, 2000);
    } catch {
      setActionError("Unable to copy invite link to clipboard.");
    }
  }

  async function handleEndMeeting(meetingId: string) {
    setEndingId(meetingId);
    setActionError(null);
    try {
      const res = await fetch(`/api/meetings/${meetingId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateSummary: false }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(json.error ?? "Unable to end meeting.");
        return;
      }
      router.refresh();
    } catch {
      setActionError("Network error while ending meeting.");
    } finally {
      setEndingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Meetings</h1>
          <p className="text-sm text-muted-foreground">
            Schedule live video calls with your AI agents and review summaries,
            transcripts, and questionnaires.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="secondary">
            {isPro
              ? `Pro Plan: ${ownedMeetings.filter((m) => m.status === "upcoming" || m.status === "active" || m.status === "processing").length} / 30 Running`
              : `Free Plan: ${ownedMeetings.length} / 1 Meeting`}
          </Badge>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            New Meeting
          </Button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-destructive/10 border border-destructive/25 px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </div>
      )}

      {meetings.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by name"
              className="pl-9 bg-card backdrop-blur-xl"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 bg-card backdrop-blur-xl">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="upcoming">Upcoming</SelectItem>
              <SelectItem value="active">Live</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="completed">Done</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>

          <Select value={agentFilter} onValueChange={setAgentFilter}>
            <SelectTrigger className="w-44 bg-card backdrop-blur-xl">
              <SelectValue placeholder="Agent" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Agents</SelectItem>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  {agent.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {meetings.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 flex flex-col items-center text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center">
              <Video className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold">No meetings scheduled</h3>
              <p className="text-sm text-muted-foreground max-w-sm">
                Schedule a real-time video call with one of your AI agents to
                generate summaries, transcripts, and questionnaires.
              </p>
            </div>
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Schedule a meeting
            </Button>
          </CardContent>
        </Card>
      ) : filteredMeetings.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No meetings match your current filters.
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-2xl border border-white/80 dark:border-white/15 bg-card backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_34px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_38px_rgba(0,0,0,0.45)] divide-y divide-border/60">
          {filteredMeetings.map((meeting) => {
            const statusInfo = STATUS_BADGE_MAP[meeting.status];
            const StatusIcon = statusInfo.Icon;
            const agentName = meeting.agents?.name ?? "AI Agent";
            const dateLabel = new Date(meeting.created_at).toLocaleDateString(
              "en-US",
              { month: "short", day: "numeric" }
            );
            const durationText = formatDuration(
              meeting.started_at,
              meeting.ended_at
            );

            return (
              <div
                key={meeting.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link
                      href={`/meetings/${meeting.id}`}
                      className="font-semibold text-sm hover:underline truncate"
                    >
                      {meeting.name}
                    </Link>
                    {meeting.user_id !== currentUserId && (
                      <Badge
                        variant="secondary"
                        className="text-[10px] px-1.5 py-0 shrink-0"
                      >
                        Shared
                      </Badge>
                    )}
                    {(meeting.participants?.length ?? 0) > 1 && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0"
                        title={`${meeting.participants?.length} participants`}
                      >
                        <Users className="h-3 w-3" />
                        {meeting.participants?.length}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-medium text-foreground/80">
                      {agentName}
                    </span>
                    <GeneratedAvatar seed={agentName} className="h-4 w-4" />
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {dateLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <Badge
                    variant="outline"
                    className={`gap-1.5 ${statusInfo.className}`}
                  >
                    <StatusIcon
                      className={`h-3 w-3 ${
                        meeting.status === "processing" ? "animate-spin" : ""
                      }`}
                    />
                    {statusInfo.label}
                  </Badge>

                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground min-w-[76px]">
                    <Clock className="h-3.5 w-3.5" />
                    {durationText === "—"
                      ? meeting.status === "upcoming"
                        ? "Scheduled"
                        : "—"
                      : durationText}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {(meeting.status === "upcoming" ||
                      meeting.status === "active") && (
                      <Button asChild size="sm">
                        <Link href={`/call/${meeting.id}`}>
                          <Video className="h-3.5 w-3.5" />
                          {meeting.status === "active"
                            ? "Rejoin Call"
                            : "Join Call"}
                        </Link>
                      </Button>
                    )}
                    {meeting.status === "active" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={endingId === meeting.id}
                        onClick={() => handleEndMeeting(meeting.id)}
                        title="Explicitly end this live meeting and generate recap"
                      >
                        {endingId === meeting.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Ending...
                          </>
                        ) : (
                          <>
                            <PhoneOff className="h-3.5 w-3.5" />
                            End Meeting
                          </>
                        )}
                      </Button>
                    )}
                    {(meeting.status === "upcoming" ||
                      meeting.status === "active") &&
                      meeting.invite_token && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyInvite(meeting)}
                          title="Copy shareable invite link for another user"
                        >
                          {copiedId === meeting.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3.5 w-3.5" />
                              Invite
                            </>
                          )}
                        </Button>
                      )}
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/meetings/${meeting.id}`}>Details</Link>
                    </Button>
                    {meeting.user_id === currentUserId ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={deletingId === meeting.id}
                        onClick={() => handleDelete(meeting.id)}
                        title="Delete meeting"
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={deletingId === meeting.id}
                        onClick={() => handleLeaveShared(meeting.id)}
                        title="Remove shared meeting from my list"
                      >
                        <LogOut className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateMeetingDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        agents={agents}
      />
    </div>
  );
}
