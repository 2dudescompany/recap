"use client";

import Link from "next/link";
import { LogOut, Video } from "lucide-react";
import { logout } from "@/modules/auth/actions";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { ThemeToggle } from "@/components/theme-toggle";

interface DashboardNavbarProps {
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
}

export function DashboardNavbar({
  userName,
  userEmail,
  avatarUrl,
}: DashboardNavbarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-white/80 dark:border-white/14 bg-white/42 dark:bg-white/[0.04] backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_-1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)] px-4 md:px-6 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <Link href="/" className="md:hidden flex items-center gap-2 font-bold">
          <Video className="h-5 w-5 text-primary" />
          <span>Recap AI</span>
        </Link>
        <div className="flex md:hidden items-center gap-3 text-xs text-muted-foreground">
          <Link href="/meetings" className="hover:text-foreground">
            Meetings
          </Link>
          <Link href="/agents" className="hover:text-foreground">
            Agents
          </Link>
          <Link href="/profile" className="hover:text-foreground">
            Profile
          </Link>
          <Link href="/about" className="hover:text-foreground">
            About
          </Link>
          <Link href="/upgrade" className="hover:text-foreground">
            Upgrade
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <ThemeToggle />

        <Link
          href="/profile"
          title="Profile & Avatar Settings"
          className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2.5 hover:bg-muted/70 transition-colors"
        >
          <UserAvatar
            name={userName}
            avatarUrl={avatarUrl}
            className="h-8 w-8"
          />
          <div className="hidden sm:block text-right leading-tight">
            <p className="text-sm font-medium">{userName}</p>
            <p className="text-xs text-muted-foreground">{userEmail}</p>
          </div>
        </Link>

        <form action={logout}>
          <Button type="submit" variant="ghost" size="icon" title="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </header>
  );
}
