import { Video } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 md:p-10 relative">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-3xl overflow-hidden border border-white/60 dark:border-white/12 bg-card backdrop-blur-2xl shadow-[0_20px_60px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        <div className="p-6 md:p-10 flex flex-col justify-center">
          {children}
        </div>
        <div className="hidden md:flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-emerald-800/95 via-emerald-950 to-slate-950 p-10 text-white backdrop-blur-xl">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shadow-lg">
            <Video className="h-7 w-7 text-emerald-300" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight">Recap AI</h2>
          <p className="text-sm text-emerald-100/80 text-center max-w-xs leading-relaxed">
            Real-time AI video conversations with automated summaries,
            searchable transcripts, questionnaires, and instant Q&amp;A.
          </p>
        </div>
      </div>
    </div>
  );
}
