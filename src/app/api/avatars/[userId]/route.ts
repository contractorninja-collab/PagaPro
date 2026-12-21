import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCompanyAssetStorage } from "@/lib/company-asset-storage";
import { canViewAvatar, isAvatarKeyOf } from "@/modules/account/services/avatar-service";
import { companyContextHttpError, getCompanyContext } from "@/server/company-context";

/**
 * A person's profile photo. Visible to themselves and to people working in a
 * company they belong to; anyone else gets the same 404 as a missing photo,
 * so the route cannot be used to learn which ids exist.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const ctx = await getCompanyContext();
  if (!ctx.ok) return companyContextHttpError(ctx.reason);
  const { userId } = await params;

  const notFound = () => new NextResponse(null, { status: 404 });
  if (!(await canViewAvatar(ctx.context.user.id, ctx.context.companyId, userId))) return notFound();

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
  if (!user?.avatarKey || !isAvatarKeyOf(userId, user.avatarKey)) return notFound();

  let bytes: Buffer;
  try {
    bytes = await getCompanyAssetStorage().get(user.avatarKey);
  } catch {
    return notFound();
  }

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      // The URL carries the photo's version, so it can be cached for good —
      // privately: it sat behind a login.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
