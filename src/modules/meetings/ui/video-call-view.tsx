"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CallControls,
  CallingState,
  SpeakerLayout,
  StreamCall,
  StreamTheme,
  StreamVideo,
  StreamVideoClient,
  useCall,
  useCallStateHooks,
} from "@stream-io/video-react-sdk";
import "@stream-io/video-react-sdk/dist/css/styles.css";
import {
  Bot,
  Check,
  Link2,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Users,
  Volume2,
} from "lucide-react";
import type { MeetingWithAgent } from "@/types/database";
import type { AgentTurnMessage } from "@/lib/grok";
import { buildMeetingInvitePath } from "@/modules/meetings/utils";

type RecordedTurn = AgentTurnMessage & {
  id?: string;
  timestampSec?: number;
  speakerId?: string;
  speakerName?: string;
};
import { updateMeetingStatus } from "@/modules/meetings/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { UserAvatar } from "@/components/user-avatar";

interface VideoCallViewProps {
  meeting: MeetingWithAgent;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  initialTurns?: RecordedTurn[];
}

const SPEECH_START_RMS = 0.022;
const SPEECH_CONTINUE_RMS = 0.016;
const SILENCE_TIMEOUT_MS = 1100;
const MIN_SPEECH_DURATION_MS = 450;
const MAX_SPEECH_DURATION_MS = 15000;
const MIN_AUDIO_BYTES = 1500;

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function ActiveCallStage({
  meeting,
  userId,
  userName,
  initialTurns,
  endingCall,
  exitMode,
  keepLiveOnExit,
  inviteCopied,
  onCopyInvite,
  onToggleKeepLive,
  onTurnsChange,
  onLeave,
}: {
  meeting: MeetingWithAgent;
  userId: string;
  userName: string;
  initialTurns?: RecordedTurn[];
  endingCall: boolean;
  exitMode: "end" | "keepLive";
  keepLiveOnExit: boolean;
  inviteCopied: boolean;
  onCopyInvite: () => void;
  onToggleKeepLive: (next: boolean) => void;
  onTurnsChange: (turns: RecordedTurn[]) => void;
  onLeave: (mode?: "end" | "keepLive") => Promise<void>;
}) {
  const call = useCall();
  const { useCallCallingState, useMicrophoneState, useParticipants } =
    useCallStateHooks();
  const callingState = useCallCallingState();
  const participants = useParticipants();
  const { isEnabled: isMicEnabled, mediaStream: micMediaStream } =
    useMicrophoneState();

  const agentName = meeting.agents?.name ?? "AI Agent";
  const agentId = meeting.agents?.id ?? meeting.agent_id;
  const callStartedAtRef = useRef<number>(Date.now());
  const [turns, setTurns] = useState<RecordedTurn[]>(() =>
    initialTurns && initialTurns.length > 0
      ? initialTurns
      : [
          {
            id: "welcome",
            role: "assistant",
            speakerId: agentId,
            speakerName: agentName,
            content: `Hi! I'm ${agentName}. Ready when you are—unmute your mic or type below to start our session.`,
            timestampSec: 0,
          },
        ]
  );
  const [textInput, setTextInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hearingVoice, setHearingVoice] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [voiceAutoListen, setVoiceAutoListen] = useState(true);
  const [speakReplies, setSpeakReplies] = useState(true);

  const turnsRef = useRef<RecordedTurn[]>(turns);
  const sendingRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const speakRepliesRef = useRef(speakReplies);
  const voiceAutoListenRef = useRef(voiceAutoListen);

  useEffect(() => {
    turnsRef.current = turns;
    onTurnsChange(turns);
  }, [turns, onTurnsChange]);

  useEffect(() => {
    speakRepliesRef.current = speakReplies;
  }, [speakReplies]);

  useEffect(() => {
    voiceAutoListenRef.current = voiceAutoListen;
  }, [voiceAutoListen]);

  const speakText = useCallback((reply: string) => {
    if (
      !speakRepliesRef.current ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window)
    ) {
      return;
    }

    const cleanForSpeech = reply.replace(/[*_`#]+/g, "").trim();
    if (!cleanForSpeech) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanForSpeech);
    utterance.onstart = () => {
      isSpeakingRef.current = true;
      setIsSpeaking(true);
    };
    utterance.onend = () => {
      isSpeakingRef.current = false;
      setIsSpeaking(false);
    };
    utterance.onerror = () => {
      isSpeakingRef.current = false;
      setIsSpeaking(false);
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  const sendTextTurn = useCallback(
    async (message: string) => {
      if (!message.trim() || sendingRef.current) return;
      const clean = message.trim();
      const historySnapshot = turnsRef.current;
      const elapsedSec = Math.round(
        (Date.now() - callStartedAtRef.current) / 1000
      );

      const userTurnId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `u-${Date.now()}`;
      const userTurn: RecordedTurn = {
        id: userTurnId,
        role: "user",
        speakerId: userId,
        speakerName: userName,
        content: clean,
        timestampSec: elapsedSec,
      };

      sendingRef.current = true;
      setSending(true);
      setChatError(null);
      setTurns((prev) => [...prev, userTurn]);
      setTextInput("");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            meetingId: meeting.id,
            message: clean,
            history: historySnapshot.map(({ role, content, speakerName }) => ({
              role,
              content,
              speakerName,
            })),
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string };
        if (!res.ok) {
          setChatError(data.error ?? "Unable to get AI response.");
          return;
        }
        const reply = data.reply?.trim() ?? "";
        const syncedTurns: RecordedTurn[] = [userTurn];
        if (reply) {
          const replySec = Math.round(
            (Date.now() - callStartedAtRef.current) / 1000
          );
          const assistantTurn: RecordedTurn = {
            id:
              typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `a-${Date.now()}`,
            role: "assistant",
            speakerId: agentId,
            speakerName: agentName,
            content: reply,
            timestampSec: replySec,
          };
          syncedTurns.push(assistantTurn);
          setTurns((prev) => [...prev, assistantTurn]);
          speakText(reply);
        }
        void call
          ?.sendCustomEvent({
            type: "ai-turn",
            senderId: userId,
            turns: syncedTurns,
          })
          .catch(() => {});
      } catch {
        setChatError("Network error reaching AI assistant.");
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [agentId, agentName, call, meeting.id, speakText, userId, userName]
  );

  const sendAudioTurn = useCallback(
    async (blob: Blob) => {
      if (sendingRef.current || blob.size < MIN_AUDIO_BYTES) return;
      const historySnapshot = turnsRef.current;
      const elapsedSec = Math.round(
        (Date.now() - callStartedAtRef.current) / 1000
      );

      sendingRef.current = true;
      setSending(true);
      setChatError(null);

      try {
        const audioBase64 = await blobToBase64(blob);
        const audioMimeType = blob.type || "audio/webm";

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            meetingId: meeting.id,
            audioBase64,
            audioMimeType,
            history: historySnapshot.map(({ role, content, speakerName }) => ({
              role,
              content,
              speakerName,
            })),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          transcript?: string;
          error?: string;
        };

        if (!res.ok) {
          setChatError(data.error ?? "Unable to process voice message.");
          return;
        }

        const transcript = data.transcript?.trim() ?? "";
        const reply = data.reply?.trim() ?? "";

        if (!transcript && !reply) {
          return;
        }

        const replySec = Math.round(
          (Date.now() - callStartedAtRef.current) / 1000
        );

        const newTurns: RecordedTurn[] = [
          ...(transcript
            ? [
                {
                  id:
                    typeof crypto !== "undefined" && "randomUUID" in crypto
                      ? crypto.randomUUID()
                      : `vu-${Date.now()}`,
                  role: "user" as const,
                  speakerId: userId,
                  speakerName: userName,
                  content: transcript,
                  timestampSec: elapsedSec,
                },
              ]
            : []),
          ...(reply
            ? [
                {
                  id:
                    typeof crypto !== "undefined" && "randomUUID" in crypto
                      ? crypto.randomUUID()
                      : `va-${Date.now()}`,
                  role: "assistant" as const,
                  speakerId: agentId,
                  speakerName: agentName,
                  content: reply,
                  timestampSec: replySec,
                },
              ]
            : []),
        ];

        setTurns((prev) => [...prev, ...newTurns]);

        void call
          ?.sendCustomEvent({
            type: "ai-turn",
            senderId: userId,
            turns: newTurns,
          })
          .catch(() => {});

        if (reply) {
          speakText(reply);
        }
      } catch {
        setChatError("Network error sending voice audio to AI.");
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [agentId, agentName, call, meeting.id, speakText, userId, userName]
  );

  // Sync Stream Call microphone directly with Voice Activity Detection + Gemini Audio
  useEffect(() => {
    if (
      !isMicEnabled ||
      !voiceAutoListen ||
      !micMediaStream ||
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined"
    ) {
      setHearingVoice(false);
      return;
    }

    const audioTracks = micMediaStream
      .getAudioTracks()
      .filter((t) => t.readyState === "live" && t.enabled);

    if (audioTracks.length === 0) {
      setHearingVoice(false);
      return;
    }

    let cancelled = false;
    const audioOnlyStream = new MediaStream(audioTracks);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtx) return;

    const audioCtx = new AudioCtx();
    const source = audioCtx.createMediaStreamSource(audioOnlyStream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);

    const sampleBuffer = new Uint8Array(analyser.fftSize);
    const mimeType = getSupportedAudioMimeType();

    let recorder: MediaRecorder | null = null;
    let chunks: BlobPart[] = [];
    let speechStartedAt = 0;
    let lastSpeechAt = 0;
    let discardCurrent = false;

    const stopRecording = (discard: boolean) => {
      if (recorder && recorder.state === "recording") {
        discardCurrent = discard;
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors during cleanup
        }
      }
      setHearingVoice(false);
    };

    const startRecording = () => {
      if (cancelled || (recorder && recorder.state === "recording")) return;
      try {
        chunks = [];
        discardCurrent = false;
        const nextRecorder = mimeType
          ? new MediaRecorder(audioOnlyStream, { mimeType })
          : new MediaRecorder(audioOnlyStream);

        nextRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        nextRecorder.onstop = () => {
          const duration = Date.now() - speechStartedAt;
          const recordedBlob = new Blob(chunks, {
            type: nextRecorder.mimeType || mimeType || "audio/webm",
          });
          chunks = [];
          recorder = null;

          if (
            !cancelled &&
            !discardCurrent &&
            duration >= MIN_SPEECH_DURATION_MS &&
            recordedBlob.size >= MIN_AUDIO_BYTES
          ) {
            void sendAudioTurn(recordedBlob);
          }
        };

        recorder = nextRecorder;
        speechStartedAt = Date.now();
        lastSpeechAt = speechStartedAt;
        nextRecorder.start();
        setHearingVoice(true);
      } catch {
        setHearingVoice(false);
      }
    };

    const timer = window.setInterval(() => {
      if (cancelled) return;

      if (audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => {});
      }

      if (
        isSpeakingRef.current ||
        sendingRef.current ||
        !voiceAutoListenRef.current
      ) {
        if (recorder && recorder.state === "recording") {
          stopRecording(true);
        }
        return;
      }

      analyser.getByteTimeDomainData(sampleBuffer);
      let sumSquares = 0;
      for (let i = 0; i < sampleBuffer.length; i++) {
        const normalized = (sampleBuffer[i] - 128) / 128;
        sumSquares += normalized * normalized;
      }
      const rms = Math.sqrt(sumSquares / sampleBuffer.length);
      const now = Date.now();

      if (recorder && recorder.state === "recording") {
        if (rms > SPEECH_CONTINUE_RMS) {
          lastSpeechAt = now;
        }
        const silenceElapsed = now - lastSpeechAt;
        const totalElapsed = now - speechStartedAt;
        if (
          silenceElapsed >= SILENCE_TIMEOUT_MS ||
          totalElapsed >= MAX_SPEECH_DURATION_MS
        ) {
          stopRecording(false);
        }
      } else if (rms > SPEECH_START_RMS) {
        startRecording();
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopRecording(true);
      source.disconnect();
      void audioCtx.close().catch(() => {});
    };
  }, [isMicEnabled, voiceAutoListen, micMediaStream, sendAudioTurn]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!call) return;
    const unsubscribe = call.on("custom", (event) => {
      const payload = event.custom as
        | {
            type?: string;
            senderId?: string;
            turns?: RecordedTurn[];
          }
        | undefined;
      if (
        !payload ||
        payload.type !== "ai-turn" ||
        payload.senderId === userId ||
        !Array.isArray(payload.turns)
      ) {
        return;
      }

      const incoming = payload.turns;
      setTurns((prev) => {
        const existingIds = new Set(prev.map((t) => t.id).filter(Boolean));
        const fresh = incoming.filter((t) => !t.id || !existingIds.has(t.id));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });

      const assistantTurn = [...incoming]
        .reverse()
        .find((t) => t.role === "assistant" && t.content);
      if (assistantTurn) {
        speakText(assistantTurn.content);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [call, speakText, userId]);

  useEffect(() => {
    if (callingState === CallingState.LEFT && !endingCall) {
      void onLeave(keepLiveOnExit || participants.length > 1 ? "keepLive" : "end");
    }
  }, [callingState, endingCall, keepLiveOnExit, onLeave, participants.length]);

  if (endingCall || callingState === CallingState.LEFT) {
    return (
      <div className="min-h-[600px] rounded-xl border bg-slate-950 text-white flex flex-col items-center justify-center gap-4 p-8 text-center">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            {exitMode === "keepLive"
              ? `Exiting ${meeting.name}...`
              : `Wrapping up ${meeting.name}...`}
          </h2>
          <p className="text-sm text-slate-400 max-w-md">
            {exitMode === "keepLive"
              ? "Saving your conversation progress while keeping this meeting Live so you can rejoin or end it anytime."
              : "Saving your transcript and generating your AI summary & practice questionnaire."}
          </p>
        </div>
      </div>
    );
  }

  const listeningActive = isMicEnabled && voiceAutoListen;
  const latestAssistantTurn =
    [...turns].reverse().find((t) => t.role === "assistant")?.content ?? "";

  return (
    <div className="grid lg:grid-cols-3 gap-4 h-full">
      <div className="lg:col-span-2 flex flex-col justify-between rounded-xl border bg-slate-950 text-white p-4 min-h-[600px] gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-emerald-600 text-white">Live Call</Badge>
            <span className="font-medium text-sm">{meeting.name}</span>
            <Badge
              variant="outline"
              className="border-slate-700 bg-slate-900 text-slate-300 gap-1 font-normal"
            >
              <Users className="h-3 w-3 text-emerald-400" />
              {participants.length || 1}{" "}
              {(participants.length || 1) === 1 ? "person" : "people"} +{" "}
              {agentName}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {meeting.invite_token && (
              <button
                type="button"
                onClick={onCopyInvite}
                title="Copy invite link so another user can join this live call"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {inviteCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Invite Copied
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                    Copy Invite
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleKeepLive(!keepLiveOnExit)}
              title="Controls what happens when you hang up via call controls or close the tab"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                keepLiveOnExit
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  keepLiveOnExit ? "bg-emerald-400" : "bg-slate-500"
                }`}
              />
              {keepLiveOnExit ? "Keep live on exit: ON" : "Keep live on exit: OFF"}
            </button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              onClick={() => void onLeave("keepLive")}
              title="Leave this call screen while keeping the meeting Live"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit (Keep Live)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => void onLeave("end")}
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End &amp; Summarize
            </Button>
          </div>
        </div>

        {/* Main AI Agent Stage Tile */}
        <div
          className={`relative flex-1 min-h-[280px] rounded-xl bg-slate-900/90 border flex flex-col items-center justify-center p-6 transition-colors ${
            isSpeaking
              ? "border-emerald-500 ring-2 ring-emerald-500/30"
              : hearingVoice
                ? "border-emerald-400/70 ring-2 ring-emerald-400/20"
                : sending
                  ? "border-blue-500/60"
                  : "border-slate-800"
          }`}
        >
          <div className="relative flex flex-col items-center gap-4 max-w-md text-center">
            <div
              className={`rounded-full p-1 transition-all ${
                isSpeaking
                  ? "ring-4 ring-emerald-400/50 scale-105"
                  : hearingVoice
                    ? "ring-4 ring-emerald-400/30"
                    : sending
                      ? "ring-2 ring-blue-400/40 animate-pulse"
                      : ""
              }`}
            >
              <GeneratedAvatar
                seed={agentName}
                className="h-24 w-24 border-2 border-slate-700"
              />
            </div>

            <div
              className="h-7 flex items-center justify-center gap-1"
              aria-hidden="true"
            >
              {isSpeaking ? (
                [14, 24, 18, 28, 20, 26, 14, 22, 16].map((height, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-emerald-400 animate-pulse"
                    style={{
                      height: `${height}px`,
                      animationDelay: `${idx * 90}ms`,
                    }}
                  />
                ))
              ) : sending ? (
                <span className="text-xs text-blue-300 font-medium">
                  {agentName} is thinking...
                </span>
              ) : hearingVoice ? (
                <span className="text-xs text-emerald-300 font-medium animate-pulse">
                  Hearing your voice...
                </span>
              ) : (
                <span className="text-xs text-slate-400">
                  {listeningActive
                    ? "Listening via your call mic — speak anytime"
                    : !isMicEnabled
                      ? "Unmute your mic below to talk with AI"
                      : "AI voice listening paused"}
                </span>
              )}
            </div>

            {latestAssistantTurn && (
              <p className="text-xs text-slate-300 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 line-clamp-3">
                {latestAssistantTurn}
              </p>
            )}
          </div>

          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-md bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-slate-200 border border-slate-800">
            <span>{agentName}</span>
            <span
              className={`h-2 w-2 rounded-full ${
                isSpeaking
                  ? "bg-emerald-400"
                  : hearingVoice
                    ? "bg-amber-400"
                    : "bg-slate-500"
              }`}
            />
          </div>
        </div>

        {/* Docked Human Participant Tile(s) from Stream Video */}
        <div
          className={`flex items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 transition-all ${
            participants.length > 1 ? "h-64 md:h-72" : "h-40"
          }`}
        >
          <SpeakerLayout participantsBarPosition="bottom" />
        </div>

        <div className="pt-1 flex items-center justify-center">
          <CallControls
            onLeave={() =>
              onLeave(
                keepLiveOnExit || participants.length > 1 ? "keepLive" : "end"
              )
            }
          />
        </div>
      </div>

      <Card className="flex flex-col h-[600px]">
        <CardHeader className="pb-3 border-b">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <GeneratedAvatar seed={agentName} className="h-8 w-8" />
              <div>
                <CardTitle className="text-sm">{agentName}</CardTitle>
                <p className="text-[11px] text-muted-foreground">
                  {hearingVoice
                    ? "Hearing your voice..."
                    : listeningActive
                      ? "Voice active (Call Mic)"
                      : "Real-Time AI Voice & Chat"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant={speakReplies ? "secondary" : "ghost"}
                onClick={() => {
                  const next = !speakReplies;
                  setSpeakReplies(next);
                  if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                    isSpeakingRef.current = false;
                    setIsSpeaking(false);
                  }
                }}
                title={speakReplies ? "Mute AI voice" : "Enable AI voice"}
              >
                <Volume2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant={voiceAutoListen ? "secondary" : "outline"}
                onClick={() => setVoiceAutoListen((v) => !v)}
                title={
                  voiceAutoListen
                    ? "Pause AI voice listening"
                    : "Resume AI voice listening"
                }
              >
                {voiceAutoListen ? (
                  <Mic className="h-4 w-4 text-emerald-600" />
                ) : (
                  <MicOff className="h-4 w-4 text-muted-foreground" />
                )}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col justify-between p-4 overflow-hidden gap-3">
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {turns.map((turn, idx) => {
              const speakerLabel =
                turn.speakerName ||
                (turn.role === "assistant" ? agentName : userName);
              return (
                <div
                  key={turn.id ?? idx}
                  className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    turn.role === "user"
                      ? "bg-primary text-primary-foreground ml-6"
                      : "bg-muted mr-6"
                  }`}
                >
                  <p
                    className={`text-[10px] font-semibold mb-0.5 ${
                      turn.role === "user"
                        ? "text-primary-foreground/80"
                        : "text-muted-foreground"
                    }`}
                  >
                    {speakerLabel}
                  </p>
                  <p>{turn.content}</p>
                </div>
              );
            })}
            {sending && (
              <div className="rounded-lg px-3 py-2 text-xs bg-muted mr-6 text-muted-foreground animate-pulse">
                {agentName} is thinking...
              </div>
            )}
          </div>

          {chatError && (
            <p className="text-xs text-destructive">{chatError}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendTextTurn(textInput);
            }}
            className="flex gap-2"
          >
            <Input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={`Message ${agentName}...`}
              disabled={sending}
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || !textInput.trim()}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function VideoCallView({
  meeting,
  userId,
  userName,
  userAvatar,
  initialTurns = [],
}: VideoCallViewProps) {
  const router = useRouter();
  const [client, setClient] = useState<StreamVideoClient | null>(null);
  const [call, setCall] = useState<ReturnType<StreamVideoClient["call"]> | null>(
    null
  );
  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [endingCall, setEndingCall] = useState(false);
  const [exitMode, setExitMode] = useState<"end" | "keepLive">("end");
  const [keepLiveOnExit, setKeepLiveOnExit] = useState(
    meeting.status === "active" || userId !== meeting.user_id
  );
  const [inviteCopied, setInviteCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leftRef = useRef(false);
  const recordedTurnsRef = useRef<RecordedTurn[]>(initialTurns);
  const keepLiveRef = useRef(keepLiveOnExit);

  useEffect(() => {
    keepLiveRef.current = keepLiveOnExit;
  }, [keepLiveOnExit]);

  const handleTurnsChange = useCallback((nextTurns: RecordedTurn[]) => {
    recordedTurnsRef.current = nextTurns;
  }, []);

  const handleCopyInvite = useCallback(async () => {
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
      setError("Unable to copy invite link to clipboard.");
    }
  }, [meeting.id, meeting.invite_token]);

  const apiKey = process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY;
  const agentName = meeting.agents?.name ?? "AI Agent";

  async function handleJoinCall() {
    if (!apiKey) {
      setError(
        "Stream Video API key is not configured in .env.local (NEXT_PUBLIC_STREAM_VIDEO_API_KEY)."
      );
      return;
    }

    leftRef.current = false;
    setConnecting(true);
    setError(null);

    try {
      const tokenRes = await fetch("/api/stream/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: meeting.id }),
      });
      if (!tokenRes.ok) {
        const errJson = (await tokenRes.json()) as { error?: string };
        throw new Error(errJson.error ?? "Unable to fetch Stream token.");
      }

      const { videoToken } = (await tokenRes.json()) as { videoToken: string };

      const videoClient = new StreamVideoClient({
        apiKey,
        user: {
          id: userId,
          name: userName,
          image: userAvatar?.startsWith("http") ? userAvatar : undefined,
        },
        token: videoToken,
      });

      const videoCall = videoClient.call("default", meeting.id);
      await videoCall.join({ create: true });

      // Ensure Stream starts recording even if camera is toggled off or call defaulted to "available"
      if (!videoCall.state.recording) {
        void videoCall.startRecording().catch(() => {});
      }

      await updateMeetingStatus(meeting.id, "active");

      setClient(videoClient);
      setCall(videoCall);
      setJoined(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join call.");
    } finally {
      setConnecting(false);
    }
  }

  const handleLeaveCall = useCallback(
    async (explicitMode?: "end" | "keepLive") => {
      if (leftRef.current) return;
      leftRef.current = true;
      const mode = explicitMode ?? (keepLiveRef.current ? "keepLive" : "end");
      setExitMode(mode);
      setEndingCall(true);
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }

        // Tear down Stream call cleanly (leave keeps room open; endCall terminates it)
        await Promise.race([
          (async () => {
            if (call && call.state.callingState !== CallingState.LEFT) {
              if (mode === "keepLive") {
                await call.leave().catch(() => {});
              } else {
                await call.endCall().catch(() => call.leave().catch(() => {}));
              }
            }
            await client?.disconnectUser().catch(() => {});
          })(),
          new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);

        const res = await fetch(`/api/meetings/${meeting.id}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            turns: recordedTurnsRef.current,
            keepLive: mode === "keepLive",
          }),
        });

        if (!res.ok) {
          await updateMeetingStatus(
            meeting.id,
            mode === "keepLive" ? "active" : "completed"
          );
        }
      } catch {
        await updateMeetingStatus(
          meeting.id,
          mode === "keepLive" ? "active" : "completed"
        ).catch(() => {});
      } finally {
        router.push(`/meetings/${meeting.id}`);
        router.refresh();
      }
    },
    [call, client, meeting.id, router]
  );

  useEffect(() => {
    if (!joined) return;

    const completeWithKeepalive = () => {
      if (leftRef.current) return;
      leftRef.current = true;
      try {
        void fetch(`/api/meetings/${meeting.id}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            turns: recordedTurnsRef.current,
            keepLive: keepLiveRef.current,
          }),
          keepalive: true,
        });
      } catch {
        // Ignore network errors during page unload
      }
    };

    window.addEventListener("pagehide", completeWithKeepalive);
    return () => {
      window.removeEventListener("pagehide", completeWithKeepalive);
      if ((!call && !client) || leftRef.current) return;
      completeWithKeepalive();
      void call?.leave().catch(() => {});
      void client?.disconnectUser().catch(() => {});
    };
  }, [call, client, joined, meeting.id]);

  if (!joined || !client || !call) {
    const lobbyParticipants =
      meeting.participants && meeting.participants.length > 0
        ? meeting.participants
        : [
            {
              user_id: userId,
              role: "host" as const,
              joined_at: meeting.created_at,
              full_name: userName,
              email: null,
              avatar_url: userAvatar ?? null,
            },
          ];

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <Card className="w-full max-w-lg bg-slate-900 border-slate-800 text-white">
          <CardHeader className="text-center space-y-3">
            <div className="mx-auto flex items-center justify-center -space-x-3">
              {lobbyParticipants.map((participant) => {
                const label =
                  participant.full_name ||
                  participant.email?.split("@")[0] ||
                  "User";
                return (
                  <UserAvatar
                    key={participant.user_id}
                    name={label}
                    avatarUrl={participant.avatar_url}
                    className="h-14 w-14 border-2 border-slate-900"
                    textClassName="text-base"
                  />
                );
              })}
              <GeneratedAvatar
                seed={agentName}
                className="h-16 w-16 border-2 border-slate-900"
              />
            </div>
            <CardTitle className="text-xl">{meeting.name}</CardTitle>
            <p className="text-sm text-slate-400">
              Ready to join real-time video call with{" "}
              <span className="text-emerald-400 font-medium">{agentName}</span>
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-slate-950/60 border border-slate-800 p-3 text-xs text-slate-300 space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-emerald-400">
                <Bot className="h-3.5 w-3.5" />
                Agent Persona Instructions
              </div>
              <p className="line-clamp-3 text-slate-400">
                {meeting.agents?.instructions}
              </p>
            </div>

            {meeting.invite_token && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/60 border border-slate-800 p-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-medium text-slate-100">
                    Invite another person
                  </p>
                  <p className="text-slate-400">
                    Share this link so another account can join the call and see
                    this meeting on their dashboard.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  onClick={handleCopyInvite}
                >
                  {inviteCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5 text-emerald-400" />
                      Copy Link
                    </>
                  )}
                </Button>
              </div>
            )}

            <label className="flex items-start gap-3 rounded-lg bg-slate-950/60 border border-slate-800 p-3 text-xs text-slate-300 cursor-pointer hover:border-emerald-500/40 transition-colors">
              <input
                type="checkbox"
                checked={keepLiveOnExit}
                onChange={(e) => setKeepLiveOnExit(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-500 rounded cursor-pointer"
              />
              <span className="space-y-0.5">
                <span className="block font-medium text-slate-100">
                  Keep meeting live after exiting
                </span>
                <span className="block text-slate-400">
                  Leaving or closing the call saves progress and keeps it Live
                  until you explicitly click End Meeting (inside or outside the
                  call).
                </span>
              </span>
            </label>

            {error && (
              <div className="rounded-md bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                className="border-slate-700 text-slate-200 hover:bg-slate-800"
                onClick={() => router.push(`/meetings/${meeting.id}`)}
              >
                <PhoneOff className="h-4 w-4" />
                Cancel
              </Button>
              <Button
                type="button"
                className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white"
                onClick={handleJoinCall}
                disabled={connecting}
              >
                {connecting ? "Connecting to Stream..." : "Join Video Call"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 md:p-6">
      <StreamVideo client={client}>
        <StreamTheme>
          <StreamCall call={call}>
            <ActiveCallStage
              meeting={meeting}
              userId={userId}
              userName={userName}
              initialTurns={initialTurns}
              endingCall={endingCall}
              exitMode={exitMode}
              keepLiveOnExit={keepLiveOnExit}
              inviteCopied={inviteCopied}
              onCopyInvite={handleCopyInvite}
              onToggleKeepLive={setKeepLiveOnExit}
              onTurnsChange={handleTurnsChange}
              onLeave={handleLeaveCall}
            />
          </StreamCall>
        </StreamTheme>
      </StreamVideo>
    </div>
  );
}
