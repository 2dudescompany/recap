import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Recap AI — AI Video Calls, Summaries & Study Questionnaires",
  description:
    "Conduct real-time AI video sessions with custom personas and automatically turn conversations into structured summaries, transcripts, and questionnaires.",
};

const themeInitScript = `
(function() {
  try {
    var pref = localStorage.getItem('recap-ai-theme-mode');
    var hour = new Date().getHours();
    var isNight = pref === 'night' || (pref !== 'day' && (hour < 6 || hour >= 19));
    if (isNight) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
