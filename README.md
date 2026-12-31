# lockingroupchat
Just a messaging app that only lets you talk with the group you create a room and text away


---

# Lock In

A browser-based study room for small groups. Create an account using a display name, email as a login ID and a password of at least 10 characters. One student creates a room, copies its eight-character code from Room, and shares it privately. Everyone else selects Join with code. The code admits a student to the full history. Existing members can return from My rooms without entering it again.

## Deploy with Netlify and Supabase

1. Create a new [Supabase Free project](https://supabase.com/dashboard/new). In SQL Editor, run [supabase/setup.sql](supabase/setup.sql) once. The script creates private tables, a guarded database function and a row-level security policy for Realtime. Keep the lockin schema private. Do not run tests/rooms.sql on Supabase.
2. Copy the project URL and the publishable key from Connect or Project Settings → API Keys. Use the key starting with sb_publishable_. Never put a secret, service-role key, OAuth secret or database password into this frontend.
3. In [Netlify](https://app.netlify.com/start), import the GitHub repository on the Free plan. Use main, leave the base directory at the root, and set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as build environment variables. The included netlify.toml runs npm run build and publishes dist. Redeploy after changing variables. Choose lockingroupchat as the site name if available.
4. Run supabase/signup.sql after the main schema. Keep the Supabase Email provider enabled and deploy supabase/functions/register/index.ts as the register Edge Function with JWT verification off for first-time registration. Set its allowed origin to the exact production website origin. It uses the server-only Supabase administrative key and is rate limited. Never put this key in Netlify or browser JavaScript.
5. No Google Cloud setup is required. Emails are normalized and hashed in the browser to derive an internal, non-deliverable alias. This identifier is pseudonymous, not proof of email ownership. Only the internal alias is confirmed by the registration service. Never use it for trusted email or access by domain. Passwords go to Supabase over HTTPS. The recovery service recomputes the same ID from the email and requires a single-use link sent to that address.
6. Open two browser profiles with different Lock In accounts, create a room, enter its code and test replies and removal. Verify Realtime by checking that new messages arrive immediately. A project on a free plan may pause after inactivity. Check [Supabase limits](https://supabase.com/pricing) and [Netlify limits](https://www.netlify.com/pricing/) before inviting a large group.

This is a fresh database setup. No previous accounts, messages, paid plans or domain registrations are migrated or canceled by a Git push. Preserve any existing data before retiring earlier services.

## Password recovery

On a fresh deployment run supabase/recovery.sql once after the signup schema. Deploy supabase/functions/recover/index.ts as recover with JWT verification off because the reset link authenticates the request. Keep the website origin in both Edge Functions in sync with your production domain.

Create a verified sender in Brevo, then set BREVO_API_KEY under Supabase → Edge Functions → Secrets. With multiple senders or a send-only key, also set BREVO_FROM_EMAIL to the verified sender. Keep keys out of the repository and browser. Disable click tracking or link rewriting for password emails. Confirm delivery in a test mailbox before announcing availability.

Users choose Forgot password, submit their email, open the link, and enter a new password twice. The server accepts each token once for 15 minutes and throttles requests. Reset links are cleared from the address bar on load. Requesting a link alone never changes a password. Without a configured sender the site reports delivery unavailable. Accounts registered with a mistyped email can be recovered by the actual holder of that inbox. Use only email addresses you control.

## Twenty study and messaging features

1. Shared session goal set by the host
2. Synchronized 25 or 50 minute focus sessions
3. Shared five-minute break timer
4. Collaborative task list with completion tracking
5. Task due dates
6. Shared study notes
7. Plain text export of the visible notes page
8. Shared two-sided flashcards
9. Recall practice with hidden answers
10. Individual spaced review schedules
11. Group question board
12. Resolved question markers
13. Yes/no polls with one changeable vote per member
14. HTTPS resource library
15. Quoted replies from any section into chat
16. Host pins across sections
17. Private saved items
18. Text search across room posts via All, or within a section
19. Per-room chat drafts for the current browser tab
20. Author editing with an edited marker and poll vote reset

Use the horizontal section bar to reach all tools on small screens. Select the three dots for item actions. Flashcards marked Again become due after a minute. Successful recalls advance through 1, 3, 7, 14 and 30 days. This is a simple practice schedule, not an individualized prediction. The timer uses a shared deadline and does not require background browser alarms.

## Operation and testing

- Netlify builds the static website with Node 22. Run `npm ci` and `npm run build` with the two public variables set to generate dist. Serve that directory over HTTP for local testing and register the local site URL with Supabase. The application needs no separate Python process.
- To run the SQL integration tests, use an empty disposable local PostgreSQL database with a privileged test role. From the repository root run `psql -v ON_ERROR_STOP=1 -d lockin_test -f tests/rooms.sql`. This creates mock auth functions and test roles. Never run it in the hosted project.
- The session lives in browser storage. Sign out before leaving a shared device. Room access uses the authenticated Supabase identity, not the display name. Posts stay after leaving. Removing someone rotates the invite code. Only share codes with trusted people. A host can delete an entire room. Messages are not end-to-end encrypted.
- A Supabase Realtime subscription delivers only change notifications to the affected users. The browser requests up to 60 items per page through a membership-checked function. If the socket is unavailable, the visible room retries every ten seconds. Tab focus triggers a refresh. This build targets recent browsers and small groups. Validate performance on target devices before scaling.
- Before a public launch, configure your privacy policy and operator contact, data retention, moderation, and backup procedures. Review any school or age requirements.

## References

- [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords)
- [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- [Netlify configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/)
- [The Learning Scientists on retrieval practice and spacing](https://www.learningscientists.org/blog/2016/8/18-1)
