import { z } from "zod";

export const usernameSchema = z
  .string()
  .min(3, "Username must be at least 3 characters")
  .max(20, "Username must be at most 20 characters")
  .regex(
    /^[a-zA-Z0-9_]+$/,
    "Username can only contain letters, numbers, and underscores"
  );

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  displayName: z.string().max(50).optional(),
  bio: z.string().max(160).optional(),
  avatarUrl: z.string().url().optional().nullable(),
  isPrivate: z.boolean().optional(),
});

export const createClipSchema = z.object({
  caption: z.string().max(500).optional(),
  isCloseFriendsOnly: z.boolean().default(false),
  excludedUsernames: z.array(z.string()).max(50).default([]),
  tracks: z
    .array(
      z.object({
        platform: z.enum(["SOUNDCLOUD", "YOUTUBE_MUSIC"]),
        externalId: z.string(),
        title: z.string(),
        artist: z.string(),
        albumName: z.string().optional(),
        albumArtUrl: z.string().optional().nullable(),
        previewUrl: z.string().optional().nullable(),
        sourceUrl: z.string().optional().nullable(),
        durationMs: z.number().int().positive(),
        startMs: z.number().int().min(0),
        endMs: z.number().int().min(1),
        displayOrder: z.number().int().min(0).default(0),
        waveformBars: z.array(z.number()).optional(),
      })
    )
    .min(1, "At least one track is required")
    .max(5, "Maximum 5 tracks per clip")
    .refine(
      (tracks) => tracks.every((t) => t.endMs > t.startMs),
      { message: "endMs must be greater than startMs" }
    ),
});

export const commentSchema = z.object({
  content: z.string().min(1).max(500),
});
