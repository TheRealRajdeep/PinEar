import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
