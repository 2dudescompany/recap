export interface FounderProfile {
  id: string;
  name: string;
  role: string;
  bio: string;
  highlights: string[];
}

/**
 * Edit each founder's `name`, `role`, `bio`, and `highlights` below.
 */
export const FOUNDERS: readonly FounderProfile[] = [
  {
    id: "founder-1",
    name: "Aryan Patil",
    role: "Co-Founder • AI & Architecture",
    bio: "Leads AI pipeline design, conversational agents, and automated summarization workflows for Recap AI.",
    highlights: ["AI Systems", "Next.js", "Product"],
  },
  {
    id: "founder-2",
    name: "Raj Khandare",
    role: "Co-Founder • Full-Stack & Real-Time Video",
    bio: "Architects live video calling, transcription pipelines, Supabase security, and backend APIs.",
    highlights: ["WebRTC", "Supabase", "APIs"],
  },
  {
    id: "founder-3",
    name: "Sushant Dalavi",
    role: "Co-Founder • Frontend & Experience",
    bio: "Designs the frosted glass interface, interactive study questionnaires, and responsive user flows.",
    highlights: ["UI/UX", "TypeScript", "Design"],
  },
];
