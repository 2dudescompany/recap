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
  { value: "auto", label: "Auto", Icon: Clock },
  { value: "day", label: "Day", Icon: Sun },
  { value: "night", label: "Night", Icon: Moon },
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
        "inline-flex items-center rounded-full border border-white/50 dark:border-white/15 bg-white/60 dark:bg-white/5 backdrop-blur-md p-0.5 shadow-xs",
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
            aria-pressed={active}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-all cursor-pointer",
              active
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
