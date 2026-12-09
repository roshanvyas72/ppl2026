/**
 * One-time Dashboard repair for the PPL 2026 Google Sheet.
 *
 * Adds/repairs all four category rows on Dashboard:
 * Cricket, Volleyball, Shooting Ball, Volleyball - Girls.
 *
 * This function:
 * - Does NOT rebuild the workbook.
 * - Does NOT clear existing Teams, Players, Fixtures or Results data.
 * - Creates missing Girls' team/player/setup tabs only when absent.
 * - Writes the four sport rows at Dashboard rows 4-7 and TOTAL at row 8.
 *
 * Run: repairPplDashboardSportRowsNow
 */
function repairPplDashboardSportRowsNow() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Open this script from the PPL Google Sheet.");

  const sports = [
    { key: "Cricket", teams: "Cricket Teams", players: "Cricket Players" },
    { key: "Volleyball", teams: "Volleyball Teams", players: "Volleyball Players" },
    { key: "Shooting Ball", teams: "Shooting Ball Teams", players: "Shooting Ball Players" },
    { key: "Volleyball-Girls", teams: "Volleyball Girls Teams", players: "Volleyball Girls Players" }
  ];

  const teamHeaders = [
    "Action", "Database Team ID (do not edit)", "Registration Ref",
    "Security Key / Captain Mobile (10 digits)", "Sport", "Team Name",
    "Village", "Captain Name", "Status", "Duplicate Review",
    "Created At", "Player Count", "Captain Father's Name"
  ];
  const playerHeaders = [
    "Action", "Player ID", "Team ID", "Team Name", "Sport",
    "Player Name", "Father's Name", "Village", "Player Mobile", "Created At"
  ];

  const ensureDataTab = (name, templateName, headers) => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      const template = ss.getSheetByName(templateName);
      if (!template) {
        throw new Error('Cannot create "' + name + '": template "' +
          templateName + '" is missing.');
      }
      sh = template.copyTo(ss);
      sh.setName(name);
      const filter = sh.getFilter();
      if (filter) filter.remove();
      sh.clearContents(); // Only the newly copied tab is cleared.
    }
    if (sh.getMaxColumns() < headers.length) {
      sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    }
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length)
      .setBackground("#10253f").setFontColor("#ffffff")
      .setFontWeight("bold").setWrap(true);
    return sh;
  };

  // Ensure the girls' data tabs exist; existing records are never cleared.
  ensureDataTab("Volleyball Girls Teams", "Volleyball Teams", teamHeaders);
  ensureDataTab("Volleyball Girls Players", "Volleyball Players", playerHeaders);

  // Create the Girls' setup tab if it is still missing. Do not clear an existing one.
  const setupName = "Tournament Setup (Volleyball Girls)";
  let girlsSetup = ss.getSheetByName(setupName);
  if (!girlsSetup) {
    girlsSetup = ss.insertSheet(setupName);
    const headers = [
      "Sequence (manual)", "Team ID (do not edit)", "Team Name", "Village",
      "BYE (manual: type BYE)"
    ];
    girlsSetup.getRange(1, 1, 1, headers.length).setValues([headers]);
    girlsSetup.setFrozenRows(1);
    girlsSetup.getRange(1, 1, 1, headers.length)
      .setBackground("#10253f").setFontColor("#ffffff")
      .setFontWeight("bold").setWrap(true);
    [130, 260, 280, 180, 170].forEach((w, i) => girlsSetup.setColumnWidth(i + 1, w));
    girlsSetup.getRange("A2:A1000").setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberBetween(1, 8).setAllowInvalid(false).build()
    );
    girlsSetup.getRange("B2:B1000").setNumberFormat("@");
    girlsSetup.getRange("E2:E1000").setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(["BYE"], false).setAllowInvalid(true).build()
    );
  }

  const dashboard = ss.getSheetByName("Dashboard");
  if (!dashboard) throw new Error('The "Dashboard" tab is missing. Do not rebuild; restore that tab first.');

  const requiredHeaders = ["Sport", "Teams", "Confirmed", "Pending", "Rejected", "Players", "Fixtures", "Results"];
  const currentHeaders = dashboard.getRange(3, 1, 1, requiredHeaders.length).getValues()[0];
  if (currentHeaders.every(value => !String(value || "").trim())) {
    dashboard.getRange(3, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
  }

  // Dashboard category rows: 4 = Cricket, 5 = Volleyball, 6 = Shooting Ball, 7 = Volleyball Girls.
  dashboard.getRange(4, 1, sports.length, 1).setValues(sports.map(sport => [sport.key]));

  sports.forEach((sport, index) => {
    const row = index + 4;
    const teamSheet = "'" + sport.teams + "'";
    const playerSheet = "'" + sport.players + "'";
    dashboard.getRange(row, 2, 1, 7).setFormulas([[
      '=COUNTIF(' + teamSheet + '!F2:F1000,"<>")',
      '=COUNTIF(' + teamSheet + '!I2:I1000,"Confirmed")',
      '=COUNTIF(' + teamSheet + '!I2:I1000,"Pending")',
      '=COUNTIF(' + teamSheet + '!I2:I1000,"Rejected")',
      '=COUNTIF(' + playerSheet + '!F2:F1000,"<>")',
      '=COUNTIFS(Fixtures!D2:D1000,"' + sport.key + '",Fixtures!N2:N1000,FALSE)',
      '=COUNTIF(Results!D2:D1000,"' + sport.key + '")'
    ]]);
  });

  // Recalculate totals for all four categories.
  dashboard.getRange("A8").setValue("TOTAL");
  dashboard.getRange("B8:H8").setFormulas([[
    "=SUM(B4:B7)", "=SUM(C4:C7)", "=SUM(D4:D7)", "=SUM(E4:E7)",
    "=SUM(F4:F7)", "=SUM(G4:G7)", "=SUM(H4:H7)"
  ]]);
  dashboard.getRange("A8:H8").setBackground("#e8eef5").setFontWeight("bold");

  const moveAfter = (sheetName, anchorName) => {
    const sh = ss.getSheetByName(sheetName);
    const anchor = ss.getSheetByName(anchorName);
    if (!sh || !anchor || sh.getSheetId() === anchor.getSheetId()) return;
    const sourceIndex = sh.getIndex();
    const anchorIndex = anchor.getIndex();
    const targetIndex = anchorIndex + (sourceIndex < anchorIndex ? 0 : 1);
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(targetIndex);
  };

  moveAfter("Volleyball Girls Teams", "Shooting Ball Teams");
  moveAfter("Volleyball Girls Players", "Shooting Ball Players");
  moveAfter(setupName, "Tournament Setup (Shootingball)");

  SpreadsheetApp.flush();
  ss.setActiveSheet(dashboard);
  dashboard.getRange("A7:H7").activate();

  SpreadsheetApp.getUi().alert(
    "Dashboard repaired successfully.\n\n" +
    "Dashboard now includes Cricket, Volleyball, Shooting Ball and Volleyball-Girls.\n" +
    "The TOTAL row now sums all four categories.\n\n" +
    "No existing team, player, fixture or result records were cleared."
  );
}
