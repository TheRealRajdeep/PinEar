import type { Metadata } from "next";
import localFont from "next/font/local";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import "./globals.css";

const halvar = localFont({
  src: [
    {
      path: "../../public/fonts/halvar-mittel.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/halvar-mittel.woff",
      weight: "400",
      style: "normal",
    },
  ],
  variable: "--font-halvar",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MusicClips",
  description: "Share song clips from Spotify, SoundCloud, and YouTube Music",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${halvar.variable} h-full antialiased dark`}>
      <body className="min-h-full bg-black text-white font-sans">
        <SessionProvider>
          <QueryProvider>{children}</QueryProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
