"use client";

import { Clock, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useThemeMode,
  type ThemePreference,
} from "@/components/theme-provider";

const OPTIONS: {
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}[] = [
  { value: "auto", label: "Auto (Local Time)", Icon: Clock },
  { value: "day", label: "Day Mode", Icon: Sun },
  { value: "night", label: "Night Mode", Icon: Moon },
];

export function ThemeToggle({ className }: { className?: string }) {
  const { preference, resolvedTheme, setPreference } = useThemeMode();

  const statusHint =
    preference === "auto"
      ? `Auto (${resolvedTheme === "night" ? "Night" : "Day"} by local time · 6 AM–7 PM Day)`
      : `Manual override: ${preference === "night" ? "Night" : "Day"} mode`;

  return (
    <div
      role="group"
      aria-label="Theme mode"
      title={statusHint}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-white/70 dark:border-white/15 bg-white/55 dark:bg-white/[0.06] backdrop-blur-md p-0.5 shadow-xs",
        className
      )}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setPreference(value)}
            aria-label={label}
            aria-pressed={active}
            title={value === "auto" ? statusHint : label}
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-full transition-all cursor-pointer",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <Icon className="h-3 w-3" />
          </button>
        );
      })}
    </div>
  );
}
