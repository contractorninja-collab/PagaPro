import { createHash } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { generateSessionToken } from "@/modules/auth/services/password";

export const SESSION_COOKIE = "pp_session";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a DB session and sets the httpOnly session cookie. Call from server actions / route handlers only. */
export async function createSession(userId: string): Promise<void> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt },
  });

  // Retention hygiene, paid at login rather than by a scheduler: expired
  // session hashes are dead weight and every stored secret is one more thing
  // a breach could enumerate.
  try {
    await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  } catch {
    /* cleanup must never block a login */
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string | null;
  status: "INVITED" | "ACTIVE" | "DISABLED";
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
  avatarKey: string | null;
  avatarUpdatedAt: Date | null;
}

/** Resolves the logged-in user from the session cookie. Cached per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          status: true,
          isPlatformAdmin: true,
          mustChangePassword: true,
          avatarKey: true,
          avatarUpdatedAt: true,
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (session.user.status !== "ACTIVE") return null;

  return session.user;
});

/** Deletes the current DB session and clears the cookie. Call from server actions / route handlers only. */
export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

/** Invalidate every session of a user (deactivation, password reset by admin). */
export async function destroyAllSessionsForUser(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

/** The hash of the current request's session token, or null when there is none. */
export async function currentSessionTokenHash(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}

/**
 * "Log out other devices": every live session of the user except this one.
 * Returns how many were ended. Without a current session it ends nothing —
 * deleting them all would also sign out the person pressing the button.
 */
export async function destroyOtherSessionsForUser(userId: string): Promise<number> {
  const keep = await currentSessionTokenHash();
  if (!keep) return 0;
  const res = await prisma.session.deleteMany({ where: { userId, tokenHash: { not: keep } } });
  return res.count;
}

/** Live sessions of the user other than this one (expired rows are not counted). */
export async function countOtherSessionsForUser(userId: string): Promise<number> {
  const keep = await currentSessionTokenHash();
  return prisma.session.count({
    where: {
      userId,
      expiresAt: { gt: new Date() },
      ...(keep ? { tokenHash: { not: keep } } : {}),
    },
  });
}
