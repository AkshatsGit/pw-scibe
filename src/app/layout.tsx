import type { Metadata } from "next";
import { Geist, Geist_Mono, Caveat, Kalam, Patrick_Hand } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  weight: ["600", "700"],
});

const kalam = Kalam({
  variable: "--font-kalam",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const patrickHand = Patrick_Hand({
  variable: "--font-patrick",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "PW-Scribe AI — Automated Lecture Annotation Studio",
  description:
    "Physics Wallah Automated Educational Annotation Studio with Gemini Multimodal Teacher & TensorFlow.js Self-Learning Student Engine.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${caveat.variable} ${kalam.variable} ${patrickHand.variable} bg-[#09090B] text-[#FAFAFA] antialiased selection:bg-[#5A4BDA] selection:text-white`}
      >
        {children}
      </body>
    </html>
  );
}
