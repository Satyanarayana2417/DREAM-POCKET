# HANDOFF — Dream Pocket (expense-harmony)

Last updated: 2026-12-13 16:15 IST (Chat K built + tested; deploy + rules v4 publish = see Next steps 1)

## State
- Stack: React + Vite + TanStack Router/Query, Firebase Auth + Firestore (project `expensemanager-36736`, in another Google account, not in this laptop's Chrome), Cloudinary, Vercel (`main` = Production https://dream-pocket.vercel.app, auto-deploys), Capacitor android/ios (bundles `dist`, so native builds run old code).
- Lovable-connected repo: never rewrite pushed history (AGENTS.md). `origin` carries the account name (Satyanarayana2417@).
- Live features: Dream AI Phase 1 (`api/dream-ai.ts` reads Firestore REST with the USER's token, so rules apply to it), notifications 4x/day + family pushes (`api/cron/notify.ts`, `api/family-push.ts` use the service account and skip rules), family invites + join links, Travel Tracker, late-joiner history, 19 languages. Details: `docs/archive/2026-12-06-items-6-8-languages.md`, `docs/archive/2026-12-06-parts-1-4.md`, `docs/archive/2026-12-04-notifications-setup.md`.
- **SECURITY: rules v2 LIVE since 2026-12-06 12:26 IST** (published in the founder's Chrome fb2d02dd, Firestore > Rules, paste + Publish; text = repo `firestore.rules`). `npm run test:rules` 202/202. Live 3-user test on dream-pocket.vercel.app with QA accounts (made + deleted again): 23/23 pass (invite accept, link join, late joiner, live updates both ways, history share, server notes, attacks blocked, delete group).
  - v2 adds: late joiners read only `createdAt >= their joinedAt` (app queries ask exactly that: `historySince` in data.ts, Dream AI too); a join must write family + own member row in ONE batch (`joinWrites`), link joins carry `inviteCode` = family's current code; inbox create = owner only, all cross-user notes come from `api/family-push.ts` (invite, joined, accepted, declined, history, delete-family, travel) with create-once ids.
  - Earlier v1 summary still true: own money data owner-only, users readable by verified users, families members-only, travel payers rules, links get-by-code only.
  - "Verified" = Google/Apple, email_verified, or `siva@gmail.com`.

- Older notes (Chats A-F): `docs/archive/2026-12-07-handoff-history.md`.

## Next steps
1. **Chat K DONE (2026-12-13), items 21-28 + audit (a)-(c) + App Check monitor.** Chats J/D notes: `docs/archive/2026-12-13-handoff-history.md`.
   - Rules v4 (`firestore.rules`, tests 280/280): group `perms` (`src/lib/group-perms.ts`, admin = `ownerId`), `events` (system messages, server-written only), `joinRequests` (approve new members), `groupReports`, `profiles/{uid}` public get-only. (a) family doc no longer readable by link holders; join page reads only the link (name/photo/approve kept in sync). (b) `users` private; exact-email lookup via server `find-user` (40/day); names via `profiles` + server `member-profiles` backfill. (c) `perMember` keys must be members.
   - Server `api/family-push.ts`: joined/added/history/left/admin events, `join-request`, `approve-join`, `leave-family` (next admin = earliest joinedAt), `find-user`, `member-profiles`. Tests: `e2e/emu/chat-k-server.mts` 11/11, delete-account 8/8.
   - UI: `GroupChatExtras.tsx` (event bubbles, Send history sheet, Group permissions, join requests, invite sheet + QR, Exit, Report, Admin badge); "owner" -> "admin". UI test `e2e/emu/chat-k.mts`: Chrome 7/7; Windows WebKit flaky on multi-user emulator runs (see Gotchas).
   - Helpers: notifications switch root cause + varied daily notes + tap opens page + update notices (`api/cron/notify.ts`, `src/lib/appVersion.ts`, `dist/version.json`, `scripts/test-notify.mts` pass); offline messages (`src/lib/net-errors.ts`); 2-second intro back (`LaunchIntro.tsx`).
   - App Check: reCAPTCHA Enterprise key (public site key default in `src/lib/firebase.ts`), Firebase App Check registered, **MONITOR only** (Firestore + Auth "Unenforced", no `APPCHECK_ENFORCE`). Enforce only after the metrics show real users verified.
   - Late adds (founder, same day): QR scanner = Family page > Invitations > scan icon (`InviteScanner.tsx`, lib `qr-scanner` 1.4.2; camera, or "Choose photo" for a screenshot; takes only the invite code). Chat themes = group chat 3-dots > Chat theme (`ChatThemeSheet.tsx`, `src/lib/chat-themes.ts`; 8 light + 8 dark wallpapers, per device in localStorage `dp-chat-theme`).
   - Version 2.8.0 + What's New. 19 languages complete (i18n check 0).
   - Founder wants groups/chats to feel like WhatsApp end to end. Next WhatsApp gaps (Chat L idea): more than one admin (Make/Dismiss admin), admin removes a member, group description, mute group notifications, reply to an expense. The founder opened WhatsApp Web in some Chrome for reference, but it is not in this laptop's confirmed Chrome (fb2d02dd); ask which one before looking (never guess a "Browser N").
   - OPEN audit: (d) Gemini per-user limit; (e) remove `siva@gmail.com` from `verified()`.
2. Waiting on the founder: real-phone retries (Telugu voice; App Lock + Scan bill on Android/iPhone; Share Receipt to WhatsApp). Contact email in legal pages `snsnarayanac@gmail.com` (confirm).
4. Native builds bundle old `dist` (rebuild + reinstall for native).
5. Dream AI Phase 2 (owner's 19-section spec). Group-info "Others" row for expenses of people who left.
History of Chats G/H/I: `docs/archive/2026-12-08-handoff-history.md`.

## Gotchas
- Rules tests: `npm run test:rules` (firebase emulators:exec, port 8181, project `demo-dreampocket`). On Windows the emulator's java.exe can stay alive after the run (port 8181 then "taken"): either close that java.exe, or load rules into the running emulator with `PUT http://127.0.0.1:8181/emulator/v1/projects/demo-dreampocket:securityRules` body `{"rules":{"files":[{"name":"firestore.rules","content":"..."}]}}`, clear with `DELETE .../databases/(default)/documents`, and run `FIRESTORE_EMULATOR_HOST=127.0.0.1:8181 node --experimental-transform-types scripts/test-firestore-rules.mts`.
- Rules engine: `list[0:0]` throws (index -1), guard with `n == 0 ||`. `get()` on a missing doc errors (deny), so gets of possibly-missing docs use `resource == null ||`.
- Any new Firestore read/write in the app needs a rule + a line in `scripts/test-firestore-rules.mts`, else it is denied once the rules are live.
- Text: wrap in `t()`, run `npm run i18n`, add every `src/locales/<lang>.json`, `npm run i18n -- --check` must exit 0 (rules in `docs/specs/2026-12-06-languages.md`).
- Budget `spent` = sum of `isBudgetExpense` amounts (profit is negative, raises Remaining); Home/expenses exclude budget items. `ExpenseForm` is shared by add, edit, budget and family.
- Travel checks: `node --experimental-transform-types scripts/test-travel.mts` (51 pass). QA harness `vite.qa.config.ts` (port 8099) with mocks in `.qa/data.ts`.
- Windows WebKit + emulator: several logged-in pages at once stall Firestore ("rewinding of the data stream failed"); `e2e/emu/firebase-emu.ts` forces long polling for WebKit, still flaky. Judge multi-user flows on Chrome; WebKit single-page runs are reliable.
- E2E kit (`e2e/emu/`, Playwright = `C:/Users/Latitude/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs`, start emulators with the global `firebase` CLI, not npx): emulators from a scratch firebase.json (firestore 8181 + auth 9099, singleProjectMode) + `npx vite --config e2e/emu/vite.emu.config.ts` (:8098); `.qa/e2e-voice.mts` also runs on :8098 and needs a wav for the fake mic (any 12 s tone works).
- Multi-user QA: `.qa/` (git-ignored). Emulator: Firestore emulator :8181 + `firebase emulators:start --only auth` (port 9099, scratch firebase.json) + `npx vite --config .qa/vite.emu.config.ts` (:8098), then `node --experimental-transform-types .qa/e2e-family.mts <playwright index.mjs> <shots dir>`. Live: `.qa/e2e-live.mts <pw> <shots> <qa-users.json> v2` (needs verified test accounts; delete them after with `.qa/qa-cleanup.mts`). Playwright uses installed Chrome (`channel: "chrome"`).
