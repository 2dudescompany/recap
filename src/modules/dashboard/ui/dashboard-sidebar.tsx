"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Crown, Info, LayoutDashboard, Rocket, User, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { FREE_TIER_LIMITS, PRO_TIER_LIMITS } from "@/lib/plan-limits";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface DashboardSidebarProps {
  isPro: boolean;
  agentsCount: number;
  meetingsCount: number;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/meetings", label: "Meetings", icon: Video },
  { href: "/agents", label: "AI Agents", icon: Bot },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/about", label: "About Us", icon: Info },
  { href: "/upgrade", label: "Upgrade", icon: Crown },
];

export function DashboardSidebar({
  isPro,
  agentsCount,
  meetingsCount,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    for (const item of NAV_ITEMS) {
      router.prefetch(item.href);
    }
  }, [router]);

  const activeHref = pendingHref ?? pathname;
  const agentsLimit = isPro ? PRO_TIER_LIMITS.agents : FREE_TIER_LIMITS.agents;
  const meetingsLimit = isPro
    ? PRO_TIER_LIMITS.meetings
    : FREE_TIER_LIMITS.meetings;
  const agentsPct = Math.min(100, Math.round((agentsCount / agentsLimit) * 100));
  const meetingsPct = Math.min(
    100,
    Math.round((meetingsCount / meetingsLimit) * 100)
  );

  return (
    <aside className="hidden md:flex md:w-64 md:flex-col border-r border-white/80 dark:border-white/14 bg-white/42 dark:bg-white/[0.04] backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_-1px_0_0_rgba(255,255,255,0.85)] dark:shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)]">
      <div className="h-16 px-6 flex items-center gap-2.5 border-b border-white/70 dark:border-white/10">
        <div className="h-8 w-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
          <Video className="h-4 w-4" />
        </div>
        <span className="font-bold text-lg tracking-tight">Recap AI</span>
      </div>

      <nav className="flex-1 p-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? activeHref === "/"
              : activeHref.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onMouseEnter={() => router.prefetch(item.href)}
              onFocus={() => router.prefetch(item.href)}
              onClick={() => {
                if (item.href !== pathname) {
                  setPendingHref(item.href);
                }
              }}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all",
                isActive
                  ? "bg-accent text-accent-foreground border border-emerald-500/25 dark:border-emerald-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-none"
                  : "text-muted-foreground hover:bg-white/60 dark:hover:bg-white/[0.07] hover:text-foreground border border-transparent"
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 space-y-3">
        <Separator className="dark:bg-white/10" />
        <div className="rounded-2xl border border-white/85 dark:border-white/14 bg-white/50 dark:bg-white/[0.05] backdrop-blur-xl p-3.5 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_16px_rgba(15,23,42,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <Rocket className="h-3.5 w-3.5 text-primary" />
              {isPro ? "Pro Plan" : "Free Trial"}
            </span>
            <Badge variant={isPro ? "default" : "secondary"}>
              {isPro ? "Pro" : "Free"}
            </Badge>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="space-y-1">
              <div className="flex justify-between font-medium text-foreground/90">
                <span>
                  {agentsCount}/{agentsLimit} Agents
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${agentsPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between font-medium text-foreground/90">
                <span>
                  {meetingsCount}/{meetingsLimit} Meetings
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${meetingsPct}%` }}
                />
              </div>
            </div>

            <Separator className="my-1 dark:bg-white/10" />

            <Link
              href="/upgrade"
              prefetch={true}
              className="block w-full text-center py-1 rounded-lg text-xs font-medium text-primary hover:bg-accent/70 transition-colors"
            >
              {isPro ? "Manage Plan" : "Upgrade"}
            </Link>
          </div>
        </div>
      </div>
    </aside>
  );
}
