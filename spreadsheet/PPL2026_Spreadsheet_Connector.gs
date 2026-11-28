/*
 * PPL 2026 — Private Google Sheets ↔ Supabase management connector
 *
 * Setup:
 * 1. Convert the supplied XLSX workbook to Google Sheets.
 * 2. Extensions → Apps Script; paste this entire file into Code.gs and Save.
 * 3. Reload the spreadsheet and use PPL Admin → Connect organiser account.
 * 4. Use Refresh from portal, then mark rows UPDATE or DELETE and Apply changes.
 *
 * The publishable key below is designed for client-side use. NEVER add a
 * Supabase service_role/secret key to this script or to the workbook.
 * Access and refresh tokens are held in this spreadsheet's Script Properties.
 */

const PPL_SUPABASE_URL = "https://jqmelxowahsrrgsdlbgg.supabase.co";
const PPL_PUBLISHABLE_KEY = "sb_publishable_R_SAmF6j2QxhHo5bvZo11Q_RIjRpVOm";

const PPL_SPORTS = ["Cricket", "Volleyball", "Shooting Ball"];
const PPL_TEAM_HEADERS = [
  "Action", "Team ID", "Sport", "Team Name", "Village",
  "Captain Name", "Captain Mobile", "Status", "Duplicate Review",
  "Created At", "Player Count"
];
const PPL_PLAYER_HEADERS = [
  "Action", "Player ID", "Team ID", "Team Name", "Sport",
  "Player Name", "Father's Name", "Village", "Player Mobile", "Created At"
];
const PPL_TEAM_SHEETS = {
  "Cricket": "Cricket Teams",
  "Volleyball": "Volleyball Teams",
  "Shooting Ball": "Shooting Ball Teams"
};
const PPL_PLAYER_SHEETS = {
  "Cricket": "Cricket Players",
  "Volleyball": "Volleyball Players",
  "Shooting Ball": "Shooting Ball Players"
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("PPL Admin")
    .addItem("Connect organiser account", "connectPplAdmin")
    .addItem("Refresh from portal", "refreshPplData")
    .addSeparator()
    .addItem("Apply changes to portal", "applyPplChanges")
    .addSeparator()
    .addItem("Rebuild workbook tabs (clears sheet data)", "setupPplManagementSheets")
    .addToUi();
}

function setupPplManagementSheets() {
  const ss = SpreadsheetApp.getActive();
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert(
    "Rebuild PPL workbook tabs?",
    "This clears the current contents of all PPL management tabs before recreating the structure. Refresh from portal first if you need to preserve current records.",
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;
  const specs = [
    {name:"Dashboard", headers:["Sport","Teams","Confirmed","Pending","Rejected","Players"]},
    ...PPL_SPORTS.map(s => ({name:PPL_TEAM_SHEETS[s], headers:PPL_TEAM_HEADERS})),
    ...PPL_SPORTS.map(s => ({name:PPL_PLAYER_SHEETS[s], headers:PPL_PLAYER_HEADERS})),
    {name:"Instructions", headers:["PPL 2026 — Spreadsheet controls"]}
  ];

  specs.forEach(spec => {
    const sh = ss.getSheetByName(spec.name) || ss.insertSheet(spec.name);
    sh.clear();
    if (spec.name === "Dashboard") {
      sh.getRange("A1:F1").merge();
      sh.getRange("A1").setValue("PPL 2026 — ORGANISER DASHBOARD");
      sh.getRange("A3:F3").setValues([spec.headers]);
      sh.getRange("A4:A6").setValues(PPL_SPORTS.map(s => [s]));
      PPL_SPORTS.forEach((sport, i) => {
        const row = i + 4;
        const ts = "'" + PPL_TEAM_SHEETS[sport].replace(/'/g,"''") + "'";
        const ps = "'" + PPL_PLAYER_SHEETS[sport].replace(/'/g,"''") + "'";
        sh.getRange(row,2,1,5).setFormulas([[
          "=COUNTA("+ts+"!D2:D1000)",
          '=COUNTIF('+ts+'!H2:H1000,"Confirmed")',
          '=COUNTIF('+ts+'!H2:H1000,"Pending")',
          '=COUNTIF('+ts+'!H2:H1000,"Rejected")',
          "=COUNTA("+ps+"!F2:F1000)"
        ]]);
      });
      sh.getRange("A8").setValue("TOTAL");
      sh.getRange("B8:F8").setFormulas([["=SUM(B4:B6)","=SUM(C4:C6)","=SUM(D4:D6)","=SUM(E4:E6)","=SUM(F4:F6)"]]);
      sh.getRange("A10:F11").merge();
      sh.getRange("A10").setValue("These are live workbook counts from the sport-wise tabs. Use PPL Admin → Refresh from portal to load the latest database records.");
      sh.getRange("A10:F11").setWrap(true);
      sh.setFrozenRows(3);
      sh.setColumnWidths(1,6,145);
      sh.setColumnWidth(1,170);
      sh.getRange("A1:F1").setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setFontSize(16);
      sh.getRange("A3:F3").setBackground("#1f4e78").setFontColor("#ffffff").setFontWeight("bold");
      sh.getRange("A8:F8").setBackground("#e8eef5").setFontWeight("bold");
    } else if (spec.name === "Instructions") {
      const rows = [
        ["PPL 2026 — ORGANISER SPREADSHEET"],
        ["This workbook connects to the SAME Supabase database used by the PPL website."],
        ["1. Use PPL Admin → Connect organiser account. Sign in with your Supabase organiser email/password."],
        ["2. Use PPL Admin → Refresh from portal to download the latest teams and players."],
        ["3. Edit the required cells. In the Action column choose UPDATE to save an edit."],
        ["4. To delete a team or player, choose DELETE in its Action column, then Apply changes to portal."],
        ["5. Apply changes is the write operation. The website/dashboard reads the updated database after the next refresh."],
        ["6. Refresh from portal replaces workbook data with the current database state. Apply edits before refreshing."],
        ["7. Team deletion also deletes its linked player and duplicate-flag rows. This cannot be undone."],
        ["8. Private tabs contain phone numbers and father's names. Share this workbook only with trusted organisers."],
        ["9. Public website directory shows confirmed team/player names only. Mobile numbers and father's names stay private."],
        ["10. Do not edit Team ID, Player ID or Player Team ID. These are database references."],
        ["11. This workbook supports updating/deleting existing records. New team registrations should be submitted through the portal."],
        ["12. Never enter a Supabase service_role/secret key. The connector uses the publishable key and your organiser login."]
      ];
      sh.getRange(1,1,rows.length,1).setValues(rows);
      sh.setColumnWidth(1,1050);
      sh.getRange(1,1,rows.length,1).setWrap(true);
      sh.getRange("A1").setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setFontSize(15);
      sh.setRowHeights(2,rows.length-1,34);
    } else {
      sh.getRange(1,1,1,spec.headers.length).setValues([spec.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1,1,1,spec.headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold");
      sh.getRange(2,1,999,1).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(["UPDATE","DELETE"], true).setAllowInvalid(false).build()
      );
      sh.getRange(2,1,999,spec.headers.length).setWrap(true);
      sh.setRowHeight(1,34);
      const widths = spec.name.endsWith("Teams")
        ? [100,260,130,220,170,200,150,110,120,170,100]
        : [100,260,260,220,130,220,220,170,150,170];
      widths.forEach((w,i)=>sh.setColumnWidth(i+1,w));
      sh.getRange(2,2,999,1).setNumberFormat("@");
      if (spec.name.endsWith("Players")) sh.getRange(2,3,999,1).setNumberFormat("@");
    }
  });
  ss.setActiveSheet(ss.getSheetByName("Dashboard"));
  ui.alert("Workbook tabs are ready. Next choose PPL Admin → Connect organiser account.");
}

function connectPplAdmin() {
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px Arial;padding:18px;color:#17283d">' +
    '<h2 style="margin:0 0 8px">Connect PPL organiser account</h2>' +
    '<p>Use the same email and password you use for Organiser Login on the PPL portal.</p>' +
    '<label>Email<br><input id="email" type="email" style="width:100%;padding:9px;box-sizing:border-box;margin:6px 0 12px"></label>' +
    '<label>Password<br><input id="password" type="password" style="width:100%;padding:9px;box-sizing:border-box;margin:6px 0 12px"></label>' +
    '<button id="go" onclick="connect()" style="background:#1d4ed8;color:white;border:0;border-radius:6px;padding:10px 16px">Connect</button>' +
    '<p id="message" style="white-space:pre-wrap;color:#475569"></p>' +
    '<script>function connect(){var e=document.getElementById("email").value.trim();var p=document.getElementById("password").value;var b=document.getElementById("go");if(!e||!p){document.getElementById("message").textContent="Enter both email and password.";return;}b.disabled=true;b.textContent="Connecting…";google.script.run.withSuccessHandler(function(m){document.getElementById("message").textContent=m;b.textContent="Connected";document.getElementById("password").value="";}).withFailureHandler(function(err){document.getElementById("message").textContent=err.message||String(err);b.disabled=false;b.textContent="Connect";}).connectPplAdminFromDialog(e,p);}</script>' +
    '</div>'
  ).setWidth(420).setHeight(360);
  SpreadsheetApp.getUi().showModalDialog(html, "PPL Admin connection");
}

function connectPplAdminFromDialog(email, password) {
  const response = pplFetch_(PPL_SUPABASE_URL + "/auth/v1/token?grant_type=password", {
    method:"post",
    headers:{"apikey":PPL_PUBLISHABLE_KEY,"Content-Type":"application/json"},
    payload:JSON.stringify({email:email,password:password}),
    muteHttpExceptions:true
  });
  const body = pplParseResponse_(response);
  if (!body.access_token) throw new Error(body.msg || body.message || "Sign-in failed. Check the organiser email/password and Supabase Auth settings.");
  pplSaveTokens_(body);
  return "Connected successfully. You can close this window and choose PPL Admin → Refresh from portal.";
}

function refreshPplData() {
  setupPplSheetsIfMissing_();
  const data = pplRpc_("ppl_admin_sheet_export", {});
  const teams = data.teams || [];
  const players = data.players || [];
  PPL_SPORTS.forEach(sport => {
    const teamRows = teams.filter(t=>t.sport===sport).map(t=>[
      "",String(t.id),t.sport,t.team_name,t.village,t.captain_name,t.captain_phone,
      t.status,Boolean(t.duplicate_review),t.created_at ? new Date(t.created_at) : "",Number(t.player_count||0)
    ]);
    const playerRows = players.filter(p=>p.sport===sport).map(p=>[
      "",String(p.id),String(p.team_id),p.team_name,p.sport,p.name,p.father_name,p.village,p.mobile||"",
      p.created_at ? new Date(p.created_at) : ""
    ]);
    pplReplaceData_(PPL_TEAM_SHEETS[sport], PPL_TEAM_HEADERS, teamRows);
    pplReplaceData_(PPL_PLAYER_SHEETS[sport], PPL_PLAYER_HEADERS, playerRows);
  });
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert("Refresh complete.\nTeams: " + teams.length + "\nPlayers: " + players.length + "\n\nThe workbook now reflects the current Supabase database.");
}

function applyPplChanges() {
  const ui = SpreadsheetApp.getUi();
  setupPplSheetsIfMissing_();
  const teamChanges = [];
  const playerChanges = [];
  const deletingTeamIds = new Set();

  PPL_SPORTS.forEach(sport => {
    const teamSheet = SpreadsheetApp.getActive().getSheetByName(PPL_TEAM_SHEETS[sport]);
    const teamValues = pplRows_(teamSheet);
    teamValues.forEach(row => {
      const action = String(row[0]||"").trim().toUpperCase();
      if (!action) return;
      if (!["UPDATE","DELETE"].includes(action)) throw new Error("Invalid team Action: use UPDATE or DELETE.");
      const id = String(row[1]||"").trim();
      if (!id) throw new Error("Team ID missing on " + PPL_TEAM_SHEETS[sport] + ".");
      const entry = {id:id, action:action};
      if (action==="UPDATE") Object.assign(entry,{
        sport:String(row[2]||"").trim(),
        team_name:String(row[3]||"").trim(),
        village:String(row[4]||"").trim(),
        captain_name:String(row[5]||"").trim(),
        captain_phone:String(row[6]||"").trim(),
        status:String(row[7]||"").trim()
      });
      teamChanges.push(entry);
      if (action==="DELETE") deletingTeamIds.add(id);
    });

    const playerSheet = SpreadsheetApp.getActive().getSheetByName(PPL_PLAYER_SHEETS[sport]);
    const playerValues = pplRows_(playerSheet);
    playerValues.forEach(row => {
      const action = String(row[0]||"").trim().toUpperCase();
      if (!action) return;
      if (!["UPDATE","DELETE"].includes(action)) throw new Error("Invalid player Action: use UPDATE or DELETE.");
      const id = String(row[1]||"").trim();
      const teamId = String(row[2]||"").trim();
      if (!id) throw new Error("Player ID missing on " + PPL_PLAYER_SHEETS[sport] + ".");
      if (deletingTeamIds.has(teamId)) return; // Parent deletion cascades to its roster.
      const entry = {id:id, action:action};
      if (action==="UPDATE") Object.assign(entry,{
        name:String(row[5]||"").trim(),
        father_name:String(row[6]||"").trim(),
        village:String(row[7]||"").trim(),
        mobile:String(row[8]||"").trim()
      });
      playerChanges.push(entry);
    });
  });

  if (!teamChanges.length && !playerChanges.length) {
    ui.alert("No changes marked. Set Action to UPDATE or DELETE on the rows you want to apply.");
    return;
  }

  const deletes = teamChanges.filter(x=>x.action==="DELETE").length +
    playerChanges.filter(x=>x.action==="DELETE").length;
  const answer = ui.alert(
    "Apply spreadsheet changes?",
    "Updates: " + (teamChanges.length+playerChanges.length-deletes) +
    "\nDeletions: " + deletes +
    "\n\nThese changes will be written to the live PPL database. Team deletions also remove linked players and duplicate flags. This cannot be undone.",
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;

  const result = pplRpc_("ppl_admin_sheet_apply", {
    p_team_changes:teamChanges,
    p_player_changes:playerChanges
  });
  refreshPplData();
  ui.alert("Changes applied to the live portal.\nTeams updated/deleted: " + Number(result.teams_changed||0) +
    "\nPlayers updated/deleted: " + Number(result.players_changed||0));
}

function setupPplSheetsIfMissing_() {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName("Dashboard") || !ss.getSheetByName("Cricket Teams") ||
      !ss.getSheetByName("Cricket Players") || !ss.getSheetByName("Volleyball Teams") ||
      !ss.getSheetByName("Volleyball Players") || !ss.getSheetByName("Shooting Ball Teams") ||
      !ss.getSheetByName("Shooting Ball Players")) {
    setupPplManagementSheets();
  }
}

function pplReplaceData_(sheetName, headers, rows) {
  const sh = SpreadsheetApp.getActive().getSheetByName(sheetName);
  sh.clearContents();
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  if (rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold");
  sh.getRange(2,1,Math.max(1,sh.getMaxRows()-1),1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(["UPDATE","DELETE"],true).setAllowInvalid(false).build()
  );
}

function pplRows_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2,1,last-1,sheet.getLastColumn()).getValues();
}

function pplRpc_(name, payload) {
  let token = pplGetAccessToken_();
  let response = pplFetch_(PPL_SUPABASE_URL + "/rest/v1/rpc/" + encodeURIComponent(name), {
    method:"post",
    contentType:"application/json",
    headers:{"apikey":PPL_PUBLISHABLE_KEY,"Authorization":"Bearer "+token},
    payload:JSON.stringify(payload),
    muteHttpExceptions:true
  });
  if (response.getResponseCode()===401) {
    token = pplRefreshToken_();
    response = pplFetch_(PPL_SUPABASE_URL + "/rest/v1/rpc/" + encodeURIComponent(name), {
      method:"post",
      contentType:"application/json",
      headers:{"apikey":PPL_PUBLISHABLE_KEY,"Authorization":"Bearer "+token},
      payload:JSON.stringify(payload),
      muteHttpExceptions:true
    });
  }
  return pplParseResponse_(response);
}

function pplGetAccessToken_() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("PPL_ACCESS_TOKEN");
  const expiry = Number(props.getProperty("PPL_TOKEN_EXPIRY")||0);
  if (!token) throw new Error("Not connected. Choose PPL Admin → Connect organiser account.");
  if (Date.now() > expiry-60000) return pplRefreshToken_();
  return token;
}

function pplRefreshToken_() {
  const props = PropertiesService.getScriptProperties();
  const refresh = props.getProperty("PPL_REFRESH_TOKEN");
  if (!refresh) throw new Error("Organiser session expired. Connect the organiser account again.");
  const response = pplFetch_(PPL_SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token",{
    method:"post",
    headers:{"apikey":PPL_PUBLISHABLE_KEY,"Content-Type":"application/json"},
    payload:JSON.stringify({refresh_token:refresh}),
    muteHttpExceptions:true
  });
  const body = pplParseResponse_(response);
  if (!body.access_token) {
    props.deleteProperty("PPL_ACCESS_TOKEN");
    props.deleteProperty("PPL_REFRESH_TOKEN");
    props.deleteProperty("PPL_TOKEN_EXPIRY");
    throw new Error("Could not refresh organiser session. Connect again.");
  }
  pplSaveTokens_(body);
  return body.access_token;
}

function pplSaveTokens_(body) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty("PPL_ACCESS_TOKEN",body.access_token);
  if (body.refresh_token) props.setProperty("PPL_REFRESH_TOKEN",body.refresh_token);
  props.setProperty("PPL_TOKEN_EXPIRY",String(Date.now()+Number(body.expires_in||3600)*1000));
}

function pplFetch_(url, options) {
  try {
    return UrlFetchApp.fetch(url,options);
  } catch (error) {
    throw new Error("Network request failed: " + error.message);
  }
}

function pplParseResponse_(response) {
  const code = response.getResponseCode();
  const raw = response.getContentText();
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {message:raw}; }
  if (code < 200 || code >= 300) {
    throw new Error(body.message || body.msg || body.error_description || body.error || ("Supabase request failed ("+code+")."));
  }
  return body;
}
