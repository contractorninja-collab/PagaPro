import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { getCompanyAssetStorage, safeDeleteAsset } from "@/lib/company-asset-storage";
import { avatarUrlFor } from "@/modules/account/services/avatar-url";

export { avatarUrlFor };

/**
 * Profile photos. The browser crops (round, LinkedIn-style) and uploads a
 * square; the server never trusts that square. It is decoded and re-encoded
 * here, which also drops EXIF — a phone photo carries the GPS position of
 * wherever it was taken, and that must not end up on the server.
 */

/** The cropped square the browser sends is ~50–150 KB; this only stops abuse. */
export const AVATAR_MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
/** Stored edge in pixels: sharp at 2× for the largest place it is drawn (88 px). */
export const AVATAR_EDGE_PX = 256;

const AVATAR_PREFIX = (userId: string) => `users/${userId}/avatar/`;

export function avatarStorageKey(userId: string): string {
  return `${AVATAR_PREFIX(userId)}${randomUUID()}.webp`;
}

/** A key may only ever be served or deleted under its own user's prefix. */
export function isAvatarKeyOf(userId: string, key: string): boolean {
  return key.startsWith(AVATAR_PREFIX(userId)) && !key.includes("..");
}

export type AvatarErrorCode = "TOO_LARGE" | "NOT_AN_IMAGE";

export async function normalizeAvatar(
  bytes: Buffer,
): Promise<{ ok: true; bytes: Buffer } | { ok: false; code: AvatarErrorCode }> {
  if (bytes.length === 0) return { ok: false, code: "NOT_AN_IMAGE" };
  if (bytes.length > AVATAR_MAX_UPLOAD_BYTES) return { ok: false, code: "TOO_LARGE" };
  try {
    const source = sharp(bytes, { failOn: "error", limitInputPixels: 40_000_000 });
    const meta = await source.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
      return { ok: false, code: "NOT_AN_IMAGE" };
    }
    const out = await source
      .rotate()
      .resize(AVATAR_EDGE_PX, AVATAR_EDGE_PX, { fit: "cover", position: "centre" })
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .webp({ quality: 82 })
      .toBuffer();
    return { ok: true, bytes: out };
  } catch {
    return { ok: false, code: "NOT_AN_IMAGE" };
  }
}

export async function setUserAvatar(
  userId: string,
  raw: Buffer,
): Promise<{ ok: true; url: string } | { ok: false; code: AvatarErrorCode | "NOT_FOUND" }> {
  const normalized = await normalizeAvatar(raw);
  if (!normalized.ok) return normalized;

  const previous = await prisma.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
  if (!previous) return { ok: false, code: "NOT_FOUND" };

  const key = avatarStorageKey(userId);
  await getCompanyAssetStorage().put(key, normalized.bytes, { contentType: "image/webp" });
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { avatarKey: key, avatarUpdatedAt: new Date() },
    select: { id: true, avatarKey: true, avatarUpdatedAt: true },
  });
  // The old photo is not a record of anything: reclaim it, best effort.
  if (previous.avatarKey && isAvatarKeyOf(userId, previous.avatarKey)) {
    await safeDeleteAsset(previous.avatarKey);
  }
  return { ok: true, url: avatarUrlFor(updated)! };
}

export async function removeUserAvatar(userId: string): Promise<void> {
  const previous = await prisma.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
  if (!previous?.avatarKey) return;
  await prisma.user.update({
    where: { id: userId },
    data: { avatarKey: null, avatarUpdatedAt: new Date() },
  });
  if (isAvatarKeyOf(userId, previous.avatarKey)) await safeDeleteAsset(previous.avatarKey);
}

/**
 * Who may see a person's photo: themselves, and anyone working in a company
 * that person belongs to — as a member (colleague in the app) or as an
 * employee linked to a login (the coming employee portal). Nobody else: a
 * photo is personal data, and user ids must not be a way to browse faces.
 */
export async function canViewAvatar(
  viewerUserId: string,
  viewerCompanyId: string,
  targetUserId: string,
): Promise<boolean> {
  if (viewerUserId === targetUserId) return true;
  const [member, employee] = await Promise.all([
    prisma.userCompanyMembership.findFirst({
      where: { userId: targetUserId, companyId: viewerCompanyId, isActive: true },
      select: { id: true },
    }),
    prisma.employee.findFirst({
      where: { userId: targetUserId, companyId: viewerCompanyId },
      select: { id: true },
    }),
  ]);
  return member != null || employee != null;
}
