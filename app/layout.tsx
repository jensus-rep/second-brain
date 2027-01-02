import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import "./visual-workspace.css";
import "./reading-workspace.css";
import "./mobile-reader.css";
import "./mobile-learning.css";
import "./topic-hierarchy.css";
import "./workspace-redesign.css";
import "./learning-tutor.css";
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
import "./shell.css";
import "./views.css";
import "./diagrams.css";
import "./drawing-motion.css";
import "./sprache.css";
import "./lektion.css";
import "./history.css";
import "./guided-reading.css";
import "./elektronik.css";
import "./einstieg.css";
import "./handy.css";

const geist = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-geist", display: "swap" });

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export const metadata: Metadata = {
  title: "Second Brain",
  applicationName: "Second Brain",
  appleWebApp: { capable: true, title: "Second Brain", statusBarStyle: "default" },
  description: "Dein persönlicher Ort für Wissen, neue Verbindungen und eigene Lernpfade.",
  icons: {
    icon: { url: "/brand/icon.svg", type: "image/svg+xml" },
    shortcut: "/brand/icon.svg",
    apple: { url: "/brand/apple-touch-icon.png", sizes: "180x180" },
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
