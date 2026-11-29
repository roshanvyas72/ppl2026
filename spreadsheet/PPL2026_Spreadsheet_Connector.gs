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
  "Action", "Database Team ID (do not edit)", "Registration Ref",
  "Security Key / Captain Mobile (10 digits)", "Sport", "Team Name",
  "Village", "Captain Name", "Status", "Duplicate Review",
  "Created At", "Player Count", "Captain Father's Name"
];
const PPL_CAPTAIN_HEADERS = [
  "Captain Name", "Father's Name", "Village", "Registration Ref(s)",
  "Security Key / Mobile (10 digits)", "Sport(s)", "Team Name(s)", "Status", "WhatsApp Copy Text"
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
const PPL_FIXTURE_HEADERS = [
  "Action","Fixture ID","Match Key (do not edit)","Sport","Group","Round","Round Order","Match No",
  "Team A","Team B","Match Date","Match Time","Ground","BYE","Next Match Key","Winner Slot","Published"
];
const PPL_RESULT_HEADERS = [
  "Action","Result ID","Match Key (do not edit)","Sport","Group","Round","Team A","Score A","Team B",
  "Score B","Winner","Result Text","Match Date","Ground","Published"
];
const PPL_TOURNAMENT_SETUP_HEADERS = ["Sport","Team ID (do not edit)","Confirmed Team Name","Group","Seed","Include"];
const PPL_ANNOUNCEMENT_HEADERS = ["Action","Announcement ID","Title","Body","Published","Created At"];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("PPL Admin")
    .addItem("Connect organiser account", "connectPplAdmin")
    .addItem("Refresh from portal", "refreshPplData")
    .addItem("Build knockout brackets", "buildPplKnockoutBrackets")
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
    {name:"Dashboard", headers:["Sport","Teams","Confirmed","Pending","Rejected","Players","Fixtures","Results"]},
    ...PPL_SPORTS.map(s => ({name:PPL_TEAM_SHEETS[s], headers:PPL_TEAM_HEADERS})),
    ...PPL_SPORTS.map(s => ({name:PPL_PLAYER_SHEETS[s], headers:PPL_PLAYER_HEADERS})),
    {name:"Captains",headers:PPL_CAPTAIN_HEADERS},
    {name:"Tournament Setup",headers:PPL_TOURNAMENT_SETUP_HEADERS},
    {name:"Fixtures",headers:PPL_FIXTURE_HEADERS},
    {name:"Results",headers:PPL_RESULT_HEADERS},
    {name:"Announcements",headers:PPL_ANNOUNCEMENT_HEADERS},
    {name:"Instructions", headers:["PPL 2026 — Spreadsheet controls"]}
  ];

  specs.forEach(spec => {
    const sh = ss.getSheetByName(spec.name) || ss.insertSheet(spec.name);
    sh.clear();
    if (spec.name === "Dashboard") {
      sh.getRange("A1:H1").merge();
      sh.getRange("A1").setValue("PPL 2026 — ORGANISER DASHBOARD");
      sh.getRange("A3:H3").setValues([spec.headers]);
      sh.getRange("A4:A6").setValues(PPL_SPORTS.map(s => [s]));
      PPL_SPORTS.forEach((sport, i) => {
        const row=i+4, ts="'"+PPL_TEAM_SHEETS[sport]+"'", ps="'"+PPL_PLAYER_SHEETS[sport]+"'";
        sh.getRange(row,2,1,7).setFormulas([[
          '=COUNTIF('+ts+'!F2:F1000,"<>")',
          '=COUNTIF('+ts+'!I2:I1000,"Confirmed")',
          '=COUNTIF('+ts+'!I2:I1000,"Pending")',
          '=COUNTIF('+ts+'!I2:I1000,"Rejected")',
          '=COUNTIF('+ps+'!F2:F1000,"<>")',
          '=COUNTIFS(Fixtures!D2:D1000,"'+sport+'",Fixtures!N2:N1000,FALSE)',
          '=COUNTIF(Results!D2:D1000,"'+sport+'")'
        ]]);
      });
      sh.getRange("A8").setValue("TOTAL");
      sh.getRange("B8:H8").setFormulas([["=SUM(B4:B6)","=SUM(C4:C6)","=SUM(D4:D6)","=SUM(E4:E6)","=SUM(F4:F6)","=SUM(G4:G6)","=SUM(H4:H6)"]]);
      sh.getRange("A10").setValue("Published announcements");
      sh.getRange("B10").setFormula('=COUNTIFS(Announcements!E2:E1000,TRUE,Announcements!C2:C1000,"<>")');
      sh.getRange("A11:H12").merge();
      sh.getRange("A11").setValue("Live workbook counts from the sport-wise tabs and tournament content tabs. Use PPL Admin → Refresh from portal for current database records.");
      sh.getRange("A11:H12").setWrap(true);
      sh.setFrozenRows(3);
      sh.setColumnWidths(1,8,140);
      sh.setColumnWidth(1,170);
      sh.getRange("A1:H1").setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setFontSize(16);
      sh.getRange("A3:H3").setBackground("#1f4e78").setFontColor("#ffffff").setFontWeight("bold");
      sh.getRange("A8:H8").setBackground("#e8eef5").setFontWeight("bold");
    } else if (spec.name === "Captains") {
      sh.getRange(1,1,1,spec.headers.length).setValues([spec.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1,1,1,spec.headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
      sh.setRowHeight(1,36);
      [190,190,155,160,180,150,260,130,420].forEach((w,i)=>sh.setColumnWidth(i+1,w));
      sh.getRange("D2:E1000").setNumberFormat("@");
      sh.getRange("I2:I1000").setWrap(true);
    } else if (spec.name === "Tournament Setup") {
      sh.getRange(1,1,1,spec.headers.length).setValues([spec.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1,1,1,spec.headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
      [130,250,260,100,80,90].forEach((w,i)=>sh.setColumnWidth(i+1,w));
      sh.getRange("B2:B1000").setNumberFormat("@");
      sh.getRange("D2:D1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
      sh.getRange("E2:E1000").setNumberFormat("0");
      sh.getRange("F2:F1000").insertCheckboxes();
    } else if (spec.name === "Instructions") {
      const rows = [
        ["PPL 2026 — ORGANISER SPREADSHEET"],
        ["This workbook connects to the SAME Supabase database used by the PPL website."],
        ["1. Use PPL Admin → Connect organiser account. Sign in with your Supabase organiser email/password."],
        ["2. Use PPL Admin → Refresh from portal to download the latest database records."],
        ["3. For an existing team/player, edit the row and choose UPDATE in its Action column."],
        ["4. To remove a team/player, choose DELETE. Team deletion also removes linked players and duplicate flags."],
        ["5. On Fixtures, Results and Announcements, choose ADD, UPDATE or DELETE in the Action column."],
        ["6. Set Published to TRUE to show fixtures/results/announcements publicly; FALSE keeps them private."],
        ["7. Run PPL Admin → Apply changes to portal to write marked rows to the live database."],
        ["8. Refresh from portal replaces sheet contents with current database data. Apply pending edits first."],
        ["9. Private team/player tabs contain mobile numbers and fathers' names. Share only with trusted organisers."],
        ["10. The Captains tab consolidates contacts by mobile number across Cricket, Volleyball and Shooting Ball. Copy its WhatsApp Copy Text cell when preparing one common captains group."],
        ["11. The Captains tab is generated during Refresh from portal and is read-only. Maintain captain details in each sport's Teams tab."],
        ["12. Public team directory shows confirmed team/player names only; mobile numbers and father's names stay private."],
        ["13. Do not edit Team ID, Player ID or the Player Team ID. New team registrations should use the public portal."],
        ["14. Minimum total team size includes the captain: Cricket 11 (captain + 10 player rows), Volleyball 6 (captain + 5 player rows), Shooting Ball 7 (captain + 6 player rows). The captain is stored on the Teams tab and is not repeated in the Players tab. Every Cricket member, including the captain, must have a valid mobile number; player mobile is optional for the other two sports."],
        ["15. Do not delete player rows or change a team's sport if player rows plus the separately recorded captain would fall below the minimum or leave a Cricket member without a mobile number."],
        ["16. Never enter a Supabase service_role/secret key. The connector uses the publishable key and your organiser login."],
        ["17. Registration Ref is the team's short 8-character reference. Share this reference with the captain for team edits."],
        ["18. Security Key is the captain's 10-digit mobile number. It is shown in the Security Key / Mobile column; no separate random key is issued."],
        ["19. If the captain mobile number is changed in the portal or spreadsheet, the new number becomes the Security Key."],
        ["20. Tournament Setup lists confirmed teams. Assign each team to Group A or B and set a unique seed within each group; Include must be TRUE."],
        ["21. Choose PPL Admin → Build knockout brackets, select a sport, then review generated matches and BYE advances on Fixtures. Teams are paired by seed: 1 vs 2, 3 vs 4, and so on."],
        ["22. Generated fixtures default to 1–3 January 2027. Match Date and Match Time are separate; time is optional until confirmed. The portal Schedule shows matches after a Date and Ground are entered, grouped by Date and then Ground."],
        ["23. After a match, add/update its row on Results using the exact Match Key and enter scores plus the Winner. The winner advances automatically to its linked next match."],
        ["24. There are NO cross-group semi-finals. The last two qualifiers in Group A play the Group A Semi-final; the last two qualifiers in Group B play the Group B Semi-final. The Group A winner and Group B winner meet in the Final."],
        ["25. Tournament dates: 1, 2 and 3 January 2027. Group rounds default across Days 1–2; both group semi-finals and the final default to Day 3."],
        ["26. Volleyball grounds are Ground A and Ground B (dropdown). Shooting Ball uses Shootingball Ground Mehro ka Guda. Cricket has 4 or 5 grounds planned but names are not final; enter the confirmed ground names in Fixtures after they are decided."],
        ["27. To enter a completed match result, add a new row on Results: Action=ADD, copy the Match Key and Sport from Fixtures, enter Team A/B, scores and the exact winning team name, then Apply changes. The winner will advance automatically."]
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
      const isContent=["Fixtures","Results","Announcements"].includes(spec.name);
      const actions=isContent?["ADD","UPDATE","DELETE"]:["UPDATE","DELETE"];
      sh.getRange(2,1,999,1).setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(actions,true).setAllowInvalid(false).build()
      );
      sh.getRange(2,1,999,spec.headers.length).setWrap(true);
      sh.setRowHeight(1,34);
      const widths=spec.name.endsWith("Teams")?[100,250,140,210,130,220,160,190,110,120,170,100,200]
        :spec.name.endsWith("Players")?[100,260,260,220,130,220,220,170,150,170]
        :spec.name==="Fixtures"?[100,250,180,130,90,190,100,90,220,220,130,110,230,80,230,90,100]
        :spec.name==="Results"?[100,250,180,130,90,190,220,110,220,110,220,280,190,180,100]
        :spec.name==="Announcements"?[100,260,260,500,100,190]:[];
      widths.forEach((w,i)=>sh.setColumnWidth(i+1,w));
      if(spec.name.endsWith("Teams")) {
        sh.getRange(2,2,999,3).setNumberFormat("@");
        sh.getRange(2,9,999,1).setDataValidation(
          SpreadsheetApp.newDataValidation().requireValueInList(["Pending","Confirmed","Rejected"],true).setAllowInvalid(false).build()
        );
      }
      if(spec.name.endsWith("Players")) sh.getRange(2,2,999,2).setNumberFormat("@");
      if(spec.name==="Fixtures") {
        sh.getRange("N2:N1000").insertCheckboxes();
        sh.getRange("Q2:Q1000").insertCheckboxes();
        sh.getRange("K2:K1000").setNumberFormat("dd-mmm-yyyy");
        sh.getRange("L2:L1000").setNumberFormat("hh:mm");
        sh.getRange("P2:P1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
        sh.getRange("E2:E1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B","Knockout","Final"],true).setAllowInvalid(false).build());
        sh.getRange("C2:C1000").setNumberFormat("@");
      }
      if(spec.name==="Results") {
        sh.getRange("O2:O1000").insertCheckboxes();
        sh.getRange("M2:M1000").setNumberFormat("dd-mmm-yyyy");
        sh.getRange("C2:C1000").setNumberFormat("@");
      }
      if(spec.name==="Announcements") sh.getRange("E2:E1000").insertCheckboxes();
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
  const data=pplRpc_("ppl_admin_sheet_export",{});
  const teams=data.teams||[], players=data.players||[];
  PPL_SPORTS.forEach(sport=>{
    const teamRows=teams.filter(t=>t.sport===sport).map(t=>[
      "",String(t.id),String(t.registration_ref||""),pplSecurityMobile10_(t.captain_phone),
      t.sport,t.team_name,t.village,t.captain_name,t.status,Boolean(t.duplicate_review),
      t.created_at?new Date(t.created_at):"",Number(t.player_count||0),t.captain_father_name||""
    ]);
    const playerRows=players.filter(p=>p.sport===sport).map(p=>[
      "",String(p.id),String(p.team_id),p.team_name,p.sport,p.name,p.father_name,p.village,p.mobile||"",
      p.created_at?new Date(p.created_at):""
    ]);
    pplReplaceData_(PPL_TEAM_SHEETS[sport],PPL_TEAM_HEADERS,teamRows,false);
    pplReplaceData_(PPL_PLAYER_SHEETS[sport],PPL_PLAYER_HEADERS,playerRows,false);
  });
  const captainRows=pplBuildCaptainRows_(teams);
  pplReplaceCaptains_(captainRows);
  const fixtures=data.fixtures||[], results=data.results||[], announcements=data.announcements||[];
  pplReplaceData_("Fixtures",PPL_FIXTURE_HEADERS,fixtures.map(x=>[
    "",String(x.id),x.match_key||"",x.sport,x.group_name||"",x.round_name||"",x.round_order||"",x.match_number||"",
    x.team_a||"",x.team_b||"",x.match_date?new Date(x.match_date):"",x.match_time||"",x.venue||"",
    Boolean(x.is_bye),x.next_match_key||"",x.next_slot||"",Boolean(x.published)
  ]),true);
  pplReplaceData_("Results",PPL_RESULT_HEADERS,results.map(x=>[
    "",String(x.id),x.match_key||"",x.sport,x.group_name||"",x.round_name||"",x.team_a||"",x.score_a||"",
    x.team_b||"",x.score_b||"",x.winner_team||"",x.result_text||"",
    x.match_date?new Date(x.match_date):"",x.venue||"",Boolean(x.published)
  ]),true);
  pplRefreshTournamentSetup_(teams);
  pplReplaceData_("Announcements",PPL_ANNOUNCEMENT_HEADERS,announcements.map(x=>[
    "",String(x.id),x.title,x.body,Boolean(x.published),x.created_at?new Date(x.created_at):""
  ]),true);
  pplUpdateDashboardFormulas_();
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert("Refresh complete.\nTeams: "+teams.length+"\nPlayers: "+players.length+
    "\nUnique captains: "+captainRows.length+"\nFixtures: "+fixtures.length+"\nResults: "+results.length+"\nAnnouncements: "+announcements.length+
    "\n\nThe workbook now reflects the current Supabase database.");
}

function applyPplChanges() {
  const ui=SpreadsheetApp.getUi();
  setupPplSheetsIfMissing_();
  const teamChanges=[], playerChanges=[], fixtureChanges=[], resultChanges=[], announcementChanges=[];
  const deletingTeamIds=new Set();

  PPL_SPORTS.forEach(sport=>{
    pplRows_(SpreadsheetApp.getActive().getSheetByName(PPL_TEAM_SHEETS[sport])).forEach(row=>{
      const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
      if(!["UPDATE","DELETE"].includes(action)) throw new Error("Team Action must be UPDATE or DELETE.");
      const id=String(row[1]||"").trim(); if(!id) throw new Error("Team ID missing on "+PPL_TEAM_SHEETS[sport]+".");
      const item={id:id,action:action};
      if(action==="UPDATE") Object.assign(item,{sport:String(row[4]||"").trim(),team_name:String(row[5]||"").trim(),
        village:String(row[6]||"").trim(),captain_name:String(row[7]||"").trim(),
        captain_phone:String(row[3]||"").trim(),status:String(row[8]||"").trim(),
        captain_father_name:String(row[12]||"").trim()});
      teamChanges.push(item); if(action==="DELETE") deletingTeamIds.add(id);
    });

    pplRows_(SpreadsheetApp.getActive().getSheetByName(PPL_PLAYER_SHEETS[sport])).forEach(row=>{
      const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
      if(!["UPDATE","DELETE"].includes(action)) throw new Error("Player Action must be UPDATE or DELETE.");
      const id=String(row[1]||"").trim(), teamId=String(row[2]||"").trim();
      if(!id) throw new Error("Player ID missing on "+PPL_PLAYER_SHEETS[sport]+".");
      if(deletingTeamIds.has(teamId)) return;
      const item={id:id,action:action};
      if(action==="UPDATE") Object.assign(item,{name:String(row[5]||"").trim(),father_name:String(row[6]||"").trim(),
        village:String(row[7]||"").trim(),mobile:String(row[8]||"").trim()});
      playerChanges.push(item);
    });
  });

  pplRows_(SpreadsheetApp.getActive().getSheetByName("Fixtures")).forEach(row=>{
    const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
    const id=String(row[1]||"").trim();
    if(!["ADD","UPDATE","DELETE"].includes(action)) throw new Error("Invalid Fixture Action.");
    if(action!=="ADD"&&!id) throw new Error("Fixture ID required.");
    fixtureChanges.push({
      id:id||null,action:action,match_key:String(row[2]||"").trim(),sport:String(row[3]||"").trim(),
      group_name:String(row[4]||"").trim(),round_name:String(row[5]||"").trim(),
      round_order:row[6]===""?null:Number(row[6]),match_number:row[7]===""?null:Number(row[7]),
      team_a:String(row[8]||"").trim(),team_b:String(row[9]||"").trim(),
      match_date:pplDateValue_(row[10]),match_time:pplTimeValue_(row[11]),venue:String(row[12]||"").trim(),
      is_bye:row[13]===true||String(row[13]).toUpperCase()==="TRUE",
      next_match_key:String(row[14]||"").trim(),next_slot:String(row[15]||"").trim(),
      published:row[16]===true||String(row[16]).toUpperCase()==="TRUE"
    });
  });
  pplRows_(SpreadsheetApp.getActive().getSheetByName("Results")).forEach(row=>{
    const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
    const id=String(row[1]||"").trim();
    if(!["ADD","UPDATE","DELETE"].includes(action)) throw new Error("Invalid Result Action.");
    if(action!=="ADD"&&!id) throw new Error("Result ID required.");
    resultChanges.push({
      id:id||null,action:action,match_key:String(row[2]||"").trim(),sport:String(row[3]||"").trim(),
      team_a:String(row[6]||"").trim(),score_a:String(row[7]||"").trim(),
      team_b:String(row[8]||"").trim(),score_b:String(row[9]||"").trim(),
      winner_team:String(row[10]||"").trim(),result_text:String(row[11]||"").trim(),
      match_date:pplDateValue_(row[12]),published:row[14]===true||String(row[14]).toUpperCase()==="TRUE"
    });
  });
  pplRows_(SpreadsheetApp.getActive().getSheetByName("Announcements")).forEach(row=>{
    const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
    const id=String(row[1]||"").trim();
    if(!["ADD","UPDATE","DELETE"].includes(action)) throw new Error("Invalid Announcement Action.");
    if(action!=="ADD"&&!id) throw new Error("Announcement ID required.");
    announcementChanges.push({id:id||null,action:action,title:String(row[2]||"").trim(),
      body:String(row[3]||"").trim(),published:row[4]===true||String(row[4]).toUpperCase()==="TRUE"});
  });

  const allChanges=teamChanges.length+playerChanges.length+fixtureChanges.length+resultChanges.length+announcementChanges.length;
  if(!allChanges){ui.alert("No changes marked. Use UPDATE/DELETE for teams and players, or ADD/UPDATE/DELETE for fixtures, results and announcements.");return;}
  const deletes=[...teamChanges,...playerChanges,...fixtureChanges,...resultChanges,...announcementChanges].filter(x=>x.action==="DELETE").length;
  const answer=ui.alert("Apply spreadsheet changes?",
    "Marked rows: "+allChanges+"\nDeletions: "+deletes+
    "\n\nThese changes will be written to the live PPL database. Team deletion also removes linked players and duplicate flags. This cannot be undone.",
    ui.ButtonSet.YES_NO);
  if(answer!==ui.Button.YES)return;

  const result=pplRpc_("ppl_admin_sheet_apply",{
    p_team_changes:teamChanges,p_player_changes:playerChanges,p_fixture_changes:fixtureChanges,
    p_result_changes:resultChanges,p_announcement_changes:announcementChanges
  });
  refreshPplData();
  ui.alert("Changes applied to the live portal.\nTeams: "+Number(result.teams_changed||0)+
    "\nPlayers: "+Number(result.players_changed||0)+"\nFixtures: "+Number(result.fixtures_changed||0)+
    "\nResults: "+Number(result.results_changed||0)+"\nAnnouncements: "+Number(result.announcements_changed||0));
}

function setupPplSheetsIfMissing_() {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName("Dashboard") || !ss.getSheetByName("Cricket Teams") ||
      !ss.getSheetByName("Cricket Players") || !ss.getSheetByName("Volleyball Teams") ||
      !ss.getSheetByName("Volleyball Players") || !ss.getSheetByName("Shooting Ball Teams") ||
      !ss.getSheetByName("Shooting Ball Players") || !ss.getSheetByName("Fixtures") ||
      !ss.getSheetByName("Results") || !ss.getSheetByName("Announcements")) {
    setupPplManagementSheets();
  }
  setupPplCaptainsSheetIfMissing_();
}

function setupPplCaptainsSheetIfMissing_() {
  const ss=SpreadsheetApp.getActive();
  if(ss.getSheetByName("Captains")) return;
  const sh=ss.insertSheet("Captains");
  sh.getRange(1,1,1,PPL_CAPTAIN_HEADERS.length).setValues([PPL_CAPTAIN_HEADERS]);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,PPL_CAPTAIN_HEADERS.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  sh.setRowHeight(1,36);
  [190,190,155,160,180,150,260,130,420].forEach((w,i)=>sh.setColumnWidth(i+1,w));
  sh.getRange("D2:E1000").setNumberFormat("@");
  sh.getRange("I2:I1000").setWrap(true);
}

function pplSecurityMobile10_(value) {
  const digits=String(value||"").replace(/\D/g,"");
  return digits.length>=10?digits.slice(-10):"";
}

function pplBuildCaptainRows_(teams) {
  const groups=new Map();
  (teams||[]).forEach(team=>{
    const securityKey=pplSecurityMobile10_(team.captain_phone);
    const key=securityKey || ("team:"+String(team.id||team.team_name));
    if(!groups.has(key)) groups.set(key,{
      names:[],fathers:[],villages:[],sports:[],teams:[],references:[],statuses:[],mobile:securityKey
    });
    const group=groups.get(key);
    const add=(list,value)=>{
      const clean=String(value||"").trim();
      if(clean && !list.some(item=>item.toLowerCase()===clean.toLowerCase())) list.push(clean);
    };
    add(group.names,team.captain_name);
    add(group.fathers,team.captain_father_name);
    add(group.villages,team.village);
    add(group.sports,team.sport);
    add(group.teams,team.team_name);
    add(group.references,team.registration_ref);
    add(group.statuses,team.status);
  });
  const sportOrder=s=>{const i=PPL_SPORTS.indexOf(s);return i<0?99:i;};
  return Array.from(groups.values()).map(group=>{
    group.sports.sort((a,b)=>sportOrder(a)-sportOrder(b));
    const name=group.names.join(" / ");
    const father=group.fathers.join(" / ");
    const village=group.villages.join(" / ");
    const sports=group.sports.join(", ");
    const teamNames=group.teams.join(" / ");
    const references=group.references.join(" / ");
    const statuses=group.statuses.join(" / ");
    const copyText=[
      "Captain: "+(name||""),
      "Father's Name: "+(father||""),
      "Village: "+(village||""),
      "Registration Ref(s): "+(references||""),
      "Security Key (captain mobile): "+(group.mobile||""),
      "Sport(s): "+sports,
      "Team(s): "+teamNames
    ].join("\\n");
    return [name,father,village,references,group.mobile,sports,teamNames,statuses,copyText];
  }).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
}
function pplReplaceCaptains_(rows) {
  setupPplCaptainsSheetIfMissing_();
  const sh=SpreadsheetApp.getActive().getSheetByName("Captains");
  sh.clearContents();
  // Captains is a generated, read-only summary. Its Status cell may contain
  // combined values across several teams (e.g. "Confirmed / Pending"), so it
  // must not inherit the single-team status dropdown used on sport team tabs.
  sh.getRange("H2:H1000").clearDataValidations();
  sh.getRange(1,1,1,PPL_CAPTAIN_HEADERS.length).setValues([PPL_CAPTAIN_HEADERS]);
  if(rows.length) sh.getRange(2,1,rows.length,PPL_CAPTAIN_HEADERS.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,PPL_CAPTAIN_HEADERS.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  sh.setRowHeight(1,36);
  [190,190,155,160,180,150,260,130,420].forEach((w,i)=>sh.setColumnWidth(i+1,w));
  sh.getRange("D2:E1000").setNumberFormat("@");
  sh.getRange("I2:I1000").setWrap(true);
  const filter=sh.getFilter();
  if(filter) filter.remove();
  if(rows.length) sh.getRange(1,1,rows.length+1,PPL_CAPTAIN_HEADERS.length).createFilter();
}

function pplReplaceData_(sheetName, headers, rows, allowAdd) {
  const sh = SpreadsheetApp.getActive().getSheetByName(sheetName);
  sh.clearContents();
  sh.getRange(2,1,Math.max(1,sh.getMaxRows()-1),Math.max(headers.length,sh.getLastColumn())).clearDataValidations();
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  if (rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold");
  const bodyRows=Math.max(1,sh.getMaxRows()-1);
  sh.getRange(2,1,bodyRows,1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(allowAdd?["ADD","UPDATE","DELETE"]:["UPDATE","DELETE"],true).setAllowInvalid(false).build()
  );
  if(sheetName.endsWith("Teams")) {
    sh.getRange(2,2,bodyRows,3).setNumberFormat("@");
    sh.getRange(2,9,bodyRows,1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(["Pending","Confirmed","Rejected"],true).setAllowInvalid(false).build()
    );
  }
  if(sheetName==="Fixtures") {
    sh.getRange(2,14,bodyRows,1).insertCheckboxes();
    sh.getRange(2,17,bodyRows,1).insertCheckboxes();
    sh.getRange(2,11,bodyRows,1).setNumberFormat("dd-mmm-yyyy");
    sh.getRange(2,12,bodyRows,1).setNumberFormat("hh:mm");
    sh.getRange(2,3,bodyRows,1).setNumberFormat("@");
    sh.getRange(2,5,bodyRows,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B","Knockout","Final"],true).setAllowInvalid(false).build());
    sh.getRange(2,16,bodyRows,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
    [100,250,180,130,90,190,100,90,220,220,130,110,230,80,230,90,100].forEach((w,i)=>sh.setColumnWidth(i+1,w));
    pplApplyFixtureGroundValidations_(sh);
  }
  if(sheetName==="Results") {
    sh.getRange(2,15,bodyRows,1).insertCheckboxes();
    sh.getRange(2,13,bodyRows,1).setNumberFormat("dd-mmm-yyyy");
    sh.getRange(2,3,bodyRows,1).setNumberFormat("@");
    [100,250,180,130,90,190,220,110,220,110,220,280,190,180,100].forEach((w,i)=>sh.setColumnWidth(i+1,w));
  }
}


function pplApplyFixtureGroundValidations_(sh,startRow=2,rowCount=null) {
  const last=sh.getLastRow();
  const start=Math.max(2,startRow||2);
  const count=rowCount==null?Math.max(0,last-start+1):rowCount;
  if(!count) return;
  const sports=sh.getRange(start,4,count,1).getValues();
  const groundRange=sh.getRange(start,13,count,1);
  for(let i=0;i<count;i++) {
    const sport=String(sports[i][0]||"").trim();
    const cell=sh.getRange(start+i,13);
    if(sport==="Volleyball") {
      cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["Ground A","Ground B"],true).setAllowInvalid(false).build());
    } else if(sport==="Shooting Ball") {
      cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["Shootingball Ground Mehro ka Guda"],true).setAllowInvalid(false).build());
    } else {
      cell.clearDataValidations();
    }
  }
}

function pplUpdateDashboardFormulas_() {
  const sh=SpreadsheetApp.getActive().getSheetByName("Dashboard");
  if(!sh) return;
  PPL_SPORTS.forEach((sport,index)=>{
    const row=index+4;
    sh.getRange(row,7).setFormula('=COUNTIFS(Fixtures!D2:D1000,"'+sport+'",Fixtures!N2:N1000,FALSE)');
    sh.getRange(row,8).setFormula('=COUNTIF(Results!D2:D1000,"'+sport+'")');
  });
}

function pplRefreshTournamentSetup_(teams) {
  const ss=SpreadsheetApp.getActive();
  let sh=ss.getSheetByName("Tournament Setup");
  if(!sh) sh=ss.insertSheet("Tournament Setup");
  const existing=new Map();
  if(sh.getLastRow()>1) sh.getRange(2,1,sh.getLastRow()-1,6).getValues().forEach(row=>{
    const id=String(row[1]||"").trim();
    if(id) existing.set(id,{group:String(row[3]||"").trim(),seed:row[4],include:row[5]!==false});
  });
  const counts={};
  const confirmed=(teams||[]).filter(t=>t.status==="Confirmed").slice()
    .sort((a,b)=>String(a.sport).localeCompare(String(b.sport))||String(a.team_name).localeCompare(String(b.team_name)));
  const rows=confirmed.map(team=>{
    const old=existing.get(String(team.id));
    counts[team.sport]=counts[team.sport]||{A:0,B:0};
    if(old && ["A","B"].includes(old.group) && Number(old.seed)>0) {
      counts[team.sport][old.group]=Math.max(counts[team.sport][old.group],Number(old.seed));
      return [team.sport,String(team.id),team.team_name,old.group,Number(old.seed),old.include];
    }
    const group=counts[team.sport].A<=counts[team.sport].B?"A":"B";
    return [team.sport,String(team.id),team.team_name,group,++counts[team.sport][group],true];
  });
  sh.clearContents();
  sh.getRange(1,1,1,PPL_TOURNAMENT_SETUP_HEADERS.length).setValues([PPL_TOURNAMENT_SETUP_HEADERS]);
  if(rows.length) sh.getRange(2,1,rows.length,PPL_TOURNAMENT_SETUP_HEADERS.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,PPL_TOURNAMENT_SETUP_HEADERS.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  [130,250,260,100,80,90].forEach((w,i)=>sh.setColumnWidth(i+1,w));
  sh.getRange("B2:B1000").setNumberFormat("@");
  sh.getRange("D2:D1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
  sh.getRange("E2:E1000").setNumberFormat("0");
  sh.getRange("F2:F1000").insertCheckboxes();
}

function buildPplKnockoutBrackets() {
  const ui=SpreadsheetApp.getUi();
  const prompt=ui.prompt("Build knockout brackets","Enter one sport exactly: Cricket, Volleyball or Shooting Ball",ui.ButtonSet.OK_CANCEL);
  if(prompt.getSelectedButton()!==ui.Button.OK) return;
  const sport=String(prompt.getResponseText()||"").trim();
  if(!PPL_SPORTS.includes(sport)) { ui.alert("Enter Cricket, Volleyball or Shooting Ball exactly."); return; }
  setupPplSheetsIfMissing_();
  const ss=SpreadsheetApp.getActive();
  const setup=ss.getSheetByName("Tournament Setup");
  if(!setup || setup.getLastRow()<2) { ui.alert("No Tournament Setup list found. Run PPL Admin → Refresh from portal first."); return; }
  const selected=setup.getRange(2,1,setup.getLastRow()-1,6).getValues()
    .filter(r=>String(r[0]).trim()===sport && r[5]===true)
    .map(r=>({id:String(r[1]||""),name:String(r[2]||"").trim(),group:String(r[3]||"").trim(),seed:Number(r[4])}))
    .filter(r=>r.id&&r.name);
  const groups={A:selected.filter(r=>r.group==="A").sort((a,b)=>a.seed-b.seed),B:selected.filter(r=>r.group==="B").sort((a,b)=>a.seed-b.seed)};
  for(const g of ["A","B"]) {
    if(groups[g].length<2) { ui.alert("Group "+g+" needs at least two included teams."); return; }
    const seeds=groups[g].map(x=>x.seed);
    if(seeds.some(x=>!Number.isInteger(x)||x<1)||new Set(seeds).size!==seeds.length) {
      ui.alert("Group "+g+" must have unique positive whole-number seeds."); return;
    }
  }
  const fixtureSheet=ss.getSheetByName("Fixtures");
  const code=sport==="Cricket"?"CRI":sport==="Volleyball"?"VOL":"SHO";
  const hasBracket=pplRows_(fixtureSheet).some(row=>{
    const rowSport=String(row[3]||"").trim();
    const key=String(row[2]||"").trim();
    return rowSport===sport && (
      key.startsWith(code+"-A-") || key.startsWith(code+"-B-") || key.startsWith(code+"-Final-")
    );
  });
  if(hasBracket) {
    ui.alert("A generated bracket already exists for "+sport+". Delete only that sport's generated bracket rows (Match Key begins "+code+"-A-, "+code+"-B- or "+code+"-Final-) before rebuilding.");
    return;
  }
  const generated=[], map=new Map();
  const addFixture=(group,round,matchNo,roundName,left,right,isBye)=>{
    const key=code+"-"+group+"-R"+String(round).padStart(2,"0")+"-M"+String(matchNo).padStart(2,"0")+(isBye?"B":"");
    const fixture={action:"ADD",id:null,match_key:key,sport,group_name:group,round_name:roundName,
      round_order:round,match_number:matchNo,team_a:"",team_b:"",match_date:null,match_time:"",venue:"",
      is_bye:Boolean(isBye),next_match_key:"",next_slot:"",published:true};
    const put=(descriptor,side)=>{
      if(descriptor.matchKey) {
        const source=map.get(descriptor.matchKey);
        if(!source) throw new Error("Missing source "+descriptor.matchKey);
        source.next_match_key=key; source.next_slot=side;
        fixture[side==="A"?"team_a":"team_b"]="Winner of "+descriptor.matchKey;
      } else fixture[side==="A"?"team_a":"team_b"]=descriptor.name;
    };
    if(left) put(left,"A");
    if(right) put(right,"B");
    generated.push(fixture); map.set(key,fixture);
    return fixture;
  };
  const buildGroup=(group,teams)=>{
    let entrants=teams.map(t=>({name:t.name,matchKey:""}));
    let round=1;
    while(entrants.length>2) {
      const count=entrants.length;
      const name=count===4?"Group Semi-final":count===8?"Quarter-final":count===16?"Round of 16":count===32?"Round of 32":"Group Round "+round;
      const next=[]; let matchNo=0;
      for(let i=0;i<entrants.length;i+=2) {
        matchNo++;
        if(i+1<entrants.length) {
          const m=addFixture(group,round,matchNo,name,entrants[i],entrants[i+1],false);
          next.push({name:"",matchKey:m.match_key});
        } else {
          const b=addFixture(group,round,matchNo,"BYE – Automatic advance",entrants[i],null,true);
          next.push({name:"",matchKey:b.match_key});
        }
      }
      entrants=next; round++;
    }
    return entrants;
  };
  const qa=buildGroup("A",groups.A), qb=buildGroup("B",groups.B);
  const semiA=addFixture("A",90,1,"Group Semi-final",qa[0],qa[1],false);
  const semiB=addFixture("B",90,1,"Group Semi-final",qb[0],qb[1],false);
  addFixture("Final",100,1,"Final",{name:"",matchKey:semiA.match_key},{name:"",matchKey:semiB.match_key},false);

  // Split group rounds across 1–2 January 2027. Each group's final semi-final
  // and the overall final are placed on 3 January by default.
  const maxGroupRound=Math.max(1,...generated.filter(f=>(f.group_name==="A"||f.group_name==="B")&&f.round_order<90).map(f=>f.round_order));
  let volleyballGroundIndex=0;
  generated.forEach(f=>{
    const day=f.round_order>=90?3:(f.round_order<=Math.ceil(maxGroupRound/2)?1:2);
    f.match_date=pplTournamentDate_(day);
    if(!f.is_bye) {
      if(sport==="Volleyball") {
        f.venue=(volleyballGroundIndex++%2===0)?"Ground A":"Ground B";
      } else if(sport==="Shooting Ball") {
        f.venue="Shootingball Ground Mehro ka Guda";
      }
      // Cricket venue remains blank until the 4/5 final ground names are decided.
    }
  });

  const output=generated.map(f=>[f.action,"",f.match_key,f.sport,f.group_name,f.round_name,f.round_order,f.match_number,
    f.team_a,f.team_b,f.match_date,f.match_time,f.venue,f.is_bye,f.next_match_key,f.next_slot,true]);
  const start=fixtureSheet.getLastRow()+1;
  fixtureSheet.getRange(start,1,output.length,PPL_FIXTURE_HEADERS.length).setValues(output);
  fixtureSheet.getRange(start,1,output.length,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["ADD","UPDATE","DELETE"],true).setAllowInvalid(false).build());
  fixtureSheet.getRange(start,14,output.length,1).insertCheckboxes();
  fixtureSheet.getRange(start,17,output.length,1).insertCheckboxes();
  fixtureSheet.getRange(start,11,output.length,1).setNumberFormat("dd-mmm-yyyy");
  fixtureSheet.getRange(start,12,output.length,1).setNumberFormat("hh:mm");
  pplApplyFixtureGroundValidations_(fixtureSheet,start,output.length);
  SpreadsheetApp.flush();
  const byeCount=generated.filter(x=>x.is_bye).length;
  const matchCount=generated.length-byeCount;
  ui.alert("Bracket rows generated for "+sport+".\nGroup A: "+groups.A.length+" teams\nGroup B: "+groups.B.length+
    "\nPlayed matches: "+matchCount+"\nBYE advances: "+byeCount+
    "\n\nDates default to 1–3 January 2027. Volleyball grounds rotate between Ground A and Ground B. Shooting Ball uses its specified ground. Cricket grounds remain blank until confirmed. Enter match times when decided, then Apply changes to portal.");
}

function pplRows_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2,1,last-1,sheet.getLastColumn()).getValues();
}
function pplDateValue_(value) {
  if(!value)return null;
  if(value instanceof Date && !isNaN(value.getTime()))return value.toISOString();
  return String(value).trim()||null;
}
function pplTimeValue_(value) {
  if(!value)return null;
  if(value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value,SpreadsheetApp.getActive().getSpreadsheetTimeZone(),"HH:mm:ss");
  }
  const text=String(value).trim();
  if(!text)return null;
  if(!/^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(text)) throw new Error("Match Time must use HH:MM, for example 09:30.");
  return text.length===5?text+":00":text;
}
function pplTournamentDate_(day) {
  // Noon in IST keeps the calendar day stable when converted to timestamptz.
  return new Date(Date.UTC(2027,0,day,6,30,0));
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
  const props = PropertiesService.getUserProperties();
  const token = props.getProperty("PPL_ACCESS_TOKEN");
  const expiry = Number(props.getProperty("PPL_TOKEN_EXPIRY")||0);
  if (!token) throw new Error("Not connected. Choose PPL Admin → Connect organiser account.");
  if (Date.now() > expiry-60000) return pplRefreshToken_();
  return token;
}

function pplRefreshToken_() {
  const props = PropertiesService.getUserProperties();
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
  const props = PropertiesService.getUserProperties();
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
