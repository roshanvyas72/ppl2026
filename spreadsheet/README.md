# Google Sheets connector

The PPL 2026 workbook template is supplied as a separate XLSX download. Convert it into a native Google Sheet before adding the Apps Script connector.

## Required Supabase migration

Run `supabase/migrations/20261128_management_transparency_spreadsheet.sql` in Supabase SQL Editor first. It creates the public confirmed-player view and the administrator-only spreadsheet export/apply RPCs.

## Workbook tabs

- Cricket Teams / Cricket Players
- Volleyball Teams / Volleyball Players
- Shooting Ball Teams / Shooting Ball Players
- Fixtures
- Results
- Announcements
- Dashboard / Instructions

## Connect and sync

1. Open Extensions → Apps Script in the Google Sheet.
2. Paste `PPL2026_Spreadsheet_Connector.gs` into `Code.gs` and Save.
3. Reload the spreadsheet.
4. Use PPL Admin → Connect organiser account and sign in using the same Supabase organiser email/password as the portal.
5. Use PPL Admin → Refresh from portal to download current database records.

## Apply changes

- Teams and Players: select UPDATE or DELETE in the Action column for an existing row.
- Fixtures, Results and Announcements: select ADD, UPDATE or DELETE.
- For fixtures, results and announcements, set Published to TRUE to make the row visible on the public website.
- Choose PPL Admin → Apply changes to portal. The script confirms before applying permanent deletions and then refreshes the workbook from Supabase.

Changes are written to the same Supabase tables read by the public portal. Do not refresh before applying pending edits, because refresh replaces local sheet contents with the current database state.

The workbook is private and contains phone numbers and fathers' names. Share only with trusted organisers. The script stores the organiser's session tokens in per-user Apps Script Properties. Never put a Supabase service_role/secret key in the workbook or script.
