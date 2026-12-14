"use client";

import { useMemo } from "react";
import { createAvatar } from "@dicebear/core";
import { botttsNeutral, initials } from "@dicebear/collection";
import { cn } from "@/lib/utils";

interface GeneratedAvatarProps {
  seed: string;
  variant?: "botttsNeutral" | "initials";
  className?: string;
}

export function GeneratedAvatar({
  seed,
  variant = "botttsNeutral",
  className,
}: GeneratedAvatarProps) {
  const dataUri = useMemo(() => {
    const avatar =
      variant === "botttsNeutral"
        ? createAvatar(botttsNeutral, { seed })
        : createAvatar(initials, { seed, fontWeight: 600, fontSize: 40 });
    return avatar.toDataUri();
  }, [seed, variant]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={dataUri}
      alt={seed}
      className={cn("h-9 w-9 shrink-0 rounded-full object-cover border", className)}
    />
  );
}
