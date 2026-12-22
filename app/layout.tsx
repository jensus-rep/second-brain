import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import "./visual-workspace.css";
import "./reading-workspace.css";
import "./mobile-navigation.css";
import "./mobile-reader.css";
import "./mobile-learning.css";
import "./topic-hierarchy.css";
import "./workspace-redesign.css";
import "./learning-overview.css";
import "./learning-tutor.css";
import "./daily-package.css";
import "./exam-simulation.css";
import "./workspace-composition.css";
import "./learning-transitions.css";
import "./flashcard-transitions.css";
import "./glossary.css";
import "./atlas.css";
import "./kette.css";
import "./workspace-ui.css";
import "./study.css";
import "./thinking.css";

const geist = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-geist", display: "swap" });

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Second Brain · Dein Wissensatelier",
  description: "Dein persönlicher Ort für Wissen, neue Verbindungen und eigene Lernpfade.",
  icons: {
    icon: { url: "/brand/second-brain-mark.svg", type: "image/svg+xml" },
    shortcut: "/brand/second-brain-mark.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" className={geist.variable}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
