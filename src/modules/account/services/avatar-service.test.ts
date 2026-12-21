import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/company-asset-storage", () => ({
  getCompanyAssetStorage: () => ({}),
  safeDeleteAsset: async () => {},
}));

const { AVATAR_EDGE_PX, AVATAR_MAX_UPLOAD_BYTES, avatarStorageKey, isAvatarKeyOf, normalizeAvatar } =
  await import("@/modules/account/services/avatar-service");
const { avatarUrlFor } = await import("@/modules/account/services/avatar-url");

async function jpeg(width: number, height: number, withGps = false): Promise<Buffer> {
  let img = sharp({ create: { width, height, channels: 3, background: "#3366cc" } }).jpeg();
  if (withGps) img = img.withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "42/1 39/1 0/1" } });
  return img.toBuffer();
}

describe("normalizeAvatar", () => {
  it("re-encodes any photo to a 256 px WebP square", async () => {
    const res = await normalizeAvatar(await jpeg(512, 512));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const meta = await sharp(res.bytes).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([AVATAR_EDGE_PX, AVATAR_EDGE_PX]);
  });

  it("squares a non-square upload by cropping the centre", async () => {
    const res = await normalizeAvatar(await jpeg(800, 400));
    expect(res.ok && (await sharp(res.bytes).metadata()).width).toBe(AVATAR_EDGE_PX);
  });

  it("drops EXIF, so a phone photo's GPS position is not stored", async () => {
    const source = await jpeg(300, 300, true);
    expect((await sharp(source).metadata()).exif).toBeDefined();
    const res = await normalizeAvatar(source);
    expect(res.ok && (await sharp(res.bytes).metadata()).exif).toBeUndefined();
  });

  it("refuses what is not a photo, and oversized uploads", async () => {
    expect(await normalizeAvatar(Buffer.from("%PDF-1.7 not an image"))).toEqual({ ok: false, code: "NOT_AN_IMAGE" });
    expect(await normalizeAvatar(Buffer.alloc(0))).toEqual({ ok: false, code: "NOT_AN_IMAGE" });
    expect(await normalizeAvatar(Buffer.alloc(AVATAR_MAX_UPLOAD_BYTES + 1))).toEqual({ ok: false, code: "TOO_LARGE" });
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).gif().toBuffer();
    expect(await normalizeAvatar(gif)).toEqual({ ok: false, code: "NOT_AN_IMAGE" });
  });
});

describe("avatar keys and URLs", () => {
  it("keeps every key under its own user's prefix", () => {
    const key = avatarStorageKey("u1");
    expect(key).toMatch(/^users\/u1\/avatar\/[0-9a-f-]+\.webp$/);
    expect(isAvatarKeyOf("u1", key)).toBe(true);
    expect(isAvatarKeyOf("u2", key)).toBe(false);
    expect(isAvatarKeyOf("u1", "users/u1/avatar/../../u2/avatar/x.webp")).toBe(false);
    expect(isAvatarKeyOf("u1", "companies/c1/branding/logo.png")).toBe(false);
  });

  it("versions the URL so a new photo is never served from cache", () => {
    expect(avatarUrlFor({ id: "u1", avatarKey: null, avatarUpdatedAt: null })).toBeNull();
    const a = avatarUrlFor({ id: "u1", avatarKey: "k", avatarUpdatedAt: new Date("2026-12-21T10:00:00Z") });
    const b = avatarUrlFor({ id: "u1", avatarKey: "k", avatarUpdatedAt: new Date("2026-12-21T10:00:01Z") });
    expect(a).toMatch(/^\/api\/avatars\/u1\?v=/);
    expect(a).not.toBe(b);
  });
});
