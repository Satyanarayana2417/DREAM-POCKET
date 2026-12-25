import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Timestamp,
  type FieldValue,
} from "firebase/firestore";

import { firebaseAuth, firebaseDb, appCheckHeaders } from "./firebase";
import { t } from "./i18n";
import type { Budget, Income, Expense, Family, FamilyMember, FamilyBudget, FamilyExpense, FamilyInvitation, FamilyEvent } from "./expense-utils";
import { incomeEntries, incomeTotal, type IncomeEntry } from "./income";
import type { GroupPerms } from "./group-perms";
import { applyPayment, type TravelSettings, type TravelWeekDoc, type TravelExpense } from "./travel";
import { historyCutoff, historyFromSeconds } from "./family-history";

/* ---------------------------------- users --------------------------------- */

export async function upsertUserDoc(input: {
  uid: string;
  username: string;
  email: string;
  photoURL?: string | null;
  provider: string;
}) {
  const ref = doc(firebaseDb(), "users", input.uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, {
      username: input.username || existing.data()["username"] || "",
      email: input.email,
      photoURL: input.photoURL ?? existing.data()["photoURL"] ?? null,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      uid: input.uid,
      username: input.username,
      email: input.email,
      photoURL: input.photoURL ?? null,
      provider: input.provider,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  const saved = (await getDoc(ref)).data() ?? null;
  void saveProfile(input.uid, {
    username: (saved?.["username"] as string) || input.username || "",
    photoURL: (saved?.["photoURL"] as string) ?? null,
  });
  return saved;
}

/**
 * Public profile (profiles/{uid}: name + photo only) that group members and inviters see.
 * users/{uid} is private (email, phone, settings). Best effort: the server fills missing ones.
 */
async function saveProfile(uid: string, p: { username?: string; photoURL?: string | null }) {
  const data: Record<string, unknown> = { uid, updatedAt: serverTimestamp() };
  if (p.username !== undefined) data.username = String(p.username).slice(0, 100);
  if (p.photoURL !== undefined) data.photoURL = p.photoURL && /^https:\/\//.test(p.photoURL) ? p.photoURL : null;
  await setDoc(doc(firebaseDb(), "profiles", uid), data, { merge: true }).catch(() => {});
}

export async function fetchUserDoc(uid: string) {
  const snap = await getDoc(doc(firebaseDb(), "users", uid));
  return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
}

export async function updateUserDoc(uid: string, patch: Record<string, unknown>) {
  await updateDoc(doc(firebaseDb(), "users", uid), { ...patch, updatedAt: serverTimestamp() });
  if ("username" in patch || "photoURL" in patch) {
    await saveProfile(uid, {
      ...("username" in patch ? { username: String(patch["username"] ?? "") } : {}),
      ...("photoURL" in patch ? { photoURL: (patch["photoURL"] as string | null) ?? null } : {}),
    });
  }
}

export type PublicProfile = { uid: string; username?: string; photoURL?: string | null };

/** Public profiles (name, photo) of these people. Missing ones are asked from the server once. */
export async function fetchUsersByIds(uids: string[], familyId?: string): Promise<PublicProfile[]> {
  const ids = [...new Set(uids.filter(Boolean))];
  if (!ids.length) return [];
  const snaps = await Promise.all(ids.map((id) => getDoc(doc(firebaseDb(), "profiles", id)).catch(() => null)));
  const found = snaps.filter((s) => s?.exists()).map((s) => ({ uid: s!.id, ...(s!.data() as Omit<PublicProfile, "uid">) }));
  const missing = ids.filter((id) => !found.some((p) => p.uid === id));
  if (missing.length && familyId) {
    const out = await callFamilyApi<{ profiles?: PublicProfile[] }>({ type: "member-profiles", familyId }).catch(() => null);
    for (const p of out?.profiles ?? []) if (missing.includes(p.uid)) found.push(p);
  }
  return found;
}

/** "Add member": the person with exactly this email (checked on the server), or null. */
export async function findUserByEmail(email: string): Promise<PublicProfile | null> {
  const out = await callFamilyApi<{ user?: PublicProfile | null }>({ type: "find-user", email: email.trim() });
  return out.user ?? null;
}

/** POST to api/family-push.ts as the signed-in user; throws with the server's error code. */
async function callFamilyApi<T>(body: Record<string, unknown>): Promise<T> {
  const token = await firebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
    body: JSON.stringify(body),
  });
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error || `request failed ${res.status}`);
  return out;
}

/* -------------------------------- expenses -------------------------------- */

export async function fetchExpenses(userId: string): Promise<Expense[]> {
  const q = query(
    collection(firebaseDb(), "expenses"),
    where("userId", "==", userId),
    limit(1000),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, "id">) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export async function fetchExpense(id: string): Promise<Expense | null> {
  const snap = await getDoc(doc(firebaseDb(), "expenses", id));
  return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Expense, "id">) } : null;
}

export type ExpenseInput = {
  title: string;
  amount: number;
  category: string;
  date: string;
  description?: string;
  imageUrl?: string | null;
  isBudgetExpense?: boolean;
  /** yyyy-MM chosen by the user; `deleteField()` on edit clears it. Never undefined (Firestore refuses it). */
  budgetMonth?: string | FieldValue;
  paymentType?: string;
  paymentMethod?: string;
  /** Family expenses only: added while Travel Tracker Mode is on. */
  travel?: boolean;
};

export async function createExpense(userId: string, input: ExpenseInput) {
  const ref = await addDoc(collection(firebaseDb(), "expenses"), {
    userId,
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  queueMoneyCheck();
  return ref.id;
}

/**
 * After a saved expense or budget the server checks the user's own budget limits and unusual
 * amounts at once (api/cron/notify.ts POST). Saves close together make one check; best effort,
 * the scheduled runs check the budget again anyway.
 */
let moneyCheck: ReturnType<typeof setTimeout> | null = null;
function runMoneyCheck() {
  if (!moneyCheck) return;
  clearTimeout(moneyCheck);
  moneyCheck = null;
  void (async () => {
    const token = await firebaseAuth().currentUser?.getIdToken();
    if (token) await fetch("/api/cron/notify", { method: "POST", headers: { authorization: `Bearer ${token}` }, keepalive: true });
  })().catch(() => {});
}
let moneyCheckHooked = false;
function queueMoneyCheck() {
  if (!moneyCheckHooked && typeof document !== "undefined") {
    moneyCheckHooked = true;
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && runMoneyCheck());
  }
  if (moneyCheck) clearTimeout(moneyCheck);
  moneyCheck = setTimeout(runMoneyCheck, 6000);
}

export async function saveExpense(id: string, input: ExpenseInput) {
  await updateDoc(doc(firebaseDb(), "expenses", id), {
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    updatedAt: serverTimestamp(),
  });
  queueMoneyCheck();
}

export async function removeExpense(id: string) {
  await deleteDoc(doc(firebaseDb(), "expenses", id));
}

/* --------------------------------- budgets -------------------------------- */

export async function fetchBudgets(userId: string): Promise<Budget[]> {
  const q = query(collection(firebaseDb(), "budgets"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Budget, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

/** One budget per user + month: the document id is deterministic. */
export async function saveBudget(userId: string, month: string, amount: number) {
  const id = `${userId}_${month}`;
  const ref = doc(firebaseDb(), "budgets", id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      userId,
      month,
      budget: amount,
      createdAt: existing.exists() ? existing.data()["createdAt"] : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  queueMoneyCheck();
  return id;
}

export async function removeBudget(userId: string, month: string) {
  await deleteDoc(doc(firebaseDb(), "budgets", `${userId}_${month}`));
}

/* --------------------------------- incomes -------------------------------- */

export async function fetchIncomes(userId: string): Promise<Income[]> {
  const q = query(collection(firebaseDb(), "monthlyIncome"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Income, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

/** Add, correct or delete entries of one month. A transaction, so two phones never lose each other's entry. */
export async function changeIncome(userId: string, month: string, change: (entries: IncomeEntry[]) => IncomeEntry[]) {
  const ref = doc(firebaseDb(), "monthlyIncome", `${userId}_${month}`);
  await runTransaction(firebaseDb(), async (tx) => {
    const snap = await tx.get(ref);
    const old = snap.exists() ? (snap.data() as Income) : null;
    const entries = change(incomeEntries(old));
    if (!entries.length) {
      if (old) tx.delete(ref);
      return;
    }
    tx.set(
      ref,
      { userId, month, amount: incomeTotal(entries), entries, createdAt: old?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp() },
      { merge: true },
    );
  });
}

export async function removeIncome(userId: string, month: string) {
  await deleteDoc(doc(firebaseDb(), "monthlyIncome", `${userId}_${month}`));
}

/* --------------------------------- families ------------------------------- */

export async function createFamily(name: string, ownerId: string, initialBudget: number) {
  const familyRef = await addDoc(collection(firebaseDb(), "families"), {
    familyName: name,
    ownerId,
    memberIds: [ownerId],
    pendingMemberIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const memberRef = doc(firebaseDb(), `families/${familyRef.id}/members`, ownerId);
  await setDoc(memberRef, {
    userId: ownerId,
    role: "owner",
    status: "active",
    joinedAt: serverTimestamp(),
  });

  if (initialBudget > 0) {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    await saveFamilyMemberBudget(familyRef.id, ownerId, month, initialBudget);
  }

  return familyRef.id;
}

export async function fetchFamilies(userId: string): Promise<Family[]> {
  const q = query(
    collection(firebaseDb(), "families"),
    where("memberIds", "array-contains", userId)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Family, "id">) }));
}

export async function fetchFamilyById(familyId: string): Promise<Family | null> {
  const snap = await getDoc(doc(firebaseDb(), "families", familyId));
  return snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Family, "id">) } : null;
}

export async function createFamilyInvitation(familyId: string, familyName: string, invitedUserId: string, invitedBy: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) throw new Error(t("Family not found"));

  const pendingMemberIds = (fam.data()?.["pendingMemberIds"] as string[]) || [];
  const memberIds = (fam.data()?.["memberIds"] as string[]) || [];
  
  if (!pendingMemberIds.includes(invitedUserId) && !memberIds.includes(invitedUserId)) {
    await updateDoc(familyRef, {
      pendingMemberIds: [...pendingMemberIds, invitedUserId],
      updatedAt: serverTimestamp(),
    });
  }

  const invRef = await addDoc(collection(firebaseDb(), "familyInvitations"), {
    familyId,
    familyName,
    invitedUserId,
    invitedBy,
    status: "pending",
    createdAt: serverTimestamp(),
  });
  // The server saves the invitee's notification (with Accept / Decline) and pushes it.
  void sendFamilyPush({ type: "invite", invitationId: invRef.id });
}

/**
 * Tells the other person about a family event: the server (api/family-push.ts) checks the event
 * really happened, saves the note in their Notifications and pushes it to their phone. Notes for
 * other people are never written by the app itself (the rules only let you write your own inbox).
 * Best effort: the action itself is already saved.
 */
export async function sendFamilyPush(
  body:
    | { type: "invite"; invitationId: string }
    | { type: "joined"; familyId: string }
    | { type: "join-request"; familyId: string }
    | { type: "accepted"; invitationId: string }
    | { type: "declined"; invitationId: string }
    | { type: "history"; familyId: string; memberId: string }
    | { type: "delete-family"; familyId: string }
    | { type: "travel-expense"; familyId: string; expenseId: string }
    | { type: "travel-paid"; familyId: string; weekId: string }
    | { type: "group-expense"; familyId: string; expenseIds: string[] },
) {
  try {
    const token = await firebaseAuth().currentUser?.getIdToken();
    if (!token) return;
    await fetch("/api/family-push", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    /* the in-app notification is already saved */
  }
}

/**
 * "Siva added 2 expenses in Trip": expenses added close together go to the other members as ONE
 * note. Each add waits 15 s for the next one; leaving the app sends what is waiting at once.
 */
const expenseNotes = new Map<string, { ids: string[]; timer: ReturnType<typeof setTimeout> }>();
function flushExpenseNotes(familyId?: string) {
  for (const [fid, q] of [...expenseNotes]) {
    if (familyId && fid !== familyId) continue;
    clearTimeout(q.timer);
    expenseNotes.delete(fid);
    void sendFamilyPush({ type: "group-expense", familyId: fid, expenseIds: q.ids.slice(0, 30) });
  }
}
let expenseNotesHooked = false;
export function queueGroupExpenseNote(familyId: string, expenseId: string) {
  if (!expenseNotesHooked && typeof document !== "undefined") {
    expenseNotesHooked = true;
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushExpenseNotes());
    window.addEventListener("pagehide", () => flushExpenseNotes());
  }
  const q = expenseNotes.get(familyId);
  if (q) clearTimeout(q.timer);
  const ids = [...(q?.ids ?? []), expenseId];
  expenseNotes.set(familyId, { ids, timer: setTimeout(() => flushExpenseNotes(familyId), 15_000) });
}

/** A member counts as online while their presence row is younger than this. */
export const ONLINE_MS = 50_000;

/**
 * "Online" in a group chat (WhatsApp style): while the chat is open and the app is in front,
 * keeps this member's presence row fresh (every 20 s); hidden or closed removes it.
 * Returns the stop function.
 */
export function keepGroupPresence(familyId: string, uid: string): () => void {
  const ref = doc(firebaseDb(), `families/${familyId}/presence`, uid);
  let timer: ReturnType<typeof setInterval> | null = null;
  const beat = () => void setDoc(ref, { at: serverTimestamp() }).catch(() => {});
  const away = () => void deleteDoc(ref).catch(() => {});
  const start = () => {
    if (timer) return;
    beat();
    timer = setInterval(beat, 20_000);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const onVis = () => {
    if (document.visibilityState === "visible") start();
    else {
      stop();
      away();
    }
  };
  if (document.visibilityState === "visible") start();
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", away);
  return () => {
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pagehide", away);
    stop();
    away();
  };
}

/** Live presence rows of a group: uid -> last beat (ms). */
export function subscribeGroupPresence(familyId: string, on: (seen: Record<string, number>) => void): () => void {
  return onSnapshot(
    collection(firebaseDb(), `families/${familyId}/presence`),
    (snap) => {
      const seen: Record<string, number> = {};
      snap.forEach((d) => {
        const at = (d.data({ serverTimestamps: "estimate" }).at as Timestamp | undefined)?.toMillis?.();
        if (at) seen[d.id] = at;
      });
      on(seen);
    },
    () => on({}),
  );
}

/**
 * The group's chat theme, for everyone in the group (who may edit group info). The server saves
 * it and adds the chat message "Siva changed the theme from Love to Magenta".
 */
export async function setGroupChatTheme(familyId: string, theme: string) {
  const token = await firebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
    body: JSON.stringify({ type: "chat-theme", familyId, theme }),
  });
  if (!res.ok) throw new Error(`theme failed ${res.status}`);
}

/**
 * Owner only: deletes the group for everyone (members, expenses, travel weeks, budgets, open
 * invitations, join link). Done by the server so nothing is left behind; members get a note.
 */
export async function deleteFamily(familyId: string) {
  const token = await firebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
    body: JSON.stringify({ type: "delete-family", familyId }),
  });
  if (!res.ok) throw new Error(`delete failed ${res.status}`);
}

/**
 * Settings > Account > Delete Account. The server (api/family-push.ts, "delete-account") deletes
 * the groups you created, removes you from the ones you joined, erases your expenses, budgets,
 * income, notifications and AI chats, then your sign-in. `authDeleted` false = the app must still
 * delete the sign-in itself.
 */
export async function deleteMyAccount(): Promise<{ authDeleted: boolean }> {
  const token = await firebaseAuth().currentUser?.getIdToken(true);
  if (!token) throw new Error("signed out");
  const res = await fetch("/api/family-push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(await appCheckHeaders()) },
    body: JSON.stringify({ type: "delete-account", confirm: "DELETE" }),
  });
  if (!res.ok) throw new Error(`delete failed ${res.status}`);
  const out = (await res.json().catch(() => ({}))) as { authDeleted?: boolean };
  return { authDeleted: !!out.authDeleted };
}

/**
 * Admin, or members when "Edit group settings" is on (rules: ownerEdit / memberEdit): rename the
 * group and/or change its photo (null = remove). The open join link shows the same name and photo.
 */
export async function updateFamilyInfo(familyId: string, patch: { familyName?: string; photoUrl?: string | null }) {
  const db = firebaseDb();
  const ref = doc(db, "families", familyId);
  const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.familyName !== undefined) data.familyName = patch.familyName.trim().slice(0, 100);
  if (patch.photoUrl !== undefined) data.photoUrl = patch.photoUrl === null ? deleteField() : patch.photoUrl;
  const fam = await fetchFamilyById(familyId);
  const batch = writeBatch(db);
  batch.update(ref, data);
  if (fam?.inviteCode) {
    const next = { ...fam, ...(data.familyName !== undefined ? { familyName: data.familyName as string } : {}) };
    const photo = patch.photoUrl !== undefined ? patch.photoUrl : (fam.photoUrl ?? null);
    batch.update(doc(db, "familyInviteLinks", fam.inviteCode), linkFields({ ...next, photoUrl: photo ?? undefined }));
  }
  await batch.commit().catch(async (e) => {
    // The link may already be off (reset): save the group change alone.
    if ((e as { code?: string })?.code !== "permission-denied" || !fam?.inviteCode) throw e;
    await updateDoc(ref, data);
  });
}

/** Admin only: the group's permissions. The open join link carries the "approve" setting. */
export async function saveGroupPerms(familyId: string, perms: GroupPerms) {
  const db = firebaseDb();
  const fam = await fetchFamilyById(familyId);
  const batch = writeBatch(db);
  batch.update(doc(db, "families", familyId), { perms, updatedAt: serverTimestamp() });
  if (fam?.inviteCode) batch.update(doc(db, "familyInviteLinks", fam.inviteCode), linkFields({ ...fam, perms }));
  await batch.commit().catch(async (e) => {
    if ((e as { code?: string })?.code !== "permission-denied" || !fam?.inviteCode) throw e;
    await updateDoc(doc(db, "families", familyId), { perms, updatedAt: serverTimestamp() });
  });
}

/** What the public join link shows: the group's name, photo and whether the admin approves joins. */
function linkFields(f: Pick<Family, "familyName" | "photoUrl" | "perms">) {
  return {
    familyName: f.familyName,
    photoUrl: f.photoUrl ? f.photoUrl : deleteField(),
    approve: f.perms?.approveMembers === true,
  };
}

/** Live status of one invitation (pending / accepted / declined), or null when it is gone. */
export async function fetchInvitationStatus(invitationId: string): Promise<FamilyInvitation["status"] | null> {
  const snap = await getDoc(doc(firebaseDb(), "familyInvitations", invitationId));
  return snap.exists() ? ((snap.data()["status"] as FamilyInvitation["status"]) ?? null) : null;
}

/* ------------------------------ family join links ------------------------------ */
// familyInviteLinks/{code}: { familyId, familyName, createdBy, createdByName, active, createdAt }.
// One active link per family (families/{id}.inviteCode). Resetting turns the old link off.

export type FamilyInviteLink = {
  code: string;
  familyId: string;
  familyName: string;
  createdBy: string;
  createdByName?: string;
  photoUrl?: string;
  /** The admin approves people who join with this link. */
  approve?: boolean;
  active: boolean;
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
function newInviteCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export const inviteLinkUrl = (code: string) =>
  `${typeof window !== "undefined" ? window.location.origin : "https://dream-pocket.vercel.app"}/join/${code}`;

export async function fetchInviteLink(code: string): Promise<FamilyInviteLink | null> {
  const snap = await getDoc(doc(firebaseDb(), "familyInviteLinks", code));
  return snap.exists() ? ({ code: snap.id, ...(snap.data() as Omit<FamilyInviteLink, "code">) } as FamilyInviteLink) : null;
}

async function createInviteLink(fam: Family, uid: string) {
  const familyId = fam.id;
  const code = newInviteCode();
  const me = await fetchUserDoc(uid);
  await setDoc(doc(firebaseDb(), "familyInviteLinks", code), {
    familyId,
    familyName: fam.familyName,
    ...(fam.photoUrl ? { photoUrl: fam.photoUrl } : {}),
    approve: fam.perms?.approveMembers === true,
    createdBy: uid,
    createdByName: (me?.["username"] as string) || "",
    active: true,
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(firebaseDb(), "families", familyId), { inviteCode: code, updatedAt: serverTimestamp() });
  return code;
}

/** The family's current join link code (made on first use). */
export async function getOrCreateInviteLink(familyId: string, uid: string): Promise<string> {
  const fam = await fetchFamilyById(familyId);
  if (!fam) throw new Error(t("Family not found"));
  const current = (fam as Family & { inviteCode?: string }).inviteCode;
  if (current) {
    const link = await fetchInviteLink(current).catch(() => null);
    if (link?.active) return current;
  }
  return createInviteLink(fam, uid);
}

/** Turns the old link off and makes a new one (like WhatsApp "Reset link"). */
export async function resetInviteLink(familyId: string, uid: string): Promise<string> {
  const fam = await fetchFamilyById(familyId);
  if (!fam) throw new Error(t("Family not found"));
  const current = (fam as Family & { inviteCode?: string }).inviteCode;
  if (current) await updateDoc(doc(firebaseDb(), "familyInviteLinks", current), { active: false }).catch(() => {});
  return createInviteLink(fam, uid);
}

/** The group, when you can open it (member or invited); null otherwise (also when it is gone). */
export async function fetchFamilyIfMember(familyId: string): Promise<Family | null> {
  return fetchFamilyById(familyId).catch(() => null);
}

/**
 * Joins the family behind a link (via "qr" when the QR code was scanned). Returns the family id,
 * also when already a member. When the admin approves new members, a join request is sent
 * instead and `requested` is true.
 */
export async function joinFamilyByLink(
  code: string,
  uid: string,
  via: "link" | "qr" = "link",
): Promise<{ familyId: string; requested?: boolean }> {
  const link = await fetchInviteLink(code).catch(() => null);
  if (!link || !link.active) throw new Error(t("This invite link is no longer valid. Ask for a new one."));
  const famId = link.familyId;
  // Non-members can't read the group (it carries the link code); members can.
  const fam = await fetchFamilyIfMember(famId);
  if (fam?.memberIds.includes(uid)) return { familyId: famId };

  if (link.approve) {
    await setDoc(doc(firebaseDb(), `families/${famId}/joinRequests`, uid), {
      userId: uid,
      inviteCode: code,
      via,
      createdAt: serverTimestamp(),
    });
    void sendFamilyPush({ type: "join-request", familyId: famId });
    return { familyId: famId, requested: true };
  }

  // One write: joining and the member row (with the link's code) go together, so the rules can
  // check the joiner really holds the family's current link.
  await joinWrites(famId, uid, { joinedVia: via, inviteCode: code });
  // Any invitation still waiting for this family is now answered.
  const pending = await getDocs(
    query(collection(firebaseDb(), "familyInvitations"), where("invitedUserId", "==", uid), where("status", "==", "pending")),
  );
  await Promise.all(
    pending.docs.filter((d) => d.data()["familyId"] === famId).map((d) => updateDoc(d.ref, { status: "accepted" })),
  );
  // Everyone's note + push and the "joined using this group's invite link" message (server)
  void sendFamilyPush({ type: "joined", familyId: famId });
  return { familyId: famId };
}

/** Your join request to this group, if one is waiting. */
export async function fetchMyJoinRequest(familyId: string, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(firebaseDb(), `families/${familyId}/joinRequests`, uid)).catch(() => null);
  return !!snap?.exists();
}

export async function cancelJoinRequest(familyId: string, uid: string) {
  await deleteDoc(doc(firebaseDb(), `families/${familyId}/joinRequests`, uid));
}

export type JoinRequest = { userId: string; via?: string; createdAt?: { seconds: number } | null };

/** Admin: people waiting for approval, live. */
export function subscribeJoinRequests(familyId: string, on: (r: JoinRequest[]) => void): () => void {
  return onSnapshot(
    collection(firebaseDb(), `families/${familyId}/joinRequests`),
    (snap) => on(snap.docs.map((d) => d.data() as JoinRequest)),
    () => on([]),
  );
}

/** Admin: let a person in (or not). Done by the server, which adds them and tells the group. */
export async function answerJoinRequest(familyId: string, userId: string, approve: boolean) {
  await callFamilyApi({ type: "approve-join", familyId, userId, approve });
}

/** Leave the group. The admin leaving hands the group to the longest member (alone: deleted). */
export async function leaveFamily(familyId: string) {
  await callFamilyApi({ type: "leave-family", familyId });
}

export type ReportReason = "spam" | "scam" | "abuse" | "other";

/** "Report group": saved for the app's team. */
export async function reportFamily(familyId: string, familyName: string, reason: ReportReason, text: string) {
  await addDoc(collection(firebaseDb(), "groupReports"), {
    familyId,
    familyName: familyName.slice(0, 100),
    reporterId: firebaseAuth().currentUser?.uid ?? "",
    reason,
    text: text.trim().slice(0, 500),
    createdAt: serverTimestamp(),
  });
}

/**
 * Joining a family: adds you to memberIds and writes your member row (joined time = server time)
 * in one batch. The rules accept a join only together with that row.
 */
async function joinWrites(
  familyId: string,
  uid: string,
  via: { joinedVia?: "link" | "qr"; inviteCode?: string } = {},
  invitationId?: string,
) {
  const db = firebaseDb();
  const famRef = doc(db, "families", familyId);
  const memberRef = doc(db, `families/${familyId}/members`, uid);
  const famPatch = { memberIds: arrayUnion(uid), pendingMemberIds: arrayRemove(uid), updatedAt: serverTimestamp() };
  const row = { userId: uid, role: "member", status: "active", joinedAt: serverTimestamp(), ...via };
  const batch = writeBatch(db);
  batch.update(famRef, famPatch);
  batch.set(memberRef, row);
  if (invitationId) batch.update(doc(db, "familyInvitations", invitationId), { status: "accepted" });
  await batch.commit();
}

export async function acceptInvitation(familyId: string, userId: string, invitationId?: string) {
  const fam = await getDoc(doc(firebaseDb(), "families", familyId));
  if (!fam.exists()) return;
  await joinWrites(familyId, userId, {}, invitationId);
  // The inviter's note + push (saved by the server)
  if (invitationId) void sendFamilyPush({ type: "accepted", invitationId });
}

export async function rejectInvitation(familyId: string, userId: string, invitationId?: string) {
  const familyRef = doc(firebaseDb(), "families", familyId);
  const fam = await getDoc(familyRef);
  if (!fam.exists()) return;

  await updateDoc(familyRef, {
    pendingMemberIds: arrayRemove(userId),
    updatedAt: serverTimestamp(),
  });

  if (invitationId) {
    await updateDoc(doc(firebaseDb(), "familyInvitations", invitationId), { status: "declined" });
    // The inviter's note (saved by the server)
    void sendFamilyPush({ type: "declined", invitationId });
  }
}

export async function fetchPendingInvitations(userId: string): Promise<FamilyInvitation[]> {
  const q = query(
    collection(firebaseDb(), "familyInvitations"),
    where("invitedUserId", "==", userId),
    where("status", "==", "pending")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyInvitation, "id">) }));
}

export async function fetchFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  const snap = await getDocs(collection(firebaseDb(), `families/${familyId}/members`));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyMember, "id">) }));
}

/* ----------------------------- family budgets ----------------------------- */

export async function fetchFamilyBudgets(familyId: string): Promise<FamilyBudget[]> {
  const q = query(collection(firebaseDb(), `familyBudgets`), where("familyId", "==", familyId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyBudget, "id">) }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

export async function saveFamilyMemberBudget(familyId: string, userId: string, month: string, amount: number) {
  const id = `${familyId}_${userId}_${month}`;
  const ref = doc(firebaseDb(), `familyBudgets`, id);
  const existing = await getDoc(ref);
  await setDoc(
    ref,
    {
      familyId,
      userId,
      month,
      budget: amount,
      createdAt: existing.exists() ? existing.data()["createdAt"] : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return id;
}

/* ----------------------------- family expenses ---------------------------- */

/**
 * Late joiners (src/lib/family-history.ts): the join time from which this viewer may see family
 * expenses, or null when they see everything. The rules allow a limited member only queries that
 * ask for `createdAt >= joinedAt`, with this exact value.
 */
function historySince(
  viewerUid: string,
  family: { ownerId?: string } | null,
  members: FamilyMember[],
): Timestamp | null {
  if (historyCutoff(viewerUid, family, members) === null) return null;
  const me = members.find((m) => m.userId === viewerUid);
  const joined = (me?.joinedAt as Timestamp | undefined) ?? null;
  // History sent from a date before joining: ask from then (the rules accept exactly that time).
  const from = historyFromSeconds(me);
  if (joined && from !== null && from < joined.seconds) return me!.historyFrom as Timestamp;
  return joined;
}

function familyExpensesQuery(db: Firestore, familyId: string, since: Timestamp | null) {
  const c = collection(db, `families/${familyId}/expenses`);
  return since ? query(c, where("createdAt", ">=", since)) : c;
}

function familyEventsQuery(db: Firestore, familyId: string, since: Timestamp | null) {
  const c = collection(db, `families/${familyId}/events`);
  return since ? query(c, where("at", ">=", since)) : c;
}

const newestFirst = (a: FamilyExpense, b: FamilyExpense) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/** The family's expenses this viewer may see (late joiners: only those added since they joined). */
export async function fetchFamilyExpenses(familyId: string, viewerUid: string): Promise<FamilyExpense[]> {
  const db = firebaseDb();
  const [fam, me] = await Promise.all([
    getDoc(doc(db, "families", familyId)),
    getDoc(doc(db, `families/${familyId}/members`, viewerUid)),
  ]);
  const members = me.exists() ? [{ id: me.id, ...(me.data() as Omit<FamilyMember, "id">) }] : [];
  const since = historySince(viewerUid, fam.exists() ? (fam.data() as Family) : null, members);
  const q = since
    ? familyExpensesQuery(db, familyId, since)
    : query(collection(db, `families/${familyId}/expenses`), orderBy("date", "desc"), limit(1000));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyExpense, "id">) })).sort(newestFirst);
}

export async function createFamilyExpense(familyId: string, addedBy: string, input: ExpenseInput) {
  const ref = await addDoc(collection(firebaseDb(), `families/${familyId}/expenses`), {
    familyId,
    addedBy,
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Live family page data: the family doc, members, expenses and travel weeks. Everyone sees
 * new expenses, totals and payments at once. Returns one function that stops all listeners.
 */
export function subscribeFamilyLive(
  familyId: string,
  viewerUid: string,
  on: {
    family: (f: Family) => void;
    members: (m: FamilyMember[]) => void;
    expenses: (e: FamilyExpense[]) => void;
    travelWeeks: (w: Record<string, TravelWeekDoc>) => void;
    /** System messages ("X added Y", "Y joined using this group's invite link", history sent). */
    events?: (e: FamilyEvent[]) => void;
    /** The group was deleted (or you can no longer open it). */
    gone?: () => void;
  },
): () => void {
  const db = firebaseDb();
  // Expenses: listened to once the family and members are known, because a late joiner may only
  // ask for the ones added since they joined. Re-listens when that changes (owner shares history).
  let fam: Family | null = null;
  let members: FamilyMember[] | null = null;
  let expKey = "";
  let stopExpenses: (() => void) | null = null;
  let stopEvents: (() => void) | null = null;
  const listenExpenses = () => {
    if (!fam || !members) return;
    const since = historySince(viewerUid, fam, members);
    const key = since ? `${since.seconds}.${since.nanoseconds}` : "all";
    if (key === expKey) return;
    expKey = key;
    stopEvents?.();
    stopEvents = on.events
      ? onSnapshot(
          familyEventsQuery(db, familyId, since),
          (snap) =>
            on.events?.(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: "estimate" }) as Omit<FamilyEvent, "id">) }))),
          () => on.events?.([]),
        )
      : null;
    stopExpenses?.();
    stopExpenses = onSnapshot(
      familyExpensesQuery(db, familyId, since),
      (snap) => {
        on.expenses(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: "estimate" }) as Omit<FamilyExpense, "id">) }))
            .sort(newestFirst),
        );
      },
      // Access ends when the group is deleted or you leave it; the family listener handles that.
      () => on.expenses([]),
    );
  };
  const stops = [
    onSnapshot(
      doc(db, "families", familyId),
      (snap) => {
        if (!snap.exists()) {
          if (fam) on.gone?.();
          return;
        }
        fam = { id: snap.id, ...(snap.data() as Omit<Family, "id">) };
        on.family(fam);
        listenExpenses();
      },
      () => {
        if (fam) on.gone?.();
      },
    ),
    onSnapshot(
      collection(db, `families/${familyId}/members`),
      (snap) => {
        members = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyMember, "id">) }));
        on.members(members);
        listenExpenses();
      },
      () => {
        /* no access any more (group deleted): the family listener sends you back */
      },
    ),
    () => stopExpenses?.(),
    () => stopEvents?.(),
    // Travel weeks are only read when the mode is used; a missing/blocked collection is fine.
    onSnapshot(
      collection(db, `families/${familyId}/travelWeeks`),
      (snap) => on.travelWeeks(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as TravelWeekDoc]))),
      () => on.travelWeeks({}),
    ),
  ];
  return () => stops.forEach((s) => s());
}

/**
 * "Send history" (admin, or members when the group allows it; checked by the caller and the
 * rules): share the expenses added before this member joined with this one member, all of them
 * ("all") or from a date on, or hide them again (null). Others are not affected. The member gets a
 * note (+ push) and the group chat shows "X sent Y message history that starts on <date>".
 */
export async function setMemberHistory(
  familyId: string,
  memberId: string,
  share: "all" | Date | null | boolean,
) {
  const value = share === true || share === "all" ? "all" : share instanceof Date ? share : null;
  await updateDoc(doc(firebaseDb(), `families/${familyId}/members`, memberId), {
    historyFrom: value === null ? deleteField() : value,
  });
  if (value === null) return;
  // The member's note + push and the chat message (saved by the server)
  void sendFamilyPush({ type: "history", familyId, memberId });
}

/** Owner only (checked by the caller): turn Travel Tracker Mode on/off and choose who pays. */
export async function saveTravelSettings(familyId: string, uid: string, next: { enabled: boolean; payerIds: string[]; upiId?: string }, prev?: TravelSettings) {
  const travel: TravelSettings = {
    enabled: next.enabled,
    payerIds: next.payerIds,
    upiId: (next.upiId ?? prev?.upiId ?? "").trim(),
    enabledAt: next.enabled ? (prev?.enabled && prev.enabledAt ? prev.enabledAt : new Date().toISOString()) : (prev?.enabledAt ?? ""),
    enabledBy: next.enabled ? uid : (prev?.enabledBy ?? uid),
  };
  await updateDoc(doc(firebaseDb(), "families", familyId), { travel, updatedAt: serverTimestamp() });
}

/**
 * "Payment Done" for the travel total: the payer paid every pending week at once. In one
 * transaction each week gets a payment (same screenshot) that marks its unpaid expenses as paid
 * and records who paid and when, so either all of them are marked or none. A second
 * confirmation pays nothing (throws "already-paid"). Never changes the expense records themselves.
 * Returns the ids of the weeks that got a payment (a week paid meanwhile on another phone is skipped).
 */
export async function markTravelWeeksPaid(
  familyId: string,
  weeks: { weekId: string; items: Pick<TravelExpense, "id" | "amount" | "addedBy">[] }[],
  by: string,
  /** The payment screenshot (uploaded first). */
  proof?: string,
): Promise<string[]> {
  const db = firebaseDb();
  return runTransaction(db, async (tx) => {
    const refs = weeks.map((w) => doc(db, `families/${familyId}/travelWeeks`, w.weekId));
    const snaps = await Promise.all(refs.map((r) => tx.get(r))); // every read before any write
    const at = new Date().toISOString();
    const done: string[] = [];
    weeks.forEach((w, i) => {
      const snap = snaps[i]!;
      const next = applyPayment(snap.exists() ? (snap.data() as TravelWeekDoc) : null, w.items, by, at, proof);
      if (!next) return;
      tx.set(refs[i]!, { weekId: w.weekId, paidIds: next.paidIds, payments: next.payments, updatedAt: serverTimestamp() }, { merge: true });
      done.push(w.weekId);
    });
    if (!done.length) throw new Error("already-paid");
    return done;
  });
}

/** Edit a group expense (rules: only the person who added it). Marks it edited for the group. */
export async function updateFamilyExpense(familyId: string, expenseId: string, input: ExpenseInput) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId), {
    ...input,
    description: input.description ?? "",
    imageUrl: input.imageUrl ?? null,
    updatedAt: serverTimestamp(),
    editedAt: serverTimestamp(),
  });
}

/** Count an expense (added before Travel Tracker was on) in the travel total. Rules: own expense only. */
export async function markFamilyExpenseTravel(familyId: string, expenseId: string) {
  await updateDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId), { travel: true, updatedAt: serverTimestamp() });
}

export async function removeFamilyExpense(familyId: string, expenseId: string) {
  await deleteDoc(doc(firebaseDb(), `families/${familyId}/expenses`, expenseId));
}
