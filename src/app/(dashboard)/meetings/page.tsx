import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/request-cache";
import { getAgents } from "@/modules/agents/actions";
import { getMeetings } from "@/modules/meetings/actions";
import { getIsUserPro } from "@/lib/subscription-gating";
import { MeetingsView } from "@/modules/meetings/ui/meetings-view";

export default async function MeetingsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const [meetings, agents, isPro] = await Promise.all([
    getMeetings(),
    getAgents(),
    getIsUserPro(user.id),
  ]);

  return (
    <MeetingsView
      meetings={meetings}
      agents={agents}
      isPro={isPro}
      currentUserId={user.id}
    />
  );
}
