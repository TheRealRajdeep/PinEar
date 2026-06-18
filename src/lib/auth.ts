import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./prisma";
import { generateUniqueUsername } from "./username-generator";

const baseAdapter = PrismaAdapter(prisma);

export const authOptions: NextAuthOptions = {
  adapter: {
    ...baseAdapter,
    createUser: async (data: { name?: string | null; email: string; emailVerified?: Date | null; image?: string | null }) => {
      const username = await generateUniqueUsername();
      return prisma.user.create({
        data: {
          ...data,
          username,
          avatarUrl: data.image,
          displayName: data.name,
        },
      });
    },
  } as NextAuthOptions["adapter"],
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
        session.user.username = (user as { username: string }).username;
      }
      return session;
    },
  },
  pages: {
    signIn: "/signin",
    newUser: "/onboarding",
  },
};
