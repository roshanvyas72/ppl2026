# Google Sheets connector

See the repository root README for setup instructions. The workbook template and Apps Script are designed to work together.

**Live data source:** the PPL 2026 Supabase project. The spreadsheet is a private organiser interface, not an independent copy.

**Important:** run `20261128_management_transparency_spreadsheet.sql` in Supabase SQL Editor before connecting. The spreadsheet connector relies on `ppl_admin_sheet_export` and `ppl_admin_sheet_apply`.

The connector supports updating/deleting existing teams and players. Team deletion cascades to that team's player rows and duplicate flags. To add a new team, use the public registration form; do not add rows manually in the workbook.

Private spreadsheet tabs contain captain/player mobile numbers and fathers' names. Do not share the workbook with participants or publish it.
