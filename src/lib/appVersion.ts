/**
 * The app version, in one place. Bump it (and add a What's New entry in whatsNew.ts) whenever a
 * release brings something users will notice. No imports on purpose: vite.config.ts reads it to
 * write /version.json, which api/cron/notify.ts compares with each user's `appVersion` to send
 * the "new version" notice and reminders.
 */
export const APP_VERSION = "2.10.0";
