"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Link2,
  Loader2,
  MessageSquare,
  PhoneOff,
  RefreshCw,
  Search,
  Sparkles,
  Video,
  XCircle,
} from "lucide-react";
import type {
  MeetingWithAgent,
  QuestionnaireItem,
  TranscriptItem,
} from "@/types/database";
import { formatDuration } from "@/lib/utils";
import {
  buildMeetingInvitePath,
  parseSummaryAndQuestions,
} from "@/modules/meetings/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { UserAvatar } from "@/components/user-avatar";
import { MeetingChat } from "@/modules/meetings/ui/meeting-chat";

interface MeetingDetailViewProps {
  meeting: MeetingWithAgent;
  transcript: TranscriptItem[];
  userId: string;
  userName: string;
  userAvatar?: string | null;
}

function formatInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function SummaryMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (keyPrefix: number) => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul
        key={`ul-${keyPrefix}`}
        className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground leading-relaxed"
      >
        {bulletBuffer.map((item, idx) => (
          <li key={idx}>{formatInlineBold(item)}</li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(idx);
      return;
    }

    if (line.startsWith("#### ")) {
      flushBullets(idx);
      blocks.push(
        <h4 key={`h4-${idx}`} className="text-sm font-semibold text-foreground pt-3 pb-1">
          {line.slice(5)}
        </h4>
      );
      return;
    }

    if (line.startsWith("### ") || line.startsWith("## ")) {
      flushBullets(idx);
      const title = line.replace(/^#{2,3}\s+/, "");
      blocks.push(
        <h3 key={`h3-${idx}`} className="text-lg font-semibold text-foreground pt-4 pb-1">
          {title}
        </h3>
      );
      return;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      bulletBuffer.push(line.slice(2));
      return;
    }

    flushBullets(idx);
    blocks.push(
      <p key={`p-${idx}`} className="text-sm text-muted-foreground leading-relaxed">
        {formatInlineBold(line)}
      </p>
    );
  });

  flushBullets(lines.length);
  return <div className="space-y-2">{blocks}</div>;
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return <>{text}</>;

  const escaped = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  const lowerQuery = cleanQuery.toLowerCase();

  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === lowerQuery ? (
          <mark
            key={idx}
            className="rounded bg-amber-200/80 dark:bg-amber-500/30 px-0.5 text-foreground"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

export function MeetingDetailView({
  meeting,
  transcript,
  userId,
  userName,
  userAvatar,
}: MeetingDetailViewProps) {
  const router = useRouter();
  const agentName = meeting.agents?.name ?? "AI Agent";

  const { summary: cleanSummary, questions: initialQuestions } =
    parseSummaryAndQuestions(meeting.summary);

  const [questions, setQuestions] =
    useState<QuestionnaireItem[]>(initialQuestions);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
    {}
  );
  const [submittedQuiz, setSubmittedQuiz] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [processingSummary, setProcessingSummary] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(
    meeting.recording_url
  );
  const [checkingRecording, setCheckingRecording] = useState(false);
  const [recordingMessage, setRecordingMessage] = useState<string | null>(null);
  const [queueingInngest, setQueueingInngest] = useState(false);
  const [inngestNotice, setInngestNotice] = useState<string | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);

  const humanParticipants = useMemo(() => {
    if (meeting.participants && meeting.participants.length > 0) {
      return meeting.participants;
    }
    return [
      {
        user_id: userId,
        role: "host" as const,
        joined_at: meeting.created_at,
        full_name: userName,
        email: null,
        avatar_url: userAvatar ?? null,
      },
    ];
  }, [meeting.created_at, meeting.participants, userAvatar, userId, userName]);

  const participantAvatarMap = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const p of humanParticipants) {
      map.set(p.user_id, p.avatar_url ?? null);
    }
    if (!map.has(userId)) {
      map.set(userId, userAvatar ?? null);
    }
    return map;
  }, [humanParticipants, userAvatar, userId]);

  async function handleCopyInvite() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}${buildMeetingInvitePath(
      meeting.id,
      meeting.invite_token
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      setInngestNotice("Unable to copy invite link to clipboard.");
    }
  }

  useEffect(() => {
    setRecordingUrl(meeting.recording_url);
  }, [meeting.recording_url]);

  useEffect(() => {
    setQuestions(parseSummaryAndQuestions(meeting.summary).questions);
  }, [meeting.summary]);

  const filteredTranscript = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return transcript;
    return transcript.filter(
      (item) =>
        item.text.toLowerCase().includes(q) ||
        (item.speaker_name ?? "").toLowerCase().includes(q)
    );
  }, [transcript, transcriptQuery]);

  async function handleRunInngest() {
    setQueueingInngest(true);
    setInngestNotice(null);
    try {
      const res = await fetch(`/api/meetings/${meeting.id}/inngest`, {
        method: "POST",
      });
      const json = (await res.json()) as { queued?: boolean; error?: string };
      if (!res.ok) {
        setInngestNotice(json.error ?? "Failed to queue background recap job.");
        return;
      }
      setInngestNotice(
        "Background recap job queued! Refresh shortly to view updated notes."
      );
      router.refresh();
    } catch {
      setInngestNotice(
        "Could not reach the background worker. Make sure `npm run inngest` is running."
      );
    } finally {
      setQueueingInngest(false);
    }
  }

  async function handleCheckRecording() {
    setCheckingRecording(true);
    setRecordingMessage(null);
    try {
      const res = await fetch(`/api/meetings/${meeting.id}/sync-stream`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        recordingUrl?: string | null;
        transcriptUrl?: string | null;
        message?: string | null;
      };
      if (json.recordingUrl || json.transcriptUrl) {
        if (json.recordingUrl) {
          setRecordingUrl(json.recordingUrl);
        }
        router.refresh();
      } else {
        setRecordingMessage(
          json.message ??
            "No Stream Cloud recording found yet. Click \"Check for Recording\" again shortly if the call just ended."
        );
      }
    } catch {
      setRecordingMessage("Unable to check Stream recordings right now.");
    } finally {
      setCheckingRecording(false);
    }
  }

  const answeredCount = questions.filter(
    (q) => typeof selectedAnswers[q.id] === "number"
  ).length;
  const correctCount = questions.filter(
    (q) => selectedAnswers[q.id] === q.correctIndex
  ).length;

  async function handleGenerateQuestions() {
    setGeneratingQuiz(true);
    setQuizError(null);
    try {
      const res = await fetch(`/api/meetings/${meeting.id}/questions`, {
        method: "POST",
      });
      const json = (await res.json()) as {
        questions?: QuestionnaireItem[];
        error?: string;
      };
      if (!res.ok) {
        setQuizError(json.error ?? "Unable to generate questions.");
        return;
      }
      if (json.questions) {
        setQuestions(json.questions);
        setSelectedAnswers({});
        setSubmittedQuiz(false);
        router.refresh();
      }
    } catch {
      setQuizError("Network error generating questionnaire.");
    } finally {
      setGeneratingQuiz(false);
    }
  }

  async function handleCompleteNow(regenerateSummary = false) {
    setProcessingSummary(true);
    setInngestNotice(null);
    try {
      const res = await fetch(`/api/meetings/${meeting.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateSummary }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        questions?: QuestionnaireItem[];
        error?: string;
      };
      if (!res.ok) {
        setInngestNotice(json.error ?? "Unable to complete meeting.");
        return;
      }
      if (json.questions) {
        setQuestions(json.questions);
      }
      router.refresh();
    } catch {
      setInngestNotice("Network error while completing meeting.");
    } finally {
      setProcessingSummary(false);
    }
  }

  const formattedDate = new Date(
    meeting.started_at ?? meeting.created_at
  ).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const durationLabel = formatDuration(meeting.started_at, meeting.ended_at);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/meetings"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            My Meetings
          </Link>
          <div className="flex items-center gap-3">
            <GeneratedAvatar seed={agentName} className="h-10 w-10" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {meeting.name}
                </h1>
                <Badge
                  variant={meeting.status === "completed" ? "default" : "outline"}
                  className={
                    meeting.status === "completed"
                      ? "bg-emerald-600 text-white hover:bg-emerald-600"
                      : "capitalize"
                  }
                >
                  {meeting.status === "completed" ? "Done" : meeting.status}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground pt-0.5">
                <span>
                  Agent: {agentName} • Duration: {durationLabel}
                </span>
                <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full border bg-muted/40 px-2 py-0.5">
                  {humanParticipants.map((participant, idx) => {
                    const label =
                      participant.full_name ||
                      participant.email?.split("@")[0] ||
                      "Participant";
                    return (
                      <span
                        key={participant.user_id}
                        className="inline-flex items-center gap-1"
                      >
                        {idx > 0 && <span className="text-muted-foreground">+</span>}
                        <UserAvatar
                          name={label}
                          avatarUrl={participant.avatar_url}
                          className="h-4 w-4"
                          textClassName="text-[8px]"
                        />
                        <span className="text-foreground/85">{label}</span>
                      </span>
                    );
                  })}
                  <span>+</span>
                  <GeneratedAvatar seed={agentName} className="h-4 w-4" />
                  <span className="text-foreground/85">{agentName}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(meeting.status === "processing" || meeting.status === "active") && (
            <Button
              variant={meeting.status === "active" ? "destructive" : "outline"}
              disabled={processingSummary}
              onClick={() => handleCompleteNow(false)}
            >
              {processingSummary ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {meeting.status === "active" ? "Ending..." : "Completing..."}
                </>
              ) : meeting.status === "active" ? (
                <>
                  <PhoneOff className="h-4 w-4" />
                  End Meeting &amp; Summarize
                </>
              ) : (
                "Complete & Summarize"
              )}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={queueingInngest}
            onClick={handleRunInngest}
            title="Re-run automated background recap pipeline"
          >
            {queueingInngest ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Queueing...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Regenerate Recap
              </>
            )}
          </Button>
          {(meeting.status === "upcoming" || meeting.status === "active") && (
            <>
              {meeting.invite_token && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyInvite}
                  title="Copy invite link so another user can join this meeting"
                >
                  {inviteCopied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      Invite Copied
                    </>
                  ) : (
                    <>
                      <Link2 className="h-4 w-4" />
                      Copy Invite Link
                    </>
                  )}
                </Button>
              )}
              <Button asChild>
                <Link href={`/call/${meeting.id}`}>
                  <Video className="h-4 w-4" />
                  {meeting.status === "active"
                    ? "Rejoin Live Call"
                    : "Join Video Call"}
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>

      {meeting.status === "active" && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3">
          <span>
            This meeting is currently <strong>Live</strong>. You can rejoin the
            call or click <strong>End Meeting &amp; Summarize</strong> whenever
            you are ready to finish.
          </span>
        </div>
      )}

      {inngestNotice && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {inngestNotice}
        </div>
      )}

      <Tabs defaultValue="summary">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="summary">
            <Sparkles className="h-3.5 w-3.5 mr-1.5" />
            Summary
          </TabsTrigger>
          <TabsTrigger value="questionnaire">
            <ClipboardCheck className="h-3.5 w-3.5 mr-1.5" />
            Questionnaire
            {questions.length > 0 && (
              <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                {questions.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="transcript">
            <FileText className="h-3.5 w-3.5 mr-1.5" />
            Transcript
          </TabsTrigger>
          <TabsTrigger value="recording">
            <Video className="h-3.5 w-3.5 mr-1.5" />
            Recording
          </TabsTrigger>
          <TabsTrigger value="chat">
            <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
            Ask AI
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="summary"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <Card>
            <CardHeader className="space-y-3 pb-4 border-b">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm">
                  <GeneratedAvatar seed={agentName} className="h-6 w-6" />
                  <span className="font-medium underline underline-offset-4 decoration-border">
                    {agentName}
                  </span>
                  <span className="text-muted-foreground">{formattedDate}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={processingSummary}
                  onClick={() => handleCompleteNow(true)}
                >
                  {processingSummary ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Generating...
                    </>
                  ) : cleanSummary ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate Summary
                    </>
                  ) : (
                    "Mark Done & Generate Details"
                  )}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <Sparkles className="h-4 w-4 text-primary" />
                  General summary
                </div>
                <Badge variant="outline" className="gap-1 font-normal">
                  <Clock className="h-3 w-3 text-primary" />
                  {durationLabel === "—" ? "Completed" : durationLabel}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-5">
              {cleanSummary ? (
                <SummaryMarkdown content={cleanSummary} />
              ) : meeting.status === "processing" || meeting.status === "active" ? (
                <p className="text-sm text-muted-foreground">
                  This call has started but hasn&apos;t been finalized yet. Click{" "}
                  <strong>Mark Done &amp; Generate Details</strong> above to
                  complete the meeting and generate its summary, transcript, and
                  questionnaire.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Complete a video call and click &ldquo;End &amp; Summarize&rdquo;
                  (or click <strong>Mark Done &amp; Generate Details</strong>{" "}
                  above) to generate an automated summary, transcript, and
                  practice questionnaire.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="questionnaire"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  Practice Questionnaire
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Test your understanding of key concepts covered with{" "}
                  {agentName}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {submittedQuiz && questions.length > 0 && (
                  <Badge variant="default">
                    Score: {correctCount} / {questions.length}
                  </Badge>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingQuiz}
                  onClick={handleGenerateQuestions}
                >
                  {generatingQuiz ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      {questions.length > 0
                        ? "Regenerate Questions"
                        : "Generate Questions"}
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {quizError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-sm text-destructive">
                  {quizError}
                </div>
              )}

              {questions.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    No assessment questions yet. Have a conversation in the
                    video call and end it, or click &ldquo;Generate
                    Questions&rdquo; to create review questions from this
                    meeting.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={generatingQuiz}
                    onClick={handleGenerateQuestions}
                  >
                    {generatingQuiz ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      "Generate Questions Now"
                    )}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    {questions.map((q, qIdx) => {
                      const chosen = selectedAnswers[q.id];
                      return (
                        <div
                          key={q.id}
                          className="rounded-lg border p-4 space-y-3"
                        >
                          <p className="text-sm font-medium">
                            {qIdx + 1}. {q.question}
                          </p>
                          <div className="grid gap-2">
                            {q.options.map((option, optIdx) => {
                              const isSelected = chosen === optIdx;
                              const isCorrect = optIdx === q.correctIndex;

                              let optionStyle =
                                "border-border hover:bg-muted/60";
                              if (submittedQuiz) {
                                if (isCorrect) {
                                  optionStyle =
                                    "border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300";
                                } else if (isSelected && !isCorrect) {
                                  optionStyle =
                                    "border-destructive bg-destructive/10 text-destructive";
                                }
                              } else if (isSelected) {
                                optionStyle =
                                  "border-primary bg-primary/10 text-foreground";
                              }

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={submittedQuiz}
                                  onClick={() =>
                                    setSelectedAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: optIdx,
                                    }))
                                  }
                                  className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${optionStyle}`}
                                >
                                  <span>{option}</span>
                                  {submittedQuiz && isCorrect && (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                  )}
                                  {submittedQuiz &&
                                    isSelected &&
                                    !isCorrect && (
                                      <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                                    )}
                                </button>
                              );
                            })}
                          </div>

                          {submittedQuiz && q.explanation && (
                            <p className="text-xs text-muted-foreground bg-muted/40 rounded-md px-3 py-2">
                              <span className="font-medium text-foreground">
                                Explanation:{" "}
                              </span>
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-muted-foreground">
                      {answeredCount} of {questions.length} answered
                    </span>
                    {submittedQuiz ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSelectedAnswers({});
                          setSubmittedQuiz(false);
                        }}
                      >
                        Retake Quiz
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={answeredCount === 0}
                        onClick={() => setSubmittedQuiz(true)}
                      >
                        Check Answers
                      </Button>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="transcript"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <Card>
            <CardHeader className="space-y-3">
              <div className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base">Transcript</CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={checkingRecording}
                  onClick={handleCheckRecording}
                >
                  {checkingRecording ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Syncing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync from Stream
                    </>
                  )}
                </Button>
              </div>
              {transcript.length > 0 && (
                <div className="relative max-w-xs">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    placeholder="Search Transcript"
                    className="pl-9"
                  />
                </div>
              )}
            </CardHeader>
            <CardContent>
              {transcript.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No transcript items recorded for this session yet. Voice and
                  text turns during a live call are saved automatically.
                </p>
              ) : filteredTranscript.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No transcript lines match &ldquo;{transcriptQuery}&rdquo;.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredTranscript.map((item, idx) => {
                    const formattedTs =
                      typeof item.start_ts === "number"
                        ? `${String(Math.floor(item.start_ts / 60)).padStart(
                            2,
                            "0"
                          )}:${String(Math.floor(item.start_ts % 60)).padStart(
                            2,
                            "0"
                          )}`
                        : null;

                    return (
                      <div
                        key={idx}
                        className="rounded-lg border bg-card p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center gap-2">
                          {item.speaker_role === "agent" ? (
                            <GeneratedAvatar
                              seed={item.speaker_name ?? item.speaker_id}
                              variant="botttsNeutral"
                              className="h-6 w-6"
                            />
                          ) : (
                            <UserAvatar
                              name={item.speaker_name ?? userName}
                              avatarUrl={
                                participantAvatarMap.get(item.speaker_id) ??
                                (item.speaker_id === userId ? userAvatar : null)
                              }
                              className="h-6 w-6"
                              textClassName="text-[10px]"
                            />
                          )}
                          <span className="text-sm font-medium">
                            {item.speaker_name ?? item.speaker_id}
                          </span>
                          {formattedTs && (
                            <span className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                              {formattedTs}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground pl-8 leading-relaxed">
                          <HighlightText
                            text={item.text}
                            query={transcriptQuery}
                          />
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="recording"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Call Recording</CardTitle>
              <Button
                size="sm"
                variant="outline"
                disabled={checkingRecording}
                onClick={handleCheckRecording}
              >
                {checkingRecording ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Checking Stream...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Check for Recording
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {recordingUrl ? (
                <video
                  src={recordingUrl}
                  controls
                  className="w-full rounded-lg border bg-black aspect-video"
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {recordingMessage ??
                    "No Stream recording saved yet. If you recorded the call (via the Record button in the call controls or Auto Recording in Stream Dashboard), click \"Check for Recording\" once Stream finishes encoding the MP4."}
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="chat"
          forceMount
          className="data-[state=inactive]:hidden"
        >
          <MeetingChat
            meetingId={meeting.id}
            agentName={agentName}
            userId={userId}
            userName={userName}
            userAvatar={userAvatar}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
