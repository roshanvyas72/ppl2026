# PPL 2026 — Community Sports Tournament Portal

Initial web application for **Cricket, Volleyball and Shooting Ball**. The frontend is prepared for GitHub Pages and the registration backend uses Supabase Auth + PostgreSQL.

**Deployment status: frontend source uploaded; backend and OTP are not yet configured. Do not announce registration as open until the setup and tests below are complete.**

## What is included

- Responsive tournament landing page and sport selection.
- Captain phone OTP sign-in flow using Supabase Auth.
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
3. Open **Authentication → Providers** and enable **Phone**.
4. Configure an SMS provider and sender settings in Supabase Authentication. Complete the provider's India delivery/registration requirements and test delivery to your own number. SMS provider charges may apply.
5. In **Project Settings → API**, copy the Project URL and the public anon/publishable key.
6. Edit `app.js` and replace:
   - `YOUR_SUPABASE_URL`
   - `YOUR_SUPABASE_ANON_KEY`

Only the public anon/publishable key belongs in browser code. **Never put the service_role key or database password in this repository.**

## 2. Add the first administrator

1. Sign in once through the portal with the administrator's own phone number after OTP delivery is configured.
2. In Supabase **Authentication → Users**, copy that user's UUID.
3. Run this in SQL Editor, replacing the placeholder:

```sql
insert into public.ppl_admins(user_id)
values ('YOUR-AUTH-USER-UUID');
```

4. Reload the portal. An **Admin** tab should appear for that account. Other verified captains will not see the admin tab and cannot use admin RPCs.

## 3. Publish on GitHub Pages

Repository: https://github.com/roshanvyas72/ppl2026

1. Open repository **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then Save.
4. Wait for the Pages deployment action to complete. Expected address:
   https://roshanvyas72.github.io/ppl2026/

The public website can be previewed before connecting Supabase, but registration remains inactive until database and SMS setup are complete.

## 4. Add tournament content

After schema setup, an authorised project administrator can publish announcements, fixtures and results by inserting rows into `ppl_announcements`, `ppl_fixtures` and `ppl_results` in Supabase SQL Editor and setting `published = true`. Sport values must be exactly `Cricket`, `Volleyball` or `Shooting Ball`.

## 5. Important launch checks

- Confirm exact roster limits and eligibility rules for each sport. The RPC currently has a broad technical ceiling of 40 player records, not an official tournament rule.
- Test OTP delivery, resend behaviour, wrong/expired OTPs and rate limits using the configured provider.
- Test duplicate cases across all three sports, including same mobile, exact identity, spelling variations, and players with no mobile. Organiser review is required for flagged records.
- Verify team name uniqueness, multiple submissions by one captain, and organiser correction/rejection workflows.
- Confirm only confirmed teams are publicly visible and that no player/captain phone numbers are exposed.
- Configure Supabase backups, monitor SMS spend, and restrict project/database administration to trusted organisers.
- Run a privacy/security review before collecting real participant data.

This is an initial implementation, not a claim of production certification. Tournament-specific rules, legal/privacy notice, support contact and complete admin content-management workflows still need organiser approval.
