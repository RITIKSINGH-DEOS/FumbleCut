import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FumbleCut AI - Autonomous Voiceover Auto-Editor",
  description:
    "Eliminate fumbles, retakes, and dead air from raw speech recordings with sub-millisecond acoustic crossfade precision.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        data-gramm="false"
        data-gramm_editor="false"
        data-enable-grammarly="false"
        className="min-h-screen bg-studio-950 text-slate-100 antialiased selection:bg-emerald-500/20 selection:text-emerald-300"
      >
        {children}
      </body>
    </html>
  );
}
