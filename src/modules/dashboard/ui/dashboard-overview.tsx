import Link from "next/link";
import { ArrowRight, Bot, Crown, Sparkles, Video } from "lucide-react";
import type { Agent, MeetingWithAgent } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/user-avatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface DashboardOverviewProps {
  userId: string;
  userName: string;
  userAvatar?: string | null;
  agents: Agent[];
  meetings: MeetingWithAgent[];
  isPro: boolean;
}

export function DashboardOverview({
  userId,
  userName,
  userAvatar,
  agents,
  meetings,
  isPro,
}: DashboardOverviewProps) {
  const ownedMeetings = meetings.filter((m) => m.user_id === userId);
  const completedCount = meetings.filter(
    (m) => m.status === "completed"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Link href="/profile" title="Manage profile avatar">
            <UserAvatar
              name={userName}
              avatarUrl={userAvatar}
              className="h-12 w-12 shadow-sm hover:opacity-90 transition-opacity"
              textClassName="text-sm"
            />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome, {userName}
            </h1>
            <p className="text-sm text-muted-foreground">
              Manage your AI personas, launch live video calls, and review
              automated AI recaps.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href="/agents">
              <Bot className="h-4 w-4" />
              Manage Agents
            </Link>
          </Button>
          <Button asChild>
            <Link href="/meetings">
              <Video className="h-4 w-4" />
              New Meeting
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Custom AI Agents</CardDescription>
            <CardTitle className="text-3xl">{agents.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {isPro
              ? `${agents.length} / 10 Pro limit`
              : `${agents.length} / 1 free limit`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Meetings</CardDescription>
            <CardTitle className="text-3xl">{meetings.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {isPro
              ? `${ownedMeetings.filter((m) => m.status === "upcoming" || m.status === "active" || m.status === "processing").length} / 30 running limit`
              : `${ownedMeetings.length} / 1 free limit`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>AI Summaries</CardDescription>
            <CardTitle className="text-3xl">{completedCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Automated recap pipeline
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Subscription Tier</CardDescription>
            <CardTitle className="text-2xl flex items-center gap-2">
              {isPro ? "Pro" : "Free"}
              <Crown className="h-5 w-5 text-emerald-600" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            <Link href="/upgrade" className="text-primary hover:underline">
              {isPro ? "Manage billing →" : "Upgrade with Cashfree →"}
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Meetings</CardTitle>
              <CardDescription>
                Jump back into a call or review AI insights.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/meetings">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {meetings.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No meetings yet. Create an agent and schedule your first video
                call.
              </p>
            ) : (
              meetings.slice(0, 4).map((meeting) => (
                <Link
                  key={meeting.id}
                  href={`/meetings/${meeting.id}`}
                  className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50 transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{meeting.name}</p>
                      {meeting.user_id !== userId && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                          Shared
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      with {meeting.agents?.name ?? "AI Agent"}
                    </p>
                  </div>
                  <Badge variant="outline" className="capitalize">
                    {meeting.status}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Your AI Agents</CardTitle>
              <CardDescription>
                Custom AI tutors, coaches, and interviewers.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/agents">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {agents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No AI agents yet. Create a tutor, coach, or mock interviewer.
              </p>
            ) : (
              agents.slice(0, 4).map((agent) => (
                <div
                  key={agent.id}
                  className="rounded-lg border p-3 space-y-1"
                >
                  <p className="text-sm font-medium">{agent.name}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {agent.instructions}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
