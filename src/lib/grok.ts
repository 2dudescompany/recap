import OpenAI from "openai";

export interface AiProviderConfig {
  provider: "custom" | "gemini" | "groq" | "openrouter" | "xai";
  apiKey: string;
  baseURL: string;
  model: string;
}

export interface AgentTurnMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AudioTurnInput {
  base64: string;
  mimeType: string;
}

export interface AgentReplyResult {
  reply: string;
  transcript?: string;
}

/**
 * Resolves the active AI provider from environment variables.
 * Supports 100% free tiers (Google Gemini, Groq, OpenRouter :free, or local Ollama)
 * as well as xAI Grok without requiring code changes.
 */
export function resolveAiConfig(): AiProviderConfig | null {
  const customModel =
    process.env.AI_MODEL?.trim() || process.env.XAI_MODEL?.trim();

  if (process.env.AI_BASE_URL?.trim()) {
    return {
      provider: "custom",
      apiKey: process.env.AI_API_KEY?.trim() || "ollama",
      baseURL: process.env.AI_BASE_URL.trim(),
      model: customModel || "llama3.2",
    };
  }

  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      provider: "gemini",
      apiKey: process.env.GEMINI_API_KEY.trim(),
      baseURL: "https://generativelanguage.googleapis.com/v1beta",
      model: customModel || "gemini-3.5-flash-lite",
    };
  }

  if (process.env.GROQ_API_KEY?.trim()) {
    return {
      provider: "groq",
      apiKey: process.env.GROQ_API_KEY.trim(),
      baseURL: "https://api.groq.com/openai/v1",
      model: customModel || "llama-3.3-70b-versatile",
    };
  }

  if (process.env.OPENROUTER_API_KEY?.trim()) {
    return {
      provider: "openrouter",
      apiKey: process.env.OPENROUTER_API_KEY.trim(),
      baseURL: "https://openrouter.ai/api/v1",
      model: customModel || "meta-llama/llama-3.3-70b-instruct:free",
    };
  }

  if (process.env.XAI_API_KEY?.trim()) {
    return {
      provider: "xai",
      apiKey: process.env.XAI_API_KEY.trim(),
      baseURL: "https://api.x.ai/v1",
      model: customModel || "grok-2",
    };
  }

  return null;
}

export function getAiClient(): { client: OpenAI; config: AiProviderConfig } {
  const config = resolveAiConfig();
  if (!config) {
    throw new Error(
      "No AI provider configured. Set GEMINI_API_KEY (free), GROQ_API_KEY (free), OPENROUTER_API_KEY (free), AI_BASE_URL (e.g. Ollama), or XAI_API_KEY in .env.local."
    );
  }

  return {
    client: new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
    }),
    config,
  };
}

export const GROK_MODEL = resolveAiConfig()?.model ?? "gemini-3.5-flash-lite";

export const grok = new OpenAI({
  apiKey: resolveAiConfig()?.apiKey ?? "missing-ai-api-key",
  baseURL: resolveAiConfig()?.baseURL ?? "https://api.x.ai/v1",
});

/**
 * Calls Google's native Gemini generateContent REST API directly.
 * This supports both `AQ.` Authorization keys and `AIza` API keys reliably.
 */
async function callGeminiGenerateContent(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: AgentTurnMessage[];
  userMessage?: string;
  audio?: AudioTurnInput;
  temperature: number;
  expectJson?: boolean;
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent`;

  const userParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.audio) {
    const cleanMimeType =
      params.audio.mimeType.split(";")[0]?.trim() || "audio/webm";
    userParts.push({
      inlineData: {
        mimeType: cleanMimeType,
        data: params.audio.base64,
      },
    });
  }

  if (params.userMessage) {
    userParts.push({ text: params.userMessage });
  }

  const contents = [
    ...params.history.slice(-12).map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    })),
    {
      role: "user",
      parts: userParts,
    },
  ];

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: params.temperature,
        ...(params.expectJson ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });

  const json = (await response.json().catch(() => null)) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    error?: { message?: string; status?: string };
  } | null;

  if (!response.ok) {
    throw new Error(
      json?.error?.message ||
        `Gemini API request failed with status ${response.status}`
    );
  }

  const text =
    json?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return text;
}

/**
 * Generates an in-character completion using the configured AI provider.
 */
export async function generateChatCompletion(params: {
  systemPrompt: string;
  userMessage: string;
  history?: AgentTurnMessage[];
  temperature?: number;
}): Promise<string> {
  const config = resolveAiConfig();
  if (!config) {
    throw new Error(
      "No AI provider configured. Set GEMINI_API_KEY (free), GROQ_API_KEY (free), OPENROUTER_API_KEY (free), AI_BASE_URL (e.g. Ollama), or XAI_API_KEY in .env.local."
    );
  }

  const history = params.history ?? [];
  const temperature = params.temperature ?? 0.6;

  if (config.provider === "gemini") {
    return callGeminiGenerateContent({
      apiKey: config.apiKey,
      model: config.model,
      systemPrompt: params.systemPrompt,
      history,
      userMessage: params.userMessage,
      temperature,
    });
  }

  const { client } = getAiClient();
  const completion = await client.chat.completions.create({
    model: config.model,
    messages: [
      { role: "system", content: params.systemPrompt },
      ...history.slice(-12),
      { role: "user", content: params.userMessage },
    ],
    temperature,
  });

  return completion.choices[0]?.message?.content?.trim() ?? "";
}

/**
 * Generates an in-character real-time response using the AI agent's
 * custom instructions during a live video/voice call or post-meeting Q&A.
 */
export async function generateAgentReply(params: {
  agentName: string;
  instructions: string;
  userMessage?: string;
  audio?: AudioTurnInput;
  history?: AgentTurnMessage[];
  meetingSummary?: string | null;
}): Promise<string> {
  const result = await generateAgentTurn(params);
  return result.reply;
}

/**
 * Generates a response from either text or spoken audio, returning both the
 * detected user transcript (for audio turns) and the agent's reply.
 */
export async function generateAgentTurn(params: {
  agentName: string;
  instructions: string;
  userMessage?: string;
  audio?: AudioTurnInput;
  history?: AgentTurnMessage[];
  meetingSummary?: string | null;
}): Promise<AgentReplyResult> {
  const {
    agentName,
    instructions,
    userMessage,
    audio,
    history = [],
    meetingSummary,
  } = params;

  const systemPrompt = [
    `You are "${agentName}", an interactive AI persona on the Recap AI video platform.`,
    `Follow these persona instructions strictly:\n${instructions}`,
    meetingSummary
      ? `Context from the completed meeting summary:\n${meetingSummary}`
      : "Keep responses natural, concise, and conversational as if speaking on a live video call. Avoid markdown asterisks unless needed.",
  ].join("\n\n");

  if (audio) {
    const config = resolveAiConfig();
    if (!config) {
      throw new Error(
        "No AI provider configured. Set GEMINI_API_KEY in .env.local."
      );
    }

    if (config.provider !== "gemini") {
      throw new Error(
        "Direct voice audio input requires Google Gemini (GEMINI_API_KEY). Please type your message or configure GEMINI_API_KEY."
      );
    }

    const rawJson = await callGeminiGenerateContent({
      apiKey: config.apiKey,
      model: config.model,
      systemPrompt,
      history,
      audio,
      userMessage:
        'Listen to the user audio clip. Respond strictly as JSON with two string fields: {"transcript": "exact words spoken by the user", "reply": "your in-character response"}. If the audio contains only silence or unintelligible background noise with no speech, return {"transcript": "", "reply": ""}.',
      temperature: 0.6,
      expectJson: true,
    });

    try {
      const parsed = JSON.parse(rawJson) as {
        transcript?: string;
        reply?: string;
      };
      return {
        transcript: parsed.transcript?.trim() ?? "",
        reply: parsed.reply?.trim() ?? "",
      };
    } catch {
      return {
        transcript: "(Voice message)",
        reply: rawJson,
      };
    }
  }

  const reply = await generateChatCompletion({
    systemPrompt,
    userMessage: userMessage ?? "",
    history,
    temperature: 0.6,
  });

  return { reply };
}
