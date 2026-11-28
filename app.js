// PPL 2026 frontend. Set the Supabase project URL and public anon key below after backend setup.
// Never put a Supabase service_role key in this file.
const SUPABASE_URL = "https://jqmelxowahsrrgsdlbgg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_R_SAmF6j2QxhHo5bvZo11Q_RIjRpVOm";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let supabaseClient = null;
let currentSession = null;
let isAdmin = false;
let publicTeams = [];
let publicPlayers = [];
let activePublicSport = "Cricket";

const backendReady = () =>
  SUPABASE_URL.startsWith("https://") &&
  SUPABASE_ANON_KEY !== "YOUR_SUPABASE_ANON_KEY" &&
  window.supabase?.createClient;

if (backendReady()) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function setView(viewId) {
  $$(".view").forEach((section) => section.classList.toggle("active", section.id === viewId));
  $$(".navbtn").forEach((button) => button.classList.toggle("active", button.dataset.view === viewId));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setBusy(button, busy, busyText = "Please wait…") {
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = busyText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function normalisePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return "+91" + digits;
  if (digits.length === 12 && digits.startsWith("91")) return "+" + digits;
  return "";
}

function showMessage(selector, message, isError = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
}

function minimumPlayersForSport(sport) {
  return ({ Cricket: 11, Volleyball: 6, "Shooting Ball": 7 })[sport] || 0;
}

function updateRosterMobileRequirements() {
  const registrationSport = $("#sport")?.value || "";
  const editSport = $("#captainEditForm")?.dataset.sport || "";
  document.querySelectorAll("#players .player-row, #captainEditPlayers .player-row").forEach((row) => {
    const input = row.querySelector(".pmobile, .edit-pmobile");
    if (!input) return;
    const isEdit = row.classList.contains("captain-edit-player-row");
    const sport = isEdit ? editSport : registrationSport;
    const required = sport === "Cricket";
    input.required = required;
    input.placeholder = required ? "Required for Cricket" : "Optional";
    if (input.parentElement.firstChild?.nodeType === Node.TEXT_NODE) {
      input.parentElement.firstChild.nodeValue = required ? "Mobile number (required)" : "Mobile (optional)";
    }
  });

  const registrationHelp = $("#rosterHelp");
  if (registrationHelp) {
    registrationHelp.textContent = registrationSport
      ? "Minimum " + minimumPlayersForSport(registrationSport) + " players. " +
        (registrationSport === "Cricket" ? "Every player must have a valid mobile number." : "Player mobile numbers are optional.")
      : "Minimums: Cricket 11, Volleyball 6 and Shooting Ball 7 players. Player mobile is mandatory for Cricket and optional for the other sports.";
  }
  const editHelp = $("#captainEditRosterHelp");
  if (editHelp) {
    editHelp.textContent = editSport
      ? "Minimum " + minimumPlayersForSport(editSport) + " players. " +
        (editSport === "Cricket" ? "Every player must have a valid mobile number." : "Player mobile numbers are optional.")
      : "Minimums: Cricket 11, Volleyball 6 and Shooting Ball 7 players. Cricket requires every player's mobile number.";
  }
}

document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-view]");
  if (!trigger) return;
  event.preventDefault();
  if (trigger.dataset.sport) {
    $("#sport").value = trigger.dataset.sport;
    updateRosterMobileRequirements();
  }
  setView(trigger.dataset.view);
});

$("#authBtn").addEventListener("click", () => setView("register"));
$("#addPlayer").addEventListener("click", () => addPlayerRow());

function addPlayerRow(player = {}) {
  const row = document.createElement("div");
  row.className = "player-row";
  const fields = [
    ["Player name", "name", "pname", true],
    ["Father's name", "father_name", "pfather", true],
    ["Village", "village", "pvillage", true],
    ["Mobile (optional)", "mobile", "pmobile", false]
  ];
  for (const [label, key, className, required] of fields) {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.className = className;
    input.value = player[key] || "";
    input.maxLength = key === "mobile" ? 16 : 100;
    if (required) input.required = true;
    if (key === "mobile") input.inputMode = "tel";
    wrapper.append(input);
    row.append(wrapper);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.title = "Remove player";
  remove.setAttribute("aria-label", "Remove player");
  remove.textContent = "×";
  remove.addEventListener("click", () => row.remove());
  row.append(remove);
  $("#players").append(row);
  updateRosterMobileRequirements();
}

function getPlayersFromForm() {
  return $$("#players .player-row").map((row) => ({
    name: row.querySelector(".pname").value.trim(),
    father_name: row.querySelector(".pfather").value.trim(),
    village: row.querySelector(".pvillage").value.trim(),
    mobile: row.querySelector(".pmobile").value.trim()
  }));
}

function addCaptainEditPlayerRow(player = {}) {
  const row = document.createElement("div");
  row.className = "player-row captain-edit-player-row";
  row.dataset.playerId = player.id || "";
  const fields = [
    ["Player name","name","edit-pname",true],
    ["Father's name","father_name","edit-pfather",true],
    ["Village","village","edit-pvillage",true],
    ["Mobile (optional)","mobile","edit-pmobile",false]
  ];
  for (const [label,key,className,required] of fields) {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.className = className;
    input.value = player[key] || "";
    input.maxLength = key === "mobile" ? 16 : 100;
    if (required) input.required = true;
    if (key === "mobile") input.inputMode = "tel";
    wrapper.append(input);
    row.append(wrapper);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.textContent = "×";
  remove.title = "Remove player";
  remove.setAttribute("aria-label","Remove player");
  remove.addEventListener("click",()=>row.remove());
  row.append(remove);
  $("#captainEditPlayers").append(row);
  updateRosterMobileRequirements();
}

async function loadCaptainEditTeam() {
  if (!supabaseClient) return;
  const button=$("#loadCaptainEdit");
  const registrationCode=$("#captainEditRef").value.trim().toUpperCase();
  const editCode=$("#captainEditCode").value.trim().toLowerCase();
  if (!registrationCode || !editCode) {
    showMessage("#captainEditLookupMsg","Enter both your registration reference and private edit code.",true);
    return;
  }
  setBusy(button,true,"Loading team…");
  showMessage("#captainEditLookupMsg","Checking your private edit code…");
  $("#captainEditForm").hidden=true;
  try {
    const {data,error}=await supabaseClient.rpc("ppl_captain_edit_load",{
      p_registration_code:registrationCode,
      p_edit_code:editCode
    });
    if(error) throw error;
    const result=typeof data==="string"?JSON.parse(data):data;
    const team=result.team;
    $("#captainEditSport").textContent=team.sport;
    $("#captainEditForm").dataset.sport=team.sport;
    $("#captainEditTeamName").value=team.team_name||"";
    $("#captainEditVillage").value=team.village||"";
    $("#captainEditCaptainName").value=team.captain_name||"";
    $("#captainEditPhone").value=team.captain_phone||"";
    $("#captainEditPlayers").replaceChildren();
    (result.players||[]).forEach(player=>addCaptainEditPlayerRow(player));
    if (!result.players?.length) addCaptainEditPlayerRow();
    updateRosterMobileRequirements();
    $("#captainEditForm").hidden=false;
    updateRosterMobileRequirements();
    showMessage("#captainEditLookupMsg","Team loaded. Current status: "+team.status+". Review your details and save your changes.");
  } catch(error) {
    showMessage("#captainEditLookupMsg",error.message||"Could not load this team.",true);
  } finally {
    setBusy(button,false);
  }
}

async function saveCaptainEdit(event) {
  event.preventDefault();
  if (!supabaseClient) return;
  const phone=normalisePhone($("#captainEditPhone").value);
  if (!phone) {
    showMessage("#captainEditLookupMsg","Enter a valid 10-digit Indian captain mobile number.",true);
    $("#captainEditPhone").focus();
    return;
  }
  const players=$$("#captainEditPlayers .captain-edit-player-row").map(row=>({
    id:row.dataset.playerId||null,
    name:row.querySelector(".edit-pname").value.trim(),
    father_name:row.querySelector(".edit-pfather").value.trim(),
    village:row.querySelector(".edit-pvillage").value.trim(),
    mobile:row.querySelector(".edit-pmobile").value.trim()
  }));
  const editSport=$("#captainEditForm").dataset.sport || "";
  const editMinimum=minimumPlayersForSport(editSport);
  if (players.length < editMinimum) {
    showMessage("#captainEditLookupMsg",editSport+" requires at least "+editMinimum+" players. Add more players before saving.",true);
    return;
  }
  if (!players.length || players.some(p=>!p.name||!p.father_name||!p.village)) {
    showMessage("#captainEditLookupMsg","Complete every player's name, father's name and village.",true);
    return;
  }
  if (editSport === "Cricket" && players.some(p=>!/^\d{10,15}$/.test(p.mobile.replace(/\D/g,"")))) {
    showMessage("#captainEditLookupMsg","Cricket requires a valid mobile number for every player (10 to 15 digits).",true);
    return;
  }
  const invalidEditMobile=players.find(p=>p.mobile && !/^\d{10,15}$/.test(p.mobile.replace(/\D/g,"")));
  if (invalidEditMobile) {
    showMessage("#captainEditLookupMsg","Enter a valid 10 to 15 digit mobile number for each player, or leave it blank for this sport.",true);
    return;
  }
  const mobiles=players.map(p=>p.mobile).filter(Boolean).map(p=>p.replace(/\D/g,""));
  if (new Set(mobiles).size!==mobiles.length) {
    showMessage("#captainEditLookupMsg","A player mobile number is repeated within this team. Please check the roster.",true);
    return;
  }
  const button=$("#captainEditForm").querySelector('[type="submit"]');
  setBusy(button,true,"Saving changes…");
  showMessage("#captainEditLookupMsg","Updating team and rechecking player duplicates…");
  try {
    const {data,error}=await supabaseClient.rpc("ppl_captain_edit_team",{
      p_registration_code:$("#captainEditRef").value.trim().toUpperCase(),
      p_edit_code:$("#captainEditCode").value.trim().toLowerCase(),
      p_team:{
        team_name:$("#captainEditTeamName").value.trim(),
        village:$("#captainEditVillage").value.trim(),
        captain_name:$("#captainEditCaptainName").value.trim(),
        captain_phone:phone
      },
      p_players:players
    });
    if(error) throw error;
    const result=typeof data==="string"?JSON.parse(data):data;
    const duplicateText=result.duplicate_review
      ? " Potential duplicate players have been flagged for organiser review."
      : "";
    showMessage("#captainEditLookupMsg",
      "Changes saved successfully. "+result.player_count+" players are now on the roster. Status: "+result.status+
      ". An organiser must review the updated team before it is confirmed."+duplicateText);
    await loadPublicData();
  } catch(error) {
    showMessage("#captainEditLookupMsg",error.message||"Team changes could not be saved.",true);
  } finally {
    setBusy(button,false);
  }
}

async function copyCaptainEditCode() {
  const code=$("#newEditCode").textContent;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    $("#copyEditCode").textContent="Copied";
  } catch(_) {
    const range=document.createRange();
    range.selectNodeContents($("#newEditCode"));
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    showMessage("#regMsg","Select and copy the highlighted private edit code. Save it securely.");
  }
}

async function adminLogin(event) {
  event.preventDefault();
  if (!supabaseClient) {
    showMessage("#adminLoginMsg", "Supabase is not configured yet.", true);
    return;
  }
  const button = $("#adminLoginForm").querySelector('[type="submit"]');
  setBusy(button, true, "Signing in…");
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: $("#adminEmail").value.trim(),
      password: $("#adminPassword").value
    });
    if (error) throw error;
    currentSession = data.session;
    await checkAdminAccess();
    if (!isAdmin) throw new Error("This account is not registered as a PPL administrator.");
    showMessage("#adminLoginMsg", "Organiser signed in.");
    setView("admin");
  } catch (error) {
    showMessage("#adminLoginMsg", error.message || "Organiser sign-in failed.", true);
  } finally {
    setBusy(button, false);
  }
}

async function checkAdminAccess() {
  isAdmin = false;
  const { data, error } = await supabaseClient.rpc("ppl_is_admin");
  if (error || data !== true) {
    removeAdminNav();
    return;
  }
  isAdmin = true;
  if (!document.querySelector('[data-view="admin"]')) {
    const button = document.createElement("button");
    button.className = "navbtn";
    button.dataset.view = "admin";
    button.textContent = "Admin";
    $("#nav").append(button);
  }
  await loadAdmin();
  await loadDuplicateQueue();
}

function removeAdminNav() {
  document.querySelector('[data-view="admin"]')?.remove();
  isAdmin = false;
}

async function submitTeam(event) {
  event.preventDefault();
  if (!supabaseClient) {
    showMessage("#regMsg", "Supabase is not connected yet. Registration is currently a preview.", true);
    return;
  }
  const captainPhone = normalisePhone($("#captainPhone").value);
  if (!captainPhone) {
    showMessage("#regMsg", "Enter a valid 10-digit Indian mobile number.", true);
    $("#captainPhone").focus();
    return;
  }
  const players = getPlayersFromForm();
  const sport = $("#sport").value;
  const minimumPlayers = minimumPlayersForSport(sport);
  if (players.length < minimumPlayers) {
    showMessage("#regMsg", sport + " requires at least " + minimumPlayers + " players. Add more players before submitting.", true);
    return;
  }
  if (players.some((player) => !player.name || !player.father_name || !player.village)) {
    showMessage("#regMsg", "Complete every player's name, father's name and village.", true);
    return;
  }
  if (sport === "Cricket" && players.some((p) => !/^\d{10,15}$/.test(p.mobile.replace(/\D/g, "")))) {
    showMessage("#regMsg", "Cricket requires a valid mobile number for every player (10 to 15 digits).", true);
    return;
  }
  const invalidPlayerMobile = players.find((p) => p.mobile && !/^\d{10,15}$/.test(p.mobile.replace(/\D/g, "")));
  if (invalidPlayerMobile) {
    showMessage("#regMsg", "Enter a valid 10 to 15 digit mobile number for each player, or leave it blank for this sport.", true);
    return;
  }
  const mobileNumbers = players.map((p) => p.mobile).filter(Boolean).map((p) => p.replace(/\D/g, ""));
  if (new Set(mobileNumbers).size !== mobileNumbers.length) {
    showMessage("#regMsg", "A mobile number is repeated within this team. Check the player entries.", true);
    return;
  }
  const team = {
    sport: sport,
    team_name: $("#teamName").value.trim(),
    village: $("#village").value.trim(),
    captain_name: $("#captainName").value.trim(),
    captain_phone: captainPhone,
    players
  };
  if (!team.sport || !team.team_name || !team.village || !team.captain_name) {
    showMessage("#regMsg", "Complete all team details before submission.", true);
    return;
  }
  const button = $("#teamForm").querySelector('[type="submit"]');
  setBusy(button, true, "Checking and submitting…");
  showMessage("#regMsg", "Checking player records across all three sports…");
  try {
    // Public registration: captain mobile is collected but is not ownership-verified.
    const { data, error } = await supabaseClient.rpc("ppl_submit_team", {
      p_sport: team.sport,
      p_team_name: team.team_name,
      p_village: team.village,
      p_captain_name: team.captain_name,
      p_captain_phone: team.captain_phone,
      p_players: team.players
    });
    if (error) throw error;
    const result = typeof data === "string" ? JSON.parse(data) : data;
    const code = result?.registration_code || result?.team_id || "submitted";
    const duplicateText = result?.duplicate_review
      ? " Potential duplicate player details have been flagged for organiser review."
      : " Your registration is awaiting organiser review.";
    showMessage("#regMsg", "Registration received. Reference: " + code + "." + duplicateText);
    if (result?.edit_code) {
      $("#editCodeReceipt").hidden = false;
      $("#newRegistrationCode").textContent = code;
      $("#newEditCode").textContent = result.edit_code;
      $("#captainEditRef").value = code;
      $("#captainEditCode").value = result.edit_code;
    } else {
      showMessage("#regMsg", "Registration received, but the private edit code was not returned. Please contact the organisers before relying on self-service editing.", true);
    }
    $("#teamForm").reset();
    $("#players").replaceChildren();
    addPlayerRow();
    await loadPublicData();
  } catch (error) {
    showMessage("#regMsg", error.message || "Registration could not be submitted. Please contact the organisers.", true);
  } finally {
    setBusy(button, false);
  }
}

async function loadPublicData() {
  if (!supabaseClient) return;
  try {
    const [teamResult, playerResult] = await Promise.all([
      supabaseClient.from("ppl_public_teams").select("*").order("created_at", { ascending: false }),
      supabaseClient.from("ppl_public_players").select("team_id,name,village").order("name")
    ]);
    if (teamResult.error) throw teamResult.error;
    if (playerResult.error) throw playerResult.error;
    publicTeams = teamResult.data || [];
    publicPlayers = playerResult.data || [];
    $("#statTeams").textContent = publicTeams.length;
    $("#statCricket").textContent = publicTeams.filter((t) => t.sport === "Cricket").length;
    $("#statVolley").textContent = publicTeams.filter((t) => t.sport === "Volleyball").length;
    $("#statShoot").textContent = publicTeams.filter((t) => t.sport === "Shooting Ball").length;
    $("#countCricket").textContent = publicTeams.filter((t) => t.sport === "Cricket").length;
    $("#countVolleyball").textContent = publicTeams.filter((t) => t.sport === "Volleyball").length;
    $("#countShootingBall").textContent = publicTeams.filter((t) => t.sport === "Shooting Ball").length;
    renderTeams();
  } catch (error) {
    $("#teamList").textContent = "Team and player directory is temporarily unavailable. Please try again later.";
    console.error("Public directory:", error);
  }

  const [announcements, fixtures, results] = await Promise.all([
    supabaseClient.from("ppl_announcements").select("title,body,created_at").eq("published", true).order("created_at", { ascending: false }),
    supabaseClient.from("ppl_fixtures").select("sport,round_name,team_a,team_b,match_date,venue").eq("published", true).order("match_date"),
    supabaseClient.from("ppl_results").select("sport,team_a,team_b,score_a,score_b,result_text,match_date").eq("published", true).order("match_date", { ascending: false })
  ]);
  $("#announcements").innerHTML = announcements.data?.length ? announcements.data.map((item) =>
    '<article class="teamcard"><div><strong>' + escapeHtml(item.title) + '</strong><p>' + escapeHtml(item.body) + '</p></div></article>'
  ).join("") : '<p class="muted">No published announcements yet.</p>';
  $("#fixtureList").innerHTML = fixtures.data?.length ? fixtures.data.map((item) =>
    '<article class="teamcard"><div><strong>' + escapeHtml(item.sport) + ' • ' + escapeHtml(item.round_name || "Match") +
    '</strong><p>' + escapeHtml(item.team_a || "TBD") + ' vs ' + escapeHtml(item.team_b || "TBD") +
    '</p><small>' + escapeHtml(item.match_date ? new Date(item.match_date).toLocaleString() : "Date to be announced") +
    ' • ' + escapeHtml(item.venue || "Venue to be announced") + '</small></div></article>'
  ).join("") : '<p class="muted">No published fixtures yet.</p>';
  $("#resultList").innerHTML = results.data?.length ? results.data.map((item) =>
    '<article class="teamcard"><div><strong>' + escapeHtml(item.sport) + '</strong><p>' +
    escapeHtml(item.team_a || "Team A") + ' ' + escapeHtml(item.score_a || "") + ' vs ' +
    escapeHtml(item.team_b || "Team B") + ' ' + escapeHtml(item.score_b || "") +
    '</p><small>' + escapeHtml(item.result_text || "") + '</small></div></article>'
  ).join("") : '<p class="muted">No published results yet.</p>';
}

function renderTeams() {
  $$("#publicSportTabs [data-public-sport]").forEach((button) => {
    const selected = button.dataset.publicSport === activePublicSport;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", selected ? "true" : "false");
  });
  const filtered = publicTeams.filter((team) => team.sport === activePublicSport);
  if (!filtered.length) {
    $("#teamList").innerHTML = '<div class="empty-directory"><strong>No confirmed ' + escapeHtml(activePublicSport) +
      ' teams yet.</strong><p class="muted">Confirmed team and player rosters will appear here.</p></div>';
    return;
  }
  $("#teamList").innerHTML = filtered.map((team) => {
    const roster = publicPlayers.filter((player) => player.team_id === team.id);
    const playerList = roster.length
      ? '<ol class="public-player-list">' + roster.map((player) =>
          '<li><span>' + escapeHtml(player.name) + '</span><small>' + escapeHtml(player.village || "") + '</small></li>'
        ).join("") + '</ol>'
      : '<p class="muted smalltext">Player list not added yet.</p>';
    return '<article class="public-team-card"><div class="public-team-heading"><div><h3>' + escapeHtml(team.team_name) +
      '</h3><p>' + escapeHtml(team.village) + ' • Captain: ' + escapeHtml(team.captain_name) +
      '</p></div><span class="tag confirmed">Confirmed</span></div><div class="public-roster"><div class="roster-title">Players <span>' +
      roster.length + '</span></div>' + playerList + '</div></article>';
  }).join("");
}

async function loadAdmin() {
  if (!supabaseClient || !isAdmin) return;
  const { data, error } = await supabaseClient.rpc("ppl_admin_registrations", {
    p_status: $("#adminStatus").value || null
  });
  if (error) {
    $("#adminList").textContent = error.message;
    return;
  }
  $("#adminList").innerHTML = (data || []).map((team) =>
    '<article class="admincard"><div><strong>' + escapeHtml(team.team_name) + ' • ' + escapeHtml(team.sport) +
    '</strong><p>' + escapeHtml(team.captain_name) + ' • ' + escapeHtml(team.captain_phone) + ' • ' +
    escapeHtml(team.village) + '</p><small>' + escapeHtml(team.player_count) + ' players' +
    (team.duplicate_review ? ' • ⚠ Duplicate review flagged' : '') + '</small></div><div><span class="tag ' +
    escapeHtml(String(team.status).toLowerCase()) + '">' + escapeHtml(team.status) + '</span><div>' +
    (team.status !== "Confirmed" ? '<button class="small outline" data-status="Confirmed" data-id="' + escapeHtml(team.id) + '">Confirm</button> ' : '') +
    (team.status !== "Rejected" ? '<button class="small outline" data-status="Rejected" data-id="' + escapeHtml(team.id) + '">Reject</button> ' : '') +
    '<button class="small danger-button" data-delete-team="' + escapeHtml(team.id) + '">Delete</button>' +
    '</div></div></article>'
  ).join("") || "<p>No registrations found for this filter.</p>";
}

async function loadDuplicateQueue() {
  if (!supabaseClient || !isAdmin) return;
  const { data, error } = await supabaseClient.rpc("ppl_admin_duplicate_flags", { p_team_id: null });
  if (error) {
    $("#duplicateQueue").textContent = error.message;
    return;
  }
  const pending = data || [];
  $("#duplicateQueue").innerHTML = pending.length ? pending.map((item) =>
    '<article class="duplicate"><strong>' + escapeHtml(item.submitted_name) + ' — submitted identity</strong>' +
    '<p>' + escapeHtml(item.submitted_father_name) + ' • ' + escapeHtml(item.submitted_village) +
    ' • ' + escapeHtml(item.submitted_mobile || "No mobile provided") + '</p>' +
    '<p><strong>Possible existing match:</strong> ' + escapeHtml(item.matched_name || "Unavailable") +
    ' — ' + escapeHtml(item.matched_father_name || "") + ' • ' + escapeHtml(item.matched_village || "") +
    ' • ' + escapeHtml(item.matched_mobile || "No mobile on record") + '</p>' +
    '<small>' + escapeHtml(item.sport) + ' • ' + escapeHtml(item.matched_team_name || "Previous team") +
    ' • ' + escapeHtml(item.reason) + ' • Team: ' + escapeHtml(item.team_name) + '</small><div class="queue-actions">' +
    '<button class="small outline" data-flag="' + escapeHtml(item.flag_id) + '" data-resolution="Cleared">Mark as different players</button> ' +
    '<button class="small outline" data-flag="' + escapeHtml(item.flag_id) + '" data-resolution="Confirmed Duplicate">Confirm duplicate</button>' +
    '</div></article>'
  ).join("") : "<p>No pending duplicate cases.</p>";
}

async function resolveDuplicateFlag(flagId, resolution) {
  const { error } = await supabaseClient.rpc("ppl_admin_resolve_duplicate", {
    p_flag_id: flagId,
    p_resolution: resolution
  });
  if (error) {
    alert(error.message);
    return;
  }
  await loadDuplicateQueue();
  await loadAdmin();
}

async function updateTeamStatus(teamId, status) {
  const { error } = await supabaseClient.rpc("ppl_admin_set_status", { p_team_id: teamId, p_status: status });
  if (error) {
    alert(error.message);
    return;
  }
  await loadAdmin();
  await loadPublicData();
}

async function deleteTeam(teamId) {
  if (!isAdmin) return;
  const confirmed = window.confirm("Permanently delete this team registration and its player entries? This cannot be undone.");
  if (!confirmed) return;
  const { error } = await supabaseClient.rpc("ppl_admin_sheet_apply", {
    p_team_changes: [{ id: teamId, action: "DELETE" }],
    p_player_changes: []
  });
  if (error) {
    alert("The team could not be deleted: " + error.message);
    return;
  }
  await loadAdmin();
  await loadDuplicateQueue();
  await loadPublicData();
  alert("Team registration and its linked player rows have been deleted.");
}

$("#adminLoginForm").addEventListener("submit", adminLogin);
$("#adminLogout").addEventListener("click", async () => { if (supabaseClient) await supabaseClient.auth.signOut(); setView("home"); });
$("#teamForm").addEventListener("reset", () => { setTimeout(() => { $("#players").replaceChildren(); addPlayerRow(); updateRosterMobileRequirements(); }, 0); });
$("#sport").addEventListener("change", updateRosterMobileRequirements);
$("#teamForm").addEventListener("submit", submitTeam);

$("#loadCaptainEdit").addEventListener("click",loadCaptainEditTeam);
$("#captainEditForm").addEventListener("submit",saveCaptainEdit);
$("#addCaptainEditPlayer").addEventListener("click",()=>addCaptainEditPlayerRow());
$("#copyEditCode").addEventListener("click",copyCaptainEditCode);
$("#publicSportTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-public-sport]");
  if (!button) return;
  activePublicSport = button.dataset.publicSport;
  renderTeams();
});
$("#adminStatus").addEventListener("change", loadAdmin);
$("#adminList").addEventListener("click", (event) => {
  const deleteButton = event.target.closest("[data-delete-team]");
  if (deleteButton && isAdmin) {
    deleteTeam(deleteButton.dataset.deleteTeam);
    return;
  }
  const button = event.target.closest("[data-status]");
  if (button && isAdmin) updateTeamStatus(button.dataset.id, button.dataset.status);
});
$("#duplicateQueue").addEventListener("click", (event) => {
  const button = event.target.closest("[data-flag]");
  if (button && isAdmin) resolveDuplicateFlag(button.dataset.flag, button.dataset.resolution);
});

if (!$("#players").children.length) addPlayerRow();

if (supabaseClient) {
  $("#setupNotice").hidden = true;
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentSession = session;
    if (session) {
      setTimeout(async () => {
        await checkAdminAccess();
        if (isAdmin) setView("admin");
      }, 0);
    } else {
      removeAdminNav();
    }
  });
  supabaseClient.auth.getSession().then(async ({ data }) => {
    currentSession = data.session;
    if (currentSession) await checkAdminAccess();
    loadPublicData();
  });
} else {
  $("#setupNotice").hidden = false;
  $("#teamList").innerHTML = "<p>Preview mode: connect Supabase to load confirmed teams and activate registration.</p>";
  console.info("PPL 2026 is running in preview mode. Supabase configuration is required for live use.");
}

$("#closeModal").addEventListener("click", () => { $("#modal").hidden = true; });
$("#submitAnyway").addEventListener("click", () => { $("#modal").hidden = true; });
