// PPL 2026 frontend. Set the Supabase project URL and public anon key below after backend setup.
// Never put a Supabase service_role key in this file.
const SUPABASE_URL = "YOUR_SUPABASE_URL";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";
// Public Telegram bot username only (without @). Never put the bot token here.
const TELEGRAM_BOT_USERNAME = "SET_YOUR_PPL_BOT_USERNAME";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let supabaseClient = null;
let currentSession = null;
let verifiedPhone = null;
let pendingTeam = null;
let isAdmin = false;
let pendingTelegramChallenge = null;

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
  const value = String(raw || "").trim();
  if (value.startsWith("+")) return value.replace(/[^+\d]/g, "");
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return "+91" + digits;
  if (digits.startsWith("91") && digits.length === 12) return "+" + digits;
  return "";
}

function showMessage(selector, message, isError = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
}

document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-view]");
  if (!trigger) return;
  event.preventDefault();
  if (trigger.dataset.sport) $("#sport").value = trigger.dataset.sport;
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
}

function getPlayersFromForm() {
  return $$(".player-row").map((row) => ({
    name: row.querySelector(".pname").value.trim(),
    father_name: row.querySelector(".pfather").value.trim(),
    village: row.querySelector(".pvillage").value.trim(),
    mobile: row.querySelector(".pmobile").value.trim()
  }));
}

async function sendOtp() {
  const button = $("#sendOtp");
  const phone = normalisePhone($("#phone").value);
  if (!supabaseClient) {
    showMessage("#authMsg", "Supabase is not connected yet. The portal is currently a preview.", true);
    return;
  }
  if (TELEGRAM_BOT_USERNAME === "SET_YOUR_PPL_BOT_USERNAME") {
    showMessage("#authMsg", "The PPL Telegram bot username has not been configured yet.", true);
    return;
  }
  if (!phone) {
    showMessage("#authMsg", "Enter a valid 10-digit Indian mobile number.", true);
    return;
  }
  setBusy(button, true, "Preparing secure verification…");
  try {
    if (!currentSession) {
      const { data, error } = await supabaseClient.auth.signInAnonymously();
      if (error) throw error;
      currentSession = data.session;
    }
    const { data, error } = await supabaseClient.rpc("ppl_create_telegram_challenge", { p_phone: phone });
    if (error) throw error;
    const challenge = typeof data === "string" ? JSON.parse(data) : data;
    if (!challenge?.token) throw new Error("A verification link could not be created. Please try again.");
    pendingTelegramChallenge = { phone, expiresAt: challenge.expires_at };
    $("#phone").value = phone;
    $("#telegramLink").href = "https://t.me/" + TELEGRAM_BOT_USERNAME + "?start=" + encodeURIComponent(challenge.token);
    $("#telegramStep").hidden = false;
    showMessage("#authMsg", "Your one-time verification link is ready. Open Telegram and share your own phone number.");
  } catch (error) {
    showMessage("#authMsg", error.message || "Unable to start Telegram verification.", true);
  } finally {
    setBusy(button, false);
  }
}

async function verifyTelegram() {
  const button = $("#checkTelegram");
  if (!supabaseClient || !currentSession) {
    showMessage("#authMsg", "Start mobile verification again.", true);
    return;
  }
  setBusy(button, true, "Checking Telegram…");
  try {
    const { data, error } = await supabaseClient.rpc("ppl_check_telegram_verification");
    if (error) throw error;
    const result = typeof data === "string" ? JSON.parse(data) : data;
    if (!result?.verified || !result?.phone) {
      showMessage("#authMsg", "Verification has not arrived yet. In Telegram, tap Start and then Share My Phone Number. Return here and check again.");
      return;
    }
    verifiedPhone = result.phone;
    showMessage("#authMsg", "Mobile number verified successfully.");
    await afterLogin();
  } catch (error) {
    showMessage("#authMsg", error.message || "Unable to check verification status.", true);
  } finally {
    setBusy(button, false);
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
    verifiedPhone = null;
    await afterLogin();
    if (!isAdmin) throw new Error("This account is not registered as a PPL administrator.");
  } catch (error) {
    showMessage("#adminLoginMsg", error.message || "Organiser sign-in failed.", true);
  } finally {
    setBusy(button, false);
  }
}

async function afterLogin() {
  if (!currentSession) return;
  await checkAdminAccess();
  if (isAdmin) {
    $("#authPanel").hidden = true;
    $("#regForm").hidden = true;
    $("#setupNotice").hidden = true;
    setView("admin");
    return;
  }
  if (!verifiedPhone) {
    try {
      const { data } = await supabaseClient.rpc("ppl_check_telegram_verification");
      const result = typeof data === "string" ? JSON.parse(data) : data;
      if (result?.verified) verifiedPhone = result.phone;
    } catch (_) { /* No verification yet. */ }
  }
  if (!verifiedPhone) return;
  $("#authPanel").hidden = true;
  $("#regForm").hidden = false;
  $("#setupNotice").hidden = true;
  $("#verifiedPhone").textContent = verifiedPhone;
  if (!$("#players").children.length) addPlayerRow();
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

async function logout() {
  // Keep an anonymous captain session so the verified phone remains linked
  // to the same auth user if the captain returns to register another sport.
  if (currentSession?.user?.is_anonymous) {
    setView("home");
    return;
  }
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentSession = null;
  verifiedPhone = null;
  $("#regForm").hidden = true;
  $("#authPanel").hidden = false;
  $("#setupNotice").hidden = !supabaseClient;
  $("#telegramStep").hidden = true;
  $("#phone").value = "";
  pendingTelegramChallenge = null;
  removeAdminNav();
  setView("home");
}

async function submitTeam(event) {
  event.preventDefault();
  if (!supabaseClient || !currentSession || !verifiedPhone) {
    showMessage("#regMsg", "Verify your captain mobile number before submitting.", true);
    return;
  }
  const players = getPlayersFromForm();
  if (!players.length || players.some((player) => !player.name || !player.father_name || !player.village)) {
    showMessage("#regMsg", "Add at least one player and complete each player's name, father's name and village.", true);
    return;
  }
  const mobileNumbers = players.map((p) => p.mobile).filter(Boolean).map((p) => p.replace(/\D/g, ""));
  if (new Set(mobileNumbers).size !== mobileNumbers.length) {
    showMessage("#regMsg", "A mobile number is repeated within this team. Check the player entries.", true);
    return;
  }
  pendingTeam = {
    sport: $("#sport").value,
    team_name: $("#teamName").value.trim(),
    village: $("#village").value.trim(),
    captain_name: $("#captainName").value.trim(),
    players
  };
  if (!pendingTeam.sport || !pendingTeam.team_name || !pendingTeam.village || !pendingTeam.captain_name) {
    showMessage("#regMsg", "Complete all team details before submission.", true);
    return;
  }
  const button = $("#teamForm").querySelector('[type="submit"]');
  setBusy(button, true, "Checking and submitting…");
  showMessage("#regMsg", "Securely checking player records across all sports…");
  try {
    // Duplicate screening runs inside the database transaction. Detailed matches are not disclosed to captains.
    const { data, error } = await supabaseClient.rpc("ppl_submit_team", {
      p_sport: pendingTeam.sport,
      p_team_name: pendingTeam.team_name,
      p_village: pendingTeam.village,
      p_captain_name: pendingTeam.captain_name,
      p_players: pendingTeam.players
    });
    if (error) throw error;
    const result = typeof data === "string" ? JSON.parse(data) : data;
    const code = result?.registration_code || result?.team_id || "submitted";
    const duplicateText = result?.duplicate_review
      ? " Potential duplicate details have been flagged for organiser review."
      : " Your details have been submitted for organiser verification.";
    showMessage("#regMsg", "Registration received. ID: " + code + "." + duplicateText);
    $("#teamForm").reset();
    $("#players").replaceChildren();
    addPlayerRow();
    pendingTeam = null;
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
    const { data: teams, error } = await supabaseClient.from("ppl_public_teams").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    const safeTeams = teams || [];
    $("#statTeams").textContent = safeTeams.length;
    $("#statCricket").textContent = safeTeams.filter((t) => t.sport === "Cricket").length;
    $("#statVolley").textContent = safeTeams.filter((t) => t.sport === "Volleyball").length;
    $("#statShoot").textContent = safeTeams.filter((t) => t.sport === "Shooting Ball").length;
    renderTeams(safeTeams);
  } catch (error) {
    $("#teamList").textContent = "Team directory is temporarily unavailable.";
    console.error("Public teams:", error);
  }

  const [announcements, fixtures, results] = await Promise.all([
    supabaseClient.from("ppl_announcements").select("title,body,created_at").eq("published", true).order("created_at", { ascending: false }),
    supabaseClient.from("ppl_fixtures").select("sport,round_name,team_a,team_b,match_date,venue").eq("published", true).order("match_date"),
    supabaseClient.from("ppl_results").select("sport,team_a,team_b,score_a,score_b,result_text,match_date").eq("published", true).order("match_date", { ascending: false })
  ]);
  if (announcements.data?.length) {
    $("#announcements").innerHTML = announcements.data.map((item) =>
      '<article class="teamcard"><div><strong>' + escapeHtml(item.title) + '</strong><p>' + escapeHtml(item.body) + '</p></div></article>'
    ).join("");
  }
  if (fixtures.data?.length) {
    $("#fixtureList").innerHTML = fixtures.data.map((item) =>
      '<article class="teamcard"><div><strong>' + escapeHtml(item.sport) + ' • ' + escapeHtml(item.round_name || "Match") +
      '</strong><p>' + escapeHtml(item.team_a || "TBD") + ' vs ' + escapeHtml(item.team_b || "TBD") +
      '</p><small>' + escapeHtml(item.match_date ? new Date(item.match_date).toLocaleString() : "Date to be announced") +
      ' • ' + escapeHtml(item.venue || "Venue to be announced") + '</small></div></article>'
    ).join("");
  }
  if (results.data?.length) {
    $("#resultList").innerHTML = results.data.map((item) =>
      '<article class="teamcard"><div><strong>' + escapeHtml(item.sport) + '</strong><p>' +
      escapeHtml(item.team_a || "Team A") + ' ' + escapeHtml(item.score_a || "") + ' vs ' +
      escapeHtml(item.team_b || "Team B") + ' ' + escapeHtml(item.score_b || "") +
      '</p><small>' + escapeHtml(item.result_text || "") + '</small></div></article>'
    ).join("");
  }
}

function renderTeams(teams) {
  const query = ($("#teamSearch").value || "").toLowerCase();
  const sport = $("#teamFilter").value;
  const filtered = teams.filter((team) =>
    (!sport || team.sport === sport) &&
    (!query || [team.team_name, team.captain_name, team.village, team.sport].join(" ").toLowerCase().includes(query))
  );
  $("#teamList").innerHTML = filtered.length ? filtered.map((team) =>
    '<article class="teamcard"><div><h3>' + escapeHtml(team.team_name) + '</h3><p class="muted">' +
    escapeHtml(team.sport) + ' • ' + escapeHtml(team.village) + ' • ' + escapeHtml(team.captain_name) +
    '</p></div><span class="tag confirmed">Confirmed</span></article>'
  ).join("") : "<p>No confirmed teams match your search.</p>";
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
    (team.status !== "Rejected" ? '<button class="small outline" data-status="Rejected" data-id="' + escapeHtml(team.id) + '">Reject</button>' : '') +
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

$("#sendOtp").addEventListener("click", sendOtp);
$("#checkTelegram").addEventListener("click", verifyTelegram);
$("#adminLoginForm").addEventListener("submit", adminLogin);
$("#logout").addEventListener("click", logout);
$("#teamForm").addEventListener("submit", submitTeam);
$("#teamSearch").addEventListener("input", () => {
  if (supabaseClient) loadPublicData();
});
$("#teamFilter").addEventListener("change", () => {
  if (supabaseClient) loadPublicData();
});
$("#adminStatus").addEventListener("change", loadAdmin);
$("#adminList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-status]");
  if (button && isAdmin) updateTeamStatus(button.dataset.id, button.dataset.status);
});
$("#duplicateQueue").addEventListener("click", (event) => {
  const button = event.target.closest("[data-flag]");
  if (button && isAdmin) resolveDuplicateFlag(button.dataset.flag, button.dataset.resolution);
});

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentSession = session;
    verifiedPhone = null;
    if (session) {
      // Defer Supabase RPC work out of the auth callback.
      setTimeout(() => afterLogin(), 0);
    } else {
      $("#authPanel").hidden = false;
      $("#regForm").hidden = true;
      $("#setupNotice").hidden = false;
      removeAdminNav();
    }
  });
  supabaseClient.auth.getSession().then(({ data }) => {
    currentSession = data.session;
    if (currentSession) afterLogin();
    loadPublicData();
  });
} else {
  $("#setupNotice").hidden = false;
  $("#teamList").innerHTML = "<p>Preview mode: connect Supabase to load confirmed teams and activate registration.</p>";
  console.info("PPL 2026 is running in preview mode. Supabase configuration is required for live use.");
}

$("#closeModal").addEventListener("click", () => { $("#modal").hidden = true; });
$("#submitAnyway").addEventListener("click", () => { $("#modal").hidden = true; });
