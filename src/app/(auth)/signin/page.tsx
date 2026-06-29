"use client";

import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import { useHaptics } from "@/hooks/useHaptics";

export default function SignInPage() {
  const { tap } = useHaptics();
  const { data: session, status } = useSession();
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const words = ["Clip", "Trim", "Share"];
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/feed");
    }
  }, [status, router]);

  useEffect(() => {
    const interval = setInterval(() => {
      setWordIndex((i) => (i + 1) % words.length);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  if (status === "loading" || status === "authenticated") {
    return <div className="min-h-screen" />;
  }

  return (
    <div className="h-screen flex flex-col lg:flex-row relative overflow-hidden">
      {/* Mobile: video background */}
      <video
        ref={videoRef}
        src="/signup-video.mp4"
        autoPlay
        muted
        loop
        playsInline
        className="absolute inset-0 w-full h-full object-cover lg:hidden"
      />
      <div className="absolute inset-0 bg-black/70 lg:hidden" />

      {/* Left side — sign-in */}
      <div className="relative z-10 flex-1 flex flex-col h-full">
        {/* Centered sign-in content */}
        <div className="flex-1 flex items-center justify-center px-6 lg:px-12">
          <motion.div
            className="w-full max-w-sm"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="mb-6 flex items-center gap-4"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.1, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            >
              <Image
                src="/logo.png"
                alt="PinEar"
                width={72}
                height={72}
                className="rounded-2xl"
              />
              <span className="font-bold text-4xl decoration-transparent" style={{
                backgroundImage: "linear-gradient(to top, rgba(139, 92, 246, 0.35) 35%, transparent 35%)",
              }}>
                PinEar
              </span>
            </motion.div>

            <motion.h1
              className="text-4xl lg:text-5xl font-bold tracking-tight leading-[1.1] mb-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
            >
              Share the songs
              <br />
              you love
            </motion.h1>
            <motion.p
              className="text-muted text-[15px] mb-10 flex items-center gap-1.5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 }}
            >
              <span className="relative inline-flex w-[4.2ch] justify-end overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={words[wordIndex]}
                    className="text-accent font-medium"
                    initial={{ y: 16, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -16, opacity: 0 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {words[wordIndex]}
                  </motion.span>
                </AnimatePresence>
              </span>
              your favorite moments
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
            >
              <button
                onClick={() => {
                  tap();
                  signIn("google", { callbackUrl: "/feed" });
                }}
                className="w-full flex items-center justify-center gap-3 bg-white text-black font-medium
                  py-3.5 px-4 rounded-xl hover:bg-gray-100 active:scale-[0.98] transition-all duration-150 cursor-pointer"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* Right side — video (desktop only) */}
      <div className="hidden lg:block w-[55%] p-3 pl-0">
        <motion.div
          className="relative w-full h-full rounded-2xl overflow-hidden border border-border"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
        >
          <video
            src="/signup-video.mp4"
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        </motion.div>
      </div>
    </div>
  );
}
