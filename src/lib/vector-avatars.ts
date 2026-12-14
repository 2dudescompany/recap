import { createAvatar } from "@dicebear/core";
import {
  avataaars,
  botttsNeutral,
  funEmoji,
  lorelei,
  micah,
  notionists,
  shapes,
  thumbs,
} from "@dicebear/collection";

export interface VectorAvatarPreset {
  id: string;
  label: string;
  styleLabel: string;
}

export const VECTOR_AVATAR_PRESETS: readonly VectorAvatarPreset[] = [
  { id: "vector:kai", label: "Kai", styleLabel: "Character" },
  { id: "vector:maya", label: "Maya", styleLabel: "Illustration" },
  { id: "vector:alex", label: "Alex", styleLabel: "Editorial Ink" },
  { id: "vector:leo", label: "Leo", styleLabel: "Line Art" },
  { id: "vector:nova", label: "Nova", styleLabel: "Cyber Bot" },
  { id: "vector:sunny", label: "Sunny", styleLabel: "Expressive" },
  { id: "vector:echo", label: "Echo", styleLabel: "Minimal" },
  { id: "vector:prism", label: "Prism", styleLabel: "Geometric" },
] as const;

const PRESET_SET = new Set(VECTOR_AVATAR_PRESETS.map((p) => p.id));

export function isVectorAvatarValue(value?: string | null): value is string {
  return typeof value === "string" && PRESET_SET.has(value.trim());
}

export function renderVectorAvatarDataUri(value?: string | null): string | null {
  const key = value?.trim();
  if (!key || !PRESET_SET.has(key)) return null;

  switch (key) {
    case "vector:kai":
      return createAvatar(avataaars, { seed: "Kai-RecapAI" }).toDataUri();
    case "vector:maya":
      return createAvatar(lorelei, { seed: "Maya-RecapAI" }).toDataUri();
    case "vector:alex":
      return createAvatar(notionists, { seed: "Alex-RecapAI" }).toDataUri();
    case "vector:leo":
      return createAvatar(micah, { seed: "Leo-RecapAI" }).toDataUri();
    case "vector:nova":
      return createAvatar(botttsNeutral, { seed: "Nova-RecapAI" }).toDataUri();
    case "vector:sunny":
      return createAvatar(funEmoji, { seed: "Sunny-RecapAI" }).toDataUri();
    case "vector:echo":
      return createAvatar(thumbs, { seed: "Echo-RecapAI" }).toDataUri();
    case "vector:prism":
      return createAvatar(shapes, { seed: "Prism-RecapAI" }).toDataUri();
    default:
      return null;
  }
}

export function resolveDisplayAvatarSrc(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (isVectorAvatarValue(trimmed)) {
    return renderVectorAvatarDataUri(trimmed);
  }
  return trimmed;
}
