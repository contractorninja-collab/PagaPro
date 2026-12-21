/** URL the UI draws; the version makes every new photo a new URL. */
export function avatarUrlFor(user: {
  id: string;
  avatarKey: string | null;
  avatarUpdatedAt: Date | null;
}): string | null {
  if (!user.avatarKey) return null;
  const v = user.avatarUpdatedAt ? user.avatarUpdatedAt.getTime().toString(36) : "0";
  return `/api/avatars/${user.id}?v=${v}`;
}
