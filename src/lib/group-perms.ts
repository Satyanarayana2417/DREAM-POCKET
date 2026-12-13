/**
 * Group permissions (WhatsApp "Group permissions"). Saved on families/{id}.perms; a missing key
 * means the default below. The admin (ownerId) can always do everything. Same defaults as
 * firestore.rules (permOf / canDo); change both together.
 */
export type GroupPerms = {
  /** Members can change the group name and photo. */
  editInfo: boolean;
  /** Members can add expenses ("send messages"). */
  sendExpenses: boolean;
  /** Members can invite people. */
  addMembers: boolean;
  /** Members can send earlier history to people who join later. */
  sendHistory: boolean;
  /** Members can share the invite link / QR code. */
  inviteLink: boolean;
  /** The admin approves people who join with the link or QR code. */
  approveMembers: boolean;
};

export const DEFAULT_PERMS: GroupPerms = {
  editInfo: false,
  sendExpenses: true,
  addMembers: true,
  sendHistory: false,
  inviteLink: true,
  approveMembers: false,
};

export function permsOf(family: { perms?: Partial<GroupPerms> } | null | undefined): GroupPerms {
  const p = family?.perms ?? {};
  const out = { ...DEFAULT_PERMS };
  for (const k of Object.keys(DEFAULT_PERMS) as (keyof GroupPerms)[]) if (typeof p[k] === "boolean") out[k] = p[k]!;
  return out;
}

/** May this person do it? The admin always; members when the permission is on. */
export function canDo(
  family: { ownerId?: string; memberIds?: string[]; perms?: Partial<GroupPerms> } | null | undefined,
  uid: string | null | undefined,
  key: Exclude<keyof GroupPerms, "approveMembers">,
): boolean {
  if (!family || !uid) return false;
  if (family.ownerId === uid) return true;
  return !!family.memberIds?.includes(uid) && permsOf(family)[key];
}
