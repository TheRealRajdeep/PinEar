-- CreateTable
CREATE TABLE "ClipExclusion" (
    "id" TEXT NOT NULL,
    "clipId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "ClipExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClipExclusion_userId_idx" ON "ClipExclusion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ClipExclusion_clipId_userId_key" ON "ClipExclusion"("clipId", "userId");

-- AddForeignKey
ALTER TABLE "ClipExclusion" ADD CONSTRAINT "ClipExclusion_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "Clip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
