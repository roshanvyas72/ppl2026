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

const PPL_SPORTS = ["Cricket", "Volleyball", "Shooting Ball", "Volleyball-Girls"];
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
  "Shooting Ball": "Shooting Ball Teams",
  "Volleyball-Girls": "Volleyball Girls Teams"
};
const PPL_PLAYER_SHEETS = {
  "Cricket": "Cricket Players",
  "Volleyball": "Volleyball Players",
  "Shooting Ball": "Shooting Ball Players",
  "Volleyball-Girls": "Volleyball Girls Players"
};
const PPL_FIXTURE_HEADERS = [
  "Action","Fixture ID","Match Key (do not edit)","Sport","Group","Round","Round Order","Match No",
  "Team A","Team B","Match Date","Match Time","Ground","Ground Location (auto)","Google Maps URL (auto)",
  "BYE","Next Match Key","Winner Slot","Published"
];
const PPL_GROUNDS_HEADERS = ["Sport","Ground Name (English)","Ground Name (Hindi)","Location / Full Address","Google Maps URL","Active"];
const PPL_DEFAULT_GROUNDS = [
  ["Cricket","Maa Sukhdevi Khel Stadium Bedla","माँ सुखदेवी खेल स्टेडियम, बेदला","","https://maps.app.goo.gl/oKxSf12eJeD7vL7bA",true],
  ["Cricket","Maharana Pratap Khelgaon Stadium - A","महाराणा प्रताप खेलगाँव स्टेडियम - A","","https://maps.app.goo.gl/y28w4JFezBBiFuBm6",true],
  ["Cricket","Maharana Pratap Khelgaon Stadium - B","महाराणा प्रताप खेलगाँव स्टेडियम - B","","https://maps.app.goo.gl/uDWYvdnjtRLbwNki9",true],
  ["Cricket","Royal Kheda Stadium","रॉयल खेड़ा स्टेडियम","","https://maps.app.goo.gl/Tkeg6F1yg4iiVwgD7",true],
  ["Cricket","Royal Kheda Stadium - B","रॉयल खेड़ा स्टेडियम - B","","https://maps.app.goo.gl/DgqXVTbZLtThJ1Kg7",true],
  ["Volleyball","Ground A - Mehro Ka Guda","ग्राउंड A - मेहरों का गुड़ा","","https://maps.app.goo.gl/hy8y1paXHbm2f4jt6",true],
  ["Volleyball","Ground B - Mehro Ka Guda","ग्राउंड B - मेहरों का गुड़ा","","https://maps.app.goo.gl/hy8y1paXHbm2f4jt6",true],
  ["Shooting Ball","Shootingball Ground Mehro ka Guda","शूटिंगबॉल ग्राउंड मेहरों का गुड़ा","","https://maps.app.goo.gl/qE6Uxras5R5YBw7e6",true]
];

function pplEnsureGroundsSheet_() {
  const ss=SpreadsheetApp.getActive();
  let sh=ss.getSheetByName("Grounds");
  if(!sh) {
    sh=ss.insertSheet("Grounds");
    sh.getRange(1,1,1,PPL_GROUNDS_HEADERS.length).setValues([PPL_GROUNDS_HEADERS]);
  } else {
    const header=sh.getRange(1,1,1,PPL_GROUNDS_HEADERS.length).getValues()[0];
    if(header[0]!=="Sport" || header[1]!=="Ground Name (English)") {
      sh.insertRows(1,1);
      sh.getRange(1,1,1,PPL_GROUNDS_HEADERS.length).setValues([PPL_GROUNDS_HEADERS]);
    }
  }
  sh.setFrozenRows(1);
  const existingRows=pplRows_(sh);
  const existing=new Map();
  existingRows.forEach((row,index)=>{
    const key=String(row[0]||"").trim()+"::"+String(row[1]||"").trim().toLowerCase();
    if(key!=="::") existing.set(key,{rowNumber:index+2,row});
  });
  const missing=[];
  PPL_DEFAULT_GROUNDS.forEach(defaultRow=>{
    const key=String(defaultRow[0]).trim()+"::"+String(defaultRow[1]).trim().toLowerCase();
    const current=existing.get(key);
    if(!current) {
      missing.push(defaultRow);
      return;
    }
    // Backfill organiser-provided defaults only into blank cells. Preserve
    // any custom address, Maps URL, Hindi spelling or Active setting.
    if(!String(current.row[2]||"").trim() && defaultRow[2])
      sh.getRange(current.rowNumber,3).setValue(defaultRow[2]);
    if(!String(current.row[4]||"").trim() && defaultRow[4])
      sh.getRange(current.rowNumber,5).setValue(defaultRow[4]);
  });
  if(missing.length) {
    sh.getRange(Math.max(2,sh.getLastRow()+1),1,missing.length,PPL_GROUNDS_HEADERS.length).setValues(missing);
  }
  sh.getRange(1,1,1,PPL_GROUNDS_HEADERS.length)
    .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  [125,280,280,320,300,80].forEach((width,index)=>sh.setColumnWidth(index+1,width));
  const bodyRows=Math.max(1,sh.getMaxRows()-1);
  const activeRange=sh.getRange(2,6,bodyRows,1);
  const activeValues=sh.getRange(2,1,bodyRows,6).getValues().map(row=>{
    const hasGround=String(row[0]||"").trim() && String(row[1]||"").trim();
    const value=row[5];
    return [hasGround ? (value==="" || value===null ? true : value===true || String(value).toUpperCase()==="TRUE") : false];
  });
  activeRange.insertCheckboxes();
  activeRange.setValues(activeValues);
  sh.getRange(2,4,bodyRows,2).setWrap(true);
}

function pplGroundDirectory_() {
  const sh=SpreadsheetApp.getActive().getSheetByName("Grounds");
  if(!sh || sh.getLastRow()<2) return new Map();
  const map=new Map();
  pplRows_(sh).forEach(row=>{
    const sport=String(row[0]||"").trim();
    const englishName=String(row[1]||"").trim();
    const hindiName=String(row[2]||"").trim();
    const active=row[5]===false || String(row[5]).toUpperCase()==="FALSE" ? false : true;
    if(!active || (!englishName && !hindiName)) return;
    const info={sport,englishName,hindiName,location:String(row[3]||"").trim(),mapsUrl:String(row[4]||"").trim()};
    [englishName,hindiName].filter(Boolean).forEach(name=>map.set(name.toLowerCase(),info));
  });
  return map;
}

function pplGroundInfo_(venue) {
  const key=String(venue||"").trim().toLowerCase();
  return key ? (pplGroundDirectory_().get(key)||null) : null;
}


const PPL_RESULT_HEADERS = [
  "Action","Result ID","Match Key (do not edit)","Sport","Group","Round","Team A","Score A","Team B",
  "Score B","Winner","Result Text","Match Date","Ground","Published","Match Time"
];
const PPL_TOURNAMENT_SETUP_SHEETS = {
  "Cricket": "Tournament Setup (Cricket)",
  "Volleyball": "Tournament Setup (Volleyball)",
  "Shooting Ball": "Tournament Setup (Shootingball)",
  "Volleyball-Girls": "Tournament Setup (Volleyball Girls)"
};
const PPL_TOURNAMENT_SETUP_HEADERS = [
  "Bracket Slot (manual; gaps = BYE)","Team ID (do not edit)","Team Name","Village","Group (A/B/C/D)","Group Slot (auto)"
];
const PPL_KNOCKOUT_TOURNAMENT_SETUP_HEADERS = [
  "Sequence (manual)","Team ID (do not edit)","Team Name","Village","BYE (manual: type BYE)"
];
const PPL_SHOOTING_KNOCKOUT_SETUP_HEADERS = [
  "Sequence (manual)","Team ID (do not edit)","Team Name","Village"
];

function pplIsSingleKnockoutSport_(sport) {
  return sport === "Shooting Ball" || sport === "Volleyball-Girls";
}

function pplKnockoutMaxTeams_(sport) {
  return sport === "Shooting Ball" ? 16 : 8;
}

function pplTournamentSetupHeaders_(sport) {
  if(sport==="Shooting Ball") return PPL_SHOOTING_KNOCKOUT_SETUP_HEADERS;
  return sport==="Volleyball-Girls"
    ? PPL_KNOCKOUT_TOURNAMENT_SETUP_HEADERS
    : PPL_TOURNAMENT_SETUP_HEADERS;
}
const PPL_ANNOUNCEMENT_HEADERS = ["Action","Announcement ID","Title","Body","Published","Created At"];
const PPL_ENTRY_HEADERS = [
  "Entry ID (do not edit)","Sport","Team Name","Village","Contact Person","Contact Mobile",
  "Entry Fee","Amount Received","Balance Due","Payment Status","Roster Status","Entry Status",
  "Linked Portal Team ID","Linked Portal Team Status","Roster Due Date","Created At","Notes"
];
const PPL_ENTRY_PAYMENT_HEADERS = [
  "Payment ID (do not edit)","Entry ID","Team Name","Sport","Amount","Received By",
  "Payment Mode","UTR / Transaction Reference","Received At","Recorded By (User ID)",
  "Payment Status","Reversed At","Reversal Reason"
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("PPL Admin")
    .addItem("Connect organiser account", "connectPplAdmin")
    .addItem("Refresh from portal", "refreshPplData")
    .addItem("Refresh sport-specific ground dropdowns", "pplRefreshFixtureGroundDropdowns")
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
    ...PPL_SPORTS.map(s => ({name:PPL_TOURNAMENT_SETUP_SHEETS[s],headers:pplTournamentSetupHeaders_(s),sport:s})),
    {name:"Fixtures",headers:PPL_FIXTURE_HEADERS},
    {name:"Grounds",headers:PPL_GROUNDS_HEADERS},
    {name:"Results",headers:PPL_RESULT_HEADERS},
    {name:"Announcements",headers:PPL_ANNOUNCEMENT_HEADERS},
    {name:"Entry Register",headers:PPL_ENTRY_HEADERS},
    {name:"Entry Payments",headers:PPL_ENTRY_PAYMENT_HEADERS},
    {name:"Instructions", headers:["PPL 2026 — Spreadsheet controls"]}
  ];

  specs.forEach(spec => {
    const sh = ss.getSheetByName(spec.name) || ss.insertSheet(spec.name);
    sh.clear();
    if (spec.name === "Dashboard") {
      sh.getRange("A1:H1").merge();
      sh.getRange("A1").setValue("PPL 2026 — ORGANISER DASHBOARD");
      sh.getRange("A3:H3").setValues([spec.headers]);
      sh.getRange(4,1,PPL_SPORTS.length,1).setValues(PPL_SPORTS.map(s => [s]));
      PPL_SPORTS.forEach((sport, i) => {
        const row=i+4, ts="'"+PPL_TEAM_SHEETS[sport]+"'", ps="'"+PPL_PLAYER_SHEETS[sport]+"'";
        sh.getRange(row,2,1,7).setFormulas([[
          '=COUNTIF('+ts+'!F2:F1000,"<>")',
          '=COUNTIF('+ts+'!I2:I1000,"Confirmed")',
          '=COUNTIF('+ts+'!I2:I1000,"Pending")',
          '=COUNTIF('+ts+'!I2:I1000,"Rejected")',
          '=COUNTIF('+ps+'!F2:F1000,"<>")',
          '=COUNTIFS(Fixtures!D2:D1000,"'+sport+'",Fixtures!P2:P1000,FALSE)',
          '=COUNTIF(Results!D2:D1000,"'+sport+'")'
        ]]);
      });
      sh.getRange("A8").setValue("TOTAL");
      const lastSportRow = 3 + PPL_SPORTS.length;
      sh.getRange("B8:H8").setFormulas([["=SUM(B4:B"+lastSportRow+")","=SUM(C4:C"+lastSportRow+")","=SUM(D4:D"+lastSportRow+")","=SUM(E4:E"+lastSportRow+")","=SUM(F4:F"+lastSportRow+")","=SUM(G4:G"+lastSportRow+")","=SUM(H4:H"+lastSportRow+")"]]);
      sh.getRange("A10").setValue("Published announcements");
      sh.getRange("B10").setFormula('=COUNTIFS(Announcements!E2:E1000,TRUE,Announcements!C2:C1000,"<>")');
      sh.getRange("A11:H12").merge();
      sh.getRange("A11").setValue("Live workbook counts from the four competition-category tabs and tournament content tabs. Girls’ Volleyball is maintained separately and has no entry fee. Use PPL Admin → Refresh from portal for current database records.");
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
    } else if (spec.name.startsWith("Tournament Setup (")) {
      const isSingleKnockout = pplIsSingleKnockoutSport_(spec.sport);
      const isShootingBall = spec.sport === "Shooting Ball";
      const maxSequence = pplKnockoutMaxTeams_(spec.sport);
      sh.getRange(1,1,1,spec.headers.length).setValues([spec.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1,1,1,spec.headers.length).setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
      sh.setRowHeight(1,36);
      (isShootingBall ? [130,260,280,180] : isSingleKnockout ? [130,260,280,180,170] : [90,260,280,180,130,110])
        .forEach((w,i)=>sh.setColumnWidth(i+1,w));
      sh.getRange("A2:A1000").setNumberFormat("0");
      sh.getRange("A2:A1000").setDataValidation(
        SpreadsheetApp.newDataValidation().requireNumberBetween(1,isSingleKnockout?maxSequence:16).setAllowInvalid(false).build()
      );
      sh.getRange("B2:B1000").setNumberFormat("@");
      if (isSingleKnockout) {
        if(spec.sport==="Shooting Ball") {
          sh.getRange("A2:D1000").setBackground("#ffffff");
          sh.getRange("E2:G1000").clearContent().clearDataValidations();
        } else {
          sh.getRange("E2:E1000").setDataValidation(
            SpreadsheetApp.newDataValidation().requireValueInList(["BYE"],false).setAllowInvalid(true).build()
          );
          sh.getRange("A2:E1000").setBackground("#ffffff");
        }
      } else {
        sh.getRange("E2:E1000").setDataValidation(
          SpreadsheetApp.newDataValidation().requireValueInList(["A","B","C","D"],true).setAllowInvalid(true).build()
        );
        sh.getRange("G1:G1000").clearContent().clearDataValidations();
        sh.getRange("A2:A1000").setBackground("#ffffff");
        sh.getRange("E2:E1000").setBackground("#ffffff");
        sh.getRange("F2:F1000").setBackground("#f1f5f9");
        sh.getRange("G1:G1000").clearContent().clearDataValidations();
      }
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
        ["10. The Captains tab consolidates contacts by mobile number across Cricket, Volleyball, Volleyball-Girls and Shooting Ball. Copy its WhatsApp Copy Text cell when preparing one common captains group."],
        ["11. The Captains tab is generated during Refresh from portal and is read-only. Maintain captain details in each sport's Teams tab."],
        ["12. Public team directory shows confirmed team/player names only; mobile numbers and father's names stay private."],
        ["13. Do not edit Team ID, Player ID or the Player Team ID. New team registrations should use the public portal."],
        ["14. Minimum total team size includes the captain: Cricket 11 (captain + 10 player rows), Volleyball 6 (captain + 5 player rows), Volleyball-Girls 6 (captain + 5 player rows), Shooting Ball 7 (captain + 6 player rows). Volleyball-Girls registration is free; no entry-fee verification is required. The captain is stored on the Teams tab and is not repeated in the Players tab. Every Cricket member, including the captain, must have a valid mobile number; player mobile is optional for the other categories."],
        ["15. Do not delete player rows or change a team's sport if player rows plus the separately recorded captain would fall below the minimum or leave a Cricket member without a mobile number."],
        ["16. Never enter a Supabase service_role/secret key. The connector uses the publishable key and your organiser login."],
        ["17. Registration Ref is the team's short 8-character reference. Share this reference with the captain for team edits."],
        ["18. Security Key is the captain's 10-digit mobile number. It is shown in the Security Key / Mobile column; no separate random key is issued."],
        ["19. If the captain mobile number is changed in the portal or spreadsheet, the new number becomes the Security Key."],
        ["20. There are four competition setup tabs: Tournament Setup (Cricket), Tournament Setup (Volleyball), Tournament Setup (Shootingball) and Tournament Setup (Volleyball Girls). The Girls’ Volleyball tab has no Groups A/B/C/D column; it is a direct knockout draw for up to 8 teams."],
        ["21. For Cricket and regular Volleyball, assign each selected team to Group A, B, C or D. Enter its actual bracket slot number separately within that group. Slot numbers need not be consecutive: any unused slot is automatically a BYE. For example, Badwai in slot 1 and Biloda A in slot 3 means slots 2 and 4 are BYEs. Group Slot displays A1, A3… D1, D3… from your entries. All four groups use the same fixed 16-slot bracket, even when a group has only 8 teams. Keep the actual assigned slot numbers from 1 to 16; any unused position is treated as a BYE. The setup tab automatically lists all confirmed teams; assign only the teams selected for the tournament draw. Shooting Ball remains a single 16-team knockout and does not use groups."],
        ["22. Do not type BYE against a team in Cricket or regular Volleyball. Leave the corresponding bracket slot number unused instead. Assign each selected team one unique slot from 1 to the group bracket size; no first-round pair may have both slots empty. The connector validates these positions and builds a BYE fixture for each team paired against an unused slot. Organisers still enter qualified teams manually in later rounds. Shooting Ball has exactly 16 teams and requires no BYE."],
        ["23. Volleyball-Girls bracket setup is optional until the Girls’ tie. While fewer than 4 teams are selected, leave Sequence and BYE blank; Apply changes to portal will skip the Girls’ bracket and preserve its existing fixture rows while applying the other sports. When ready, select 4 to 8 teams and enter a single Sequence from 1 to 8 for each selected team. Do not enter Groups. For N selected teams, manually mark exactly the next-power-of-two bracket size minus N teams as BYE (5 teams need 3 BYEs; 6 need 2; 7 need 1; 8 need none)."],
        ["24. After at least 4 Girls’ Volleyball teams are selected and their Sequence/BYE positions are complete, choose PPL Admin → Apply changes to portal to generate one knockout bracket: semi-finals and final for 4 teams, or quarter-finals, semi-finals and final for 5–8 teams. The Girls’ Volleyball Fixture Group is Knockout, not Group A/B."],
        ["25. Cricket and regular Volleyball use four independent knockout group brackets (A, B, C and D). The Group A winner plays the Group B winner in Semi-final 1; the Group C winner plays the Group D winner in Semi-final 2; the two semi-final winners meet in the Final. Shooting Ball remains one direct 16-team knockout. Girls’ Volleyball remains one direct knockout bracket with no groups."],
        ["26. Winners and BYE teams do NOT move automatically. After each match, organisers manually enter the qualified team name in the next-round Team A or Team B slot on Fixtures, then enter the result."],
        ["27. Match Date, Match Time and Ground remain organiser-controlled. Set Action to UPDATE for an existing fixture, then enter its Match Date (K), Match Time (L) and Ground (M). Set Published (S) to TRUE when that match should appear on the public schedule. Schedule each match independently for Cricket, Volleyball and Shooting Ball."],
        ["28. The Grounds tab is the master ground directory. It contains five Cricket grounds and the existing Volleyball/Shooting Ball grounds. Fill Location / Full Address (D) and Google Maps URL (E) there. Fixtures columns N and O are auto-filled from Grounds for the selected Ground (M). The public schedule displays the ground name in Hindi or English according to the portal language, its saved location and a map link when one is supplied."],
        ["29. Cricket grounds: Maa Sukhdevi Khel Stadium Bedla; Maharana Pratap Khelgaon Stadium - A; Maharana Pratap Khelgaon Stadium - B; Royal Kheda Stadium; Royal Kheda Stadium - B. Hindi names are maintained in Grounds column C. Keep A and B location pins separate and enter only verified addresses/Google Maps URLs."],
        ["30. Before changing match dates/times/grounds, use Refresh from portal. After editing, use Apply changes to portal. Refresh again only after pending changes have been applied; it replaces the Fixtures data with the current database records."],
        ["31. For any additional manual fixture, leave Match Key blank and the connector will generate a unique key. Use the exact key from Fixtures when entering its result."],
        ["32. The Results tab is prefilled from every non-BYE fixture. Enter Score A (H) and Score B (J), choose the Winner (K), and add Result Text (L) if needed. Action automatically becomes ADD for a new result or UPDATE for an existing result when you edit result fields. Set Published (O) to TRUE only when the result is ready for public display, then choose PPL Admin → Apply changes to portal. Match Key (C), teams and match details are linked to Fixtures; do not change the Match Key."]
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
        :spec.name==="Fixtures"?[100,250,180,130,90,190,100,90,220,220,130,110,270,300,300,80,230,90,100]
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
        sh.getRange("P2:P1000").insertCheckboxes();
        sh.getRange("S2:S1000").insertCheckboxes();
        sh.getRange("K2:K1000").setNumberFormat("dd-mmm-yyyy");
        sh.getRange("L2:L1000").setNumberFormat("hh:mm");
        sh.getRange("R2:R1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
        sh.getRange("E2:E1000").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B","C","D","Knockout","Final"],true).setAllowInvalid(false).build());
        sh.getRange("C2:C1000").setNumberFormat("@");
      }
      if(spec.name==="Results") {
        sh.getRange("O2:O1000").insertCheckboxes();
        sh.getRange("M2:M1000").setNumberFormat("dd-mmm-yyyy");
        sh.getRange("P2:P1000").setNumberFormat("hh:mm");
        sh.getRange("C2:C1000").setNumberFormat("@");
      }
      if(spec.name==="Announcements") sh.getRange("E2:E1000").insertCheckboxes();
    }
  });
  pplEnsureGroundsSheet_();
  pplApplyFixtureGroundValidations_(ss.getSheetByName("Fixtures"));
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

function pplBuildResultRows_(fixtures,results) {
  const fixtureList=(fixtures||[]).filter(item =>
    item && !item.is_bye && String(item.match_key||"").trim()
  );
  const resultsList=results||[];
  const resultByKey=new Map(resultsList
    .filter(item=>String(item.match_key||"").trim())
    .map(item=>[String(item.match_key).trim(),item]));
  const fixtureKeys=new Set(fixtureList.map(item=>String(item.match_key).trim()));

  const toRow=(fixture,result=null)=> {
    const matchDate=result?.match_date || fixture?.match_date || "";
    return [
      "",
      result?.id ? String(result.id) : "",
      String(fixture?.match_key || result?.match_key || ""),
      fixture?.sport || result?.sport || "",
      fixture?.group_name || result?.group_name || "",
      fixture?.round_name || result?.round_name || "",
      fixture?.team_a || result?.team_a || "",
      result?.score_a ?? "",
      fixture?.team_b || result?.team_b || "",
      result?.score_b ?? "",
      result?.winner_team || "",
      result?.result_text || "",
      matchDate ? new Date(matchDate) : "",
      fixture?.venue || result?.venue || "",
      Boolean(result?.published),
      fixture?.match_time || result?.match_time || ""
    ];
  };

  const rows=fixtureList.map(fixture =>
    toRow(fixture,resultByKey.get(String(fixture.match_key).trim()) || null)
  );

  // Preserve older/manual result records that are not linked to a current fixture.
  resultsList.filter(result =>
    !String(result.match_key||"").trim() ||
    !fixtureKeys.has(String(result.match_key).trim())
  ).forEach(result=>rows.push(toRow(null,result)));

  const sortDate=value=>{
    if(!value) return Number.POSITIVE_INFINITY;
    const parsed=value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
  };
  rows.sort((a,b)=>{
    const dateOrder=sortDate(a[12])-sortDate(b[12]);
    if(dateOrder) return dateOrder;
    const timeA=String(a[15]||"99:99").slice(0,5);
    const timeB=String(b[15]||"99:99").slice(0,5);
    return timeA.localeCompare(timeB) ||
      String(a[3]||"").localeCompare(String(b[3]||"")) ||
      String(a[5]||"").localeCompare(String(b[5]||""));
  });
  return rows;
}

function pplApplyResultWinnerValidations_(sh,startRow=2,rowCount=null) {
  if(!sh) return;
  const last=sh.getLastRow();
  const start=Math.max(2,startRow||2);
  const count=rowCount==null?Math.max(0,last-start+1):rowCount;
  if(!count) return;
  const participants=sh.getRange(start,7,count,5).getValues();
  for(let i=0;i<count;i++) {
    const teamA=String(participants[i][0]||"").trim();
    const teamB=String(participants[i][2]||"").trim();
    const cell=sh.getRange(start+i,11);
    const isPlaceholder=value=>/^Winner of /i.test(value);
    const choices=[teamA,teamB].filter((value,index,array)=>
      value && !isPlaceholder(value) && array.indexOf(value)===index
    );
    if(choices.length===2) {
      cell.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(choices,true)
          .setAllowInvalid(false)
          .setHelpText("Choose the winner from Team A or Team B.")
          .build()
      );
    } else {
      cell.clearDataValidations();
    }
  }
}

function pplGetPendingSpreadsheetChanges_() {
  const ss=SpreadsheetApp.getActive();
  const sheetNames=[
    ...PPL_SPORTS.flatMap(sport=>[PPL_TEAM_SHEETS[sport],PPL_PLAYER_SHEETS[sport]]),
    "Fixtures","Results","Announcements"
  ];
  const pending=[];
  sheetNames.forEach(sheetName=>{
    const sh=ss.getSheetByName(sheetName);
    if(!sh || sh.getLastRow()<2) return;
    pplRows_(sh).forEach((row,index)=>{
      const action=String(row[0]||"").trim().toUpperCase();
      if(action) {
        pending.push({sheet:sheetName,row:index+2,action});
        return;
      }
      if(sheetName==="Fixtures") {
        const id=String(row[1]||"").trim();
        const hasFixtureData=row.slice(2,19).some(value=>
          value!=="" && value!==null && value!==false
        );
        if(!id && hasFixtureData) {
          pending.push({sheet:sheetName,row:index+2,action:"UNAPPLIED DRAFT"});
        }
      }
    });
  });
  return pending;
}

function pplPendingChangesMessage_(pending) {
  const counts=new Map();
  pending.forEach(item=>counts.set(item.sheet,(counts.get(item.sheet)||0)+1));
  const summary=[...counts.entries()].map(([name,count])=>name+": "+count+" row(s)");
  const examples=pending.slice(0,8).map(item=>
    item.sheet+" row "+item.row+" ("+item.action+")"
  );
  return "Refresh was cancelled to protect spreadsheet edits.\n\n"+
    "Unapplied changes found:\n"+summary.join("\n")+
    "\n\n"+(pending.length>8?"Examples: "+examples.join("; ")+"\n\n":"")+
    "First choose PPL Admin → Apply changes to portal. After the portal confirms the changes, Refresh will run automatically. "+
    "To intentionally discard a draft, clear its row/action before refreshing.";
}

function refreshPplData(allowPendingChanges=false) {
  if(!allowPendingChanges) {
    const pending=pplGetPendingSpreadsheetChanges_();
    if(pending.length) {
      SpreadsheetApp.getUi().alert(pplPendingChangesMessage_(pending));
      return false;
    }
  }
  setupPplSheetsIfMissing_();
  const data=pplRpc_("ppl_admin_sheet_export",{});
  const entryData=pplRpc_("ppl_admin_entry_register_export",{});
  const teams=data.teams||[], players=data.players||[];
  const entryRows=entryData.entries||[];
  const entryPaymentRows=entryData.payments||[];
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
  pplRefreshTournamentSetup_(teams);
  const captainRows=pplBuildCaptainRows_(teams);
  pplReplaceCaptains_(captainRows);
  const fixtures=data.fixtures||[], results=data.results||[], announcements=data.announcements||[];
  pplReplaceData_("Fixtures",PPL_FIXTURE_HEADERS,fixtures.map(x=>[
    "",String(x.id),x.match_key||"",x.sport,x.group_name||"",x.round_name||"",x.round_order||"",x.match_number||"",
    x.team_a||"",x.team_b||"",x.match_date?new Date(x.match_date):"",x.match_time||"",x.venue||"",
    x.venue_location||"",x.venue_maps_url||"",Boolean(x.is_bye),x.next_match_key||"",x.next_slot||"",Boolean(x.published)
  ]),true);
  const resultRows=pplBuildResultRows_(fixtures,results);
  pplReplaceData_("Results",PPL_RESULT_HEADERS,resultRows,true);
  pplReplaceData_("Announcements",PPL_ANNOUNCEMENT_HEADERS,announcements.map(x=>[
    "",String(x.id),x.title,x.body,Boolean(x.published),x.created_at?new Date(x.created_at):""
  ]),true);
  pplReplaceReportData_("Entry Register",PPL_ENTRY_HEADERS,entryRows.map(x=>[
    String(x.id),x.sport,x.team_name||"",x.village||"",x.contact_name||"",x.contact_phone||"",
    Number(x.entry_fee||0),Number(x.payment_received_total||0),Number(x.balance_due||0),
    x.payment_status||"",x.linked_team_id?"Roster Received":"Roster Pending",x.entry_status||"",
    String(x.linked_team_id||""),x.linked_team_status||"",
    x.roster_due_date?new Date(x.roster_due_date+"T00:00:00"):"",
    x.created_at?new Date(x.created_at):"",x.notes||""
  ]),[220,150,250,160,190,170,110,130,120,140,150,120,240,150,140,180,260]);
  pplReplaceReportData_("Entry Payments",PPL_ENTRY_PAYMENT_HEADERS,entryPaymentRows.map(x=>[
    String(x.id),String(x.entry_id),x.team_name||"",x.sport,x.amount,x.collector,x.payment_mode,
    x.transaction_reference||"",x.received_at?new Date(x.received_at):"",String(x.recorded_by||""),
    x.payment_status,x.reversed_at?new Date(x.reversed_at):"",x.reversal_reason||""
  ]),[220,220,250,150,110,180,140,220,180,260,120,180,300]);
  pplUpdateDashboardFormulas_();
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert("Refresh complete.\nTeams: "+teams.length+"\nPlayers: "+players.length+
    "\nUnique captains: "+captainRows.length+"\nFixtures: "+fixtures.length+"\nResults: "+results.length+"\nAnnouncements: "+announcements.length+
    "\nProvisional entries: "+entryRows.length+"\nPayment records: "+entryPaymentRows.length+
    "\n\nEntry Register and Entry Payments are read-only reports. Add provisional entries and receipts in the portal Admin panel.");
}

function applyPplChanges() {
  const ui=SpreadsheetApp.getUi();
  setupPplSheetsIfMissing_();
  const skippedBracketSports=pplSyncTournamentBracketsToFixtures_();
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

  const groundDirectory=pplGroundDirectory_();
  pplRows_(SpreadsheetApp.getActive().getSheetByName("Fixtures")).forEach((row,index)=>{
    let action=String(row[0]||"").trim().toUpperCase();
    const id=String(row[1]||"").trim();
    const sport=String(row[3]||"").trim();
    const venue=String(row[12]||"").trim();
    const groundInfo=groundDirectory.get(venue.toLowerCase())||null;
    const groundLocation=groundInfo && groundInfo.location ? groundInfo.location : String(row[13]||"").trim();
    const groundMapsUrl=groundInfo && groundInfo.mapsUrl ? groundInfo.mapsUrl : String(row[14]||"").trim();
    const groundLocationChanged=Boolean(id && groundInfo &&
      ((groundInfo.location && String(row[13]||"").trim()!==groundInfo.location) ||
       (groundInfo.mapsUrl && String(row[14]||"").trim()!==groundInfo.mapsUrl)));
    if(!action && groundLocationChanged) action="UPDATE";
    if(!action) return;
    const matchKey=String(row[2]||"").trim() || (action==="ADD" ? pplNewManualFixtureMatchKey_(sport) : "");
    if(!["ADD","UPDATE","DELETE"].includes(action)) throw new Error("Invalid Fixture Action.");
    if(action!=="ADD"&&!id) throw new Error("Fixture ID required.");
    fixtureChanges.push({
      id:id||null,action:action,match_key:matchKey,sport:sport,sheet_row:index+2,
      group_name:String(row[4]||"").trim(),round_name:String(row[5]||"").trim(),
      round_order:row[6]===""?null:Number(row[6]),match_number:row[7]===""?null:Number(row[7]),
      team_a:String(row[8]||"").trim(),team_b:String(row[9]||"").trim(),
      match_date:pplDateValue_(row[10]),match_time:pplTimeValue_(row[11]),venue:venue,
      venue_location:groundLocation,venue_maps_url:groundMapsUrl,
      is_bye:row[15]===true||String(row[15]).toUpperCase()==="TRUE",
      next_match_key:String(row[16]||"").trim(),next_slot:String(row[17]||"").trim(),
      published:row[18]===true||String(row[18]).toUpperCase()==="TRUE"
    });
  });

  const seenFixtureKeys=new Map();
  fixtureChanges.forEach(change=>{
    if(change.action==="DELETE" || !change.match_key) return;
    const key=String(change.sport||"").trim().toLowerCase()+"::"+String(change.match_key||"").trim().toLowerCase();
    const prior=seenFixtureKeys.get(key);
    if(prior) {
      throw new Error(
        "Duplicate fixture key in Fixtures sheet: "+change.sport+" / "+change.match_key+
        ". Check rows "+prior+" and "+change.sheet_row+
        ". Keep only one ADD/UPDATE row for this match, then Apply changes again."
      );
    }
    seenFixtureKeys.set(key,change.sheet_row);
  });
  pplRows_(SpreadsheetApp.getActive().getSheetByName("Results")).forEach((row,resultIndex)=>{
    const action=String(row[0]||"").trim().toUpperCase(); if(!action) return;
    const id=String(row[1]||"").trim();
    if(!["ADD","UPDATE","DELETE"].includes(action)) throw new Error("Invalid Result Action.");
    if(action!=="ADD"&&!id) throw new Error("Result ID required.");

    const matchKey=String(row[2]||"").trim();
    const sport=String(row[3]||"").trim();
    const teamA=String(row[6]||"").trim();
    const teamB=String(row[8]||"").trim();
    const winner=String(row[10]||"").trim();
    const published=row[14]===true||String(row[14]).toUpperCase()==="TRUE";
    if(action!=="DELETE") {
      if(!matchKey) throw new Error("Results row "+(resultIndex+2)+" is not linked to a Fixture. Refresh from portal and use a fixture row.");
      if(winner && winner!==teamA && winner!==teamB) {
        throw new Error("Winner must be exactly Team A or Team B for match "+matchKey+".");
      }
      if(published && !winner) {
        throw new Error("Select the Winner before publishing result for match "+matchKey+".");
      }
    }
    resultChanges.push({
      id:id||null,action:action,match_key:matchKey,sport:sport,
      team_a:teamA,score_a:String(row[7]||"").trim(),
      team_b:teamB,score_b:String(row[9]||"").trim(),
      winner_team:winner,result_text:String(row[11]||"").trim(),
      match_date:pplDateValue_(row[12]),published:published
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

  const bracketNotes=[];
  if(skippedBracketSports.includes("Shooting Ball")) {
    bracketNotes.push("Shooting Ball bracket left unchanged: assign Sequence 1–16 to all 16 teams. No BYEs or Group A/B are required.");
  }
  if(skippedBracketSports.includes("Volleyball-Girls")) {
    bracketNotes.push("Girls’ Volleyball bracket left unchanged. It will be prepared when at least 4 teams have been selected for the later tie.");
  }
  const bracketNote=bracketNotes.length ? "\\n\\n"+bracketNotes.join("\\n") : "";

  const allChanges=teamChanges.length+playerChanges.length+fixtureChanges.length+resultChanges.length+announcementChanges.length;
  if(!allChanges){
    ui.alert("No changes marked. Use UPDATE/DELETE for teams and players, or ADD/UPDATE/DELETE for fixtures, results and announcements."+bracketNote);
    return;
  }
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
  refreshPplData(true);
  ui.alert("Changes applied to the live portal.\nTeams: "+Number(result.teams_changed||0)+
    "\nPlayers: "+Number(result.players_changed||0)+"\nFixtures: "+Number(result.fixtures_changed||0)+
    "\nResults: "+Number(result.results_changed||0)+"\nAnnouncements: "+Number(result.announcements_changed||0)+bracketNote);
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
  pplEnsureGroundsSheet_();
  pplEnsureSportDataSheets_();
  pplEnsureTournamentSetupSheets_();
  pplEnsureEntryPaymentSheets_();
}

function pplEnsureSportDataSheets_() {
  const ss=SpreadsheetApp.getActive();
  const required=[
    {template:PPL_TEAM_SHEETS["Volleyball"],name:PPL_TEAM_SHEETS["Volleyball-Girls"],headers:PPL_TEAM_HEADERS},
    {template:PPL_PLAYER_SHEETS["Volleyball"],name:PPL_PLAYER_SHEETS["Volleyball-Girls"],headers:PPL_PLAYER_HEADERS}
  ];
  required.forEach(item=>{
    if(ss.getSheetByName(item.name)) return;
    const template=ss.getSheetByName(item.template);
    if(!template) throw new Error("Template sheet "+item.template+" is missing. Refresh the workbook structure before continuing.");
    const sh=template.copyTo(ss).setName(item.name);
    const filter=sh.getFilter();
    if(filter) filter.remove();
    sh.clearContents();
    sh.getRange(1,1,1,item.headers.length).setValues([item.headers]);
    sh.setFrozenRows(1);
    sh.getRange(1,1,1,item.headers.length)
      .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  });
  pplMoveSheetAfter_(PPL_TEAM_SHEETS["Volleyball-Girls"], PPL_TEAM_SHEETS["Shooting Ball"]);
  pplMoveSheetAfter_(PPL_PLAYER_SHEETS["Volleyball-Girls"], PPL_PLAYER_SHEETS["Shooting Ball"]);
}

function pplMoveSheetAfter_(sheetName, afterSheetName) {
  const ss=SpreadsheetApp.getActive();
  const sheet=ss.getSheetByName(sheetName);
  const anchor=ss.getSheetByName(afterSheetName);
  if(!sheet || !anchor || sheet.getSheetId()===anchor.getSheetId()) return;
  const sheetIndex=sheet.getIndex();
  const anchorIndex=anchor.getIndex();
  const targetIndex=anchorIndex+(sheetIndex<anchorIndex?0:1);
  ss.setActiveSheet(sheet);
  ss.moveActiveSheet(targetIndex);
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



function pplEnsureEntryPaymentSheets_() {
  const ss=SpreadsheetApp.getActive();
  [
    {name:"Entry Register",headers:PPL_ENTRY_HEADERS,widths:[220,150,250,160,190,170,110,130,120,140,150,120,240,150,140,180,260]},
    {name:"Entry Payments",headers:PPL_ENTRY_PAYMENT_HEADERS,widths:[220,220,250,150,110,180,140,220,180,260,120,180,300]}
  ].forEach(spec=>{
    let sh=ss.getSheetByName(spec.name);
    if(!sh) sh=ss.insertSheet(spec.name);
    if(sh.getLastRow()===0) sh.getRange(1,1,1,spec.headers.length).setValues([spec.headers]);
    sh.setFrozenRows(1);
    sh.getRange(1,1,1,spec.headers.length)
      .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
    sh.setRowHeight(1,36);
    spec.widths.forEach((width,index)=>sh.setColumnWidth(index+1,width));
  });
}

function pplReplaceReportData_(sheetName,headers,rows,widths) {
  const ss=SpreadsheetApp.getActive();
  const sh=ss.getSheetByName(sheetName)||ss.insertSheet(sheetName);
  const filter=sh.getFilter();
  if(filter) filter.remove();
  sh.clearContents();
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  if(rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  sh.setFrozenRows(1);
  sh.getRange(1,1,1,headers.length)
    .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
  sh.setRowHeight(1,36);
  (widths||[]).forEach((width,index)=>sh.setColumnWidth(index+1,width));
  if(rows.length) sh.getRange(1,1,rows.length+1,headers.length).createFilter();
  if(sheetName==="Entry Register") {
    sh.getRange("A2:A1000").setNumberFormat("@");
    sh.getRange("G2:I1000").setNumberFormat('"₹"#,##0.00');
    sh.getRange("O2:P1000").setNumberFormat("dd-mmm-yyyy hh:mm");
    sh.getRange("M2:M1000").setNumberFormat("@");
  } else if(sheetName==="Entry Payments") {
    sh.getRange("A2:B1000").setNumberFormat("@");
    sh.getRange("E2:E1000").setNumberFormat('"₹"#,##0.00');
    sh.getRange("H2:H1000").setNumberFormat("@");
    sh.getRange("I2:I1000").setNumberFormat("dd-mmm-yyyy hh:mm");
    sh.getRange("J2:J1000").setNumberFormat("@");
    sh.getRange("L2:L1000").setNumberFormat("dd-mmm-yyyy hh:mm");
  }
}

function pplReplaceData_(sheetName, headers, rows, allowAdd) {
  const sh = SpreadsheetApp.getActive().getSheetByName(sheetName);
  // A previously filtered or manually hidden Fixtures tab can make newly
  // downloaded portal records appear to be missing. Reset its display state
  // before replacing the full server snapshot.
  if(sheetName==="Fixtures") {
    const existingFilter=sh.getFilter();
    if(existingFilter) existingFilter.remove();
    sh.showRows(1,sh.getMaxRows());
  }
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
    if(rows.length) sh.getRange(1,1,rows.length+1,headers.length).createFilter();
    sh.getRange(2,16,bodyRows,1).insertCheckboxes();
    sh.getRange(2,19,bodyRows,1).insertCheckboxes();
    sh.getRange(2,11,bodyRows,1).setNumberFormat("dd-mmm-yyyy");
    sh.getRange(2,12,bodyRows,1).setNumberFormat("hh:mm");
    sh.getRange(2,3,bodyRows,1).setNumberFormat("@");
    sh.getRange(2,5,bodyRows,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B","C","D","Knockout","Final"],true).setAllowInvalid(false).build());
    sh.getRange(2,18,bodyRows,1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["A","B"],true).setAllowInvalid(false).build());
    [100,250,180,130,90,190,100,90,220,220,130,110,270,300,300,80,230,90,100].forEach((w,i)=>sh.setColumnWidth(i+1,w));
    pplApplyFixtureGroundValidations_(sh);
  }
  if(sheetName==="Results") {
    sh.getRange(2,15,bodyRows,1).insertCheckboxes();
    sh.getRange(2,13,bodyRows,1).setNumberFormat("dd-mmm-yyyy");
    sh.getRange(2,16,bodyRows,1).setNumberFormat("hh:mm");
    sh.getRange(2,3,bodyRows,1).setNumberFormat("@");
    [100,250,180,130,90,190,220,110,220,110,220,280,190,180,100,110].forEach((w,i)=>sh.setColumnWidth(i+1,w));
    pplApplyResultWinnerValidations_(sh);
  }
}


function pplNormalizeGroundSport_(value) {
  return String(value||"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
}

function pplNormalizeGroundName_(value) {
  return String(value||"").trim().toLowerCase().replace(/\s+/g," ");
}

function pplGroundChoicesForSport_(sport,directory=null) {
  const source=directory||pplGroundDirectory_();
  const sportKey=pplNormalizeGroundSport_(sport);
  if(!sportKey) return [];
  return [...new Set([...source.values()]
    .filter(item=>pplNormalizeGroundSport_(item.sport)===sportKey && item.englishName)
    .map(item=>String(item.englishName).trim())
    .filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}

function pplApplyFixtureGroundValidations_(sh,startRow=2,rowCount=null,clearInvalid=false) {
  if(!sh) return;
  const last=sh.getLastRow();
  const startRowNumber=Math.max(2,startRow||2);
  const count=rowCount==null?Math.max(0,last-startRowNumber+1):rowCount;
  if(!count) return;

  const directory=pplGroundDirectory_();
  const sports=sh.getRange(startRowNumber,4,count,1).getValues();
  for(let i=0;i<count;i++) {
    const sport=String(sports[i][0]||"").trim();
    const cell=sh.getRange(startRowNumber+i,13);
    const grounds=pplGroundChoicesForSport_(sport,directory);
    if(grounds.length) {
      cell.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(grounds,true)
          .setAllowInvalid(false)
          .setHelpText("Select a ground registered for " + sport + " only.")
          .build()
      );

      const current=String(cell.getValue()||"").trim();
      if(current) {
        const exact=grounds.find(name=>name===current);
        if(!exact) {
          const equivalent=grounds.find(name=>
            pplNormalizeGroundName_(name)===pplNormalizeGroundName_(current)
          );
          if(equivalent) {
            // Repair minor case/spacing differences to the canonical Grounds entry.
            cell.setValue(equivalent);
          } else if(clearInvalid) {
            cell.clearContent();
          }
        }
      }
    } else {
      cell.clearDataValidations();
      if(clearInvalid && String(cell.getValue()||"").trim()) cell.clearContent();
    }
  }
}
function pplRefreshFixtureGroundDropdowns() {
  const ss=SpreadsheetApp.getActive();
  const fixtures=ss.getSheetByName("Fixtures");
  if(!fixtures) {
    SpreadsheetApp.getUi().alert("Fixtures sheet was not found.");
    return;
  }
  pplEnsureGroundsSheet_();
  pplApplyFixtureGroundValidations_(fixtures,2,null,true);
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert(
    "Ground dropdowns refreshed. Each Fixtures row now offers only grounds assigned to its Sport."
  );
}

function onEdit(e) {
  if(!e || !e.range) return;
  const sh=e.range.getSheet();
  const sheetName=sh.getName();
  const firstRow=Math.max(2,e.range.getRow());
  const lastRow=e.range.getLastRow();
  const firstColumn=e.range.getColumn();
  const lastColumn=e.range.getLastColumn();

  if(sheetName==="Results" && lastRow>=2 &&
     ((firstColumn<=13 && lastColumn>=8) || (firstColumn<=15 && lastColumn>=15))) {
    for(let row=firstRow;row<=lastRow;row++) {
      const actionCell=sh.getRange(row,1);
      if(String(actionCell.getValue()||"").trim()) continue;
      const resultId=String(sh.getRange(row,2).getValue()||"").trim();
      actionCell.setValue(resultId ? "UPDATE" : "ADD");
    }
    return;
  }

  if(sheetName==="Fixtures" && lastRow>=2) {
    const sportWasEdited=firstColumn<=4 && lastColumn>=4;
    const fixtureFieldsWereEdited=
      (firstColumn<=13 && lastColumn>=4) ||
      (firstColumn<=19 && lastColumn>=16);

    if(fixtureFieldsWereEdited) {
      for(let row=firstRow;row<=lastRow;row++) {
        const actionCell=sh.getRange(row,1);
        if(String(actionCell.getValue()||"").trim()) continue;
        const rowValues=sh.getRange(row,2,1,18).getValues()[0];
        const fixtureId=String(rowValues[0]||"").trim();
        const hasFixtureData=rowValues.slice(1).some(value=>
          value!=="" && value!==null && value!==false
        );
        if(hasFixtureData) actionCell.setValue(fixtureId ? "UPDATE" : "ADD");
      }
    }

    if(sportWasEdited) {
      pplApplyFixtureGroundValidations_(sh,firstRow,lastRow-firstRow+1,true);
    }
    return;
  }

  if(sheetName==="Grounds" && lastRow>=2 && firstColumn<=6 && lastColumn>=1) {
    const fixtures=SpreadsheetApp.getActive().getSheetByName("Fixtures");
    if(fixtures) pplApplyFixtureGroundValidations_(fixtures);
  }
}

function pplUpdateDashboardFormulas_() {
  const sh=SpreadsheetApp.getActive().getSheetByName("Dashboard");
  if(!sh) return;
  const firstSportRow=4;
  const lastSportRow=firstSportRow+PPL_SPORTS.length-1;
  sh.getRange(firstSportRow,1,PPL_SPORTS.length,1).setValues(PPL_SPORTS.map(sport=>[sport]));
  PPL_SPORTS.forEach((sport,index)=>{
    const row=firstSportRow+index;
    const teamSheet="'"+PPL_TEAM_SHEETS[sport]+"'";
    const playerSheet="'"+PPL_PLAYER_SHEETS[sport]+"'";
    sh.getRange(row,2,1,7).setFormulas([[
      '=COUNTIF('+teamSheet+'!F2:F1000,"<>")',
      '=COUNTIF('+teamSheet+'!I2:I1000,"Confirmed")',
      '=COUNTIF('+teamSheet+'!I2:I1000,"Pending")',
      '=COUNTIF('+teamSheet+'!I2:I1000,"Rejected")',
      '=COUNTIF('+playerSheet+'!F2:F1000,"<>")',
      '=COUNTIFS(Fixtures!D2:D1000,"'+sport+'",Fixtures!P2:P1000,FALSE)',
      '=COUNTIF(Results!D2:D1000,"'+sport+'")'
    ]]);
  });
  const totalRow=lastSportRow+1;
  sh.getRange(totalRow,1).setValue("TOTAL");
  sh.getRange(totalRow,2,1,7).setFormulas([[
    '=SUM(B'+firstSportRow+':B'+lastSportRow+')',
    '=SUM(C'+firstSportRow+':C'+lastSportRow+')',
    '=SUM(D'+firstSportRow+':D'+lastSportRow+')',
    '=SUM(E'+firstSportRow+':E'+lastSportRow+')',
    '=SUM(F'+firstSportRow+':F'+lastSportRow+')',
    '=SUM(G'+firstSportRow+':G'+lastSportRow+')',
    '=SUM(H'+firstSportRow+':H'+lastSportRow+')'
  ]]);
  sh.getRange(totalRow,1,1,8).setBackground("#e8eef5").setFontWeight("bold");

  sh.getRange("A14:H14").merge();
  sh.getRange("A14").setValue("ENTRY FEE COLLECTIONS");
  sh.getRange("A14:H14").setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold");
  sh.getRange("A15:A19").setValues([
    ["Expected entry fees"],["Collected"],["Outstanding"],["Received by Roshan Vyas"],["Received by Sanjay Pushkarna"]
  ]);
  sh.getRange("B15:B19").setFormulas([
    ['=SUMIF(\'Entry Register\'!L2:L,"active",\'Entry Register\'!G2:G)'],
    ['=SUMIFS(\'Entry Payments\'!E2:E,\'Entry Payments\'!K2:K,"received")'],
    ['=SUMIF(\'Entry Register\'!L2:L,"active",\'Entry Register\'!I2:I)'],
    ['=SUMIFS(\'Entry Payments\'!E2:E,\'Entry Payments\'!F2:F,"Roshan Vyas",\'Entry Payments\'!K2:K,"received")'],
    ['=SUMIFS(\'Entry Payments\'!E2:E,\'Entry Payments\'!F2:F,"Sanjay Pushkarna",\'Entry Payments\'!K2:K,"received")']
  ]);
  sh.getRange("B15:B19").setNumberFormat('"₹"#,##0.00');
  sh.getRange("A15:B19").setFontWeight("bold");
  sh.getRange("A21:H22").merge();
  sh.getRange("A21").setValue("Entry Register and Entry Payments are read-only reports. Manage provisional entries and receipts in the portal Admin panel, then choose PPL Admin → Refresh from portal.");
  sh.getRange("A21:H22").setWrap(true);
}

function pplNewManualFixtureMatchKey_(sport) {
  const code=sport==="Cricket"?"CRI":sport==="Volleyball"?"VOL":sport==="Volleyball-Girls"?"VGL":sport==="Shooting Ball"?"SHO":"PPL";
  return code+"-MAN-"+Utilities.getUuid().replace(/-/g,"").toUpperCase();
}


function pplSetupSheetName_(sport) {
  return PPL_TOURNAMENT_SETUP_SHEETS[sport];
}


function pplEnsureTournamentSetupSheets_() {
  const ss=SpreadsheetApp.getActive();
  PPL_SPORTS.forEach(sport=>{
    const name=pplSetupSheetName_(sport);
    let sh=ss.getSheetByName(name);
    if(!sh) sh=ss.insertSheet(name);
    const headers=pplTournamentSetupHeaders_(sport);
    if(sh.getLastRow()===0) sh.getRange(1,1,1,headers.length).setValues([headers]);

    if(sport==="Cricket" || sport==="Volleyball") pplMigrateGroupTournamentSetupSheet_(sh);
    if(sport==="Volleyball-Girls") pplMigrateGirlsTournamentSetupSheet_(sh);
    if(sport==="Shooting Ball") pplMigrateShootingBallTournamentSetupSheet_(sh);
    const isSingleKnockout=pplIsSingleKnockoutSport_(sport);
    const isShootingBall=sport==="Shooting Ball";
    const maxSequence=pplKnockoutMaxTeams_(sport);

    sh.setFrozenRows(1);
    sh.getRange(1,1,1,headers.length)
      .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
    (isShootingBall ? [130,260,280,180] : isSingleKnockout ? [130,260,280,180,170] : [130,260,280,180,130,130])
      .forEach((width,index)=>sh.setColumnWidth(index+1,width));
    sh.getRange("A2:A1000").setNumberFormat("0");
    sh.getRange("A2:A1000").setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberBetween(1,isSingleKnockout?maxSequence:16).setAllowInvalid(false).build()
    );
    sh.getRange("B2:B1000").setNumberFormat("@");

    if(isShootingBall) {
      sh.getRange("A2:D1000").setBackground("#ffffff");
      sh.getRange("E2:G1000").clearContent().clearDataValidations();
    } else if(isSingleKnockout) {
      sh.getRange("E2:E1000").setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(["BYE"],false).setAllowInvalid(true).build()
      );
      sh.getRange("A2:E1000").setBackground("#ffffff");
      sh.getRange("F2:G1000").clearContent().clearDataValidations();
    } else {
      sh.getRange("E2:E1000").setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(["A","B","C","D"],true).setAllowInvalid(true).build()
      );
      sh.getRange("G1:G1000").clearContent().clearDataValidations();
      sh.getRange("A2:A1000").setBackground("#ffffff");
      sh.getRange("E2:E1000").setBackground("#ffffff");
      sh.getRange("F2:F1000").setBackground("#f1f5f9");
    }
    pplUpdateTournamentSetupDerived_(sport);
  });
  pplMoveSheetAfter_(PPL_TOURNAMENT_SETUP_SHEETS["Volleyball-Girls"], PPL_TOURNAMENT_SETUP_SHEETS["Shooting Ball"]);
}function pplMigrateGroupTournamentSetupSheet_(sh) {
  const headers=PPL_TOURNAMENT_SETUP_HEADERS;
  const lastColumn=Math.max(headers.length,sh.getLastColumn());
  const oldHeaders=sh.getRange(1,1,1,lastColumn).getValues()[0].map(value=>String(value||"").trim());
  const isCurrent=headers.every((header,index)=>oldHeaders[index]===header);
  if(isCurrent) {
    if(lastColumn>headers.length) {
      sh.getRange(1,headers.length+1,sh.getMaxRows(),lastColumn-headers.length)
        .clearContent().clearDataValidations();
    }
    return;
  }

  const sequenceIndex=0, idIndex=1, nameIndex=2, villageIndex=3, groupIndex=4;
  const oldRows=sh.getLastRow()>1
    ? sh.getRange(2,1,sh.getLastRow()-1,lastColumn).getValues()
    : [];
  const rows=oldRows.map(row=>[
    row[sequenceIndex]||"",row[idIndex]||"",row[nameIndex]||"",row[villageIndex]||"",
    row[groupIndex]||"",""
  ]);
  sh.clearContents();
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  if(rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  if(sh.getMaxColumns()>headers.length) {
    sh.getRange(1,headers.length+1,sh.getMaxRows(),sh.getMaxColumns()-headers.length)
      .clearContent().clearDataValidations();
  }
}

function pplMigrateSingleKnockoutTournamentSetupSheet_(sh,sport) {
  const headers=sport==="Shooting Ball"
    ? PPL_SHOOTING_KNOCKOUT_SETUP_HEADERS
    : PPL_KNOCKOUT_TOURNAMENT_SETUP_HEADERS;
  const lastRow=sh.getLastRow();
  const lastColumn=Math.max(headers.length,sh.getLastColumn());
  const oldHeaders=sh.getRange(1,1,1,lastColumn).getValues()[0].map(value=>String(value||"").trim());
  const byeIndex=oldHeaders.findIndex(value=>/^BYE/i.test(value));
  const isAlreadyKnockout=oldHeaders.length>=headers.length &&
    headers.every((header,index)=>oldHeaders[index]===header);

  if(isAlreadyKnockout) {
    if(sport==="Shooting Ball") sh.getRange("E2:G1000").clearContent().clearDataValidations();
    return;
  }

  const oldRows=lastRow>1 ? sh.getRange(2,1,lastRow-1,lastColumn).getValues() : [];
  const rows=oldRows.map(row=>sport==="Shooting Ball"
    ? [row[0]||"",row[1]||"",row[2]||"",row[3]||""]
    : [row[0]||"",row[1]||"",row[2]||"",row[3]||"",row[byeIndex>=0?byeIndex:6]||""]
  );
  sh.clearContents();
  sh.getRange(1,1,1,headers.length).setValues([headers]);
  if(rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  sh.getRange("E2:G1000").clearContent().clearDataValidations();
}

function pplMigrateGirlsTournamentSetupSheet_(sh) {
  return pplMigrateSingleKnockoutTournamentSetupSheet_(sh,"Volleyball-Girls");
}

function pplMigrateShootingBallTournamentSetupSheet_(sh) {
  return pplMigrateSingleKnockoutTournamentSetupSheet_(sh,"Shooting Ball");
}



function pplRefreshTournamentSetup_(teams) {
  const ss=SpreadsheetApp.getActive();
  PPL_SPORTS.forEach(sport=>{
    const sheetName=pplSetupSheetName_(sport);
    const sh=ss.getSheetByName(sheetName)||ss.insertSheet(sheetName);
    if(sport==="Cricket" || sport==="Volleyball") pplMigrateGroupTournamentSetupSheet_(sh);
    if(sport==="Volleyball-Girls") pplMigrateGirlsTournamentSetupSheet_(sh);
    if(sport==="Shooting Ball") pplMigrateShootingBallTournamentSetupSheet_(sh);

    const isSingleKnockout=pplIsSingleKnockoutSport_(sport);
    const isShootingBall=sport==="Shooting Ball";
    const maxSequence=pplKnockoutMaxTeams_(sport);
    const headers=pplTournamentSetupHeaders_(sport);
    const existing=new Map();
    if(sh.getLastRow()>1) {
      sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues().forEach(row=>{
        const id=String(row[1]||"").trim();
        if(!id) return;
        const rawSequence=row[0];
        const sequence=rawSequence!=="" && rawSequence!==null ? Number(rawSequence) : "";
        const byeIndex=isShootingBall?-1:(isSingleKnockout?4:-1);
        const rawBye=byeIndex<0?"":String(row[byeIndex]||"").trim().toUpperCase();
        existing.set(id,{
          group:isSingleKnockout?"":String(row[4]||"").trim(),
          sequence:Number.isInteger(sequence)&&sequence>0?sequence:"",
          bye:(rawBye==="BYE" || (byeIndex>=0 && row[byeIndex]===true)) ? "BYE" : ""
        });
      });
    }

    const confirmed=(teams||[]).filter(team=>team.sport===sport && team.status==="Confirmed");
    const rows=confirmed.map(team=>{
      const old=existing.get(String(team.id));
      const sequence=old ? old.sequence : "";
      const bye=old ? old.bye : "";
      if(isShootingBall) return [sequence,String(team.id),String(team.team_name||""),String(team.village||"")];
      if(isSingleKnockout) return [sequence,String(team.id),String(team.team_name||""),String(team.village||""),bye];
      const group=old && ["A","B","C","D"].includes(old.group) ? old.group : "";
      return [sequence,String(team.id),String(team.team_name||""),String(team.village||""),group,""];
    });

    sh.clearContents();
    sh.getRange(1,1,1,headers.length).setValues([headers]);
    if(rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
    sh.setFrozenRows(1);
    sh.getRange(1,1,1,headers.length)
      .setBackground("#10253f").setFontColor("#ffffff").setFontWeight("bold").setWrap(true);
    sh.setRowHeight(1,36);
    (isShootingBall ? [130,260,280,180] : isSingleKnockout ? [130,260,280,180,170] : [130,260,280,180,130,130])
      .forEach((width,index)=>sh.setColumnWidth(index+1,width));
    sh.getRange("A2:A1000").setNumberFormat("0");
    sh.getRange("A2:A1000").setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberBetween(1,isSingleKnockout?maxSequence:16).setAllowInvalid(false).build()
    );
    sh.getRange("B2:B1000").setNumberFormat("@");

    if(isShootingBall) {
      sh.getRange("A2:D1000").setBackground("#ffffff");
      sh.getRange("E2:G1000").clearContent().clearDataValidations();
    } else if(isSingleKnockout) {
      sh.getRange("E2:E1000").setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(["BYE"],false).setAllowInvalid(true).build()
      );
      sh.getRange("A2:E1000").setBackground("#ffffff");
      sh.getRange("F2:G1000").clearContent().clearDataValidations();
    } else {
      sh.getRange("E2:E1000").setDataValidation(
        SpreadsheetApp.newDataValidation().requireValueInList(["A","B","C","D"],true).setAllowInvalid(true).build()
      );
      sh.getRange("G1:G1000").clearContent().clearDataValidations();
      sh.getRange("A2:A1000").setBackground("#ffffff");
      sh.getRange("E2:E1000").setBackground("#ffffff");
      sh.getRange("F2:F1000").setBackground("#f1f5f9");
      sh.getRange("G1:G1000").clearContent().clearDataValidations();
    }
    pplUpdateTournamentSetupDerived_(sport);
  });
}function pplUpdateTournamentSetupDerived_(sport) {
  const sh=SpreadsheetApp.getActive().getSheetByName(pplSetupSheetName_(sport));
  if(!sh) return;
  if(pplIsSingleKnockoutSport_(sport)) {
    sh.getRange("F2:G1000").clearContent().clearDataValidations();
    return;
  }
  const rowCount=Math.max(1,sh.getMaxRows()-1);
  sh.getRange(2,6,rowCount,1).setFormulaR1C1(
    '=IF(AND(RC[-5]<>"",RC[-1]<>""),RC[-1]&RC[-5],"")'
  );
}

function pplTournamentCode_(sport) {
  return sport==="Cricket"?"CRI":sport==="Volleyball"?"VOL":sport==="Volleyball-Girls"?"VGL":"SHO";
}


function pplTournamentEntries_(sport) {
  const sh=SpreadsheetApp.getActive().getSheetByName(pplSetupSheetName_(sport));
  if(!sh || sh.getLastRow()<2) return pplIsSingleKnockoutSport_(sport)?{teams:[]}:{A:[],B:[],C:[],D:[]};
  if(sport==="Cricket" || sport==="Volleyball") pplMigrateGroupTournamentSetupSheet_(sh);

  if(pplIsSingleKnockoutSport_(sport)) {
    if(sport==="Volleyball-Girls") pplMigrateGirlsTournamentSetupSheet_(sh);
    if(sport==="Shooting Ball") pplMigrateShootingBallTournamentSetupSheet_(sh);
    const maxTeams=pplKnockoutMaxTeams_(sport);
    const entries=[];
    const setupHeaders=pplTournamentSetupHeaders_(sport);
    sh.getRange(2,1,sh.getLastRow()-1,setupHeaders.length).getValues().forEach((row,index)=>{
      const id=String(row[1]||"").trim();
      const name=String(row[2]||"").trim();
      const village=String(row[3]||"").trim();
      const rawSequence=row[0];
      const hasSequence=rawSequence!=="" && rawSequence!==null;
      const sequence=hasSequence?Number(rawSequence):NaN;
      const rawBye=sport==="Shooting Ball"?"":row[4];
      const isBye=rawBye===true || String(rawBye||"").trim().toUpperCase()==="BYE";
      if(!id) {
        if(hasSequence || isBye) throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": Team ID is missing.");
        return;
      }
      if(!hasSequence) {
        if(isBye) throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": enter Sequence before marking BYE.");
        return;
      }
      if(!Number.isInteger(sequence) || sequence<1 || sequence>maxTeams) {
        throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": Sequence must be a whole number from 1 to "+maxTeams+".");
      }
      if(!name) throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": team name is missing.");
      entries.push({id,name,village,sequence,isBye});
    });
    entries.sort((a,b)=>a.sequence-b.sequence);

    if(sport==="Volleyball-Girls") {
      if(entries.length>8) throw new Error("Volleyball-Girls supports a maximum of 8 teams.");
      if(entries.length<4) throw new Error("The Girls’ Volleyball knockout bracket requires at least 4 selected teams.");
    } else if(entries.length!==16) {
      throw new Error("Shooting Ball is a single 16-team knockout. Assign Sequence 1–16 to all 16 confirmed teams before applying changes.");
    }

    entries.forEach((team,index)=>{
      const expected=index+1;
      if(team.sequence!==expected) {
        throw new Error("Tournament Setup ("+sport+"): Sequence must be consecutive from 1. Enter "+expected+" for "+team.name+".");
      }
    });
    const bracketSize=2**Math.ceil(Math.log2(entries.length));
    const requiredByes=bracketSize-entries.length;
    const markedByes=entries.filter(team=>team.isBye).length;
    if(markedByes!==requiredByes) {
      throw new Error("Tournament Setup ("+sport+"): "+entries.length+" teams require exactly "+requiredByes+
        " manually marked BYE position(s); currently "+markedByes+" marked.");
    }
    return {teams:entries};
  }

  const groups={A:[],B:[],C:[],D:[]};
  sh.getRange(2,1,sh.getLastRow()-1,PPL_TOURNAMENT_SETUP_HEADERS.length).getValues().forEach((row,index)=>{
    const id=String(row[1]||"").trim();
    const name=String(row[2]||"").trim();
    const village=String(row[3]||"").trim();
    const group=String(row[4]||"").trim().toUpperCase();
    const rawSequence=row[0];
    const hasSequence=rawSequence!=="" && rawSequence!==null;
    const sequence=hasSequence?Number(rawSequence):NaN;
    if(!id) return;
    if(!group) {
      if(hasSequence) {
        throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": assign Group A/B/C/D before entering a bracket slot.");
      }
      return;
    }
    if(!["A","B","C","D"].includes(group)) {
      throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": Group must be A, B, C or D.");
    }
    if(!Number.isInteger(sequence) || sequence<1 || sequence>16) {
      throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": enter a whole-number bracket slot from 1 to 16 for Group "+group+". Leave unused slot numbers blank for BYE positions.");
    }
    if(!name) throw new Error("Tournament Setup ("+sport+"), row "+(index+2)+": the team name is missing.");
    groups[group].push({id,name,village,sequence});
  });

  ["A","B","C","D"].forEach(group=>{
    const entries=groups[group].slice().sort((a,b)=>a.sequence-b.sequence);
    const count=entries.length;
    if(count<2) {
      throw new Error("Tournament Setup ("+sport+"), Group "+group+": select at least two teams before applying the four-group bracket.");
    }
    // All four groups use a fixed 16-position draw, even when a group has only 8 teams.
    // This keeps the organiser-assigned slot numbers 1–16 intact; unused positions are BYEs.
    const bracketSize=16;
    const slots=new Map();
    entries.forEach(team=>{
      if(team.sequence>bracketSize) {
        throw new Error("Tournament Setup ("+sport+"), Group "+group+": "+count+" teams require a "+bracketSize+"-slot bracket. Use slot numbers 1–"+bracketSize+"; unused slots are BYEs.");
      }
      const existing=slots.get(team.sequence);
      if(existing) {
        throw new Error("Tournament Setup ("+sport+"), Group "+group+": bracket slot "+team.sequence+" is assigned to both "+existing.name+" and "+team.name+". Each slot can contain only one team.");
      }
      slots.set(team.sequence,team);
    });
    for(let slot=1;slot<=bracketSize;slot+=2) {
      if(!slots.has(slot) && !slots.has(slot+1)) {
        throw new Error("Tournament Setup ("+sport+"), Group "+group+": slots "+slot+" and "+(slot+1)+" are both empty. Every first-round match must include at least one team; move a team into one of these slots.");
      }
    }
    groups[group]=entries;
  });




  const assignedTeamGroups=new Map();
  ["A","B","C","D"].forEach(group=>{
    groups[group].forEach(team=>{
      const previous=assignedTeamGroups.get(team.id);
      if(previous) {
        throw new Error("Tournament Setup ("+sport+"): "+team.name+" is assigned to both Group "+previous+" and Group "+group+". A team can belong to only one group.");
      }
      assignedTeamGroups.set(team.id,group);
    });
  });
  return groups;
}

function pplBuildTournamentGroupFixtures_(sport,group,teams) {
  const code=pplTournamentCode_(sport);
  const fixtures=[];
  const prefix="BR-"+code+"-"+group+"-";
  const makeKey=(round,matchNo)=>
    prefix+"R"+String(round).padStart(2,"0")+"-M"+String(matchNo).padStart(2,"0");
  const add=(round,matchNo,roundName,teamA,teamB,isBye)=>{
    const matchKey=makeKey(round,matchNo);
    const fixture={
      action:"",id:null,match_key:matchKey,sport,group_name:group,round_name:roundName,
      round_order:round,match_number:matchNo,team_a:teamA||"",team_b:teamB||"",
      match_date:null,match_time:"",venue:"",is_bye:Boolean(isBye),
      next_match_key:"",next_slot:"",published:true
    };
    fixtures.push(fixture);
    return fixture;
  };

  const ordered=teams.slice().sort((a,b)=>a.sequence-b.sequence);
  const count=ordered.length;
  if(count<2) throw new Error("Tournament Setup ("+sport+"), Group "+group+": at least two teams are required.");

  const isGroupLeagueFormat=sport==="Cricket" || sport==="Volleyball";
  if(count===2) {
    const final=add(90,1,isGroupLeagueFormat?"Quarterfinal":"Group Final",ordered[0].name,ordered[1].name,false);
    return {fixtures,groupSemiKey:final.match_key,byeTeamIds:[]};
  }

  // All four groups use the same fixed 16-position opening bracket.
  const bracketSize=16;
  const byPosition=new Map(ordered.map(team=>[team.sequence,team]));
  const byeTeamIds=[];
  const openingRoundName=isGroupLeagueFormat
    ? "League Round 1"
    : bracketSize===16
      ? "Round of 16"
      : bracketSize===8
        ? "Quarter-final"
        : "Semi-final";

  let current=[];
  let matchNo=1;
  for(let position=1;position<=bracketSize;position+=2) {
    const left=byPosition.get(position)||null;
    const right=byPosition.get(position+1)||null;
    if(!left && !right) {
      throw new Error("Tournament Setup ("+sport+"), Group "+group+": slots "+position+" and "+(position+1)+" are both empty. Reassign the team positions.");
    }
    const isBye=!left || !right;
    if(isBye && left) byeTeamIds.push(left.id);
    if(isBye && right) byeTeamIds.push(right.id);
    const fixture=add(1,matchNo++,openingRoundName,left?left.name:"",right?right.name:"",isBye);
    current.push({match_key:fixture.match_key});
  }

  let round=1;
  let groupSemiKey="";
  while(current.length>1) {
    const isGroupFinal=current.length===2;
    const nextRound=round+1;
    const next=[];
    for(let index=0;index<current.length;index+=2) {
      const left=current[index],right=current[index+1];
      if(!right) throw new Error("Tournament Setup ("+sport+"), Group "+group+": bracket has an incomplete feeder match.");
      const matchNoNext=next.length+1;
      const roundName=isGroupFinal
        ? (isGroupLeagueFormat ? "Quarterfinal" : "Group Final")
        : current.length===8
          ? (isGroupLeagueFormat ? "League Round 2" : "Quarter-final")
          : current.length===4
            ? (isGroupLeagueFormat ? "Pre-quarterfinal" : "Semi-final")
            : current.length===16
              ? "Round of 16"
              : "Round "+nextRound;
      const roundOrder=isGroupFinal?90:nextRound;
      const sourceLeft=fixtures.find(item=>item.match_key===left.match_key);
      const sourceRight=fixtures.find(item=>item.match_key===right.match_key);
      // BYE winner is already known; place that team directly in its next-round slot.
      const nextTeamA=sourceLeft && sourceLeft.is_bye
        ? (sourceLeft.team_a || sourceLeft.team_b || "")
        : "Winner of "+left.match_key;
      const nextTeamB=sourceRight && sourceRight.is_bye
        ? (sourceRight.team_a || sourceRight.team_b || "")
        : "Winner of "+right.match_key;
      const nextMatch=add(roundOrder,matchNoNext,roundName,nextTeamA,nextTeamB,false);
      if(sourceLeft) { sourceLeft.next_match_key=nextMatch.match_key; sourceLeft.next_slot="A"; }
      if(sourceRight) { sourceRight.next_match_key=nextMatch.match_key; sourceRight.next_slot="B"; }
      next.push({match_key:nextMatch.match_key});
    }
    current=next;
    round=nextRound;
    if(isGroupFinal) groupSemiKey=current[0].match_key;
  }
  return {fixtures,groupSemiKey,byeTeamIds};
}



function pplBuildTournamentKnockoutFixtures_(sport,teams) {
  const ordered=(teams||[]).slice().sort((a,b)=>a.sequence-b.sequence);
  if(!ordered.length) return [];
  const isShootingBall=sport==="Shooting Ball";
  const minTeams=isShootingBall?16:4;
  const maxTeams=isShootingBall?16:8;
  if(ordered.length<minTeams) {
    throw new Error(isShootingBall
      ? "Shooting Ball requires all 16 teams for its single knockout bracket."
      : "The Girls’ Volleyball knockout bracket requires at least 4 selected teams.");
  }
  if(ordered.length>maxTeams) throw new Error(isShootingBall
    ? "Shooting Ball supports exactly 16 teams."
    : "Volleyball-Girls supports a maximum of 8 teams.");

  const bracketSize=2**Math.ceil(Math.log2(ordered.length));
  const roundNames=bracketSize===16
    ? ["Round of 16","Quarter-final","Semi-final","Final"]
    : bracketSize===8
      ? ["Quarter-final","Semi-final","Final"]
      : bracketSize===4
        ? ["Semi-final","Final"]
        : ["Final"];
  const roundStep=isShootingBall?10:1;
  const prefix="BR-"+pplTournamentCode_(sport)+"-KO-";
  const fixtures=[];
  const add=(round,matchNo,teamA,teamB,isBye)=>{
    const roundIndex=(round/roundStep)-1;
    const matchKey=prefix+"R"+String(round).padStart(2,"0")+"-M"+String(matchNo).padStart(2,"0");
    const fixture={
      action:"",id:null,match_key:matchKey,sport,group_name:"Knockout",
      round_name:roundNames[roundIndex]||("Round "+round),
      round_order:round,match_number:matchNo,
      team_a:teamA||"",team_b:teamB||"",
      match_date:null,match_time:"",venue:"",is_bye:Boolean(isBye),
      next_match_key:"",next_slot:"",published:true
    };
    fixtures.push(fixture);
    return fixture;
  };

  const byeTeams=ordered.filter(team=>team.isBye);
  const playingTeams=ordered.filter(team=>!team.isBye);
  const firstRoundSlots=[];
  byeTeams.forEach(team=>firstRoundSlots.push({order:team.sequence,teamA:team.name,teamB:"",isBye:true}));
  for(let index=0;index<playingTeams.length;index+=2) {
    const left=playingTeams[index],right=playingTeams[index+1];
    if(!right) throw new Error(sport+" opening round has an unmatched team. Check BYE positions.");
    firstRoundSlots.push({order:Math.min(left.sequence,right.sequence),teamA:left.name,teamB:right.name,isBye:false});
  }
  firstRoundSlots.sort((a,b)=>a.order-b.order);
  let current=[];
  firstRoundSlots.forEach((slot,index)=>{
    const match=add(roundStep,index+1,slot.teamA,slot.teamB,slot.isBye);
    current.push({match_key:match.match_key});
  });

  let round=roundStep;
  while(current.length>1) {
    const nextRound=round+roundStep;
    const next=[];
    for(let index=0;index<current.length;index+=2) {
      const left=current[index],right=current[index+1];
      if(!right) throw new Error(sport+" knockout round has an unmatched feeder match.");
      const nextMatch=add(nextRound,next.length+1,
        "Winner of "+left.match_key,"Winner of "+right.match_key,false);
      const sourceLeft=fixtures.find(item=>item.match_key===left.match_key);
      const sourceRight=fixtures.find(item=>item.match_key===right.match_key);
      if(sourceLeft) { sourceLeft.next_match_key=nextMatch.match_key; sourceLeft.next_slot="A"; }
      if(sourceRight) { sourceRight.next_match_key=nextMatch.match_key; sourceRight.next_slot="B"; }
      next.push({match_key:nextMatch.match_key});
    }
    current=next;
    round=nextRound;
  }
  return fixtures;
}

function pplBracketFixtureKey_(sport,group,round,matchNo) {
  const code=pplTournamentCode_(sport);
  const groupCode=group==="Final"?"FINAL":group;
  return "BR-"+code+"-"+groupCode+"-R"+String(round).padStart(2,"0")+"-M"+String(matchNo).padStart(2,"0");
}

function pplIsGeneratedBracketKey_(sport,key) {
  return String(key||"").startsWith("BR-"+pplTournamentCode_(sport)+"-");
}


function pplCountReadyKnockoutTeams_(sport) {
  const sh=SpreadsheetApp.getActive().getSheetByName(pplSetupSheetName_(sport));
  if(!sh || sh.getLastRow()<2) return 0;
  if(sport==="Volleyball-Girls") pplMigrateGirlsTournamentSetupSheet_(sh);
  if(sport==="Shooting Ball") pplMigrateShootingBallTournamentSetupSheet_(sh);
  const maxTeams=pplKnockoutMaxTeams_(sport);
  return sh.getRange(2,1,sh.getLastRow()-1,pplTournamentSetupHeaders_(sport).length)
    .getValues()
    .filter(row=>{
      const id=String(row[1]||"").trim();
      const name=String(row[2]||"").trim();
      const rawSequence=row[0];
      if(!id || !name || rawSequence==="" || rawSequence===null) return false;
      const sequence=Number(rawSequence);
      return Number.isInteger(sequence) && sequence>=1 && sequence<=maxTeams;
    }).length;
}

function pplSyncTournamentBracketsToFixtures_() {
  const ss=SpreadsheetApp.getActive();
  const fixtureSheet=ss.getSheetByName("Fixtures");
  const resultSheet=ss.getSheetByName("Results");
  if(!fixtureSheet) throw new Error("Fixtures tab is missing. Run Refresh from portal first.");

  const desired=[];
  const semiKeys={};
  const skippedBracketSports=new Set();
  PPL_SPORTS.forEach(sport=>{
    pplUpdateTournamentSetupDerived_(sport);
    if(pplIsSingleKnockoutSport_(sport)) {
      // Shooting Ball is a single 16-team bracket; Girls' Volleyball is deferred
      // until its later tie and at least four teams have a sequence.
      const requiredTeams=sport==="Shooting Ball"?16:4;
      const readyTeams=pplCountReadyKnockoutTeams_(sport);
      if(readyTeams<requiredTeams) {
        skippedBracketSports.add(sport);
        return;
      }
      const entries=pplTournamentEntries_(sport);
      desired.push(...pplBuildTournamentKnockoutFixtures_(sport,entries.teams));
      return;
    }

    const groups=pplTournamentEntries_(sport);
    const groupResults={};
    ["A","B","C","D"].forEach(group=>{
      const result=pplBuildTournamentGroupFixtures_(sport,group,groups[group]);
      groupResults[group]=result;
      desired.push(...result.fixtures);
    });

    const semi1Key=pplBracketFixtureKey_(sport,"Knockout",100,1);
    const semi2Key=pplBracketFixtureKey_(sport,"Knockout",100,2);
    const finalKey=pplBracketFixtureKey_(sport,"Final",110,1);
    const semi1={
      action:"",id:null,match_key:semi1Key,sport,group_name:"Knockout",round_name:"Semi-final",
      round_order:100,match_number:1,
      team_a:"Winner of "+groupResults.A.groupSemiKey,
      team_b:"Winner of "+groupResults.B.groupSemiKey,
      match_date:null,match_time:"",venue:"",is_bye:false,
      next_match_key:finalKey,next_slot:"A",published:true
    };
    const semi2={
      action:"",id:null,match_key:semi2Key,sport,group_name:"Knockout",round_name:"Semi-final",
      round_order:100,match_number:2,
      team_a:"Winner of "+groupResults.C.groupSemiKey,
      team_b:"Winner of "+groupResults.D.groupSemiKey,
      match_date:null,match_time:"",venue:"",is_bye:false,
      next_match_key:finalKey,next_slot:"B",published:true
    };
    const final={
      action:"",id:null,match_key:finalKey,sport,group_name:"Final",round_name:"Final",
      round_order:110,match_number:1,
      team_a:"Winner of "+semi1Key,
      team_b:"Winner of "+semi2Key,
      match_date:null,match_time:"",venue:"",is_bye:false,
      next_match_key:"",next_slot:"",published:true
    };
    desired.push(semi1,semi2,final);

    ["A","B","C","D"].forEach(group=>{
      const groupFinal=desired.find(item=>item.match_key===groupResults[group].groupSemiKey);
      if(!groupFinal) return;
      const advanceToAorB=(group==="A" || group==="B");
      groupFinal.next_match_key=advanceToAorB?semi1Key:semi2Key;
      groupFinal.next_slot=(group==="A" || group==="C")?"A":"B";
    });
  });

  const existingRows=pplRows_(fixtureSheet);
  const existingByKey=new Map();
  existingRows.forEach((row,index)=>{
    const key=String(row[2]||"").trim();
    const rowSport=String(row[3]||"").trim();
    // Do not reconcile or delete generated fixture rows for a deferred sport.
    if(key.startsWith("BR-") && !skippedBracketSports.has(rowSport)) {
      existingByKey.set(key,{row,rowNumber:index+2});
    }
  });
  const resultsByKey=new Set();
  if(resultSheet && resultSheet.getLastRow()>1) {
    pplRows_(resultSheet).forEach(row=>{
      const key=String(row[2]||"").trim();
      if(key) resultsByKey.add(key);
    });
  }
  const desiredKeys=new Set(desired.map(item=>item.match_key));
  const appendRows=[];

  desired.forEach(item=>{
    const existing=existingByKey.get(item.match_key);
    if(!existing) {
      appendRows.push([
        "ADD","",item.match_key,item.sport,item.group_name,item.round_name,item.round_order,item.match_number,
        item.team_a,item.team_b,"","","","","",item.is_bye,item.next_match_key,item.next_slot,true
      ]);
      return;
    }

    const row=existing.row;
    const id=String(row[1]||"").trim();
    let teamA=item.team_a,teamB=item.team_b;
    const isLaterRound=item.round_order>=90 || String(item.team_a).startsWith("Winner of ");
    if(isLaterRound && resultsByKey.has(item.match_key)) {
      teamA=String(row[8]||"").trim();
      teamB=String(row[9]||"").trim();
    } else if(isLaterRound) {
      const currentA=String(row[8]||"").trim();
      const currentB=String(row[9]||"").trim();
      if(currentA && !currentA.startsWith("Winner of ")) teamA=currentA;
      if(currentB && !currentB.startsWith("Winner of ")) teamB=currentB;
    }
    if(resultsByKey.has(item.match_key) &&
       (String(row[8]||"").trim()!==String(teamA||"").trim() ||
        String(row[9]||"").trim()!==String(teamB||"").trim())) {
      throw new Error("A result already exists for "+item.match_key+". The bracket participants are locked for that match.");
    }

    const oldGenerated=[
      String(row[3]||"").trim(),String(row[4]||"").trim(),String(row[5]||"").trim(),
      String(row[6]||"").trim(),String(row[7]||"").trim(),String(row[8]||"").trim(),
      String(row[9]||"").trim(),String(row[15]===true||String(row[15]).toUpperCase()==="TRUE"),
      String(row[16]||"").trim(),String(row[17]||"").trim()
    ];
    const nextGenerated=[
      item.sport,item.group_name,item.round_name,String(item.round_order),String(item.match_number),
      String(teamA||""),String(teamB||""),String(Boolean(item.is_bye)),
      item.next_match_key,item.next_slot
    ];
    const changed=oldGenerated.some((value,index)=>value!==nextGenerated[index]);
    const oldAction=String(row[0]||"").trim().toUpperCase();
    const action=oldAction==="ADD"?"ADD":
      (changed || oldAction==="DELETE" ? "UPDATE" : oldAction);
    const updated=[
      action,id,item.match_key,item.sport,item.group_name,item.round_name,item.round_order,item.match_number,
      teamA,teamB,row[10]||"",row[11]||"",row[12]||"",row[13]||"",row[14]||"",Boolean(item.is_bye),
      item.next_match_key,item.next_slot,
      row[18]===false || String(row[18]).toUpperCase()==="FALSE" ? false : true
    ];
    fixtureSheet.getRange(existing.rowNumber,1,1,PPL_FIXTURE_HEADERS.length).setValues([updated]);
  });

  existingByKey.forEach((existing,key)=>{
    if(desiredKeys.has(key)) return;
    if(resultsByKey.has(key)) throw new Error("A result already exists for "+key+". Remove or resolve that result before changing the bracket structure.");
    const row=existing.row;
    const id=String(row[1]||"").trim();
    if(id) {
      fixtureSheet.getRange(existing.rowNumber,1).setValue("DELETE");
    } else {
      fixtureSheet.getRange(existing.rowNumber,1,1,PPL_FIXTURE_HEADERS.length).clearContent();
    }
  });

  if(appendRows.length) {
    const start=fixtureSheet.getLastRow()+1;
    fixtureSheet.getRange(start,1,appendRows.length,PPL_FIXTURE_HEADERS.length).setValues(appendRows);
    fixtureSheet.getRange(start,1,appendRows.length,1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(["ADD","UPDATE","DELETE"],true).setAllowInvalid(false).build()
    );
    fixtureSheet.getRange(start,16,appendRows.length,1).insertCheckboxes();
    fixtureSheet.getRange(start,19,appendRows.length,1).insertCheckboxes();
    fixtureSheet.getRange(start,11,appendRows.length,1).setNumberFormat("dd-mmm-yyyy");
    fixtureSheet.getRange(start,12,appendRows.length,1).setNumberFormat("hh:mm");
    pplApplyFixtureGroundValidations_(fixtureSheet,start,appendRows.length);
  }
  return [...skippedBracketSports];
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
