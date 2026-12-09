# Google Sheets connector

The PPL 2026 workbook template is supplied as a separate XLSX download. Convert it into a native Google Sheet before adding the Apps Script connector.

## Required Supabase migration

Run `supabase/migrations/20261128_management_transparency_spreadsheet.sql` in Supabase SQL Editor first. After the other PPL migrations, also run `supabase/migrations/20261129_spreadsheet_captain_details.sql` to include captain father's name in admin spreadsheet exports and updates. Run `supabase/migrations/20261209_add_volleyball_girls_category.sql` to enable the separate fee-free Girls’ Volleyball category in registration, admin updates and spreadsheet imports. This migration has already been applied to the current PPL Supabase project. Also run `supabase/migrations/20261209_allow_volleyball_girls_fixtures_results.sql` so fixture and result records accept this category. Both migrations have already been applied to the current PPL Supabase project.

## Workbook tabs

- Cricket Teams / Cricket Players
- Volleyball Teams / Volleyball Players
- Shooting Ball Teams / Shooting Ball Players
- Volleyball Girls Teams / Volleyball Girls Players (separate, free-entry category)
- Fixtures
- Results
- Announcements
- Captains (auto-generated unique captain contacts across all sports)
- Tournament Setup (Cricket / Volleyball / Shooting Ball / Volleyball Girls)
- Dashboard / Instructions

## Girls’ Volleyball category

Girls’ Volleyball is stored separately as `Volleyball-Girls` and appears last after Shooting Ball. It has its own Teams and Players tabs, independent dashboard counts, and a separate Tournament Setup tab with no Group A/B columns. It uses one direct knockout bracket for 4–8 teams: 4 teams play semi-finals and a final; 5–8 teams use quarter-finals, semi-finals and a final with manually assigned BYE positions as needed. Sequence controls the opening-round positions. The minimum team size is 6 including the captain. Entry is free, so organiser confirmation requires captain verification but not payment verification. It uses the same Volleyball grounds (Ground A and Ground B - Mehro Ka Guda).

When using an existing workbook, replace the Apps Script with the latest `PPL2026_Spreadsheet_Connector.gs`, Save, then use **PPL Admin → Refresh from portal**. The connector adds the two girls’ data tabs and the Tournament Setup (Volleyball Girls) tab without rebuilding or clearing the existing workbook.

## Connect and sync

1. Open Extensions → Apps Script in the Google Sheet.
2. Back up the existing `Code.gs` if you need a copy, then replace the **entire contents** of `Code.gs` with the latest `PPL2026_Spreadsheet_Connector.gs`. Do not append the new connector to the old script; constants such as `PPL_SPORTS` must be updated together.
3. Save and reload the spreadsheet.
4. Use PPL Admin → Connect organiser account if the organiser session is not already connected.
5. Use PPL Admin → Refresh from portal. The current connector ensures the Girls' data/setup tabs and writes all four sport rows (including Girls' Volleyball) to Dashboard, with totals recalculated.

## Apply changes

- Teams and Players: select UPDATE or DELETE in the Action column for an existing row.
- Fixtures, Results and Announcements: select ADD, UPDATE or DELETE.
- For fixtures, results and announcements, set Published to TRUE to make the row visible on the public website.
- Choose PPL Admin → Apply changes to portal. The script confirms before applying permanent deletions and then refreshes the workbook from Supabase.

Changes are written to the same Supabase tables read by the public portal. Do not refresh before applying pending edits, because refresh replaces local sheet contents with the current database state.

The Captains tab groups entries by mobile number across all four competition categories. Use its WhatsApp Copy Text cell when preparing the single captains group. The tab is generated on refresh and is not edited manually.

The workbook is private and contains phone numbers and fathers' names. Share only with trusted organisers. The script stores the organiser's session tokens in per-user Apps Script Properties. Never put a Supabase service_role/secret key in the workbook or script.
