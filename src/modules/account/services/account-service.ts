import type { CompanyMembershipRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { countOtherSessionsForUser } from "@/modules/auth/services/session";
import { avatarUrlFor } from "@/modules/account/services/avatar-url";

export type AccountMembership = {
  companyId: string;
  companyName: string;
  role: CompanyMembershipRole;
  isActiveCompany: boolean;
};

export type AccountOverview = {
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  lastLoginIso: string | null;
  createdIso: string;
  memberships: AccountMembership[];
  otherSessions: number;
};

/** Everything the profile page shows about the signed-in person. Scoped to `userId` only. */
export async function loadAccountOverview(
  userId: string,
  activeCompanyId: string,
): Promise<AccountOverview | null> {
  const [user, otherSessions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        displayName: true,
        avatarKey: true,
        avatarUpdatedAt: true,
        lastLoginAt: true,
        createdAt: true,
        memberships: {
          where: { isActive: true },
          select: {
            role: true,
            company: { select: { id: true, legalName: true, tradeName: true } },
          },
        },
      },
    }),
    countOtherSessionsForUser(userId),
  ]);
  if (!user) return null;

  return {
    email: user.email,
    displayName: user.displayName,
    avatarUrl: avatarUrlFor({ id: userId, avatarKey: user.avatarKey, avatarUpdatedAt: user.avatarUpdatedAt }),
    lastLoginIso: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdIso: user.createdAt.toISOString(),
    otherSessions,
    memberships: user.memberships
      .map((m) => ({
        companyId: m.company.id,
        companyName: m.company.tradeName?.trim() || m.company.legalName,
        role: m.role,
        isActiveCompany: m.company.id === activeCompanyId,
      }))
      .sort((a, b) => Number(b.isActiveCompany) - Number(a.isActiveCompany) || a.companyName.localeCompare(b.companyName, "sq")),
  };
}

/**
 * Renames the person. The name is printed on payroll and HR documents as the
 * preparer or approver, so every change leaves an audit row with the old and
 * new value. The row is filed under the company the person was working in.
 */
export async function updateDisplayName(
  userId: string,
  companyId: string,
  displayName: string,
): Promise<{ ok: true; changed: boolean } | { ok: false; code: "NOT_FOUND" }> {
  const current = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  if (!current) return { ok: false, code: "NOT_FOUND" };
  if ((current.displayName ?? "") === displayName) return { ok: true, changed: false };

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { displayName } }),
    prisma.auditLog.create({
      data: {
        actorUserId: userId,
        companyId,
        entityType: "User",
        entityId: userId,
        action: "UPDATE",
        diff: { displayName: { from: current.displayName, to: displayName } },
      },
    }),
  ]);
  return { ok: true, changed: true };
}
