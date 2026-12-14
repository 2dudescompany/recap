import { redirect } from "next/navigation";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { getAgents } from "@/modules/agents/actions";
import { getMeetings } from "@/modules/meetings/actions";
import { getIsUserPro } from "@/lib/subscription-gating";
import { DashboardSidebar } from "@/modules/dashboard/ui/dashboard-sidebar";
import { DashboardNavbar } from "@/modules/dashboard/ui/dashboard-navbar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const [profile, agents, meetings, isPro] = await Promise.all([
    getCachedProfile(user.id),
    getAgents(),
    getMeetings(),
    getIsUserPro(user.id),
  ]);

  const userName =
    profile?.full_name ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.user_metadata?.user_name ||
    user.email?.split("@")[0] ||
    "User";
  const userEmail = profile?.email || user.email || "";
  const userAvatar = profile
    ? (profile.avatar_url ?? null)
    : user.user_metadata?.avatar_url || user.user_metadata?.picture || null;

  const runningMeetingsCount = meetings.filter(
    (m) =>
      m.status === "upcoming" ||
      m.status === "active" ||
      m.status === "processing"
  ).length;
  const sidebarMeetingsCount = isPro ? runningMeetingsCount : meetings.length;

  return (
    <div className="min-h-screen flex">
      <DashboardSidebar
        isPro={isPro}
        agentsCount={agents.length}
        meetingsCount={sidebarMeetingsCount}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <DashboardNavbar
          userName={userName}
          userEmail={userEmail}
          avatarUrl={userAvatar}
        />
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
