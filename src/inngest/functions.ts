import { inngest } from "@/inngest/client";
import { generateChatCompletion } from "@/lib/grok";
import { fetchStreamCallArtifacts } from "@/lib/stream-video";
import { createAdminClient } from "@/utils/supabase/admin";
import { ensureMeetingFollowUpChannel } from "@/lib/stream-chat";
import {
  fetchTranscriptItems,
  serializeSummaryAndQuestions,
} from "@/modules/meetings/utils";
import {
  formatTranscriptForPrompt,
  generateMeetingQuestions,
  generateMeetingSummary,
} from "@/modules/meetings/ai-processing";
import type { TranscriptItem } from "@/types/database";

const SUMMARIZER_SYSTEM_PROMPT = `
You are an expert summarizer for Recap AI. You write readable, concise, structured markdown content summarizing the conversation between the participant(s) and the AI agent.

Use the following structure and exact section headings:

### Overview
Write one cohesive narrative paragraph summarizing what the participants (refer to them by name) discussed, the core advice or concepts covered, and the overarching theme of the session.

### Notes
Break down the conversation into thematic sections with timestamp ranges derived from the transcript (e.g., #### Topic Title (00:00 - 01:00)).
Under each topic heading, include 2-4 concise bullet points (- ) capturing the key insights, examples, and takeaways discussed.
`.trim();

export const meetingsProcessing = inngest.createFunction(
  {
    id: "meetings-processing",
    name: "Process Meeting Transcript",
    triggers: [{ event: "meetings/processing" }],
  },
  async ({ event, step }) => {
    const { meetingId, transcriptUrl } = event.data as {
      meetingId: string;
      transcriptUrl: string;
    };

    const parsedItems = await step.run("fetch-and-parse-transcript", async () => {
      if (!transcriptUrl) return [] as TranscriptItem[];
      return fetchTranscriptItems(transcriptUrl);
    });

    const meetingContext = await step.run(
      "resolve-speaker-identities",
      async () => {
        const admin = createAdminClient();
        const { data: meeting } = await admin
          .from("meetings")
          .select("id, name, user_id, agent_id, recording_url, agents!meetings_agent_id_fkey(id, name, instructions)")
          .eq("id", meetingId)
          .maybeSingle();

        const agent = Array.isArray(meeting?.agents)
          ? meeting?.agents[0]
          : meeting?.agents;

        const speakerIds = Array.from(
          new Set(
            parsedItems
              .map((item) => item.speaker_id)
              .filter((id): id is string => Boolean(id))
          )
        );

        const [{ data: profiles }, { data: agents }] = await Promise.all([
          speakerIds.length > 0
            ? admin
                .from("profiles")
                .select("id, full_name, email")
                .in("id", speakerIds)
            : Promise.resolve({ data: [] }),
          speakerIds.length > 0
            ? admin.from("agents").select("id, name").in("id", speakerIds)
            : Promise.resolve({ data: [] }),
        ]);

        const speakerMap = new Map<
          string,
          { name: string; role: "user" | "agent" }
        >();

        for (const profile of profiles ?? []) {
          speakerMap.set(profile.id, {
            name: profile.full_name || profile.email || "Participant",
            role: "user",
          });
        }

        for (const a of agents ?? []) {
          speakerMap.set(a.id, {
            name: a.name,
            role: "agent",
          });
        }

        const transcriptWithSpeakers = parsedItems.map((item) => {
          const speaker = speakerMap.get(item.speaker_id);
          return {
            ...item,
            speaker_name: speaker?.name ?? item.speaker_name ?? "Participant",
            speaker_role:
              speaker?.role ??
              item.speaker_role ??
              (item.speaker_id === meeting?.agent_id ? "agent" : "user"),
          };
        });

        const participantNames = (profiles ?? [])
          .map((p) => p.full_name || p.email?.split("@")[0])
          .filter((name): name is string => Boolean(name));

        return {
          meetingName: meeting?.name ?? "Meeting Session",
          userId: meeting?.user_id ?? "",
          userName:
            participantNames.length > 0
              ? participantNames.join(", ")
              : "Participant",
          agentId: agent?.id ?? meeting?.agent_id ?? "",
          agentName: agent?.name ?? "AI Agent",
          agentInstructions: agent?.instructions ?? "Helpful AI assistant.",
          existingRecordingUrl: meeting?.recording_url ?? null,
          transcriptWithSpeakers,
        };
      }
    );

    const summary = await step.run("summarize-with-ai", async () => {
      const transcriptText = formatTranscriptForPrompt(
        meetingContext.transcriptWithSpeakers,
        meetingContext.userName,
        meetingContext.agentName,
        meetingContext.agentId
      );

      const generated = await generateMeetingSummary({
        meetingName: meetingContext.meetingName,
        userName: meetingContext.userName,
        agentName: meetingContext.agentName,
        agentInstructions: meetingContext.agentInstructions,
        transcriptText,
      });

      if (generated) {
        return generated;
      }

      return generateChatCompletion({
        systemPrompt: SUMMARIZER_SYSTEM_PROMPT,
        userMessage: `Summarize this meeting: ${JSON.stringify(
          meetingContext.transcriptWithSpeakers
        )}`,
        temperature: 0.3,
      });
    });

    const questions = await step.run("generate-questionnaire", async () => {
      const hasUserTurn = meetingContext.transcriptWithSpeakers.some(
        (t) => t.speaker_role === "user"
      );
      if (!hasUserTurn && !summary) {
        return [];
      }

      const transcriptText = formatTranscriptForPrompt(
        meetingContext.transcriptWithSpeakers,
        "You",
        meetingContext.agentName,
        meetingContext.agentId
      );

      try {
        return await generateMeetingQuestions({
          meetingName: meetingContext.meetingName,
          agentName: meetingContext.agentName,
          agentInstructions: meetingContext.agentInstructions,
          sourceContent: transcriptText || summary,
          count: 5,
        });
      } catch {
        return [];
      }
    });

    await step.run("save-summary-and-complete-meeting", async () => {
      const admin = createAdminClient();
      const artifacts = await fetchStreamCallArtifacts(meetingId);
      const serializedSummary = serializeSummaryAndQuestions(summary, questions);

      const { data: updatedMeeting, error } = await admin
        .from("meetings")
        .update({
          summary: serializedSummary,
          recording_url:
            artifacts.recordingUrl ?? meetingContext.existingRecordingUrl,
          status: "completed",
          ended_at: new Date().toISOString(),
        })
        .eq("id", meetingId)
        .select("id, name, user_id, agent_id, agents!meetings_agent_id_fkey(id, name)")
        .single();

      if (error) {
        throw new Error(`Failed to update meeting summary: ${error.message}`);
      }

      const agent = Array.isArray(updatedMeeting.agents)
        ? updatedMeeting.agents[0]
        : updatedMeeting.agents;

      if (agent) {
        try {
          await ensureMeetingFollowUpChannel({
            meetingId: updatedMeeting.id,
            meetingName: updatedMeeting.name,
            userId: updatedMeeting.user_id,
            agentId: agent.id,
            agentName: agent.name,
            summary,
          });
        } catch (chatError) {
          console.warn(
            "Unable to pre-initialize Stream Chat channel:",
            chatError
          );
        }
      }
    });

    return {
      meetingId,
      status: "completed",
      transcriptEntries: meetingContext.transcriptWithSpeakers.length,
      questionsCount: questions.length,
    };
  }
);
