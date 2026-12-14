"use client";

import { Sparkles } from "lucide-react";
import { FOUNDERS } from "@/lib/founders";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const FOUNDER_LAYOUT_CLASSES = [
  "lg:col-start-1 lg:col-span-5",
  "lg:col-start-7 lg:col-span-5 lg:mt-20",
  "lg:col-start-3 lg:col-span-5 lg:-mt-4",
] as const;

export function AboutView() {
  return (
    <div className="relative space-y-16 pb-16">
      {/* Opening open-canvas header */}
      <header className="max-w-3xl space-y-4 pt-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          <Sparkles className="h-3.5 w-3.5" />
          <span>About Recap AI</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
          Turning sprawling conversations and learning sessions into structured
          clarity.
        </h1>
        <p className="text-base text-muted-foreground leading-relaxed">
          Built to bridge real-time AI dialogue with effortless retention—without
          forcing learners and teams to scrub through hours of recordings.
        </p>
      </header>

      {/* Flowing divider */}
      <div className="h-px w-full max-w-4xl bg-gradient-to-r from-primary/40 via-border to-transparent" />

      {/* Open editorial Our Mission section (no box) */}
      <section className="max-w-4xl space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            Our Mission &amp; Problem Statement
          </p>
          <h2 className="text-2xl font-semibold tracking-tight">
            Why We Built This
          </h2>
        </div>

        <div className="space-y-4 text-[15px] sm:text-base text-foreground/85 leading-relaxed pl-5 border-l-2 border-primary/45">
          <p>
            The rapid growth of digital content, online learning platforms, and
            multimedia communication has dramatically increased the need for
            efficient tools to process and understand large volumes of spoken
            and visual information.
          </p>
          <p className="text-muted-foreground">
            Traditional methods of reviewing lengthy videos, audio recordings,
            and study materials demand considerable time and manual effort just
            to surface key concepts, organize structured notes, and draft
            meaningful practice questions.
          </p>
          <p>
            Artificial Intelligence creates a direct opportunity to automate this
            heavy lifting—transforming raw dialogue into clear, retrievable
            knowledge. <strong className="font-semibold">Recap AI</strong> is
            designed around that exact gap: combining live interactive AI video
            personas with automated summaries, timestamped transcripts, custom
            assessment questionnaires, and post-session Q&amp;A so anyone can
            review, verify understanding, and learn faster.
          </p>
        </div>

        {/* Flowing typographic pillars (open canvas, no boxes) */}
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Real-time AI Video Personas
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Automated Summaries &amp; Transcripts
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Interactive Questionnaires &amp; Q&amp;A
          </span>
        </div>
      </section>

      {/* Flowing divider */}
      <div className="h-px w-full max-w-4xl bg-gradient-to-r from-transparent via-primary/35 to-transparent" />

      {/* Staggered non-linear Founders section */}
      <section className="relative space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            The Team
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            Meet the Founders
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Three builders shaping Recap AI across conversational intelligence,
            real-time communication, and glass-crafted interfaces.
          </p>
        </div>

        {/* Subtle flowing path connecting the staggered founder cards on desktop */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 540"
          fill="none"
          className="hidden lg:block pointer-events-none absolute inset-x-0 top-24 w-full h-[460px] opacity-35"
        >
          <path
            d="M 180 70 C 480 30, 560 190, 740 185 C 900 180, 760 380, 430 410"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="6 8"
            className="text-primary"
          />
        </svg>

        {/* Non-linear 12-column staggered layout: ONLY the 3 founders sit inside boxes */}
        <div className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-y-10 items-start">
          {FOUNDERS.map((founder, idx) => (
            <Card
              key={founder.id}
              className={`flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1 ${
                FOUNDER_LAYOUT_CLASSES[idx] ?? "lg:col-span-5"
              } ${idx === 2 ? "md:col-span-2 md:max-w-md md:mx-auto lg:max-w-none" : ""}`}
            >
              <CardHeader className="text-center space-y-1.5 pb-3">
                <CardTitle className="text-lg">{founder.name}</CardTitle>
                <CardDescription className="text-xs font-medium text-primary">
                  {founder.role}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 text-center flex-1">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {founder.bio}
                </p>
                <p className="text-xs font-medium text-foreground/70 tracking-wide">
                  {founder.highlights.join(" • ")}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
