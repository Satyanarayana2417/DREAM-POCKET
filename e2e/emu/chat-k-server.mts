/**
 * QA only (Chat K, 2026-12-13): the REAL api/family-push.ts handler on the local emulators for the
 * WhatsApp-style group actions: find-user (exact email), member-profiles, history (permission +
 * chat message + note), join-request + approve-join, joined (message + note for everyone),
 * leave-family (member, admin hand-over, last member).
 * Needs: Firestore emulator :8181 + Auth emulator :9099 (project demo-dreampocket).
 * Run: node --experimental-transform-types e2e/emu/chat-k-server.mts
 */
import fs from "node:fs";
import { getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { AUTH, FS, PROJECT, checker, person, resetEmulators } from "./helpers.mts";
import { loadFamilyPush, pushes } from "./api-under-test.mts";

const must = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const { check, report } = checker();

const { POST, realFetch, cleanup } = await loadFamilyPush();

/* ---------------- admin helpers (Bearer owner skips the rules) ---------------- */
const DOCS = `${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const toFs = (v: any): any =>
  v === null ? { nullValue: null }
  : v && typeof v === "object" && "$ts" in v ? { timestampValue: v.$ts }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toFs) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
const put = async (p: string, data: Record<string, any>) => {
  const r = await realFetch(`${DOCS}/${p}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: "Bearer owner" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFs(v)])) }),
  });
  must(r.ok, `seed ${p} ${r.status}`);
};
const fromFs = (v: any): any =>
  "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "arrayValue" in v ? (v.arrayValue.values ?? []).map(fromFs)
  : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, fromFs(x)])) : (Object.values(v)[0] as any);
const get = async (p: string) => {
  const r = await realFetch(`${DOCS}/${p}`, { headers: { authorization: "Bearer owner" } });
  if (r.status === 404) return null;
  const d = (await r.json()) as any;
  return Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, fromFs(v)]));
};
const count = async (p: string) => (((await (await realFetch(`${DOCS}/${p}`, { headers: { authorization: "Bearer owner" } })).json()) as any).documents ?? []).length;
const authUser = async (uid: string) => {
  const r = (await (await realFetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: [uid] }),
  })).json()) as any;
  return (r.users ?? []).length > 0;
};
const call = async (who: string, body: any) => {
  const token = await getAuth(getApp(who)).currentUser!.getIdToken();
  const res = await POST(new Request("http://x/api/family-push", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as any };
};

/* ---------------- seed ---------------- */
await resetEmulators();
const A = await person("Asha"); // admin
const B = await person("Bala"); // member since 1 Dec
const C = await person("Chitra"); // joined today (limited history)
const D = await person("Dev"); // asks to join (admin approves)
const E = await person("Esha"); // joins by link
const F = await person("Farah"); // alone in her own group
const ts = (d: number) => ({ $ts: new Date(Date.now() - d * 86_400_000).toISOString() });
const notes = (uid: string) => count(`users/${uid}/notifications`);
const events = async (g: string) => (((await (await realFetch(`${DOCS}/families/${g}/events?pageSize=100`, { headers: { authorization: "Bearer owner" } })).json()) as any).documents ?? []).map((d: any) => Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, fromFs(v)])));

await put(`families/G`, { familyName: "Home", ownerId: A.uid, memberIds: [A.uid, B.uid, C.uid], pendingMemberIds: [], inviteCode: "CODEGabcdefgh", createdAt: ts(30), perms: { approveMembers: true } });
await put(`families/G/members/${A.uid}`, { userId: A.uid, role: "owner", status: "active", joinedAt: ts(30) });
await put(`families/G/members/${B.uid}`, { userId: B.uid, role: "member", status: "active", joinedAt: ts(12) });
await put(`families/G/members/${C.uid}`, { userId: C.uid, role: "member", status: "active", joinedAt: ts(0), historyFrom: ts(14) });
await put(`familyInviteLinks/CODEGabcdefgh`, { familyId: "G", familyName: "Home", createdBy: A.uid, active: true, approve: true });
await put(`families/G/joinRequests/${D.uid}`, { userId: D.uid, inviteCode: "CODEGabcdefgh", via: "qr", createdAt: ts(0) });
await put(`families/H`, { familyName: "Solo", ownerId: F.uid, memberIds: [F.uid], pendingMemberIds: [] });
await put(`families/H/members/${F.uid}`, { userId: F.uid, role: "owner", status: "active", joinedAt: ts(3) });

/* ---------------- run ---------------- */
await check("find-user: exact email (any case) finds the person, name + photo only", async () => {
  const r = await call("Asha", { type: "find-user", email: C.email.toUpperCase() });
  must(r.status === 200 && r.body.user?.uid === C.uid, JSON.stringify(r.body));
  must(!("email" in r.body.user), "email echoed back");
  const none = await call("Asha", { type: "find-user", email: "nobody@qa.test" });
  must(none.status === 200 && none.body.user === null, JSON.stringify(none.body));
  const self = await call("Asha", { type: "find-user", email: A.email });
  must(self.body.user === null, "found herself");
  const bad = await call("Asha", { type: "find-user", email: "chit" });
  must(bad.status === 400, `partial text status ${bad.status}`);
});
await check("member-profiles: members get names, profiles are saved; outsiders refused", async () => {
  const r = await call("Bala", { type: "member-profiles", familyId: "G" });
  must(r.status === 200 && r.body.profiles.length === 3, JSON.stringify(r.body));
  const p = await get(`profiles/${C.uid}`);
  must(p && p.username === "Chitra" && !("email" in p), `profile ${JSON.stringify(p)}`);
  const no = await call("Dev", { type: "member-profiles", familyId: "G" });
  must(no.status === 403, `outsider ${no.status}`);
});
await check("history: a member without permission is refused", async () => {
  const r = await call("Bala", { type: "history", familyId: "G", memberId: C.uid });
  must(r.status === 403, `status ${r.status}`);
});
await check("history: admin -> chat message with the start date + note only to Chitra", async () => {
  const before = await notes(B.uid);
  const r = await call("Asha", { type: "history", familyId: "G", memberId: C.uid });
  must(r.status === 200, `status ${r.status} ${JSON.stringify(r.body)}`);
  const ev = (await events("G")).find((e: any) => e.type === "history");
  must(ev && ev.by === A.uid && ev.user === C.uid && /^\d{4}-\d{2}-\d{2}$/.test(ev.from) && ev.at, `event ${JSON.stringify(ev)}`);
  must((await notes(C.uid)) === 1, "Chitra has no note");
  must((await notes(B.uid)) === before, "Bala got a history note");
});
await check("join-request: the admin gets a note", async () => {
  const r = await call("Dev", { type: "join-request", familyId: "G" });
  must(r.status === 200, `status ${r.status}`);
  must((await notes(A.uid)) >= 1, "no note for the admin");
  const no = await call("Esha", { type: "join-request", familyId: "G" });
  must(no.status === 403, `without a request ${no.status}`);
});
await check("approve-join: only the admin; Dev is in with the same time on row + message", async () => {
  const no = await call("Bala", { type: "approve-join", familyId: "G", userId: D.uid, approve: true });
  must(no.status === 403, `member status ${no.status}`);
  const r = await call("Asha", { type: "approve-join", familyId: "G", userId: D.uid, approve: true });
  must(r.status === 200, `status ${r.status} ${JSON.stringify(r.body)}`);
  const g = await get("families/G");
  must(g!.memberIds.includes(D.uid), "not a member");
  const row = await get(`families/G/members/${D.uid}`);
  must(row && row.role === "member" && row.joinedVia === "qr" && row.joinedAt, `row ${JSON.stringify(row)}`);
  must(!(await get(`families/G/joinRequests/${D.uid}`)), "request left");
  const ev = (await events("G")).find((e: any) => e.type === "joined" && e.user === D.uid);
  must(ev && ev.via === "qr" && ev.at === row!.joinedAt, `event ${JSON.stringify(ev)} row ${row!.joinedAt}`);
  must((await notes(D.uid)) === 1, "Dev has no note");
  must((await notes(B.uid)) >= 1 && (await notes(C.uid)) >= 2, "members not told");
});
await check("approve-join: declining just removes the request", async () => {
  await put(`families/G/joinRequests/${E.uid}`, { userId: E.uid, inviteCode: "CODEGabcdefgh", via: "link", createdAt: ts(0) });
  const r = await call("Asha", { type: "approve-join", familyId: "G", userId: E.uid, approve: false });
  must(r.status === 200, `status ${r.status}`);
  must(!(await get(`families/G/joinRequests/${E.uid}`)), "request left");
  must(!(await get("families/G"))!.memberIds.includes(E.uid), "became a member");
});
await check("joined (by link): chat message + a note for every other member", async () => {
  const g = await get("families/G");
  await put("families/G", { ...g, memberIds: [...g!.memberIds, E.uid], createdAt: ts(30), perms: { approveMembers: true } });
  await put(`families/G/members/${E.uid}`, { userId: E.uid, role: "member", status: "active", joinedAt: ts(0), joinedVia: "link", inviteCode: "CODEGabcdefgh" });
  const counts = await Promise.all([A, B, C, D].map((p) => notes(p.uid)));
  const own = await notes(E.uid);
  // Own settings decide the push only: Asha none set, Bala family off, Chitra quiet hours now, Dev all off.
  const prefs: [string, object | null][] = [[A.uid, null], [B.uid, { family: false }], [C.uid, { quietHours: { enabled: true, start: "00:00", end: "23:59" } }], [D.uid, { enabled: false }]];
  for (const [uid, p] of prefs) {
    await put(`users/${uid}/fcmTokens/t-${uid}`, { token: `t-${uid}` });
    if (p) await put(`users/${uid}?updateMask.fieldPaths=notificationPrefs`, { notificationPrefs: p });
  }
  pushes.length = 0;
  const r = await call("Esha", { type: "joined", familyId: "G" });
  must(r.status === 200, `status ${r.status}`);
  must(pushes.length === 1 && pushes[0].token === `t-${A.uid}`, `pushed to ${pushes.map((x) => x.token)}`);
  const ev = (await events("G")).find((e: any) => e.type === "joined" && e.user === E.uid);
  must(ev && ev.via === "link", `event ${JSON.stringify(ev)}`);
  const after = await Promise.all([A, B, C, D].map((p) => notes(p.uid)));
  must(after.every((n, i) => n === counts[i]! + 1), `notes ${counts} -> ${after}`);
  must((await notes(E.uid)) === own, "Esha told about herself");
});
await check("leave-family: a member leaves (row gone, expenses stay, message)", async () => {
  await put(`families/G/expenses/x1`, { familyId: "G", addedBy: C.uid, amount: 50, title: "milk" });
  const r = await call("Chitra", { type: "leave-family", familyId: "G" });
  must(r.status === 200, `status ${r.status}`);
  must(!(await get("families/G"))!.memberIds.includes(C.uid), "still a member");
  must(!(await get(`families/G/members/${C.uid}`)), "row left");
  must(await get("families/G/expenses/x1"), "her expense removed");
  must((await events("G")).some((e: any) => e.type === "left" && e.user === C.uid), "no left message");
  const again = await call("Chitra", { type: "leave-family", familyId: "G" });
  must(again.status === 403, `second leave ${again.status}`);
});
await check("leave-family: the admin leaves -> longest member (Bala) is admin, told", async () => {
  const r = await call("Asha", { type: "leave-family", familyId: "G" });
  must(r.status === 200, `status ${r.status} ${JSON.stringify(r.body)}`);
  const g = await get("families/G");
  must(g && g.ownerId === B.uid && !g.memberIds.includes(A.uid), `group ${JSON.stringify(g)}`);
  must((await get(`families/G/members/${B.uid}`))!.role === "owner", "Bala's row not owner");
  must((await events("G")).some((e: any) => e.type === "admin" && e.user === B.uid), "no admin message");
  const n = await get(`users/${B.uid}/notifications`);
  must(n !== undefined, "no notes");
});
await check("leave-family: the last member leaving deletes the group", async () => {
  const r = await call("Farah", { type: "leave-family", familyId: "H" });
  must(r.status === 200, `status ${r.status}`);
  must(!(await get("families/H")), "group still there");
  must((await count("families/H/members")) === 0, "rows left");
});

cleanup();
report();
process.exit(0);
