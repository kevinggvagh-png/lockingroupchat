# lockingroupchat
Just a messaging app that only lets you talk with the group you create a room and text away


---

# Lock In

A browser-based study room for small groups. Everyone signs in with Google. One student creates a room, copies its eight-character code from Room, and shares it privately. Everyone else selects Join with code. The code admits a student to the full history. Existing members can return from My rooms without entering it again.

## Deploy with Netlify and Supabase

1. Create a new [Supabase Free project](https://supabase.com/dashboard/new). In SQL Editor, run [supabase/setup.sql](supabase/setup.sql) once. The script creates private tables, a guarded database function and a row-level security policy for Realtime. Keep the lockin schema private. Do not run tests/rooms.sql on Supabase.
2. Copy the project URL and the publishable key from Connect or Project Settings → API Keys. Use the key starting with sb_publishable_. Never put a secret, service-role key, OAuth secret or database password into this frontend.
3. In [Netlify](https://app.netlify.com/start), import the GitHub repository on the Free plan. Use main, leave the base directory at the root, and set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as build environment variables. The included netlify.toml runs npm run build and publishes dist. Redeploy after changing variables. Choose lockingroupchat as the site name if available.
4. In Supabase Authentication → URL Configuration, set the Site URL and allow the exact redirect URL for the actual Netlify site, including the trailing slash on the redirect URL. For example, use https://lockingroupchat.netlify.app/ if assigned.
5. Open Supabase Authentication → Providers → Google. Copy its callback URL, typically https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), create or update a Web application client. Use the Netlify origin without a trailing slash as the JavaScript origin. Register the exact **Supabase callback** as the authorized redirect URI. Paste the Google client ID and secret only into Supabase’s Google provider settings and enable it. Disable other providers including email and anonymous sign-ins. Keep Google test users configured while in testing.
6. Open two browser profiles with different approved Google accounts, create a room, enter its code and test replies and removal. Verify Realtime by checking that new messages arrive immediately. A project on a free plan may pause after inactivity. Check [Supabase limits](https://supabase.com/pricing) and [Netlify limits](https://www.netlify.com/pricing/) before inviting a large group.

This is a fresh database setup. No previous accounts, messages, paid plans or domain registrations are migrated or canceled by a Git push. Preserve any existing data before retiring earlier services.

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
- Before a public launch, configure your privacy policy and operator contact, Google production audience, data retention, moderation, and backup procedures. Review any school or age requirements.

## References

- [Google login with Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- [Netlify configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/)
- [The Learning Scientists on retrieval practice and spacing](https://www.learningscientists.org/blog/2016/8/18-1)
