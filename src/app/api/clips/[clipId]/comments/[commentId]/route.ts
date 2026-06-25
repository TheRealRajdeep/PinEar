import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { counterDecr, cacheInvalidateMany } from "@/lib/redis";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ clipId: string; commentId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clipId, commentId } = await params;

  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { userId: true, clip: { select: { userId: true } } },
  });

  if (!comment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const isCommentAuthor = comment.userId === session.user.id;
  const isClipOwner = comment.clip.userId === session.user.id;

  if (!isCommentAuthor && !isClipOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.comment.delete({ where: { id: commentId } });

  counterDecr(`stats:comments:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ deleted: true });
}
