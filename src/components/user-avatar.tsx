"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { resolveDisplayAvatarSrc } from "@/lib/vector-avatars";

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  className?: string;
  textClassName?: string;
}

function getInitials(rawName: string): string {
  const cleaned = rawName.trim();
  if (!cleaned) return "U";

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  return cleaned.slice(0, 2).toUpperCase();
}

const FALLBACK_GRADIENTS = [
  "from-emerald-600 to-teal-700",
  "from-teal-600 to-cyan-700",
  "from-sky-600 to-indigo-700",
  "from-emerald-500 to-green-700",
  "from-cyan-600 to-blue-700",
];

function getGradientForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_GRADIENTS[hash % FALLBACK_GRADIENTS.length];
}

export function UserAvatar({
  name,
  avatarUrl,
  className,
  textClassName,
}: UserAvatarProps) {
  const [imageError, setImageError] = useState(false);

  const resolvedSrc = useMemo(
    () => resolveDisplayAvatarSrc(avatarUrl),
    [avatarUrl]
  );

  useEffect(() => {
    setImageError(false);
  }, [resolvedSrc]);

  const initials = useMemo(() => getInitials(name), [name]);
  const gradient = useMemo(() => getGradientForName(name || "User"), [name]);

  if (resolvedSrc && !imageError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={resolvedSrc}
        alt={name}
        onError={() => setImageError(true)}
        className={cn(
          "h-9 w-9 shrink-0 rounded-full object-cover border border-white/60 dark:border-white/15 bg-muted",
          className
        )}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={name}
      className={cn(
        "h-9 w-9 shrink-0 rounded-full bg-gradient-to-br text-white font-semibold flex items-center justify-center select-none border border-white/50 dark:border-white/15 shadow-xs",
        gradient,
        className
      )}
    >
      <span className={cn("text-xs leading-none tracking-tight", textClassName)}>
        {initials}
      </span>
    </div>
  );
}
