import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker builds set NEXT_OUTPUT=standalone to get a self-contained server in
  // .next/standalone. Vercel builds leave it unset and behave exactly as before.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  allowedDevOrigins: ["blimp-numerous-stubbly.ngrok-free.dev"],
  images: {
    remotePatterns: [
      { hostname: "lh3.googleusercontent.com" },
      { hostname: "i1.sndcdn.com" },
      { hostname: "*.ytimg.com" },
    ],
  },
};

export default nextConfig;
