import { redirect } from "next/navigation";
import { getCachedUser } from "@/lib/request-cache";
import { getAgents } from "@/modules/agents/actions";
import { getIsUserPro } from "@/lib/subscription-gating";
import { AgentsView } from "@/modules/agents/ui/agents-view";

export default async function AgentsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/login");
  }

  const [agents, isPro] = await Promise.all([
    getAgents(),
    getIsUserPro(user.id),
  ]);

  return <AgentsView agents={agents} isPro={isPro} />;
}
