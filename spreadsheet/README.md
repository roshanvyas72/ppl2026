# Google Sheets connector

The PPL 2026 workbook template is supplied as a separate XLSX download. Convert it into a native Google Sheet before adding the Apps Script connector.

## Required Supabase migration

Run `supabase/migrations/20261128_management_transparency_spreadsheet.sql` in Supabase SQL Editor first. After the other PPL migrations, also run `supabase/migrations/20261129_spreadsheet_captain_details.sql` to include captain father's name in admin spreadsheet exports and updates. Run `supabase/migrations/20261209_add_volleyball_girls_category.sql` to enable the separate fee-free Girls’ Volleyball category in registration, admin updates and spreadsheet imports. Also run `supabase/migrations/20261209_allow_volleyball_girls_fixtures_results.sql` so fixture and result records accept this category. Run `supabase/migrations/20261220141143_support_four_tournament_groups.sql` to allow Cricket and Volleyball groups A–D plus Knockout and Final stages. All listed migrations have already been applied to the current PPL Supabase project. Run `supabase/migrations/20261224103000_fixture_ground_locations.sql` on a fresh setup to add venue addresses and map links to fixture exports/updates. Run `supabase/migrations/20261224180000_idempotent_fixture_add.sql` to make repeated fixture ADD submissions update an existing match key safely.

## Workbook tabs

- Cricket Teams / Cricket Players
- Volleyball Teams / Volleyball Players
- Shooting Ball Teams / Shooting Ball Players
- Volleyball Girls Teams / Volleyball Girls Players (separate, free-entry category)
- Fixtures (match-by-match date, start time, ground and publication)
- Grounds (venue names in Hindi/English, address and Google Maps link)
- Results
- Announcements
- Captains (auto-generated unique captain contacts across all sports)
- Tournament Setup (Cricket / Volleyball / Shooting Ball / Volleyball Girls)
- Dashboard / Instructions

## Shooting Ball bracket

Shooting Ball uses one direct 16-team knockout bracket, not Group A/B. In `Tournament Setup (Shootingball)`, assign Sequence 1–16 to all 16 confirmed teams; no BYE positions are required. The connector automatically migrates an existing A/B setup tab to the single-knockout columns, preserving team IDs, names, villages and Sequence values while clearing obsolete Group/Group Slot/BYE fields. Applying the bracket creates or updates 8 Round-of-16 matches, 4 quarter-finals, 2 semi-finals and 1 final.

## Cricket and regular Volleyball four-group brackets

Cricket and regular Volleyball use the same group progression in Groups A, B, C and D: **League Round 1** (8 fixtures), **League Round 2** (4 fixtures), **Pre-quarterfinal** (2 fixtures) and **Quarterfinal** (1 fixture) per group. Group winners proceed to the cross-group semi-finals (A vs B and C vs D) and the overall Final. The bracket display keeps the four groups stacked vertically and draws progression connectors only within each group; it does not draw group-to-semi-final connector lines.

Refresh from portal lists every confirmed team in the sport's Tournament Setup tab. Organisers assign each selected team to one group and give it a unique bracket slot from 1–16. Slot numbers need not be consecutive: an unused position is a BYE. For example, a team in slot 1 and another in slot 3 means slots 2 and 4 are BYEs. All four groups use the same fixed 16-position structure. Every first-round pair must contain at least one team, and a team cannot be assigned to multiple groups.

A team that receives a BYE is inserted directly into its assigned slot in the next round. Its next-round position shows the actual team name, not a "Winner of Match" placeholder. Winners of played matches remain as winner placeholders until organisers enter the team/result. BYE advances are also carried forward by the spreadsheet connector when brackets are generated again.

Group assignments, bracket slots and BYE positions remain organiser-controlled. Enter each played match's score and winner in the Results tab and apply the changes. Saving a winner automatically writes that team into its linked next-round slot in the Fixtures data for Cricket, Volleyball, Shooting Ball and Girls’ Volleyball. Correcting or clearing a winner, or deleting the result, resynchronizes the linked slot and restores the original Winner of <match key> placeholder when no winner remains. Use PPL Admin → Refresh from portal to reload the latest fixture values into Google Sheets. The four-group format does not alter the Shooting Ball or Girls’ Volleyball knockout formats.

## Girls’ Volleyball category

Girls’ Volleyball is stored separately as `Volleyball-Girls` and appears last after Shooting Ball. It has its own Teams and Players tabs, independent dashboard counts, and a separate Tournament Setup tab with no Group A/B columns. It uses one direct knockout bracket for 4–8 teams: 4 teams play semi-finals and a final; 5–8 teams use quarter-finals, semi-finals and a final with manually assigned BYE positions as needed. Sequence controls the opening-round positions. The minimum team size is 6 including the captain. Entry is free, so organiser confirmation requires captain verification but not payment verification. It uses the same Volleyball grounds (Ground A and Ground B - Mehro Ka Guda).

When using an existing workbook, open [`Code.gs`](Code.gs) in this folder, copy its entire contents into the Google Apps Script editor's `Code.gs` file, Save, then use **PPL Admin → Refresh from portal**. This ready-to-paste `Code.gs` is kept in sync with `PPL2026_Spreadsheet_Connector.gs`. The latest connector migrates the Cricket and regular Volleyball Tournament Setup tabs to the slot-gap BYE model while preserving each team's existing group and slot number. The connector adds missing sport and tournament-setup tabs, plus the read-only `Entry Register` and `Entry Payments` tabs, without rebuilding or clearing the existing workbook.

Girls' Volleyball bracket generation is deferred until at least four teams have been selected with their Sequence values. While fewer than four are selected, **PPL Admin → Apply changes to portal** skips that bracket and preserves any existing Girls' Volleyball fixture rows, allowing the other sports' brackets to be applied. When the fourth team is ready, complete the four-team sequence in the Girls' Tournament Setup tab and run Apply changes again.

## Connect and sync

1. Open Extensions → Apps Script in the Google Sheet.
2. Back up the existing `Code.gs` if you need a copy, then replace the **entire contents** of `Code.gs` with the ready-to-paste [`Code.gs`](Code.gs) in this folder. It is kept identical to `PPL2026_Spreadsheet_Connector.gs`; do not append it to the old script.
3. Save and reload the spreadsheet.
4. Use PPL Admin → Connect organiser account if the organiser session is not already connected.
5. Use PPL Admin → Refresh from portal. The current connector ensures the Girls' data/setup tabs and writes all four sport rows (including Girls' Volleyball) to Dashboard, with totals recalculated.

## Match scheduling and grounds

The **Fixtures** tab is the match-by-match schedule for Cricket, Volleyball and Shooting Ball. The bracket setup tabs control team seeding and BYE positions; they do not decide when or where a match is played.

To set the schedule to your preference:

1. Choose **PPL Admin → Refresh from portal** first so the Fixtures tab has the latest match rows.
2. In **Fixtures**, filter the Sport column (D) to Cricket, Volleyball or Shooting Ball. Use the Group, Round and Match No columns to find the exact match.
3. To **add a completely new/manual fixture**, insert a new row in Fixtures and enter its Sport, Round, teams and any schedule details. The current Apps Script automatically sets Action (A) to **ADD** for a new row. For an existing fixture, editing a fixture field automatically sets Action (A) to **UPDATE**. Check that Action displays the expected value before applying.
4. Enter Match Date (K), Match Time (L) and select the sport-specific Ground (M). Set Published (S) to TRUE only when the match should appear publicly. Do not change Match Key (C), Fixture ID (B), Next Match Key (Q), Winner Slot (R), BYE (P) or generated bracket team fields when only scheduling a match.
5. Choose **PPL Admin → Apply changes to portal**. This saves the marked fixture rows to Supabase; after a successful save, the script refreshes the sheet from the portal automatically.

Do this separately for Cricket, Volleyball and Shooting Ball. You can schedule in any order and choose any match/date/time/ground combination; no automatic timetable is imposed.

**Important:** do not use Refresh from portal to save spreadsheet additions. Refresh is a download from Supabase, not an upload. The updated connector blocks Refresh when it detects unapplied Action rows or an unlinked draft fixture, so it will warn you instead of silently deleting those edits. Apply changes first; to intentionally discard drafts, clear the relevant row/action before refreshing. When the Fixtures tab is refreshed, the connector also clears any existing basic filter and unhides rows before loading the portal snapshot, so old filter settings cannot hide newly synced fixtures.

## Ground directory and locations

The **Grounds** tab is the master list of venues. It is created automatically when the connector is refreshed and contains these five Cricket grounds:

| Ground (English) | Ground name shown in Hindi |
|---|---|
| Maa Sukhdevi Khel Stadium Bedla | माँ सुखदेवी खेल स्टेडियम, बेदला |
| Maharana Pratap Khelgaon Stadium - A | महाराणा प्रताप खेलगाँव स्टेडियम - A |
| Maharana Pratap Khelgaon Stadium - B | महाराणा प्रताप खेलगाँव स्टेडियम - B |
| Royal Kheda Stadium | रॉयल खेड़ा स्टेडियम |
| Royal Kheda Stadium - B | रॉयल खेड़ा स्टेडियम - B |

All five Cricket ground links, the shared Volleyball Ground A/B link, and the Shooting Ball ground link are preloaded in the Grounds tab's Google Maps URL column (E). On the next **PPL Admin → Refresh from portal**, the connector backfills these URLs into existing blank Grounds rows without overwriting any custom URL or address already entered. Fill **Location / Full Address** (column D) with a human-readable address if desired. The shortened Maps URLs are retained as supplied; their resolved street addresses have not been independently verified by the connector. Keep A and B as separate entries and do not reuse a pin.

On Fixtures, choose the ground in column M. Ground Location and Google Maps URL (columns N–O) are populated from the Grounds master. When a location or map URL is changed in Grounds, the connector detects those changes for scheduled matches using that venue and sends them on the next **Apply changes to portal**. The public Match Schedule shows the Hindi or English ground name according to the selected portal language, plus the saved location and a Google Maps link when supplied.

## Apply changes

- Teams and Players: select UPDATE or DELETE in the Action column for an existing row.
- Fixtures: new rows are automatically marked ADD when you enter fixture details; edited existing rows are automatically marked UPDATE. Confirm the Action column before applying. Results and Announcements use ADD, UPDATE or DELETE.
- For fixtures, results and announcements, set Published to TRUE to make the row visible on the public website.
- Choose PPL Admin → Apply changes to portal. The script confirms before applying permanent deletions and then refreshes the workbook from Supabase. A normal Refresh is blocked while unapplied edits are present.

Changes are written to the same Supabase tables read by the public portal. Refresh from portal is download-only. If there are pending spreadsheet actions or an unlinked fixture draft, the connector stops and lists them; run Apply changes to portal first. After a successful apply, the connector performs the refresh automatically.

The Captains tab groups entries by mobile number across all four competition categories. Use its WhatsApp Copy Text cell when preparing the single captains group. The tab is generated on refresh and is not edited manually.

The workbook is private and contains phone numbers and fathers' names. Share only with trusted organisers. The script stores the organiser's session tokens in per-user Apps Script Properties. Never put a Supabase service_role/secret key in the workbook or script.


## Provisional entries and payment reports

The `Entry Register` and `Entry Payments` tabs are read-only mirrors of the organiser payment ledger. They show the team name/sport, expected fee, receipts, balance due, roster-link status, payment recipient (Roshan Vyas or Sanjay Pushkarna), payment mode, transaction reference, date/time and any reversal reason. The Dashboard also calculates total expected fees, total collected, outstanding balance and collector-wise receipts.

Create provisional entries, record receipts, link completed team registrations and reverse mistaken receipts only in the signed-in portal Admin → **Entry & Payments** tab. Then choose **PPL Admin → Refresh from portal** to update the workbook. Do not type or change payment records in Google Sheets; changes made in those report tabs are not applied to Supabase.
