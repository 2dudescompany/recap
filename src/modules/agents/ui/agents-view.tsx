"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Plus, Trash2 } from "lucide-react";
import type { Agent } from "@/types/database";
import { deleteAgent } from "@/modules/agents/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { CreateAgentDialog } from "@/modules/agents/ui/create-agent-dialog";

interface AgentsViewProps {
  agents: Agent[];
  isPro: boolean;
}

export function AgentsView({ agents, isPro }: AgentsViewProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(agentId: string) {
    setDeletingId(agentId);
    await deleteAgent(agentId);
    setDeletingId(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Agents</h1>
          <p className="text-sm text-muted-foreground">
            Customize AI personas with tailored coaching, tutoring, or
            interview instructions.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="secondary">
            {isPro
              ? `Pro Plan: ${agents.length} / 10 Agents`
              : `Free Plan: ${agents.length} / 1 Agent`}
          </Badge>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            New Agent
          </Button>
        </div>
      </div>

      {agents.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 flex flex-col items-center text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center">
              <Bot className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold">No AI agents yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm">
                Create your first custom agent—such as a startup coach, language
                tutor, or mock interviewer.
              </p>
            </div>
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Create your first agent
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <Card key={agent.id} className="flex flex-col justify-between">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <GeneratedAvatar seed={agent.name} className="h-10 w-10" />
                  <div className="min-w-0">
                    <CardTitle className="text-base truncate">
                      {agent.name}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Custom AI Persona
                    </CardDescription>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={deletingId === agent.id}
                  onClick={() => handleDelete(agent.id)}
                  title="Delete agent"
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                </Button>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground line-clamp-4">
                  {agent.instructions}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CreateAgentDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
