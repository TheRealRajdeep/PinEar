-- AlterEnum
ALTER TYPE "Platform" RENAME TO "Platform_old";
CREATE TYPE "Platform" AS ENUM ('SOUNDCLOUD', 'YOUTUBE_MUSIC');
ALTER TABLE "ClipTrack" ALTER COLUMN "platform" TYPE "Platform" USING ("platform"::text::"Platform");
DROP TYPE "Platform_old";
