# PPL 2026 — Community Sports Tournament Portal

Responsive portal for Cricket, Volleyball and Shooting Ball. Frontend: GitHub Pages. Backend: Supabase PostgreSQL and Auth.

## Captain registration: no OTP

Captains can submit a team directly. No SMS, WhatsApp, Telegram, email OTP, or captain account is required.

- Captain enters their name and mobile number as contact information.
- The mobile number is NOT independently verified. A captain can enter an incorrect or another person's number.
- Captains enter sport, team name, village and player roster.
- Player name, father's name and village are required. Player mobile is optional.
- Server-side duplicate screening works across all three sports. It checks mobile (where provided), exact name + father's name + village, and a conservative fuzzy name/father match within the same village.
- Potential duplicates are stored privately for organiser review. Captains do not see other participants' identity/contact details.
- New registrations are Pending until organiser approval.
- Only confirmed teams appear in the public team directory. Captain/player phone numbers are not published.

Admin access remains protected by Supabase email/password authentication and the admin allowlist. No admin credentials or database secrets belong in GitHub.

## 1. Existing Supabase project

Because the original schema has already been run in your PPL 2026 project:

1. Open Supabase SQL Editor.
2. Copy and execute the complete migration file:
   supabase/migrations/20261128_public_captain_registration_no_otp.sql
3. No SMS provider, Telegram bot, WhatsApp Business setup, or captain authentication is required.
4. In Project Settings → API, copy the Project URL and the public anon/publishable key.
5. Open app.js in the GitHub repository and replace YOUR_SUPABASE_URL and YOUR_SUPABASE_ANON_KEY.

The migration makes captain registration callable by the public anon role, while private tables remain inaccessible directly. The RPC returns only a registration reference and duplicate-review flag.

## 2. Create the first administrator

1. In Supabase Authentication → Users, create an administrator with email and password.
2. Copy that user's UUID.
3. Run this in SQL Editor, replacing the placeholder:

    insert into public.ppl_admins(user_id)
    values ('YOUR-AUTH-USER-UUID');

4. Open Organiser login in the portal and sign in. The Admin tab appears only for an account on the server-side admin allowlist.

Do not use captain registration as an admin account.

## 3. Publish on GitHub Pages

Repository: https://github.com/roshanvyas72/ppl2026

GitHub Pages should use branch main and folder / (root). Expected site:
https://roshanvyas72.github.io/ppl2026/

## 4. Tournament content

An authorised project administrator can publish announcements, fixtures and results by inserting rows into ppl_announcements, ppl_fixtures and ppl_results in Supabase SQL Editor and setting published = true. Sport values must be exactly Cricket, Volleyball or Shooting Ball.

## 5. Before public launch

- Confirm official roster limits and eligibility rules for each sport. The database currently has a technical ceiling of 40 players, not an official tournament rule.
- Test one registration for each sport.
- Test cross-sport duplicate cases: same mobile, exact name/father/village, spelling variation, and entries without mobile.
- Confirm public users cannot read private team/player tables or use admin RPCs.
- Confirm only confirmed teams appear publicly and no phone numbers are exposed.
- Because captains are not verified, add CAPTCHA and request-rate controls before widely sharing the public registration link. This reduces automated spam but does not verify phone ownership.
- Configure backups, restrict project administration, and prepare a privacy notice/support contact before collecting real participant data.

This is an initial implementation, not a claim of production certification. Tournament-specific rules, privacy notice, support contact and full admin content-management workflows still need organiser approval.
