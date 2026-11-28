# PPL 2026 — Community Sports Tournament Portal

Portal: https://roshanvyas72.github.io/ppl2026/  
Repository: https://github.com/roshanvyas72/ppl2026  
Backend: Supabase PostgreSQL and Auth.

## Public team and player transparency

- Public Teams has separate Cricket, Volleyball and Shooting Ball tabs.
- Anyone can browse confirmed team names, villages, captain names and player name lists.
- Public views do not expose captain/player mobile numbers or fathers' names.
- Pending and rejected registrations remain private.
- Private organiser sheets contain contact and identity fields and must not be shared publicly.

## Captain registration

Captains can submit teams without OTP or an account. The captain's mobile is collected as contact information and is not independently verified. New registrations begin as Pending. Player duplicate screening is applied across all three sports, and potential matches stay in the organiser-only review queue.

## Supabase setup

The original schema and no-OTP migration have already been applied to the PPL 2026 project.

Run this additional migration ONCE in Supabase SQL Editor:

`supabase/migrations/20261128_management_transparency_spreadsheet.sql`

It creates:
- `ppl_public_players`, a public view showing confirmed player names and villages only.
- `ppl_admin_sheet_export()`, an administrator-checked export of the full private team/player records.
- `ppl_admin_sheet_apply()`, an administrator-checked batch update/delete function used by both the portal and Google Sheets.

These functions use the signed-in organiser's Supabase session. A service-role/secret key is not required or permitted in the frontend or spreadsheet.

## Organiser panel

Organiser login uses Supabase email/password authentication and the `ppl_admins` allowlist. The Admin panel supports Pending/Confirmed/Rejected status management, duplicate review, and permanent team deletion. Deleting a team cascades to its player entries and duplicate flags.

## Private Google Sheets management

The workbook template is supplied separately as `PPL2026_Admin_Spreadsheet_Template.xlsx`. It has a Dashboard, separate Teams and Players tabs for each sport, and an Instructions tab.

The Google Apps Script connector is in:
`spreadsheet/PPL2026_Spreadsheet_Connector.gs`

Setup:
1. Upload/open the XLSX template using Google Sheets and convert it to a native Google Sheet.
2. In Google Sheets, open Extensions → Apps Script. Paste the complete connector file into `Code.gs` and Save.
3. Reload the spreadsheet. Choose PPL Admin → Connect organiser account. Sign in using the same email/password used for the portal.
4. Choose PPL Admin → Refresh from portal to load current records.
5. Edit a team/player row, choose `UPDATE` in the Action column, and run PPL Admin → Apply changes to portal. For deletion, choose `DELETE`; the connector asks for confirmation before applying.
6. The website reads the same Supabase data. After applying spreadsheet changes, refresh the portal to see the updated dashboard/directory.

Tabs:
- Cricket Teams / Cricket Players
- Volleyball Teams / Volleyball Players
- Shooting Ball Teams / Shooting Ball Players
- Dashboard / Instructions

The spreadsheet is a private management interface to the live database, not a separate disconnected copy. Refreshing replaces sheet contents with current server data, so apply pending edits before refreshing. Team deletion also deletes linked roster rows and duplicate flags.

The workbook contains private mobile numbers and fathers' names. Share it only with trusted organisers. The Apps Script stores Supabase access/refresh tokens in the bound script's Properties and refreshes tokens when needed. Never use a service-role/secret key.

## Before wide public launch

- Add CAPTCHA and request-rate controls to the public no-OTP form.
- Confirm official roster and eligibility rules for each sport.
- Test registrations and cross-sport duplicate cases.
- Configure backups and prepare a privacy notice/support contact.
