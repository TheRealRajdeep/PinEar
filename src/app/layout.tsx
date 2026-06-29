import type { Metadata, Viewport } from "next";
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
  title: {
    default: "PinEar",
    template: "%s · PinEar",
  },
  description: "Share your favorite song moments with friends. Clip, trim, and share tracks from SoundCloud and YouTube Music.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
  openGraph: {
    title: "PinEar",
    description: "Share your favorite song moments with friends.",
    siteName: "PinEar",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "PinEar",
    description: "Share your favorite song moments with friends.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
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
