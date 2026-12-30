# lockingroupchat
Just a messaging app that only lets you talk with the group you create a room and text away


---

# Lock In

A browser-based study room for small groups. Everyone signs in with Google. One student creates a room, copies its eight-character code from Room, and shares it privately. Everyone else selects Join with code. The code admits a student to the full history. Existing members can return from My rooms without entering it again.

## Deploy to Render

1. Create a [Neon Free project](https://console.neon.tech/) for Lock In. Choose Oregon if available. Click Connect, select a direct connection (pooling off), and copy the full PostgreSQL URL including SSL parameters. Use a dedicated empty database. Keep this URL private because it includes the password.
2. In [Google Cloud](https://console.cloud.google.com/), select or create a project. In Google Auth Platform, configure Branding, Audience and Data Access. Use only openid, email and profile. Select External for users outside your organization and add test users while testing. Under Clients create a Web application client. Add this exact authorized redirect URI, including the path and without a trailing slash.

       https://lockingroupchat.onrender.com/auth/callback

   This is a server-side flow. If the console asks for a JavaScript origin use https://lockingroupchat.onrender.com. Keep the client secret out of Git and browser code.
3. [Deploy the Blueprint on Render](https://render.com/deploy?repo=https://github.com/kevinggvagh-png/lockingroupchat). Use a free Hobby workspace. Paste the Neon URL into DATABASE_URL and enter GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Render generates SECRET_KEY. Confirm that the preview lists one Free web service and no database before applying. The startup command creates missing tables. Never commit secrets. If you already deployed a paid service, check its billing separately. This configuration does not migrate existing data or cancel charges.
4. Check the actual service hostname. The requested name is not reserved. If Render assigns another address, change APP_URL in render.yaml and the Google redirect URI to match, then sync. APP_URL must be the exact HTTPS origin without a path. Test /health, then sign in from two different browser profiles. Create a room, join, exchange a message and verify code rotation. A Google organization policy may restrict external sign-ins.
5. Before opening access beyond test users, configure the Google production audience and complete applicable branding checks. Publish your operator contact, privacy policy, retention and deletion procedures. Confirm school and age requirements, review billing and backups, and run a restore test. This package does not set up an operator account, paid resources or a public domain.

## Free plan limits

[Render Free](https://render.com/docs/free) sleeps after 15 minutes without inbound traffic. Opening the app again can take about a minute. The workspace shares 750 free hours per month. [Neon Free](https://neon.com/pricing) limits storage and monthly compute. Close unused room tabs to reduce polling. Check both dashboards for usage. The health endpoint tests the web process only so it does not keep Neon awake. Test database access by creating a room. These tiers are for light usage and offer no guarantee of continuous availability.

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

## Operation and limits

- Built for recent mobile and desktop browsers. No external UI fonts or frontend framework. The active room checks its version every 1.8 seconds while visible. At most 60 items are displayed per page. Older messages remain in PostgreSQL. Load-test before increasing group sizes. A 4 GB device is a design target, not a guarantee for every browser.
- Session cookies last up to seven days. Google verifies identity via OpenID Connect. Account matching uses Google's subject identifier. Display names may repeat. OAuth tokens are not saved in application tables. Only the host sees the current code. Removing a member rotates it. Removal does not prevent a new invitation. Leaving keeps previous contributions. Hosts can delete rooms, including posts and member progress. Database backups may retain data. Messages are not end-to-end encrypted.
- No admin dashboard or automated account erasure. Operators must handle account requests and abuse reports. Use HTTPS, keep credentials private, review logs for sensitive data, and configure database backups. Future schema changes require migrations. The supplied init-db only creates missing tables.
- To test locally in VS Code, use Python 3.12 in a virtual environment. Run `python -m pip install -r requirements.txt` and `python test_app.py`. The test process uses an isolated in-memory database. For a local web server set APP_URL=http://localhost:5000, DATABASE_URL=sqlite:///local.db, a strong random SECRET_KEY and a separate Google web client with http://localhost:5000/auth/callback registered. Run `python -m flask --app app init-db` followed by `python -m flask --app app run`. Open http://localhost:5000. Production requires PostgreSQL for concurrent writers.

## References

- [Google OpenID Connect and exact redirect matching](https://developers.google.com/identity/openid-connect/openid-connect)
- [Render web service binding](https://render.com/docs/web-services), [Blueprint reference](https://render.com/docs/blueprint-spec), [free database expiry](https://render.com/docs/free), [Python versions](https://render.com/docs/python-version)
- [The Learning Scientists on retrieval practice and spacing](https://www.learningscientists.org/blog/2016/8/18-1)
