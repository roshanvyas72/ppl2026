# PPL 2026 — Community Sports Tournament Portal

Portal: https://ppl2026.pages.dev/  
Repository: https://github.com/roshanvyas72/ppl2026  
Backend: Supabase PostgreSQL and Auth.

## Event identity

- Official name: **Pushkarna Premier League 2026 (PPL-2026)**.
- Organiser: **Mehro Ka Guda**.
- Dedicated in memory of **Late Shri Lakshmilal Ji Pushkarna**.
- Hindi is the default portal language; visitors can switch to English.

## Entry window and fees

- Team entry period: **1 December to 15 December 2026**.
- Cricket entry fee: **₹1,100**.
- Volleyball entry fee: **₹500**.
- Shooting Ball entry fee: **₹500**.
- **Aayojak village fee waiver:** All teams whose village is **Mehro Ka Guda** are exempt from entry fees in Cricket, Volleyball and Shooting Ball (₹0). This waiver is village-based and does not depend on the sport. Girls’ Volleyball remains free for teams from every village.
- Mehro Ka Guda teams still require captain verification, but do not require payment verification before organiser confirmation. The admin queue and team cards must not show them as entry-fee pending.
- UPI payment options on the portal:
  - **Sanjay Pushkarna:** 8107971532 (`8107971532@ibl`)
  - **Roshan Vyas:** 8947075154 (`8947075154@yescred`)
  - Both QR scanners are displayed with their recipient names in the payment panel.
- The public home page displays the entry window, sport-wise fees, minimum squad sizes, registration/edit-code guidance, and publication notes. Player mobile-number optionality is kept in the registration workflow rather than the home dashboard cards.

## Portal languages

- The public portal opens in Hindi by default.
- Visitors can switch between Hindi and English using the language button in the top navigation.
- The selected language is remembered in that browser. Team names, player names, village names and organiser-entered announcements remain as entered.

## Public team and player transparency

- The main navigation is labelled **टीम एवं खिलाड़ी / Teams & Players**. The public directory has separate **Teams** and **Players List** views, with Cricket, Volleyball and Shooting Ball filters.
- **Teams** shows compact team-name and captain details (name, father's name and village), with a search field for team, captain or village.
- **Players List** groups registered players by team. Visitors can filter by team and search player name, father's name or village. Player groups are collapsible to keep mobile browsing manageable.
- Captain details are shown separately in Teams; player rows list the other registered members.
- The existing Village field records the captain's village; the team name itself is shown without a repeated village label.
- Captain/player mobile numbers remain private. The captain's father's name is mandatory for new registrations and captain edits.
- Pending and rejected registrations remain private.

## Team roster requirements

The captain is included in the official minimum team size and is **not an additional player on top of the minimum**. The captain is entered separately in the Captain Name field; the player list is for the remaining members:

- Cricket: 11 members total, including the captain (10 additional player entries). Every Cricket member, including the captain, must have a valid mobile number.
- Volleyball: 6 members total, including the captain (5 additional player entries). Player mobile numbers are optional.
- Volleyball – Girls: an organiser may create and confirm a team with the captain details only and no player rows while `player_list_received=false`. The team remains Confirmed, while its player list is explicitly shown as pending. When the organiser marks the list as received, the normal minimum of 6 members (captain + 5 player entries) is enforced. Girls’ Volleyball entry fee is ₹0.
- Shooting Ball: 7 members total, including the captain (6 additional player entries). Player mobile numbers are optional.
- The portal validates these rules during registration and captain edits. The deferred database trigger enforces the same captain-inclusive totals for organiser and spreadsheet changes, except for the explicit Girls’ Volleyball pending-roster state. A change that would leave another team below its minimum or a Cricket player entry without a valid mobile number is rejected.
- Player and captain mobile numbers must be real; all-identical and obvious sequence placeholders such as `0000000000` are rejected. Each number may appear only once within the same roster, including the captain. A player mobile number matching another registered player's record is flagged for organiser review, since a player may participate in more than one sport.

Apply `supabase/migrations/20261129_captain_included_in_roster_minimum.sql` followed by `supabase/migrations/20261129_mobile_number_validation.sql` in Supabase SQL Editor after the existing PPL management, captain-edit and sport-roster migrations. The final migration also recreates the deferred trigger function so captain-phone changes are revalidated.

## Captain registration and self-service editing

Captains can submit teams without OTP or an account. The captain's mobile is format-validated and collected as contact information, but ownership is not independently verified by OTP. New registrations begin as Pending. Player duplicate screening runs across all three sports, with potential matches kept in the organiser-only review queue.

After the captain-edit migration is applied, every new registration receives a private 48-character edit code once. The captain must save both the displayed registration reference and edit code. The pair lets the captain reload private team details, add/correct/remove players, and update team/captain contact details without an account or OTP. Only the SHA-256 hash of the edit code is stored in Supabase.

Edits to a confirmed team automatically return it to Pending for organiser review. Rejected teams must contact the organisers. Existing teams registered before the edit-code migration do not receive edit codes retroactively; organisers can update those records from the Admin panel or private spreadsheet. A lost edit code cannot be recovered by public users; the organiser must assist.

Public registration and captain self-edit requests are sent through the `ppl-public-actions` Supabase Edge Function. It validates the portal origin and public project key, enforces persistent per-IP rate limits (stored as keyed hashes rather than raw IP addresses), and rejects submissions that fill the off-screen honeypot field. Direct anonymous execution of the underlying `ppl_submit_team`, `ppl_captain_edit_load` and `ppl_captain_edit_team` database RPCs is disabled. A Cloudflare Turnstile CAPTCHA is still recommended for stronger bot protection before broad public promotion.

## Supabase setup

The original schema and no-OTP migration have already been applied to the PPL 2026 project.

Run these migrations in Supabase SQL Editor, in this order:

1. `supabase/migrations/20261128_management_transparency_spreadsheet.sql`
2. `supabase/migrations/20261128_fix_audit_team_delete_fk.sql` — preserves audit entries and detaches their team reference when a team is permanently deleted.
3. `supabase/migrations/20261128_captain_team_edit_code.sql` — issues private edit codes for new registrations and enables captain self-service edits.
4. `supabase/migrations/20261128_sport_roster_requirements.sql` — enforces sport-specific minimum player counts and mandatory Cricket player mobile numbers.
5. `supabase/migrations/20261129_captain_included_in_roster_minimum.sql` — includes the captain in the minimum team count.
6. `supabase/migrations/20261129_mobile_number_validation.sql` — rejects invalid placeholder numbers, blocks repeated mobile numbers within a team (including the captain), and updates the deferred validation triggers.
7. `supabase/migrations/20261129_captain_father_details.sql` — collects the captain's father's name, returns it through the public confirmed-team view, and includes the captain in the public roster with father name and village.
8. `supabase/migrations/20261129_spreadsheet_captain_details.sql` — includes captain father's name in admin spreadsheet exports and updates.
9. `supabase/migrations/20261129_public_transliteration_cache.sql` — creates the private server-only cache for Hindi/English name script conversion.
10. `supabase/migrations/20261129_add_tournament_bracket_and_match_schedule.sql` — adds the bracket, round, match-key and match-time fields.
11. `supabase/migrations/20261129_export_bracket_fields_with_results.sql` — exports bracket metadata and fixture-linked result details to the organiser workbook.
12. `supabase/migrations/20261129_validate_match_winner.sql` — validates that a recorded winner belongs to the match.
13. `supabase/migrations/20261129_manual_knockout_team_entry.sql` — disables automatic BYE and winner advancement so organisers enter each next-round team manually.
14. `supabase/migrations/20261129_prepare_sport_bracket_templates.sql` — creates the initial tournament bracket templates. `supabase/migrations/20261220141143_support_four_tournament_groups.sql` — expands Cricket and Volleyball fixtures to Groups A–D with two semi-finals and a final.
15. `supabase/migrations/20261201_ppl_whatsapp_notification_log.sql` — legacy WhatsApp alert log (the portal no longer invokes the WhatsApp function).
16. `supabase/migrations/20261202_ppl_browser_push_notifications.sql` — creates private organiser-device subscription and notification log tables.
17. `supabase/migrations/20261209122000_ppl_public_view_rls_and_rpc_hardening.sql` — changes public roster views to SECURITY INVOKER with confirmed-only RLS, restricts organiser RPC access, optimises published-content policies and indexes foreign keys.
18. `supabase/migrations/20261209123000_ppl_public_actions_rate_limits_and_rpc_lockdown.sql` — adds a private persistent per-IP rate limiter and restricts public registration/captain-edit RPC execution to the server-side Edge Function.
19. `supabase/migrations/20261211_provisional_entries_and_payment_ledger.sql` — adds organiser-only provisional team entries, an immutable receipt ledger with reversal history, collector-wise totals and automatic payment-verification sync when a full team is linked.
20. `supabase/migrations/20261211_reconcile_existing_verified_teams_to_entry_ledger.sql` — allows Pending and Confirmed full registrations to be reconciled to the payment ledger only when any existing payment verification is backed by a full ledger amount.
21. `supabase/migrations/20261211143000_auto_team_entry_ledger_and_whatsapp_provisional.sql` — automatically creates a ledger row for every full team registration or links a matching provisional reservation; adds source/legacy-reconciliation status and supports Volleyball-Girls registrations.
22. `supabase/migrations/20261211150000_exclude_legacy_receipts_from_outstanding.sql` — separates legacy-receipt reconciliation from the current outstanding balance.
23. `supabase/migrations/20261215042522_girls_volleyball_confirmed_with_roster_pending.sql` — adds the Girls’ Volleyball admin workflow for confirming teams before their player list is received.
24. `supabase/migrations/20261215063500_girls_volleyball_captain_only_roster_exception.sql` — allows those Girls’ Volleyball teams to be saved with the captain only while the player list is pending; restores the six-member minimum when the list is marked received.
25. `supabase/migrations/20261215174500_aayojak_village_confirmation_fee_waiver.sql` — allows Mehro Ka Guda teams in Cricket, Volleyball and Shooting Ball to be confirmed without payment verification, while retaining mandatory captain verification.
26. `supabase/migrations/20261216001500_admin_add_volleyball_team.sql` — adds an organiser-only workflow to create a complete regular Volleyball team as Pending, requiring the captain plus at least five players and reusing existing player validation, duplicate review and fee-ledger logic.
27. `supabase/migrations/20261216095000_entry_fee_waiver_override.sql` — adds an auditable per-entry fee-waiver override while preserving the generated entry-fee calculation for standard sport fees and the village-based Aayojak exemption.
28. `supabase/migrations/20261216123026_duplicate_scan_review_actions.sql` — stores organiser decisions for potential duplicate pairs found in the full existing-player scan; decisions are private, persistent, and reopenable.
29. `supabase/migrations/20261216125656_duplicate_meeting_register.sql` — adds Confirmed Duplicate to full-scan decisions and creates an administrator-only export for the consolidated sport-wise meeting register.

It creates:
- `ppl_public_players`, a public view showing confirmed player names, fathers’ names and villages only. Captain/player mobile numbers and other private registration fields are excluded from this public view.
- `ppl_admin_sheet_export()`, an administrator-checked export of private team/player and tournament content records.
- `ppl_admin_sheet_apply()`, an administrator-checked batch add/update/delete function for tournament content and update/delete function for existing teams/players.

The spreadsheet RPCs use the signed-in organiser's Supabase session. Captain edit RPCs use the one-time private registration reference/edit-code pair. A service-role/secret key is not required or permitted in the frontend or spreadsheet.

### Public data and function security

- `ppl_public_teams` and `ppl_public_players` are `SECURITY INVOKER` views. Their underlying table grants expose only public team/player name, father-name and village fields; private mobile numbers and captain edit-code hashes are not granted to public roles.
- Public team/player rows are visible only when the parent team is `Confirmed`. Do not add public policies or broad table grants to the private registration tables.
- Public registration and captain self-edit requests must go through the `ppl-public-actions` Edge Function. The underlying `ppl_submit_team`, `ppl_captain_edit_load` and `ppl_captain_edit_team` RPCs are executable only with the server-side service role. The Edge Function applies persistent per-IP limits and a honeypot check; raw IP addresses are not stored.
- Organiser RPCs remain available to the signed-in `authenticated` role for the portal and spreadsheet connector, but each privileged function checks `ppl_is_admin()` against the `ppl_admins` allowlist. Anonymous execution is revoked. Keep these checks in place.
- Several internal tables intentionally have RLS enabled without any public policy. This is a default-deny privacy boundary, not a missing public-access configuration.


## Organiser panel

Organiser login uses Supabase email/password authentication and the `ppl_admins` allowlist. The Admin panel supports Pending/Confirmed/Rejected status management, duplicate review, and permanent team deletion. The **Duplicate Players** tab can scan existing players and captains for possible same-sport duplicates using combinations of name, father’s name, village and mobile. Organisers can mark a pair **Confirmed Duplicate**, **Not Duplicate**, or reopen it for review; decisions persist across refreshes and do not change team/player registration data. The **Sport-wise Duplicate Meeting Register** combines these full-scan findings with every registration-time duplicate alert (Pending, Confirmed Duplicate and Cleared), deduplicates the same player pair across sources, groups connected records by sport, highlights conflicting decisions, and supports browser printing / Save as PDF. The printable PDF contains each individually confirmed duplicate pair, even when another linked pair has a conflicting decision; pending, conflicting-only and cleared pairs are excluded. It is a review document only; it does not remove players or reject teams. It also supports direct editing of team name, sport, village, captain name, captain father's name, captain mobile and status. Organisers can expand a team's roster to edit or remove individual players (name, father's name, village and mobile). These actions use the administrator-checked `ppl_admin_sheet_apply()` RPC, retain database validation (including minimum squad size and Cricket mobile rules), and write to the audit table. Player transfers between teams are not exposed. Deleting a team cascades to its player entries and duplicate flags.

## Private Google Sheets management

The workbook template is supplied separately as `PPL2026_Admin_Spreadsheet_Template.xlsx`. It has a Dashboard, separate Teams and Players tabs for each sport, a consolidated `Captains` tab, plus Fixtures, Results, Announcements and Instructions tabs.

Google Apps Script connector:
`spreadsheet/PPL2026_Spreadsheet_Connector.gs`

Setup:
1. Upload/open the XLSX template using Google Sheets and convert it to a native Google Sheet.
2. In Google Sheets, open Extensions → Apps Script. Paste the complete connector file into `Code.gs` and Save.
3. Reload the spreadsheet. Choose PPL Admin → Connect organiser account. Sign in using the same email/password used for the portal.
4. Choose PPL Admin → Refresh from portal to load current records.
5. For existing team/player rows, choose `UPDATE` or `DELETE` in the Action column. For Fixtures, Results and Announcements, use `ADD`, `UPDATE` or `DELETE`.
6. Set Published to TRUE to show fixtures/results/announcements publicly. Then run PPL Admin → Apply changes to portal.
7. The website reads the same Supabase database. Refresh the website after applying spreadsheet changes to see the latest content.

Tabs:
- Cricket Teams / Cricket Players
- Volleyball Teams / Volleyball Players
- Shooting Ball Teams / Shooting Ball Players
- Tournament Setup (Cricket)
- Tournament Setup (Volleyball)
- Tournament Setup (Shootingball)
- Fixtures / Results / Announcements
- Dashboard / Instructions

Each Tournament Setup tab automatically lists all confirmed teams for that sport in the same order as its corresponding Teams tab. For Cricket and regular Volleyball, organisers assign selected teams to Group A, B, C or D and enter each team's actual bracket slot number within that group. Slot numbers need not be consecutive: any unused slot is a BYE position. For example, a team in slot 1 and another in slot 3 means slots 2 and 4 are BYEs. All four groups use the same fixed 16-slot bracket, even when a group has only 8 teams. Keep the actual assigned slot numbers from 1 to 16; any unused position is treated as a BYE. Every assigned slot must be unique, and no opening-round pair may have both slots empty. Each group must have at least two selected teams, and a team cannot be assigned to more than one group. The four group winners progress to two cross-group semi-finals (A vs B and C vs D), followed by the Final. Organisers manually enter match winners into the next-round Fixtures slots; results do not auto-advance teams. Shooting Ball remains a direct 16-team knockout and Girls’ Volleyball remains a separate direct knockout.

The database starts with blank bracket templates for Cricket, Volleyball and Shooting Ball, so the bracket layout is present before teams are selected. The fixtures retain the manual match date, time and ground fields.

Pre-finalised ground options:
- **Cricket:** Maa Sukhdevi Khel Stadium Bedla - A; Maa Sukhdevi Khel Stadium Bedla - B; Maharana Pratap Khelgaon Stadium - A; Maharana Pratap Khelgaon Stadium - B.
- **Volleyball:** Ground A - Mehro Ka Guda; Ground B - Mehro Ka Guda.
- **Shooting Ball:** Shootingball Ground Mehro ka Guda.

The private spreadsheet's Fixtures → Ground dropdown is restricted to the options for the selected sport.

The spreadsheet is a private management interface to the live database, not a disconnected copy. Refreshing replaces sheet contents with current server data, so apply pending edits before refreshing. Deleting a team also deletes linked player rows and duplicate flags.

### Provisional team entries and entry-fee payment ledger

Organisers can record a provisional team entry using the team name and sport before the complete player list is submitted. These reservations are stored separately from `ppl_teams`, remain private to authorised organisers and do not appear in the public Teams directory or tournament brackets. The default player-list due date is **15 December 2026**.

Entry fees are calculated from the selected sport: Cricket ₹1,100; Volleyball ₹500; Shooting Ball ₹500; Volleyball – Girls ₹0. Organisers can add multiple receipts against an entry. Each receipt records amount, actual recipient (Roshan Vyas or Sanjay Pushkarna), payment mode, transaction reference, date/time and the logged-in organiser who recorded it. Partial payments and outstanding balances are calculated automatically. A receipt can be reversed only with a reason; the original record remains in the ledger.

Every complete team registration submitted through the public form is now added automatically to the entry/payment ledger. If an active provisional reservation already matches the sport, team name and (when supplied) village, that reservation is linked to the full roster rather than creating a duplicate. Otherwise, the system creates a new full-registration ledger row. Organisers therefore do not need to create a provisional row just to record a payment for a newly registered team. Use the **Record payment** action on the team card or the Entry & Payments tab; every receipt requires the actual recipient (Roshan Vyas or Sanjay Pushkarna), amount, payment mode and date/time. Multiple partial receipts are supported. Full ledger payment marks the linked team payment-verified; for a provisional reservation that was paid in advance, the trigger synchronises the payment verification when the full roster arrives.

The Admin collection dashboard reports expected fees, receipts recorded in the ledger, current outstanding fees (excluding older verified entries awaiting receipt reconciliation), the separate value of historical receipts still to reconcile, and totals received by Roshan and Sanjay. The private Google Sheets connector mirrors the entry and receipt data in read-only `Entry Register` and `Entry Payments` tabs; record payments in the portal, then choose **PPL Admin → Refresh from portal** in Google Sheets.

The organiser's **WhatsApp List** tab can generate confirmed-only, pending-only, provisional-only, or all-entry messages, grouped by sport. Unlinked provisional reservations are marked `(प्रारंभिक)` so the community does not mistake a name reservation for a complete team registration.

Teams that were already marked payment-verified before the receipt ledger existed are flagged for historical reconciliation. The portal does not invent an amount split or assign the old payment to Roshan or Sanjay. Organisers should enter the actual prior receipts with their real amounts, recipients and dates; the historical-reconciliation indicator clears when the ledger total reaches the sport's full entry fee.

### Captain verification and entry-fee approval

Public team registration does not authenticate ownership of the mobile number entered in the form. After a successful registration, the portal shows a click-to-chat link to the official PPL verification WhatsApp number **+91 89470 75154**. It opens a pre-filled message containing the team's registration reference, sport, team name, village and captain name.

The captain must tap Send from their WhatsApp account. An organiser then compares the incoming WhatsApp sender number with the captain mobile number saved in the registration before marking **Captain Verified**. If the number cannot be matched through WhatsApp, the organiser can record verification by phone call, in person, or through a village representative. Opening the WhatsApp chat or sending an unmatched message does not automatically verify a captain.

The organiser separately marks **Payment Verified** only after checking the entry-fee receipt/transaction. A database trigger prevents a new move to `Confirmed` until both captain verification and payment verification have been recorded. Changing the captain's name, father's name or phone number clears the previous captain verification; a previously confirmed registration returns to Pending. The verification records include organiser ID and timestamp.

### Free browser push alerts for new team registrations

The portal now triggers the `ppl-push` Supabase Edge Function after a successful public team registration. The function fetches the saved team server-side, checks that it is a new Pending registration, and sends an alert to every organiser device that has enabled browser notifications.

This uses **Firebase Cloud Messaging (FCM)**. Firebase lists Cloud Messaging as a no-cost product on the Spark plan. Supabase database and Edge Function usage still remains subject to the existing Supabase project quotas. The previous Meta WhatsApp integration is no longer called by the portal; do not configure WhatsApp credentials for PPL alerts.

#### One-time Firebase setup

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project named `PPL 2026 Notifications`. The no-cost Spark plan is sufficient for Firebase Cloud Messaging.
2. In the Firebase project, add a **Web App** named `PPL-2026 Portal`. Copy its Firebase config object.
3. Paste the same public config values into `FIREBASE_CONFIG` in `app.js` and the `firebaseConfig` object in `firebase-messaging-sw.js`:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`
4. In Firebase Project settings → Cloud Messaging → Web Push certificates, click **Generate key pair**. Copy the public key into `FIREBASE_VAPID_KEY` in `app.js`.
5. Ensure the **Firebase Cloud Messaging API (V1)** is enabled for the Google Cloud project.
6. In Firebase Project settings → Service accounts, generate a private key JSON for the Firebase service account. In Google Cloud IAM, grant that service account the **Firebase Cloud Messaging API Admin** role if it does not already have permission to send FCM messages.
7. In Supabase Dashboard → Project → Edge Functions → Secrets, add:
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete service-account JSON file contents. This is a server secret; never commit it to GitHub or paste it into `app.js`.
8. Commit/deploy the updated repository to Cloudflare Pages. The required migration and `ppl-push` Edge Function are already deployed to the PPL Supabase project.

#### Enable organiser devices

1. Open `https://ppl2026.pages.dev/` in Chrome or Edge on each organiser device.
2. Sign in through **Organiser Login**.
3. In the Admin panel, click **इस डिवाइस पर अलर्ट चालू करें** and allow browser notifications.
4. Click **टेस्ट नोटिफिकेशन भेजें** to confirm the device receives the test alert.
5. Repeat on any other organiser phone or computer that should receive PPL registration alerts.

Only authorised users present in `ppl_admins` can register a device. Device tokens and notification logs are stored in private, RLS-protected tables; the service-account private key stays in Supabase Edge Function Secrets.

On iPhone/iPad, install the portal to the Home Screen first and use a supported iOS/iPadOS version with Web Push enabled. On Android and desktop, use a supported browser and allow notifications for the portal. Push delivery also depends on the device/browser notification settings and network connection.

The notification contains the sport, team name and village only. It does not include captain/player mobile numbers or other private roster data. A notification failure never blocks team registration.

The public directory uses the Sarvam transliteration API through a server-side Supabase Edge Function. Before public language conversion can work, generate a Sarvam API key and add it in Supabase Dashboard → Project → Edge Functions → Secrets with the name `SARVAM_API_KEY`. Do not put this key in GitHub, app.js or a browser. The function keeps the original registration text unchanged, caches each conversion in a private database table, and switches public team/player/captain/father/village text between Devanagari and Roman script according to the selected portal language. It is transliteration (pronunciation-preserving script conversion), not semantic translation. If the secret is not configured, the directory safely shows the original registration text with a notice.

The `Captains` tab is generated during refresh from all three sports' team registrations. It groups records by captain mobile number so a person who captains more than one game appears once, with sports and team names combined. The `WhatsApp Copy Text` cell contains captain name, father's name, village, mobile, sports and teams in a copy-ready block. This tab is read-only; maintain captain details in the sport-wise Teams tabs.

The workbook contains private mobile numbers and fathers' names. Share it only with trusted organisers. The Apps Script stores Supabase access/refresh tokens in the your Google account's User Properties and refreshes them when needed. Never use a service-role/secret key.

## Before wide public launch

- Add a Cloudflare Turnstile CAPTCHA for layered protection before wide public launch. Persistent per-IP rate limiting and a hidden honeypot are now implemented; Turnstile requires a site key and server-side secret from the Cloudflare account.
- Confirm any additional eligibility rules and squad maximums beyond the minimum roster rules above.
- Test registrations and cross-sport duplicate cases.
- Configure backups and prepare a privacy notice/support contact.
