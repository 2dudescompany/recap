"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { createAgent } from "@/modules/agents/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GeneratedAvatar } from "@/components/generated-avatar";

interface CreateAgentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}

const PRESET_TEMPLATES = [
  {
    name: "Startup Hustle Coach",
    instructions:
      "You are an energetic Y-Combinator-style startup coach. Ask tough questions about distribution, unit economics, and customer discovery. Keep advice tactical and concise.",
  },
  {
    name: "Spanish Fluency Tutor",
    instructions:
      "You are a friendly bilingual Spanish tutor. Converse naturally in Spanish at an intermediate pace, gently correct grammar mistakes, and introduce useful idioms.",
  },
  {
    name: "Staff Engineer Interviewer",
    instructions:
      "You are a senior systems architecture interviewer. Conduct a realistic 30-minute system design mock interview, probing scalability, tradeoffs, and failure modes.",
  },
];

export function CreateAgentDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateAgentDialogProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUpgradeRequired(false);
    setSubmitting(true);

    const res = await createAgent({ name, instructions });
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      setUpgradeRequired(Boolean(res.upgradeRequired));
      return;
    }

    setName("");
    setInstructions("");
    onOpenChange(false);
    onCreated?.();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create AI Agent</DialogTitle>
          <DialogDescription>
            Define a specialized AI persona for your real-time video calls.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 pt-1">
          <GeneratedAvatar
            seed={name || "New Agent"}
            className="h-12 w-12"
          />
          <div className="flex flex-wrap gap-1.5">
            {PRESET_TEMPLATES.map((tpl) => (
              <Button
                key={tpl.name}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setName(tpl.name);
                  setInstructions(tpl.instructions);
                }}
              >
                <Sparkles className="h-3 w-3 text-emerald-600" />
                {tpl.name}
              </Button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="agent-name">Agent Name</Label>
            <Input
              id="agent-name"
              placeholder="e.g. UPSC Interview Coach"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="agent-instructions">System Instructions</Label>
            <Textarea
              id="agent-instructions"
              placeholder="Describe how this AI agent should coach, interview, or assist (e.g. mock UPSC or campus placement interview)..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={5}
              required
            />
          </div>

          {error && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive space-y-2">
              <p>{error}</p>
              {upgradeRequired && (
                <Button asChild size="sm" variant="default">
                  <Link href="/upgrade">Upgrade to Pro</Link>
                </Button>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create Agent"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
