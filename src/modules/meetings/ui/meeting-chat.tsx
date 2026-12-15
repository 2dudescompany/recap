"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { SendHorizontal, Sparkles } from "lucide-react";
import {
  Chat,
  Channel,
  MessageInput,
  MessageList,
  Thread,
  Window,
  useCreateChatClient,
} from "stream-chat-react";
import "stream-chat-react/dist/css/v2/index.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { UserAvatar } from "@/components/user-avatar";
import type { AgentTurnMessage } from "@/lib/grok";

interface MeetingChatProps {
  meetingId: string;
  agentName: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
}

interface ChatMessageItem extends AgentTurnMessage {
  timestamp: string;
}

function formatTimeLabel(date = new Date()) {
  return `Today at ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function StreamChatInner({
  apiKey,
  userId,
  userName,
  userAvatar,
  token,
  meetingId,
}: {
  apiKey: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  token: string;
  meetingId: string;
}) {
  const client = useCreateChatClient({
    apiKey,
    tokenOrProvider: token,
    userData: {
      id: userId,
      name: userName,
      image: userAvatar?.startsWith("http") ? userAvatar : undefined,
    },
  });

  if (!client) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground">
        Connecting to Stream Chat...
      </div>
    );
  }

  const channel = client.channel("messaging", meetingId);

  return (
    <div className="h-[480px] rounded-lg border overflow-hidden">
      <Chat client={client}>
        <Channel channel={channel}>
          <Window>
            <MessageList />
            <MessageInput />
          </Window>
          <Thread />
        </Channel>
      </Chat>
    </div>
  );
}

export function MeetingChat({
  meetingId,
  agentName,
  userId,
  userName,
  userAvatar,
}: MeetingChatProps) {
  const [streamToken, setStreamToken] = useState<string | null>(null);
  const [useStreamUi, setUseStreamUi] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([
    {
      role: "assistant",
      content: `Hi ${userName}! I'm ${agentName}. Ask me anything about what we discussed, our summary notes, or the practice questionnaire.`,
      timestamp: formatTimeLabel(),
    },
  ]);
  const [prompt, setPrompt] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const chatApiKey =
    process.env.NEXT_PUBLIC_STREAM_CHAT_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY?.trim();

  useEffect(() => {
    if (!chatApiKey) return;

    let cancelled = false;
    fetch("/api/stream/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meetingId }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.chatToken) {
          setStreamToken(data.chatToken);
        }
      })
      .catch(() => {
        // Keep built-in AI Q&A UI active
      });

    return () => {
      cancelled = true;
    };
  }, [chatApiKey, meetingId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const askAiMutation = useMutation({
    mutationFn: async (userMessage: string) => {
      const history: AgentTurnMessage[] = messages.map(
        ({ role, content, speakerName }) => ({
          role,
          content,
          speakerName: speakerName ?? (role === "user" ? userName : agentName),
        })
      );
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingId,
          message: userMessage,
          history,
        }),
      });
      const json = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? "Failed to get response from AI.");
      }
      return json.reply ?? "";
    },
    onSuccess: (reply, userMessage) => {
      const now = formatTimeLabel();
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: userMessage,
          speakerName: userName,
          timestamp: now,
        },
        {
          role: "assistant",
          content: reply,
          speakerName: agentName,
          timestamp: formatTimeLabel(),
        },
      ]);
      setPrompt("");
    },
  });

  if (useStreamUi && chatApiKey && streamToken) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Powered by Stream Chat
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setUseStreamUi(false)}
          >
            Switch to Quick AI Q&amp;A
          </Button>
        </div>
        <StreamChatInner
          apiKey={chatApiKey}
          userId={userId}
          userName={userName}
          userAvatar={userAvatar}
          token={streamToken}
          meetingId={meetingId}
        />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          Ask AI ({agentName})
        </CardTitle>
        {chatApiKey && streamToken && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setUseStreamUi(true)}
          >
            Open Stream Chat
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-0">
        <div
          ref={scrollRef}
          className="h-[380px] overflow-y-auto space-y-5 p-5"
        >
          {messages.map((msg, idx) =>
            msg.role === "user" ? (
              <div key={idx} className="flex items-start justify-end gap-2.5">
                <div className="flex flex-col items-end gap-1 max-w-[80%]">
                  <div className="rounded-2xl rounded-br-sm bg-emerald-700 px-4 py-2.5 text-sm text-white whitespace-pre-wrap shadow-xs">
                    {msg.content}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {userName} • {msg.timestamp}
                  </span>
                </div>
                <UserAvatar
                  name={userName}
                  avatarUrl={userAvatar}
                  className="h-8 w-8 mt-0.5"
                />
              </div>
            ) : (
              <div key={idx} className="flex items-start gap-3">
                <GeneratedAvatar
                  seed={agentName}
                  variant="botttsNeutral"
                  className="h-8 w-8 mt-0.5"
                />
                <div className="flex flex-col items-start gap-1 max-w-[80%]">
                  <div className="rounded-2xl rounded-bl-sm border bg-muted/40 px-4 py-2.5 text-sm text-foreground whitespace-pre-wrap">
                    {msg.content}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {agentName} • {msg.timestamp}
                  </span>
                </div>
              </div>
            )
          )}

          {askAiMutation.isPending && (
            <div className="flex items-start gap-3">
              <GeneratedAvatar
                seed={agentName}
                variant="botttsNeutral"
                className="h-8 w-8 mt-0.5"
              />
              <div className="rounded-2xl border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground animate-pulse">
                {agentName} is thinking...
              </div>
            </div>
          )}
        </div>

        <div className="border-t p-3 space-y-2 rounded-b-2xl">
          {askAiMutation.error && (
            <p className="text-xs text-destructive px-1">
              {askAiMutation.error.message}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!prompt.trim() || askAiMutation.isPending) return;
              askAiMutation.mutate(prompt.trim());
            }}
            className="flex items-center gap-2 rounded-xl border bg-background/60 backdrop-blur-sm px-3 py-1.5"
          >
            <Input
              placeholder="Type your message"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={askAiMutation.isPending}
              className="border-0 shadow-none focus-visible:ring-0 px-0 bg-transparent"
            />
            <Button
              type="submit"
              size="icon"
              variant="ghost"
              disabled={askAiMutation.isPending || !prompt.trim()}
              title="Send message"
            >
              <SendHorizontal className="h-4 w-4 text-primary" />
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
