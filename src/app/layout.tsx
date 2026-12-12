import type { Metadata } from "next";
import { Caveat, Fraunces, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const hand = Caveat({ variable: "--hand", subsets: ["latin"], weight: "600" });
const editorial = Fraunces({ variable: "--editorial", subsets: ["latin"], weight: "500", style: ["normal", "italic"] });
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Job Alerts — Your personal job shortlist",
    template: "%s · Job Alerts",
  },
  description:
    "Compare jobs with your CV, check requirements and track applications from one shortlist.",
  metadataBase: new URL("https://job-alerts-app-three.vercel.app"),
};

// Runs before first paint: applies a saved theme choice so there's no flash of
// the wrong theme on load. With no saved choice it does nothing and the CSS
// default takes over (light, with a prefers-color-scheme:dark fallback).
const THEME_INIT = `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${hand.variable} ${editorial.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
