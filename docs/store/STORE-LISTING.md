# Dream Pocket — store listing kit (Play Store + App Store)

Written 2026-12-13 from the code and the privacy policy (`src/components/legal/legalContent.ts`, dated 9 Dec 2026).
Keep this file in step with the privacy policy: if one changes, change the other.

## Before the first upload (decisions)
- **App ID:** `capacitor.config.ts` uses `com.expense.manager` — generic and probably taken on Play. Pick a final one before the first upload (it can never change afterwards), e.g. `com.dreampocket.app`, and set it in `capacitor.config.ts`, `android/app/build.gradle` (`applicationId`) and the iOS bundle ID.
- **Developer account name / contact email:** owner Chodisetti Siva Naga Satyanarayana, Kakinada. Support email in the app: snsnarayanac@gmail.com (founder to confirm).
- **Privacy policy URL:** https://dream-pocket.vercel.app/privacy — **Terms:** https://dream-pocket.vercel.app/terms
- **Account deletion URL** (Play requires a web link): the privacy policy section "Deleting your account" (deleting without the app = email request). In the app: Settings > Delete Account erases all data.

## Listing text
- **App name (30):** Dream Pocket: Expense Manager
- **Short description (80):** Track expenses, budgets and family spending. Speak or scan a bill to add it.
- **Category:** Finance. **Tags:** expense tracker, budget, family budget.
- **Full description:**

  Dream Pocket keeps your money simple: every expense, budget and family bill in one place.

  - Add an expense in seconds: type it, speak it (Telugu, Hindi, English and more) or scan a bill.
  - Monthly budgets with a clear "remaining" and alerts before you overspend.
  - Family groups: share a budget, see who spent what, invite by link or QR code.
  - Travel Tracker: split trip costs and settle up by UPI.
  - Reports: monthly summary and a downloadable PDF.
  - Dream AI: ask questions about your own spending.
  - Reminders four times a day so nothing is missed.
  - App Lock with fingerprint or face.
  - 19 languages. Light and dark theme.

  Your data is yours: no ads, no ad trackers, no third-party analytics. Delete your account and all its data from Settings at any time.

- **Graphics:** icon `public/pwa-512x512.png`; feature graphic (1024x500) still to make; phone screenshots `public/screenshots/*.webp` (800x1600, made by `e2e/emu/store-shots.mts` with sample data); share image `public/og-image.png` (1200x630).

## Google Play — Data safety form
Data is **encrypted in transit** (HTTPS everywhere). Users **can request deletion** (in-app Delete Account + email). No data is **sold**. No data is shared for advertising.

| Data type (Play name) | Collected | Shared* | Optional? | Purpose |
|---|---|---|---|---|
| Personal info: Name | Yes | No | Required | Account management, app functionality |
| Personal info: Email address | Yes | No | Required | Account management, app functionality |
| Personal info: User IDs | Yes | No | Required | Account management |
| Financial info: Purchase history / Other financial info (expenses, income, budgets, UPI ID a payer enters) | Yes | No | Required | App functionality |
| Photos (receipts, profile and group photos, payment proofs) | Yes | No | Optional | App functionality |
| Audio (voice entry, processed, not stored) | Yes | No | Optional | App functionality |
| Messages: Other in-app messages (Dream AI chat, family notes) | Yes | No | Optional | App functionality |
| App activity: Other user-generated content (ratings, feedback, problem reports) | Yes | No | Optional | Developer communications, app functionality |
| Device or other IDs (push token, device ID) | Yes | No | Optional | App functionality (notifications) |
| App info and performance: Crash logs / diagnostics | No | — | — | — |
| Location | No | — | — | — |
| Contacts | No | — | — | — |

\* Processing by our service providers (Firebase, Cloudinary, Google Gemini, Vercel) acting for us is **not** "sharing" under Play's definition. Family-group data is visible to the group's members by the user's own choice.

Permissions the Android app asks for: camera (scan bill / photos), microphone (voice entry), biometrics (App Lock), internet (AndroidManifest today). Native push is not wired in the Android shell yet: add `POST_NOTIFICATIONS` when it is. No location, contacts, SMS or call log.

## Apple App Store — App Privacy ("nutrition label")
- **Data used to track you:** None.
- **Data linked to you:** Contact Info (Name, Email Address), Financial Info (Other Financial Info), User Content (Photos, Audio Data, Customer Support, Other User Content), Identifiers (User ID, Device ID). Purpose for all: **App Functionality** (+ Customer Support for support messages).
- **Data not linked to you:** none beyond standard hosting logs.
- **Sign in with Apple:** required by Apple because Google sign-in is offered — the app already has Apple sign-in.
- iOS permission texts are in `ios/App/App/Info.plist` (camera, photos, speech, microphone, Face ID).

## Content rating
Questionnaire answers: no violence, no sexual content, no gambling, no user-to-public sharing (only private family groups), no location sharing. Expected: **Everyone / 4+**.

## Still open
- Feature graphic 1024x500.
- Final App ID (above).
- Firebase App Check: once the reCAPTCHA key is live, add the reCAPTCHA lines back to the privacy policy (see git history of `legalContent.ts`, Chat D) — this form does not change.
