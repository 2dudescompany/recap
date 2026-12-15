import { redirect } from "next/navigation";
import { getCachedProfile, getCachedUser } from "@/lib/request-cache";
import { getAgents } from "@/modules/agents/actions";
import { getMeetings } from "@/modules/meetings/actions";
import { getIsUserPro } from "@/lib/subscription-gating";
import { DashboardOverview } from "@/modules/dashboard/ui/dashboard-overview";

export default async function DashboardPage() {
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
    user.email?.split("@")[0] ||
    "User";

  const userAvatar = profile
    ? (profile.avatar_url ?? null)
    : (user.user_metadata?.avatar_url as string | undefined) ||
      (user.user_metadata?.picture as string | undefined) ||
      null;

  return (
    <DashboardOverview
      userId={user.id}
      userName={userName}
      userAvatar={userAvatar}
      agents={agents}
      meetings={meetings}
      isPro={isPro}
    />
  );
}
