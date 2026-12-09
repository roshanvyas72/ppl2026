/**
 * One-time repair: create the three Girls' Volleyball tabs in the active PPL workbook.
 * Safe for an existing workbook:
 * - Does not rebuild or clear existing Teams / Players tabs.
 * - Creates missing girls data tabs by copying the regular Volleyball tab structure.
 * - Converts the Girls tournament setup to a five-column no-groups layout.
 * - Preserves existing girls setup sequence, team ID, name, village and BYE values.
 *
 * Run this function once from the Apps Script editor:
 * createPplGirlsVolleyballTabsNow
 */
function createPplGirlsVolleyballTabsNow() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Open this script from the PPL Google Sheet.");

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
  const setupHeaders = [
    "Sequence (manual)", "Team ID (do not edit)", "Team Name", "Village",
    "BYE (manual: type BYE)"
  ];

  const ensureCopiedTab = (name, templateName, headers) => {
    let sh = ss.getSheetByName(name);
    let created = false;

    if (!sh) {
      const template = ss.getSheetByName(templateName);
      if (!template) {
        throw new Error('Cannot find template tab "' + templateName +
          '". Please check that the regular Volleyball tabs are present.');
      }
      sh = template.copyTo(ss);
      sh.setName(name);
      const filter = sh.getFilter();
      if (filter) filter.remove();
      // Clear only the copied template's contents, never an existing Girls' tab.
      sh.clearContents();
      created = true;
    }

    if (sh.getMaxColumns() < headers.length) {
      sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    }
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length)
      .setBackground("#10253f")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setWrap(true);

    return { sheet: sh, created: created };
  };

  const girlsTeams = ensureCopiedTab(
    "Volleyball Girls Teams", "Volleyball Teams", teamHeaders
  );
  const girlsPlayers = ensureCopiedTab(
    "Volleyball Girls Players", "Volleyball Players", playerHeaders
  );

  const setupName = "Tournament Setup (Volleyball Girls)";
  let setup = ss.getSheetByName(setupName);
  let setupCreated = false;

  if (!setup) {
    setup = ss.insertSheet(setupName);
    setupCreated = true;
  }

  const currentHeaders = setup.getRange(
    1, 1, 1, Math.max(5, setup.getLastColumn())
  ).getValues()[0].map(value => String(value || "").trim());

  const alreadyCorrect = setupHeaders.every(
    (header, index) => currentHeaders[index] === header
  );

  if (!alreadyCorrect) {
    const oldLastRow = setup.getLastRow();
    const oldLastColumn = Math.max(5, setup.getLastColumn());
    const byeIndex = currentHeaders.findIndex(header => /^BYE/i.test(header));
    const oldRows = oldLastRow > 1
      ? setup.getRange(2, 1, oldLastRow - 1, oldLastColumn).getValues()
      : [];

    // Preserve sequence, team ID, team name, village and manually selected BYE.
    const migratedRows = oldRows.map(row => [
      row[0] || "",
      row[1] || "",
      row[2] || "",
      row[3] || "",
      row[byeIndex >= 0 ? byeIndex : (oldLastColumn >= 7 ? 6 : 4)] || ""
    ]);

    const oldFilter = setup.getFilter();
    if (oldFilter) oldFilter.remove();
    setup.clearContents();
    setup.getRange(1, 1, 1, setupHeaders.length).setValues([setupHeaders]);
    if (migratedRows.length) {
      setup.getRange(2, 1, migratedRows.length, setupHeaders.length)
        .setValues(migratedRows);
    }
  }

  // Remove the old Group A/B and Group Slot columns from this Girls-only tab.
  if (setup.getMaxColumns() > 5) {
    setup.deleteColumns(6, setup.getMaxColumns() - 5);
  }
  setup.setFrozenRows(1);
  setup.getRange(1, 1, 1, 5)
    .setBackground("#10253f")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setWrap(true);
  setup.setRowHeight(1, 36);
  [130, 260, 280, 180, 170].forEach((width, index) =>
    setup.setColumnWidth(index + 1, width)
  );
  setup.getRange("A2:A1000").setNumberFormat("0");
  setup.getRange("A2:A1000").setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireNumberBetween(1, 8)
      .setAllowInvalid(false)
      .build()
  );
  setup.getRange("B2:B1000").setNumberFormat("@");
  setup.getRange("E2:E1000").setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInList(["BYE"], false)
      .setAllowInvalid(true)
      .build()
  );

  const moveAfter = (sheetName, anchorName) => {
    const sh = ss.getSheetByName(sheetName);
    const anchor = ss.getSheetByName(anchorName);
    if (!sh || !anchor || sh.getSheetId() === anchor.getSheetId()) return;
    const sheetIndex = sh.getIndex();
    const anchorIndex = anchor.getIndex();
    const targetIndex = anchorIndex + (sheetIndex < anchorIndex ? 0 : 1);
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(targetIndex);
  };

  moveAfter("Volleyball Girls Teams", "Shooting Ball Teams");
  moveAfter("Volleyball Girls Players", "Shooting Ball Players");
  moveAfter(setupName, "Tournament Setup (Shootingball)");

  SpreadsheetApp.flush();
  ss.setActiveSheet(setup);

  const created = [];
  if (girlsTeams.created) created.push("Volleyball Girls Teams");
  if (girlsPlayers.created) created.push("Volleyball Girls Players");
  if (setupCreated) created.push(setupName);

  SpreadsheetApp.getUi().alert(
    "Girls' Volleyball tabs are ready.\n\n" +
    (created.length
      ? "Created: " + created.join(", ")
      : "All three tabs already existed; the Girls' setup layout has been checked.") +
    "\n\nGirls' Tournament Setup has no Group A/B columns. " +
    "It contains Sequence, Team ID, Team Name, Village and BYE."
  );
}
