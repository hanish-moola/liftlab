import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { APP_NAME, APP_TAGLINE } from "../config/app";
import localFont from "next/font/local";
import { initializeAppearance } from "../components/theme";
import "./globals.css";

const jost = localFont({
  src: "./Jost.ttf",
  weight: "300 500",
  variable: "--jost",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_TAGLINE} Replay past workouts with sample friends. Play points only.`,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={jost.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initializeAppearance }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
