# PPL 2026 — Community Sports Tournament Portal

Initial web application for **Cricket, Volleyball and Shooting Ball**. The frontend is prepared for GitHub Pages and the registration backend uses Supabase Auth + PostgreSQL. Captain mobile verification uses a free, self-initiated Telegram contact-sharing challenge (not SMS OTP).

**Deployment status: frontend source uploaded; Telegram verification and registration are not yet live. Do not announce registration as open until the migration, bot webhook and tests below are complete.**

## What is included

- Responsive tournament landing page and sport selection.
- Captain mobile verification through a one-time Telegram deep link and Telegram's Share My Phone Number button. The bot verifies that the shared contact is the Telegram account owner's own contact and that it matches the number entered on the website.
- Team and player registration fields: player name, father's name, village and optional mobile.
- Database-side duplicate screening across all sports. Matching uses phone, exact name + father's name + village, and a conservative fuzzy name/father match with village.
- Possible duplicates are flagged for organiser review; captains are not shown other participants' identity/contact details.
- Public directory is restricted to **confirmed teams** and does not expose phone numbers.
- Public announcements, fixtures and results sections.
- Admin-only registration list and confirm/reject actions, protected by a Supabase admin allowlist.
- Audit entries for registration status changes.

The admin page currently supports registration review/status changes. Fixtures, results and announcements are entered by an authorised database administrator in Supabase SQL Editor; a dedicated content-management interface is not included yet.

## 1. Create and configure Supabase

1. Create a Supabase project at https://supabase.com.
2. Open **SQL Editor** and run the complete `supabase_schema.sql` file from this repository.
3. Open **Authentication → Sign In / Providers** and enable **Anonymous Sign-Ins**. Email and Phone providers are not required for captain verification.
4. Run the additive migration `supabase/migrations/20261128_telegram_phone_verification.sql` in SQL Editor. Do not rerun the original schema for this migration.
5. In **Project Settings → API**, copy the Project URL and the public anon/publishable key.
6. Edit `app.js` and replace:
   - `YOUR_SUPABASE_URL`
   - `YOUR_SUPABASE_ANON_KEY`
- `SET_YOUR_PPL_BOT_USERNAME` with the bot username (without @).

Only the public anon/publishable key and bot username belong in browser code. **Never put the service_role key or database password in this repository.**

## 2. Create the Telegram verification bot

1. In Telegram, open [@BotFather](https://t.me/BotFather) and send `/newbot`.
2. Name it `PPL 2026 Verification` and choose an available username ending in `bot`.
3. Copy the bot token. Never place it in GitHub or browser JavaScript.
4. In Supabase, deploy the Edge Function at `supabase/functions/telegram-verification/index.ts`.
5. Deploy the function from the Dashboard: **Edge Functions → Deploy a new function → Via Editor**. Name it `telegram-verification`, paste the complete contents of the repository file `supabase/functions/telegram-verification/index.ts`, and deploy. Open the function settings and turn **Verify JWT** off; the webhook instead checks Telegram's `X-Telegram-Bot-Api-Secret-Token` header. This is required because Telegram cannot send a Supabase user JWT.
6. Open **Edge Function Secrets** and add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`. Supabase injects the project URL and secret API key variables for the function. Never add these values to GitHub.
7. Register the Telegram webhook using the function URL and the same webhook secret. PowerShell example:

```powershell
$BotToken = Read-Host 'Telegram bot token'
$WebhookSecret = Read-Host 'Telegram webhook secret'
$ProjectRef = Read-Host 'Supabase project ref'
$WebhookUrl = "https://$ProjectRef.supabase.co/functions/v1/telegram-verification"
$Body = @{ url = $WebhookUrl; secret_token = $WebhookSecret; allowed_updates = '["message"]' }
Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$BotToken/setWebhook" -ContentType 'application/x-www-form-urlencoded' -Body $Body
```

8. Set `TELEGRAM_BOT_USERNAME` in `app.js` to the username without @ and commit the change.

Telegram's Bot API and contact-sharing button are free. This flow does not send SMS or an outbound WhatsApp OTP. Captains must have Telegram and choose to share their own number. The bot requires an internet-accessible Supabase Edge Function webhook.

## 3. Add the first administrator

1. In Supabase **Authentication → Users**, create an admin user with email and password (do not use anonymous sign-in for the organiser account).
2. Copy that user's UUID.
3. Run this in SQL Editor, replacing the placeholder:

```sql
insert into public.ppl_admins(user_id)
values ('YOUR-AUTH-USER-UUID');
```

4. Reload the portal. An **Admin** tab should appear for that account. Other verified captains will not see the admin tab and cannot use admin RPCs.

## 4. Publish on GitHub Pages

Repository: https://github.com/roshanvyas72/ppl2026

1. Open repository **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then Save.
4. Wait for the Pages deployment action to complete. Expected address:
   https://roshanvyas72.github.io/ppl2026/

The public website can be previewed before connecting Supabase, but registration remains inactive until the Telegram bot, Edge Function, and Supabase migration are configured.

## 5. Add tournament content

After schema setup, an authorised project administrator can publish announcements, fixtures and results by inserting rows into `ppl_announcements`, `ppl_fixtures` and `ppl_results` in Supabase SQL Editor and setting `published = true`. Sport values must be exactly `Cricket`, `Volleyball` or `Shooting Ball`.

## 6. Important launch checks

- Confirm exact roster limits and eligibility rules for each sport. The RPC currently has a broad technical ceiling of 40 player records, not an official tournament rule.
- Test Telegram link expiry, wrong-number contact sharing, sharing another person's contact, repeated challenges and webhook authentication.
- Test duplicate cases across all three sports, including same mobile, exact identity, spelling variations, and players with no mobile. Organiser review is required for flagged records.
- Verify team name uniqueness, multiple submissions by one captain, and organiser correction/rejection workflows.
- Confirm only confirmed teams are publicly visible and that no player/captain phone numbers are exposed.
- Configure Supabase backups and restrict project/database administration to trusted organisers.
- Run a privacy/security review before collecting real participant data.

This is an initial implementation, not a claim of production certification. Tournament-specific rules, legal/privacy notice, support contact and complete admin content-management workflows still need organiser approval.


## Telegram verification limitations and privacy

- This is a phone ownership check using Telegram's own contact-sharing interaction, not a numeric SMS OTP.
- A captain must have Telegram installed and must start the PPL bot from the one-time link created by the website.
- The backend verifies the sender's Telegram user ID and requires Telegram's shared contact user ID to match the sender. The shared phone must match the phone typed on the website.
- Incoming verification is initiated by the captain; the bot's transactional reply is sent through Telegram Bot API, which is free subject to Telegram platform limits.
- Never expose the Telegram bot token, Supabase secret/service-role key or database password in GitHub Pages or browser code.
- Keep the anonymous captain session in the browser; the portal's Back to home action does not sign out the anonymous captain, preserving their verified registration session.
- If a captain does not use Telegram, this free method will not verify their mobile. SMS OTP and WhatsApp Business Platform have separate provider/onboarding and possible message costs.
- The original SQL schema must be run first; then execute the additive Telegram migration once.
