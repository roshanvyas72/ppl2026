// PPL 2026 frontend. Set the Supabase project URL and public anon key below after backend setup.
// Never put a Supabase service_role key in this file.
const SUPABASE_URL = "https://jqmelxowahsrrgsdlbgg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_R_SAmF6j2QxhHo5bvZo11Q_RIjRpVOm";
// Keep the same Supabase browser session key across refreshes and PWA launches.
const SUPABASE_AUTH_STORAGE_KEY = "sb-jqmelxowahsrrgsdlbgg-auth-token";

// Firebase Web Push configuration. Replace these public placeholders with the
// Firebase Web App config and Web Push certificate key from Firebase Console.
// Never place a Firebase service-account private key in this file.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB8tYgJA187zzIz91FEQroNfk9nOHy0XZY",
  authDomain: "ppl-2026-notifications.firebaseapp.com",
  projectId: "ppl-2026-notifications",
  storageBucket: "ppl-2026-notifications.firebasestorage.app",
  messagingSenderId: "556904175072",
  appId: "1:556904175072:web:c7f818eb1873b0e4328785"
};
const FIREBASE_VAPID_KEY = "BA4ZbEbn1jhKZvc6PkAp6UMFdiJcVOakXB5VDwQb4xjDJX6SkydtEOzgV6eoz5El4zXCHH29IIyBEtuhTKCMcyk";
const PPL_VERIFICATION_WHATSAPP = "918947075154";
const GIRLS_VOLLEY_ANNOUNCEMENT_TITLE = "बालिका वॉलीबॉल टीमों के लिए निःशुल्क पंजीकरण";
const GIRLS_VOLLEY_ANNOUNCEMENT_BODY = "PPL-16 में इस वर्ष बालिका वॉलीबॉल टीमों की एंट्री आमंत्रित है। बालिका टीमों के लिए पंजीकरण पूर्णतः निःशुल्क रहेगा। समाज के सभी परिवारों से अनुरोध है कि बेटियों को खेलों में भाग लेने के लिए प्रोत्साहित करें। आयोजक: पुष्करणा समाज – मेहरों का गुड़ा।";
const GIRLS_VOLLEY_BANNER_DURATION_MS = 48 * 60 * 60 * 1000;
let girlsVolleyBannerExpiryTimer = null;
let publicAnnouncements = [];
let pplPushSdkPromise = null;
let pplPushForegroundListenerAttached = false;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let supabaseClient = null;
let currentSession = null;
let isAdmin = false;
let publicTeams = [];
let publicPlayers = [];
let publicFixtures = [];
let publicResults = [];
let activePublicSport = "Cricket";
let activeFixtureSport = "Cricket";
let activeResultSport = "Cricket";
let activeDirectoryView = "players";
let expandAllPlayerGroups = false;
let adminDirectoryTeams = [];
let adminPendingTeamChanges = [];
let adminPendingDuplicateFlags = [];
let adminPendingChangesRefreshTimer = null;
let adminPendingChangesRefreshInFlight = false;
let adminDirectoryPlayers = [];
let adminAnnouncements = [];
let adminProvisionalEntries = [];
let adminEntryPayments = [];
let adminEntryRisks = [];
let adminEntrySummary = {};
let adminDuplicateScanMatches = [];
let adminDuplicateScanRecordCount = 0;
let adminDuplicateMeetingRegister = null;
let adminParganaVillageRows = [];
let adminParganaObjections = [];
let adminParganaPlayerReviews = [];
let adminParganaObjectionRegister = null;
let adminParganaObjectionActiveFilter = "all";

let directoryTextTranslations = new Map();
let scheduleTextTranslations = new Map();
let adminTranslations = [];
let adminTranslationBySource = new Map();
let activeAdminTab = "management";
let adminSessionRestorePromise = null;
let registrationCutoffTimer = null;
const REGISTRATION_CUTOFF_UTC_MS = Date.UTC(2026, 11, 15, 18, 30, 0);
let activeAdminQuickFilter = "all";
let activeTranslationCategory = "team";
let directoryTranslationRequestId = 0;
let directoryTranslationCreditsExhausted = false;
let adminTranslationsRequestId = 0;
const directoryTranslationInFlight = new Map();

const backendReady = () =>
  SUPABASE_URL.startsWith("https://") &&
  SUPABASE_ANON_KEY !== "YOUR_SUPABASE_ANON_KEY" &&
  window.supabase?.createClient;

if (backendReady()) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.localStorage, storageKey: SUPABASE_AUTH_STORAGE_KEY }
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function setView(viewId) {
  if ((viewId === "admin" || viewId === "adminNotifications") && !isAdmin) return;
  $$(".view").forEach((section) => section.classList.toggle("active", section.id === viewId));
  $$(".navbtn").forEach((button) => button.classList.toggle("active", button.dataset.view === viewId));
  if (viewId === "teams") setDirectoryView("players");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function registrationClosedMessage() {
  return currentLanguage === "hi"
    ? "टीम रजिस्ट्रेशन की अंतिम तिथि 15 दिसंबर 2026 रात 11:59 बजे (IST) थी। अब सभी खेलों में नई टीम एंट्री और कप्तान द्वारा टीम एडिट बंद हैं। आगे की एंट्री या बदलाव केवल आयोजक/Admin कर सकते हैं।"
    : "The team registration deadline was 15 December 2026 at 11:59 PM IST. All public team registrations and captain edits are now closed. Only an organiser/admin can add or update teams.";
}

function isRegistrationClosedForPublic() {
  return Date.now() >= REGISTRATION_CUTOFF_UTC_MS && !isAdmin;
}

function registrationClosedButtonLabel() {
  return currentLanguage === "hi" ? "रजिस्ट्रेशन बंद" : "Registration closed";
}

function captureRegistrationOpenLabels() {
  document.querySelectorAll('[data-view="register"]').forEach((control) => {
    control.dataset.registrationOpenLabel = control.textContent.trim();
  });
}

function updateRegistrationWindowUI() {
  if (registrationCutoffTimer) {
    window.clearTimeout(registrationCutoffTimer);
    registrationCutoffTimer = null;
  }

  const deadlineReached = Date.now() >= REGISTRATION_CUTOFF_UTC_MS;
  const closed = deadlineReached && !isAdmin;
  const notice = $("#registrationClosedNotice");
  if (notice) {
    notice.hidden = !closed;
    notice.textContent = closed ? registrationClosedMessage() : "";
  }

  const teamForm = $("#teamForm");
  if (teamForm) teamForm.hidden = closed;

  const editReceipt = $("#editCodeReceipt");
  if (editReceipt && closed) editReceipt.hidden = true;

  const captainEdit = document.querySelector("#register details.captain-edit");
  if (captainEdit) captainEdit.hidden = closed;

  document.querySelectorAll('[data-view="register"]').forEach((control) => {
    if (!control.dataset.registrationOpenLabel) {
      control.dataset.registrationOpenLabel = control.textContent.trim();
    }
    control.disabled = closed;
    control.textContent = closed
      ? registrationClosedButtonLabel()
      : control.dataset.registrationOpenLabel;
    control.classList.toggle("registration-window-closed", closed);
    control.setAttribute("aria-disabled", closed ? "true" : "false");
    if (closed) control.setAttribute("title", registrationClosedButtonLabel());
    else control.removeAttribute("title");
  });

  if (!deadlineReached) {
    registrationCutoffTimer = window.setTimeout(
      updateRegistrationWindowUI,
      Math.max(0, REGISTRATION_CUTOFF_UTC_MS - Date.now() + 50)
    );
  }
}

async function invokePplPublicAction(action, payload = {}) {
  const { data, error } = await supabaseClient.functions.invoke("ppl-public-actions", {
    body: { action, ...payload }
  });
  if (error) {
    let message = data?.error || "";
    const response = error.context;
    if (!message && response && typeof response.clone === "function") {
      try {
        const detail = await response.clone().json();
        message = detail?.error || detail?.message || "";
      } catch (_) {}
    }
    throw new Error(message || error.message || t("loadFailed"));
  }
  if (data?.error) throw new Error(String(data.error));
  return data;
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

function rawMobileDigits(raw) {
  return String(raw || "").replace(/\D/g, "");
}

function canonicalMobile(raw) {
  const digits = rawMobileDigits(raw);
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

function isPlaceholderMobile(raw) {
  const digits = canonicalMobile(raw);
  return Boolean(digits) && (
    /^(\d)\1+$/.test(digits) ||
    ["0123456789", "1234567890"].includes(digits)
  );
}

function isValidPlayerMobile(raw) {
  const digits = rawMobileDigits(raw);
  if (!digits) return true;
  if (digits.length < 10 || digits.length > 15 || isPlaceholderMobile(digits)) return false;
  const canonical = canonicalMobile(digits);
  if (canonical.length === 10 && !/^[6-9]\d{9}$/.test(canonical)) return false;
  if (digits.length === 12 && digits.startsWith("91") && !/^[6-9]\d{9}$/.test(canonical)) return false;
  return !digits.startsWith("0");
}

function normalisePhone(raw) {
  const digits = rawMobileDigits(raw);
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits) && !isPlaceholderMobile(digits)) {
    return "+91" + digits;
  }
  if (digits.length === 12 && digits.startsWith("91") &&
      /^[6-9]\d{9}$/.test(digits.slice(2)) && !isPlaceholderMobile(digits)) {
    return "+" + digits;
  }
  return "";
}

function isValidFatherName(value) {
  const name = String(value ?? "").trim();
  if (name.length < 2 || name.length > 100 || !/[A-Za-zऀ-ॿ]/u.test(name)) return false;
  const compact = name.toLocaleLowerCase("en-IN").replace(/[^A-Za-zऀ-ॿ0-9]/gu, "");
  const placeholders = new Set([
    "na","unknown","none","nil","notapplicable","notavailable",
    "notknown","notgiven","notprovided","notdisclosed","undisclosed"
  ]);
  return !placeholders.has(compact);
}

function findRosterMobileIssue(players, captainPhone, captainName) {
  const entries = [
    { name: captainName || t("captain"), mobile: captainPhone },
    ...players.map((player) => ({ name: player.name || t("anotherPlayer"), mobile: player.mobile }))
  ];
  const seen = new Map();
  for (const entry of entries) {
    const digits = canonicalMobile(entry.mobile);
    if (!digits) continue;
    if (!isValidPlayerMobile(entry.mobile)) return { type: "invalid", name: entry.name };
    if (seen.has(digits)) return { type: "duplicate", first: seen.get(digits), second: entry.name };
    seen.set(digits, entry.name);
  }
  return null;
}

function rosterMobileIssueText(issue) {
  if (!issue) return "";
  return issue.type === "duplicate"
    ? t("duplicateMobileMessage", { first: issue.first, second: issue.second })
    : t("invalidMobileForPerson", { name: issue.name });
}

function refreshMobileFeedback(rowsSelector, mobileSelector, nameSelector, captainPhoneSelector, captainNameSelector) {
  const rows = $$(rowsSelector);
  const captainDigits = canonicalMobile($(captainPhoneSelector)?.value || "");
  const captainName = $(captainNameSelector)?.value.trim() || t("captain");
  rows.forEach((row) => {
    const input = row.querySelector(mobileSelector);
    const feedback = row.querySelector(".mobile-feedback");
    if (!input || !feedback) return;
    const digits = canonicalMobile(input.value);
    let message = "";
    if (digits && rawMobileDigits(input.value).length >= 10 && !isValidPlayerMobile(input.value)) {
      message = t("invalidPlayerMobile");
    } else if (digits && captainDigits && digits === captainDigits) {
      message = t("mobileAlreadyCaptain", { name: captainName });
    } else if (digits) {
      const other = rows.find((candidate) =>
        candidate !== row && canonicalMobile(candidate.querySelector(mobileSelector)?.value || "") === digits
      );
      if (other) {
        const otherName = other.querySelector(nameSelector)?.value.trim() || t("anotherPlayer");
        message = t("mobileAlreadyPlayer", { name: otherName });
      }
    }
    feedback.textContent = message;
    row.classList.toggle("mobile-entry-invalid", Boolean(message));
  });
}

function refreshAllMobileFeedback() {
  refreshMobileFeedback("#players .player-row", ".pmobile", ".pname", "#captainPhone", "#captainName");
  refreshMobileFeedback("#captainEditPlayers .captain-edit-player-row", ".edit-pmobile", ".edit-pname", "#captainEditPhone", "#captainEditCaptainName");
}

function showMessage(selector, message, isError = false) {
  const el = $(selector);
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
}

function minimumPlayersForSport(sport) {
  return ({ Cricket: 11, Volleyball: 6, "Volleyball-Girls": 6, "Shooting Ball": 7 })[sport] || 0;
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
    input.placeholder = required ? t("playerMobileRequired") : t("playerMobileOptionalLabel");
    if (input.parentElement.firstChild?.nodeType === Node.TEXT_NODE) {
      input.parentElement.firstChild.nodeValue = (required ? t("playerMobileRequired") : t("playerMobileOptionalLabel")) + " ";
    }
  });

  const registrationHelp = $("#rosterHelp");
  if (registrationHelp) {
    registrationHelp.textContent = registrationSport
      ? t("minPlayers",{
          count:minimumPlayersForSport(registrationSport),
          additional:Math.max(0,minimumPlayersForSport(registrationSport)-1)
        }) + " " +
        (registrationSport === "Cricket" ? t("cricketEveryMobile") : t("playerMobileOptional"))
      : t("noSportRosterHelp");
  }
  const editHelp = $("#captainEditRosterHelp");
  if (editHelp) {
    editHelp.textContent = editSport
      ? t("minPlayers",{
          count:minimumPlayersForSport(editSport),
          additional:Math.max(0,minimumPlayersForSport(editSport)-1)
        }) + " " +
        (editSport === "Cricket" ? t("cricketEveryMobile") : t("playerMobileOptional"))
      : t("captainEditRosterDefault");
  }
}


const LANGUAGE_TEXT = {
  hi: {
    brandSubtitle:"पुष्करणा प्रीमियर लीग 2026", navHome:"मुख्य पृष्ठ", navTeams:"टीम एवं खिलाड़ी",
    navFixtures:"मैच समय-सारणी", navResults:"परिणाम", cricheroesNavLabel:"क्रिकेट लाइव", cricheroesCardLabel:"क्रिकेट लाइव स्कोर और टूर्नामेंट देखें", cricheroesLiveEyebrow:"क्रिकेट लाइव सेंटर", cricheroesLiveTitle:"PPL-16 क्रिकेट लाइव सेंटर", cricheroesLiveIntro:"PPL-16 के आधिकारिक क्रिकेट लाइव मैच सेंटर तक यहाँ से पहुँचें।", cricheroesOpenFull:"लाइव मैच देखें", cricheroesLiveCardEyebrow:"आधिकारिक CRICHEROES मैच सेंटर", cricheroesLiveCardTitle:"मेवाड़-मालवा पुष्करणा प्रीमियर लीग • PPL-16", cricheroesLiveCardBody:"लाइव क्रिकेट मैच और उपलब्ध स्कोरकार्ड देखने के लिए CricHeroes के आधिकारिक टूर्नामेंट पेज पर जाएँ।", cricheroesOpenFullLabel:"लाइव मैच देखें", cricheroesLiveCardNote:"मैच की लाइव जानकारी CricHeroes पर उपलब्ध होगी। लिंक एक नए टैब में खुलेगा।",
    cricketLiveSourceTag:"आधिकारिक स्कोरिंग: CRICHeroes", cricketLiveState:"1–3 जनवरी 2027", cricketLiveKicker:"मेवाड़–मालवा पुष्करणा प्रीमियर लीग", cricketLiveTournamentName:"PPL-16 क्रिकेट", cricketLiveTournamentDescription:"1–3 जनवरी 2027 • मेहरों का गुड़ा", cricketLiveHeroNote:"PPL-16 की आधिकारिक स्कोरिंग CricHeroes पर होगी। लाइव मैच अपडेट और उपलब्ध स्कोरकार्ड देखने के लिए ऊपर दिए गए लिंक का उपयोग करें।",
    cricketLiveDatesLabel:"टूर्नामेंट की तारीखें", cricketLiveDatesValue:"1–3 जनवरी 2027", cricketLiveScoringLabel:"स्कोरिंग प्लेटफॉर्म", cricketLiveScoringValue:"CricHeroes", cricketLiveMobileLabel:"मैच फॉलो करें", cricketLiveMobileValue:"लाइव मैच और स्कोरकार्ड",
    cricketLiveMatchesEyebrow:"मैच अपडेट", cricketLiveMatchesTitle:"PPL-16 के लाइव मैच", cricketLiveMatchState:"आधिकारिक CricHeroes अपडेट", cricketLiveEmptyTitle:"CricHeroes पर लाइव मैच और स्कोरकार्ड देखें", cricketLiveEmptyBody:"CricHeroes PPL-16 क्रिकेट का आधिकारिक स्कोरिंग प्लेटफॉर्म है। मैच की स्थिति, लाइव स्कोर, बॉल-बाय-बॉल अपडेट और उपलब्ध स्कोरकार्ड देखने के लिए आधिकारिक लाइव मैच पेज खोलें।", cricketLiveEmptyLink:"CricHeroes पर लाइव मैच देखें ↗",
    cricketLiveOfficialEyebrow:"आधिकारिक टूर्नामेंट", cricketLiveOfficialTitle:"CricHeroes पर PPL-16", cricketLiveOfficialBody:"टीम, मैच कार्यक्रम, लाइव स्कोर और उपलब्ध स्कोरकार्ड CricHeroes के आधिकारिक टूर्नामेंट पेज पर देखें।", cricketLiveOfficialLink:"पूरा टूर्नामेंट देखें ↗",
    navMobileAlerts:"मोबाइल अलर्ट", organiserLogin:"आयोजक लॉगिन", openPplSpreadsheet:"PPL स्प्रेडशीट खोलें ↗",
    registerTeam:"टीम पंजीकृत करें", registerSport:"टीम रजिस्ट्रेशन",
    heroEyebrow:"आयोजक: मेहरों का गुड़ा", heroDateLabel:"टूर्नामेंट की तारीखें", heroDateValue:"1–3 जनवरी 2027", heroRegisterCta:"टीम रजिस्टर करें", heroScheduleCta:"मैच कार्यक्रम देखें",
    memorialEyebrow:"स्मृति एवं श्रद्धांजलि",
    memorialTitle:"स्वर्गीय श्री लक्ष्मीलाल जी पुष्करणा",
    memorialSubtitle:"उनकी पावन स्मृति को समर्पित",
    memorialDedicated:"पुष्करणा प्रीमियर लीग 2026 (PPL-2026)",
    heroTitleHtml:"पुष्करणा प्रीमियर लीग<br><em>2026 (PPL-2026)</em>",
    memorialLine:"स्वर्गीय श्री लक्ष्मीलाल जी पुष्करणा की स्मृति में",
    artLabelHtml:"पुष्करणा समाज<br><strong>एकता • खेल • गौरव</strong>",
    heroDescription:"क्रिकेट, वॉलीबॉल, शूटिंग बॉल और बालिका वॉलीबॉल की टीमों के रजिस्ट्रेशन, मैच कार्यक्रम और परिणामों के लिए आधिकारिक पोर्टल।",
    statRegisteredTeams:"रजिस्टर्ड टीमें", viewPlayersHint:"खिलाड़ी देखें ↗", sportCricket:"क्रिकेट", sportVolleyball:"वॉलीबॉल", sportVolleyballGirls:"बालिका वॉलीबॉल",
    sportShootingBall:"शूटिंग बॉल", sectionTournament:"टूर्नामेंट", sectionOurSports:"हमारे खेल",
    cricketRule:"कम से कम 11 खिलाड़ी • प्रत्येक खिलाड़ी का मोबाइल नंबर अनिवार्य",
    volleyballRule:"कम से कम 6 खिलाड़ी आवश्यक हैं।", volleyballGirlsRule:"बालिका टीम • कम से कम 6 खिलाड़ी • एंट्री निःशुल्क",
    shootingRule:"कम से कम 7 खिलाड़ी आवश्यक हैं।",
    entryInfoEyebrow:"एंट्री की जानकारी",
    entryInfoTitle:"रजिस्ट्रेशन की तारीखें और एंट्री फीस",
    entryInfoIntro:"PPL-2026 के रजिस्ट्रेशन की तारीखें और खेल के अनुसार एंट्री फीस नीचे दी गई हैं।",
    entryPeriodLabel:"रजिस्ट्रेशन अवधि",
    entryPeriodDates:"1 से 15 दिसंबर 2026",
    entryPeriodNote:"टीम रजिस्ट्रेशन 1 दिसंबर से 15 दिसंबर 2026 तक स्वीकार किए जाएँगे।",
    entryCricketLabel:"क्रिकेट",
    entryVolleyballLabel:"वॉलीबॉल",
    entryVolleyballGirlsLabel:"बालिका वॉलीबॉल",
    entryShootingBallLabel:"शूटिंग बॉल",
    entryFeeLabel:"एंट्री फीस", entryFeeNoCharge:"कोई एंट्री फीस नहीं",
    paymentEyebrow:"भुगतान और एंट्री पुष्टि",
    paymentTitle:"एंट्री फीस इन नंबरों पर जमा करें",
    paymentInstructions:"नीचे दिए गए दोनों में से किसी एक QR को स्कैन करके या संबंधित मोबाइल नंबर पर एंट्री फीस जमा करें। भुगतान के बाद आयोजकों को भुगतान की जानकारी दें।",
    paymentConfirmation:"ध्यान दें: सामान्य टीमों की एंट्री पूरी खिलाड़ी सूची और फीस सत्यापन के बाद कन्फर्म होगी। बालिका वॉलीबॉल टीमों के लिए एंट्री निःशुल्क है; उनसे कोई फीस नहीं ली जाएगी।",
    paymentQrTitle:"8947075154 पर UPI से भुगतान करें",
    paymentQrCaption:"स्कैन करके भुगतान करें",
    paymentQrPayee:"प्राप्तकर्ता: ROSHAN VYAS • UPI: 8947075154@yescred",
    paymentQrSanjayTitle:"8107971532 पर UPI से भुगतान करें",
    paymentQrSanjayCaption:"SANJAY PUSHKARNA",
    paymentQrSanjayPayee:"प्राप्तकर्ता: SANJAY PUSHKARNA • UPI: 8107971532@ibl",
    announcementPaymentTitle:"एंट्री फीस का भुगतान और टीम की पुष्टि",
    announcementPaymentBody:"एंट्री फीस 8107971532 या 8947075154 पर जमा करें और भुगतान की जानकारी आयोजकों को दें। पूरी टीम की खिलाड़ी सूची मिलने और एंट्री फीस जमा होने के बाद ही टीम की एंट्री कन्फर्म की जाएगी।",
    announcementRegistrationTitle:"टीम रजिस्ट्रेशन की तारीखें",
    announcementRegistrationBody:"PPL-2026 के लिए टीम रजिस्ट्रेशन 1 दिसंबर से 15 दिसंबर 2026 तक किए जा सकेंगे। सभी टीमों से अनुरोध है कि निर्धारित अवधि में अपना रजिस्ट्रेशन पूरा करें।",
    announcementFeesTitle:"चारों प्रतियोगिता श्रेणियों की एंट्री फीस",
    announcementFeesBody:"क्रिकेट ₹1,100, वॉलीबॉल ₹500, शूटिंग बॉल ₹500 प्रति टीम है। बालिका वॉलीबॉल टीमों के लिए एंट्री निःशुल्क है।",
    announcementSquadTitle:"टीम में न्यूनतम खिलाड़ी",
    announcementSquadBody:"न्यूनतम टीम सदस्य संख्या में कप्तान शामिल हैं: क्रिकेट 11, वॉलीबॉल 6, शूटिंग बॉल 7 और बालिका वॉलीबॉल 6। क्रिकेट में कप्तान सहित प्रत्येक खिलाड़ी का वैध मोबाइल नंबर अनिवार्य है।",
    announcementDirectoryTitle:"टीम और खिलाड़ी सूची",
    announcementDirectoryBody:"आयोजकों द्वारा पुष्टि की गई टीमों के नाम और उनकी खिलाड़ी सूची संबंधित खेल के अनुसार पोर्टल पर दिखाई जाएगी।",
    announcementFixturesTitle:"मैच कार्यक्रम और परिणाम",
    announcementFixturesBody:"मैच कार्यक्रम और परिणाम तय होने के बाद PPL-2026 पोर्टल पर अपडेट किए जाएँगे।",
    sectionLatest:"ताज़ा जानकारी", sectionUpdates:"टूर्नामेंट की सूचनाएँ", announcementsSectionIntro:"PPL-2026 की आधिकारिक सूचनाएँ और सभी प्रतिभागियों के लिए महत्वपूर्ण जानकारी।",
    announcementsFallback:"PPL-2026 से जुड़ी महत्वपूर्ण सूचनाएँ नीचे दी गई हैं।",
    teamEntry:"टीम रजिस्ट्रेशन", teamRegistration:"टीम का रजिस्ट्रेशन",
    registrationIntro:"अपनी टीम का 8 अक्षरों का रजिस्ट्रेशन रेफरेंस सुरक्षित रखें। टीम में बदलाव के लिए कप्तान का 10 अंकों का मोबाइल नंबर सुरक्षा कुंजी है।",
    setupPending:"रजिस्ट्रेशन सेटअप बाकी है",
    setupPendingHelp:"app.js में Supabase प्रोजेक्ट URL और पब्लिक की जोड़ें तथा no-OTP डेटाबेस माइग्रेशन चलाएँ। बैकएंड कनेक्ट होने तक रजिस्ट्रेशन उपलब्ध नहीं होगा।",
    captainMobileLabel:"कप्तान का मोबाइल नंबर (भारत)",
    sportLabel:"खेल", selectSport:"खेल चुनें", teamNameLabel:"टीम का नाम", villageLabel:"गाँव", captainVillageLabel:"कप्तान का गाँव",
    captainNameLabel:"कप्तान का नाम", captainFatherNameLabel:"कप्तान के पिता का नाम", playersHeading:"खिलाड़ी", addPlayer:"+ खिलाड़ी जोड़ें",
    submitTeam:"जाँचें और टीम जमा करें", saveEditDetails:"टीम में बदलाव के लिए ये दोनों विवरण सुरक्षित रखें",
    registrationReference:"रजिस्ट्रेशन रेफरेंस:", privateEditCode:"सुरक्षा कुंजी (कप्तान मोबाइल):", copyCode:"नंबर कॉपी करें",
    editCodeHelp:"सुरक्षा कुंजी कप्तान का 10 अंकों का मोबाइल नंबर है। रजिस्ट्रेशन रेफरेंस और नंबर निजी रखें।",
    alreadyRegistered:"पहले से पंजीकृत हैं? टीम में बदलाव करें या खिलाड़ी जोड़ें",
    editLookupIntro:"टीम खोलने के लिए 8 अक्षरों का रजिस्ट्रेशन रेफरेंस और कप्तान का 10 अंकों का मोबाइल नंबर दर्ज करें।",
    registrationReferenceLabel:"रजिस्ट्रेशन रेफरेंस (8 अक्षर)", privateEditCodeLabel:"सुरक्षा कुंजी (10 अंकों का मोबाइल)",
    loadMyTeam:"मेरी टीम खोलें", sportPrefix:"खेल:", confirmedEditNotice:"। पुष्टि की गई टीम में बदलाव करने पर आयोजक की समीक्षा तक स्थिति लंबित हो जाएगी।",
    captainEditRosterDefault:"न्यूनतम कुल सदस्य (कप्तान सहित): क्रिकेट 11, वॉलीबॉल 6, शूटिंग बॉल 7 और बालिका वॉलीबॉल 6। क्रिकेट में सभी खिलाड़ियों का मोबाइल नंबर अनिवार्य है।",
    noSportRosterHelp:"न्यूनतम कुल सदस्य (कप्तान सहित): क्रिकेट 11, वॉलीबॉल 6, शूटिंग बॉल 7 और बालिका वॉलीबॉल 6। बालिका वॉलीबॉल निःशुल्क है। क्रिकेट में सभी खिलाड़ियों का मोबाइल नंबर अनिवार्य है।",
    saveTeamChanges:"टीम में बदलाव सुरक्षित करें", restrictedAccess:"सीमित पहुँच",
    organiserLoginIntro:"यह अनुभाग केवल अधिकृत PPL आयोजकों के लिए है।", adminEmailLabel:"एडमिन ईमेल",
    passwordLabel:"पासवर्ड", signIn:"लॉगिन करें", backToPortal:"पोर्टल पर वापस जाएँ",
    directoryEyebrow:"टीम सूची", registeredTeams:"टीम एवं खिलाड़ी",
    directoryIntro:"सार्वजनिक टीम सूची। किसी भी व्यक्ति का मोबाइल नंबर यहाँ प्रदर्शित नहीं किया जाता।",
    directoryPrivacy:"टीमों में टीम का नाम और कप्तान का विवरण देखें। अलग खिलाड़ी सूची में खिलाड़ी टीम के अनुसार उपलब्ध हैं।",
    directoryTeamsTab:"टीमें", directoryPlayersTab:"खिलाड़ी सूची",
    teamSearchPlaceholder:"टीम का नाम, कप्तान या गाँव खोजें", allTeams:"सभी टीमें",
    playerSearchPlaceholder:"खिलाड़ी, पिता का नाम या गाँव खोजें",
    playerDirectoryHint:"खिलाड़ी टीम के अनुसार सूचीबद्ध हैं। कप्तान भी सूची में 'कप्तान' के रूप में दिखेंगे।",
    teamCaptain:"कप्तान", teamMemberCount:"कुल {count} सदस्य (कप्तान सहित)", girlsRosterPendingShort:"सूची लंबित", girlsRosterPendingBadge:"खिलाड़ी सूची लंबित", girlsRosterPublicPending:"पूरी खिलाड़ी सूची अभी प्राप्त नहीं हुई है। कप्तान का विवरण दिखाया जा रहा है।",
    noTeamSearchResults:"इस खोज से कोई टीम नहीं मिली।", noPlayerSearchResults:"इस फ़िल्टर से कोई खिलाड़ी नहीं मिला।",
    directoryTeamCount:"{count} टीमें", playerDirectorySummary:"{players} खिलाड़ी • {teams} टीमें",
    directoryTranslationUnavailable:"कुछ नामों का भाषा रूपांतरण अभी उपलब्ध नहीं है; मूल प्रविष्टि दिखाई जा रही है।",
    directoryTranslationNoCredits:"Hindi Automatic अभी उपलब्ध नहीं है क्योंकि Sarvam API में credits उपलब्ध नहीं हैं। Sarvam credits recharge करने के बाद portal refresh करें; बाकी नाम फिर से generate हो जाएंगे।",
    adminManagementTitle:"टीम और खिलाड़ी प्रबंधन", adminQueueTitle:"रजिस्ट्रेशन की स्थिति और लंबित काम", adminQueueIntro:"किसी काउंट पर टैप करके संबंधित टीमों की सूची देखें।", adminNeedsAttention:"ध्यान देने योग्य टीमें", adminQueueAll:"कुल टीमें", adminQueueCaptainPending:"कप्तान सत्यापन बाकी", adminQueuePaymentPending:"फीस सत्यापन बाकी", adminQueueReady:"पुष्टि के लिए तैयार", adminQueueConfirmed:"कन्फर्म टीमें", adminQueueViewHint:"टीमों की सूची देखें", adminManagementIntro:"टीम और कप्तान का विवरण एडिट करें। हर टीम के खिलाड़ियों को देखें, सुधारें या हटाएँ।",
     adminVolleyballTeamTitle:"नई वॉलीबॉल टीम जोड़ें", adminVolleyballTeamIntro:"कप्तान सहित कम से कम 6 सदस्यों की पूरी सूची भरें। टीम Pending स्थिति में बनेगी; सत्यापन के बाद ही Confirm करें।", adminVolleyballTeamName:"टीम का नाम", adminVolleyballVillage:"गाँव", adminVolleyballCaptainName:"कप्तान का नाम", adminVolleyballCaptainFather:"कप्तान के पिता का नाम", adminVolleyballCaptainPhone:"कप्तान का मोबाइल नंबर", adminVolleyballRosterTitle:"खिलाड़ी सूची (कप्तान के अतिरिक्त कम से कम 5 खिलाड़ी)", adminVolleyballPlayerName:"खिलाड़ी का नाम", adminVolleyballPlayerFather:"पिता का नाम", adminVolleyballPlayerVillage:"गाँव", adminVolleyballPlayerMobile:"मोबाइल नंबर (वैकल्पिक)", adminVolleyballAddPlayer:"एक और खिलाड़ी जोड़ें", adminVolleyballRemovePlayer:"खिलाड़ी हटाएँ", adminVolleyballSubmit:"Pending वॉलीबॉल टीम जोड़ें", adminVolleyballCreating:"वॉलीबॉल टीम जोड़ी जा रही है…", adminVolleyballCreated:"वॉलीबॉल टीम Pending स्थिति में जोड़ दी गई है। कप्तान और भुगतान सत्यापन पूरा होने के बाद Confirm करें।", adminVolleyballFailed:"वॉलीबॉल टीम नहीं जोड़ी जा सकी: ", adminVolleyballFivePlayers:"वॉलीबॉल टीम में कप्तान के अतिरिक्त कम से कम 5 खिलाड़ियों की जानकारी आवश्यक है।", adminVolleyballPlayerInvalid:"हर खिलाड़ी का नाम, पिता का नाम और गाँव सही भरें। पिता के नाम में केवल हाइफ़न या डैश न डालें।", adminVolleyballMobileInvalid:"किसी खिलाड़ी का मोबाइल नंबर सही नहीं है।", adminVolleyballDuplicateMobile:"कप्तान और खिलाड़ियों के मोबाइल नंबर दोहराए नहीं जा सकते।", adminVolleyballPlayerMax:"एक टीम में अधिकतम 40 खिलाड़ी रिकॉर्ड जोड़े जा सकते हैं।",
     girlsPendingTeamTitle:"बालिका वॉलीबॉल टीम को कन्फर्म करें", girlsPendingTeamIntro:"टीम को अभी कन्फर्म सूची में जोड़ें। खिलाड़ी सूची बाद में जोड़ें; एंट्री फीस पूरी तरह निःशुल्क है।", girlsPendingTeamName:"टीम का नाम", girlsPendingVillage:"गाँव", girlsPendingCaptainName:"कप्तान का नाम", girlsPendingCaptainFather:"कप्तान के पिता का नाम", girlsPendingCaptainPhone:"कप्तान का मोबाइल नंबर", girlsPendingTeamCreate:"कन्फर्म टीम जोड़ें", girlsPendingTeamCreating:"टीम जोड़ी जा रही है…", girlsPendingTeamCreated:"बालिका वॉलीबॉल टीम कन्फर्म जोड़ दी गई है। खिलाड़ी सूची अभी लंबित है।", girlsPendingTeamFailed:"टीम नहीं जोड़ी जा सकी: ",
     girlsRosterLabel:"खिलाड़ी सूची", girlsRosterPendingShort:"सूची लंबित", girlsRosterPendingBadge:"खिलाड़ी सूची लंबित", girlsRosterPublicPending:"पूरी खिलाड़ी सूची अभी प्राप्त नहीं हुई है। कप्तान का विवरण दिखाया जा रहा है।", girlsRosterAdminPendingCount:"कप्तान दर्ज • खिलाड़ी सूची लंबित", girlsRosterReceived:"सूची प्राप्त", girlsRosterMarkReceived:"खिलाड़ी सूची प्राप्त चिह्नित करें", girlsRosterMarkPending:"फिर से लंबित करें", girlsRosterMarkReceivedDone:"बालिका वॉलीबॉल की खिलाड़ी सूची प्राप्त चिह्नित हो गई।", girlsRosterMarkPendingDone:"बालिका वॉलीबॉल की खिलाड़ी सूची फिर लंबित कर दी गई।", girlsRosterMarkFailed:"खिलाड़ी सूची की स्थिति अपडेट नहीं हो सकी: ", girlsRosterNeedPlayers:"सूची प्राप्त चिह्नित करने से पहले कम से कम पाँच अन्य खिलाड़ियों के रिकॉर्ड जोड़ें।",
    adminTabManagement:"टीम एवं खिलाड़ी", adminTabCaptainUpdates:"कप्तान अपडेट",
    adminPendingReviewsTitle:"आयोजक की समीक्षा बाकी", adminPendingReviewsIntro:"लंबित अपडेट देखने और निर्णय लेने के लिए नीचे चुनें।", adminPendingCaptainLabel:"कप्तान अपडेट", adminPendingDuplicateLabel:"डुप्लिकेट खिलाड़ी", adminReviewOpen:"समीक्षा करें",
    captainUpdatesTitle:"कप्तानों के लंबित अपडेट", captainUpdatesIntro:"कप्तानों द्वारा भेजे गए टीम और खिलाड़ी बदलाव यहाँ एक साथ दिखेंगे। यह सूची हर 60 सेकंड में अपने आप अपडेट होती है।", captainUpdatesCount:"{count} अपडेट मंज़ूरी के लिए लंबित", captainUpdatesEmpty:"अभी किसी टीम का अपडेट मंज़ूरी के लिए लंबित नहीं है।", captainUpdatesSubmitted:"भेजने का समय", captainUpdatesChanges:"बदले गए विवरण", captainUpdatesTeamName:"टीम का नाम", captainUpdatesCaptain:"कप्तान का नाम", captainUpdatesFatherName:"पिता का नाम", captainUpdatesVillage:"गाँव", captainUpdatesPhone:"मोबाइल नंबर", captainUpdatesRosterOnly:"खिलाड़ी सूची में बदलाव भेजा गया है।", captainUpdatesProposedPlayers:"प्रस्तावित खिलाड़ी सूची", captainUpdatesNoPlayers:"इस प्रस्ताव में अलग खिलाड़ी प्रविष्टियाँ नहीं हैं।", refreshCaptainUpdatesLabel:"अभी अपडेट करें",
    adminTabTranslations:"भाषा रूपांतरण",
    adminPlayerFinderTitle:"नाम से डुप्लिकेट खिलाड़ी खोजें", adminPlayerFinderIntro:"खिलाड़ी का नाम हिन्दी या English में लिखें। खोज दोनों लिपियों में नाम मिलाएगी और कप्तानों को भी शामिल करेगी। परिणाम में टीम, खेल, पिता का नाम, गाँव और मोबाइल नंबर दिखेंगे। केवल नाम मिलने से डुप्लिकेट की पुष्टि नहीं होती।",
    adminPlayerFinderNameLabel:"खिलाड़ी का नाम (हिन्दी या English)", adminPlayerFinderSportLabel:"खेल", adminPlayerFinderAllSports:"सभी खेल",
    adminPlayerFinderSearchPlaceholder:"जैसे: रोहन / Rohan", adminPlayerFinderSubmit:"खिलाड़ी खोजें", adminPlayerFinderClear:"साफ़ करें",
    adminPlayerFinderReady:"खिलाड़ी का नाम लिखकर खोजें।", adminPlayerFinderTooShort:"कृपया कम से कम दो अक्षर दर्ज करें।", adminPlayerFinderSearching:"हिन्दी और English दोनों लिपियों में खिलाड़ी खोजे जा रहे हैं…",
    adminPlayerFinderResultsCount:"{count} संभावित मिलान मिले। एक ही खेल में मिले नामों को पहले जाँचें।", adminPlayerFinderNoMatches:"इस नाम से कोई मिलान नहीं मिला।", adminPlayerFinderNoRecords:"खिलाड़ी रिकॉर्ड उपलब्ध नहीं हैं।",
    adminPlayerFinderCrossLanguageUnavailable:"लिपि रूपांतरण उपलब्ध नहीं था; खोज केवल मूल नामों और पहले से सहेजे गए रूपांतरणों पर आधारित है।",
    adminPlayerFinderMatchExact:"नाम बिल्कुल मेल खाता है", adminPlayerFinderMatchContains:"नाम का हिस्सा मेल खाता है", adminPlayerFinderMatchSimilar:"वर्तनी मिलती-जुलती है",
    adminPlayerFinderHindi:"हिन्दी नाम", adminPlayerFinderEnglish:"English नाम", adminPlayerFinderSameSport:"इसी खेल में अन्य मिलान",
    adminPlayerFinderCaptain:"कप्तान", adminPlayerFinderPlayer:"खिलाड़ी", adminPlayerFinderFather:"पिता का नाम", adminPlayerFinderVillage:"गाँव", adminPlayerFinderMobile:"मोबाइल", adminPlayerFinderTeam:"टीम",
    adminDuplicateScanTitle:"सभी मौजूदा खिलाड़ियों में डुप्लिकेट खोजें", adminDuplicateScanIntro:"Duplicate Players टैब खोलते ही सभी सक्रिय टीमों के खिलाड़ी और कप्तान एक ही खेल के भीतर जाँचे जाएँगे। मोबाइल नंबर अकेले, पहला नाम + पिता का नाम (उपनाम अलग होने पर भी), और पिता का नाम + गाँव का मिलान केवल तब कम प्राथमिकता पर समीक्षा में आएगा जब खिलाड़ी के नाम आपस में बिल्कुल अलग हों। केवल पिता और गाँव समान होने से डुप्लिकेट नहीं माना जाएगा। यह केवल समीक्षा रिपोर्ट है; किसी रिकॉर्ड में बदलाव नहीं होगा।",
    adminDuplicateScanSportLabel:"खेल चुनें", adminDuplicateScanAllSports:"सभी खेल", adminDuplicateScanButton:"सभी खिलाड़ियों की जाँच करें", adminDuplicateScanClear:"रिपोर्ट साफ़ करें",
    adminDuplicateScanReady:"मौजूदा एंट्री में संभावित डुप्लिकेट खोजने के लिए जाँच शुरू करें।", adminDuplicateScanRunning:"मौजूदा खिलाड़ी रिकॉर्ड की तुलना की जा रही है…",
    adminDuplicateScanNoRecords:"जाँच के लिए कोई सक्रिय खिलाड़ी या कप्तान रिकॉर्ड नहीं मिला।", adminDuplicateScanNoMatches:"चुने गए खेल में इन संयोजनों के आधार पर कोई संभावित डुप्लिकेट नहीं मिला।",
    adminDuplicateScanResultsCount:"{records} रिकॉर्ड में {count} संभावित डुप्लिकेट जोड़े मिले। {open} की समीक्षा बाकी है और {reviewed} को डुप्लिकेट नहीं के रूप में पुष्टि की गई है। {shown} जोड़े दिखाए जा रहे हैं।",
    adminDuplicateOpenSectionTitle:"समीक्षा के लिए संभावित डुप्लिकेट", adminDuplicateReviewedSectionTitle:"डुप्लिकेट नहीं के रूप में पुष्टि किए गए",
    adminDuplicateReviewButton:"डुप्लिकेट नहीं है — पुष्टि करें", adminDuplicateReviewedBadge:"डुप्लिकेट नहीं (पुष्टि)", adminDuplicateReopenButton:"फिर से समीक्षा खोलें",
    adminDuplicateReviewSaved:"निर्णय सुरक्षित कर दिया गया।", adminDuplicateReviewReopened:"जोड़ी फिर से समीक्षा के लिए खोल दी गई।",
    adminDuplicateScanTranslationNote:"हिन्दी और English के नाम पहले से उपलब्ध रूपांतरणों के आधार पर भी मिलाए गए हैं। जहाँ रूपांतरण उपलब्ध नहीं है, वहाँ मूल नाम की तुलना की गई है।",
    adminDuplicateReasonNameFatherVillage:"समान नाम + पिता का नाम + गाँव", adminDuplicateReasonNameFather:"समान नाम + पिता का नाम",
    adminDuplicateReasonGivenNameFather:"समान पहला नाम + समान पिता का नाम (उपनाम अलग हो सकता है)",
    adminDuplicateReasonGivenVillage:"समान पहला नाम + समान गाँव (पिता का नाम या उपनाम अलग हो सकता है; जाँच आवश्यक)",
    adminDuplicateReasonFatherVillageOnly:"समान पिता का नाम + समान गाँव (खिलाड़ी के नाम बिल्कुल अलग)",
    adminDuplicateReasonNameVillage:"समान नाम + गाँव", adminDuplicateReasonNameMobile:"समान नाम + मोबाइल", adminDuplicateReasonMobile:"समान मोबाइल नंबर",
    adminDuplicateReasonSimilarFatherVillage:"मिलता-जुलता नाम + समान पिता का नाम + गाँव", adminDuplicateReasonSimilarFather:"मिलता-जुलता नाम + समान पिता का नाम",
    adminDuplicateReasonSimilarVillage:"मिलता-जुलता नाम + समान गाँव", adminDuplicatePreviouslyConfirmed:"पहले डुप्लीकेट के रूप में पुष्टि की गई",
    adminDuplicateLevelVeryHigh:"बहुत अधिक संभावना", adminDuplicateLevelHigh:"अधिक संभावना", adminDuplicateLevelMedium:"जाँच आवश्यक",
    adminDuplicateSameTeam:"एक ही टीम में", adminDuplicateStatusLabel:"स्थिति",
    adminDuplicateQueueTitle:"डुप्लिकेट के रूप में चिह्नित रजिस्ट्रेशन", adminDuplicateQueueIntro:"रजिस्ट्रेशन या खिलाड़ी सूची अपडेट के दौरान पहचाने गए संभावित डुप्लिकेट यहाँ समीक्षा के लिए दिखते हैं।",
    adminTabDuplicates:"डुप्लिकेट खिलाड़ी",
    adminTabWhatsapp:"WhatsApp लिस्ट",
    adminTabAnnouncements:"वेबसाइट सूचना",
    websiteAnnouncementPanelTitle:"वेबसाइट घोषणा की मंजूरी",
    websiteAnnouncementIntro:"WhatsApp पर पूरा संदेश पोस्ट करने के बाद ही इस छोटी सूचना को वेबसाइट पर प्रकाशित करें।",
    websiteAnnouncementWhatsAppReminder:"पहले अखिल समाज WhatsApp ग्रुप में पूरा संदेश भेजें। उसके बाद नीचे दिए गए बटन से वेबसाइट पर प्रकाशित करने की मंजूरी दें।",
    websiteAnnouncementDraft:"ड्राफ्ट • सार्वजनिक वेबसाइट पर दिखाई नहीं दे रहा",
    websiteAnnouncementLive:"प्रकाशित • अब सार्वजनिक वेबसाइट पर दिखाई दे रहा है",
    websiteAnnouncementApprove:"मंजूरी दें और वेबसाइट पर प्रकाशित करें",
    websiteAnnouncementHide:"वेबसाइट से हटाएँ",
    websiteAnnouncementPublishing:"प्रकाशित किया जा रहा है…",
    websiteAnnouncementHiding:"हटाया जा रहा है…",
    websiteAnnouncementConfirmPublish:"क्या आपने अखिल समाज WhatsApp ग्रुप में पूरा संदेश पोस्ट कर दिया है? मंजूरी देने पर छोटी सूचना PPL वेबसाइट पर प्रकाशित हो जाएगी।",
    websiteAnnouncementConfirmHide:"क्या आप इस सूचना को सार्वजनिक PPL वेबसाइट से हटाना चाहते हैं?",
    websiteAnnouncementPublished:"सूचना अब PPL वेबसाइट पर प्रकाशित है।",
    websiteAnnouncementHidden:"सूचना वेबसाइट से हटा दी गई है और ड्राफ्ट में रहेगी।",
    websiteAnnouncementUnavailable:"घोषणा का ड्राफ्ट नहीं मिला। आयोजक से संपर्क करें।",
    websiteAnnouncementExpired:"48 घंटे पूरे • बैनर अब वेबसाइट पर दिखाई नहीं दे रहा",
    websiteAnnouncementRepublish:"फिर से 48 घंटे के लिए प्रकाशित करें",
    girlsVolleyBannerEyebrow:"विशेष घोषणा • अगले 48 घंटे",
    girlsVolleyBannerTitle:"बेटियों के लिए विशेष अवसर!",
    girlsVolleyBannerBody:"PPL-16 में बालिका वॉलीबॉल टीमों की एंट्री आमंत्रित है। बालिका टीमों के लिए कोई एंट्री फीस नहीं है।",
    girlsVolleyBannerCta:"बालिका वॉलीबॉल टीम रजिस्टर करें",
    girlsVolleyPopupTag:"विशेष घोषणा • PPL-16",
    girlsVolleyPopupClose:"बंद करें",
    websiteAnnouncementSaveFailed:"घोषणा की स्थिति अपडेट नहीं हो सकी: ",
    publicGirlsVolleyAnnouncementTitle:"बालिका वॉलीबॉल टीमों के लिए निःशुल्क पंजीकरण",
    publicGirlsVolleyAnnouncementBody:"PPL-16 में इस वर्ष बालिका वॉलीबॉल टीमों की एंट्री आमंत्रित है। बालिका टीमों के लिए पंजीकरण पूर्णतः निःशुल्क रहेगा। समाज के सभी परिवारों से अनुरोध है कि बेटियों को खेलों में भाग लेने के लिए प्रोत्साहित करें। आयोजक: पुष्करणा समाज – मेहरों का गुड़ा।",
    whatsappEntryTitle:"व्हाट्सऐप एंट्री लिस्ट",
    whatsappEntryIntro:"डिफ़ॉल्ट में केवल कन्फर्म एंट्री दिखाई देंगी। एंट्री फीस प्राप्त, टीम सूची प्राप्त या दोनों प्रकार की सभी प्राप्त एंट्री चुनें। सूची कॉपी करके WhatsApp ग्रुप में पेस्ट करें।",
    whatsappEntryStatusLabel:"सूची में शामिल करें",
    whatsappEntryConfirmed:"केवल कन्फर्म एंट्री (डिफ़ॉल्ट)",
    whatsappEntryFeeReceivedOnly:"केवल एंट्री फीस प्राप्त",
    whatsappEntryTeamListReceivedOnly:"केवल टीम सूची प्राप्त",
    whatsappEntryAllReceived:"सभी प्राप्त एंट्री",
    whatsappProgressTeamReceived:"टीम सूची प्राप्त",
    whatsappProgressFeeReceived:"एंट्री फीस प्राप्त",
        whatsappProgressFeePending:"एंट्री फीस बाकी",
    whatsappProgressRosterPending:"टीम सूची बाकी",
    whatsappProgressNoFee:"एंट्री फीस नहीं है",
    whatsappEntryRefresh:"लिस्ट रिफ्रेश करें",
    whatsappEntryRefreshing:"रिफ्रेश हो रहा है…",
    whatsappEntryCopy:"WhatsApp के लिए कॉपी करें",
    whatsappEntryCopied:"लिस्ट कॉपी हो गई। अब इसे WhatsApp ग्रुप में पेस्ट करें।",
    whatsappEntryCopyManual:"लिस्ट चुन ली गई है। Ctrl+C दबाकर कॉपी करें।",
    whatsappEntryRefreshed:"लाइव पोर्टल से एंट्री लिस्ट अपडेट हो गई।",
    whatsappEntryRefreshFailed:"एंट्री लिस्ट रिफ्रेश नहीं हो सकी।",
    whatsappEntryEmpty:"अभी कोई एंट्री नहीं",
    whatsappEntryCount:"क्रिकेट: {cricket} • वॉलीबॉल: {volleyball} • शूटिंगबॉल: {shooting} • बालिका वॉलीबॉल: {volleyballGirls}",
    adminTranslationsTitle:"नामों के भाषा रूपांतरण में सुधार",
    adminTranslationTabTeam:"टीम का नाम",
    adminTranslationTabPlayer:"खिलाड़ी का नाम",
    adminTranslationTabFather:"पिता का नाम",
    adminTranslationTabVillage:"गाँव का नाम",
    adminTranslationsIntro:"पहले नाम की श्रेणी चुनें, फिर उसका हिंदी या English रूप सुधारें। सुधार उसी मूल नाम की सभी प्रविष्टियों पर लागू होगा।",
    adminTranslationsSearchPlaceholder:"मूल नाम या रूपांतरण खोजें",
    adminTranslationOriginal:"मूल नाम", adminTranslationHindi:"हिंदी", adminTranslationEnglish:"English",
    adminTranslationNotGenerated:"अभी उपलब्ध नहीं", adminSaveTranslation:"सहेजें",
    adminTranslationAuto:"स्वचालित", adminTranslationCorrected:"आपके द्वारा सुधारा गया",
    adminTranslationSaved:"रूपांतरण सुरक्षित हो गया।", adminTranslationSaveFailed:"रूपांतरण सुरक्षित नहीं हो सका: ",
    adminTranslationsLoadFailed:"रूपांतरण सूची लोड नहीं हो सकी: ", adminTranslationCount:"{count} नाम",
    adminNoTranslations:"कोई नाम नहीं मिला।",
    adminSportLabel:"खेल", adminSportAll:"सभी खेल", adminSearchLabel:"खोजें", adminSearchPlaceholder:"टीम, कप्तान या खिलाड़ी खोजें",
    adminEditTeam:"टीम एडिट करें", adminManagePlayers:"खिलाड़ी प्रबंधित करें", adminEditPlayer:"एडिट करें", adminDeletePlayer:"हटाएँ",
    adminAddPlayer:"खिलाड़ी जोड़ें", adminAddPlayersTitle:"टीम में खिलाड़ी जोड़ें", adminAddAnotherPlayer:"एक और खिलाड़ी जोड़ें",
    adminAddPlayersHint:"एक साथ एक या अधिक खिलाड़ी जोड़ सकते हैं। क्रिकेट में हर खिलाड़ी का मोबाइल नंबर अनिवार्य है।",
    adminPlayersAdded:"खिलाड़ी टीम में जोड़ दिए गए।", adminAddPlayersFailed:"खिलाड़ी नहीं जोड़े जा सके: ",
    captainChangePending:"आपकी टीम में किए गए बदलाव आयोजक की मंज़ूरी के लिए भेज दिए गए हैं। टीम की मौजूदा पुष्ट एंट्री और लाइव खिलाड़ी सूची मंज़ूरी तक यथावत रहेगी।",
    captainChangeReview:"कप्तान द्वारा भेजा गया बदलाव — समीक्षा बाकी",
    captainChangeReviewHint:"मौजूदा लाइव खिलाड़ी सूची तब तक नहीं बदलेगी जब तक आयोजक इस प्रस्ताव को मंज़ूर नहीं करते।",
    captainChangeApprove:"बदलाव मंज़ूर करें", captainChangeReject:"बदलाव अस्वीकार करें",
    captainChangeApproveConfirm:"क्या आप कप्तान द्वारा भेजे गए टीम और खिलाड़ी विवरण के बदलाव मंज़ूर करना चाहते हैं?",
    captainChangeRejectConfirm:"क्या आप यह बदलाव अस्वीकार करना चाहते हैं? मौजूदा लाइव सूची यथावत रहेगी।",
    captainChangeApproved:"टीम का अपडेट मंज़ूर हो गया। टीम की पुष्टि और WhatsApp सूची में उसका मूल स्थान सुरक्षित है।",
    captainChangeRejected:"अपडेट अस्वीकार कर दिया गया। लाइव टीम और खिलाड़ी सूची में कोई बदलाव नहीं हुआ।",
    adminMaxPlayersReached:"एक टीम में अधिकतम 40 खिलाड़ी प्रविष्टियाँ हो सकती हैं।",
    adminTeamName:"टीम का नाम", adminTeamSport:"खेल", adminCaptainName:"कप्तान का नाम", adminCaptainFatherName:"कप्तान के पिता का नाम",
    adminVillage:"गाँव", adminCaptainMobile:"कप्तान का मोबाइल नंबर", adminStatusLabel:"स्थिति",
    adminPlayerName:"खिलाड़ी का नाम", adminFatherName:"पिता का नाम", adminPlayerMobile:"मोबाइल नंबर",
    adminOriginalTextNote:"यहाँ मूल रजिस्ट्रेशन टेक्स्ट दिखता है। सार्वजनिक सूची में चुनी हुई भाषा के अनुसार लिप्यंतरण दिखाई देगा।",
    adminSave:"बदलाव सुरक्षित करें", adminCancel:"रद्द करें", adminEditorTeamTitle:"टीम का विवरण एडिट करें",
    adminEditorPlayerTitle:"खिलाड़ी का विवरण एडिट करें", adminPlayersCount:"{count} खिलाड़ी", adminNoPlayers:"इस टीम में अलग खिलाड़ी प्रविष्टियाँ नहीं हैं।",
    adminFilterEmpty:"इस फ़िल्टर के लिए कोई टीम नहीं मिली।", adminSaveSuccess:"बदलाव सुरक्षित हो गए।", adminDeletePlayerConfirm:"क्या आप इस खिलाड़ी को टीम से हटाना चाहते हैं? टीम के कुल सदस्य न्यूनतम संख्या से कम हो सकते हैं। यह केवल आयोजक द्वारा किया गया बदलाव है और वापस नहीं किया जा सकता।",
    adminPlayerDeleteSuccess:"खिलाड़ी हटा दिया गया।", adminMobileError:"वैध भारतीय मोबाइल नंबर दर्ज करें।", adminPlayerMobileError:"मोबाइल नंबर 10 से 15 अंकों का होना चाहिए।",
    matchDay:"टूर्नामेंट कार्यक्रम", fixturesTitle:"मैच समय-सारणी", fixturesIntro:"मैचों को तारीख और ग्राउंड के अनुसार देखें। प्रत्येक मैच का समय और राउंड यहाँ दिखेगा; जहाँ लागू हो, समूह भी दिखेगा।", fixturesFallback:"मैचों की समय-सारणी जल्द प्रकाशित की जाएगी।",
    fixtureDateLabel:"टूर्नामेंट की तारीखें", fixtureDateValue:"1–3 जनवरी 2027", fixtureDateNote:"चारों प्रतियोगिता श्रेणियों के मैच इन्हीं तारीखों के दौरान होंगे।",
    groundsLabel:"ग्राउंड", groundLocationLabel:"स्थान", openGroundMap:"मानचित्र खोलें", matchesLabel:"अनुमानित मैच",
    cricketGroundsInfo:"माँ सुखदेवी खेल स्टेडियम, बेदला|महाराणा प्रताप खेलगाँव स्टेडियम - A|महाराणा प्रताप खेलगाँव स्टेडियम - B|रॉयल खेड़ा स्टेडियम|रॉयल खेड़ा स्टेडियम - B", cricketMatchesInfo:"49 मैच (50 टीमें)",
    volleyballGroundsInfo:"Ground A - Mehro Ka Guda|Ground B - Mehro Ka Guda", volleyballMatchesInfo:"34 मैच (35 टीमें)", volleyballGirlsMatchesInfo:"4 टीमों का नॉकआउट • 3 मैच" ,
    shootingGroundsInfo:"Shootingball Ground Mehro ka Guda", shootingMatchesInfo:"15 मैच (16 टीमें)",
    bracketTitle:"टूर्नामेंट ब्रैकेट", bracketPending:"ब्रैकेट अभी प्रकाशित नहीं हुआ है। आयोजक संबंधित Tournament Setup टैब में टीमों का क्रम और BYE पोज़िशन तय करके Apply changes to portal करें।", girlsBracketPending:"बालिका वॉलीबॉल का नॉकआउट ड्रॉ टीमों की पुष्टि और मैच शेड्यूल तैयार होने के बाद यहाँ प्रकाशित किया जाएगा।",
slotLabel:"स्लॉट",
    liveScores:"लाइव स्कोर", resultsTitle:"परिणाम और नॉकआउट क्रम", resultsIntro:"मैच के स्कोर, विजेता और नॉकआउट की प्रगति यहाँ देखें। आधिकारिक परिणाम अपडेट होने पर इस पेज पर दिखाई देंगे।", resultsFallback:"मैच परिणाम और ग्रुप ब्रैकेट जल्द प्रकाशित किए जाएँगे।",
    adminPanel:"आयोजक पैनल", adminIntro:"रजिस्ट्रेशन की समीक्षा करें, पुष्टि करें, अस्वीकार करें या हटाएँ। निजी प्रबंधन स्प्रेडशीट से भी इन्हीं रिकॉर्ड में बदलाव किया जा सकता है।",
    allStatuses:"सभी स्थितियाँ", statusPending:"लंबित", statusConfirmed:"पुष्ट", statusRejected:"अस्वीकृत",
    duplicatePlayers:"संभावित डुप्लिकेट खिलाड़ी", duplicatePrivacy:"इन पहचान विवरणों को केवल आयोजक देख सकते हैं। डुप्लिकेट की जाँच केवल उसी खेल के भीतर होगी; अलग-अलग खेलों में एक ही खिलाड़ी या मोबाइल नंबर मान्य है।",
    noDuplicateCases:"कोई डुप्लिकेट मामला उपलब्ध नहीं है।", organiserSignOut:"लॉगआउट",
    entryTabLabel:"एंट्री एवं भुगतान", entryRegisterTitle:"प्रारंभिक टीम एंट्री एवं भुगतान", entryRegisterIntro:"यहाँ प्रारंभिक नाम आरक्षण और पूर्ण टीम रजिस्ट्रेशन दोनों दिखेंगे। हर भुगतान की रसीद और प्राप्तकर्ता अलग दर्ज करें।",
    entryRefresh:"रिफ्रेश", entryExpected:"कुल अपेक्षित फीस", entryCollected:"लेजर में दर्ज जमा", entryOutstanding:"बाकी राशि (पुराने भुगतान छोड़कर)", entryLegacyReconcile:"पुरानी रसीदों का मिलान बाकी", entryRoshan:"Roshan ने प्राप्त किए", entrySanjay:"Sanjay ने प्राप्त किए",
    entryCreateHeading:"नई प्रारंभिक एंट्री जोड़ें", entryCreateIntro:"अभी केवल टीम का नाम और खेल अनिवार्य हैं। यह एंट्री सार्वजनिक टीम सूची में नहीं दिखेगी।",
    entrySportLabel:"खेल", entrySportPlaceholder:"खेल चुनें", entryTeamNameLabel:"टीम का नाम", entryVillageLabel:"गाँव (वैकल्पिक)", entryContactNameLabel:"संपर्क व्यक्ति (वैकल्पिक)", entryContactPhoneLabel:"मोबाइल नंबर (वैकल्पिक)", entryNotesLabel:"नोट्स",
    entryCreateSubmit:"प्रारंभिक एंट्री सुरक्षित करें", entryFeeSelectSport:"खेल चुनने पर एंट्री फीस दिखाई जाएगी।", entryFeeForSport:"इस खेल की एंट्री फीस: {fee}",
    entryCreating:"एंट्री सुरक्षित हो रही है…", entryCreated:"प्रारंभिक टीम एंट्री सुरक्षित हो गई।", entryCreateFailed:"प्रारंभिक एंट्री सुरक्षित नहीं हो सकी: ",
    entryPaymentHeading:"भुगतान दर्ज करें", entryPaymentIntro:"यहाँ केवल वास्तव में प्राप्त धन की रसीद दर्ज करें। जो फीस अभी नहीं मिली है, उसे टीम एंट्री में आयोजक के जोखिम पर अलग दर्ज करें।",
    entryRiskSummaryLabel:"आयोजक के जोखिम पर बाकी", entryRiskSummaryNote:"यह राशि बाकी में शामिल है, जमा राशि में नहीं।", entryRiskOwnerPlaceholder:"जिम्मेदार आयोजक चुनें", entryRiskAmountLabel:"जिम्मेदारी की राशि (₹)", entryRiskAssign:"जिम्मेदारी दर्ज करें", entryRiskAssigning:"दर्ज हो रहा है…", entryRiskAssigned:"आयोजक की जिम्मेदारी दर्ज हो गई। यह राशि अभी भी बाकी में शामिल है।", entryRiskAssignFailed:"आयोजक की जिम्मेदारी दर्ज नहीं हो सकी: ", entryRiskConvert:"आयोजक के जोखिम में बदलें", entryRiskConvertConfirm:"क्या {amount} की इस रसीद को रिवर्स करके {owner} की जिम्मेदारी में दर्ज करें? यह राशि प्राप्त कुल में शामिल नहीं रहेगी और बाकी में बनी रहेगी।", entryRiskConverted:"रसीद को आयोजक के जोखिम में बदल दिया गया। मूल रसीद रिवर्स हुई है और राशि अभी भी बाकी है।", entryRiskConvertFailed:"रसीद को आयोजक के जोखिम में नहीं बदला जा सका: ", entryRiskHistoryHeading:"आयोजक के जोखिम पर एंट्री", entryRiskHistoryIntro:"यह राशि अभी तक प्राप्त नहीं हुई है। वास्तविक भुगतान दर्ज होने पर जिम्मेदारी अपने आप कम या सेटल होगी।", entryRiskHistoryEmpty:"अभी किसी एंट्री पर आयोजक की जिम्मेदारी दर्ज नहीं है।", entryRiskSettled:"सेटल", entryRiskOutstanding:"बाकी", entryRiskResponsible:"जिम्मेदार आयोजक", entryRiskRemaining:"बाकी जोखिम राशि", entryRiskSourceReceipt:"पुरानी रसीद से बदला गया",
    entryPaymentAllocationLabel:"भुगतान किस प्रकार दर्ज करना है?",
    entryPaymentAllocationAssigned:"मौजूदा टीम एंट्री के लिए",
    entryPaymentAllocationUnassigned:"टीम रजिस्ट्रेशन अभी नहीं हुआ है (Unassigned)",
    entryUnassignedSportLabel:"खेल",
    entryUnassignedTeamNameLabel:"टीम का नाम (बाद में मिलान के लिए)",
    entryUnassignedTeamNameRequired:"बाद में इस रसीद का मिलान करने के लिए टीम का नाम दर्ज करें।",
    entryUnassignedPaymentHint:"यह रसीद बिना टीम एंट्री बनाए दर्ज होगी। टीम का नाम केवल पहचान के लिए सुरक्षित रहेगा; पूरी टीम का रजिस्ट्रेशन आने पर आयोजक इसे जोड़ेंगे।",
    entryUnassignedHeading:"बिना टीम से जुड़ी रसीदें",
    entryUnassignedIntro:"टीम रजिस्ट्रेशन आने पर आयोजक इन रसीदों को सही टीम से जोड़ेंगे।",
    entryUnassignedEmpty:"कोई Unassigned भुगतान नहीं है।",
    entryUnassignedSelectTeam:"इस भुगतान को किस Pending टीम से जोड़ें?",
    entryUnassignedAssignButton:"टीम से जोड़ें",
    entryUnassignedAssigning:"जोड़ रहे हैं…",
    entryUnassignedAssignSuccess:"भुगतान टीम से जोड़ दिया गया।",
    entryUnassignedAssignFailed:"भुगतान टीम से नहीं जुड़ सका: ",
    entryUnassignedNoTeams:"इस खेल की कोई पात्र Pending टीम नहीं है।",
    entryUnassignedPaymentSaved:"Unassigned भुगतान रसीद सुरक्षित हो गई।",
    entrySelectLabel:"टीम एंट्री चुनें", entrySelectPlaceholder:"भुगतान के लिए टीम चुनें", entryAmountLabel:"प्राप्त राशि (₹)", entryCollectorLabel:"राशि किसने प्राप्त की?", entryPaymentModeLabel:"भुगतान का माध्यम", entryPaymentDateLabel:"भुगतान की तारीख और समय",
    entryTransactionReferenceLabel:"UTR / Transaction ID (वैकल्पिक)", entryPaymentNotesLabel:"नोट्स (वैकल्पिक)", entryPaymentSubmit:"भुगतान सुरक्षित करें", entryPaymentSaving:"भुगतान सुरक्षित हो रहा है…",
    entryPaymentSelectHint:"जिस टीम का भुगतान दर्ज करना है, उसे चुनें।",
    entryPaymentBalanceHint:"एंट्री फीस: {fee} • अभी तक प्राप्त: {received} • बाकी: {balance}",
    entryPaymentSaved:"भुगतान रिकॉर्ड सुरक्षित हो गया।", entryPaymentSaveFailed:"भुगतान रिकॉर्ड नहीं हो सका: ",
    entryListHeading:"टीम एंट्री रजिस्टर", entryListIntro:"पूर्ण टीम रजिस्ट्रेशन अपने आप यहाँ जुड़ेंगे। प्रारंभिक आरक्षण पूरी टीम मिलने पर संबंधित रजिस्ट्रेशन से लिंक करें।",
    entryPaymentsHistoryHeading:"भुगतान का पूरा रिकॉर्ड", entryPaymentsHistoryIntro:"सभी रसीदें, प्राप्तकर्ता और रिवर्सल इतिहास यहाँ देखें।",
    entryEmpty:"अभी कोई प्रारंभिक एंट्री नहीं है।", entryPaymentHistoryEmpty:"अभी कोई भुगतान रिकॉर्ड नहीं है।", entryNoPendingTeams:"लिंक करने के लिए इस खेल की कोई Pending टीम नहीं है।",
    entryPaymentUnpaid:"भुगतान बाकी", entryPaymentPartial:"आंशिक भुगतान", entryPaymentPaid:"पूरा भुगतान", entryPaymentNotRequired:"फीस नहीं है", entryPaymentWithdrawn:"रद्द", entryPaymentLegacyUnreconciled:"पुराने भुगतान की रसीदों का विवरण दर्ज करना बाकी", entrySourceProvisional:"प्रारंभिक नाम आरक्षण", entrySourceTeamRegistration:"पूर्ण टीम रजिस्ट्रेशन", entryRecordTeamPayment:"भुगतान दर्ज करें",
    entryRosterPending:"टीम सूची बाकी", entryRosterReceived:"पूरी टीम लिंक की गई", entryRosterDue:"टीम सूची की अंतिम तारीख: {date}", entryLinkedTeam:"पोर्टल टीम: {team} • स्थिति: {status}", entryNoPendingTeams:"लिंक करने के लिए इस खेल की कोई Pending टीम नहीं मिली।", entryCreatedAt:"एंट्री की तारीख",
    entrySelectTeamToLink:"पूरी रजिस्ट्रेशन वाली Pending टीम चुनें", entryLinkTeam:"टीम लिंक करें", entryLinking:"टीम लिंक हो रही है…", entryLinkSuccess:"पूरी टीम रजिस्ट्रेशन लिंक हो गई।", entryLinkFailed:"टीम लिंक नहीं हो सकी: ",
    entryCollectorPlaceholder:"प्राप्तकर्ता चुनें", entryPaymentModePlaceholder:"भुगतान का माध्यम चुनें", entryReceivedBy:"प्राप्तकर्ता", entryPaymentModeUPI:"UPI", entryPaymentModeCash:"नकद", entryPaymentModeBank:"बैंक ट्रांसफर", entryPaymentModeOther:"अन्य",
    entryReversePayment:"भुगतान रिवर्स करें", entryReversePrompt:"भुगतान रिवर्स करने का कारण लिखें:", entryReverseConfirm:"क्या आप इस भुगतान रिकॉर्ड को रिवर्स करना चाहते हैं? यह रिकॉर्ड मिटेगा नहीं; रिवर्सल इतिहास में रहेगा।",
    entryReverseDone:"भुगतान रिकॉर्ड रिवर्स हो गया।", entryReverseFailed:"भुगतान रिवर्स नहीं हो सका: ", entryPaymentReversed:"रिवर्स किया गया", entryPaymentReceived:"प्राप्त",
    entryCloseDuplicate:"डुप्लीकेट आरक्षण बंद करें", entryCloseDuplicateConfirm:"क्या यह प्रारंभिक आरक्षण बंद करें? इसे हटाया नहीं जाएगा; स्थिति रद्द होगी और रिवर्सल भुगतान इतिहास में रहेगा।", entryCloseDuplicateDone:"प्रारंभिक आरक्षण बंद कर दिया गया। भुगतान इतिहास सुरक्षित है।", entryCloseDuplicateFailed:"आरक्षण बंद नहीं हो सका: ",
    entryTableDate:"तारीख और समय", entryTableTeam:"टीम", entryTableSport:"खेल", entryTableAmount:"राशि", entryTableCollector:"किसने प्राप्त की", entryTableMode:"माध्यम / UTR", entryTableStatus:"स्थिति", entryTableAction:"कार्य",
    entrySummaryByCollector:"प्राप्तकर्ता के अनुसार कुल", entryBalanceLabel:"बाकी", entryReceivedLabel:"जमा", entryFeeLabel:"फीस", entryLedgerManaged:"इस टीम का भुगतान Entry & Payments लेजर से नियंत्रित होता है।",
    footerSubtitle:"पुष्करणा प्रीमियर लीग 2026", footerSupport:"स्वर्गीय श्री लक्ष्मीलाल जी पुष्करणा की स्मृति में • आयोजक: मेहरों का गुड़ा",
    duplicateModalIntro:"ये प्रविष्टियाँ पहले से मौजूद खिलाड़ी रिकॉर्ड से मेल खा सकती हैं। पुष्टि से पहले आयोजक को इनकी समीक्षा करनी चाहिए।",
    submitForReview:"आयोजक की समीक्षा के लिए जमा करें",
    captainMobileDynamic:"कप्तान का मोबाइल नंबर (भारत)", minPlayers:"कुल {count} सदस्य आवश्यक हैं (कप्तान सहित)। कप्तान के अलावा {additional} खिलाड़ियों का विवरण भरें।",
    cricketEveryMobile:"क्रिकेट में प्रत्येक खिलाड़ी का वैध मोबाइल नंबर अनिवार्य है।",
    playerMobileOptional:"अन्य खेलों में खिलाड़ी का मोबाइल नंबर वैकल्पिक है।",
    playerName:"खिलाड़ी का नाम", fatherName:"पिता का नाम", playerVillage:"गाँव",
    playerMobileRequired:"मोबाइल नंबर (अनिवार्य)", playerMobileOptionalLabel:"मोबाइल नंबर (वैकल्पिक)",
    removePlayer:"खिलाड़ी हटाएँ", loadingTeam:"टीम लोड हो रही है…",
    checkingEditCode:"सुरक्षा कुंजी जाँची जा रही है…",
    needRegistrationAndCode:"रजिस्ट्रेशन रेफरेंस और कप्तान का 10 अंकों का मोबाइल नंबर दर्ज करें।",
    loadedTeam:"टीम खुल गई है। वर्तमान स्थिति: {status}। विवरण जाँचें और बदलाव सुरक्षित करें।",
    loadFailed:"टीम नहीं खुल सकी।", enterCaptainMobile:"कप्तान का वैध 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।",
    editMinimumError:"{sport} में कप्तान सहित कुल {count} सदस्य आवश्यक हैं। कप्तान के अलावा {additional} और खिलाड़ी जोड़ें। बदलाव सुरक्षित करने से पहले खिलाड़ी जोड़ें।",
    completePlayerFields:"हर खिलाड़ी का नाम, पिता का नाम और गाँव भरें।",
    cricketMobileError:"क्रिकेट में हर खिलाड़ी का वैध मोबाइल नंबर (10 से 15 अंक) अनिवार्य है।",
    invalidPlayerMobile:"वैध मोबाइल नंबर दर्ज करें। 0000000000 या एक ही अंक बार-बार वाले नंबर मान्य नहीं हैं।",
    mobileAlreadyCaptain:"यह नंबर कप्तान {name} के लिए पहले से दर्ज है। हर सदस्य का अलग नंबर दें।",
    mobileAlreadyPlayer:"यह नंबर टीम में {name} के लिए पहले से दर्ज है। हर खिलाड़ी का अलग नंबर दें।",
    duplicateMobileMessage:"एक ही मोबाइल नंबर दो बार दर्ज है: {first} और {second}। हर सदस्य के लिए अलग नंबर दर्ज करें।",
    invalidMobileForPerson:"{name} के लिए मोबाइल नंबर गलत है। कृपया सही नंबर दर्ज करें।",
    anotherPlayer:"दूसरा खिलाड़ी",
    repeatedMobile:"इस टीम में एक मोबाइल नंबर दोहराया गया है। कृपया जाँचें।",
    savingChanges:"बदलाव सुरक्षित हो रहे हैं…", checkingDuplicates:"टीम अपडेट हो रही है और डुप्लिकेट जाँचे जा रहे हैं…",
    changesSaved:"बदलाव सुरक्षित हो गए। अब टीम में कप्तान सहित कुल {count} सदस्य हैं। स्थिति: {status}। पुष्टि से पहले आयोजक टीम की समीक्षा करेंगे।",
    duplicateFlagNotice:" संभावित डुप्लिकेट खिलाड़ियों को आयोजक की समीक्षा के लिए चिह्नित किया गया है।",
    copied:"कॉपी हो गया", selectCopyCode:"कप्तान का मोबाइल नंबर चुनकर कॉपी करें। यही सुरक्षा कुंजी है।",
    supabaseNotConfigured:"Supabase सेटअप नहीं है।", signingIn:"लॉगिन हो रहा है…",
    notAdmin:"यह खाता PPL आयोजक के रूप में अधिकृत नहीं है।", organiserSignedIn:"आयोजक लॉगिन सफल रहा।",
    admin:"आयोजक", mobileAlertsEyebrow:"आयोजक सेटिंग्स", mobileAlertsTitle:"नए रजिस्ट्रेशन के मोबाइल अलर्ट", mobileAlertsIntro:"इस डिवाइस पर PPL-2026 की ब्राउज़र नोटिफिकेशन चालू करें। हर आयोजक डिवाइस पर अलग से अनुमति देनी होगी।", mobileAlertsEnable:"इस डिवाइस पर अलर्ट चालू करें", mobileAlertsTest:"टेस्ट नोटिफिकेशन भेजें", mobileAlertsDisable:"इस डिवाइस पर अलर्ट बंद करें", mobileAlertsDeviceNote:"अलर्ट केवल उस डिवाइस पर आएँगे जहाँ अधिकृत आयोजक लॉगिन करके नोटिफिकेशन चालू करेगा।", mobileAlertsBack:"आयोजक पैनल पर वापस जाएँ", mobileAlertsFree:"मुफ़्त ब्राउज़र अलर्ट", mobileAlertsInitialStatus:"यहाँ से इस डिवाइस के लिए अलर्ट चालू या टेस्ट करें।", supabaseNotConnected:"Supabase कनेक्ट नहीं है। फिलहाल रजिस्ट्रेशन केवल प्रीव्यू है।",
    enterValidCaptainPhone:"वैध 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें। 0000000000 जैसे नंबर मान्य नहीं हैं।",
    registrationMinimumError:"{sport} में कप्तान सहित कुल {count} सदस्य आवश्यक हैं। कप्तान के अलावा {additional} और खिलाड़ी जोड़ें।",
    completeAllPlayerDetails:"हर खिलाड़ी का नाम, पिता का नाम और गाँव भरें।",
    cricketRegistrationMobile:"क्रिकेट में प्रत्येक खिलाड़ी का वैध मोबाइल नंबर (10 से 15 अंक) अनिवार्य है।",
    invalidMobileFormat:"हर दर्ज मोबाइल नंबर 10 से 15 अंकों का होना चाहिए। अन्य खेलों में इसे खाली छोड़ सकते हैं।",
    repeatedPlayerMobile:"इस टीम में एक मोबाइल नंबर दोहराया गया है। खिलाड़ी विवरण जाँचें।",
    completeTeamDetails:"जमा करने से पहले टीम की सभी जानकारी भरें।",
    captainFatherRequired:"कप्तान के पिता का नाम भरें।", invalidFatherName:"पिता के नाम में वास्तविक नाम लिखें। डैश (-), बिंदु (..), N/A या Unknown जैसे प्लेसहोल्डर मान्य नहीं हैं।",
    checkingSubmit:"जाँच और रजिस्ट्रेशन जारी है…", checkingPlayerRecords:"चारों प्रतियोगिता श्रेणियों में खिलाड़ी रिकॉर्ड की जाँच हो रही है…",
    registrationReceived:"रजिस्ट्रेशन प्राप्त हुआ। संदर्भ: {code}।",
    duplicatePending:"मोबाइल नंबर या खिलाड़ी की जानकारी किसी अन्य रजिस्ट्रेशन से मेल खा सकती है। इसे आयोजक की जाँच के लिए चिह्नित किया गया है।",
    awaitingReview:" रजिस्ट्रेशन आयोजक की समीक्षा की प्रतीक्षा में है।",
    captainWhatsAppLinkLabel:"WhatsApp पर कप्तान की पुष्टि भेजें",
    captainWhatsAppNote:"WhatsApp में संदेश भेजें। आयोजक आपके WhatsApp नंबर को रजिस्ट्रेशन में दर्ज कप्तान के मोबाइल नंबर से मिलाकर सत्यापित करेंगे। केवल संदेश खोलने से सत्यापन पूरा नहीं होगा। भुगतान अलग से जाँचा जाएगा।",
    missingEditCode:"रजिस्ट्रेशन प्राप्त हुआ, लेकिन सुरक्षा कुंजी नहीं मिली। आयोजकों से संपर्क करें।",
    directoryUnavailable:"टीम और खिलाड़ी सूची अभी उपलब्ध नहीं है। कृपया बाद में प्रयास करें।",
    noAnnouncements:"अभी कोई नई सूचना प्रकाशित नहीं हुई है।", noFixtures:"अभी कोई मैच समय-सारणी प्रकाशित नहीं हुई है।",
    noResults:"अभी कोई परिणाम प्रकाशित नहीं हुआ है।", match:"मैच", toBeAnnounced:"जल्द घोषित किया जाएगा",
    dateToBeAnnounced:"तारीख जल्द घोषित होगी", groundToBeAnnounced:"ग्राउंड जल्द घोषित होगा",
    schedulePending:"मैचों की तारीख और ग्राउंड तय होते ही समय-सारणी यहाँ दिखाई जाएगी।",
    groupA:"ग्रुप A", groupB:"ग्रुप B", groupC:"ग्रुप C", groupD:"ग्रुप D", playoffSemiFinals:"सेमीफाइनल", knockoutStage:"नॉकआउट", singleKnockoutTitle:"सीधा नॉकआउट", finalStage:"फाइनल",
    byeAdvance:"बाई — अगले राउंड में आयोजक टीम दर्ज करेंगे", winnerLabel:"विजेता", upcomingMatch:"आगामी मैच",
    winnerAdvancesTo:"अगले मैच में आयोजक टीम दर्ज करेंगे:", groupWinner:"ग्रुप का विजेता",
    captain:"कप्तान", confirmed:"पुष्ट", players:"कुल सदस्य (कप्तान सहित)", fatherLabel:"पिता", playerListPending:"खिलाड़ियों की सूची अभी उपलब्ध नहीं है।",
    teamA:"टीम A", teamB:"टीम B", vs:"बनाम",
    duplicateSameMobile:"एक ही मोबाइल नंबर",
    duplicateExactIdentity:"नाम, पिता का नाम और गाँव एक जैसे",
    duplicateSimilarIdentity:"एक ही गाँव में नाम और पिता के नाम मिलते-जुलते",
    duplicateSameRoster:"इसी टीम की सूची में दोहराई गई पहचान",
    noConfirmedTeams:"अभी तक कोई पुष्टि की गई {sport} टीम नहीं है।",
    confirmedTeamsAppear:"पुष्टि की गई टीमों और खिलाड़ियों की सूची यहाँ दिखाई देगी।",
    teamPlayersCount:"कुल {count} सदस्य (कप्तान सहित)", duplicateReviewFlag:" • ⚠ डुप्लिकेट समीक्षा आवश्यक",
    confirm:"पुष्टि करें", reject:"अस्वीकार करें", delete:"हटाएँ",
    captainVerificationLabel:"कप्तान का WhatsApp सत्यापन",
    verificationMethodLabel:"सत्यापन का तरीका",
    verificationMethodWhatsApp:"WhatsApp नंबर मिलाया",
    verificationMethodPhone:"फोन कॉल से पुष्टि",
    verificationMethodInPerson:"आमने-सामने पुष्टि",
    verificationMethodCommunity:"गाँव के प्रतिनिधि से पुष्टि",
    paymentVerificationLabel:"एंट्री फीस सत्यापन",
    verificationPending:"सत्यापन बाकी",
    verificationDone:"सत्यापित",
    verifyCaptainAction:"नंबर मिलाकर सत्यापित करें",
    undoCaptainVerification:"कप्तान सत्यापन हटाएँ",
    markPaymentVerified:"भुगतान प्राप्त सत्यापित करें",
    undoPaymentVerification:"भुगतान सत्यापन हटाएँ",
    confirmationBlocked:"पुष्टि से पहले कप्तान का WhatsApp नंबर और भुगतान दोनों सत्यापित करें।",
    noEntryFeeStatus:"फीस लागू नहीं", noEntryFeeHelp:"बालिका वॉलीबॉल टीमों के लिए रजिस्ट्रेशन निःशुल्क है; भुगतान सत्यापन आवश्यक नहीं है।", confirmationCaptainOnly:"बालिका वॉलीबॉल टीम की पुष्टि के लिए केवल कप्तान का WhatsApp नंबर सत्यापित करें।",
    captainMatchInstruction:"WhatsApp भेजने वाले का नंबर नीचे दर्ज कप्तान के मोबाइल से मिलाएँ।",
    captainVerifyDone:"कप्तान का WhatsApp नंबर सत्यापित कर दिया गया।",
    captainVerifyResetDone:"कप्तान का सत्यापन हटाया गया।",
    paymentVerifyDone:"एंट्री फीस प्राप्त होना सत्यापित कर दिया गया।",
    paymentVerifyResetDone:"भुगतान सत्यापन हटाया गया।",
    verificationUpdateFailed:"सत्यापन अपडेट नहीं हो सका: ",
    noRegistrations:"इस फ़िल्टर के लिए कोई रजिस्ट्रेशन नहीं मिला।",
    submittedIdentity:"जमा की गई खिलाड़ी जानकारी", possibleMatch:"संभावित पुराना रिकॉर्ड:",
    noMobileProvided:"मोबाइल नंबर नहीं दिया गया", unavailable:"उपलब्ध नहीं",
    noMobileOnRecord:"रिकॉर्ड में मोबाइल नंबर नहीं है", previousTeam:"पहली टीम",
    teamLabel:"टीम:", markDifferent:"अलग खिलाड़ी के रूप में चिह्नित करें",
    confirmDuplicate:"डुप्लिकेट की पुष्टि करें", noPendingDuplicates:"कोई लंबित डुप्लिकेट मामला नहीं है।",
    deleteTeamConfirm:"क्या आप इस टीम और इसके सभी खिलाड़ियों का रजिस्ट्रेशन स्थायी रूप से हटाना चाहते हैं? यह वापस नहीं किया जा सकेगा।",
    deleteTeamFailed:"टीम हटाई नहीं जा सकी: ", teamDeleted:"टीम रजिस्ट्रेशन और उससे जुड़े खिलाड़ी रिकॉर्ड हटा दिए गए।",
    teamDeleteSuccess:"टीम और उससे जुड़े खिलाड़ी रिकॉर्ड हटा दिए गए।",
    statusConfirmedAlert:"टीम की स्थिति अपडेट हो गई।", previewMode:"प्रीव्यू मोड: पुष्टि की गई टीमों को देखने और रजिस्ट्रेशन सक्रिय करने के लिए Supabase कनेक्ट करें।"
  },
  en: {
    brandSubtitle:"Pushkarna Premier League 2026", navHome:"Overview", navTeams:"Teams & Players",
    navFixtures:"Schedule", navResults:"Results", cricheroesNavLabel:"Cricket Live", cricheroesCardLabel:"View cricket live scores & tournament", cricheroesLiveEyebrow:"CRICKET LIVE CENTRE", cricheroesLiveTitle:"PPL-16 Cricket Live Centre", cricheroesLiveIntro:"Access the official PPL-16 cricket live match centre here.", cricheroesOpenFull:"View live matches", cricheroesLiveCardEyebrow:"OFFICIAL CRICHeroes MATCH CENTRE", cricheroesLiveCardTitle:"Mewad-Malwa Pushkarna Premier League • PPL-16", cricheroesLiveCardBody:"Visit the official CricHeroes tournament page to view live cricket matches and available scorecards.", cricheroesOpenFullLabel:"View live matches", cricheroesLiveCardNote:"Live match information will be available on CricHeroes. The link opens in a new tab.",
    cricketLiveSourceTag:"OFFICIAL SCORING: CRICHEROES", cricketLiveState:"1–3 JANUARY 2027", cricketLiveKicker:"MEWAD–MALWA PUSHKARNA PREMIER LEAGUE", cricketLiveTournamentName:"PPL-16 Cricket", cricketLiveTournamentDescription:"1–3 January 2027 • Mehro Ka Guda", cricketLiveHeroNote:"CricHeroes is the official scoring platform for PPL-16. Use the link above for live match updates and available scorecards.",
    cricketLiveDatesLabel:"TOURNAMENT DATES", cricketLiveDatesValue:"1–3 January 2027", cricketLiveScoringLabel:"SCORING PLATFORM", cricketLiveScoringValue:"CricHeroes", cricketLiveMobileLabel:"FOLLOW THE MATCH", cricketLiveMobileValue:"Live matches & scorecards",
    cricketLiveMatchesEyebrow:"MATCH UPDATES", cricketLiveMatchesTitle:"PPL-16 live matches", cricketLiveMatchState:"OFFICIAL CRICHeroes UPDATES", cricketLiveEmptyTitle:"View live matches and scorecards on CricHeroes", cricketLiveEmptyBody:"CricHeroes is the official scoring platform for PPL-16 cricket. Open the official live-match page for match status, live scores, ball-by-ball updates and available scorecards.", cricketLiveEmptyLink:"View live matches on CricHeroes ↗",
    cricketLiveOfficialEyebrow:"OFFICIAL TOURNAMENT", cricketLiveOfficialTitle:"PPL-16 on CricHeroes", cricketLiveOfficialBody:"View teams, fixtures, live scores and available scorecards on the official CricHeroes tournament page.", cricketLiveOfficialLink:"View full tournament ↗",
    navMobileAlerts:"Mobile Alerts", organiserLogin:"Organiser Login", openPplSpreadsheet:"Open PPL Spreadsheet ↗",
    registerTeam:"Register Team", registerSport:"Register Team",
    heroEyebrow:"Organised by: Mehro Ka Guda", heroDateLabel:"TOURNAMENT DATES", heroDateValue:"1–3 January 2027", heroRegisterCta:"Register a Team", heroScheduleCta:"View Match Schedule",
    memorialEyebrow:"In Remembrance",
    memorialTitle:"Late Shri Lakshmilal Ji Pushkarna",
    memorialSubtitle:"Dedicated to his revered memory",
    memorialDedicated:"Pushkarna Premier League 2026 (PPL-2026)",
    heroTitleHtml:"Pushkarna Premier League<br><em>2026 (PPL-2026)</em>",
    memorialLine:"In memory of Late Shri Lakshmilal Ji Pushkarna",
    artLabelHtml:"PUSHKARNA SAMAJ<br><strong>UNITY • SPORTS • PRIDE</strong>",
    heroDescription:"The official portal for Cricket, Volleyball, Shooting Ball and Girls’ Volleyball team registration, fixtures and results.",
    statRegisteredTeams:"Registered Teams", viewPlayersHint:"View players ↗", sportCricket:"Cricket", sportVolleyball:"Volleyball", sportVolleyballGirls:"Volleyball – Girls",
    sportShootingBall:"Shooting Ball", sectionTournament:"TOURNAMENT", sectionOurSports:"Our sports",
    cricketRule:"Minimum 11 players • Player mobile numbers required",
    volleyballRule:"Minimum 6 players", volleyballGirlsRule:"Girls’ teams • Minimum 6 players • No entry fee",
    shootingRule:"Minimum 7 players",
    entryInfoEyebrow:"ENTRY INFORMATION",
    entryInfoTitle:"Registration dates & entry fees",
    entryInfoIntro:"The official entry window and sport-wise fees for PPL-2026 are listed below.",
    entryPeriodLabel:"Registration period",
    entryPeriodDates:"1–15 December 2026",
    entryPeriodNote:"Team entries will be accepted from 1 December through 15 December 2026.",
    entryCricketLabel:"Cricket",
    entryVolleyballLabel:"Volleyball",
    entryVolleyballGirlsLabel:"Volleyball – Girls",
    entryShootingBallLabel:"Shooting Ball",
    entryFeeLabel:"Entry fee", entryFeeNoCharge:"No entry fee",
    paymentEyebrow:"PAYMENT & ENTRY CONFIRMATION",
    paymentTitle:"Pay the entry fee to either number below",
    paymentInstructions:"Scan either QR code below or pay the entry fee to the corresponding mobile number. After payment, share the payment details with the organisers.",
    paymentConfirmation:"Please note: Standard teams are confirmed after the complete player list and payment verification. Girls’ Volleyball registration is free; no entry fee is due for those teams.",
    paymentQrTitle:"Pay by UPI to 8947075154",
    paymentQrCaption:"Scan to pay",
    paymentQrPayee:"Payee: ROSHAN VYAS • UPI: 8947075154@yescred",
    paymentQrSanjayTitle:"Pay by UPI to 8107971532",
    paymentQrSanjayCaption:"SANJAY PUSHKARNA",
    paymentQrSanjayPayee:"Payee: SANJAY PUSHKARNA • UPI: 8107971532@ibl",
    announcementPaymentTitle:"Entry fee payment and team confirmation",
    announcementPaymentBody:"Deposit the entry fee to 8107971532 or 8947075154 and inform the organisers with the payment details. A team's entry will be confirmed only after the complete player list is received and the entry fee is paid.",
    announcementRegistrationTitle:"Team registration dates",
    announcementRegistrationBody:"Team registration for PPL-2026 will be open from 1 December to 15 December 2026. Teams are requested to complete registration within this period.",
    announcementFeesTitle:"Entry fees by competition category",
    announcementFeesBody:"Cricket: ₹1,100; Volleyball: ₹500; Shooting Ball: ₹500 per team. Girls’ Volleyball teams have no entry fee.",
    announcementSquadTitle:"Minimum players per team",
    announcementSquadBody:"Minimum total team size includes the captain: Cricket 11, Volleyball 6, Shooting Ball 7 and Volleyball – Girls 6. Every Cricket player, including the captain, must have a valid mobile number.",
    announcementDirectoryTitle:"Team and player directory",
    announcementDirectoryBody:"Teams confirmed by the organisers, along with their player lists, will be displayed on the portal under the respective sport.",
    announcementFixturesTitle:"Fixtures and results",
    announcementFixturesBody:"Match fixtures and results will be updated on the PPL-2026 portal once they are finalised.",
    sectionLatest:"LATEST", sectionUpdates:"Tournament updates", announcementsSectionIntro:"Official notices and important information for all PPL-2026 participants.",
    announcementsFallback:"Announcements will appear here after the tournament database is connected.",
    teamEntry:"TEAM ENTRY", teamRegistration:"Team registration",
    registrationIntro:"Save your 8-character team reference. The captain's 10-digit mobile number is the security key for team edits.",
    setupPending:"Registration setup pending",
    setupPendingHelp:"Connect the Supabase project URL and public anon key in app.js, then run the no-OTP database migration. Registration is disabled until the backend is connected.",
    captainMobileLabel:"Captain's mobile number (India)",
    sportLabel:"Sport", selectSport:"Select sport", teamNameLabel:"Team name", villageLabel:"Village", captainVillageLabel:"Captain's village",
    captainNameLabel:"Captain Name", captainFatherNameLabel:"Captain's father's name", playersHeading:"Players", addPlayer:"+ Add player",
    submitTeam:"Check & submit team", saveEditDetails:"Keep these two team details safe",
    registrationReference:"Registration Ref:", privateEditCode:"Security Key (captain mobile):", copyCode:"Copy key",
    editCodeHelp:"The security key is the captain's 10-digit mobile number. Keep both the reference and number private.",
    alreadyRegistered:"Already registered? Edit your team or add players",
    editLookupIntro:"Enter the 8-character registration reference and the captain's 10-digit mobile number to edit this team.",
    registrationReferenceLabel:"Registration Ref (8 characters)", privateEditCodeLabel:"Security Key (10-digit mobile)",
    loadMyTeam:"Load my team", sportPrefix:"Sport:", confirmedEditNotice:". Changes to a confirmed team go back to Pending until an organiser reviews them.",
    captainEditRosterDefault:"Minimum total team members (captain included): Cricket 11, Volleyball 6, Shooting Ball 7 and Volleyball – Girls 6. Every Cricket player must have a mobile number.",
    noSportRosterHelp:"Minimum total team members (captain included): Cricket 11, Volleyball 6, Shooting Ball 7 and Volleyball – Girls 6. Girls’ Volleyball has no entry fee. Every Cricket player must provide a mobile number.",
    saveTeamChanges:"Save team changes", restrictedAccess:"RESTRICTED ACCESS",
    organiserLoginIntro:"This area is for authorised PPL tournament organisers only.", adminEmailLabel:"Admin email",
    passwordLabel:"Password", signIn:"Sign in", backToPortal:"Back to portal",
    directoryEyebrow:"DIRECTORY", registeredTeams:"Teams & Players",
    directoryIntro:"Public team directory. Personal mobile numbers are never displayed.",
    directoryPrivacy:"View team names and captain details in Teams. The separate Players List groups players by team.",
    directoryTeamsTab:"Teams", directoryPlayersTab:"Players List",
    teamSearchPlaceholder:"Search team name, captain or village", allTeams:"All teams",
    playerSearchPlaceholder:"Search player, father's name or village",
    playerDirectoryHint:"Players are grouped by team. The captain is included and marked as \"Captain\".",
    teamCaptain:"Captain", teamMemberCount:"{count} members (including captain)", girlsRosterPendingShort:"List pending", girlsRosterPendingBadge:"Player list pending", girlsRosterPublicPending:"The complete player list has not yet been received. The captain’s details are shown.",
    noTeamSearchResults:"No teams match this search.", noPlayerSearchResults:"No players match this filter.",
    directoryTeamCount:"{count} teams", playerDirectorySummary:"{players} players • {teams} teams",
    directoryTranslationUnavailable:"Some names could not be converted; their original entries are shown.",
    directoryTranslationNoCredits:"Hindi Automatic is temporarily unavailable because the Sarvam API has no credits. Replenish the Sarvam credits, then refresh the portal to generate the remaining names.",
    adminManagementTitle:"Manage teams and players", adminQueueTitle:"Registration status and pending work", adminQueueIntro:"Select a count to view the teams that need attention.", adminNeedsAttention:"Teams needing attention", adminQueueAll:"All teams", adminQueueCaptainPending:"Captain verification pending", adminQueuePaymentPending:"Entry fee pending", adminQueueReady:"Ready to confirm", adminQueueConfirmed:"Confirmed teams", adminQueueViewHint:"View matching teams", adminManagementIntro:"Edit team and captain details. View, edit or remove players within each team.",
     adminVolleyballTeamTitle:"Add a Volleyball team", adminVolleyballTeamIntro:"Enter the complete roster with at least 6 members including the captain. The team will be created as Pending and can be confirmed after verification.", adminVolleyballTeamName:"Team name", adminVolleyballVillage:"Village", adminVolleyballCaptainName:"Captain name", adminVolleyballCaptainFather:"Captain’s father’s name", adminVolleyballCaptainPhone:"Captain’s mobile number", adminVolleyballRosterTitle:"Player list (at least 5 players in addition to the captain)", adminVolleyballPlayerName:"Player name", adminVolleyballPlayerFather:"Father’s name", adminVolleyballPlayerVillage:"Village", adminVolleyballPlayerMobile:"Mobile number (optional)", adminVolleyballAddPlayer:"Add another player", adminVolleyballRemovePlayer:"Remove player", adminVolleyballSubmit:"Add Pending Volleyball team", adminVolleyballCreating:"Adding Volleyball team…", adminVolleyballCreated:"Volleyball team added as Pending. Verify the captain and entry fee before confirming it.", adminVolleyballFailed:"Could not add the Volleyball team: ", adminVolleyballFivePlayers:"A Volleyball team needs at least five player entries in addition to the captain.", adminVolleyballPlayerInvalid:"Enter a valid name, father’s name and village for every player. A hyphen or dash alone is not a valid father’s name.", adminVolleyballMobileInvalid:"A player mobile number is invalid.", adminVolleyballDuplicateMobile:"The captain’s and players’ mobile numbers must be unique.", adminVolleyballPlayerMax:"A team can have up to 40 player records.",
     girlsPendingTeamTitle:"Confirm a Girls’ Volleyball team", girlsPendingTeamIntro:"Add the team to the confirmed list now. Add its player list later. Girls’ Volleyball has no entry fee.", girlsPendingTeamName:"Team name", girlsPendingVillage:"Village", girlsPendingCaptainName:"Captain name", girlsPendingCaptainFather:"Captain’s father’s name", girlsPendingCaptainPhone:"Captain’s mobile number", girlsPendingTeamCreate:"Add confirmed team", girlsPendingTeamCreating:"Adding team…", girlsPendingTeamCreated:"Girls’ Volleyball team added as Confirmed. Its player list is still pending.", girlsPendingTeamFailed:"Could not add the team: ",
     girlsRosterLabel:"Player list", girlsRosterPendingShort:"List pending", girlsRosterPendingBadge:"Player list pending", girlsRosterPublicPending:"The complete player list has not yet been received. The captain’s details are shown.", girlsRosterAdminPendingCount:"Captain recorded • Player list pending", girlsRosterReceived:"List received", girlsRosterMarkReceived:"Mark player list received", girlsRosterMarkPending:"Reopen as pending", girlsRosterMarkReceivedDone:"Girls’ Volleyball player list marked as received.", girlsRosterMarkPendingDone:"Girls’ Volleyball player list moved back to pending.", girlsRosterMarkFailed:"Could not update player-list status: ", girlsRosterNeedPlayers:"Add at least five additional player records before marking the list as received.",
    adminTabManagement:"Teams & Players", adminTabCaptainUpdates:"Captain Updates",
    adminPendingReviewsTitle:"Organiser review required", adminPendingReviewsIntro:"Open either queue to review and resolve its pending items.", adminPendingCaptainLabel:"Captain Updates", adminPendingDuplicateLabel:"Duplicate Players", adminReviewOpen:"Review now",
    captainUpdatesTitle:"Captain-submitted updates", captainUpdatesIntro:"All team and player changes submitted by captains appear here. This queue refreshes automatically every 60 seconds.", captainUpdatesCount:"{count} updates awaiting approval", captainUpdatesEmpty:"There are no captain-submitted updates awaiting approval.", captainUpdatesSubmitted:"Submitted", captainUpdatesChanges:"Changed details", captainUpdatesTeamName:"Team name", captainUpdatesCaptain:"Captain name", captainUpdatesFatherName:"Father’s name", captainUpdatesVillage:"Village", captainUpdatesPhone:"Mobile number", captainUpdatesRosterOnly:"A player-list update has been submitted.", captainUpdatesProposedPlayers:"Proposed player list", captainUpdatesNoPlayers:"There are no separate player entries in this proposal.", refreshCaptainUpdatesLabel:"Refresh now",
    adminTabTranslations:"Translation Corrections",
    adminPlayerFinderTitle:"Search players by name for possible duplicates", adminPlayerFinderIntro:"Enter a player name in Hindi or English. The search checks both scripts and includes captains. Results show the team, sport, father’s name, village and mobile number. A name match alone does not confirm a duplicate.",
    adminPlayerFinderNameLabel:"Player name (Hindi or English)", adminPlayerFinderSportLabel:"Sport", adminPlayerFinderAllSports:"All sports",
    adminPlayerFinderSearchPlaceholder:"E.g. रोहन / Rohan", adminPlayerFinderSubmit:"Search player names", adminPlayerFinderClear:"Clear",
    adminPlayerFinderReady:"Enter a player name to search.", adminPlayerFinderTooShort:"Enter at least two characters.", adminPlayerFinderSearching:"Searching player names in Hindi and English…",
    adminPlayerFinderResultsCount:"Found {count} possible matches. Review names found in the same sport first.", adminPlayerFinderNoMatches:"No matching player names were found.", adminPlayerFinderNoRecords:"No player records are available.",
    adminPlayerFinderCrossLanguageUnavailable:"Script conversion was unavailable; the search used original names and previously saved transliterations only.",
    adminPlayerFinderMatchExact:"Exact name match", adminPlayerFinderMatchContains:"Name contains search", adminPlayerFinderMatchSimilar:"Similar spelling",
    adminPlayerFinderHindi:"Hindi name", adminPlayerFinderEnglish:"English name", adminPlayerFinderSameSport:"Other matches in this sport",
    adminPlayerFinderCaptain:"Captain", adminPlayerFinderPlayer:"Player", adminPlayerFinderFather:"Father’s name", adminPlayerFinderVillage:"Village", adminPlayerFinderMobile:"Mobile", adminPlayerFinderTeam:"Team",
    adminDuplicateScanTitle:"Scan all existing players for duplicates", adminDuplicateScanIntro:"Opening the Duplicate Players tab compares players and captains within the same sport. It checks valid mobile numbers on their own, and same or similar first name + father’s name even when surnames differ. Father’s name + village is only a low-priority review signal when the player names are clearly different; matching father and village alone is not enough when the names are the same or similar. This is a review report only; no records will be changed.",
    adminDuplicateScanSportLabel:"Choose sport", adminDuplicateScanAllSports:"All sports", adminDuplicateScanButton:"Scan all players", adminDuplicateScanClear:"Clear report",
    adminDuplicateScanReady:"Run the scan to find possible duplicates in existing entries.", adminDuplicateScanRunning:"Comparing existing player records…",
    adminDuplicateScanNoRecords:"No active player or captain records were found to scan.", adminDuplicateScanNoMatches:"No possible duplicates were found for the selected sport using these combinations.",
    adminDuplicateScanResultsCount:"Found {count} possible duplicate pairs among {records} records. {open} need review and {reviewed} are confirmed Not Duplicate. Showing {shown} pairs.",
    adminDuplicateOpenSectionTitle:"Possible duplicates awaiting review", adminDuplicateReviewedSectionTitle:"Confirmed as Not Duplicate",
    adminDuplicateReviewButton:"Confirm Not Duplicate", adminDuplicateReviewedBadge:"Confirmed Not Duplicate", adminDuplicateReopenButton:"Reopen for review",
    adminDuplicateReviewSaved:"Decision saved.", adminDuplicateReviewReopened:"Pair reopened for review.",
    adminDuplicateScanTranslationNote:"Hindi and English names are also compared using available saved transliterations. Where a transliteration is unavailable, the original name is compared.",
    adminDuplicateReasonNameFatherVillage:"Same name + father’s name + village", adminDuplicateReasonNameFather:"Same name + father’s name",
    adminDuplicateReasonGivenNameFather:"Same first name + same father’s name (surname may differ)",
    adminDuplicateReasonGivenVillage:"Same first name + same village (father’s name or surname may differ; review required)",
    adminDuplicateReasonFatherVillageOnly:"Same father’s name + same village (clearly different player names)",
    adminDuplicateReasonNameVillage:"Same name + village", adminDuplicateReasonNameMobile:"Same name + mobile", adminDuplicateReasonMobile:"Same mobile number",
    adminDuplicateReasonSimilarFatherVillage:"Similar name + same father’s name + village", adminDuplicateReasonSimilarFather:"Similar name + same father’s name",
    adminDuplicateReasonSimilarVillage:"Similar name + same village", adminDuplicatePreviouslyConfirmed:"Previously confirmed as duplicate",
    adminDuplicateLevelVeryHigh:"Very high likelihood", adminDuplicateLevelHigh:"High likelihood", adminDuplicateLevelMedium:"Review required",
    adminDuplicateSameTeam:"Same team", adminDuplicateStatusLabel:"Status",
    adminDuplicateQueueTitle:"Duplicate registrations flagged for review", adminDuplicateQueueIntro:"Possible duplicates identified during registration or player-list updates appear here for organiser review.",
    adminTabDuplicates:"Duplicate Players",
    adminTabWhatsapp:"WhatsApp List",
    adminTabAnnouncements:"Website Notice",
    websiteAnnouncementPanelTitle:"Website announcement approval",
    websiteAnnouncementIntro:"Publish this short notice on the website only after you have posted the full announcement in the WhatsApp group.",
    websiteAnnouncementWhatsAppReminder:"First post the complete message in the All Samaj WhatsApp group. Then approve publication on the website using the button below.",
    websiteAnnouncementDraft:"Draft • hidden from the public website",
    websiteAnnouncementLive:"Published • visible on the public website",
    websiteAnnouncementApprove:"Approve & Publish on Website",
    websiteAnnouncementHide:"Hide from Website",
    websiteAnnouncementPublishing:"Publishing…",
    websiteAnnouncementHiding:"Hiding…",
    websiteAnnouncementConfirmPublish:"Have you posted the full announcement in the All Samaj WhatsApp group? Approving will publish the short notice on the PPL website.",
    websiteAnnouncementConfirmHide:"Do you want to hide this notice from the public PPL website?",
    websiteAnnouncementPublished:"The notice is now published on the PPL website.",
    websiteAnnouncementHidden:"The notice has been hidden from the website and remains a draft.",
    websiteAnnouncementUnavailable:"The announcement draft was not found. Please contact the organiser.",
    websiteAnnouncementExpired:"48 hours complete • banner is no longer visible on the website",
    websiteAnnouncementRepublish:"Publish again for 48 hours",
    girlsVolleyBannerEyebrow:"SPECIAL ANNOUNCEMENT • 48 HOURS",
    girlsVolleyBannerTitle:"A special opportunity for girls!",
    girlsVolleyBannerBody:"PPL-16 is inviting girls’ volleyball teams this year. There is no entry fee for girls’ teams.",
    girlsVolleyBannerCta:"Register a girls’ volleyball team",
    girlsVolleyPopupTag:"SPECIAL ANNOUNCEMENT • PPL-16",
    girlsVolleyPopupClose:"Close",
    websiteAnnouncementSaveFailed:"Could not update the announcement: ",
    publicGirlsVolleyAnnouncementTitle:"Free registration for girls’ volleyball teams",
    publicGirlsVolleyAnnouncementBody:"PPL-16 is inviting girls’ volleyball teams this year. Registration for all girls’ teams will be completely free. Families across the community are encouraged to support their daughters in participating. Organiser: Pushkarna Samaj – Mehro Ka Guda.",
    whatsappEntryTitle:"WhatsApp Entry List",
    whatsappEntryIntro:"Confirmed entries are shown by default. Choose entries by fee received, team list received, or both. Copy the list and paste it into your WhatsApp group.",
    whatsappEntryStatusLabel:"Include entries",
    whatsappEntryConfirmed:"Confirmed entries only (Default)",
    whatsappEntryFeeReceivedOnly:"Entry fees received only",
    whatsappEntryTeamListReceivedOnly:"Team list received only",
    whatsappEntryAllReceived:"All entries received",
    whatsappProgressTeamReceived:"Team list received",
    whatsappProgressFeeReceived:"Entry fee received",
        whatsappProgressFeePending:"Entry fee pending",
    whatsappProgressRosterPending:"Team list pending",
    whatsappProgressNoFee:"No entry fee",
    whatsappEntryRefresh:"Refresh list",
    whatsappEntryRefreshing:"Refreshing…",
    whatsappEntryCopy:"Copy for WhatsApp",
    whatsappEntryCopied:"List copied. Paste it into a WhatsApp group.",
    whatsappEntryCopyManual:"The list is selected. Press Ctrl+C to copy it.",
    whatsappEntryRefreshed:"The entry list has been refreshed from the live portal.",
    whatsappEntryRefreshFailed:"The entry list could not be refreshed.",
    whatsappEntryEmpty:"No entries yet",
    whatsappEntryCount:"Cricket: {cricket} • Volleyball: {volleyball} • Shooting Ball: {shooting} • Volleyball – Girls: {volleyballGirls}",
    adminTranslationsTitle:"Translation Corrections",
    adminTranslationTabTeam:"Team Name",
    adminTranslationTabPlayer:"Player Name",
    adminTranslationTabFather:"Father Name",
    adminTranslationTabVillage:"Village Name",
    adminTranslationsIntro:"Choose a name category, then correct its Hindi or English version. A correction applies to every occurrence of that exact original text.",
    adminTranslationsSearchPlaceholder:"Search original names or translations",
    adminTranslationOriginal:"Original name", adminTranslationHindi:"Hindi", adminTranslationEnglish:"English",
    adminTranslationNotGenerated:"Not generated yet", adminSaveTranslation:"Save",
    adminTranslationAuto:"Automatic", adminTranslationCorrected:"Manually corrected",
    adminTranslationSaved:"Translation correction saved.", adminTranslationSaveFailed:"Could not save correction: ",
    adminTranslationsLoadFailed:"Could not load translation list: ", adminTranslationCount:"{count} names",
    adminNoTranslations:"No names found.",
    adminSportLabel:"Sport", adminSportAll:"All sports", adminSearchLabel:"Search", adminSearchPlaceholder:"Search team, captain or player",
    adminEditTeam:"Edit team", adminManagePlayers:"Manage players", adminEditPlayer:"Edit", adminDeletePlayer:"Remove",
    adminAddPlayer:"Add player", adminAddPlayersTitle:"Add players to team", adminAddAnotherPlayer:"Add another player",
    adminAddPlayersHint:"You can add one or more players in a single save. A mobile number is mandatory for every Cricket player.",
    adminPlayersAdded:"Players added to the team.", adminAddPlayersFailed:"Could not add players: ",
    captainChangePending:"Your team update has been sent to the organisers for approval. The existing confirmed team and live roster will remain visible until it is approved.",
    captainChangeReview:"Captain-submitted update — review pending",
    captainChangeReviewHint:"The current live roster remains unchanged until an organiser approves this proposed update.",
    captainChangeApprove:"Approve update", captainChangeReject:"Reject update",
    captainChangeApproveConfirm:"Approve the captain's proposed team and player changes?",
    captainChangeRejectConfirm:"Reject this proposed update? The current live team and roster will remain unchanged.",
    captainChangeApproved:"Team update approved. The team's confirmation and original WhatsApp-list position are preserved.",
    captainChangeRejected:"Update rejected. The live team and roster remain unchanged.",
    adminMaxPlayersReached:"A team can have a maximum of 40 player entries.",
    adminTeamName:"Team name", adminTeamSport:"Sport", adminCaptainName:"Captain name", adminCaptainFatherName:"Captain's father's name",
    adminVillage:"Village", adminCaptainMobile:"Captain mobile number", adminStatusLabel:"Status",
    adminPlayerName:"Player name", adminFatherName:"Father's name", adminPlayerMobile:"Mobile number",
    adminOriginalTextNote:"The original registration text is shown here. The public directory displays it in the selected language script.",
    adminSave:"Save changes", adminCancel:"Cancel", adminEditorTeamTitle:"Edit team details",
    adminEditorPlayerTitle:"Edit player details", adminPlayersCount:"{count} players", adminNoPlayers:"There are no separate player entries for this team.",
    adminFilterEmpty:"No teams match these filters.", adminSaveSuccess:"Changes saved successfully.", adminDeletePlayerConfirm:"Remove this player from the team, even if the team drops below its minimum roster size? Admin-only action. This cannot be undone.",
    adminPlayerDeleteSuccess:"Player removed.", adminMobileError:"Enter a valid Indian mobile number.", adminPlayerMobileError:"Mobile number must contain 10 to 15 digits.",
    matchDay:"TOURNAMENT SCHEDULE", fixturesTitle:"Match Schedule", fixturesIntro:"Browse matches by date and ground, with their times and rounds; groups are shown where applicable.", fixturesFallback:"The match schedule will be published here.",
    fixtureDateLabel:"Tournament dates", fixtureDateValue:"1–3 January 2027", fixtureDateNote:"Matches across all four competition categories will be held during these dates.",
    groundsLabel:"Grounds", groundLocationLabel:"Location", openGroundMap:"Open map", matchesLabel:"Planned matches",
    cricketGroundsInfo:"Maa Sukhdevi Khel Stadium Bedla|Maharana Pratap Khelgaon Stadium - A|Maharana Pratap Khelgaon Stadium - B|Royal Kheda Stadium|Royal Kheda Stadium - B", cricketMatchesInfo:"49 matches (50 teams)",
    volleyballGroundsInfo:"Ground A - Mehro Ka Guda|Ground B - Mehro Ka Guda", volleyballMatchesInfo:"34 matches (35 teams)", volleyballGirlsMatchesInfo:"4-team knockout • 3 matches",
    shootingGroundsInfo:"Shootingball Ground Mehro ka Guda", shootingMatchesInfo:"15 matches (16 teams)",
    bracketTitle:"Tournament bracket", bracketPending:"The bracket has not been published yet. Organisers should set team order and BYE positions in the relevant Tournament Setup tab, then choose Apply changes to portal.", girlsBracketPending:"The Girls’ Volleyball knockout draw will be published here once team entries are confirmed and the match schedule is finalised.",
slotLabel:"Slot",
    liveScores:"LIVE SCORES", resultsTitle:"Results & Knockout Brackets", resultsIntro:"Follow match scores, winners and knockout progress here. Official results will appear on this page once published.", resultsFallback:"Match results and group brackets will be published here.",
    adminPanel:"Admin panel", adminIntro:"Review, confirm, reject or delete registrations. The private management spreadsheet can also update or delete the same database records.",
    allStatuses:"All statuses", statusPending:"Pending", statusConfirmed:"Confirmed", statusRejected:"Rejected",
    duplicatePlayers:"Potential duplicate players", duplicatePrivacy:"Only organisers can view these identity details. Duplicate checks apply within the same sport only; the same player or mobile number across different sports is allowed.",
    noDuplicateCases:"No duplicate cases loaded.", organiserSignOut:"Logout",
    entryTabLabel:"Entry & Payments", entryRegisterTitle:"Provisional Team Entries & Payments", entryRegisterIntro:"Reserve a team name now. The complete player list can be submitted by 15 December 2026.",
    entryRefresh:"Refresh", entryExpected:"Total expected fees", entryCollected:"Receipts recorded in ledger", entryOutstanding:"Outstanding (excluding legacy records)", entryLegacyReconcile:"Historical receipts to reconcile", entryRoshan:"Received by Roshan", entrySanjay:"Received by Sanjay",
    entryCreateHeading:"Add a provisional team entry", entryCreateIntro:"Only the team name and sport are required now. Provisional entries stay out of the public team directory.",
    entrySportLabel:"Sport", entrySportPlaceholder:"Select sport", entryTeamNameLabel:"Team name", entryVillageLabel:"Village (optional)", entryContactNameLabel:"Contact person (optional)", entryContactPhoneLabel:"Mobile number (optional)", entryNotesLabel:"Notes",
    entryCreateSubmit:"Save provisional entry", entryFeeSelectSport:"Choose a sport to see its entry fee.", entryFeeForSport:"Entry fee for this sport: {fee}",
    entryCreating:"Saving entry…", entryCreated:"Provisional team entry saved.", entryCreateFailed:"Could not save the provisional entry: ",
    entryPaymentHeading:"Record a payment", entryPaymentIntro:"Record a receipt here only when money has actually been received. Unpaid fees accepted at an organiser’s risk must be recorded separately against the team entry.",
    entryRiskSummaryLabel:"Outstanding at organiser’s risk", entryRiskSummaryNote:"Included in the outstanding balance; excluded from collected payments.", entryRiskOwnerPlaceholder:"Select responsible organiser", entryRiskAmountLabel:"Amount assigned (₹)", entryRiskAssign:"Assign risk", entryRiskAssigning:"Saving responsibility…", entryRiskAssigned:"Organiser responsibility recorded. The amount remains outstanding.", entryRiskAssignFailed:"Could not record organiser responsibility: ", entryRiskConvert:"Convert to organiser’s risk", entryRiskConvertConfirm:"Convert the {amount} receipt into an outstanding responsibility assigned to {owner}? The receipt will be reversed and excluded from collected totals.", entryRiskConverted:"Receipt converted to organiser’s risk. The original receipt was reversed and the amount remains outstanding.", entryRiskConvertFailed:"Could not convert the receipt to organiser’s risk: ", entryRiskHistoryHeading:"Entries at organiser’s risk", entryRiskHistoryIntro:"These amounts have not been received. When a genuine payment is recorded, the responsibility will be reduced or settled automatically.", entryRiskHistoryEmpty:"No entries are currently assigned to an organiser’s risk.", entryRiskSettled:"Settled", entryRiskOutstanding:"Outstanding", entryRiskResponsible:"Responsible organiser", entryRiskRemaining:"Risk remaining", entryRiskSourceReceipt:"Converted from receipt",
    entryPaymentAllocationLabel:"Payment allocation",
    entryPaymentAllocationAssigned:"For an existing team entry",
    entryPaymentAllocationUnassigned:"Team has not registered yet (Unassigned)",
    entryUnassignedSportLabel:"Sport",
    entryUnassignedTeamNameLabel:"Team name (for matching later)",
    entryUnassignedTeamNameRequired:"Enter the team name so this receipt can be matched later.",
    entryUnassignedPaymentHint:"This receipt will be recorded without creating a team entry. The team name is saved as a reference so the organiser can match it after full registration.",
    entryUnassignedHeading:"Unassigned Payments",
    entryUnassignedIntro:"The organiser can assign these receipts to the correct team after its full registration is submitted.",
    entryUnassignedEmpty:"There are no unassigned payments.",
    entryUnassignedSelectTeam:"Assign this payment to which Pending team?",
    entryUnassignedAssignButton:"Assign to team",
    entryUnassignedAssigning:"Assigning…",
    entryUnassignedAssignSuccess:"Payment assigned to the team.",
    entryUnassignedAssignFailed:"Could not assign payment: ",
    entryUnassignedNoTeams:"There is no eligible Pending team for this sport yet.",
    entryUnassignedPaymentSaved:"Unassigned payment receipt saved.",
    entrySelectLabel:"Select team entry", entrySelectPlaceholder:"Select an entry to record payment", entryAmountLabel:"Amount received (₹)", entryCollectorLabel:"Who received the money?", entryPaymentModeLabel:"Payment mode", entryPaymentDateLabel:"Payment date and time",
    entryTransactionReferenceLabel:"UTR / Transaction ID (optional)", entryPaymentNotesLabel:"Notes (optional)", entryPaymentSubmit:"Save payment", entryPaymentSaving:"Saving payment…",
    entryPaymentSelectHint:"Select a provisional team entry before recording a payment.",
    entryPaymentBalanceHint:"Entry fee: {fee} • Received so far: {received} • Balance: {balance}",
    entryPaymentSaved:"Payment receipt saved.", entryPaymentSaveFailed:"Could not save payment: ",
    entryListHeading:"Provisional team entries", entryListIntro:"When a full team registration is submitted, link the matching Pending portal team to its provisional entry.",
    entryPaymentsHistoryHeading:"Complete payment history", entryPaymentsHistoryIntro:"Review every receipt, who received it, and any reversals.",
    entryEmpty:"No provisional team entries yet.", entryPaymentHistoryEmpty:"No payment receipts recorded yet.", entryNoPendingTeams:"There are no Pending full registrations for this sport to link.",
    entryPaymentUnpaid:"Unpaid", entryPaymentPartial:"Partially paid", entryPaymentPaid:"Paid in full", entryPaymentNotRequired:"No fee", entryPaymentWithdrawn:"Withdrawn", entryPaymentLegacyUnreconciled:"Historical payment receipts need reconciliation", entrySourceProvisional:"Provisional name reservation", entrySourceTeamRegistration:"Full team registration", entryRecordTeamPayment:"Record payment",
    entryRosterPending:"Team list pending", entryRosterReceived:"Full team linked", entryRosterDue:"Team list due: {date}", entryLinkedTeam:"Portal team: {team} • Status: {status}", entryNoPendingTeams:"There is no Pending full team registration in this sport to link.", entryCreatedAt:"Entry date",
    entrySelectTeamToLink:"Select the Pending full team registration to link", entryLinkTeam:"Link team", entryLinking:"Linking team…", entryLinkSuccess:"Full team registration linked.", entryLinkFailed:"Could not link team: ",
    entryCollectorPlaceholder:"Select recipient", entryPaymentModePlaceholder:"Select payment mode", entryReceivedBy:"Received by", entryPaymentModeUPI:"UPI", entryPaymentModeCash:"Cash", entryPaymentModeBank:"Bank transfer", entryPaymentModeOther:"Other",
    entryReversePayment:"Reverse receipt", entryReversePrompt:"Enter the reason for reversing this receipt:", entryReverseConfirm:"Reverse this payment record? It will not be deleted; the reversal will remain in the ledger.",
    entryReverseDone:"Payment receipt reversed.", entryReverseFailed:"Could not reverse payment: ", entryPaymentReversed:"Reversed", entryPaymentReceived:"Received",
    entryCloseDuplicate:"Close duplicate reservation", entryCloseDuplicateConfirm:"Close this provisional reservation? It will be marked Withdrawn, not deleted. Any reversed payment receipt will remain in payment history.", entryCloseDuplicateDone:"Provisional reservation closed. Payment history retained.", entryCloseDuplicateFailed:"Could not close provisional reservation: ",
    entryTableDate:"Date & time", entryTableTeam:"Team", entryTableSport:"Sport", entryTableAmount:"Amount", entryTableCollector:"Received by", entryTableMode:"Mode / UTR", entryTableStatus:"Status", entryTableAction:"Action",
    entrySummaryByCollector:"Collections by recipient", entryBalanceLabel:"Balance", entryReceivedLabel:"Received", entryFeeLabel:"Fee", entryLedgerManaged:"This team's payments are managed through the Entry & Payments ledger.",
    footerSubtitle:"Pushkarna Premier League 2026", footerSupport:"In memory of Late Shri Lakshmilal Ji Pushkarna • Organised by: Mehro Ka Guda",
    duplicateModalIntro:"These entries may match existing player records. An organiser should review them before approval.",
    submitForReview:"Submit for organiser review",
    captainMobileDynamic:"Captain's mobile number (India)", minPlayers:"At least {count} total team members are required, including the captain. Enter {additional} other players.",
    cricketEveryMobile:"Every Cricket player must have a valid mobile number.",
    playerMobileOptional:"Player mobile numbers are optional for the other sports.",
    playerName:"Player name", fatherName:"Father's name", playerVillage:"Village",
    playerMobileRequired:"Mobile number (required)", playerMobileOptionalLabel:"Mobile (optional)",
    removePlayer:"Remove player", loadingTeam:"Loading team…",
    checkingEditCode:"Verifying security key…",
    needRegistrationAndCode:"Enter the registration reference and captain's 10-digit mobile number.",
    loadedTeam:"Team loaded. Current status: {status}. Review your details and save your changes.",
    loadFailed:"Could not load the team.", enterCaptainMobile:"Enter a valid 10-digit Indian captain mobile number.",
    editMinimumError:"{sport} requires at least {count} total team members, including the captain. Add {additional} more player(s) besides the captain before saving.",
    completePlayerFields:"Complete every player's name, father's name and village.",
    cricketMobileError:"Cricket requires a valid mobile number for every player (10 to 15 digits).",
    invalidPlayerMobile:"Enter a valid mobile number. 0000000000 and numbers made of one repeated digit are not accepted.",
    mobileAlreadyCaptain:"This number is already entered for captain {name}. Each team member must have a different number.",
    mobileAlreadyPlayer:"This number is already entered for {name} in this team. Enter a different number for each player.",
    duplicateMobileMessage:"The same mobile number is entered twice: {first} and {second}. Each team member must have a different number.",
    invalidMobileForPerson:"The mobile number for {name} is not valid. Enter a correct number.",
    anotherPlayer:"another player",
    repeatedMobile:"A player mobile number is repeated within this team. Please check the roster.",
    savingChanges:"Saving changes…", checkingDuplicates:"Updating team and checking player duplicates…",
    changesSaved:"Changes saved successfully. The team now has {count} total members, including the captain. Status: {status}. An organiser must review the updated team before confirmation.",
    duplicateFlagNotice:" Potential duplicate players have been flagged for organiser review.",
    copied:"Copied", selectCopyCode:"Select and copy the captain's mobile number. This is the security key.",
    supabaseNotConfigured:"Supabase is not configured.", signingIn:"Signing in…",
    notAdmin:"This account is not registered as a PPL administrator.", organiserSignedIn:"Organiser signed in.",
    admin:"Admin", mobileAlertsEyebrow:"ORGANISER SETTINGS", mobileAlertsTitle:"New Registration Mobile Alerts", mobileAlertsIntro:"Manage browser notifications for new PPL-2026 registrations on this device. Each organiser device must enable alerts separately.", mobileAlertsEnable:"Enable alerts on this device", mobileAlertsTest:"Send test notification", mobileAlertsDisable:"Disable alerts on this device", mobileAlertsDeviceNote:"Alerts will be delivered only to devices where an authorised organiser has enabled notifications.", mobileAlertsBack:"Back to Admin", mobileAlertsFree:"Free browser alerts", mobileAlertsInitialStatus:"Enable or test alerts for this device here.", supabaseNotConnected:"Supabase is not connected. Registration is currently in preview mode.",
    enterValidCaptainPhone:"Enter a valid 10-digit Indian mobile number. Numbers such as 0000000000 are not accepted.",
    registrationMinimumError:"{sport} requires at least {count} total team members, including the captain. Add {additional} more player(s) besides the captain.",
    completeAllPlayerDetails:"Complete every player's name, father's name and village.",
    cricketRegistrationMobile:"Cricket requires a valid mobile number for every player (10 to 15 digits).",
    invalidMobileFormat:"Each entered mobile number must contain 10 to 15 digits. Leave it blank for other sports.",
    repeatedPlayerMobile:"A mobile number is repeated within this team. Check the player entries.",
    completeTeamDetails:"Complete all team details before submission.",
    captainFatherRequired:"Enter the captain's father's name.", invalidFatherName:"Enter an actual father's name. Placeholders such as a dash (-), dots (..), N/A or Unknown are not accepted.",
    checkingSubmit:"Checking and submitting…", checkingPlayerRecords:"Checking player records across all four competition categories…",
    registrationReceived:"Registration received. Reference: {code}.",
    duplicatePending:"A mobile number or player detail may match another registration. It has been flagged for organiser review.",
    awaitingReview:" Your registration is awaiting organiser review.",
    captainWhatsAppLinkLabel:"Confirm captain details on WhatsApp",
    captainWhatsAppNote:"Send the WhatsApp message. Organisers will compare the sender's WhatsApp number with the captain mobile number entered in this registration. Opening the chat alone does not complete verification. Payment is checked separately.",
    missingEditCode:"Registration was received, but the security key was not returned. Contact the organisers.",
    directoryUnavailable:"Team and player directory is temporarily unavailable. Please try again later.",
    noAnnouncements:"No published announcements yet.", noFixtures:"No published fixtures yet.",
    noResults:"No published results yet.", match:"Match", toBeAnnounced:"To be announced",
    dateToBeAnnounced:"Date to be announced", groundToBeAnnounced:"Ground to be announced",
    schedulePending:"The schedule will appear here as soon as match dates and grounds are assigned.",
    groupA:"Group A", groupB:"Group B", groupC:"Group C", groupD:"Group D", playoffSemiFinals:"Semi-finals", knockoutStage:"Knockout", singleKnockoutTitle:"Single Knockout", finalStage:"Final",
    byeAdvance:"BYE — organiser enters the team in the next round", winnerLabel:"Winner", upcomingMatch:"Upcoming match",
    winnerAdvancesTo:"Organiser will enter the team in:", groupWinner:"Group winner",
    captain:"Captain", confirmed:"Confirmed", players:"Total members (captain included)", fatherLabel:"Father", playerListPending:"Player list not added yet.",
    teamA:"Team A", teamB:"Team B", vs:"vs",
    duplicateSameMobile:"Same mobile number",
    duplicateExactIdentity:"Exact name, father name and village",
    duplicateSimilarIdentity:"Similar name and father name in same village",
    duplicateSameRoster:"Repeated identity within this submitted roster",
    noConfirmedTeams:"No confirmed {sport} teams yet.",
    confirmedTeamsAppear:"Confirmed team and player rosters will appear here.",
    teamPlayersCount:"{count} total members (captain included)", duplicateReviewFlag:" • ⚠ Duplicate review flagged",
    confirm:"Confirm", reject:"Reject", delete:"Delete", noRegistrations:"No registrations found for this filter.",
    captainVerificationLabel:"Captain WhatsApp verification",
    verificationMethodLabel:"Verification method",
    verificationMethodWhatsApp:"WhatsApp number matched",
    verificationMethodPhone:"Confirmed by phone call",
    verificationMethodInPerson:"Verified in person",
    verificationMethodCommunity:"Confirmed by village representative",
    paymentVerificationLabel:"Entry-fee verification",
    verificationPending:"Not verified",
    verificationDone:"Verified",
    verifyCaptainAction:"Match number and verify",
    undoCaptainVerification:"Undo captain verification",
    markPaymentVerified:"Mark payment received",
    undoPaymentVerification:"Undo payment verification",
    confirmationBlocked:"Verify both the captain's WhatsApp number and the entry-fee payment before confirming.",
    noEntryFeeStatus:"No fee required", noEntryFeeHelp:"Girls’ Volleyball registration is free; payment verification is not required.", confirmationCaptainOnly:"Verify the captain’s WhatsApp number to confirm this Girls’ Volleyball team.",
    captainMatchInstruction:"Match the WhatsApp sender's number against the captain mobile recorded below.",
    captainVerifyDone:"Captain's WhatsApp number has been verified.",
    captainVerifyResetDone:"Captain verification has been removed.",
    paymentVerifyDone:"Entry-fee payment has been verified.",
    paymentVerifyResetDone:"Payment verification has been removed.",
    verificationUpdateFailed:"Verification could not be updated: ",
    submittedIdentity:"submitted identity", possibleMatch:"Possible existing match:",
    noMobileProvided:"No mobile provided", unavailable:"Unavailable",
    noMobileOnRecord:"No mobile on record", previousTeam:"Previous team",
    teamLabel:"Team:", markDifferent:"Mark as different players", confirmDuplicate:"Confirm duplicate",
    noPendingDuplicates:"No pending duplicate cases.",
    deleteTeamConfirm:"Permanently delete this team registration and its player entries? This cannot be undone.",
    deleteTeamFailed:"The team could not be deleted: ", teamDeleted:"Team registration and its linked player rows have been deleted.",
    teamDeleteSuccess:"Team and linked player records have been deleted.",
    statusConfirmedAlert:"Team status updated.", previewMode:"Preview mode: connect Supabase to load confirmed teams and activate registration."
  }
};

const DEFAULT_LANGUAGE = "hi";
let currentLanguage = DEFAULT_LANGUAGE;

function t(key, values = {}) {
  let value = LANGUAGE_TEXT[currentLanguage]?.[key] ?? LANGUAGE_TEXT.en[key] ?? key;
  Object.entries(values).forEach(([name, replacement]) => {
    value = value.replaceAll("{" + name + "}", String(replacement));
  });
  return value;
}

function displaySport(sport) {
  const key = ({Cricket:"sportCricket",Volleyball:"sportVolleyball","Volleyball-Girls":"sportVolleyballGirls","Shooting Ball":"sportShootingBall"})[sport];
  return key ? t(key) : sport;
}

function displayStatus(status) {
  const key = ({Pending:"statusPending",Confirmed:"statusConfirmed",Rejected:"statusRejected"})[status];
  return key ? t(key) : status;
}

function displayDuplicateReason(reason) {
  const key = ({
    "Same mobile number":"duplicateSameMobile",
    "Exact name, father name and village":"duplicateExactIdentity",
    "Similar name and father name in same village":"duplicateSimilarIdentity",
    "Repeated identity within this submitted roster":"duplicateSameRoster"
  })[reason];
  return key ? t(key) : reason;
}

function setLeadingLabel(label, text) {
  if (!label) return;
  const node = [...label.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
  if (node) node.nodeValue = text + " ";
}

function applyEntryInfoLanguage() {
  const memorialEntries = [
    ["memorialEyebrow","memorialEyebrow"],
    ["memorialTitle","memorialTitle"],
    ["memorialSubtitle","memorialSubtitle"],
    ["memorialDedicated","memorialDedicated"]
  ];
  memorialEntries.forEach(([id,key]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = t(key);
  });
  const entries = [
    ["entryInfoEyebrow","entryInfoEyebrow"],
    ["entryInfoTitle","entryInfoTitle"],
    ["entryInfoIntro","entryInfoIntro"],
    ["entryPeriodLabel","entryPeriodLabel"],
    ["entryPeriodDates","entryPeriodDates"],
    ["entryPeriodNote","entryPeriodNote"],
    ["entryCricketLabel","entryCricketLabel"],
    ["entryVolleyballLabel","entryVolleyballLabel"],
    ["entryVolleyballGirlsLabel","entryVolleyballGirlsLabel"],
    ["entryShootingBallLabel","entryShootingBallLabel"],
    ["entryFeeLabel1","entryFeeLabel"],
    ["entryFeeLabel2","entryFeeLabel"],
    ["entryFeeLabel3","entryFeeLabel"],
    ["entryFeeLabel4","entryFeeNoCharge"],
    ["paymentEyebrow","paymentEyebrow"],
    ["paymentTitle","paymentTitle"],
    ["paymentInstructions","paymentInstructions"],
    ["paymentConfirmation","paymentConfirmation"],
    ["paymentQrTitle","paymentQrTitle"],
    ["paymentQrCaption","paymentQrCaption"],
    ["paymentQrPayee","paymentQrPayee"],
    ["paymentQrSanjayTitle","paymentQrSanjayTitle"],
    ["paymentQrSanjayCaption","paymentQrSanjayCaption"],
    ["paymentQrSanjayPayee","paymentQrSanjayPayee"],
  ];
  const girlsOption = document.querySelector("#sport option[value='Volleyball-Girls']");
  if (girlsOption) girlsOption.textContent = t("sportVolleyballGirls");
  entries.forEach(([id,key]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = t(key);
  });
  const aayojakFeeNote = document.getElementById("aayojakFeeNote");
  if (aayojakFeeNote) {
    aayojakFeeNote.textContent = currentLanguage === "hi"
      ? "बालिका वॉलीबॉल सभी गाँवों के लिए निःशुल्क है।"
      : "Girls’ Volleyball is free for every village.";
  }
}

function applyLanguage(language) {
  currentLanguage = language === "en" ? "en" : "hi";
  document.documentElement.lang = currentLanguage;


  const staticText = [
    [".brand small","brandSubtitle"],
    ['#nav [data-view="home"]',"navHome"],
    ['#nav [data-view="teams"]',"navTeams"],
    ['#nav [data-view="fixtures"]',"navFixtures"],
    ['#nav [data-view="results"]',"navResults"],
    ["#cricheroesNavLink","cricheroesNavLabel"],
    ["#cricheroesCricketLink","cricheroesCardLabel"],
    ["#cricheroesLiveEyebrow","cricheroesLiveEyebrow"],
    ["#cricheroesLiveTitle","cricheroesLiveTitle"],
    ["#cricheroesLiveIntro","cricheroesLiveIntro"],
    ["#cricheroesLiveCardEyebrow","cricheroesLiveCardEyebrow"],
    ["#cricheroesLiveCardTitle","cricheroesLiveCardTitle"],
    ["#cricheroesLiveCardBody","cricheroesLiveCardBody"],
    ["#cricheroesOpenFullLabel","cricheroesOpenFullLabel"],
    ["#cricheroesLiveCardNote","cricheroesLiveCardNote"],
    ["#cricketLiveSourceTag","cricketLiveSourceTag"],
    ["#cricketLiveState","cricketLiveState"],
    ["#cricketLiveKicker","cricketLiveKicker"],
    ["#cricketLiveTournamentName","cricketLiveTournamentName"],
    ["#cricketLiveTournamentDescription","cricketLiveTournamentDescription"],
    ["#cricketLiveHeroNote","cricketLiveHeroNote"],
    ["#cricketLiveDatesLabel","cricketLiveDatesLabel"],
    ["#cricketLiveDatesValue","cricketLiveDatesValue"],
    ["#cricketLiveScoringLabel","cricketLiveScoringLabel"],
    ["#cricketLiveScoringValue","cricketLiveScoringValue"],
    ["#cricketLiveMobileLabel","cricketLiveMobileLabel"],
    ["#cricketLiveMobileValue","cricketLiveMobileValue"],
    ["#cricketLiveMatchesEyebrow","cricketLiveMatchesEyebrow"],
    ["#cricketLiveMatchesTitle","cricketLiveMatchesTitle"],
    ["#cricketLiveMatchState","cricketLiveMatchState"],
    ["#cricketLiveEmptyTitle","cricketLiveEmptyTitle"],
    ["#cricketLiveEmptyBody","cricketLiveEmptyBody"],
    ["#cricketLiveEmptyLink","cricketLiveEmptyLink"],
    ["#cricketLiveOfficialEyebrow","cricketLiveOfficialEyebrow"],
    ["#cricketLiveOfficialTitle","cricketLiveOfficialTitle"],
    ["#cricketLiveOfficialBody","cricketLiveOfficialBody"],
    ["#cricketLiveOfficialLink","cricketLiveOfficialLink"],
    ['#nav [data-view="adminNotifications"]',"navMobileAlerts"],
    ['#nav [data-view="register"]',"registerTeam"],
    ["#organiserSessionButton","organiserLogin"],
    ["#home .hero .eyebrow","heroEyebrow"],
    ["#home .hero .memorial-line","memorialLine"],
    ["#home .hero .hero-description","heroDescription"],
    ["#heroDateLabel","heroDateLabel"],
    ["#heroDateValue","heroDateValue"],
    ["#heroRegisterButton","heroRegisterCta"],
    ["#heroScheduleButton","heroScheduleCta"],
    ["#home .stats article:nth-child(1) span","statRegisteredTeams"],
    ["#home .stats article:nth-child(2) span","sportCricket"],
    ["#home .stats article:nth-child(3) span","sportVolleyball"],
    ["#home .stats article:nth-child(4) span","sportShootingBall"],
    ["#home .stats article:nth-child(2) .stat-click-hint","viewPlayersHint"],
    ["#home .stats article:nth-child(3) .stat-click-hint","viewPlayersHint"],
    ["#home .stats article:nth-child(4) .stat-click-hint","viewPlayersHint"],
    ["#home .stats article:nth-child(5) .stat-click-hint","viewPlayersHint"],
    ["#home .stats article:nth-child(5) span","sportVolleyballGirls"],
    ["#home .section-head:nth-of-type(1) .eyebrow","sectionTournament"],
    ["#home .section-head:nth-of-type(1) h2","sectionOurSports"],
    ["#home .sport:nth-child(1) h3","sportCricket"],
    ["#home .sport:nth-child(1) p","cricketRule"],
    ["#home .sport:nth-child(2) h3","sportVolleyball"],
    ["#home .sport:nth-child(2) p","volleyballRule"],
    ["#home .sport:nth-child(3) h3","sportShootingBall"],
    ["#home .sport:nth-child(3) p","shootingRule"],
    ["#home .sport:nth-child(4) h3","sportVolleyballGirls"],
    ["#home .sport:nth-child(4) p","volleyballGirlsRule"],
    ["#home .sport:nth-child(1) button","registerSport"],
    ["#home .sport:nth-child(2) button","registerSport"],
    ["#home .sport:nth-child(3) button","registerSport"],
    ["#home .sport:nth-child(4) button","registerSport"],
    ["#home .section-head:nth-of-type(2) .eyebrow","sectionLatest"],
    ["#home .section-head:nth-of-type(2) h2","sectionUpdates"],
    ["#register .page-head .eyebrow","teamEntry"],
    ["#register .page-head h1","teamRegistration"],
    ["#register .page-head p","registrationIntro"],
    ["#setupNotice strong","setupPending"],
    ["#setupNotice p","setupPendingHelp"],
    ["#teamForm .roster-head h3","playersHeading"],
    ["#addPlayer","addPlayer"],
    ['#teamForm button[type="submit"]',"submitTeam"],
    ["#editCodeReceipt strong","saveEditDetails"],
    ["#editCodeReceipt small","editCodeHelp"],
    [".captain-edit summary","alreadyRegistered"],
    [".captain-edit-body > p","editLookupIntro"],
    ["#loadCaptainEdit","loadMyTeam"],
    ["#captainEditForm .roster-head h3","playersHeading"],
    ["#addCaptainEditPlayer","addPlayer"],
    ['#captainEditForm button[type="submit"]',"saveTeamChanges"],
    ["#organiserLogin .page-head .eyebrow","restrictedAccess"],
    ["#organiserLogin .page-head h1","organiserLogin"],
    ["#organiserLogin .page-head p","organiserLoginIntro"],
    ['#adminLoginForm button[type="submit"]',"signIn"],
    ['#organiserLogin [data-view="home"]',"backToPortal"],
    ["#teams .page-head .eyebrow","directoryEyebrow"],
    ["#teams .page-head h1","registeredTeams"],
    ["#teams .page-head p","directoryIntro"],
    ["#teams .directory-note","directoryPrivacy"],
    ['#directoryTabs [data-directory-view="teams"]',"directoryTeamsTab"],
    ['#directoryTabs [data-directory-view="players"]',"directoryPlayersTab"],
    ["#playerDirectoryHint","playerDirectoryHint"],
    ["#fixtures .page-head .eyebrow","matchDay"],
    ["#fixtures .page-head h1","fixturesTitle"],
    ["#fixturesIntro","fixturesIntro"],
    ["#fixtureDateLabel","fixtureDateLabel"],
    ["#fixtureDateValue","fixtureDateValue"],
    ["#fixtureDateNote","fixtureDateNote"],
    ["#results .page-head .eyebrow","liveScores"],
    ["#results .page-head h1","resultsTitle"],
    ["#resultsIntro","resultsIntro"],
    ["#admin .page-head .eyebrow","restrictedAccess"],
    ["#admin .page-head h1","adminPanel"],
    ["#admin .page-head p","adminIntro"],
    ["#adminSpreadsheetLinkLabel","openPplSpreadsheet"],
    ["#mobileAlertsEyebrow","mobileAlertsEyebrow"],
    ["#mobileAlertsPageTitle","mobileAlertsTitle"],
    ["#mobileAlertsPageIntro","mobileAlertsIntro"],
    ["#pushNotificationsTitle","mobileAlertsTitle"],
    ["#pushNotificationsIntro","mobileAlertsIntro"],
    ["#enablePplPush","mobileAlertsEnable"],
    ["#testPplPush","mobileAlertsTest"],
    ["#disablePplPush","mobileAlertsDisable"],
    ["#pushNotificationDeviceNote","mobileAlertsDeviceNote"],
    ["#pushNotificationsFree","mobileAlertsFree"],
    ["#pushNotificationBack","mobileAlertsBack"],
    ["#adminManagementTitle","adminManagementTitle"],
    ["#adminManagementIntro","adminManagementIntro"],
    ["#adminVolleyballTeamTitle","adminVolleyballTeamTitle"], ["#adminVolleyballTeamIntro","adminVolleyballTeamIntro"],
    ["#adminGirlsPendingTeamTitle","girlsPendingTeamTitle"],
    ["#adminGirlsPendingTeamIntro","girlsPendingTeamIntro"],
    ["#girlsPendingTeamNameLabel","girlsPendingTeamName"],
    ["#girlsPendingVillageLabel","girlsPendingVillage"],
    ["#girlsPendingCaptainNameLabel","girlsPendingCaptainName"],
    ["#girlsPendingCaptainFatherLabel","girlsPendingCaptainFather"],
    ["#girlsPendingCaptainPhoneLabel","girlsPendingCaptainPhone"],
    ["#girlsPendingTeamSubmit","girlsPendingTeamCreate"],
    ["#adminManagementTabLabel","adminTabManagement"],
    ["#adminCaptainUpdatesTabLabel","adminTabCaptainUpdates"],
    ["#adminPendingReviewsTitle","adminPendingReviewsTitle"], ["#adminPendingReviewsIntro","adminPendingReviewsIntro"],
    ["#adminPendingCaptainLabel","adminPendingCaptainLabel"], ["#adminPendingDuplicateLabel","adminPendingDuplicateLabel"],
    ["#adminPendingCaptainOpen","adminReviewOpen"], ["#adminPendingDuplicateOpen","adminReviewOpen"],
    ["#captainUpdatesTitle","captainUpdatesTitle"], ["#captainUpdatesIntro","captainUpdatesIntro"], ["#refreshCaptainUpdates","refreshCaptainUpdatesLabel"],
    ["#adminEntryPaymentTabLabel","entryTabLabel"],
    ["#entryRegisterTitle","entryRegisterTitle"],
    ["#entryRegisterIntro","entryRegisterIntro"],
    ["#refreshEntryRegister","entryRefresh"],
    ["#entryExpectedLabel","entryExpected"],
    ["#entryCollectedLabel","entryCollected"],
    ["#entryOutstandingLabel","entryOutstanding"],
    ["#entryRiskSummaryLabel","entryRiskSummaryLabel"],
    ["#entryRiskSummaryNote","entryRiskSummaryNote"],
    ["#entryRiskHistoryHeading","entryRiskHistoryHeading"],
    ["#entryRiskHistoryIntro","entryRiskHistoryIntro"],
    ["#entryLegacyReconcileLabel","entryLegacyReconcile"],
    ["#entryRoshanLabel","entryRoshan"],
    ["#entrySanjayLabel","entrySanjay"],
    ["#entryCreateHeading","entryCreateHeading"],
    ["#entryCreateIntro","entryCreateIntro"],
    ["#entrySportLabel","entrySportLabel"],
    ["#entryTeamNameLabel","entryTeamNameLabel"],
    ["#entryVillageLabel","entryVillageLabel"],
    ["#entryContactNameLabel","entryContactNameLabel"],
    ["#entryContactPhoneLabel","entryContactPhoneLabel"],
    ["#entryNotesLabel","entryNotesLabel"],
    ["#entryCreateSubmit","entryCreateSubmit"],
    ["#entryPaymentHeading","entryPaymentHeading"],
    ["#entryPaymentIntro","entryPaymentIntro"],
    ["#entryPaymentAllocationLabel","entryPaymentAllocationLabel"],
    ["#entryUnassignedSportLabel","entryUnassignedSportLabel"],
    ["#unassignedEntryPaymentsHeading","entryUnassignedHeading"],
    ["#unassignedEntryPaymentsIntro","entryUnassignedIntro"],
    ["#entrySelectLabel","entrySelectLabel"],
    ["#entryAmountLabel","entryAmountLabel"],
    ["#entryCollectorLabel","entryCollectorLabel"],
    ["#entryPaymentModeLabel","entryPaymentModeLabel"],
    ["#entryPaymentDateLabel","entryPaymentDateLabel"],
    ["#entryTransactionReferenceLabel","entryTransactionReferenceLabel"],
    ["#entryPaymentNotesLabel","entryPaymentNotesLabel"],
    ["#entryPaymentSubmit","entryPaymentSubmit"],
    ["#entryListHeading","entryListHeading"],
    ["#entryListIntro","entryListIntro"],
    ["#entryPaymentsHistoryHeading","entryPaymentsHistoryHeading"],
    ["#entryPaymentsHistoryIntro","entryPaymentsHistoryIntro"],
    ["#adminQueueTitle","adminQueueTitle"],
    ["#adminQueueIntro","adminQueueIntro"],
    ['#adminTabs [data-admin-tab="management"]',"adminTabManagement"],
    ['#adminTabs [data-admin-tab="translations"]',"adminTabTranslations"],
    ["#adminDuplicatesTabLabel","adminTabDuplicates"],
    ["#adminPlayerFinderTitle","adminPlayerFinderTitle"], ["#adminPlayerFinderIntro","adminPlayerFinderIntro"],
    ["#adminPlayerFinderNameLabel","adminPlayerFinderNameLabel"], ["#adminPlayerFinderSportLabel","adminPlayerFinderSportLabel"],
    ["#adminPlayerFinderSport option[value=\"\"]","adminPlayerFinderAllSports"],
    ["#adminPlayerFinderSubmit","adminPlayerFinderSubmit"], ["#adminPlayerFinderClear","adminPlayerFinderClear"],
    ["#adminDuplicateScanTitle","adminDuplicateScanTitle"], ["#adminDuplicateScanIntro","adminDuplicateScanIntro"],
    ["#adminDuplicateScanSportLabel","adminDuplicateScanSportLabel"], ["#adminDuplicateScanSport option[value=\"\"]","adminDuplicateScanAllSports"],
    ["#adminDuplicateScanButton","adminDuplicateScanButton"], ["#adminDuplicateScanClear","adminDuplicateScanClear"],
    ["#adminDuplicateQueueTitle","adminDuplicateQueueTitle"], ["#adminDuplicateQueueIntro","adminDuplicateQueueIntro"],
    ["#whatsappEntryTabLabel","adminTabWhatsapp"],
    ["#websiteAnnouncementTabLabel","adminTabAnnouncements"],
    ["#websiteAnnouncementPanelTitle","websiteAnnouncementPanelTitle"],
    ["#websiteAnnouncementIntro","websiteAnnouncementIntro"],
    ["#websiteAnnouncementWhatsAppReminder","websiteAnnouncementWhatsAppReminder"],
    ["#girlsVolleyBannerEyebrow","girlsVolleyBannerEyebrow"],
    ["#girlsVolleyBannerTitle","girlsVolleyBannerTitle"],
    ["#girlsVolleyBannerBody","girlsVolleyBannerBody"],
    ["#girlsVolleyBannerRegister","girlsVolleyBannerCta"],
    ["#girlsVolleyPopupTag","girlsVolleyPopupTag"],
    ["#girlsVolleyPopupTitle","girlsVolleyBannerTitle"],
    ["#girlsVolleyPopupBody","girlsVolleyBannerBody"],
    ["#girlsVolleyPopupRegister","girlsVolleyBannerCta"],
    ["#whatsappEntryTitle","whatsappEntryTitle"],
    ["#whatsappEntryIntro","whatsappEntryIntro"],
    ["#whatsappEntryStatusLabel","whatsappEntryStatusLabel"],
    ["#whatsappEntryAllActiveOption","whatsappEntryAllActive"],
    ["#whatsappEntryConfirmedOption","whatsappEntryConfirmed"],
    ["#whatsappEntryPendingOption","whatsappEntryPending"],
    ["#whatsappEntryProvisionalOption","whatsappEntryProvisional"],
    ["#whatsappEntryAllOption","whatsappEntryAll"],
    ["#refreshWhatsappEntryList","whatsappEntryRefresh"],
    ["#copyWhatsappEntryList","whatsappEntryCopy"],
    ["#adminTranslationsTitle","adminTranslationsTitle"],
    ["#adminTranslationsIntro","adminTranslationsIntro"],
    ['#adminTranslationTabs [data-translation-category="team"]',"adminTranslationTabTeam"],
    ['#adminTranslationTabs [data-translation-category="player"]',"adminTranslationTabPlayer"],
    ['#adminTranslationTabs [data-translation-category="father"]',"adminTranslationTabFather"],
    ['#adminTranslationTabs [data-translation-category="village"]',"adminTranslationTabVillage"],
    ["#adminSportLabel","adminSportLabel"],
    ["#adminSearchLabel","adminSearchLabel"],
    ["#adminTabDuplicates .section-head h2","duplicatePlayers"],
    ["#adminTabDuplicates .section-head p","duplicatePrivacy"],
    
    ["footer span","footerSubtitle"],
    ["footer small","footerSupport"],
    ["#modal h2","duplicatePlayers"],
    ["#modal p","duplicateModalIntro"],
    ["#submitAnyway","submitForReview"]
  ];
  staticText.forEach(([selector,key]) => {
    const element = $(selector);
    if (element) element.textContent = t(key);
  });
  $$("[data-volleyball-translation-key]").forEach(element => {
    element.textContent = t(element.dataset.volleyballTranslationKey);
  });
  $$("[data-volleyball-remove-player]").forEach(button => {
    button.title = t("adminVolleyballRemovePlayer");
    button.setAttribute("aria-label", t("adminVolleyballRemovePlayer"));
  });
  syncOrganiserLoginEntries();
  applyEntryInfoLanguage();
  if (isAdmin) renderAdminEntryRegister();
  renderWhatsAppEntryList();
  renderWebsiteAnnouncementApproval();
  renderGirlsVolleyballTemporaryBanner(publicAnnouncements);
  const homeHeadings = $("#home .section-head");
  if (homeHeadings[0]) {
    const eyebrow = homeHeadings[0].querySelector(".eyebrow");
    const heading = homeHeadings[0].querySelector("h2");
    if (eyebrow) eyebrow.textContent = t("sectionTournament");
    if (heading) heading.textContent = t("sectionOurSports");
  }
  if (homeHeadings[1]) {
    const eyebrow = homeHeadings[1].querySelector(".eyebrow");
    const heading = homeHeadings[1].querySelector("h2");
    if (eyebrow) eyebrow.textContent = t("sectionLatest");
    if (heading) heading.textContent = t("sectionUpdates");
  }
  const announcementsIntro = $("#home .announcements-section-intro");
  if (announcementsIntro) announcementsIntro.textContent = t("announcementsSectionIntro");

  const heroTitle = $("#home .hero h1");
  if (heroTitle) heroTitle.innerHTML = t("heroTitleHtml");
  const artLabel = $("#home .art-label");
  if (artLabel) artLabel.innerHTML = t("artLabelHtml");

  const registrationLabels = $$("#teamForm label");
  ["sportLabel","captainMobileLabel","teamNameLabel","captainNameLabel","captainFatherNameLabel","captainVillageLabel"].forEach((key,index) =>
    setLeadingLabel(registrationLabels[index],t(key))
  );
  const editLookupLabels = $$(".captain-edit-body > label");
  ["registrationReferenceLabel","privateEditCodeLabel"].forEach((key,index) => setLeadingLabel(editLookupLabels[index],t(key)));
  const editLabels = $$("#captainEditForm > label");
  ["teamNameLabel","captainNameLabel","captainFatherNameLabel","captainVillageLabel","captainMobileLabel"].forEach((key,index) => setLeadingLabel(editLabels[index],t(key)));
  const loginLabels = $$("#adminLoginForm label");
  ["adminEmailLabel","passwordLabel"].forEach((key,index) => setLeadingLabel(loginLabels[index],t(key)));

  const provisionalSportOptions = $("#provisionalSport")?.options || [];
  if (provisionalSportOptions.length) {
    provisionalSportOptions[0].textContent = t("entrySportPlaceholder");
    if (provisionalSportOptions[1]) provisionalSportOptions[1].textContent = t("sportCricket");
    if (provisionalSportOptions[2]) provisionalSportOptions[2].textContent = t("sportVolleyball");
    if (provisionalSportOptions[3]) provisionalSportOptions[3].textContent = t("sportShootingBall");
    if (provisionalSportOptions[4]) provisionalSportOptions[4].textContent = t("sportVolleyballGirls");
  }
  const allocationOptions = $("#entryPaymentAllocation")?.options || [];
  if (allocationOptions.length) {
    allocationOptions[0].textContent = t("entryPaymentAllocationAssigned");
    allocationOptions[1].textContent = t("entryPaymentAllocationUnassigned");
  }
  const unassignedSportOptions = $("#entryPaymentSport")?.options || [];
  if (unassignedSportOptions.length) {
    unassignedSportOptions[0].textContent = t("entrySportPlaceholder");
    if (unassignedSportOptions[1]) unassignedSportOptions[1].textContent = t("sportCricket");
    if (unassignedSportOptions[2]) unassignedSportOptions[2].textContent = t("sportVolleyball");
    if (unassignedSportOptions[3]) unassignedSportOptions[3].textContent = t("sportShootingBall");
  }
  const whatsappEntryOptions = $("#whatsappEntryStatus")?.options || [];
  if (whatsappEntryOptions.length) {
    const optionKeys = {
      whatsappEntryConfirmedOption:"whatsappEntryConfirmed",
      whatsappEntryFeeReceivedOnlyOption:"whatsappEntryFeeReceivedOnly",
      whatsappEntryTeamListReceivedOnlyOption:"whatsappEntryTeamListReceivedOnly",
      whatsappEntryAllReceivedOption:"whatsappEntryAllReceived"
    };
    [...whatsappEntryOptions].forEach(option => {
      if (optionKeys[option.id]) option.textContent = t(optionKeys[option.id]);
    });
  }
  const collectorPlaceholder = $("#entryCollectorPlaceholder");
  if (collectorPlaceholder) collectorPlaceholder.textContent = t("entryCollectorPlaceholder");
  const paymentModeOptions = $("#entryPaymentMode")?.options || [];
  if (paymentModeOptions.length) {
    paymentModeOptions[0].textContent = t("entryPaymentModePlaceholder");
    paymentModeOptions[1].textContent = t("entryPaymentModeUPI");
    paymentModeOptions[2].textContent = t("entryPaymentModeCash");
    paymentModeOptions[3].textContent = t("entryPaymentModeBank");
    paymentModeOptions[4].textContent = t("entryPaymentModeOther");
  }

  const sportOptions = $("#sport")?.options || [];
  if (sportOptions.length) {
    sportOptions[0].textContent = t("selectSport");
    if (sportOptions[1]) sportOptions[1].textContent = t("sportCricket");
    if (sportOptions[2]) sportOptions[2].textContent = t("sportVolleyball");
    if (sportOptions[3]) sportOptions[3].textContent = t("sportShootingBall");
    if (sportOptions[4]) sportOptions[4].textContent = t("sportVolleyballGirls");
  }
  const adminSportOptions = $("#adminManageSport")?.options || [];
  if (adminSportOptions.length) {
    adminSportOptions[0].textContent = t("adminSportAll");
    if (adminSportOptions[1]) adminSportOptions[1].textContent = t("sportCricket");
    if (adminSportOptions[2]) adminSportOptions[2].textContent = t("sportVolleyball");
    if (adminSportOptions[3]) adminSportOptions[3].textContent = t("sportShootingBall");
    if (adminSportOptions[4]) adminSportOptions[4].textContent = t("sportVolleyballGirls");
  }
  const statusLabel = $("#adminStatusLabel");
  if (statusLabel) statusLabel.textContent = t("adminStatusLabel");
  const statusOptions = $("#adminStatus")?.options || [];
  if (statusOptions.length) {
    statusOptions[0].textContent = t("allStatuses");
    if (statusOptions[1]) statusOptions[1].textContent = t("statusPending");
    if (statusOptions[2]) statusOptions[2].textContent = t("statusConfirmed");
    if (statusOptions[3]) statusOptions[3].textContent = t("statusRejected");
  }
  const sportTabLabels = [
    ["#publicSportTabs [data-public-sport='Cricket']","sportCricket","🏏 "],
    ["#publicSportTabs [data-public-sport='Volleyball']","sportVolleyball","🏐 "],
    ["#publicSportTabs [data-public-sport='Shooting Ball']","sportShootingBall",""],
    ["#publicSportTabs [data-public-sport='Volleyball-Girls']","sportVolleyballGirls","🏐 "],
    ["#fixtureSportTabs [data-fixture-sport='Cricket']","sportCricket","🏏 "],
    ["#fixtureSportTabs [data-fixture-sport='Volleyball']","sportVolleyball","🏐 "],
    ["#fixtureSportTabs [data-fixture-sport='Shooting Ball']","sportShootingBall",""],
    ["#fixtureSportTabs [data-fixture-sport='Volleyball-Girls']","sportVolleyballGirls","🏐 "],
    ["#resultSportTabs [data-result-sport='Cricket']","sportCricket","🏏 "],
    ["#resultSportTabs [data-result-sport='Volleyball']","sportVolleyball","🏐 "],
    ["#resultSportTabs [data-result-sport='Shooting Ball']","sportShootingBall",""],
    ["#resultSportTabs [data-result-sport='Volleyball-Girls']","sportVolleyballGirls","🏐 "]
  ];
  sportTabLabels.forEach(([selector,key,prefix]) => {
    const button = $(selector);
    if (button) {
      const labelNode = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
      if (labelNode) labelNode.nodeValue = prefix + t(key) + " ";
    }
  });

  const receiptReference = $("#editCodeReceipt p:first-of-type");
  if (receiptReference && receiptReference.firstChild?.nodeType === Node.TEXT_NODE) receiptReference.firstChild.nodeValue = t("registrationReference") + " ";
  const receiptCode = $("#editCodeReceipt p:nth-of-type(2)");
  if (receiptCode && receiptCode.firstChild?.nodeType === Node.TEXT_NODE) receiptCode.firstChild.nodeValue = t("privateEditCode") + " ";
  const copyButton = $("#copyEditCode");
  if (copyButton && copyButton.textContent !== t("copied")) copyButton.textContent = t("copyCode");

  const captainEditNote = $("#captainEditForm > p");
  if (captainEditNote) {
    captainEditNote.innerHTML = escapeHtml(t("sportPrefix")) + ' <strong id="captainEditSport">' +
      escapeHtml(displaySport($("#captainEditForm").dataset.sport || "")) + '</strong>' +
      escapeHtml(t("confirmedEditNotice"));
  }
  const editReferenceInput = $("#captainEditRef");
  if (editReferenceInput) editReferenceInput.placeholder = "XXXXXXXX";
  const editCodeInput = $("#captainEditCode");
  if (editCodeInput) editCodeInput.placeholder = currentLanguage === "hi" ? "कप्तान का 10 अंकों का मोबाइल" : "10-digit captain mobile";

  $$("#players .player-row, #captainEditPlayers .captain-edit-player-row").forEach(row => {
    const labels = row.querySelectorAll("label");
    ["playerName","fatherName","playerVillage"].forEach((key,index) => setLeadingLabel(labels[index],t(key)));
    const remove = row.querySelector(".remove");
    if (remove) {
      remove.title = t("removePlayer");
      remove.setAttribute("aria-label",t("removePlayer"));
    }
  });

  const adminNavButton = $('#nav [data-view="admin"]');
  if (adminNavButton) adminNavButton.textContent = t("admin");

  document.title = currentLanguage === "hi"
    ? "PPL-2026 | पुष्करणा प्रीमियर लीग 2026"
    : "PPL-2026 | Pushkarna Premier League 2026";
  const description = document.querySelector('meta[name="description"]');
  if (description) description.content = currentLanguage === "hi"
    ? "PPL 2026 टीम रजिस्ट्रेशन, मैच कार्यक्रम, परिणाम और टूर्नामेंट की सूचनाएँ।"
    : "PPL 2026 team registration, fixtures, results and tournament updates.";

  const languageButton = $("#languageToggle");
  if (languageButton) {
    languageButton.textContent = currentLanguage === "hi" ? "English" : "हिन्दी";
    languageButton.setAttribute("aria-label", currentLanguage === "hi" ? "Switch to English" : "हिन्दी में बदलें");
    languageButton.setAttribute("title", currentLanguage === "hi" ? "Switch to English" : "Switch to Hindi");
  }

  const adminSearch = $("#adminManageSearch");
  if (adminSearch) adminSearch.placeholder = t("adminSearchPlaceholder");
  const adminTranslationsSearch = $("#adminTranslationsSearch");
  if (adminTranslationsSearch) adminTranslationsSearch.placeholder = t("adminTranslationsSearchPlaceholder");
  const adminPlayerFinderSearch = $("#adminPlayerFinderSearch");
  if (adminPlayerFinderSearch) adminPlayerFinderSearch.placeholder = t("adminPlayerFinderSearchPlaceholder");
  renderAdminTranslations();
  const teamSearch = $("#teamDirectorySearch");
  if (teamSearch) teamSearch.placeholder = t("teamSearchPlaceholder");
  const playerSearch = $("#playerDirectorySearch");
  if (playerSearch) playerSearch.placeholder = t("playerSearchPlaceholder");
  applyDuplicateMeetingInterfaceLanguage();
  applyParganaObjectionInterfaceLanguage();

  updateRosterMobileRequirements();
  refreshAllMobileFeedback();
  renderTeams();
  if (supabaseClient) {
    if (isAdmin) {
      loadAdmin();
      loadDuplicateQueue();
    } else {
      loadDirectoryTranslations();
    }
  } else {
    renderAnnouncements([]);
    renderPublicFixturesResults();
    $("#teamList").innerHTML = '<p class="muted">' + escapeHtml(t("previewMode")) + '</p>';
  }
  captureRegistrationOpenLabels();
  updateRegistrationWindowUI();
}


document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-view]");
  if (!trigger) return;
  event.preventDefault();
  if ((trigger.dataset.view === "admin" || trigger.dataset.view === "adminNotifications") && !isAdmin) {
    setView("organiserLogin");
    return;
  }
  if (trigger.dataset.view === "register" && isRegistrationClosedForPublic()) {
    updateRegistrationWindowUI();
    return;
  }
  if (trigger.dataset.sport) {
    $("#sport").value = trigger.dataset.sport;
    updateRosterMobileRequirements();
  }
  setView(trigger.dataset.view);
});

$("#addPlayer").addEventListener("click", () => addPlayerRow());

function addPlayerRow(player = {}) {
  const row = document.createElement("div");
  row.className = "player-row";
  const fields = [
    ["playerName", "name", "pname", true],
    ["fatherName", "father_name", "pfather", true],
    ["playerVillage", "village", "pvillage", true],
    ["playerMobileOptionalLabel", "mobile", "pmobile", false]
  ];
  for (const [labelKey, key, className, required] of fields) {
    const wrapper = document.createElement("label");
    wrapper.append(document.createTextNode(t(labelKey) + " "));
    const input = document.createElement("input");
    input.className = className;
    input.value = player[key] || "";
    input.maxLength = key === "mobile" ? 16 : 100;
    if (required) input.required = true;
    if (key === "mobile") input.inputMode = "tel";
    wrapper.append(input);
    if (key === "mobile") {
      const feedback = document.createElement("small");
      feedback.className = "mobile-feedback";
      feedback.setAttribute("aria-live", "polite");
      wrapper.append(feedback);
    }
    row.append(wrapper);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.title = t("removePlayer");
  remove.setAttribute("aria-label", t("removePlayer"));
  remove.textContent = "×";
  remove.addEventListener("click", () => row.remove());
  row.append(remove);
  $("#players").append(row);
  updateRosterMobileRequirements();
  refreshAllMobileFeedback();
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
    ["playerName","name","edit-pname",true],
    ["fatherName","father_name","edit-pfather",true],
    ["playerVillage","village","edit-pvillage",true],
    ["playerMobileOptionalLabel","mobile","edit-pmobile",false]
  ];
  for (const [labelKey,key,className,required] of fields) {
    const wrapper = document.createElement("label");
    wrapper.append(document.createTextNode(t(labelKey) + " "));
    const input = document.createElement("input");
    input.className = className;
    input.value = player[key] || "";
    input.maxLength = key === "mobile" ? 16 : 100;
    if (required) input.required = true;
    if (key === "mobile") input.inputMode = "tel";
    wrapper.append(input);
    if (key === "mobile") {
      const feedback = document.createElement("small");
      feedback.className = "mobile-feedback";
      feedback.setAttribute("aria-live", "polite");
      wrapper.append(feedback);
    }
    row.append(wrapper);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.textContent = "×";
  remove.title = t("removePlayer");
  remove.setAttribute("aria-label",t("removePlayer"));
  remove.addEventListener("click",()=>row.remove());
  row.append(remove);
  $("#captainEditPlayers").append(row);
  updateRosterMobileRequirements();
  refreshAllMobileFeedback();
}

async function loadCaptainEditTeam() {
  if (isRegistrationClosedForPublic()) {
    updateRegistrationWindowUI();
    showMessage("#captainEditLookupMsg", registrationClosedMessage(), true);
    return;
  }
  if (!supabaseClient) return;
  const button=$("#loadCaptainEdit");
  const registrationCode=$("#captainEditRef").value.trim().toUpperCase();
  const securityKey=$("#captainEditCode").value.trim();
  if (!registrationCode || !securityKey) {
    showMessage("#captainEditLookupMsg",t("needRegistrationAndCode"),true);
    return;
  }
  if (!/^[6-9]\d{9}$/.test(securityKey)) {
    showMessage("#captainEditLookupMsg",t("enterValidCaptainPhone"),true);
    $("#captainEditCode").focus();
    return;
  }
  setBusy(button,true,t("loadingTeam"));
  showMessage("#captainEditLookupMsg",t("checkingEditCode"));
  $("#captainEditForm").hidden=true;
  try {
    const data=await invokePplPublicAction("captain_edit_load",{
      registration_code:registrationCode,
      edit_code:securityKey,
      website:$("#captainEditWebsite").value
    });
    const result=typeof data==="string"?JSON.parse(data):data;
    const team=result.team;
    $("#captainEditSport").textContent=displaySport(team.sport);
    $("#captainEditForm").dataset.sport=team.sport;
    $("#captainEditTeamName").value=team.team_name||"";
    $("#captainEditVillage").value=team.village||"";
    $("#captainEditCaptainName").value=team.captain_name||"";
    $("#captainEditFatherName").value=team.captain_father_name||"";
    $("#captainEditPhone").value=team.captain_phone||"";
    $("#captainEditPlayers").replaceChildren();
    (result.players||[]).forEach(player=>addCaptainEditPlayerRow(player));
    if (!result.players?.length) addCaptainEditPlayerRow();
    updateRosterMobileRequirements();
    $("#captainEditForm").hidden=false;
    updateRosterMobileRequirements();
    showMessage("#captainEditLookupMsg",t("loadedTeam",{status:displayStatus(team.status)}));
  } catch(error) {
    showMessage("#captainEditLookupMsg",error.message||t("loadFailed"),true);
  } finally {
    setBusy(button,false);
  }
}

async function saveCaptainEdit(event) {
  event.preventDefault();
  if (isRegistrationClosedForPublic()) {
    updateRegistrationWindowUI();
    showMessage("#captainEditLookupMsg", registrationClosedMessage(), true);
    return;
  }
  if (!supabaseClient) return;
  const phone=normalisePhone($("#captainEditPhone").value);
  const captainFatherName=$("#captainEditFatherName").value.trim();
  if (!isValidFatherName(captainFatherName)) {
    showMessage("#captainEditLookupMsg",t("invalidFatherName"),true);
    $("#captainEditFatherName").focus();
    return;
  }
  if (!phone) {
    showMessage("#captainEditLookupMsg",t("enterCaptainMobile"),true);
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
  const editTotalMembers=players.length + 1; // Captain is counted as one team member.
  if (editTotalMembers < editMinimum) {
    showMessage("#captainEditLookupMsg",t("editMinimumError",{
      sport:displaySport(editSport),count:editMinimum,additional:editMinimum-editTotalMembers
    }),true);
    return;
  }
  if (!players.length || players.some(p=>!p.name||!p.father_name||!p.village)) {
    showMessage("#captainEditLookupMsg",t("completePlayerFields"),true);
    return;
  }
  if (players.some(p=>!isValidFatherName(p.father_name))) {
    showMessage("#captainEditLookupMsg",t("invalidFatherName"),true);
    return;
  }
  const invalidEditMobile=players.find(p=>p.mobile && !isValidPlayerMobile(p.mobile));
  if (invalidEditMobile) {
    showMessage("#captainEditLookupMsg",t("invalidPlayerMobile"),true);
    return;
  }
  if (editSport === "Cricket" && players.some(p=>!p.mobile)) {
    showMessage("#captainEditLookupMsg",t("cricketMobileError"),true);
    return;
  }
  const mobileIssue=findRosterMobileIssue(players,phone,$("#captainEditCaptainName").value.trim());
  if (mobileIssue) {
    showMessage("#captainEditLookupMsg",rosterMobileIssueText(mobileIssue),true);
    refreshAllMobileFeedback();
    return;
  }
  const button=$("#captainEditForm").querySelector('[type="submit"]');
  setBusy(button,true,t("savingChanges"));
  showMessage("#captainEditLookupMsg",t("checkingDuplicates"));
  try {
    const data=await invokePplPublicAction("captain_edit_save",{
      registration_code:$("#captainEditRef").value.trim().toUpperCase(),
      edit_code:$("#captainEditCode").value.trim(),
      team:{
        team_name:$("#captainEditTeamName").value.trim(),
        village:$("#captainEditVillage").value.trim(),
        captain_name:$("#captainEditCaptainName").value.trim(),
        captain_father_name:captainFatherName,
        captain_phone:phone
      },
      players,
      website:$("#captainEditWebsite").value
    });
    const result=typeof data==="string"?JSON.parse(data):data;
    if (result.security_key) $("#captainEditCode").value = result.security_key;
    const duplicateText = result.duplicate_review ? t("duplicateFlagNotice") : "";
    if (result.review_pending) {
      showMessage("#captainEditLookupMsg",t("captainChangePending"));
    } else {
      showMessage("#captainEditLookupMsg",t("changesSaved",{count:Number(result.player_count||0)+1,status:displayStatus(result.status)})+duplicateText);
    }
    await loadPublicData();
  } catch(error) {
    showMessage("#captainEditLookupMsg",error.message||t("loadFailed"),true);
  } finally {
    setBusy(button,false);
  }
}

async function copyCaptainEditCode() {
  const code=$("#newEditCode").textContent;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    $("#copyEditCode").textContent=t("copied");
  } catch(_) {
    const range=document.createRange();
    range.selectNodeContents($("#newEditCode"));
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    showMessage("#regMsg",t("selectCopyCode"));
  }
}

async function adminLogin(event) {
  event.preventDefault();
  if (!supabaseClient) {
    showMessage("#adminLoginMsg", t("supabaseNotConfigured"), true);
    return;
  }
  const button = $("#adminLoginForm").querySelector('[type="submit"]');
  setBusy(button, true, t("signingIn"));
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: $("#adminEmail").value.trim(),
      password: $("#adminPassword").value
    });
    if (error) throw error;
    currentSession = data.session;
    // A fresh sign-in must perform a fresh allowlist check, even if an older
    // browser session previously set isAdmin=true.
    isAdmin = false;
    adminSessionRestorePromise = null;
    const authorised = await restoreAdminSession(data.session, true);
    if (!authorised) throw new Error(t("notAdmin"));
    showMessage("#adminLoginMsg", t("organiserSignedIn"));
    setView("admin");
  } catch (error) {
    showMessage("#adminLoginMsg", error.message || "Organiser sign-in failed.", true);
  } finally {
    setBusy(button, false);
  }
}

async function restoreAdminSession(session, openAdminPanel = true) {
  if (!session?.access_token) {
    currentSession = null;
    removeAdminNav();
    return false;
  }
  currentSession = session;

  // Avoid duplicate organiser checks when Supabase emits INITIAL_SESSION
  // while getSession() is also completing during page startup.
  if (isAdmin && currentSession?.user?.id === session.user?.id) {
    if (openAdminPanel) setView("admin");
    return true;
  }

  if (!adminSessionRestorePromise) {
    adminSessionRestorePromise = (async () => {
      await checkAdminAccess();
      return isAdmin;
    })();
  }
  try {
    const authorised = await adminSessionRestorePromise;
    if (authorised) {
        if (openAdminPanel) setView("admin");
    }
    return authorised;
  } finally {
    adminSessionRestorePromise = null;
  }
}

function syncOrganiserLoginEntries() {
  const button = $("#organiserSessionButton");
  if (!button) return;
  const label = isAdmin ? t("organiserSignOut") : t("organiserLogin");
  button.textContent = label;
  button.setAttribute("aria-label", label);
  button.dataset.sessionAction = isAdmin ? "logout" : "login";
  updateRegistrationWindowUI();
}

async function checkAdminAccess() {
  isAdmin = false;
  syncOrganiserLoginEntries();
  const { data, error } = await supabaseClient.rpc("ppl_is_admin");
  if (error) {
    removeAdminNav();
    throw new Error("Could not verify organiser access: " + error.message);
  }
  if (data !== true) {
    removeAdminNav();
    return false;
  }
  isAdmin = true;
  syncOrganiserLoginEntries();
  if (!document.querySelector('[data-view="admin"]')) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "navbtn";
    button.dataset.view = "admin";
    button.textContent = t("admin");
    $("#nav").append(button);
  }
  if (!document.querySelector('[data-view="adminNotifications"]')) {
    const alertsButton = document.createElement("button");
    alertsButton.type = "button";
    alertsButton.className = "navbtn admin-alerts-nav";
    alertsButton.dataset.view = "adminNotifications";
    alertsButton.textContent = t("navMobileAlerts");
    const adminButton = $('#nav [data-view="admin"]');
    if (adminButton) adminButton.insertAdjacentElement("afterend", alertsButton);
  }

  // Authentication and organiser authorisation are complete at this point.
  // A secondary dashboard query must not turn a valid login into a login failure.
  const loadWarnings = [];
  try {
    const loaded = await loadAdmin();
    if (loaded === false) loadWarnings.push("team dashboard data");
  } catch (loadError) {
    console.error("Organiser access verified, but the team dashboard did not finish loading:", loadError);
    loadWarnings.push("team dashboard data");
  }
  try {
    await loadDuplicateQueue();
  } catch (loadError) {
    console.error("Organiser access verified, but duplicate review data did not finish loading:", loadError);
    loadWarnings.push("duplicate review data");
  }
  if (loadWarnings.length) {
    const message = currentLanguage === "hi"
      ? "आयोजक लॉगिन सफल है। कुछ डैशबोर्ड डेटा लोड नहीं हुआ: " + loadWarnings.join(", ")
      : "Organiser login verified. Some dashboard data did not load: " + loadWarnings.join(", ");
    showMessage("#adminVerificationMessage", message, true);
  }
  return true;
}

function removeAdminNav() {
  adminPendingTeamChanges = [];
  adminPendingDuplicateFlags = [];
  renderAdminPendingReviewAlerts();
  document.querySelector('[data-view="adminNotifications"]')?.remove();
  document.querySelector('[data-view="admin"]')?.remove();
  isAdmin = false;
  adminDirectoryTeams = [];
  adminDirectoryPlayers = [];
  adminProvisionalEntries = [];
  adminEntryPayments = [];
  adminEntrySummary = {};
  syncOrganiserLoginEntries();
}

async function getPplPushSdk() {
  const configured = FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith("REPLACE_") &&
    FIREBASE_CONFIG.projectId &&
    !FIREBASE_CONFIG.projectId.startsWith("REPLACE_") &&
    FIREBASE_CONFIG.messagingSenderId &&
    !FIREBASE_CONFIG.messagingSenderId.startsWith("REPLACE_") &&
    FIREBASE_CONFIG.appId &&
    !FIREBASE_CONFIG.appId.startsWith("REPLACE_") &&
    FIREBASE_VAPID_KEY &&
    !FIREBASE_VAPID_KEY.startsWith("REPLACE_");
  if (!configured) {
    throw new Error("Firebase setup is pending. Add the Firebase Web App config and Web Push public key first.");
  }
  if (!pplPushSdkPromise) {
    pplPushSdkPromise = (async () => {
      const [appSdk, messagingSdk] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js")
      ]);
      if (!(await messagingSdk.isSupported())) {
        throw new Error("This browser does not support Firebase browser notifications.");
      }
      const existingApp = appSdk.getApps().find((item) => item.name === "ppl2026-push");
      const app = existingApp || appSdk.initializeApp(FIREBASE_CONFIG, "ppl2026-push");
      return {
        messaging: messagingSdk.getMessaging(app),
        getToken: messagingSdk.getToken,
        deleteToken: messagingSdk.deleteToken,
        onMessage: messagingSdk.onMessage
      };
    })().catch((error) => {
      pplPushSdkPromise = null;
      throw error;
    });
  }
  return await pplPushSdkPromise;
}

async function ensurePplOrganiserSession() {
  if (!supabaseClient) throw new Error("Supabase is not connected.");
  const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  currentSession = sessionData?.session || null;
  if (!currentSession?.access_token) {
    isAdmin = false;
    throw new Error("Your organiser session has expired. Sign out and sign in again.");
  }
  const { data: adminCheck, error: adminError } = await supabaseClient.rpc("ppl_is_admin");
  if (adminError) throw new Error("Could not verify organiser access: " + adminError.message);
  if (adminCheck !== true) {
    isAdmin = false;
    throw new Error("This account is signed in but is not on the PPL organiser allowlist.");
  }
  isAdmin = true;
  updateRegistrationWindowUI();
  return currentSession;
}

async function invokePplPush(body) {
  const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  const accessToken = sessionData?.session?.access_token || currentSession?.access_token;
  if (!accessToken) throw new Error("Your organiser login has expired. Sign out and sign in again.");
  const response = await fetch(SUPABASE_URL + "/functions/v1/ppl-push", {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: "Bearer " + accessToken,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result?.error || ("PPL notification service returned HTTP " + response.status + "."));
  }
  return result;
}

async function enablePplPushNotifications() {
  try {
    await ensurePplOrganiserSession();
  } catch (sessionError) {
    showMessage("#pushNotificationStatus", sessionError.message || "Organiser sign-in is required.", true);
    return;
  }
  if (!window.isSecureContext) {
    showMessage("#pushNotificationStatus", "PPL alerts require HTTPS. Please open https://ppl2026.pages.dev/ directly.", true);
    return;
  }
  if (!("serviceWorker" in navigator)) {
    showMessage("#pushNotificationStatus", "This in-app browser cannot run background notifications. Open the PPL link directly in Chrome (Android) or Safari (iPhone).", true);
    return;
  }
  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalonePwa = navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  if (isAppleMobile && !isStandalonePwa) {
    showMessage("#pushNotificationStatus", "iPhone/iPad: first add PPL-2026 to your Home Screen using Safari (Share → Add to Home Screen). Then open PPL from its Home Screen icon and enable alerts. Requires iOS/iPadOS 16.4 or later.", true);
    return;
  }
  if (!("Notification" in window) || !("PushManager" in window)) {
    showMessage("#pushNotificationStatus", "This browser does not support web push notifications. Use the latest Chrome on Android, or an installed PPL Home Screen app on iPhone/iPad.", true);
    return;
  }
  const button = $("#enablePplPush");
  setBusy(button, true, "Enabling…");
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error("Notification permission was not granted. Allow notifications for this site in your browser settings.");
    }
    const sdk = await getPplPushSdk();
    const serviceWorkerRegistration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const token = await sdk.getToken(sdk.messaging, {
      vapidKey: FIREBASE_VAPID_KEY,
      serviceWorkerRegistration
    });
    if (!token) throw new Error("Firebase did not return a device token. Check the Web Push certificate key and try again.");
    const data = await invokePplPush({
      action: "subscribe",
      token,
      device_label: (navigator.userAgent || "Organiser device").slice(0, 180)
    });
    if (!data?.subscribed) throw new Error(data?.error || "This device could not be registered for PPL alerts.");
    if (!pplPushForegroundListenerAttached) {
      sdk.onMessage(sdk.messaging, async (payload) => {
        const title = payload?.data?.title || payload?.notification?.title || "PPL-2026";
        const body = payload?.data?.body || payload?.notification?.body || "A new tournament update is available.";
        if (Notification.permission === "granted") {
          try {
            await serviceWorkerRegistration.showNotification(title, {
              body,
              icon: "/assets/ppl-2026-logo.webp",
              badge: "/assets/ppl-2026-logo.webp",
              tag: payload?.data?.tag || "ppl-2026-update",
              data: { url: payload?.data?.url || "https://ppl2026.pages.dev/" }
            });
          } catch (error) {
            console.warn("Could not display foreground PPL notification:", error);
            showMessage("#pushNotificationStatus", title + ": " + body);
          }
        }
      });
      pplPushForegroundListenerAttached = true;
    }
    showMessage("#pushNotificationStatus", "PPL alerts are enabled on this device. You can also enable them separately on your other devices.");
  } catch (error) {
    console.error("PPL push enable failed:", error);
    showMessage("#pushNotificationStatus", error.message || "Could not enable notifications on this device.", true);
  } finally {
    setBusy(button, false);
  }
}

async function testPplPushNotifications() {
  try {
    await ensurePplOrganiserSession();
  } catch (sessionError) {
    showMessage("#pushNotificationStatus", sessionError.message || "Organiser sign-in is required.", true);
    return;
  }
  const button = $("#testPplPush");
  setBusy(button, true, "Sending test…");
  try {
    const data = await invokePplPush({ action: "test" });
    if (!data?.sent) throw new Error(data?.error || "No test notification was delivered. Enable notifications on this device first.");
    showMessage("#pushNotificationStatus", "Test notification sent. Check this device's notification area.");
  } catch (error) {
    showMessage("#pushNotificationStatus", error.message || "Could not send the test notification.", true);
  } finally {
    setBusy(button, false);
  }
}

async function disablePplPushNotifications() {
  try {
    await ensurePplOrganiserSession();
  } catch (sessionError) {
    showMessage("#pushNotificationStatus", sessionError.message || "Organiser sign-in is required.", true);
    return;
  }
  const button = $("#disablePplPush");
  setBusy(button, true, "Disabling…");
  try {
    const sdk = await getPplPushSdk();
    const token = await sdk.getToken(sdk.messaging, { vapidKey: FIREBASE_VAPID_KEY });
    if (token) {
      await invokePplPush({ action: "unsubscribe", token });
      await sdk.deleteToken(sdk.messaging);
    }
    showMessage("#pushNotificationStatus", "PPL alerts have been disabled for this device.");
  } catch (error) {
    showMessage("#pushNotificationStatus", error.message || "Could not disable notifications on this device.", true);
  } finally {
    setBusy(button, false);
  }
}

function appendCaptainWhatsAppVerificationLink(team, registrationCode) {
  const container = $("#regMsg");
  if (!container) return;

  const message = [
    "Namaste PPL-2026 Organisers,",
    "I am the captain of the team registered below. I confirm that I authorised this team registration and its submitted player list.",
    "Registration reference: " + registrationCode,
    "Team: " + team.team_name,
    "Sport: " + team.sport,
    "Village: " + team.village,
    "Captain: " + team.captain_name,
    "Please verify my registration by matching this WhatsApp sender number with the captain mobile entered in the registration."
  ].join("\n");

  const link = document.createElement("a");
  link.href = "https://wa.me/" + PPL_VERIFICATION_WHATSAPP + "?text=" + encodeURIComponent(message);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "primary captain-whatsapp-verification-link";
  link.textContent = t("captainWhatsAppLinkLabel");

  const note = document.createElement("p");
  note.className = "captain-whatsapp-verification-note";
  note.textContent = t("captainWhatsAppNote");

  container.appendChild(document.createElement("br"));
  container.appendChild(link);
  container.appendChild(note);
}

async function submitTeam(event) {
  event.preventDefault();
  if (isRegistrationClosedForPublic()) {
    updateRegistrationWindowUI();
    showMessage("#regMsg", registrationClosedMessage(), true);
    return;
  }
  if (!supabaseClient) {
    showMessage("#regMsg", t("supabaseNotConnected"), true);
    return;
  }
  const captainPhone = normalisePhone($("#captainPhone").value);
  if (!captainPhone) {
    showMessage("#regMsg", t("enterValidCaptainPhone"), true);
    $("#captainPhone").focus();
    return;
  }
  const players = getPlayersFromForm();
  const sport = $("#sport").value;
  const captainFatherName = $("#captainFatherName").value.trim();
  if (!isValidFatherName(captainFatherName)) {
    showMessage("#regMsg", t("invalidFatherName"), true);
    $("#captainFatherName").focus();
    return;
  }
  const minimumPlayers = minimumPlayersForSport(sport);
  const totalTeamMembers = players.length + 1; // Captain is counted as one team member.
  if (totalTeamMembers < minimumPlayers) {
    showMessage("#regMsg", t("registrationMinimumError",{
      sport:displaySport(sport),count:minimumPlayers,additional:minimumPlayers-totalTeamMembers
    }), true);
    return;
  }
  if (players.some((player) => !player.name || !player.father_name || !player.village)) {
    showMessage("#regMsg", t("completeAllPlayerDetails"), true);
    return;
  }
  if (players.some((player) => !isValidFatherName(player.father_name))) {
    showMessage("#regMsg", t("invalidFatherName"), true);
    return;
  }
  const invalidPlayerMobile = players.find((p) => p.mobile && !isValidPlayerMobile(p.mobile));
  if (invalidPlayerMobile) {
    showMessage("#regMsg", t("invalidPlayerMobile"), true);
    return;
  }
  if (sport === "Cricket" && players.some((p) => !p.mobile)) {
    showMessage("#regMsg", t("cricketRegistrationMobile"), true);
    return;
  }
  const mobileIssue = findRosterMobileIssue(players, captainPhone, $("#captainName").value.trim());
  if (mobileIssue) {
    showMessage("#regMsg", rosterMobileIssueText(mobileIssue), true);
    refreshAllMobileFeedback();
    return;
  }
  const team = {
    sport: sport,
    team_name: $("#teamName").value.trim(),
    village: $("#village").value.trim(),
    captain_name: $("#captainName").value.trim(),
    captain_father_name: captainFatherName,
    captain_phone: captainPhone,
    players
  };
  if (!team.sport || !team.team_name || !team.village || !team.captain_name || !team.captain_father_name) {
    showMessage("#regMsg", t("completeTeamDetails"), true);
    return;
  }
  const button = $("#teamForm").querySelector('[type="submit"]');
  setBusy(button, true, t("checkingSubmit"));
  showMessage("#regMsg", t("checkingPlayerRecords"));
  try {
    // Public registration: captain mobile is collected but is not ownership-verified.
    const data = await invokePplPublicAction("register_team", {
      team,
      website:$("#registrationWebsite").value
    });
    const result = typeof data === "string" ? JSON.parse(data) : data;

    // Trigger a best-effort organiser browser push alert. Registration succeeds
    // even when push is not configured or no organiser device is subscribed.
    if (result?.team_id) {
      supabaseClient.functions.invoke("ppl-push", {
        body: { action: "registration", team_id: result.team_id }
      }).then(({ data: notification, error: notificationError }) => {
        if (notificationError || !notification?.sent) {
          console.info("PPL browser push was not delivered:", notificationError?.message || notification?.error || notification?.message || "No subscribed organiser device.");
        }
      }).catch((notificationError) => {
        console.info("PPL browser push request did not complete:", notificationError);
      });
    } else {
      console.info("PPL browser push skipped: registration RPC did not return team_id.");
    }

    const code = result?.registration_ref || result?.registration_code || "submitted";
    const duplicateText = result?.duplicate_review ? t("duplicatePending") : t("awaitingReview");
    showMessage("#regMsg", t("registrationReceived",{code:code}) + duplicateText);
    appendCaptainWhatsAppVerificationLink(team, code);
    if (result?.security_key) {
      $("#editCodeReceipt").hidden = false;
      $("#newRegistrationCode").textContent = code;
      $("#newEditCode").textContent = result.security_key;
      $("#captainEditRef").value = code;
      $("#captainEditCode").value = result.security_key;
    } else {
      showMessage("#regMsg", t("missingEditCode"), true);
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

function renderGirlsVolleyballTemporaryBanner(items = publicAnnouncements) {
  const banner = $("#girlsVolleyTemporaryBanner");
  if (!banner) return;
  if (girlsVolleyBannerExpiryTimer) {
    window.clearTimeout(girlsVolleyBannerExpiryTimer);
    girlsVolleyBannerExpiryTimer = null;
  }
  const notice = (Array.isArray(items) ? items : []).find(
    (item) => item.title === GIRLS_VOLLEY_ANNOUNCEMENT_TITLE && item.published
  );
  const publishedAt = Date.parse(notice?.published_at || "");
  const elapsed = Number.isFinite(publishedAt) ? Date.now() - publishedAt : Number.POSITIVE_INFINITY;
  const remaining = GIRLS_VOLLEY_BANNER_DURATION_MS - elapsed;
  const isVisible = Boolean(notice) && Number.isFinite(publishedAt) && elapsed >= 0 && remaining > 0;
  banner.hidden = !isVisible;
  const popup = $("#girlsVolleyAnnouncementPopup");
  if (!isVisible) {
    if (popup) popup.hidden = true;
    return;
  }
  const popupDismissKey = "pplGirlsVolleyPopupDismissed:" + String(notice.published_at || "");
  if (popup) {
    popup.dataset.dismissKey = popupDismissKey;
    let dismissed = false;
    try { dismissed = window.sessionStorage.getItem(popupDismissKey) === "1"; } catch (_) {}
    popup.hidden = dismissed;
    const popupText = [
      ["#girlsVolleyPopupTag", "girlsVolleyPopupTag"],
      ["#girlsVolleyPopupTitle", "girlsVolleyBannerTitle"],
      ["#girlsVolleyPopupBody", "girlsVolleyBannerBody"],
      ["#girlsVolleyPopupRegister", "girlsVolleyBannerCta"],
      ["#girlsVolleyPopupClose", "girlsVolleyPopupClose"]
    ];
    popupText.forEach(([selector, key]) => {
      const element = $(selector);
      if (element) {
        if (selector === "#girlsVolleyPopupClose") element.setAttribute("aria-label", t(key));
        else element.textContent = t(key);
      }
    });
  }
  const bannerText = [
    ["#girlsVolleyBannerEyebrow", "girlsVolleyBannerEyebrow"],
    ["#girlsVolleyBannerTitle", "girlsVolleyBannerTitle"],
    ["#girlsVolleyBannerBody", "girlsVolleyBannerBody"],
    ["#girlsVolleyBannerRegister", "girlsVolleyBannerCta"]
  ];
  bannerText.forEach(([selector, key]) => {
    const element = $(selector);
    if (element) element.textContent = t(key);
  });
  girlsVolleyBannerExpiryTimer = window.setTimeout(() => {
    banner.hidden = true;
    if (popup) popup.hidden = true;
    girlsVolleyBannerExpiryTimer = null;
  }, Math.max(0, remaining) + 50);
}
function dismissGirlsVolleyballAnnouncementPopup() {
  const popup = $("#girlsVolleyAnnouncementPopup");
  if (!popup) return;
  const dismissKey = popup.dataset.dismissKey || "";
  if (dismissKey) {
    try { window.sessionStorage.setItem(dismissKey, "1"); } catch (_) {}
  }
  popup.hidden = true;
}

function renderAnnouncements(items = []) {
  const defaultAnnouncements = [
    { title:t("announcementRegistrationTitle"), body:t("announcementRegistrationBody") },
    { title:t("announcementFeesTitle"), body:t("announcementFeesBody") },
    { title:t("announcementPaymentTitle"), body:t("announcementPaymentBody") },
    { title:t("announcementDirectoryTitle"), body:t("announcementDirectoryBody") },
    { title:t("announcementFixturesTitle"), body:t("announcementFixturesBody") }
  ];
  const publishedItems = Array.isArray(items) ? items : [];
  const publishedTitles = new Set(publishedItems.map((item) => String(item.title || "").trim()));
  const announcements = [...publishedItems, ...defaultAnnouncements.filter((item) => !publishedTitles.has(item.title))];
  $("#announcements").innerHTML = announcements.map((item, index) => {
    const number = String(index + 1).padStart(2, "0");
    const isGirlsVolleyballNotice = item.title === GIRLS_VOLLEY_ANNOUNCEMENT_TITLE;
    const displayTitle = isGirlsVolleyballNotice && currentLanguage === "en" ? t("publicGirlsVolleyAnnouncementTitle") : item.title;
    const displayBody = isGirlsVolleyballNotice && currentLanguage === "en" ? t("publicGirlsVolleyAnnouncementBody") : item.body;
    return '<article class="announcement-card" aria-label="' + escapeHtml(displayTitle) + '">' +
      '<div class="announcement-card-top"><span class="announcement-number">' + number +
      '</span><span class="announcement-kicker">PPL 2026 <i>•</i> OFFICIAL UPDATE</span><span class="announcement-card-accent" aria-hidden="true"></span></div>' +
      '<strong class="announcement-title">' + escapeHtml(displayTitle) + '</strong>' +
      '<p class="announcement-body">' + escapeHtml(displayBody) + '</p>' +
      '<span class="announcement-card-footer">PUSHKARNA PREMIER LEAGUE <span>2026</span></span>' +
      '</article>';
  }).join("");
}

async function loadPublicData() {
  if (!supabaseClient) return;
  try {
    const [teamResult, playerResult] = await Promise.all([
      supabaseClient.from("ppl_public_teams").select("*").order("created_at", { ascending: false }),
      supabaseClient.from("ppl_public_players").select("team_id,name,father_name,village").order("name")
    ]);
    if (teamResult.error) throw teamResult.error;
    publicTeams = teamResult.data || [];
    if (playerResult.error) {
      // A roster query failure must never hide the registered team directory.
      publicPlayers = [];
      console.warn("Public player directory:", playerResult.error);
    } else {
      publicPlayers = playerResult.data || [];
    }

    // Render registered teams immediately. Player, announcements, fixtures,
    // results and transliteration requests continue independently afterwards.
    renderTeams();

    // Count each sport registration separately. A team using the same name in
    // Each sport category is counted as a separate team registration.
    const sportTeamCounts = {
      Cricket: publicTeams.filter((team) => team.sport === "Cricket").length,
      Volleyball: publicTeams.filter((team) => team.sport === "Volleyball").length,
      "Shooting Ball": publicTeams.filter((team) => team.sport === "Shooting Ball").length,
      "Volleyball-Girls": publicTeams.filter((team) => team.sport === "Volleyball-Girls").length
    };
    const totalSportRegistrations =
      sportTeamCounts.Cricket + sportTeamCounts.Volleyball + sportTeamCounts["Shooting Ball"] + sportTeamCounts["Volleyball-Girls"];

    $("#statTeams").textContent = totalSportRegistrations;
    $("#statCricket").textContent = sportTeamCounts.Cricket;
    $("#statVolley").textContent = sportTeamCounts.Volleyball;
    $("#statVolleyGirls").textContent = sportTeamCounts["Volleyball-Girls"];
    $("#statShoot").textContent = sportTeamCounts["Shooting Ball"];
    $("#countCricket").textContent = sportTeamCounts.Cricket;
    $("#countVolleyball").textContent = sportTeamCounts.Volleyball;
    $("#countVolleyballGirls").textContent = sportTeamCounts["Volleyball-Girls"];
    $("#countShootingBall").textContent = sportTeamCounts["Shooting Ball"];
  } catch (error) {
    $("#teamList").textContent = t("directoryUnavailable");
    console.error("Public directory:", error);
  }

  // Load the public announcement independently. A fixtures or results API
  // error must never prevent an approved homepage banner from appearing.
  const announcementsPromise = supabaseClient
    .from("ppl_announcements")
    .select("title,body,created_at,published_at,published")
    .eq("published", true)
    .order("created_at", { ascending: false });

  const fixturesPromise = supabaseClient
    .from("ppl_fixtures")
    .select("sport,group_name,round_name,round_order,match_number,match_key,team_a,team_b,match_date,match_time,venue,venue_location,venue_maps_url,published,is_bye,next_match_key,next_slot")
    .eq("published", true)
    .order("match_date");

  const resultsPromise = supabaseClient
    .from("ppl_results")
    .select("sport,match_key,winner_team,team_a,team_b,score_a,score_b,result_text,match_date,published")
    .eq("published", true)
    .order("match_date", { ascending: false });

  try {
    const announcements = await announcementsPromise;
    if (announcements.error) throw announcements.error;
    publicAnnouncements = announcements.data || [];
  } catch (announcementError) {
    publicAnnouncements = [];
    console.error("Could not load PPL public announcements:", announcementError);
  }
  renderAnnouncements(publicAnnouncements);
  renderGirlsVolleyballTemporaryBanner(publicAnnouncements);

  const [fixtures, results] = await Promise.all([fixturesPromise, resultsPromise]);
  publicFixtures = fixtures.data || [];
  publicResults = results.data || [];
  renderPublicFixturesResults();
  // Translation is a background enhancement and must never delay public data.
  void loadDirectoryTranslations();
}

function displayScheduleRound(value) {
  const raw = String(value || t("match"));
  if (currentLanguage !== "hi") return raw;
  const known = {
    "Semi-final":"सेमीफाइनल","Final":"फाइनल","Quarter-final":"क्वार्टर फाइनल","Quarterfinal":"क्वार्टर फाइनल",
    "Round of 16":"राउंड ऑफ 16","Round of 32":"राउंड ऑफ 32","Group Semi-final":"ग्रुप सेमीफाइनल","Group Final":"ग्रुप फाइनल",
    "League Round 1":"लीग राउंड 1","League Round 2":"लीग राउंड 2","Pre-quarterfinal":"प्री-क्वार्टर फाइनल"
  };
  if (known[raw]) return known[raw];
  const groupRound = raw.match(/^Group Round (\d+)$/i);
  if (groupRound) return "ग्रुप राउंड " + groupRound[1];
  const round = raw.match(/^Round (\d+)$/i);
  if (round) return "राउंड " + round[1];
  if (/^BYE/i.test(raw)) return t("byeAdvance");
  return scheduleText(raw);
}

function displayBracketGroup(group) {
  if (group === "A") return t("groupA");
  if (group === "B") return t("groupB");
  if (group === "C") return t("groupC");
  if (group === "D") return t("groupD");
  if (group === "Knockout") return t("knockoutStage");
  if (group === "Final") return t("finalStage");
  return currentLanguage === "hi" ? "अन्य मैच" : "Other matches";
}

function shootingBallScheduledRoundNumber(item) {
  if (!item || item.sport !== "Shooting Ball") return 0;

  const round = String(item.round_name || "").trim().toLowerCase();
  const roundPattern = /^round of 16$/.test(round)
    ? /^round of 16$/i
    : /quarter/.test(round)
      ? /quarter/i
      : /semi/.test(round)
        ? /semi/i
        : null;
  if (!roundPattern) return 0;

  const fixtures = publicFixtures
    .filter(candidate => candidate.sport === "Shooting Ball" &&
      roundPattern.test(String(candidate.round_name || "")) &&
      !candidate.is_bye)
    .slice()
    .sort((a,b) => {
      const dateA = String(a.match_date || "9999-99-99").trim().slice(0,10);
      const dateB = String(b.match_date || "9999-99-99").trim().slice(0,10);
      const dateOrder = dateA.localeCompare(dateB);
      if (dateOrder) return dateOrder;

      const timeA = formatScheduleTime(a.match_time) || "99:99";
      const timeB = formatScheduleTime(b.match_time) || "99:99";
      const timeOrder = timeA.localeCompare(timeB);
      if (timeOrder) return timeOrder;

      return Number(a.match_number || 0) - Number(b.match_number || 0) ||
        String(a.match_key || "").localeCompare(String(b.match_key || ""));
    });

  const index = fixtures.findIndex(candidate =>
    candidate === item || (item.match_key && candidate.match_key === item.match_key)
  );
  return index >= 0 ? index + 1 : 0;
}

function bracketMatchDisplayTitle(item) {
  if (!item) return "";
  const round = String(item.round_name || "").trim().toLowerCase();
  const number = Number(item.match_number || 0);
  if (round === "final") return "";
  if (round === "group final") return "GF";
  if (round.includes("pre-quarter")) return number ? "PQF" + number : "PQF";
  if (round.includes("quarter")) {
    const scheduleNumber = shootingBallScheduledRoundNumber(item);
    const displayNumber = scheduleNumber || number;
    return displayNumber ? "QF" + displayNumber : "QF";
  }
  if (round.includes("semi")) {
    if (round.includes("group")) {
      return currentLanguage === "hi" ? "फाइनलिस्ट" : "Finalist";
    }
    const scheduleNumber = shootingBallScheduledRoundNumber(item);
    const displayNumber = scheduleNumber || number;
    return displayNumber ? "SF" + displayNumber : "SF";
  }
  const scheduleNumber = shootingBallScheduledRoundNumber(item);
  const displayNumber = scheduleNumber || number;
  return displayNumber
    ? (currentLanguage === "hi" ? "मैच " + displayNumber : "Match " + displayNumber)
    : (currentLanguage === "hi" ? "मैच" : "Match");
}

function bracketMatchHeadingHtml(item) {
  const title=bracketMatchDisplayTitle(item);
  if(!title) return "";
  const hideRoundSubtitle=item.group_name==="Knockout" ||
    /group semi-final/i.test(String(item.round_name || "")) ||
    /group final/i.test(String(item.round_name || "")) ||
    /^final$/i.test(String(item.round_name || ""));
  return '<div class="bracket-match-head"><strong>' + escapeHtml(title) + '</strong>' +
    (hideRoundSubtitle ? "" :
      '<span>' + escapeHtml(displayScheduleRound(item.round_name || t("match"))) + '</span>') +
    '</div>';
}

function findBracketSourceFixture(fallbackKey, fixtureByKey = new Map()) {
  const key = String(fallbackKey || "").trim();
  if (!key || !(fixtureByKey instanceof Map)) return null;

  const direct = fixtureByKey.get(key);
  if (direct) return direct;

  const normalize = (value) => String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  const target = normalize(key);
  const fixtures = [...fixtureByKey.values()];

  // Prefer stable stored match keys / original fixture numbers before display aliases.
  const stableMatches = fixtures.filter(fixture => {
    const aliases = [fixture.match_key];
    const round = String(fixture.round_name || "").trim().toLowerCase();
    const number = Number(fixture.match_number || 0);

    if (number > 0) {
      if (round.includes("pre-quarter")) aliases.push("PQF" + number);
      else if (round.includes("quarter")) aliases.push("QF" + number);
      else if (round.includes("semi")) aliases.push("SF" + number);
      else if (!/^final$/.test(round)) {
        aliases.push("Match " + number, "M" + number, "मैच " + number);
      }
    }
    return aliases.some(alias => normalize(alias) === target);
  });
  if (stableMatches.length === 1) return stableMatches[0];
  if (stableMatches.length > 1) return null;

  const displayMatches = fixtures.filter(fixture =>
    normalize(bracketMatchDisplayTitle(fixture)) === target
  );
  return displayMatches.length === 1 ? displayMatches[0] : null;
}

function bracketWinnerDisplayText(source, fallbackKey = "") {
  if (source && ["A","B","C","D"].includes(source.group_name) &&
      (/group final/i.test(String(source.round_name || "")) ||
       (["Cricket","Volleyball"].includes(source.sport) && /^quarterfinal$/i.test(String(source.round_name || ""))))) {
    return displayBracketGroup(source.group_name) +
      (currentLanguage === "hi" ? " विजेता" : " Winner");
  }

  const fallback = String(fallbackKey || "").trim();
  const matchNumber = fallback.match(/(?:^|[^a-z])match[\s_-]*(\d+)\b/i) ||
    fallback.match(/(?:^|[^a-z])m[\s_-]*(\d+)\b/i);
  const roundNumber = fallback.match(/(?:^|[^a-z])(pqf|qf|sf)[\s_-]*(\d+)\b/i);
  const fallbackTitle = roundNumber
    ? roundNumber[1].toUpperCase() + Number(roundNumber[2])
    : matchNumber
      ? (currentLanguage === "hi" ? "मैच " : "Match ") + Number(matchNumber[1])
      : (/^final$/i.test(fallback) ? "" : fallback);

  const title = bracketMatchDisplayTitle(source) || fallbackTitle;
  if (!title) return currentLanguage === "hi" ? "विजेता" : "Winner";
  return currentLanguage === "hi" ? title + " का विजेता" : "Winner of " + title;
}

function displayAdminScheduleBracketParticipant(value, fixtureByKey = new Map(), resultByKey = new Map(), currentFixture = null) {
  const raw = String(value || "").trim();
  if (!/^Winner of /i.test(raw)) return directoryText(raw || t("toBeAnnounced"));

  const key = raw.replace(/^Winner of /i, "");
  const source = findBracketSourceFixture(key, fixtureByKey);

  // A recorded winner takes precedence over any placeholder label.
  const result = source?.match_key && resultByKey instanceof Map
    ? resultByKey.get(source.match_key)
    : null;
  const winningTeam = String(result?.winner_team || "").trim();
  if (winningTeam) return directoryText(winningTeam);

  // A BYE is an automatic advance.
  if (source?.is_bye) {
    const byeTeam = String(source.team_a || source.team_b || "").trim();
    if (byeTeam) return directoryText(byeTeam);
  }

  // Poster match numbers restart independently for every ground and date.
  // Always identify the feeder ground. For a single-day download, omit any
  // day suffix because the selected schedule already identifies the date.
  // In an all-days download, add Day-N only when the feeder is on another day.
  // Preserve the group-winner wording for group finals/quarterfinals.
  const isGroupWinner = source &&
    ["A", "B", "C", "D"].includes(String(source.group_name || "").trim()) &&
    (/group final/i.test(String(source.round_name || "")) ||
      (["Cricket", "Volleyball"].includes(source.sport) &&
       /^quarterfinal$/i.test(String(source.round_name || ""))));
  const scheduleNumber = Number(source?.admin_schedule_match_number || 0);
  if (!isGroupWinner && scheduleNumber > 0 &&
      ["Cricket", "Volleyball", "Volleyball-Girls", "Shooting Ball"].includes(source?.sport)) {
    const title = (currentLanguage === "hi" ? "मैच " : "Match ") + scheduleNumber;
    const groundLabel = source?.venue ? displayGround(source.venue) : "";
    const sourceDay = Number(source?.admin_schedule_day_number || 0);
    const currentDay = Number(currentFixture?.admin_schedule_day_number || 0);
    const showDayContext = currentFixture?.admin_schedule_show_day_context === true &&
      sourceDay > 0 && currentDay > 0 && sourceDay !== currentDay;
    const dayLabel = showDayContext ? "Day-" + sourceDay : "";
    const referenceContext = [groundLabel, dayLabel].filter(Boolean).join(" · ");
    const contextSuffix = referenceContext ? " (" + referenceContext + ")" : "";
    return currentLanguage === "hi"
      ? title + " का विजेता" + contextSuffix
      : "Winner of " + title + contextSuffix;
  }

  return bracketWinnerDisplayText(source, key);
}

function displayBracketParticipant(value, fixtureByKey = new Map(), resultByKey = new Map()) {
  const raw = String(value || "").trim();
  if (/^Winner of /i.test(raw)) {
    const key = raw.replace(/^Winner of /i, "");
    const source = findBracketSourceFixture(key, fixtureByKey);

    // Once the feeder match has a published result, show the actual advancing team.
    const result = source?.match_key && resultByKey instanceof Map
      ? resultByKey.get(source.match_key)
      : null;
    const winningTeam = String(result?.winner_team || "").trim();
    if (winningTeam) return directoryText(winningTeam);

    // A BYE is an automatic advance: show its team in the next-round slot.
    if (source?.is_bye) {
      const byeTeam = String(source.team_a || source.team_b || "").trim();
      if (byeTeam) return directoryText(byeTeam);
    }
    return bracketWinnerDisplayText(source, key);
  }
  return directoryText(raw || t("toBeAnnounced"));
}
function formatScheduleDate(value) {
  if (!value) return t("dateToBeAnnounced");
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? t("dateToBeAnnounced") :
    date.toLocaleDateString(currentLanguage === "hi" ? "hi-IN" : "en-IN", {
      weekday:"long", day:"numeric", month:"long", year:"numeric"
    });
}

function formatScheduleTime(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)/);
  if (!match) return "";
  return String(match[1]).padStart(2,"0") + ":" + match[2];
}

function updateSportTabSelection(containerId, dataAttribute, selectedSport) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll("button").forEach(button => {
    const selected = button.getAttribute(dataAttribute) === selectedSport;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
}

function getSportTeamCount(sport) {
  const sourceTeams = isAdmin && Array.isArray(adminDirectoryTeams) && adminDirectoryTeams.length
    ? adminDirectoryTeams.filter(team => team.status === "Confirmed")
    : publicTeams;
  return sourceTeams.filter(team => team.sport === sport).length;
}

function getExactSportMatchInfo(sport) {
  const teams = getSportTeamCount(sport);
  if (sport === "Volleyball-Girls") {
    return currentLanguage === "hi"
      ? "4 टीमों का नॉकआउट · 3 मैच (अभी " + teams + " पुष्ट)"
      : "4-team knockout · 3 matches (" + teams + " currently confirmed)";
  }
  const matches = Math.max(0,teams-1);
  return currentLanguage === "hi"
    ? matches + " मैच (" + teams + " टीमें)"
    : matches + " matches (" + teams + " teams)";
}

function getExpectedBracketMatchCount(sport) {
  if (sport === "Volleyball-Girls") return 3;
  return Math.max(0,getSportTeamCount(sport)-1);
}

function renderFixtureSportInfo(sport) {
  const details = {
    Cricket: {grounds:t("cricketGroundsInfo")},
    Volleyball: {grounds:t("volleyballGroundsInfo")},
    "Shooting Ball": {grounds:t("shootingGroundsInfo")},
    "Volleyball-Girls": {grounds:t("volleyballGroundsInfo")}
  };
  const info = details[sport] || details.Cricket;
  info.matches = getExactSportMatchInfo(sport);
  const groundNames = String(info.grounds || "").split("|").map(name => name.trim()).filter(Boolean);
  const groundMarkup = groundNames.length > 1
    ? '<div class="sport-detail-ground-list">' + groundNames.map(name => '<span>' + escapeHtml(name) + '</span>').join("") + '</div>'
    : '<strong>' + escapeHtml(groundNames[0] || info.grounds) + '</strong>';
  $("#fixtureSportInfo").innerHTML =
    '<div class="sport-detail-grid">' +
      '<article class="sport-detail-card"><span>' + escapeHtml(t("groundsLabel")) + '</span>' + groundMarkup + '</article>' +
      '<article class="sport-detail-card"><span>' + escapeHtml(t("matchesLabel")) + '</span><strong>' + escapeHtml(info.matches) + '</strong></article>' +
    '</div>';
}

function renderSportBracket(sport, fixtureSource = publicFixtures, resultSource = publicResults) {
  const bracketFixtures = fixtureSource.filter(item => item.sport === sport && item.group_name);
  const fixtureByKey = new Map(bracketFixtures.filter(item => item.match_key).map(item => [item.match_key,item]));
  const resultByKey = new Map(resultSource
    .filter(item => item.sport === sport && item.match_key)
    .map(item => [item.match_key,item]));

  const renderMatchCard = (item) => {
    const result = resultByKey.get(item.match_key);
    const winner = String(result?.winner_team || "").trim();
    if (item.is_bye) {
      const advancing = displayBracketParticipant(item.team_a || item.team_b, fixtureByKey, resultByKey);
      return '<article class="bracket-match-card bye" data-match-key="' + escapeHtml(item.match_key || "") +
        '" data-next-match-key="' + escapeHtml(item.next_match_key || "") +
        '" data-next-slot="' + escapeHtml(item.next_slot || "") + '"><div class="bracket-team-slot bye-team"><span>' +
        escapeHtml(advancing) + '</span><b>BYE</b></div></article>';
    }

    const teamA = displayBracketParticipant(item.team_a, fixtureByKey, resultByKey);
    const teamB = displayBracketParticipant(item.team_b, fixtureByKey, resultByKey);
    const scoreA = String(result?.score_a || "");
    const scoreB = String(result?.score_b || "");
    const winnerA = winner && winner === String(item.team_a || "").trim();
    const winnerB = winner && winner === String(item.team_b || "").trim();
    return '<article class="bracket-match-card" data-match-key="' + escapeHtml(item.match_key || "") +
      '" data-next-match-key="' + escapeHtml(item.next_match_key || "") +
      '" data-next-slot="' + escapeHtml(item.next_slot || "") + '">' + bracketMatchHeadingHtml(item) +
      '<div class="bracket-team-slot' + (winnerA ? ' is-winner' : '') + '"><span>' + escapeHtml(teamA) +
      '</span><b>' + escapeHtml(scoreA) + '</b></div>' +
      '<div class="bracket-team-slot' + (winnerB ? ' is-winner' : '') + '"><span>' + escapeHtml(teamB) +
      '</span><b>' + escapeHtml(scoreB) + '</b></div>' +
      (winner ? '<div class="bracket-winner">' + escapeHtml(t("winnerLabel")) + ': ' + escapeHtml(directoryText(winner)) + '</div>' : '') +
      '</article>';
  };

  const renderGroupSide = (groupName, sideClass) => {
    const items = bracketFixtures.filter(item => item.group_name === groupName)
      .sort((a,b) => (Number(a.round_order || 0) - Number(b.round_order || 0)) ||
        (Number(a.match_number || 0) - Number(b.match_number || 0)));
    if (!items.length) {
      return '<section class="bracket-side ' + sideClass + '"><h3>' +
        escapeHtml(displayBracketGroup(groupName)) + '</h3><p class="muted">' +
        escapeHtml(t("upcomingMatch")) + '</p></section>';
    }
    const rounds = new Map();
    items.forEach(item => {
      const key = String(item.round_order ?? item.round_name ?? "0");
      if (!rounds.has(key)) rounds.set(key,{name:item.round_name || t("match"),items:[]});
      rounds.get(key).items.push(item);
    });
    const columns = [...rounds.values()].map(round => {
      const isGroupTerminal = /^group final$/i.test(String(round.name || "")) ||
        (["Cricket","Volleyball"].includes(sport) && /^quarterfinal$/i.test(String(round.name || "")));
      return '<section class="bracket-stage-column' + (isGroupTerminal ? ' bracket-stage-final' : '') +
        '" data-round-name="' + escapeHtml(round.name || "") + '"><h4>' + escapeHtml(displayScheduleRound(round.name)) +
        '</h4><div class="bracket-stage-matches">' + round.items.map(renderMatchCard).join("") +
        '</div></section>';
    }).join("");
    return '<section class="bracket-side ' + sideClass + '"><h3>' +
      escapeHtml(displayBracketGroup(groupName)) + '</h3><div class="bracket-stages">' +
      columns + '</div></section>';
  };

  const renderSingleKnockout = (pendingText = t("girlsBracketPending")) => {
    const items = bracketFixtures.filter(item => item.group_name === "Knockout")
      .sort((a,b) => (Number(a.round_order || 0) - Number(b.round_order || 0)) ||
        (Number(a.match_number || 0) - Number(b.match_number || 0)));
    if (!items.length) return '<p class="muted">' + escapeHtml(pendingText) + '</p>';
    const rounds = new Map();
    items.forEach(item => {
      const key = String(item.round_order ?? item.round_name ?? "0");
      if (!rounds.has(key)) rounds.set(key,{name:item.round_name || t("match"),items:[]});
      rounds.get(key).items.push(item);
    });
    const columns = [...rounds.values()].map(round =>
      '<section class="bracket-stage-column' + (/^final$/i.test(String(round.name || "")) ? ' bracket-stage-final' : '') +
      '" data-round-name="' + escapeHtml(round.name || "") + '"><h4>' + escapeHtml(displayScheduleRound(round.name)) +
      '</h4><div class="bracket-stage-matches">' + round.items.map(renderMatchCard).join("") +
      '</div></section>'
    ).join("");
    return '<div class="tournament-bracket tournament-bracket-single-knockout">' +
      '<section class="bracket-side bracket-side-knockout"><h3>' + escapeHtml(t("singleKnockoutTitle")) +
      '</h3><div class="bracket-stages">' + columns + '</div></section></div>';
  };

  const renderShootingBallSingleKnockout = () => {
    // Shooting Ball has 16 teams and uses one direct knockout tree. Older
    // placeholder rows were tagged A/B; merge them into the same round columns.
    const items = bracketFixtures.slice()
      .sort((a,b) => (Number(a.round_order || 0) - Number(b.round_order || 0)) ||
        (Number(a.match_number || 0) - Number(b.match_number || 0)) ||
        String(a.group_name || "").localeCompare(String(b.group_name || "")));
    if (!items.length) return '<p class="muted">' + escapeHtml(t("bracketPending")) + '</p>';

    const rounds = new Map();
    items.forEach(item => {
      const key = String(item.round_order ?? item.round_name ?? "0");
      const displayRound = /^Group Semi-final$/i.test(String(item.round_name || ""))
        ? "Semi-final"
        : (item.round_name || t("match"));
      if (!rounds.has(key)) rounds.set(key,{name:displayRound,items:[]});
      rounds.get(key).items.push(item);
    });
    const columns = [...rounds.values()].map(round =>
      '<section class="bracket-stage-column' + (/^final$/i.test(String(round.name || "")) ? ' bracket-stage-final' : '') +
      '" data-round-name="' + escapeHtml(round.name || "") + '"><h4>' + escapeHtml(displayScheduleRound(round.name)) +
      '</h4><div class="bracket-stage-matches">' + round.items.map(renderMatchCard).join("") +
      '</div></section>'
    ).join("");
    return '<div class="tournament-bracket tournament-bracket-single-knockout">' +
      '<section class="bracket-side bracket-side-knockout"><h3>' + escapeHtml(t("singleKnockoutTitle")) +
      '</h3><div class="bracket-stages">' + columns + '</div></section></div>';
  };

  const publishedPlayoffSemiCount = bracketFixtures.filter(item => item.group_name === "Knockout" && /^semi-final$/i.test(String(item.round_name || ""))).length;
  const finalFixture = publishedPlayoffSemiCount === 2
    ? bracketFixtures.find(item => item.group_name === "Final")
    : null;
  const finalCard = finalFixture
    ? renderMatchCard(finalFixture)
    : '<p class="muted">' + escapeHtml(t("upcomingMatch")) + '</p>';
  const bracketBody = sport === "Shooting Ball"
    ? renderShootingBallSingleKnockout()
    : sport === "Volleyball-Girls"
      ? renderSingleKnockout()
      : bracketFixtures.length
        ? '<div class="tournament-bracket tournament-bracket-four-groups">' +
            '<div class="bracket-group-grid">' +
              renderGroupSide("A","bracket-side-a") +
              renderGroupSide("B","bracket-side-b") +
              renderGroupSide("C","bracket-side-c") +
              renderGroupSide("D","bracket-side-d") +
            '</div>' +
            '<div class="bracket-playoff-row">' +
              '<div class="bracket-playoff-semis">' +
                renderSingleKnockout(t("upcomingMatch"))
                  .replace('class="tournament-bracket tournament-bracket-single-knockout"','class="bracket-knockout-stage"')
                  .replace(escapeHtml(t("singleKnockoutTitle")),escapeHtml(t("playoffSemiFinals"))) +
              '</div>' +
              '<section class="bracket-final-column"><h3>' + escapeHtml(t("finalStage")) + '</h3>' + finalCard + '</section>' +
            '</div>' +
          '</div>'
        : '<p class="muted">' + escapeHtml(t("bracketPending")) + '</p>';

  return '<section class="sport-bracket-section"><h2>' + escapeHtml(t("bracketTitle")) +
    ' · ' + escapeHtml(displaySport(sport)) + '</h2>' + bracketBody + '</section>';
}

function drawBracketProgressionLines(root = document) {
  const brackets = root?.querySelectorAll
    ? Array.from(root.querySelectorAll(".tournament-bracket"))
    : [];
  brackets.forEach(bracket => {
    // Cricket and Volleyball have four independent group trees. Draw each
    // tree's connectors inside its own horizontally scrollable round track,
    // so the SVG scrolls with the cards and never gets clipped by other groups.
    if (bracket.classList.contains("tournament-bracket-four-groups")) {
      const drawGroupTrack = track => {
        const cards = Array.from(track.querySelectorAll(".bracket-match-card[data-match-key]"));
        if (!cards.length) return;

        const draw = () => {
          if (!track.isConnected) return;
          track.querySelector(":scope > .bracket-progression-layer")?.remove();

          // Vertically centre every receiving-round match between the
          // previous-round matches that feed it. Work from left to right so
          // each newly centred round becomes the measured source for the
          // following round (classic tournament-bracket alignment).
          cards.forEach(card => card.style.removeProperty("transform"));
          const stageColumns = Array.from(track.querySelectorAll(".bracket-stage-column"));
          stageColumns.forEach((stageColumn,index) => {
            if (index === 0) return;
            const previousCards = Array.from(
              stageColumns[index-1].querySelectorAll(".bracket-match-card[data-match-key]")
            );
            const receivingCards = Array.from(
              stageColumn.querySelectorAll(".bracket-match-card[data-match-key]")
            );
            receivingCards.forEach(target => {
              const targetKey = String(target.dataset.matchKey || "").trim();
              const feeders = previousCards.filter(source =>
                String(source.dataset.nextMatchKey || "").trim() === targetKey
              );
              if (!feeders.length) return;
              const feederCentres = feeders.map(source => {
                const rect = source.getBoundingClientRect();
                return rect.top + rect.height/2;
              });
              const desiredCentre = feederCentres.reduce((sum,value)=>sum+value,0)/feederCentres.length;
              const targetRect = target.getBoundingClientRect();
              const currentCentre = targetRect.top + targetRect.height/2;
              const offset = desiredCentre-currentCentre;
              target.style.transform = "translateY(" + offset + "px)";
            });
          });

          const width = Math.max(track.scrollWidth,track.clientWidth);
          const height = Math.max(track.scrollHeight,track.clientHeight);
          const trackRect = track.getBoundingClientRect();
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns,"svg");
          svg.setAttribute("class","bracket-progression-layer");
          svg.setAttribute("viewBox","0 0 " + width + " " + height);
          svg.setAttribute("width",String(width));
          svg.setAttribute("height",String(height));
          svg.setAttribute("aria-hidden","true");

          const cardByKey = new Map(cards.map(card => [card.dataset.matchKey,card]));
          const incoming = new Map();
          cards.forEach(card => {
            const targetKey = String(card.dataset.nextMatchKey || "").trim();
            if (!targetKey || !cardByKey.has(targetKey)) return;
            if (!incoming.has(targetKey)) incoming.set(targetKey,[]);
            incoming.get(targetKey).push(card);
          });

          const elementOffset = (element,edge) => {
            const rect = element.getBoundingClientRect();
            return {
              x:(edge === "right" ? rect.right : rect.left) - trackRect.left + track.scrollLeft,
              y:rect.top + rect.height/2 - trackRect.top + track.scrollTop
            };
          };
          const slotY = (target,slot) => {
            const slots = target.querySelectorAll(".bracket-team-slot");
            const index = String(slot || "").toUpperCase() === "B" ? 1 : 0;
            const selected = slots[index] || slots[0];
            return selected ? elementOffset(selected,"left").y : elementOffset(target,"left").y;
          };
          const addPath = d => {
            const path = document.createElementNS(ns,"path");
            path.setAttribute("d",d);
            svg.appendChild(path);
          };

          incoming.forEach((sources,targetKey) => {
            const target = cardByKey.get(targetKey);
            if (!target || !sources.length) return;
            // Each source match owns exactly one destination slot. Draw
            // separate paths to that A/B row rather than merging both feeders
            // into the centre of the next-round card.
            sources.forEach(source => {
              const from = elementOffset(source,"right");
              const to = elementOffset(target,"left");
              const targetY = slotY(target,source.dataset.nextSlot);
              const midX = from.x + (to.x-from.x)/2;
              addPath("M " + from.x + " " + from.y +
                " H " + midX + " V " + targetY + " H " + to.x);
            });
          });

          track.prepend(svg);
        };

        const scheduleDraw = () => window.requestAnimationFrame(() => window.requestAnimationFrame(draw));
        scheduleDraw();
        if (typeof ResizeObserver === "function") {
          track.__pplBracketObserver?.disconnect();
          const observer = new ResizeObserver(scheduleDraw);
          observer.observe(track);
          cards.forEach(card => observer.observe(card));
          track.__pplBracketObserver = observer;
        }
      };

      bracket.querySelectorAll(".bracket-group-grid .bracket-stages").forEach(drawGroupTrack);

      // Do not draw group-to-playoff connectors; keep each group tree independent.
      return;
    }

    // Direct knockout brackets (Shooting Ball and Girls' Volleyball) keep one
    // overlay spanning their complete sequence of round columns.
    const cards = Array.from(bracket.querySelectorAll(".bracket-match-card[data-match-key]"));
    if (!cards.length) return;

    const draw = () => {
      if (!bracket.isConnected) return;
      bracket.querySelector(".bracket-progression-layer")?.remove();

      const bracketRect = bracket.getBoundingClientRect();
      const width = Math.max(bracket.scrollWidth,bracket.clientWidth);
      const height = Math.max(bracket.scrollHeight,bracket.clientHeight);
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns,"svg");
      svg.setAttribute("class","bracket-progression-layer");
      svg.setAttribute("viewBox","0 0 " + width + " " + height);
      svg.setAttribute("width",String(width));
      svg.setAttribute("height",String(height));
      svg.setAttribute("aria-hidden","true");

      const cardByKey = new Map(cards.map(card => [card.dataset.matchKey,card]));
      const incoming = new Map();
      cards.forEach(card => {
        const targetKey = String(card.dataset.nextMatchKey || "").trim();
        if (!targetKey || !cardByKey.has(targetKey)) return;
        if (!incoming.has(targetKey)) incoming.set(targetKey,[]);
        incoming.get(targetKey).push(card);
      });

      const elementOffset = (element,edge) => {
        const rect = element.getBoundingClientRect();
        let x = (edge === "right" ? rect.right : rect.left) - bracketRect.left + bracket.scrollLeft;
        let y = rect.top + rect.height/2 - bracketRect.top + bracket.scrollTop;
        let parent = element.parentElement;
        while (parent && parent !== bracket) {
          x += parent.scrollLeft || 0;
          y += parent.scrollTop || 0;
          parent = parent.parentElement;
        }
        return {x,y};
      };
      const slotY = (target,slot) => {
        const slots = target.querySelectorAll(".bracket-team-slot");
        const index = String(slot || "").toUpperCase() === "B" ? 1 : 0;
        const selected = slots[index] || slots[0];
        if (!selected) return elementOffset(target,"left").y;
        return elementOffset(selected,"left").y;
      };
      const addPath = d => {
        const path = document.createElementNS(ns,"path");
        path.setAttribute("d",d);
        svg.appendChild(path);
      };
      const routeOneSource = (source,target,slot) => {
        const sourceRect = source.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const direction = (targetRect.left + targetRect.width/2) >= (sourceRect.left + sourceRect.width/2) ? 1 : -1;
        const from = elementOffset(source,direction > 0 ? "right" : "left");
        const to = elementOffset(target,direction > 0 ? "left" : "right");
        const targetY = slotY(target,slot);
        const midX = from.x + (to.x-from.x)/2;
        addPath("M " + from.x + " " + from.y + " H " + midX + " V " + targetY + " H " + to.x);
      };

      incoming.forEach((sources,targetKey) => {
        const target = cardByKey.get(targetKey);
        if (!target || !sources.length) return;
        sources.sort((a,b) => String(a.dataset.nextSlot || "").localeCompare(String(b.dataset.nextSlot || "")));
        const targetRect = target.getBoundingClientRect();
        const targetCenterX = targetRect.left + targetRect.width/2;
        const directions = sources.map(source => {
          const rect=source.getBoundingClientRect();
          return targetCenterX >= rect.left+rect.width/2 ? 1 : -1;
        });
        const sameSide = sources.length > 1 && directions.every(direction => direction === directions[0]);

        if (!sameSide) {
          sources.forEach(source => routeOneSource(source,target,source.dataset.nextSlot));
          return;
        }

        const direction=directions[0];
        const sourcePoints=sources.map(source => ({
          element:source,
          point:elementOffset(source,direction>0?"right":"left")
        })).sort((a,b)=>a.point.y-b.point.y);
        const targetEdge=elementOffset(target,direction>0?"left":"right");
        const nearestEdge=direction>0
          ? Math.max(...sourcePoints.map(item=>item.point.x))
          : Math.min(...sourcePoints.map(item=>item.point.x));
        const junctionX=nearestEdge+(targetEdge.x-nearestEdge)/2;
        sourcePoints.forEach(item => addPath("M "+item.point.x+" "+item.point.y+" H "+junctionX));

        if(sourcePoints.length>1) {
          const firstY=sourcePoints[0].point.y;
          const lastY=sourcePoints[sourcePoints.length-1].point.y;
          const joinY=(firstY+lastY)/2;
          addPath("M "+junctionX+" "+firstY+" V "+lastY);
          const targetY=elementOffset(target,"left").y;
          if(Math.abs(joinY-targetY)>1) addPath("M "+junctionX+" "+joinY+" V "+targetY);
          addPath("M "+junctionX+" "+targetY+" H "+targetEdge.x);
        } else {
          const targetY=slotY(target,sources[0].dataset.nextSlot);
          addPath("M "+junctionX+" "+sourcePoints[0].point.y+" V "+targetY+" H "+targetEdge.x);
        }
      });

      bracket.prepend(svg);
    };

    const scheduleDraw = () => window.requestAnimationFrame(() => window.requestAnimationFrame(draw));
    scheduleDraw();
    if (typeof ResizeObserver === "function") {
      bracket.__pplBracketObserver?.disconnect();
      const observer=new ResizeObserver(scheduleDraw);
      observer.observe(bracket);
      cards.forEach(card=>observer.observe(card));
      bracket.__pplBracketObserver=observer;
    }
  });
}

function renderPublicFixturesResults() {
  updateSportTabSelection("fixtureSportTabs","data-fixture-sport",activeFixtureSport);
  updateSportTabSelection("resultSportTabs","data-result-sport",activeResultSport);
  renderFixtureSportInfo(activeFixtureSport);

  const scheduled = publicFixtures.filter(item =>
    item.sport === activeFixtureSport && !item.is_bye && item.match_date && String(item.venue || "").trim()
  );
  const scheduleFixtureByKey = new Map(publicFixtures
    .filter(item => item.sport === activeFixtureSport && item.match_key)
    .map(item => [item.match_key,item]));
  const scheduleResultByKey = new Map(publicResults
    .filter(item => item.sport === activeFixtureSport && item.match_key)
    .map(item => [item.match_key,item]));
  const dateGroups = new Map();
  scheduled.forEach(item => {
    const date = item.match_date ? new Date(item.match_date) : null;
    const dateKey = date && !Number.isNaN(date.getTime())
      ? [date.getFullYear(),date.getMonth()+1,date.getDate()].join("-")
      : "undated";
    if (!dateGroups.has(dateKey)) dateGroups.set(dateKey,{date:date,grounds:new Map()});
    const dateGroup = dateGroups.get(dateKey);
    const ground = String(item.venue || "").trim() || t("groundToBeAnnounced");
    if (!dateGroup.grounds.has(ground)) dateGroup.grounds.set(ground,[]);
    dateGroup.grounds.get(ground).push(item);
  });
  const sortedDateGroups = [...dateGroups.entries()].sort((a,b) => {
    if (a[0] === "undated") return 1;
    if (b[0] === "undated") return -1;
    return a[1].date - b[1].date;
  });

  $("#fixtureList").innerHTML = sortedDateGroups.length ? sortedDateGroups.map(([key,group]) =>
    '<section class="schedule-date-group"><h2>' +
    escapeHtml(key === "undated" ? t("dateToBeAnnounced") : formatScheduleDate(group.date)) + '</h2>' +
    [...group.grounds.entries()].sort((a,b) => a[0].localeCompare(b[0])).map(([ground,matches]) => {
      const groundRecord=matches.find(item=>String(item.venue_location||"").trim() || String(item.venue_maps_url||"").trim()) || {};
      const groundLocation=String(groundRecord.venue_location||"").trim();
      const mapsUrl=String(groundRecord.venue_maps_url||"").trim();
      const safeMapsUrl=/^https:\/\/[^\s]+$/i.test(mapsUrl) ? mapsUrl : "";
      const locationMarkup=(groundLocation || safeMapsUrl)
        ? '<p class="schedule-ground-location">' +
          (groundLocation ? '<span>' + escapeHtml(t("groundLocationLabel")) + ':</span> ' + escapeHtml(groundLocation) : '') +
          (safeMapsUrl ? (groundLocation ? ' · ' : '') + '<a href="' + escapeHtml(safeMapsUrl) + '" target="_blank" rel="noopener noreferrer">' +
            escapeHtml(t("openGroundMap")) + '</a>' : '') + '</p>'
        : '';
      return '<section class="schedule-ground-group"><h3>🏟 ' +
        escapeHtml(ground === t("groundToBeAnnounced") ? ground : displayGround(ground)) + '</h3>' +
        locationMarkup +
        '<div class="schedule-match-list">' + matches.sort((a,b) =>
          String(a.match_time || "99:99").localeCompare(String(b.match_time || "99:99")) ||
          Number(a.match_number || 0) - Number(b.match_number || 0)
        ).map(item => {
          const time = formatScheduleTime(item.match_time);
          const groupLabel = item.group_name && !(activeFixtureSport === "Volleyball-Girls" && item.group_name === "Knockout")
            ? displayBracketGroup(item.group_name) : "";
          const round = displayScheduleRound(item.round_name || t("match"));
          const matchCode = bracketMatchDisplayTitle(item);
          const roundLabel = matchCode ? round + " · " + matchCode : round;
          return '<article class="schedule-match-card"><div class="schedule-match-meta"><strong>' +
            escapeHtml(displaySport(item.sport)) + (groupLabel ? " · " + escapeHtml(groupLabel) : "") +
            '</strong><span>' + escapeHtml(roundLabel) + '</span></div><p>' +
            escapeHtml(displayBracketParticipant(item.team_a, scheduleFixtureByKey, scheduleResultByKey)) + ' <b>' + escapeHtml(t("vs")) + '</b> ' +
            escapeHtml(displayBracketParticipant(item.team_b, scheduleFixtureByKey, scheduleResultByKey)) + '</p>' +
            (time ? '<small>' + escapeHtml(time) + '</small>' : '') + '</article>';
        }).join("") + '</div></section>';
    }).join("") + '</section>'
  ).join("") : '<p class="muted">' + escapeHtml(t("schedulePending")) + '</p>';

  $("#fixtureBracket").innerHTML = renderSportBracket(activeFixtureSport);
  drawBracketProgressionLines($("#fixtureBracket"));

  const resultFixtures = new Map(publicFixtures
    .filter(item => item.sport === activeResultSport && item.match_key)
    .map(item => [item.match_key,item]));
  const selectedResults = publicResults.filter(item => item.sport === activeResultSport);
  const resultByKey = new Map(selectedResults
    .filter(item => item.match_key)
    .map(item => [item.match_key,item]));
  $("#resultList").innerHTML = selectedResults.length
    ? '<div class="schedule-match-list">' + selectedResults.map(item => {
        const fixture = item.match_key ? resultFixtures.get(item.match_key) : null;
        const teamAValue = item.team_a || fixture?.team_a || t("teamA");
        const teamBValue = item.team_b || fixture?.team_b || t("teamB");
        const dateValue = item.match_date || fixture?.match_date;
        const teamA = displayBracketParticipant(teamAValue, resultFixtures, resultByKey);
        const teamB = displayBracketParticipant(teamBValue, resultFixtures, resultByKey);
        const scoreA = String(item.score_a || "");
        const scoreB = String(item.score_b || "");
        const winner = String(item.winner_team || "").trim();
        const matchTitle = fixture
          ? displayScheduleRound(fixture.round_name || t("match")) +
            (bracketMatchDisplayTitle(fixture) ? " · " + bracketMatchDisplayTitle(fixture) : "")
          : t("match");
        const resultText = item.result_text ? scheduleText(item.result_text) : "";
        return '<article class="schedule-match-card result-match-card"><div class="schedule-match-meta"><strong>' +
          escapeHtml(matchTitle) + '</strong><span>' +
          escapeHtml(dateValue ? formatScheduleDate(dateValue) : t("dateToBeAnnounced")) +
          '</span></div><p>' + escapeHtml(teamA) + ' <b>' + escapeHtml(t("vs")) + '</b> ' +
          escapeHtml(teamB) + '</p><div class="result-score-line"><strong>' +
          escapeHtml(scoreA + " : " + scoreB) + '</strong>' +
          (winner ? '<span class="result-winner">' + escapeHtml(t("winnerLabel")) + ': ' +
            escapeHtml(directoryText(winner)) + '</span>' : '') +
          '</div>' + (resultText ? '<small>' + escapeHtml(resultText) + '</small>' : '') +
          '</article>';
      }).join("") + '</div>'
    : '<p class="muted">' + escapeHtml(t("noResults")) + '</p>';
}

function textNeedsScriptConversion(value, language = currentLanguage) {
  const text = String(value || "").trim();
  if (!text) return false;
  const hasDevanagari = /[\u0900-\u097F]/u.test(text);
  const hasLatin = /[A-Za-z]/.test(text);
  return language === "hi" ? hasLatin : hasDevanagari;
}

function hasWrongDirectoryScript(value, language) {
  const text = String(value || "").trim();
  if (!text) return false;
  if (language === "en") return /[\\u0900-\\u097F]/u.test(text);
  // Keep single uppercase roster suffixes (A/B/C) in Latin script.
  return (text.match(/\\S+/g) || []).some(word =>
    /[A-Za-z]/u.test(word) && !/^[A-Z]$/u.test(word)
  );
}

function duplicateRecordDisplayValues(records) {
  return (Array.isArray(records) ? records : []).flatMap(record => [
    record?.name, record?.team_name, record?.captain_name, record?.father_name, record?.village
  ]).filter(value => String(value || "").trim());
}

function duplicateMeetingDisplayValues(cases) {
  const records = [];
  (Array.isArray(cases) ? cases : []).forEach(item => {
    records.push(...(item.records || []), ...(item.confirmedRecords || []));
    (item.confirmedPairs || []).forEach(pair => records.push(...(pair.records || [])));
  });
  return duplicateRecordDisplayValues(records);
}

async function ensureDirectoryValuesInLanguage(values, language = currentLanguage) {
  if (!["hi","en"].includes(language)) throw new Error("Unsupported display language.");
  const unique = [...new Set((Array.isArray(values) ? values : [])
    .map(normalizeDirectoryText).filter(Boolean))];
  const missing = [];

  unique.forEach(sourceText => {
    // Values already written in the selected script need no conversion.
    // Manual Admin corrections take precedence over saved transliteration cache.
    if (!textNeedsScriptConversion(sourceText,language)) return;

    const key = normalizeDirectoryText(sourceText);
    const row = adminTranslationBySource.get(key);
    const override = language === "hi"
      ? (row?.hindi_is_override ? String(row.hindi_text || "").trim() : "")
      : (row?.english_is_override ? String(row.english_text || "").trim() : "");
    const stored = language === "hi" ? String(row?.hindi_text || "").trim() : String(row?.english_text || "").trim();
    const cached = String(directoryTextTranslations.get(language + "::" + key) || "").trim();
    const selected = override || (stored && !hasWrongDirectoryScript(stored,language) ? stored : "") ||
      (cached && !hasWrongDirectoryScript(cached,language) ? cached : "");

    if (selected && !hasWrongDirectoryScript(selected,language)) {
      directoryTextTranslations.set(language + "::" + key,selected);
      return;
    }
    missing.push(key);
  });

  // Duplicate reports use only saved translations. Do not make report creation
  // depend on Sarvam credits or silently fall back to a mixed-script source name.
  if (missing.length) {
    const languageLabel = language === "hi" ? "Hindi" : "English";
    throw new Error(
      "The report was not generated because " + missing.length + " name value(s) do not yet have a saved " +
      languageLabel + " transliteration. Please save them in Admin → Translations and retry. " +
      "Examples: " + missing.slice(0,5).join(", ")
    );
  }
}

async function ensureDuplicateReportsInSelectedLanguage() {
  if (!isAdmin) return;
  const language = currentLanguage;
  if (adminDuplicateScanMatches.length) {
    const records = adminDuplicateScanMatches.flatMap(match => [match.left,match.right]).filter(Boolean);
    await ensureDirectoryValuesInLanguage(duplicateRecordDisplayValues(records),language);
    if (language === currentLanguage) {
      renderAdminDuplicateScanResults(adminDuplicateScanMatches,adminDuplicateScanRecordCount);
    }
  }
  if (adminDuplicateMeetingRegister?.cases) {
    await ensureDirectoryValuesInLanguage(duplicateMeetingDisplayValues(adminDuplicateMeetingRegister.cases),language);
    if (language === currentLanguage) {
      renderAdminDuplicateMeetingRegister(adminDuplicateMeetingRegister.cases,adminDuplicateMeetingRegister.generatedAt);
    }
  }
}

async function getDirectoryTranslationFailureMessage(error) {
  let detail = String(error?.message || "");
  const response = error?.context;
  if (response && typeof response.clone === "function") {
    try {
      const body = await response.clone().json();
      detail += " " + String(body?.error || body?.message || "");
    } catch (_) {
      // Retain the SDK error message when the response body is not JSON.
    }
  }
  const noCredits = /no credits available|insufficient credits|credit balance.*(?:empty|low|exhausted)/i.test(detail);
  if (noCredits) directoryTranslationCreditsExhausted = true;
  return noCredits ? t("directoryTranslationNoCredits") : t("directoryTranslationUnavailable");
}

function normalizeDirectoryText(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

function properCaseName(value) {
  return String(value ?? "")
    .toLocaleLowerCase("en-IN")
    .replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_, separator, letter) =>
      separator + letter.toLocaleUpperCase("en-IN")
    );
}

function preserveStandaloneLatinLetters(source, translated) {
  const originalWords = String(source ?? "").match(/\S+/g) || [];
  const translatedWords = String(translated ?? "").match(/\S+/g) || [];
  if (originalWords.length !== translatedWords.length) return String(translated ?? "");
  return translatedWords.map((word, index) => {
    const original = originalWords[index];
    const identifier = original.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    return /^[A-Z]$/.test(identifier) ? original : word;
  }).join(" ");
}

function directoryTextForLanguage(value, language = currentLanguage, translationRows = null) {
  const raw = String(value ?? "");
  const key = normalizeDirectoryText(raw);
  if (!key) return raw;
  const row = translationRows?.get(key) || adminTranslationBySource.get(key);
  const manualCorrection = language === "hi"
    ? (row?.hindi_is_override ? row.hindi_text : "")
    : (row?.english_is_override ? row.english_text : "");
  // Preserve the administrator-approved spelling exactly as saved.
  if (String(manualCorrection || "").trim()) return String(manualCorrection).trim();

  const storedTranslation = language === "hi" ? row?.hindi_text : row?.english_text;
  const translatedRaw =
    directoryTextTranslations.get(language + "::" + key) ||
    storedTranslation ||
    raw;
  if (language === "hi") return preserveStandaloneLatinLetters(key,translatedRaw);
  return language === "en" ? properCaseName(translatedRaw) : translatedRaw;
}

function directoryText(value) {
  return directoryTextForLanguage(value,currentLanguage);
}

const GROUND_DISPLAY_NAMES = {
  "Maa Sukhdevi Khel Stadium Bedla":{hi:"माँ सुखदेवी खेल स्टेडियम, बेदला",en:"Maa Sukhdevi Khel Stadium Bedla"},
  "Maharana Pratap Khelgaon Stadium - A":{hi:"महाराणा प्रताप खेलगाँव स्टेडियम - A",en:"Maharana Pratap Khelgaon Stadium - A"},
  "Maharana Pratap Khelgaon Stadium - B":{hi:"महाराणा प्रताप खेलगाँव स्टेडियम - B",en:"Maharana Pratap Khelgaon Stadium - B"},
  "Royal Kheda Stadium":{hi:"रॉयल खेड़ा स्टेडियम",en:"Royal Kheda Stadium"},
  "Royal Kheda Stadium - B":{hi:"रॉयल खेड़ा स्टेडियम - B",en:"Royal Kheda Stadium - B"},
  "Ground A - Mehro Ka Guda":{hi:"ग्राउंड A - मेहरों का गुड़ा",en:"Ground A - Mehro Ka Guda"},
  "Ground B - Mehro Ka Guda":{hi:"ग्राउंड B - मेहरों का गुड़ा",en:"Ground B - Mehro Ka Guda"},
  "Shootingball Ground Mehro ka Guda":{hi:"शूटिंगबॉल ग्राउंड मेहरों का गुड़ा",en:"Shootingball Ground Mehro ka Guda"}
};

function displayGround(value) {
  const raw=String(value||"").trim();
  const names=GROUND_DISPLAY_NAMES[raw];
  return names ? names[currentLanguage] : directoryText(raw);
}

function scheduleText(value) {
  const raw = String(value ?? "");
  const key = normalizeDirectoryText(raw);
  return scheduleTextTranslations.get(currentLanguage + "::" + key) || raw;
}

function directorySearchText(value) {
  const raw = String(value ?? "");
  return (raw + " " + directoryText(raw)).toLocaleLowerCase();
}

async function loadDirectoryTranslations() {
  if (!supabaseClient) return;
  if (directoryTranslationCreditsExhausted) {
    applyAdminTranslationOverrides();
    renderTeams();
    renderPublicFixturesResults();
    if (isAdmin) rerenderAdminTranslatedSurfaces();
    return;
  }
  const requestId = ++directoryTranslationRequestId;
  const targetLanguage = currentLanguage;
  const status = $("#directoryTranslationStatus");
  const proposedTeamTranslations = isAdmin ? adminPendingTeamChanges.map(request => request.proposed_team || {}) : [];
  const proposedPlayerTranslations = isAdmin ? adminPendingTeamChanges.flatMap(request => Array.isArray(request.proposed_players) ? request.proposed_players : []) : [];
  const sourceTeams = [...publicTeams, ...(isAdmin ? adminDirectoryTeams : []), ...proposedTeamTranslations];
  const sourcePlayers = [...publicPlayers, ...(isAdmin ? adminDirectoryPlayers : []), ...proposedPlayerTranslations];
  const sourceFixtures = publicFixtures;
  const sourceResults = publicResults;
  const strings = [];
  const seen = new Set();
  const scheduleStrings = [];
  const scheduleSeen = new Set();

  const add = (value) => {
    const text = normalizeDirectoryText(value);
    const cacheKey = targetLanguage + "::" + text;
    if (text && textNeedsScriptConversion(text, targetLanguage) &&
        !directoryTextTranslations.has(cacheKey) && !seen.has(text)) {
      strings.push(text);
      seen.add(text);
    }
  };
  const addScheduleTranslation = (value) => {
    const text = normalizeDirectoryText(value);
    const cacheKey = targetLanguage + "::" + text;
    if (text && textNeedsScriptConversion(text, targetLanguage) &&
        !scheduleTextTranslations.has(cacheKey) && !scheduleSeen.has(text)) {
      scheduleStrings.push(text);
      scheduleSeen.add(text);
    }
  };
  sourceTeams.forEach((team) => {
    add(team.team_name); add(team.captain_name); add(team.captain_father_name); add(team.village);
  });
  if (isAdmin) {
    adminProvisionalEntries.forEach((entry) => add(entry.team_name));
  }
  sourcePlayers.forEach((player) => {
    add(player.name); add(player.father_name); add(player.village);
  });
  sourceFixtures.forEach((fixture) => {
    addScheduleTranslation(fixture.round_name);
    add(fixture.team_a); add(fixture.team_b); add(fixture.venue);
  });
  sourceResults.forEach((result) => {
    add(result.team_a); add(result.team_b);
    addScheduleTranslation(result.result_text);
  });

  if (!strings.length && !scheduleStrings.length) {
    applyAdminTranslationOverrides();
    if (status) { status.hidden = true; status.textContent = ""; }
    renderTeams();
    renderPublicFixturesResults();
    if (isAdmin) rerenderAdminTranslatedSurfaces();
    return;
  }

  if (status) { status.hidden = true; status.textContent = ""; }
  renderTeams();
  try {
    const allTranslations = [];
    strings.sort((a,b) => a.localeCompare(b));
    for (let offset = 0; offset < strings.length; offset += 40) {
      const batch = strings.slice(offset, offset + 40);
      const requestKey = targetLanguage + "::transliterate::" + batch.join("\\u0000");
      let request = directoryTranslationInFlight.get(requestKey);
      if (!request) {
        request = supabaseClient.functions.invoke("ppl-transliterate", {
          body: { texts: batch, target_language: targetLanguage, conversion_mode: "transliterate" }
        }).finally(() => directoryTranslationInFlight.delete(requestKey));
        directoryTranslationInFlight.set(requestKey, request);
      }
      const { data, error } = await request;
      if (error) throw error;
      allTranslations.push(...(data?.translations || []));
    }
    if (requestId !== directoryTranslationRequestId) return;
    allTranslations.forEach((item) => {
      if (item && typeof item.source_text === "string" && typeof item.translated_text === "string") {
        directoryTextTranslations.set(targetLanguage + "::" + normalizeDirectoryText(item.source_text), item.translated_text);
      }
    });
    applyAdminTranslationOverrides();

    const allScheduleTranslations = [];
    scheduleStrings.sort((a,b) => a.localeCompare(b));
    for (let offset = 0; offset < scheduleStrings.length; offset += 40) {
      const batch = scheduleStrings.slice(offset, offset + 40);
      const requestKey = targetLanguage + "::translate::" + batch.join("\\u0000");
      let request = directoryTranslationInFlight.get(requestKey);
      if (!request) {
        request = supabaseClient.functions.invoke("ppl-transliterate", {
          body: { texts: batch, target_language: targetLanguage, conversion_mode: "translate" }
        }).finally(() => directoryTranslationInFlight.delete(requestKey));
        directoryTranslationInFlight.set(requestKey, request);
      }
      const { data, error } = await request;
      if (error) throw error;
      allScheduleTranslations.push(...(data?.translations || []));
    }
    if (requestId !== directoryTranslationRequestId) return;
    allScheduleTranslations.forEach((item) => {
      if (item && typeof item.source_text === "string" && typeof item.translated_text === "string") {
        scheduleTextTranslations.set(targetLanguage + "::" + normalizeDirectoryText(item.source_text), item.translated_text);
      }
    });

    const missing = strings.some((value) => !directoryTextTranslations.has(targetLanguage + "::" + normalizeDirectoryText(value))) ||
      scheduleStrings.some((value) => !scheduleTextTranslations.has(targetLanguage + "::" + normalizeDirectoryText(value)));
    if (status) {
      status.hidden = !missing;
      status.textContent = missing ? t("directoryTranslationUnavailable") : "";
    }
    renderTeams();
    renderPublicFixturesResults();
    if (isAdmin) rerenderAdminTranslatedSurfaces();
  } catch (error) {
    if (requestId !== directoryTranslationRequestId) return;
    applyAdminTranslationOverrides();
    console.warn("PPL directory script conversion:", error);
    if (status) { status.hidden = false; status.textContent = await getDirectoryTranslationFailureMessage(error); }
    renderTeams();
    renderPublicFixturesResults();
    if (isAdmin) rerenderAdminTranslatedSurfaces();
  }
}
function setDirectoryView(view) {
  activeDirectoryView = view === "players" ? "players" : "teams";
  if (activeDirectoryView !== "players") expandAllPlayerGroups = false;
  const showTeams = activeDirectoryView === "teams";
  $("#teamDirectoryPanel").hidden = !showTeams;
  $("#playerDirectoryPanel").hidden = showTeams;
  document.querySelectorAll("#directoryTabs [data-directory-view]").forEach((button) => {
    const selected = button.dataset.directoryView === activeDirectoryView;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", selected ? "true" : "false");
  });
  renderTeams();
}

function renderTeams() {
  document.querySelectorAll("#publicSportTabs [data-public-sport]").forEach((button) => {
    const selected = button.dataset.publicSport === activePublicSport;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", selected ? "true" : "false");
  });

  const filtered = publicTeams.filter((team) => team.sport === activePublicSport);
  const teamSearch = ($("#teamDirectorySearch")?.value || "").trim().toLocaleLowerCase();
  const visibleTeams = filtered.filter((team) => {
    const haystack = [team.team_name, team.captain_name, team.captain_father_name, team.village]
      .map(directorySearchText).join(" ");
    return !teamSearch || haystack.includes(teamSearch);
  });

  const teamCount = $("#teamDirectoryCount");
  if (teamCount) teamCount.textContent = t("directoryTeamCount", {count: visibleTeams.length});

  if (!filtered.length) {
    $("#teamList").innerHTML = '<div class="empty-directory"><strong>' + escapeHtml(t("noConfirmedTeams",{sport:displaySport(activePublicSport)})) +
      '</strong><p class="muted">' + escapeHtml(t("confirmedTeamsAppear")) + '</p></div>';
  } else if (!visibleTeams.length) {
    $("#teamList").innerHTML = '<div class="empty-directory">' + escapeHtml(t("noTeamSearchResults")) + '</div>';
  } else {
    $("#teamList").innerHTML = visibleTeams.map((team) => {
      const playerCount = publicPlayers.filter((player) => player.team_id === team.id).length + 1;
      const girlsRosterPending = team.sport === "Volleyball-Girls" && team.player_list_received === false;
      const rosterPendingBadge = girlsRosterPending
        ? '<span class="girls-roster-pending-pill">' + escapeHtml(t("girlsRosterPendingBadge")) + '</span>'
        : '';
      const rosterFootnote = girlsRosterPending
        ? t("girlsRosterPublicPending")
        : t("teamMemberCount",{count:playerCount});
      return '<article class="public-team-card public-team-summary-card">' +
        '<div class="public-team-heading"><div class="public-team-heading-main">' +
        '<span class="public-team-sport">' + escapeHtml(displaySport(team.sport)) + '</span><h3>' +
        escapeHtml(directoryText(team.team_name)) + '</h3>' + rosterPendingBadge + '</div><span class="roster-count">' + playerCount +
        '</span></div><div class="public-team-captain-grid">' +
        '<div><span>' + escapeHtml(t("teamCaptain")) + '</span><strong>' + escapeHtml(directoryText(team.captain_name || "—")) + '</strong></div>' +
        '<div><span>' + escapeHtml(t("captainFatherNameLabel")) + '</span><strong>' + escapeHtml(directoryText(team.captain_father_name || "—")) + '</strong></div>' +
        '<div><span>' + escapeHtml(t("playerVillage")) + '</span><strong>' + escapeHtml(directoryText(team.village || "—")) + '</strong></div>' +
        '</div><div class="team-members-footnote">' + escapeHtml(rosterFootnote) + '</div></article>';
    }).join("");
  }

  renderPlayerDirectory(filtered);
}

function renderPlayerDirectory(sportTeams) {
  const select = $("#playerTeamFilter");
  const previousTeam = select?.value || "";
  if (select) {
    const options = sportTeams.map((team) => '<option value="' + escapeHtml(team.id) + '">' +
      escapeHtml(directoryText(team.team_name)) + '</option>').join("");
    select.innerHTML = '<option value="">' + escapeHtml(t("allTeams")) + '</option>' + options;
    if (previousTeam && sportTeams.some((team) => String(team.id) === previousTeam)) {
      select.value = previousTeam;
    }
  }

  const selectedTeam = select?.value || "";
  const query = ($("#playerDirectorySearch")?.value || "").trim().toLocaleLowerCase();
  const groups = [];
  sportTeams.forEach((team) => {
    if (selectedTeam && String(team.id) !== selectedTeam) return;
    const captainName = String(team.captain_name || "").trim();
    const roster = publicPlayers
      .filter((player) => String(player.team_id) === String(team.id))
      .filter((player) => {
        if (!query) return true;
        const playerText = [player.name, player.father_name, player.village].map(directorySearchText).join(" ");
        const teamText = [
          team.team_name, team.captain_name, team.captain_father_name, team.village
        ].map(directorySearchText).join(" ");
        return playerText.includes(query) || teamText.includes(query);
      });
    if (roster.length || captainName) groups.push({team,roster});
  });

  const playerCount = groups.reduce((total, group) =>
    total + group.roster.length + (String(group.team.captain_name || "").trim() ? 1 : 0), 0);
  const summary = $("#playerDirectoryCount");
  if (summary) summary.textContent = t("playerDirectorySummary",{players:playerCount,teams:groups.length});

  if (!groups.length) {
    $("#playerList").innerHTML = '<div class="empty-directory">' + escapeHtml(t("noPlayerSearchResults")) + '</div>';
    return;
  }

  const expandGroups = Boolean(query || selectedTeam || expandAllPlayerGroups);
  $("#playerList").innerHTML = groups.map(({team,roster}) => {
    const captainName = String(team.captain_name || "").trim();
    const visibleRoster = captainName ? [{
      name: team.captain_name,
      father_name: team.captain_father_name,
      village: team.village,
      isCaptain: true
    }, ...roster] : roster;
    const girlsRosterPending = team.sport === "Volleyball-Girls" && team.player_list_received === false;
    return '<details class="player-team-group"' + (expandGroups ? ' open' : '') + '><summary><span class="player-team-group-title">' +
      '<strong>' + escapeHtml(directoryText(team.team_name)) + '</strong><small>' + escapeHtml(displaySport(team.sport)) +
      '</small>' + (girlsRosterPending ? '<span class="girls-roster-pending-pill">' + escapeHtml(t("girlsRosterPendingBadge")) + '</span>' : '') +
      '</span><span class="roster-count">' + visibleRoster.length + '</span></summary>' +
      '<div class="player-team-group-body">' +
      (girlsRosterPending ? '<p class="girls-roster-pending-note">' + escapeHtml(t("girlsRosterPublicPending")) + '</p>' : '') +
      '<div class="public-player-table"><div class="public-player-table-head" aria-hidden="true"><span>' +
      escapeHtml(t("playerName")) + '</span><span>' + escapeHtml(t("fatherName")) + '</span><span>' +
      escapeHtml(t("playerVillage")) + '</span></div><ol class="public-player-list">' +
      visibleRoster.map((player,index) =>
        '<li' + (player.isCaptain ? ' class="public-captain-player"' : '') + '><span class="public-player-name"><span class="player-index">' + (index+1) +
        '</span><span class="public-player-name-text">' + escapeHtml(directoryText(player.name || "—")) +
        (player.isCaptain ? '<span class="public-captain-role">' + escapeHtml(t("teamCaptain")) + '</span>' : '') +
        '</span></span><span class="public-player-detail" data-label="' + escapeHtml(t("fatherName")) +
        '">' + escapeHtml(directoryText(player.father_name || "—")) + '</span><span class="public-player-detail" data-label="' +
        escapeHtml(t("playerVillage")) + '">' + escapeHtml(directoryText(player.village || "—")) + '</span></li>'
      ).join("") + '</ol></div></div></details>';
  }).join("");
}


function parganaObjectionLabel(key) {
  const labels = {
    tab: ["परगणा / खिलाड़ी आपत्ति", "Pargana & Player Objections"],
    title: ["PPL 2026 — परगणा एवं खिलाड़ी आपत्ति रजिस्टर", "PPL 2026 — Pargana & Player Objection Register"],
    intro: ["यह आयोजक रजिस्टर गाँव / परगणा नियमों से जुड़े मामलों की जाँच करता है। खिलाड़ी के अपने गाँव की जिस खेल में कन्फर्म टीम उपलब्ध है, उस खेल में खिलाड़ी का उसी गाँव की किसी भी टीम से खेलना अपेक्षित है। यह नियम क्रिकेट, वॉलीबॉल, बालिका वॉलीबॉल और शूटिंग बॉल में अलग-अलग जाँचा जाता है। पुराने टीम प्रतिनिधित्व, वास्तविक निवास और स्वीकृत अपवादों की कमेटी अलग से समीक्षा करेगी; कोई खिलाड़ी स्वतः अयोग्य घोषित नहीं होगा।", "यह आयोजक रजिस्टर समिति-समीक्षा के लिए है।"],
    build: ["रजिस्टर तैयार / रिफ्रेश करें", "Build / Refresh Register"],
    print: ["प्रिंट / PDF सेव करें", "Print / Save as PDF"],
    manualTitle: ["कमेटी के समक्ष विचारार्थ मामला दर्ज करें", "कमेटी के समक्ष विचारार्थ मामला दर्ज करें"],
    player: ["खिलाड़ी / कप्तान चुनें", "Select player / captain"],
    category: ["आपत्ति का प्रकार", "Objection category"],
    reason: ["मामले का आधार / विस्तृत विवरण", "मामले का आधार / विस्तृत विवरण"],
    reference: ["7 परगणा: गिरवा • चवदाई (बिलोदा) • नवानिया • रेवाड़ा • मोठा • बोहेड़ा • मालवा", "7 Parganas: Girwa • Chaudai (Biloda) • Navaniya • Rewara • Mohta • Boheda • Malwa"],
    malwaSubdivisions: ["मालवा के उप-विभाग: धामनोद, बेहपुर और अमलावद", "Malwa subdivisions: Dhamnod, Behpur and Amlavad"],
    manualIntro: ["किसी भी सदस्य का नाम चुनकर उसके पुराने टीम प्रतिनिधित्व, निवास, पारिवारिक परिस्थिति, दस्तावेज़ों या नए नियम से होने वाले प्रभाव का पूरा विवरण लिखें।", "सदस्य का पूरा विवरण लिखें।"],
    submit: ["आपत्ति दर्ज करें", "Record Objection"],
    selectPlayer: ["खिलाड़ी चुनें", "Choose a player"],
    reasonPlaceholder: ["उदाहरण: यह खिलाड़ी वर्षों से लकड़वास 7 से खेलता आया है और अपने पैतृक गाँव अरनेड़ से कभी नहीं खेला। नए नियम से उसका पुराना प्रतिनिधित्व बदल रहा है। भाणेज़ के मामा के गाँव में रहने, वास्तविक निवास तथा राशन कार्ड / आधार दूसरे गाँव या परगणे में होने जैसी परिस्थितियाँ भी स्पष्ट लिखें।", "हिंदी में पूरा विवरण लिखें।"],
    ready: ["रजिस्टर तैयार करने के लिए ऊपर बटन दबाएँ।", "Select Build / Refresh Register to scan current team and player entries."],
    loading: ["परगणा सूची, सभी खेलों की गाँव-टीम पात्रता और खिलाड़ी रिकॉर्ड की जाँच हो रही है…", "Checking the Pargana map, village-team eligibility across sports and player records…"],
    loadFailed: ["रजिस्टर लोड नहीं हो सका: ", "Could not load the register: "],
    saved: ["आपत्ति दर्ज कर दी गई।", "Objection recorded."],
    statusSaved: ["कमेटी का निर्णय सेव हो गया।", "Committee decision saved."],
    addAuto: ["स्वचालित आपत्ति दर्ज करें", "Record Automatic Objection"],
    alreadySaved: ["आपत्ति पहले से दर्ज है", "Already recorded"],
    noCases: ["इस समय गाँव की टीम के नियम का कोई मामला, परगणा mismatch या दर्ज आपत्ति नहीं मिली।", "No village-team rule cases, Pargana mismatches or recorded objections were found."],
    autoMismatch: ["स्वचालित परगणा mismatch", "Automatic Pargana mismatch"],
    autoVillageRule: ["गाँव की टीम उपलब्ध होने पर दूसरी गाँव की टीम में पंजीकरण", "Player registered outside their village despite a home-village team being available"],
    teamMinimumNotMet: ["टीम में न्यूनतम सदस्य संख्या पूरी नहीं", "Team minimum roster strength not met"],
    teamRole: ["टीम", "Team"],
    currentStrength: ["वर्तमान सदस्य", "Current members"],
    requiredStrength: ["न्यूनतम आवश्यक", "Minimum required"],
    teamMinimumReason: ["इस टीम में कप्तान सहित कुल {actual} सदस्य हैं, जबकि इस खेल में कम से कम {required} सदस्य आवश्यक हैं। टीम न्यूनतम सदस्य संख्या पूरी नहीं कर रही है। यह टीम-स्तर की आपत्ति है, किसी खिलाड़ी पर व्यक्तिगत आरोप नहीं।", "This team currently has {actual} members including the captain; at least {required} are required for this sport. This is a team-level objection, not an allegation against an individual player."],
    manual: ["मैन्युअल आपत्ति", "Manual objection"],
    unresolved: ["गाँव का सत्यापन आवश्यक", "Village mapping needs verification"],
    needsMapping: ["टीम या खिलाड़ी के गाँव का मिलान आधिकारिक सूची से नहीं हो पाया। इसे अपने-आप गलत न मानें; कमेटी जाँच करे।", "The team or player's village could not be matched confidently to the supplied village list. Do not treat this as a violation without committee verification."],
    ambiguousMapping: ["इस गाँव का नाम एक से अधिक परगणों में मिलता है; अतिरिक्त पुष्टि आवश्यक है।", "This village name appears under more than one Pargana and needs additional verification."],
    teamVillage: ["टीम का गाँव", "Team village"],
    playerVillage: ["खिलाड़ी का गाँव", "Player village"],
    teamPargana: ["टीम का परगणा", "Team Pargana"],
    playerPargana: ["खिलाड़ी का परगणा", "Player Pargana"],
    team: ["टीम", "Team"],
    sport: ["खेल", "Sport"],
    status: ["स्थिति", "Status"],
    reasonLabel: ["आपत्ति", "Objection"],
    committeeDecision: ["कमेटी का निर्णय / टिप्पणी", "Committee decision / remarks"],
    saveDecision: ["निर्णय सेव करें", "Save Decision"],
    reviewActionTitle: ["कमेटी के समक्ष प्रस्तुत करने का निर्णय", "कमेटी के समक्ष प्रस्तुत करने का निर्णय"],
    reviewNoteLabel: ["कमेटी के समक्ष रखने का आधार / सदस्य की परिस्थिति", "कमेटी के समक्ष रखने का आधार"],
    reviewNotePlaceholder: ["हिंदी में पूरा मामला लिखें। जैसे: वर्षों से लकड़वास 7 से खेलना; भाणेज़ का मामा के गाँव में रहना; राशन कार्ड / आधार और वास्तविक निवास दूसरे गाँव या परगणे में होना; नए नियम से पड़ने वाला प्रभाव।", "हिंदी में पूरा विवरण लिखें।"],
    reviewNoteRequired: ["कमेटी के समक्ष रखने से पहले सदस्य के मामले का पूरा विवरण हिंदी में लिखें (कम से कम 10 अक्षर)।", "मामले का विवरण लिखें।"],
    noObjection: ["इस सदस्य पर आपत्ति नहीं", "इस सदस्य पर आपत्ति नहीं"],
    addToObjection: ["कमेटी के समक्ष रखें", "कमेटी के समक्ष रखें"],
    teamNoObjection: ["इस टीम पर आपत्ति नहीं", "इस टीम पर आपत्ति नहीं"],
    teamAddToObjection: ["टीम को कमेटी के समक्ष रखें", "टीम को कमेटी के समक्ष रखें"],
    teamReviewNoteLabel: ["टीम की स्थिति / न्यूनतम सदस्य संख्या पर कमेटी की टिप्पणी", "टीम की स्थिति / न्यूनतम सदस्य संख्या पर कमेटी की टिप्पणी"],
    teamReviewNotePlaceholder: ["टीम में सदस्य संख्या कम होने का कारण या कमेटी की टिप्पणी लिखें।", "टीम के बारे में कमेटी की टिप्पणी लिखें।"],
    notReviewed: ["निर्णय बाकी", "निर्णय बाकी"],
    reviewSaved: ["समीक्षा निर्णय और विवरण सेव हो गया।", "समीक्षा निर्णय और विवरण सेव हो गया।"],
    reviewFailed: ["समीक्षा विवरण सेव नहीं हुआ: ", "समीक्षा विवरण सेव नहीं हुआ: "],
    shortlistPrint: ["कमेटी के लिए चयनित मामलों की PDF", "कमेटी के लिए चयनित मामलों की PDF"],
    shortlistTitle: ["PPL 2026 — कमेटी के समक्ष विचारार्थ मामले", "PPL 2026 — कमेटी के समक्ष विचारार्थ मामले"],
    shortlistIntro: ["इस PDF में आयोजक द्वारा कमेटी के समक्ष रखने के लिए चुने गए सदस्यों के नाम और उनके मामलों का विवरण है।", "चयनित सदस्यों के मामलों का विवरण।"],
    shortlistEmpty: ["अभी किसी सदस्य का मामला कमेटी के समक्ष रखने के लिए चयनित नहीं है।", "अभी कोई मामला चयनित नहीं है।"],
    totalReviewed: ["निर्णय दिए गए", "निर्णय दिए गए"],
    totalNoObjection: ["आपत्ति हेतु नहीं", "आपत्ति हेतु नहीं"],
    totalAddedToObjection: ["कमेटी हेतु चयनित", "कमेटी हेतु चयनित"],
    generated: ["रजिस्टर तैयार किया गया", "Register generated"],
    totalAuto: ["स्वचालित नियम-जाँच", "स्वचालित नियम-जाँच"],
    totalManual: ["पहले से दर्ज मामले", "पहले से दर्ज मामले"],
    totalUnresolved: ["गाँव की पुष्टि आवश्यक", "गाँव की पुष्टि आवश्यक"],
    sportNone: ["इस खेल में कोई मामला नहीं मिला।", "इस खेल में कोई मामला नहीं मिला।"],
    reportNote: ["यह रजिस्टर नए नियमों से प्रभावित सदस्यों की परिस्थितियाँ कमेटी के सामने रखने के लिए है। प्रत्येक चयनित मामले पर अंतिम निर्णय कमेटी करेगी; केवल गाँव या परगणा का अंतर अपने-आप अनुचितता या अयोग्यता का प्रमाण नहीं है।", "इस रजिस्टर का उद्देश्य कमेटी के समक्ष परिस्थितियाँ रखना है।"],
    confirmed: ["उल्लंघन की पुष्टि", "Violation Confirmed"],
    exception: ["विशेष अनुमति / नियम परिवर्तन के आधार पर स्वीकार", "Exception / Rule-change Consideration Granted"],
    pending: ["समीक्षा लंबित", "Pending Review"],
    underReview: ["जाँच जारी", "Under Review"],
    cleared: ["आपत्ति निरस्त / खिलाड़ी पात्र", "Cleared / Eligible"],
    catPargana: ["परगणा अलग है", "Different Pargana"],
    catWrongTeam: ["गलत टीम / गाँव चयन", "Wrong team / village assignment"],
    catOtherRule: ["अन्य टूर्नामेंट नियम", "Other tournament rule"],
    catFairness: ["नियम परिवर्तन / निष्पक्षता पर विचार", "Rule-change / fairness review"],
    catOther: ["अन्य आपत्ति", "Other objection"],
    playerRole: ["खिलाड़ी", "Player"],
    captainRole: ["कप्तान", "Captain"],
    printNote: ["केवल आयोजक/कमेटी की समीक्षा के लिए। यह सूची किसी खिलाड़ी को स्वतः अयोग्य घोषित नहीं करती।", "For organiser / committee review only. This register does not automatically disqualify any player."]
  };
  const item = labels[key];
  // The entire Pargana objection section and both exports are Hindi-only.
  return item ? item[0] : key;
}

function normalizeParganaVillage(value) {
  return normalizePlayerFinderName(value).replace(/\s+/g, "");
}

function getParganaVillageVariants(value) {
  const raw = String(value || "").trim();
  const variants = [raw];
  if (!raw) return variants;
  // Team registrations may store village suffixes (Arnikheda A / Bedwas B).
  // These are still teams of the base village for village and Pargana checks.
  const villageTeamSuffix = raw.match(/^(.*?)\\s+[ABC123]$/i);
  if (villageTeamSuffix?.[1]?.trim()) variants.push(villageTeamSuffix[1].trim());
  const translationRow = adminTranslations.find(item =>
    normalizePlayerFinderName(item.source_text) === normalizePlayerFinderName(raw)
  );
  if (translationRow) variants.push(translationRow.hindi_text, translationRow.english_text);
  ["hi", "en"].forEach(language => {
    const translated = directoryTextTranslations.get(language + "::" + normalizeDirectoryText(raw));
    if (translated) variants.push(translated);
  });
  const seen = new Set();
  return variants.filter(item => {
    const key = normalizeParganaVillage(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function formatParganaName(row) {
  if (!row) return "—";
  const main = row.pargana_name_hi || row.pargana_name_en || "—";
  const subdivision = row.subdivision_hi || row.subdivision_en;
  return subdivision ? main + " (" + subdivision + ")" : main;
}

function parganaSportLabel(sport) {
  return ({
    "Cricket":"क्रिकेट",
    "Volleyball":"वॉलीबॉल",
    "Volleyball-Girls":"वॉलीबॉल (महिला)",
    "Shooting Ball":"शूटिंग बॉल"
  })[sport] || sport || "—";
}

function parganaAutomaticReasonHindi(record, teamParganaLabel = "—", playerParganaLabel = "—") {
  return "खिलाड़ी का दर्ज गाँव " + (record.village || "—") + " (" + playerParganaLabel +
    ") तथा टीम का गाँव " + (record.team_village || "—") + " (" + teamParganaLabel +
    ") अलग परगणों में आते हैं। सदस्य की वास्तविक परिस्थिति और पुराने प्रतिनिधित्व की कमेटी द्वारा अलग से जाँच आवश्यक है।";
}

// Build the village/team lookup once per register refresh. The prior implementation
// compared every player with every team and re-scanned every village alias each time,
 // which could freeze the browser on larger multi-sport rosters.
function buildParganaVillageEligibilityIndex() {
  const aliasRowsByKey = new Map();
  adminParganaVillageRows.forEach((row,rowIndex) => {
    const rawAliases = [
      row.village_name_hi,
      ...(Array.isArray(row.village_aliases) ? row.village_aliases : [])
    ].filter(Boolean);
    const aliases = new Set(
      rawAliases.flatMap(alias => getParganaVillageVariants(alias))
        .map(normalizeParganaVillage).filter(Boolean)
    );
    aliases.forEach(alias => {
      if (!aliasRowsByKey.has(alias)) aliasRowsByKey.set(alias,new Set());
      aliasRowsByKey.get(alias).add(rowIndex);
    });
  });

  const identityCache = new Map();
  const getIdentityKeys = village => {
    const rawKey = normalizePlayerFinderName(village || "");
    if (!rawKey) return new Set();
    if (identityCache.has(rawKey)) return identityCache.get(rawKey);
    const variants = getParganaVillageVariants(village);
    const aliases = new Set(variants.map(normalizeParganaVillage).filter(Boolean));
    const keys = new Set([...aliases].map(alias => "v:" + alias));
    aliases.forEach(alias => {
      (aliasRowsByKey.get(alias) || []).forEach(rowIndex => keys.add("r:" + rowIndex));
    });
    identityCache.set(rawKey,keys);
    return keys;
  };

  const confirmedTeamsBySportAndVillage = new Map();
  adminDirectoryTeams.forEach(team => {
    if (team.status !== "Confirmed" || !team.sport) return;
    getIdentityKeys(team.village).forEach(identityKey => {
      const lookupKey = team.sport + "\\u001f" + identityKey;
      if (!confirmedTeamsBySportAndVillage.has(lookupKey)) {
        confirmedTeamsBySportAndVillage.set(lookupKey,new Map());
      }
      confirmedTeamsBySportAndVillage.get(lookupKey).set(String(team.id),team);
    });
  });

  const getConfirmedTeams = (sport,village) => {
    if (!sport || !String(village || "").trim()) return [];
    const matches = new Map();
    getIdentityKeys(village).forEach(identityKey => {
      const teams = confirmedTeamsBySportAndVillage.get(sport + "\\u001f" + identityKey);
      if (teams) teams.forEach((team,id) => matches.set(id,team));
    });
    return [...matches.values()];
  };

  const sameVillage = (leftVillage,rightVillage) => {
    const leftKeys = getIdentityKeys(leftVillage);
    const rightKeys = getIdentityKeys(rightVillage);
    for (const key of leftKeys) if (rightKeys.has(key)) return true;
    return false;
  };

  return {getConfirmedTeams,sameVillage};
}

function parganaVillageNamesMatch(leftVillage,rightVillage,index = null) {
  const eligibilityIndex = index || buildParganaVillageEligibilityIndex();
  return eligibilityIndex.sameVillage(leftVillage,rightVillage);
}

function getConfirmedTeamsForParganaVillage(sport,village,index = null) {
  const eligibilityIndex = index || buildParganaVillageEligibilityIndex();
  return eligibilityIndex.getConfirmedTeams(sport,village);
}

function parganaVillageTeamAutomaticReasonHindi(record) {
  const homeTeams = Array.isArray(record.home_village_teams)
    ? record.home_village_teams
    : getConfirmedTeamsForParganaVillage(record.sport,record.village);
  const homeTeamNames = homeTeams.map(team => directoryTextForLanguage(team.team_name,"hi")).filter(Boolean);
  const homeTeamText = homeTeamNames.length ? homeTeamNames.join(" / ") : "—";
  return "खिलाड़ी का दर्ज गाँव " + directoryTextForLanguage(record.village || "—","hi") + " है। " +
    parganaSportLabel(record.sport) + " में इस गाँव की अपनी टीम (" + homeTeamText +
    ") कन्फर्म होकर भाग ले रही है, लेकिन खिलाड़ी दूसरी गाँव की टीम " +
    directoryTextForLanguage(record.team_name || "—","hi") + " (" + directoryTextForLanguage(record.team_village || "—","hi") +
    ") में दर्ज है। नियम के अनुसार अपने गाँव की टीम उपलब्ध होने पर खिलाड़ी को उसी गाँव की किसी भी टीम से खेलना चाहिए। वास्तविक पात्रता और किसी स्वीकृत अपवाद की कमेटी जाँच करे।";
}

function isHindiParganaCaseText(value) {
  return /[\u0900-\u097F]/.test(String(value || ""));
}

function parganaReviewGroundHindi(record, review, teamParganaLabel = "—", playerParganaLabel = "—") {
  const savedGround = String(review?.review_note || "").trim();
  if (savedGround && isHindiParganaCaseText(savedGround)) return savedGround;
  const oldGround = String(record.objection_reason || "").trim();
  if (oldGround && isHindiParganaCaseText(oldGround)) return oldGround;
  if (record.objection_type === "wrong_team_village" || record._reviewCaseType === "village_team_mismatch") {
    return parganaVillageTeamAutomaticReasonHindi(record);
  }
  if (record.source === "automatic" || record._reviewCaseType === "pargana_mismatch") {
    return parganaAutomaticReasonHindi(record,teamParganaLabel,playerParganaLabel);
  }
  if (record._reviewCaseType === "village_mapping_unverified") return parganaObjectionLabel("needsMapping");
  return "इस सदस्य का मामला कमेटी के समक्ष विचारार्थ दर्ज है। विस्तृत विवरण हिंदी में अद्यतन किया जाना शेष है।";
}

function findParganaForVillage(village) {
  const variants = new Set(getParganaVillageVariants(village).map(normalizeParganaVillage));
  const matches = adminParganaVillageRows.filter(row => {
    const aliases = [row.village_name_hi, ...(Array.isArray(row.village_aliases) ? row.village_aliases : [])];
    return aliases.some(alias => variants.has(normalizeParganaVillage(alias)));
  });
  const byPargana = new Map();
  matches.forEach(row => {
    if (!byPargana.has(row.pargana_code)) byPargana.set(row.pargana_code, row);
  });
  const found = [...byPargana.values()];
  if (!found.length) return {status:"unmapped", pargana:null, matches:[]};
  if (found.length > 1) return {status:"ambiguous", pargana:null, matches:found};
  return {status:"mapped", pargana:found[0], matches:found};
}

function getParganaRosterRecords() {
  const teams = adminDirectoryTeams.filter(team => team.status !== "Rejected");
  const teamsById = new Map(teams.map(team => [String(team.id), team]));
  const records = [];

  adminDirectoryPlayers.forEach(player => {
    const team = teamsById.get(String(player.team_id));
    if (!team) return;
    records.push({
      id:"player:" + String(player.id),
      record_type:"player",
      player_id:String(player.id),
      team_id:String(team.id),
      name:player.name || player.player_name || "",
      father_name:player.father_name || player.player_father_name || "",
      village:player.village || player.player_village || "",
      mobile:player.mobile || player.player_mobile || "",
      team_name:player.team_name || team.team_name || "",
      team_village:team.village || "",
      sport:player.sport || team.sport || "",
      team_status:team.status || ""
    });
  });

  teams.forEach(team => {
    if (!String(team.captain_name || "").trim()) return;
    records.push({
      id:"captain:" + String(team.id),
      record_type:"captain",
      player_id:null,
      team_id:String(team.id),
      name:team.captain_name || "",
      father_name:team.captain_father_name || "",
      village:team.village || "",
      mobile:team.captain_phone || "",
      team_name:team.team_name || "",
      team_village:team.village || "",
      sport:team.sport || "",
      team_status:team.status || ""
    });
  });
  return records;
}

function getParganaAutoReviewCases(villageEligibilityIndex = buildParganaVillageEligibilityIndex()) {
  const mismatches = [];
  const villageTeamMismatches = [];
  const unresolved = [];
  // Only confirmed teams count as participating village teams. A player must be
  // reviewed within the same sport; a village team in another sport is irrelevant.
  const rosterRecords = getParganaRosterRecords();
  rosterRecords.filter(record => record.record_type === "player").forEach(record => {
    const homeVillageTeams = villageEligibilityIndex.getConfirmedTeams(record.sport,record.village);
    // Any team whose own registered village matches the player's village is
    // acceptable (A/B/C teams included), even if that specific team is pending.
    const alreadyWithHomeVillageTeam = villageEligibilityIndex.sameVillage(record.team_village,record.village);
    if (homeVillageTeams.length && !alreadyWithHomeVillageTeam) {
      villageTeamMismatches.push({
        ...record,
        home_village_teams:homeVillageTeams.map(team => ({
          id:String(team.id),
          team_name:team.team_name || "",
          village:team.village || ""
        })),
        objection_type:"wrong_team_village",
        source:"automatic",
        status:"Pending",
        _reviewCaseType:"village_team_mismatch"
      });
    }

    // Keep the existing seven-Pargana mismatch check as a separate rule.
    const teamMatch = findParganaForVillage(record.team_village);
    const playerMatch = findParganaForVillage(record.village);
    if (teamMatch.status === "mapped" && playerMatch.status === "mapped") {
      if (teamMatch.pargana.pargana_code !== playerMatch.pargana.pargana_code) {
        mismatches.push({
          ...record,
          team_match:teamMatch,
          player_match:playerMatch,
          team_pargana:teamMatch.pargana,
          player_pargana:playerMatch.pargana,
          objection_type:"pargana_mismatch",
          source:"automatic",
          status:"Pending",
          _reviewCaseType:"pargana_mismatch"
        });
      }
      return;
    }
    // A player whose village is ambiguous or not yet in the reference list is
    // kept in a verification queue; it is never automatically called a violation.
    unresolved.push({
      ...record,
      team_match:teamMatch,
      player_match:playerMatch
    });
  });
  const playerIdsByTeam = new Map();
  adminDirectoryPlayers.forEach(player => {
    const teamId = String(player.team_id || "");
    if (!teamId) return;
    if (!playerIdsByTeam.has(teamId)) playerIdsByTeam.set(teamId,[]);
    playerIdsByTeam.get(teamId).push(String(player.id || ""));
  });
  const teamMinimumMismatches = [];
  adminDirectoryTeams.filter(team => team.status === "Confirmed").forEach(team => {
    const minimum = minimumPlayersForSport(team.sport);
    if (!minimum) return;
    // Girls Volleyball may be confirmed with its player list pending; apply its
    // minimum only after the organiser records that the roster has arrived.
    if (team.sport === "Volleyball-Girls" && team.player_list_received === false) return;
    const rosterIds = (playerIdsByTeam.get(String(team.id)) || []).filter(Boolean).sort();
    const currentMembers = rosterIds.length+1;
    if (currentMembers >= minimum) return;
    teamMinimumMismatches.push({
      id:"team-minimum:" + String(team.id),
      record_type:"team",
      player_id:null,
      team_id:String(team.id),
      name:team.team_name || "",
      player_name:team.team_name || "",
      father_name:"",
      village:team.village || "",
      player_village:team.village || "",
      mobile:"",
      team_name:team.team_name || "",
      team_village:team.village || "",
      sport:team.sport,
      team_status:team.status,
      current_member_count:currentMembers,
      minimum_member_count:minimum,
      roster_signature:rosterIds.join(","),
      objection_type:"team_minimum_not_met",
      source:"automatic",
      status:"Pending",
      _reviewCaseType:"team_minimum_not_met"
    });
  });
  return {mismatches, villageTeamMismatches, teamMinimumMismatches, unresolved, villageEligibilityIndex};
}

function renderParganaObjectionPlayerOptions(selectedValue = "") {
  const select = $("#parganaObjectionPlayer");
  if (!select) return;
  const searchField = $("#parganaObjectionPlayerSearch");
  const searchQuery = normalizePlayerFinderName(searchField?.value || "");
  const records = getParganaRosterRecords().sort((a,b) =>
    directoryTextForLanguage(a.name,"hi").localeCompare(directoryTextForLanguage(b.name,"hi"), "hi-IN")
  );
  const filteredRecords = searchQuery
    ? records.filter(record => normalizePlayerFinderName([
        record.name,
        record.father_name,
        record.mobile,
        record.player_mobile,
        record.team_name,
        record.team_village,
        record.village,
        record.sport,
        record.record_type === "captain" ? parganaObjectionLabel("captainRole") : parganaObjectionLabel("playerRole")
      ].filter(Boolean).join(" ")).includes(searchQuery))
    : records;

  select.innerHTML =
    '<option value="">' + escapeHtml(parganaObjectionLabel("selectPlayer")) + '</option>' +
    filteredRecords.map(record => {
      const key = record.record_type + ":" + record.team_id +
        (record.record_type === "player" ? ":" + record.player_id : "");
      const label = directoryTextForLanguage(record.name,"hi") + " — " +
        directoryTextForLanguage(record.team_name,"hi") + " (" +
        directoryTextForLanguage(record.village || "—","hi") + ")" +
        (record.record_type === "captain" ? " — " + parganaObjectionLabel("captainRole") : "");
      return '<option value="' + escapeHtml(key) + '">' + escapeHtml(label) + '</option>';
    }).join("") +
    (!filteredRecords.length && searchQuery
      ? '<option value="" disabled>कोई सदस्य नहीं मिला</option>'
      : "");
  if (selectedValue) select.value = selectedValue;
  const searchStatus = $("#parganaObjectionPlayerSearchStatus");
  if (searchStatus) {
    searchStatus.textContent = searchQuery
      ? filteredRecords.length + " सदस्य मिले। नीचे सूची से सही सदस्य चुनें।"
      : records.length + " सदस्य उपलब्ध हैं।";
  }
}

function getParganaRosterRecordByKey(key) {
  return getParganaRosterRecords().find(record => {
    const recordKey = record.record_type + ":" + record.team_id +
      (record.record_type === "player" ? ":" + record.player_id : "");
    return recordKey === key;
  }) || null;
}

function parganaReviewRecordKey(record) {
  // Live rows use stable team/player UUIDs. Historical objection snapshots can
  // outlive deleted roster rows, so use the saved objection id as a fallback.
  const teamKey = String(record.team_id || "snapshot");
  const personKey = record.record_type === "player"
    ? String(record.player_id || ("snapshot-" + String(record.id || "unknown")))
    : record.record_type === "team"
      ? "team-" + String(record.roster_signature || record.current_member_count || "current")
      : (record.team_id ? "captain" : ("snapshot-" + String(record.id || "captain")));
  const caseSuffix = record._reviewCaseType === "village_team_mismatch" ? ":village_team_mismatch" :
    record._reviewCaseType === "team_minimum_not_met" ? ":team_minimum_not_met" : "";
  return record.record_type + ":" + teamKey + ":" + personKey + caseSuffix;
}

function getParganaReviewDecision(record) {
  const key = parganaReviewRecordKey(record);
  return adminParganaPlayerReviews.find(item => item.record_key === key) || null;
}

function renderParganaReviewActions(record) {
  const key = parganaReviewRecordKey(record);
  const review = getParganaReviewDecision(record);
  const decision = review?.decision || (record._isSavedObjection ? "add_to_objection" : "");
  const statusLabel = decision === "no_objection"
    ? parganaObjectionLabel("noObjection")
    : decision === "add_to_objection"
      ? parganaObjectionLabel("addToObjection")
      : parganaObjectionLabel("notReviewed");
  const noteValue = review?.review_note ||
    (record._isSavedObjection && record.source !== "automatic" ? record.objection_reason : "") || "";
  const noObjectionLabel = record.record_type === "team" ? "teamNoObjection" : "noObjection";
  const addToCommitteeLabel = record.record_type === "team" ? "teamAddToObjection" : "addToObjection";
  const noteLabel = record.record_type === "team" ? "teamReviewNoteLabel" : "reviewNoteLabel";
  const notePlaceholder = record.record_type === "team" ? "teamReviewNotePlaceholder" : "reviewNotePlaceholder";
  return '<div class="pargana-objection-review-actions">' +
    '<div class="pargana-objection-review-heading"><strong>' +
      escapeHtml(parganaObjectionLabel("reviewActionTitle")) + '</strong>' +
      '<span class="pargana-objection-review-state ' + (decision || "unreviewed") + '">' +
        escapeHtml(statusLabel) + '</span></div>' +
    '<label class="pargana-objection-review-note"><span>' +
      escapeHtml(parganaObjectionLabel(noteLabel)) + '</span>' +
      '<textarea rows="3" maxlength="2000" data-pargana-review-note="' + escapeHtml(key) +
        '" placeholder="' + escapeHtml(parganaObjectionLabel(notePlaceholder)) + '">' +
        escapeHtml(noteValue) + '</textarea></label>' +
    '<div class="pargana-objection-review-buttons">' +
      '<button type="button" class="outline' + (decision === "no_objection" ? ' is-selected' : '') +
        '" data-pargana-review-key="' + escapeHtml(key) + '" data-pargana-review-decision="no_objection" aria-pressed="' + (decision === "no_objection" ? "true" : "false") + '">' +
        escapeHtml(parganaObjectionLabel(noObjectionLabel)) + '</button>' +
      '<button type="button" class="primary' + (decision === "add_to_objection" ? ' is-selected' : '') +
        '" data-pargana-review-key="' + escapeHtml(key) + '" data-pargana-review-decision="add_to_objection" aria-pressed="' + (decision === "add_to_objection" ? "true" : "false") + '">' +
        escapeHtml(parganaObjectionLabel(addToCommitteeLabel)) + '</button>' +
    '</div></div>';
}

function getParganaObjectionShortlist(records) {
  const selected = new Map();
  records.forEach(record => {
    const review = getParganaReviewDecision(record);
    const decision = review?.decision || (record._isSavedObjection ? "add_to_objection" : "");
    if (decision === "add_to_objection") selected.set(parganaReviewRecordKey(record), record);
  });
  return [...selected.values()].sort((a,b) =>
    ["Cricket","Volleyball","Volleyball-Girls","Shooting Ball"].indexOf(a.sport) -
      ["Cricket","Volleyball","Volleyball-Girls","Shooting Ball"].indexOf(b.sport) ||
    String(a.name || a.player_name || "").localeCompare(String(b.name || b.player_name || ""), "hi-IN")
  );
}

function renderParganaObjectionCase(record, kind) {
  const isAuto = kind === "automatic";
  const isSavedAuto = !isAuto && kind !== "unresolved" && record.source === "automatic";
  const isUnresolved = kind === "unresolved";
  const savedReview = getParganaReviewDecision(record);
  const reviewDecision = savedReview?.decision || "unreviewed";
  const statusLabels = {
    "Pending":parganaObjectionLabel("pending"),
    "Under Review":parganaObjectionLabel("underReview"),
    "Cleared":parganaObjectionLabel("cleared"),
    "Violation Confirmed":parganaObjectionLabel("confirmed"),
    "Exception Granted":parganaObjectionLabel("exception")
  };
  const status = reviewDecision === "no_objection"
    ? parganaObjectionLabel("cleared")
    : isUnresolved
      ? parganaObjectionLabel("unresolved")
      : isAuto ? parganaObjectionLabel("pending") : (statusLabels[record.status] || record.status);
  const teamPargana = record.team_pargana ||
    (record.team_match?.status === "mapped" ? record.team_match.pargana : null);
  const playerPargana = record.player_pargana ||
    (record.player_match?.status === "mapped" ? record.player_match.pargana : null);
  const teamParganaLabel = teamPargana
    ? formatParganaName(teamPargana)
    : (record.team_match?.status === "ambiguous" ? parganaObjectionLabel("ambiguousMapping") : "—");
  const playerParganaLabel = playerPargana
    ? formatParganaName(playerPargana)
    : (record.player_match?.status === "ambiguous" ? parganaObjectionLabel("ambiguousMapping") : "—");

  const categoryLabels = {
    pargana_mismatch:parganaObjectionLabel("catPargana"),
    wrong_team_village:parganaObjectionLabel("catWrongTeam"),
    other_rule:parganaObjectionLabel("catOtherRule"),
    rule_change_fairness:parganaObjectionLabel("catFairness"),
    other:parganaObjectionLabel("catOther")
  };
  const category = record._reviewCaseType === "team_minimum_not_met"
    ? parganaObjectionLabel("teamMinimumNotMet")
    : categoryLabels[record.objection_type] || parganaObjectionLabel("catOther");
  const heading = reviewDecision === "no_objection"
    ? parganaObjectionLabel("cleared")
    : isUnresolved
      ? parganaObjectionLabel("unresolved")
      : (isAuto || isSavedAuto)
        ? parganaObjectionLabel(record._reviewCaseType === "team_minimum_not_met"
            ? "teamMinimumNotMet"
            : record.objection_type === "wrong_team_village" ? "autoVillageRule" : "autoMismatch")
        : parganaObjectionLabel("manual");
  const role = record.record_type === "team"
    ? parganaObjectionLabel("teamRole")
    : record.record_type === "captain"
      ? parganaObjectionLabel("captainRole") : parganaObjectionLabel("playerRole");
  const identity = record.record_type + ":" + record.team_id +
    (record.record_type === "player" ? ":" + record.player_id : "");

  let action = "";
  if (isAuto && record._reviewCaseType === "team_minimum_not_met") {
    action = '<span class="pargana-objection-saved-pill">' +
      escapeHtml(parganaObjectionLabel("teamMinimumNotMet")) + '</span>';
  } else if (isAuto) {
    const saved = adminParganaObjections.some(item =>
      item.source === "automatic" && item.record_type === record.record_type &&
      String(item.team_id || "") === String(record.team_id || "") &&
      String(item.player_id || "") === String(record.player_id || "") &&
      item.objection_type === record.objection_type
    );
    action = saved
      ? '<span class="pargana-objection-saved-pill">' + escapeHtml(parganaObjectionLabel("alreadySaved")) + '</span>'
      : '<button type="button" class="outline" data-record-pargana-auto="' + escapeHtml(identity) +
          '" data-objection-type="' + escapeHtml(record.objection_type || "pargana_mismatch") + '">' +
          escapeHtml(parganaObjectionLabel("addAuto")) + '</button>';
  } else if (isUnresolved) {
    action = '<button type="button" class="outline" data-prefill-pargana-player="' +
      escapeHtml(identity) + '">मामला दर्ज करने के लिए चुनें</button>';
  } else {
    const statusOptions = [
      ["Pending", parganaObjectionLabel("pending")],
      ["Under Review", parganaObjectionLabel("underReview")],
      ["Cleared", parganaObjectionLabel("cleared")],
      ["Violation Confirmed", parganaObjectionLabel("confirmed")],
      ["Exception Granted", parganaObjectionLabel("exception")]
    ];
    action =
      '<div class="pargana-objection-decision-tools">' +
        '<label><span>' + escapeHtml(parganaObjectionLabel("status")) + '</span><select data-pargana-status="' + escapeHtml(record.id) + '">' +
          statusOptions.map(([value,label]) =>
            '<option value="' + escapeHtml(value) + '"' + (record.status === value ? " selected" : "") + '>' + escapeHtml(label) + '</option>'
          ).join("") +
        '</select></label>' +
        '<label class="pargana-objection-decision-field"><span>' + escapeHtml(parganaObjectionLabel("committeeDecision")) + '</span>' +
          '<textarea rows="2" maxlength="1500" data-pargana-decision="' + escapeHtml(record.id) + '">' +
            escapeHtml(record.committee_decision || "") + '</textarea></label>' +
        '<button type="button" class="primary" data-save-pargana-decision="' + escapeHtml(record.id) + '">' +
          escapeHtml(parganaObjectionLabel("saveDecision")) + '</button>' +
      '</div>';
  }

  let reason = "";
  if (record._reviewCaseType === "team_minimum_not_met") {
    reason = parganaObjectionLabel("teamMinimumReason")
      .replace("{actual}",String(record.current_member_count))
      .replace("{required}",String(record.minimum_member_count));
  } else if (isAuto || isSavedAuto) {
    reason = record.objection_type === "wrong_team_village"
      ? parganaVillageTeamAutomaticReasonHindi(record)
      : parganaAutomaticReasonHindi(record,teamParganaLabel,playerParganaLabel);
  } else if (isUnresolved) {
    reason = record.team_match?.status === "ambiguous" || record.player_match?.status === "ambiguous"
      ? parganaObjectionLabel("ambiguousMapping")
      : parganaObjectionLabel("needsMapping");
  } else {
    reason = parganaReviewGroundHindi(record,getParganaReviewDecision(record),teamParganaLabel,playerParganaLabel);
  }

  const committeeSelected = reviewDecision === "add_to_objection" ||
    (!savedReview && record._isSavedObjection);
  const filterKind = isUnresolved
    ? "unresolved"
    : (isAuto || isSavedAuto)
      ? "mismatch"
      : "recorded";

  return '<article class="pargana-objection-case ' +
      (isUnresolved ? "is-unresolved" : (isAuto || isSavedAuto) ? "is-automatic" : "is-manual") +
      '" data-pargana-kind="' + filterKind + '" data-pargana-review="' + reviewDecision +
      '" data-pargana-reviewed="' + (savedReview ? "yes" : "no") +
      '" data-pargana-committee="' + (committeeSelected ? "yes" : "no") + '">' +
    '<div class="pargana-objection-case-head"><div><strong>' + escapeHtml(directoryTextForLanguage(record.name || record.player_name || "—","hi")) +
      '</strong><span class="pargana-objection-role">' + escapeHtml(role) + '</span></div>' +
      '<span class="pargana-objection-case-type">' + escapeHtml(heading) + '</span></div>' +
    '<div class="pargana-objection-facts">' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("team")) + ':</b> ' + escapeHtml(directoryTextForLanguage(record.team_name || "—","hi")) + '</span>' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("sport")) + ':</b> ' + escapeHtml(parganaSportLabel(record.sport)) + '</span>' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("teamVillage")) + ':</b> ' + escapeHtml(directoryTextForLanguage(record.team_village || "—","hi")) + '</span>' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("playerVillage")) + ':</b> ' + escapeHtml(directoryTextForLanguage(record.village || "—","hi")) + '</span>' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("teamPargana")) + ':</b> ' + escapeHtml(teamParganaLabel) + '</span>' +
      '<span><b>' + escapeHtml(parganaObjectionLabel("playerPargana")) + ':</b> ' + escapeHtml(playerParganaLabel) + '</span>' +
      (record._reviewCaseType === "team_minimum_not_met"
        ? '<span><b>' + escapeHtml(parganaObjectionLabel("currentStrength")) + ':</b> ' +
          escapeHtml(String(record.current_member_count)) + '</span>' +
          '<span><b>' + escapeHtml(parganaObjectionLabel("requiredStrength")) + ':</b> ' +
          escapeHtml(String(record.minimum_member_count)) + '</span>'
        : '') +
      (record.father_name ? '<span><b>पिता का नाम:</b> ' + escapeHtml(directoryTextForLanguage(record.father_name,"hi")) + '</span>' : '') +
      (!isAuto && !isUnresolved ? '<span><b>' + escapeHtml(parganaObjectionLabel("reasonLabel")) + ':</b> ' + escapeHtml(category) + '</span>' : '') +
    '</div>' +
    '<p class="pargana-objection-reason"><b>' + escapeHtml(parganaObjectionLabel("reasonLabel")) + ':</b> ' + escapeHtml(reason) + '</p>' +
    '<div class="pargana-objection-case-foot"><span class="pargana-objection-status">' + escapeHtml(status) + '</span>' + action + '</div>' +
    renderParganaReviewActions(record) +
  '</article>';
}

function dedupeParganaObjectionRows(rows) {
  const grouped = new Map();
  const sourcePriority = row => row.source === "manual" ? 2 : row.source === "automatic" ? 1 : 0;
  rows.forEach(row => {
    // A manual and automatic objection can refer to the same live player,
    // team, sport and rule. Keep one case card but retain every original reason.
    const identity = row.player_id
      ? [row.record_type,row.team_id,row.player_id,row.sport,row.objection_type].join(":")
      : [row.record_type,row.team_id,row.id || "snapshot",row.sport,row.objection_type].join(":");
    const existing = grouped.get(identity);
    if (!existing) {
      grouped.set(identity,{
        ...row,
        _mergedObjectionReasons:[row.objection_reason].filter(Boolean),
        _mergedObjectionSources:[row.source].filter(Boolean)
      });
      return;
    }
    const reasons = [...new Set([
      ...(existing._mergedObjectionReasons || []),
      row.objection_reason
    ].filter(Boolean))];
    const sources = [...new Set([
      ...(existing._mergedObjectionSources || []),
      row.source
    ].filter(Boolean))];
    const primary = sourcePriority(row) > sourcePriority(existing) ? row : existing;
    grouped.set(identity,{
      ...primary,
      _mergedObjectionReasons:reasons,
      _mergedObjectionSources:sources
    });
  });
  return [...grouped.values()];
}

function renderParganaObjectionRegister(data) {
  const report = $("#adminParganaObjectionReport");
  const printButton = $("#adminParganaObjectionPrint");
  if (!report) return;
  const {mismatches, unresolved} = data;
  const villageEligibilityIndex = data.villageEligibilityIndex || buildParganaVillageEligibilityIndex();
  const allAutoRows = [...mismatches, ...(data.villageTeamMismatches || []), ...(data.teamMinimumMismatches || [])];
  const getAutomaticObjectionKey = row =>
    row.record_type + ":" + String(row.team_id || "") + ":" +
    String(row.player_id || "") + ":" + String(row.objection_type || "");
  const currentAutomaticKeys = new Set(allAutoRows.map(getAutomaticObjectionKey));

  // Automatic objections are valid only while the same live player/team still
  // violates the current rule. Old snapshots can outlive deleted players
  // (player_id becomes NULL) or later village/team corrections.
  // Manual committee cases remain historical records and are never filtered here.
  const currentSavedObjections = adminParganaObjections.filter(row =>
    row.source !== "automatic" ||
    (row.record_type === "player" && Boolean(row.player_id) &&
      currentAutomaticKeys.has(getAutomaticObjectionKey(row)))
  );

  // Database objection snapshots use player_name / player_village; the
  // screen renderer uses name / village. Normalize both fields here.
  const savedRows = dedupeParganaObjectionRows(currentSavedObjections.map(row => ({
    ...row,
    name:row.player_name || row.name || "",
    village:row.player_village || row.village || "",
    team_match:findParganaForVillage(row.team_village),
    player_match:findParganaForVillage(row.player_village || row.village),
    home_village_teams:row.objection_type === "wrong_team_village"
      ? villageEligibilityIndex.getConfirmedTeams(row.sport,row.player_village || row.village)
      : [],
    _isSavedObjection:true,
    _reviewCaseType:row.source === "automatic" && row.objection_type === "wrong_team_village"
      ? "village_team_mismatch"
      : (row.source === "automatic" || row.objection_type === "pargana_mismatch")
        ? "pargana_mismatch" : "manual_objection"
  })));
  // Suppress a freshly detected automatic case when an existing manual objection
  // already represents that same player/team/sport/rule.
  const savedCaseKeys = new Set(savedRows.map(getAutomaticObjectionKey));
  const autoRows = allAutoRows.filter(row => !savedCaseKeys.has(getAutomaticObjectionKey(row)));
  const savedAutoCount = savedRows.filter(row => row.source === "automatic").length;
  const savedManualCount = savedRows.length - savedAutoCount;
  const allCaseCount = autoRows.length + savedRows.length;
  const generatedAt = new Intl.DateTimeFormat("hi-IN", {
    dateStyle:"medium", timeStyle:"short"
  }).format(new Date());

  const savedKeys = new Set(savedRows.map(parganaReviewRecordKey));
  const allRecords = [
    ...savedRows.map(row => ({...row, _kind:"saved"})),
    ...autoRows.filter(row => !savedKeys.has(parganaReviewRecordKey(row))).map(row => ({
      ...row,
      _kind:"automatic",
      _isSavedObjection:false,
      _reviewCaseType:row._reviewCaseType || (row.objection_type === "wrong_team_village" ? "village_team_mismatch" : "pargana_mismatch")
    }))
  ];
  const reviewCandidates = [
    ...allRecords,
    ...unresolved.map(row => ({...row, _kind:"unresolved", _isSavedObjection:false, _reviewCaseType:"village_mapping_unverified"}))
  ];
  const sportOrder = ["Cricket","Volleyball","Volleyball-Girls","Shooting Ball"];
  const sections = sportOrder.map(sport => {
    const cases = allRecords.filter(row => row.sport === sport);
    const unresolvedCases = unresolved.filter(row => row.sport === sport);
    return '<section class="pargana-objection-sport-section">' +
      '<header><h2>' + escapeHtml(parganaSportLabel(sport)) + '</h2><span>' +
        (cases.length + unresolvedCases.length) + ' रिकॉर्ड</span></header>' +
      (cases.length ? cases.map(row => renderParganaObjectionCase(row,row._kind === "automatic" ? "automatic" : "saved")).join("") : '') +
      (unresolvedCases.length ? '<details class="pargana-objection-unresolved"><summary>' +
        escapeHtml(parganaObjectionLabel("unresolved")) + ' (' + unresolvedCases.length + ')</summary>' +
        unresolvedCases.map(row => renderParganaObjectionCase(row,"unresolved")).join("") +
      '</details>' : '') +
      (!cases.length && !unresolvedCases.length ? '<p class="pargana-objection-empty">' + escapeHtml(parganaObjectionLabel("sportNone")) + '</p>' : '') +
    '</section>';
  }).join("");

  const getRowReview = row => getParganaReviewDecision(row);
  const hasSavedDecision = row => Boolean(getRowReview(row));
  const noObjectionCount = reviewCandidates.filter(row =>
    getRowReview(row)?.decision === "no_objection"
  ).length;
  const shortlistRows = getParganaObjectionShortlist(reviewCandidates);
  const reviewedCount = reviewCandidates.filter(hasSavedDecision).length;
  // Source buckets contain only cases that have not yet received a decision.
  // Once reviewed, a case leaves its source bucket and appears under its
  // decision bucket (No Objection / Committee).
  const mismatchCount = reviewCandidates.filter(row =>
    ["pargana_mismatch","village_team_mismatch","team_minimum_not_met"].includes(row._reviewCaseType) && !hasSavedDecision(row)
  ).length;
  const recordedCount = reviewCandidates.filter(row =>
    row._kind === "saved" && row.source !== "automatic" && !hasSavedDecision(row)
  ).length;
  const unresolvedCount = reviewCandidates.filter(row =>
    row._kind === "unresolved" && !hasSavedDecision(row)
  ).length;
  const summaryFilters = [
    ["mismatch",mismatchCount,"totalAuto"],
    ["recorded",recordedCount,"totalManual"],
    ["unresolved",unresolvedCount,"totalUnresolved"],
    ["reviewed",reviewedCount,"totalReviewed"],
    ["no_objection",noObjectionCount,"totalNoObjection"],
    ["committee",shortlistRows.length,"totalAddedToObjection"]
  ];
  const summary =
    '<div class="pargana-objection-summary" role="group" aria-label="मामलों के अनुसार छँटाई">' +
      summaryFilters.map(([filter,count,label]) =>
        '<button type="button" class="pargana-objection-summary-card' +
          (adminParganaObjectionActiveFilter === filter ? ' is-active' : '') +
          '" data-pargana-filter="' + filter + '" aria-pressed="' +
          (adminParganaObjectionActiveFilter === filter ? "true" : "false") + '">' +
          '<strong>' + count + '</strong><span>' + escapeHtml(parganaObjectionLabel(label)) + '</span></button>'
      ).join("") +
      '<button type="button" class="pargana-objection-filter-reset' +
        (adminParganaObjectionActiveFilter === "all" ? ' is-active' : '') +
        '" data-pargana-filter="all" aria-pressed="' +
        (adminParganaObjectionActiveFilter === "all" ? "true" : "false") +
        '">सभी मामले दिखाएँ</button>' +
    '</div><p class="pargana-objection-filter-status" data-pargana-filter-status hidden></p>';

  const header =
    '<div class="pargana-objection-report-head">' +
      '<div class="pargana-objection-report-kicker">पीपीएल-2026 • पुष्करणा प्रीमियर लीग</div>' +
      '<h1>' + escapeHtml(parganaObjectionLabel("title")) + '</h1>' +
      '<p>' + escapeHtml(parganaObjectionLabel("printNote")) + '</p>' +
      '<small>' + escapeHtml(parganaObjectionLabel("generated")) + ': ' + escapeHtml(generatedAt) + '</small>' +
      summary +
      '<p class="pargana-objection-report-note">' + escapeHtml(parganaObjectionLabel("reportNote")) + '</p>' +
    '</div>';

  const shortlistSections = ["Cricket","Volleyball","Volleyball-Girls","Shooting Ball"].map(sport => {
    const sportRows = shortlistRows.filter(row => row.sport === sport);
    if (!sportRows.length) return "";
    return '<section class="pargana-objection-shortlist-sport"><header><h2>' +
      escapeHtml(parganaSportLabel(sport)) + '</h2><span>' + sportRows.length + '</span></header>' +
      sportRows.map((row,index) => {
        const teamPargana = row.team_pargana || (row.team_match?.status === "mapped" ? row.team_match.pargana : null);
        const playerPargana = row.player_pargana || (row.player_match?.status === "mapped" ? row.player_match.pargana : null);
        const teamParganaLabel = teamPargana ? formatParganaName(teamPargana) : "—";
        const playerParganaLabel = playerPargana ? formatParganaName(playerPargana) : "—";
        const role = row.record_type === "team"
          ? parganaObjectionLabel("teamRole")
          : row.record_type === "captain" ? parganaObjectionLabel("captainRole") : parganaObjectionLabel("playerRole");
        const review = getParganaReviewDecision(row);
        const savedReview = getParganaReviewDecision(row);
        const reason = row._reviewCaseType === "team_minimum_not_met"
          ? parganaObjectionLabel("teamMinimumReason")
              .replace("{actual}",String(row.current_member_count))
              .replace("{required}",String(row.minimum_member_count))
          : parganaReviewGroundHindi(row,savedReview,teamParganaLabel,playerParganaLabel);
        return '<article class="pargana-objection-shortlist-card"><header><strong>' + (index+1) + '. ' +
          escapeHtml(directoryTextForLanguage(row.name || row.player_name || "—","hi")) + '</strong><span>' + escapeHtml(role) + '</span></header>' +
          '<div><b>' + escapeHtml(parganaObjectionLabel("team")) + ':</b> ' + escapeHtml(directoryTextForLanguage(row.team_name || "—","hi")) +
            ' &nbsp; <b>' + escapeHtml(parganaObjectionLabel("sport")) + ':</b> ' + escapeHtml(parganaSportLabel(row.sport)) + '</div>' +
          '<div><b>' + escapeHtml(parganaObjectionLabel("teamVillage")) + ':</b> ' + escapeHtml(directoryTextForLanguage(row.team_village || "—","hi")) +
            (row._reviewCaseType === "team_minimum_not_met"
              ? ' &nbsp; <b>' + escapeHtml(parganaObjectionLabel("currentStrength")) + ':</b> ' +
                escapeHtml(String(row.current_member_count)) + ' / ' + escapeHtml(String(row.minimum_member_count))
              : ' &nbsp; <b>' + escapeHtml(parganaObjectionLabel("playerVillage")) + ':</b> ' + escapeHtml(directoryTextForLanguage(row.village || "—","hi"))) + '</div>' +
          '<div><b>पिता का नाम:</b> ' + escapeHtml(directoryTextForLanguage(row.father_name || "—","hi")) +
            ' &nbsp; <b>मोबाइल नंबर:</b> ' + escapeHtml(row.player_mobile || row.mobile || "—") + '</div>' +
          '<div><b>' + escapeHtml(parganaObjectionLabel("teamPargana")) + ':</b> ' + escapeHtml(teamParganaLabel) +
            ' &nbsp; <b>' + escapeHtml(parganaObjectionLabel("playerPargana")) + ':</b> ' + escapeHtml(playerParganaLabel) + '</div>' +
          '<div><b>' + escapeHtml(parganaObjectionLabel("reviewActionTitle")) + ':</b> ' + escapeHtml(parganaObjectionLabel("addToObjection")) + '</div>' +
          '<div class="pargana-objection-shortlist-ground"><b>कमेटी के समक्ष रखने का आधार:</b> ' + escapeHtml(reason) + '</div></article>';
      }).join("") + '</section>';
  }).join("");
  const shortlistHeader = '<header class="pargana-objection-shortlist-head"><div>पीपीएल-2026 • पुष्करणा प्रीमियर लीग</div>' +
    '<h1>' + escapeHtml(parganaObjectionLabel("shortlistTitle")) + '</h1><p>' +
    escapeHtml(parganaObjectionLabel("shortlistIntro")) + '</p><small>' +
    escapeHtml(parganaObjectionLabel("generated")) + ': ' + escapeHtml(generatedAt) +
    ' • ' + shortlistRows.length + '</small></header>';
  const shortlistPrint = '<div class="pargana-objection-shortlist-print">' + shortlistHeader +
    (shortlistRows.length ? shortlistSections : '<p>' + escapeHtml(parganaObjectionLabel("shortlistEmpty")) + '</p>') +
    '</div>';
  report.innerHTML = '<div class="pargana-objection-print">' + header + sections + '</div>' + shortlistPrint;
  const hasCases = allCaseCount + unresolved.length > 0;
  if (printButton) printButton.disabled = !hasCases;
  const shortlistButton = $("#adminParganaObjectionSelectedPrint");
  if (shortlistButton) shortlistButton.disabled = shortlistRows.length === 0;
  const downloadButton = $("#adminParganaObjectionDownload");
  if (downloadButton) downloadButton.disabled = !hasCases;
  const downloadSelectedButton = $("#adminParganaObjectionSelectedDownload");
  if (downloadSelectedButton) downloadSelectedButton.disabled = shortlistRows.length === 0;
  adminParganaObjectionRegister = {mismatches, villageTeamMismatches:data.villageTeamMismatches || [], teamMinimumMismatches:data.teamMinimumMismatches || [], unresolved, reviewCandidates, generatedAt:new Date().toISOString()};
  applyParganaObjectionFilter(adminParganaObjectionActiveFilter);
}

function applyParganaObjectionFilter(filter = "all") {
  const report = $("#adminParganaObjectionReport");
  if (!report) return;
  const validFilters = ["all","mismatch","recorded","unresolved","reviewed","no_objection","committee"];
  adminParganaObjectionActiveFilter = validFilters.includes(filter) ? filter : "all";

  const cards = [...report.querySelectorAll(".pargana-objection-print .pargana-objection-case")];
  const matches = card => {
    if (adminParganaObjectionActiveFilter === "all") return true;
    const kind = card.dataset.parganaKind || "";
    const decision = card.dataset.parganaReview || "unreviewed";
    // A saved committee decision removes the case from every source bucket.
    const stillAwaitingDecision = card.dataset.parganaReviewed !== "yes";
    if (adminParganaObjectionActiveFilter === "mismatch") return kind === "mismatch" && stillAwaitingDecision;
    if (adminParganaObjectionActiveFilter === "recorded") return kind === "recorded" && stillAwaitingDecision;
    if (adminParganaObjectionActiveFilter === "unresolved") return kind === "unresolved" && stillAwaitingDecision;
    if (adminParganaObjectionActiveFilter === "reviewed") return card.dataset.parganaReviewed === "yes";
    if (adminParganaObjectionActiveFilter === "no_objection") return decision === "no_objection";
    if (adminParganaObjectionActiveFilter === "committee") return card.dataset.parganaCommittee === "yes";
    return true;
  };

  cards.forEach(card => { card.hidden = !matches(card); });
  report.querySelectorAll(".pargana-objection-unresolved").forEach(details => {
    const hasVisible = [...details.querySelectorAll(".pargana-objection-case")].some(card => !card.hidden);
    details.hidden = !hasVisible;
    if (adminParganaObjectionActiveFilter === "unresolved" && hasVisible) details.open = true;
    else if (adminParganaObjectionActiveFilter === "all") details.open = false;
  });
  report.querySelectorAll(".pargana-objection-sport-section").forEach(section => {
    section.hidden = adminParganaObjectionActiveFilter !== "all" &&
      ![...section.querySelectorAll(".pargana-objection-case")].some(card => !card.hidden);
  });

  report.querySelectorAll("[data-pargana-filter]").forEach(button => {
    const active = button.dataset.parganaFilter === adminParganaObjectionActiveFilter;
    button.classList.toggle("is-active",active);
    button.setAttribute("aria-pressed",active ? "true" : "false");
  });
  const status = report.querySelector("[data-pargana-filter-status]");
  if (status) {
    const labels = {
      mismatch:"परगणा का अंतर",
      recorded:"पहले से दर्ज मामले",
      unresolved:"गाँव की पुष्टि आवश्यक",
      reviewed:"निर्णय दिए गए",
      no_objection:"आपत्ति हेतु नहीं",
      committee:"कमेटी हेतु चयनित"
    };
    const visibleCount = cards.filter(card => !card.hidden).length;
    status.hidden = adminParganaObjectionActiveFilter === "all";
    status.textContent = adminParganaObjectionActiveFilter === "all"
      ? ""
      : "फ़िल्टर: " + labels[adminParganaObjectionActiveFilter] + " • " + visibleCount + " मामले दिख रहे हैं।";
  }
}

async function buildParganaObjectionRegister() {
  if (!isAdmin || !supabaseClient) return;
  const buildButton = $("#adminParganaObjectionBuild");
  const message = $("#adminParganaObjectionMessage");
  setBusy(buildButton,true,parganaObjectionLabel("loading"));
  if (message) {
    message.textContent = parganaObjectionLabel("loading");
    message.classList.remove("error");
  }
  try {
    const translationsLoaded = await loadAdminTranslations();
    if (!translationsLoaded) throw new Error(t("adminTranslationsLoadFailed"));
    const [mapResult, objectionResult, reviewResult] = await Promise.all([
      supabaseClient.from("ppl_pargana_village_map").select("*").order("pargana_code").order("sort_order"),
      supabaseClient.from("ppl_player_objections").select("*").order("created_at",{ascending:false}),
      supabaseClient.from("ppl_pargana_player_reviews").select("*").order("updated_at",{ascending:false})
    ]);
    if (mapResult.error) throw mapResult.error;
    if (objectionResult.error) throw objectionResult.error;
    if (reviewResult.error) throw reviewResult.error;
    adminParganaVillageRows = Array.isArray(mapResult.data) ? mapResult.data : [];
    adminParganaObjections = Array.isArray(objectionResult.data) ? objectionResult.data : [];
    adminParganaPlayerReviews = Array.isArray(reviewResult.data) ? reviewResult.data : [];
    renderParganaObjectionPlayerOptions();
    const data = getParganaAutoReviewCases();
    renderParganaObjectionRegister(data);
    if (message) {
      message.textContent = parganaObjectionLabel("generated") + ". " +
        (data.mismatches.length + (data.villageTeamMismatches || []).length + (data.teamMinimumMismatches || []).length) + " " + parganaObjectionLabel("totalAuto") + ", " +
        adminParganaObjections.length + " " + parganaObjectionLabel("totalManual") + ", " +
        data.unresolved.length + " " + parganaObjectionLabel("totalUnresolved") + ".";
    }
  } catch(error) {
    if (message) {
      message.textContent = parganaObjectionLabel("loadFailed") + (error?.message || "");
      message.classList.add("error");
    }
    if ($("#adminParganaObjectionReport")) {
      $("#adminParganaObjectionReport").innerHTML = '<p class="error">' +
        escapeHtml(parganaObjectionLabel("loadFailed") + (error?.message || "")) + '</p>';
    }
  } finally {
    setBusy(buildButton,false);
  }
}

async function saveManualParganaObjection(event) {
  event.preventDefault();
  if (!isAdmin || !supabaseClient) return;
  const select = $("#parganaObjectionPlayer");
  const category = $("#parganaObjectionCategory");
  const reason = $("#parganaObjectionReason");
  const feedback = $("#adminParganaObjectionMessage");
  const record = getParganaRosterRecordByKey(select?.value || "");
  const manualGround = String(reason?.value || "").trim();
  if (!record || manualGround.length < 10 || !isHindiParganaCaseText(manualGround)) {
    if (feedback) {
      feedback.textContent = "सदस्य चुनें और मामले का विवरण कम से कम 10 अक्षरों में हिंदी में लिखें।";
      feedback.classList.add("error");
    }
    reason?.focus();
    return;
  }
  const button = $("#parganaObjectionSubmit");
  setBusy(button,true);
  try {
    const payload = {
      team_id:record.team_id,
      player_id:record.record_type === "player" ? record.player_id : null,
      record_type:record.record_type,
      sport:record.sport,
      team_name:record.team_name,
      team_village:record.team_village,
      player_name:record.name,
      father_name:record.father_name,
      player_village:record.village,
      player_mobile:record.mobile || null,
      objection_type:category?.value || "other",
      source:"manual",
      objection_reason:reason.value.trim(),
      status:"Pending",
      created_by:currentSession?.user?.id || null,
      updated_by:currentSession?.user?.id || null
    };
    const {error} = await supabaseClient.from("ppl_player_objections").insert(payload);
    if (error) throw error;
    reason.value = "";
    if (feedback) {
      feedback.textContent = parganaObjectionLabel("saved");
      feedback.classList.remove("error");
    }
    await buildParganaObjectionRegister();
  } catch(error) {
    if (feedback) {
      feedback.textContent = "मामला सेव नहीं हुआ: " + (error?.message || "");
      feedback.classList.add("error");
    }
  } finally {
    setBusy(button,false);
  }
}

async function recordAutomaticParganaObjection(key, objectionType = "pargana_mismatch") {
  if (!isAdmin || !supabaseClient) return;
  const baseRecord = getParganaRosterRecordByKey(key);
  if (!baseRecord || baseRecord.record_type !== "player") return;

  // Rebuild the current candidate from live team/player data before persisting it.
  const autoCases = getParganaAutoReviewCases();
  const sameRecord = candidate =>
    candidate.record_type === baseRecord.record_type &&
    String(candidate.team_id || "") === String(baseRecord.team_id || "") &&
    String(candidate.player_id || "") === String(baseRecord.player_id || "");
  const record = (objectionType === "wrong_team_village"
    ? autoCases.villageTeamMismatches
    : autoCases.mismatches
  ).find(sameRecord);
  if (!record) {
    await buildParganaObjectionRegister();
    return;
  }

  const exists = adminParganaObjections.some(item =>
    item.source === "automatic" && item.objection_type === objectionType &&
    item.record_type === record.record_type &&
    String(item.team_id || "") === String(record.team_id || "") &&
    String(item.player_id || "") === String(record.player_id || "")
  );
  if (exists) return;

  const teamMatch = findParganaForVillage(record.team_village);
  const playerMatch = findParganaForVillage(record.village);
  const reason = objectionType === "wrong_team_village"
    ? "Village team eligibility review: " + record.village + " has a confirmed " +
      record.sport + " team (" + (record.home_village_teams || []).map(team => team.team_name).join(" / ") +
      "), while the player is registered with " + record.team_name + " (" + record.team_village + ")."
    : "Automatic Pargana mismatch: player village " + record.village +
      " belongs to " + (playerMatch.pargana?.pargana_name_en || "an unmapped Pargana") +
      " while the team village " + record.team_village + " belongs to " +
      (teamMatch.pargana?.pargana_name_en || "an unmapped Pargana") + ".";

  try {
    const {error} = await supabaseClient.from("ppl_player_objections").insert({
      team_id:record.team_id,
      player_id:record.record_type === "player" ? record.player_id : null,
      record_type:record.record_type,
      sport:record.sport,
      team_name:record.team_name,
      team_village:record.team_village,
      player_name:record.name,
      father_name:record.father_name,
      player_village:record.village,
      player_mobile:record.mobile || null,
      objection_type:objectionType,
      source:"automatic",
      objection_reason:reason,
      status:"Pending",
      created_by:currentSession?.user?.id || null,
      updated_by:currentSession?.user?.id || null
    });
    if (error) throw error;
    await buildParganaObjectionRegister();
  } catch(error) {
    const message = $("#adminParganaObjectionMessage");
    if (message) {
      message.textContent = "स्वचालित मामला दर्ज नहीं हुआ: " + (error?.message || "");
      message.classList.add("error");
    }
  }
}

async function saveParganaPlayerReviewDecision(button) {
  if (!isAdmin || !supabaseClient) return;
  const key = button?.dataset.parganaReviewKey;
  const decision = button?.dataset.parganaReviewDecision;
  if (!key || !["no_objection","add_to_objection"].includes(decision)) return;
  const record = (adminParganaObjectionRegister?.reviewCandidates || []).find(item =>
    parganaReviewRecordKey(item) === key
  );
  if (!record) return;
  const message = $("#adminParganaObjectionMessage");
  setBusy(button,true);
  try {
    const noteField = document.querySelector('[data-pargana-review-note="' + CSS.escape(key) + '"]');
    const reviewNote = String(noteField?.value || "").trim();
    const existingReview = getParganaReviewDecision(record);
    if (decision === "add_to_objection" &&
        (reviewNote.length < 10 || !isHindiParganaCaseText(reviewNote))) {
      if (message) {
        message.textContent = parganaObjectionLabel("reviewNoteRequired");
        message.classList.add("error");
      }
      noteField?.focus();
      noteField?.scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    const caseType = record._reviewCaseType ||
      (record.team_match || record.player_match ? "village_mapping_unverified" :
        record.source === "automatic" ? "pargana_mismatch" : "manual_objection");
    const {error} = await supabaseClient.from("ppl_pargana_player_reviews").upsert({
      record_key:key,
      record_type:record.record_type,
      team_id:record.team_id || null,
      player_id:record.record_type === "player" ? record.player_id : null,
      sport:record.sport,
      team_name:record.team_name || "—",
      team_village:record.team_village || null,
      player_name:record.name || record.player_name || "—",
      father_name:record.father_name || null,
      player_village:record.village || record.player_village || null,
      player_mobile:record.mobile || record.player_mobile || null,
      case_type:caseType,
      decision,
      review_note:reviewNote || existingReview?.review_note || null,
      updated_by:currentSession?.user?.id || null,
      updated_at:new Date().toISOString()
    },{onConflict:"record_key"});
    if (error) throw error;

    // Keep the visible objection status in sync with the committee's No Objection decision.
    if (decision === "no_objection" && record.record_type === "player" && record.player_id) {
      const {error:clearError} = await supabaseClient
        .from("ppl_player_objections")
        .update({
          status:"Cleared",
          committee_decision:reviewNote || "कमेटी द्वारा जाँच के बाद इस खिलाड़ी पर कोई आपत्ति नहीं।",
          updated_by:currentSession?.user?.id || null,
          updated_at:new Date().toISOString()
        })
        .eq("team_id",record.team_id)
        .eq("player_id",record.player_id)
        .eq("record_type","player")
        .eq("sport",record.sport);
      if (clearError) throw clearError;
    }

    await buildParganaObjectionRegister();
    if (message) {
      message.textContent = parganaObjectionLabel("reviewSaved");
      message.classList.remove("error");
    }
  } catch(error) {
    if (message) {
      message.textContent = parganaObjectionLabel("reviewFailed") + (error?.message || "");
      message.classList.add("error");
    }
  } finally {
    setBusy(button,false);
  }
}

async function saveParganaObjectionDecision(button) {
  if (!isAdmin || !supabaseClient) return;
  const id = button?.dataset.saveParganaDecision;
  if (!id) return;
  const status = $('[data-pargana-status="' + CSS.escape(id) + '"]')?.value || "Pending";
  const decision = $('[data-pargana-decision="' + CSS.escape(id) + '"]')?.value || "";
  setBusy(button,true);
  try {
    const {error} = await supabaseClient.from("ppl_player_objections").update({
      status,
      committee_decision:decision.trim() || null,
      updated_by:currentSession?.user?.id || null,
      updated_at:new Date().toISOString()
    }).eq("id",id);
    if (error) throw error;
    await buildParganaObjectionRegister();
    const message = $("#adminParganaObjectionMessage");
    if (message) {
      message.textContent = parganaObjectionLabel("statusSaved");
      message.classList.remove("error");
    }
  } catch(error) {
    const message = $("#adminParganaObjectionMessage");
    if (message) {
      message.textContent = "कमेटी का निर्णय सेव नहीं हुआ: " + (error?.message || "");
      message.classList.add("error");
    }
    setBusy(button,false);
  }
}

function prefillParganaObjectionPlayer(key) {
  const record = getParganaRosterRecordByKey(key);
  if (!record) return;
  const selectKey = record.record_type + ":" + record.team_id +
    (record.record_type === "player" ? ":" + record.player_id : "");
  const searchField = $("#parganaObjectionPlayerSearch");
  if (searchField) searchField.value = "";
  renderParganaObjectionPlayerOptions(selectKey);
  $("#parganaObjectionCategory").value = "wrong_team_village";
  $("#parganaObjectionReason")?.focus();
  $("#adminParganaObjectionForm")?.scrollIntoView({behavior:"smooth",block:"center"});
}

function applyParganaObjectionInterfaceLanguage() {
  const ids = [
    ["#adminParganaObjectionsTabLabel","tab"],
    ["#adminParganaObjectionTitle","title"],
    ["#adminParganaObjectionIntro","intro"],
    ["#adminParganaReferenceMain","reference"],
    ["#adminParganaReferenceSub","malwaSubdivisions"],
    ["#adminParganaManualIntro","manualIntro"],
    ["#adminParganaObjectionBuild","build"],
    ["#adminParganaObjectionPrint","print"],
    ["#adminParganaObjectionSelectedPrint","shortlistPrint"],
    ["#adminParganaManualTitle","manualTitle"],
    ["#parganaObjectionPlayerLabel","player"],
    ["#parganaObjectionCategoryLabel","category"],
    ["#parganaObjectionReasonLabel","reason"],
    ["#parganaObjectionSubmit","submit"]
  ];
  ids.forEach(([selector,key]) => {
    const element = $(selector);
    if (element) element.textContent = parganaObjectionLabel(key);
  });
  const select = $("#parganaObjectionPlayer");
  if (adminParganaVillageRows.length) {
    const selectedValue = select?.value || "";
    renderParganaObjectionPlayerOptions(selectedValue);
  } else if (select?.options?.length) {
    select.options[0].textContent = parganaObjectionLabel("selectPlayer");
  }
  const category = $("#parganaObjectionCategory");
  if (category) {
    const options = [
      ["pargana_mismatch","catPargana"],
      ["wrong_team_village","catWrongTeam"],
      ["other_rule","catOtherRule"],
      ["rule_change_fairness","catFairness"],
      ["other","catOther"]
    ];
    category.innerHTML = options.map(([value,key]) =>
      '<option value="' + value + '">' + escapeHtml(parganaObjectionLabel(key)) + '</option>'
    ).join("");
  }
  const reason = $("#parganaObjectionReason");
  if (reason) reason.placeholder = parganaObjectionLabel("reasonPlaceholder");
  if (adminParganaObjectionRegister && adminParganaVillageRows.length) {
    renderParganaObjectionRegister(getParganaAutoReviewCases());
  }
  const message = $("#adminParganaObjectionMessage");
  if (message && !adminParganaObjectionRegister) message.textContent = parganaObjectionLabel("ready");
}

function printParganaObjectionShortlist() {
  if (!isAdmin || !adminParganaObjectionRegister?.reviewCandidates?.length) return;
  const source = $("#adminParganaObjectionReport .pargana-objection-shortlist-print");
  if (!source || !getParganaObjectionShortlist(adminParganaObjectionRegister.reviewCandidates).length) return;
  $("#pplParganaShortlistPrintRoot")?.remove();
  const printRoot = document.createElement("div");
  printRoot.id = "pplParganaShortlistPrintRoot";
  printRoot.className = "ppl-pargana-shortlist-print-root";
  printRoot.append(source.cloneNode(true));
  document.body.append(printRoot);
  document.body.classList.add("printing-pargana-objection-shortlist");
  window.addEventListener("afterprint",() => {
    printRoot.remove();
    document.body.classList.remove("printing-pargana-objection-shortlist");
  },{once:true});
  window.print();
}

function printParganaObjectionRegister() {
  if (!isAdmin || !adminParganaObjectionRegister) return;
  const source = $("#adminParganaObjectionReport .pargana-objection-print");
  if (!source) return;
  $("#pplParganaPrintRoot")?.remove();
  const printRoot = document.createElement("div");
  printRoot.id = "pplParganaPrintRoot";
  printRoot.className = "ppl-pargana-print-root";
  const printClone = source.cloneNode(true);
  // A filtered screen view must never produce a partial full-register PDF.
  printClone.querySelectorAll("[hidden]").forEach(element => element.removeAttribute("hidden"));
  printClone.querySelectorAll(".pargana-objection-summary").forEach(element => element.remove());
  printClone.querySelectorAll(".pargana-objection-filter-status").forEach(element => element.remove());
  printClone.querySelectorAll("details").forEach(detail => { detail.open = true; });
  printRoot.append(printClone);
  document.body.append(printRoot);
  document.body.classList.add("printing-pargana-objection-register");
  window.addEventListener("afterprint",() => {
    printRoot.remove();
    document.body.classList.remove("printing-pargana-objection-register");
  },{once:true});
  window.print();
}

function parganaCsvCell(value) {
  const text = String(value ?? "").replace(/\r\n?/g,"\n");
  return '"' + text.replace(/"/g,'""') + '"';
}

function downloadParganaObjectionList(selectedOnly = false) {
  if (!isAdmin || !adminParganaObjectionRegister?.reviewCandidates?.length) return;
  const allRecords = adminParganaObjectionRegister.reviewCandidates;
  const records = selectedOnly ? getParganaObjectionShortlist(allRecords) : allRecords;
  if (!records.length) return;

  const headers = [
    "क्रमांक","खेल","भूमिका","खिलाड़ी / टीम का नाम","पिता का नाम","मोबाइल नंबर",
    "टीम का नाम","टीम का गाँव","टीम का परगणा","खिलाड़ी का गाँव","खिलाड़ी का परगणा",
    "वर्तमान सदस्य","न्यूनतम आवश्यक","मामले का प्रकार","कमेटी समीक्षा स्थिति","कमेटी हेतु आधार / टिप्पणी","कमेटी का निर्णय"
  ];

  const rows = records.map((record,index) => {
    const review = getParganaReviewDecision(record);
    const decision = review?.decision || (record._isSavedObjection ? "add_to_objection" : "");
    const isUnresolved = record._kind === "unresolved";
    const isAutomatic = !isUnresolved &&
      (record.source === "automatic" || ["pargana_mismatch","village_team_mismatch"].includes(record._reviewCaseType));
    const teamPargana = record.team_pargana ||
      (record.team_match?.status === "mapped" ? record.team_match.pargana : null);
    const playerPargana = record.player_pargana ||
      (record.player_match?.status === "mapped" ? record.player_match.pargana : null);
    const teamParganaLabel = teamPargana
      ? formatParganaName(teamPargana)
      : (record.team_match?.status === "ambiguous" ? parganaObjectionLabel("ambiguousMapping") : "—");
    const playerParganaLabel = playerPargana
      ? formatParganaName(playerPargana)
      : (record.player_match?.status === "ambiguous" ? parganaObjectionLabel("ambiguousMapping") : "—");
    const categoryLabels = {
      pargana_mismatch:parganaObjectionLabel("catPargana"),
      wrong_team_village:parganaObjectionLabel("catWrongTeam"),
      other_rule:parganaObjectionLabel("catOtherRule"),
      rule_change_fairness:parganaObjectionLabel("catFairness"),
      other:parganaObjectionLabel("catOther")
    };
    const caseType = record._reviewCaseType === "team_minimum_not_met"
      ? parganaObjectionLabel("teamMinimumNotMet")
      : isUnresolved
        ? parganaObjectionLabel("unresolved")
        : isAutomatic
          ? parganaObjectionLabel(record.objection_type === "wrong_team_village" ? "autoVillageRule" : "autoMismatch")
          : categoryLabels[record.objection_type] || parganaObjectionLabel("catOther");
    const decisionLabel = decision === "no_objection"
      ? parganaObjectionLabel(record.record_type === "team" ? "teamNoObjection" : "noObjection")
      : decision === "add_to_objection"
        ? parganaObjectionLabel(record.record_type === "team" ? "teamAddToObjection" : "addToObjection")
        : parganaObjectionLabel("notReviewed");
    const savedGround = review?.review_note || "";
    const ground = savedGround || (
      record._reviewCaseType === "team_minimum_not_met"
        ? parganaObjectionLabel("teamMinimumReason")
            .replace("{actual}",String(record.current_member_count))
            .replace("{required}",String(record.minimum_member_count))
        : record.source === "automatic" || ["pargana_mismatch","village_team_mismatch"].includes(record._reviewCaseType)
          ? parganaReviewGroundHindi(record,review,teamParganaLabel,playerParganaLabel)
        : (record.objection_reason || parganaReviewGroundHindi(record,review,teamParganaLabel,playerParganaLabel))
    );
    return [
      index + 1,
      parganaSportLabel(record.sport),
      record.record_type === "team" ? parganaObjectionLabel("teamRole")
        : record.record_type === "captain" ? parganaObjectionLabel("captainRole") : parganaObjectionLabel("playerRole"),
      directoryTextForLanguage(record.name || record.player_name || "—","hi"),
      directoryTextForLanguage(record.father_name || "—","hi"),
      record.player_mobile || record.mobile || "—",
      directoryTextForLanguage(record.team_name || "—","hi"),
      directoryTextForLanguage(record.team_village || "—","hi"),
      teamParganaLabel,
      directoryTextForLanguage(record.village || record.player_village || "—","hi"),
      playerParganaLabel,
      record.current_member_count ?? "—",
      record.minimum_member_count ?? "—",
      caseType,
      decisionLabel,
      ground,
      record.committee_decision || "—"
    ];
  });

  // UTF-8 BOM keeps Hindi text readable when opened in Excel on desktop or mobile.
  const csv = "\uFEFF" + [headers,...rows]
    .map(row => row.map(parganaCsvCell).join(","))
    .join("\r\n");
  const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const dateStamp = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
  link.href = url;
  link.download = selectedOnly
    ? "PPL-2026-committee-selected-pargana-cases-" + dateStamp + ".csv"
    : "PPL-2026-pargana-review-register-" + dateStamp + ".csv";
  link.style.position = "fixed";
  link.style.left = "-9999px";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url),60000);
}


function sportRosterPrintText(key, language = "hi") {
  const labels = {
    title: ["पुष्करणा प्रीमियर लीग 2026 — टीम एवं खिलाड़ी सूची", "Pushkarna Premier League 2026 — Team & Player List"],
    sport: ["खेल", "Sport"],
    allSports: ["सभी खेल", "All sports"],
    generated: ["तैयार करने का समय", "Generated"],
    teamCount: ["कुल टीमें", "Total teams"],
    playerCount: ["कुल खिलाड़ी (कप्तान सहित)", "Total players (including captains)"],
    captain: ["कप्तान", "Captain"],
    captainFather: ["कप्तान के पिता का नाम", "Captain's father's name"],
    captainMobile: ["कप्तान का मोबाइल नंबर", "Captain mobile"],
    village: ["गाँव", "Village"],
    player: ["खिलाड़ी", "Player"],
    father: ["पिता का नाम", "Father's name"],
    pending: ["खिलाड़ी सूची लंबित — अभी केवल कप्तान का विवरण उपलब्ध है।", "Player list pending — only the captain's details are currently available."],
    noRoster: ["खिलाड़ी सूची उपलब्ध नहीं है।", "Player list is not available."],
    playerMobile: ["मोबाइल नंबर", "Mobile"],
    pageNote: ["इस सूची में सभी पुष्ट टीमों के रिकॉर्ड हैं। कप्तान का मोबाइल नंबर टीम विवरण में शामिल है। खिलाड़ी मोबाइल नंबर केवल क्रिकेट सूची में दिखाए गए हैं।", "This list contains all confirmed team records. The captain's mobile number is included in team details. Player mobile numbers are shown only in the Cricket roster."],
    untranslated: ["कुछ नामों का सेव किया हुआ हिंदी रूप उपलब्ध नहीं था; उन नामों को मूल वर्तनी में रखा गया है।", "Some saved English translations were unavailable; those names are shown in their original script."]
  };
  const item = labels[key];
  return item ? item[language === "hi" ? 0 : 1] : key;
}

function sportRosterDisplaySport(sport, language) {
  const labels = {
    Cricket: ["क्रिकेट", "Cricket"],
    Volleyball: ["वॉलीबॉल", "Volleyball"],
    "Shooting Ball": ["शूटिंग बॉल", "Shooting Ball"],
    "Volleyball-Girls": ["बालिका वॉलीबॉल", "Volleyball – Girls"]
  };
  const item = labels[sport];
  return item ? item[language === "hi" ? 0 : 1] : sport;
}

function directoryPrintText(value, language, translationRows) {
  const raw = String(value ?? "");
  if (!raw) return "—";
  return directoryTextForLanguage(raw,language,translationRows);
}

function printAdminSportRoster(scope, language) {
  if (!isAdmin) return;
  const allowedSports = ["Cricket", "Volleyball", "Shooting Ball", "Volleyball-Girls"];
  const selectedSports = scope === "all" ? allowedSports : allowedSports.filter(sport => sport === scope);
  if (!selectedSports.length || !["hi", "en"].includes(language)) return;

  // Sort by the name exactly as it will be printed: English A–Z in English,
  // and Hindi varnamala in Hindi. This uses saved Hindi/English translations
  // instead of sorting the underlying source name for both PDF languages.
  const translationRows = new Map(
    adminTranslations.map(item => [normalizeDirectoryText(item.source_text), item])
  );
  const teamNameCollator = new Intl.Collator(
    language === "hi" ? "hi-IN" : "en-IN",
    { usage:"sort", sensitivity:"base", numeric:true }
  );

  // The Admin export is the source of truth here: print every confirmed team
  // in the chosen sport scope, not just teams currently present in the public list.
  const teams = adminDirectoryTeams
    .filter(team => team.status === "Confirmed" && selectedSports.includes(team.sport))
    .sort((a, b) => {
      const sportOrder = selectedSports.indexOf(a.sport) - selectedSports.indexOf(b.sport);
      if (sportOrder) return sportOrder;
      const aDisplayName = directoryPrintText(a.team_name || "", language, translationRows);
      const bDisplayName = directoryPrintText(b.team_name || "", language, translationRows);
      return teamNameCollator.compare(aDisplayName, bDisplayName);
    });

  if (!teams.length) {
    const message = language === "hi"
      ? "चुने गए खेल में कोई पुष्ट टीम उपलब्ध नहीं है।"
      : "No confirmed teams are available for the selected sport scope.";
    showMessage("#adminSportRosterPdfFeedback", message, true);
    return;
  }

  const teamIds = new Set(teams.map(team => String(team.id)));
  const playersByTeam = new Map();
  adminDirectoryPlayers.forEach(player => {
    const teamId = String(player.team_id);
    if (!teamIds.has(teamId)) return;
    if (!playersByTeam.has(teamId)) playersByTeam.set(teamId, []);
    playersByTeam.get(teamId).push(player);
  });

  const relevantValues = [];
  teams.forEach(team => relevantValues.push(
    team.team_name, team.captain_name, team.captain_father_name, team.village
  ));
  adminDirectoryPlayers.forEach(player => {
    if (teamIds.has(String(player.team_id))) {
      relevantValues.push(player.name, player.father_name, player.village);
    }
  });
  const missingTranslationKeys = new Set();
  relevantValues.forEach(value => {
    const key = normalizeDirectoryText(value);
    if (!key || !textNeedsScriptConversion(key, language)) return;
    const row = translationRows.get(key);
    const stored = language === "hi" ? row?.hindi_text : row?.english_text;
    const cached = directoryTextTranslations.get(language + "::" + key);
    if (!stored && !cached) missingTranslationKeys.add(key);
  });

  let totalPlayers = 0;
  const sportGroups = selectedSports.map(sport => {
    const sportTeams = teams.filter(team => team.sport === sport);
    if (!sportTeams.length) return "";
    const teamSections = sportTeams.map((team, index) => {
      const captainName = String(team.captain_name || "").trim();
      const roster = (playersByTeam.get(String(team.id)) || []).map(player => ({
        name: player.name,
        father_name: player.father_name,
        village: player.village,
        mobile: player.mobile,
        isCaptain: false
      }));
      // Captain details are already shown above; the player table lists only other squad members.
      totalPlayers += roster.length + (captainName ? 1 : 0);

      const girlsRosterPending = sport === "Volleyball-Girls" && team.player_list_received === false;
      const showPlayerMobile = sport === "Cricket";
      const rows = roster.length
        ? roster.map((player, playerIndex) =>
            '<tr>' +
              '<td class="ppl-print-number">' + (playerIndex + 1) + '</td>' +
              '<td><strong>' + escapeHtml(directoryPrintText(player.name || "—", language, translationRows)) + '</strong></td>' +
              '<td>' + escapeHtml(directoryPrintText(player.father_name || "—", language, translationRows)) + '</td>' +
              '<td>' + escapeHtml(directoryPrintText(player.village || "—", language, translationRows)) + '</td>' +
              (showPlayerMobile ? '<td class="ppl-print-mobile">' + escapeHtml(String(player.mobile || "—")) + '</td>' : '') +
            '</tr>'
          ).join("")
        : '<tr><td colspan="' + (showPlayerMobile ? "5" : "4") + '">' + escapeHtml(sportRosterPrintText("noRoster", language)) + '</td></tr>';

      // Keep Team 1 alone on page 1 so it uses the same typography as every
      // other team. Pair the remaining teams sequentially: 2+3, 4+5 ... 50+51.
      const isCricketFirstTeam = sport === "Cricket" && index === 0;
      const isCricketPairStart = sport === "Cricket" && index > 0 && (index - 1) % 2 === 0;
      const pairPlayerCount = isCricketPairStart
        ? sportTeams.slice(index, index + 2).reduce((count, pairTeam) => {
            const pairRosterCount = (playersByTeam.get(String(pairTeam.id)) || []).length;
            return count + pairRosterCount + (String(pairTeam.captain_name || "").trim() ? 1 : 0);
          }, 0)
        : 0;
      const pairStart = isCricketPairStart
        ? '<div class="ppl-print-cricket-pair' + (pairPlayerCount >= 32 ? ' ppl-print-cricket-pair--dense' : '') + '">'
        : "";
      const pairEnd = sport === "Cricket" && index > 0 &&
        ((index - 1) % 2 === 1 || index === sportTeams.length - 1) ? "</div>" : "";
      return pairStart + '<section class="ppl-print-team-section' +
        (isCricketFirstTeam ? ' ppl-print-cricket-first-team' : '') + '">' +
        '<div class="ppl-print-team-heading"><div><span>' +
        escapeHtml(sportRosterDisplaySport(sport, language)) + ' · ' +
        escapeHtml((language === "hi" ? "टीम" : "Team") + " " + (index + 1)) +
        '</span><h2>' + escapeHtml(directoryPrintText(team.team_name || "—", language, translationRows)) + '</h2></div>' +
        '<strong>' + (roster.length + (captainName ? 1 : 0)) + '</strong></div>' +
        '<div class="ppl-print-captain-details">' +
          '<div class="ppl-print-captain-detail ppl-print-captain-name"><span>' +
            escapeHtml(sportRosterPrintText("captain", language)) + '</span><strong>' +
            escapeHtml(directoryPrintText(captainName || "—", language, translationRows)) + '</strong></div>' +
          '<div class="ppl-print-captain-detail"><span>' +
            escapeHtml(sportRosterPrintText("captainFather", language)) + '</span><strong>' +
            escapeHtml(directoryPrintText(team.captain_father_name || "—", language, translationRows)) + '</strong></div>' +
          '<div class="ppl-print-captain-detail ppl-print-captain-phone"><span>' +
            escapeHtml(sportRosterPrintText("captainMobile", language)) + '</span><strong>' +
            escapeHtml(String(team.captain_phone || "—")) + '</strong></div>' +
          '<div class="ppl-print-captain-detail"><span>' +
            escapeHtml(sportRosterPrintText("village", language)) + '</span><strong>' +
            escapeHtml(directoryPrintText(team.village || "—", language, translationRows)) + '</strong></div>' +
        '</div>' +
        (girlsRosterPending ? '<p class="ppl-print-pending">' + escapeHtml(sportRosterPrintText("pending", language)) + '</p>' : '') +
        '<table class="ppl-print-roster-table' + (showPlayerMobile ? ' ppl-print-cricket-roster-table' : '') + '"><thead><tr>' +
        '<th>' + (language === "hi" ? "क्र." : "No.") + '</th>' +
        '<th>' + escapeHtml(sportRosterPrintText("player", language)) + '</th>' +
        '<th>' + escapeHtml(sportRosterPrintText("father", language)) + '</th>' +
        '<th>' + escapeHtml(sportRosterPrintText("village", language)) + '</th>' +
        (showPlayerMobile ? '<th>' + escapeHtml(sportRosterPrintText("playerMobile", language)) + '</th>' : '') +
        '</tr></thead><tbody>' + rows + '</tbody></table></section>' + pairEnd;
    }).join("");

    const twoTeamsPerPage = sport === "Volleyball" || sport === "Shooting Ball";
    return '<section class="ppl-print-sport-group"' +
      (twoTeamsPerPage ? ' data-two-teams-per-page="true"' : '') + '><h2>' +
      escapeHtml(sportRosterDisplaySport(sport, language)) + ' · ' + sportTeams.length +
      '</h2>' + teamSections + '</section>';
  }).join("");

  const generatedAt = new Intl.DateTimeFormat(language === "hi" ? "hi-IN" : "en-IN", {
    dateStyle:"medium", timeStyle:"short"
  }).format(new Date());
  const scopeLabel = scope === "all"
    ? sportRosterPrintText("allSports", language)
    : sportRosterDisplaySport(scope, language);
  const untranslatedNote = missingTranslationKeys.size
    ? '<p class="ppl-print-translation-note">' +
      escapeHtml(sportRosterPrintText("untranslated", language)) +
      ' (' + missingTranslationKeys.size + ')</p>'
    : "";

  $("#pplSportRosterPrintRoot")?.remove();
  const printRoot = document.createElement("div");
  printRoot.id = "pplSportRosterPrintRoot";
  printRoot.className = "ppl-sport-roster-print-root";
  printRoot.innerHTML =
    '<header class="ppl-print-report-head"><div class="ppl-print-brand">' +
    '<img src="assets/ppl-2026-logo.webp" alt="PPL 2026">' +
    '<div><h1>' + escapeHtml(sportRosterPrintText("title", language)) + '</h1>' +
    '<p><b>' + escapeHtml(sportRosterPrintText("sport", language)) + ':</b> ' + escapeHtml(scopeLabel) +
    ' &nbsp; | &nbsp; <b>' + escapeHtml(sportRosterPrintText("generated", language)) + ':</b> ' + escapeHtml(generatedAt) +
    '</p><p><b>' + escapeHtml(sportRosterPrintText("teamCount", language)) + ':</b> ' + teams.length +
    ' &nbsp; | &nbsp; <b>' + escapeHtml(sportRosterPrintText("playerCount", language)) + ':</b> ' + totalPlayers + '</p></div></div>' +
    '<p class="ppl-print-report-note">' + escapeHtml(sportRosterPrintText("pageNote", language)) + '</p>' +
    untranslatedNote + '</header>' +
    '<main class="ppl-print-team-list">' + sportGroups + '</main>';
  document.body.append(printRoot);
  document.body.classList.add("printing-sport-roster");
  window.addEventListener("afterprint", () => {
    printRoot.remove();
    document.body.classList.remove("printing-sport-roster");
  }, {once:true});
  showMessage("#adminSportRosterPdfFeedback",
    language === "hi" ? "PDF तैयार है। Print dialog में Save as PDF चुनें।" : "PDF is ready. Choose Save as PDF in the print dialog.");
  window.print();
}


function getBracketPrintReadiness(sport, fixtureSource = publicFixtures) {
  const items=fixtureSource.filter(item=>item.sport===sport && item.group_name);
  if (sport==="Volleyball-Girls") {
    const confirmed=getSportTeamCount(sport);
    if (confirmed<4) return {
      ready:false,
      message:currentLanguage==="hi"
        ? "बालिका वॉलीबॉल का ड्रॉ बाद में होगा; 4 टीमें पुष्ट होने पर 3 मैच का नॉकआउट तैयार होगा।"
        : "Girls’ Volleyball is deferred. Its 3-match knockout will be ready when 4 teams are confirmed."
    };
    const expected=3;
    return items.length>=expected
      ? {ready:true,items,expected}
      : {ready:false,message:"Girls’ Volleyball: "+items.length+"/"+expected+" fixtures saved."};
  }

  const expectedMatches=getExpectedBracketMatchCount(sport);
  if (sport==="Shooting Ball") {
    const roundCounts={
      "Round of 16":items.filter(item=>item.round_name==="Round of 16").length,
      "Quarter-final":items.filter(item=>item.round_name==="Quarter-final").length,
      "Semi-final":items.filter(item=>item.round_name==="Semi-final").length,
      "Final":items.filter(item=>item.round_name==="Final").length
    };
    const complete=roundCounts["Round of 16"]===8 &&
      roundCounts["Quarter-final"]===4 &&
      roundCounts["Semi-final"]===2 &&
      roundCounts.Final===1;
    return complete
      ? {ready:true,items,expected:expectedMatches}
      : {ready:false,message:"Shooting Ball: bracket incomplete ("+
        roundCounts["Round of 16"]+"/8 R16, "+roundCounts["Quarter-final"]+"/4 QF, "+
        roundCounts["Semi-final"]+"/2 SF, "+roundCounts.Final+"/1 Final)."};
  }

  const missing=[];
  ["A","B","C","D"].forEach(group=>{
    const groupItems=items.filter(item=>item.group_name===group);
    const literalTeams=new Set();
    groupItems.forEach(item=>{
      [item.team_a,item.team_b].forEach(value=>{
        const name=String(value||"").trim();
        if(name && !/^Winner of /i.test(name)) literalTeams.add(name);
      });
    });
    const count=literalTeams.size;
    const expectedNodes=count>=2 ? (2**Math.ceil(Math.log2(count)))-1 : 0;
    const hasGroupFinal=groupItems.some(item=>/^group final$/i.test(String(item.round_name||"")));
    if(count<2) {
      missing.push(currentLanguage==="hi"
        ? "ग्रुप "+group+" में कम से कम दो टीमों का क्रम लागू करें"
        : "Group "+group+" needs at least two sequenced teams");
    } else if (sport === "Cricket" || sport === "Volleyball") {
      const roundCounts = {
        league1:groupItems.filter(item=>item.round_name==="League Round 1").length,
        league2:groupItems.filter(item=>item.round_name==="League Round 2").length,
        preQuarter:groupItems.filter(item=>item.round_name==="Pre-quarterfinal").length,
        quarter:groupItems.filter(item=>item.round_name==="Quarterfinal").length
      };
      const completeCricketGroup = count===2
        ? groupItems.length===1 && roundCounts.quarter===1
        : groupItems.length===15 && roundCounts.league1===8 &&
          roundCounts.league2===4 && roundCounts.preQuarter===2 && roundCounts.quarter===1;
      if (!completeCricketGroup) {
        missing.push(currentLanguage==="hi"
          ? "ग्रुप "+group+" (लीग राउंड 1 "+roundCounts.league1+"/8, लीग राउंड 2 "+roundCounts.league2+"/4, प्री-क्वार्टरफाइनल "+roundCounts.preQuarter+"/2, क्वार्टरफाइनल "+roundCounts.quarter+"/1)"
          : "Group "+group+" (League Round 1 "+roundCounts.league1+"/8, League Round 2 "+roundCounts.league2+"/4, Pre-quarterfinal "+roundCounts.preQuarter+"/2, Quarterfinal "+roundCounts.quarter+"/1)");
      }
    } else if(groupItems.length<expectedNodes || !hasGroupFinal) {
      missing.push(currentLanguage==="hi"
        ? "ग्रुप "+group+" ("+groupItems.length+"/"+expectedNodes+" मैच स्लॉट)"
        : "Group "+group+" ("+groupItems.length+"/"+expectedNodes+" fixture slots)");
    }
  });
  const semiFinalCount=items.filter(item=>item.group_name==="Knockout" && /^semi-final$/i.test(String(item.round_name||""))).length;
  if(semiFinalCount!==2) missing.push(currentLanguage==="hi"?"दो सेमीफाइनल":"two semi-finals");
  const hasFinal=items.some(item=>item.group_name==="Final" && String(item.round_name||"").toLowerCase()==="final");
  if(!hasFinal) missing.push(currentLanguage==="hi"?"अंतिम मैच":"overall Final");
  const complete=missing.length===0;
  return complete
    ? {ready:true,items,expected:expectedMatches}
    : {ready:false,message:displaySport(sport)+": "+(currentLanguage==="hi"?"पूरा ब्रैकेट तैयार नहीं है — ":"bracket not complete — ")+missing.join(", ")+
      (currentLanguage==="hi"?"। स्प्रेडशीट में ग्रुप/सीक्वेंस सेट करके Apply changes to portal करें।":"; assign Groups/Sequences in the spreadsheet and Apply changes to portal.")};
}

function loadPplPdfLibrary(id,url,isReady) {
  if (isReady()) return Promise.resolve();
  const selector = 'script[data-ppl-pdf-library="' + id + '"]';
  let script = document.querySelector(selector);
  return new Promise((resolve,reject) => {
    const handleLoad = () => isReady()
      ? resolve()
      : reject(new Error("The " + id + " PDF library did not initialise."));
    const handleError = () => reject(new Error("Could not load the " + id + " PDF library."));
    if (script) {
      script.addEventListener("load",handleLoad,{once:true});
      script.addEventListener("error",handleError,{once:true});
      return;
    }
    script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.dataset.pplPdfLibrary = id;
    script.onload = handleLoad;
    script.onerror = handleError;
    document.head.append(script);
  });
}

async function getPplBracketPdfTools() {
  await loadPplPdfLibrary(
    "html2canvas",
    "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
    () => typeof window.html2canvas === "function"
  );
  await loadPplPdfLibrary(
    "jspdf",
    "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
    () => typeof window.jspdf?.jsPDF === "function"
  );
  return {html2canvas:window.html2canvas,jsPDF:window.jspdf.jsPDF};
}

function waitForBracketLayoutFrames(count = 4) {
  return new Promise(resolve => {
    const next = remaining => {
      if (remaining <= 0) { resolve(); return; }
      window.requestAnimationFrame(() => next(remaining - 1));
    };
    next(count);
  });
}

async function captureAdminBracketPage(sport,language,html2canvas,jsPDF,existingPdf,sectionMode="all",fixtureSource=publicFixtures,resultSource=publicResults) {
  const root = document.createElement("div");
  root.id = "pplTournamentBracketPdfCaptureRoot";
  root.className = "ppl-tournament-bracket-print-root ppl-bracket-print-layout";
  root.style.width = "1060px";

  const sportLabel = displaySport(sport);
  let bracketMarkup = renderSportBracket(sport,fixtureSource,resultSource);
  let pageLabel = sportLabel;

  if (["Cricket","Volleyball"].includes(sport) && sectionMode !== "all") {
    const parsed = document.createElement("div");
    parsed.innerHTML = bracketMarkup;
    const fullBracket = parsed.querySelector(".tournament-bracket-four-groups");
    if (!fullBracket) throw new Error(sport + " group bracket is unavailable.");

    if (sectionMode.startsWith("group:")) {
      const groupName = sectionMode.slice(6);
      const groupClass = "bracket-side-" + groupName.toLowerCase();
      const group = fullBracket.querySelector(".bracket-group-grid > ." + groupClass);
      if (!group) throw new Error(sport + " Group " + groupName + " is unavailable.");
      pageLabel = sportLabel + " · " + displayBracketGroup(groupName);
      bracketMarkup =
        '<section class="sport-bracket-section"><h2>' +
        escapeHtml(language === "hi" ? "नॉकआउट ब्रैकेट" : "Tournament Bracket") +
        ' · ' + escapeHtml(pageLabel) + '</h2>' +
        '<div class="tournament-bracket tournament-bracket-four-groups">' +
          '<div class="bracket-group-grid">' + group.outerHTML + '</div>' +
        '</div></section>';
    } else if (sectionMode === "playoffs") {
      const playoffs = fullBracket.querySelector(".bracket-playoff-row");
      if (!playoffs) throw new Error(sport + " playoff fixtures are unavailable.");
      pageLabel = sportLabel + (language === "hi" ? " · क्रॉस-ग्रुप प्लेऑफ" : " · Cross-group Playoffs");
      bracketMarkup =
        '<section class="sport-bracket-section"><h2>' +
        escapeHtml(language === "hi" ? "सेमीफाइनल और फाइनल" : "Semi-finals and Final") +
        ' · ' + escapeHtml(pageLabel) + '</h2>' +
        '<div class="tournament-bracket tournament-bracket-four-groups">' +
          playoffs.outerHTML +
        '</div></section>';
    }
  }

  root.innerHTML =
    '<header class="ppl-bracket-print-head"><div><h1>' +
      escapeHtml(language === "hi" ? "PPL 2026 · नॉकआउट ब्रैकेट" : "PPL 2026 · Tournament Bracket") +
      '</h1><p>' + escapeHtml(pageLabel) +
      ' · Tournament Date: 1–3 January 2027 · Aayojak: Mehro ka Guda' +
      '</p></div></header><main class="ppl-bracket-print-pages">' +
      bracketMarkup + '</main>';
  document.body.append(root);

  try {
    drawBracketProgressionLines(root);
    await waitForBracketLayoutFrames(5);

    const canvas = await html2canvas(root,{
      scale:2,
      backgroundColor:"#ffffff",
      useCORS:true,
      logging:false,
      width:1060,
      windowWidth:1060,
      scrollX:0,
      scrollY:0,
      onclone: clonedDocument => {
        const clonedRoot = clonedDocument.getElementById("pplTournamentBracketPdfCaptureRoot");
        if (!clonedRoot) return;
        Object.assign(clonedRoot.style,{
          position:"static",
          left:"0",
          top:"0",
          display:"block",
          visibility:"visible",
          width:"1060px",
          maxWidth:"none",
          height:"auto",
          margin:"0",
          padding:"0",
          overflow:"visible"
        });
        clonedRoot.querySelectorAll("*").forEach(element => {
          element.style.visibility = "visible";
        });
        clonedDocument.body.style.background = "#ffffff";
        clonedDocument.body.style.margin = "0";
      }
    });

    if (!canvas.width || !canvas.height) throw new Error("The bracket image was empty.");
    const pdf = existingPdf || new jsPDF({
      orientation:"landscape",
      unit:"mm",
      format:"a4",
      compress:true
    });
    if (existingPdf) pdf.addPage("a4","landscape");

    const pageWidth = 297;
    const pageHeight = 210;
    const margin = 5;
    const availableWidth = pageWidth - margin * 2;
    const availableHeight = pageHeight - margin * 2;
    const scale = Math.min(availableWidth / canvas.width,availableHeight / canvas.height);
    const imageWidth = canvas.width * scale;
    const imageHeight = canvas.height * scale;
    const x = (pageWidth - imageWidth) / 2;
    const y = (pageHeight - imageHeight) / 2;
    pdf.addImage(canvas.toDataURL("image/png"),"PNG",x,y,imageWidth,imageHeight,undefined,"FAST");
    return pdf;
  } finally {
    root.remove();
  }
}

async function printAdminTournamentBrackets(scope,language) {
  if (!isAdmin || !["hi","en"].includes(language)) return;
  const allSports=["Cricket","Volleyball","Shooting Ball","Volleyball-Girls"];
  const requested=scope==="all"?allSports:allSports.filter(sport=>sport===scope);
  if(!requested.length) return;

  const previousLanguage=currentLanguage;
  try {
    showMessage("#adminBracketPrintFeedback",
      language==="hi"?"ब्रैकेट का पूरा डेटा लोड किया जा रहा है…":"Loading complete bracket data…");

    // Admin printouts must include unpublished fixtures (including BYEs and
    // future rounds). The public fixtures list intentionally remains published-only.
    const [fixtureResponse,resultResponse]=await Promise.all([
      supabaseClient
        .from("ppl_fixtures")
        .select("sport,group_name,round_name,round_order,match_number,match_key,team_a,team_b,match_date,match_time,venue,venue_location,venue_maps_url,published,is_bye,next_match_key,next_slot")
        .in("sport",requested)
        .order("sport")
        .order("round_order")
        .order("match_number"),
      supabaseClient
        .from("ppl_results")
        .select("sport,match_key,winner_team,team_a,team_b,score_a,score_b,result_text,match_date,published")
        .in("sport",requested)
    ]);
    if(fixtureResponse.error) throw fixtureResponse.error;
    if(resultResponse.error) throw resultResponse.error;
    const bracketFixtures=fixtureResponse.data||[];
    const bracketResults=resultResponse.data||[];

    const readiness=new Map(requested.map(sport=>[
      sport,getBracketPrintReadiness(sport,bracketFixtures)
    ]));
    const notReady=requested.filter(sport=>
      !readiness.get(sport)?.ready &&
      !(scope==="all" && sport==="Volleyball-Girls")
    );
    if(notReady.length) {
      const lines=notReady.map(sport=>readiness.get(sport).message);
      const intro=language==="hi"
        ? "पूरा ब्रैकेट PDF नहीं बनाया गया, क्योंकि ये खेल अभी पूरी तरह सेट नहीं हैं:"
        : "The bracket PDF was not generated because these sports are not fully configured:";
      showMessage("#adminBracketPrintFeedback",intro+" "+lines.join(" "),true);
      return;
    }

    const selected=requested.filter(sport=>readiness.get(sport)?.ready);
    if(!selected.length) {
      showMessage("#adminBracketPrintFeedback",
        language==="hi"?"अभी PDF बनाने के लिए कोई पूरा ब्रैकेट तैयार नहीं है.":"No complete bracket is ready to export yet.",true);
      return;
    }

    showMessage("#adminBracketPrintFeedback",
      language==="hi"?"A4 PDF तैयार किया जा रहा है…":"Generating A4 PDF…");
    const {html2canvas,jsPDF}=await getPplBracketPdfTools();
    currentLanguage=language;
    let pdf=null;
    for (const sport of selected) {
      if (["Cricket","Volleyball"].includes(sport)) {
        for (const groupName of ["A","B","C","D"]) {
          pdf=await captureAdminBracketPage(
            sport,language,html2canvas,jsPDF,pdf,"group:"+groupName,bracketFixtures,bracketResults
          );
        }
        pdf=await captureAdminBracketPage(
          sport,language,html2canvas,jsPDF,pdf,"playoffs",bracketFixtures,bracketResults
        );
      } else {
        pdf=await captureAdminBracketPage(
          sport,language,html2canvas,jsPDF,pdf,"all",bracketFixtures,bracketResults
        );
      }
    }

    const fileName=scope==="all"
      ? "PPL-2026-All-Tournament-Brackets-A4.pdf"
      : "PPL-2026-"+String(scope).replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"")+"-Bracket-A4.pdf";
    pdf.save(fileName);
    showMessage("#adminBracketPrintFeedback",
      language==="hi"
        ? "A4 Landscape PDF डाउनलोड हो गया है।"
        : "A4 Landscape PDF downloaded successfully.");
  } catch(error) {
    console.error("PPL bracket PDF generation failed:",error);
    showMessage("#adminBracketPrintFeedback",
      (language==="hi"
        ? "PDF नहीं बन सका। कृपया इंटरनेट कनेक्शन जाँचकर फिर प्रयास करें: "
        : "Could not generate the PDF. Check the internet connection and try again: ")+
      String(error?.message||error),
      true
    );
  } finally {
    currentLanguage=previousLanguage;
  }
}
function setAdminTab(tab) {
  const allowed = ["management", "captainUpdates", "entries", "translations", "duplicates", "parganaObjections", "whatsapp", "announcements"];
  activeAdminTab = allowed.includes(tab) ? tab : "management";
  allowed.forEach((key) => {
    const panel = $("#adminTab" + key[0].toUpperCase() + key.slice(1));
    const button = $('#adminTabs [data-admin-tab="' + key + '"]');
    if (panel) panel.hidden = key !== activeAdminTab;
    if (button) {
      button.classList.toggle("active", key === activeAdminTab);
      button.setAttribute("aria-selected", key === activeAdminTab ? "true" : "false");
      button.tabIndex = key === activeAdminTab ? 0 : -1;
    }
  });
  if (activeAdminTab === "duplicates" && isAdmin) {
    void scanAdminDuplicatePlayers();
  }
  if (activeAdminTab === "parganaObjections" && isAdmin) {
    void buildParganaObjectionRegister();
  }
}

function getWhatsAppEntryProgress(ledgerEntry, teamListReceived, paymentVerified = false) {
  const rosterLabel = teamListReceived
    ? t("whatsappProgressTeamReceived")
    : t("whatsappProgressRosterPending");

  if (!ledgerEntry) {
    return teamListReceived && paymentVerified ? [] : [rosterLabel];
  }

  const fee = Number(ledgerEntry.entry_fee || 0);
  const received = Number(ledgerEntry.payment_received_total || 0);

  if (fee <= 0) {
    return [rosterLabel, t("whatsappProgressNoFee")];
  }

  const feeReceived = received >= fee || paymentVerified;

  // Once both the team list and the full entry fee are received, show no status.
  if (teamListReceived && feeReceived) return [];

  const labels = [rosterLabel];
  if (feeReceived) {
    labels.push(t("whatsappProgressFeeReceived"));
  } else if (received <= 0) {
    labels.push(t("whatsappProgressFeePending"));
  }
  // Partial receipts are intentionally not displayed as a separate status.
  return labels;
}

function renderWhatsAppEntryList() {
  const preview = $("#whatsappEntryText");
  if (!preview) return;

  const selectedStatus = $("#whatsappEntryStatus")?.value || "Confirmed";
  const ledgerByTeamId = new Map(
    adminProvisionalEntries
      .filter(entry => entry.linked_team_id)
      .map(entry => [String(entry.linked_team_id), entry])
  );

  const fullTeams = adminDirectoryTeams
    .filter(team => ["Pending", "Confirmed"].includes(team.status))
    .map(team => ({
      ...team,
      isProvisionalEntry: false,
      progressLabels: getWhatsAppEntryProgress(
        ledgerByTeamId.get(String(team.id)),
        team.sport === "Volleyball-Girls" ? team.player_list_received !== false : true,
        Boolean(team.payment_verified_at)
      )
    }));

  const provisionalEntries = adminProvisionalEntries
    .filter(entry => entry.entry_source === "provisional" &&
      entry.entry_status === "active" &&
      (!entry.linked_team_id || entry.linked_team_status === "Pending"))
    .map(entry => {
      const linkedTeam = entry.linked_team_id
        ? adminDirectoryTeams.find(team => String(team.id) === String(entry.linked_team_id))
        : null;
      return {
        ...entry,
        isProvisionalEntry: !entry.linked_team_id,
        progressLabels: getWhatsAppEntryProgress(
          entry, Boolean(entry.linked_team_id), Boolean(linkedTeam?.payment_verified_at)
        )
      };
    });

  let includedEntries;
  const entryFees = {Cricket:1100,Volleyball:500,"Shooting Ball":500};
  const getTeamKey = (sport, name) =>
    String(sport || "") + "::" +
    String(name || "").normalize("NFKC").replace(/\s+/g," ").trim().toLocaleLowerCase("en-IN");

  const getFeeReceivedTeam = (team, unassignedReceivedTotal) => {
    const ledger = ledgerByTeamId.get(String(team.id));
    const fee = ledger?.entry_fee !== null && ledger?.entry_fee !== undefined
      ? Number(ledger.entry_fee)
      : Number(entryFees[team.sport] || 0);
    const total = Number(ledger?.payment_received_total || 0) + Number(unassignedReceivedTotal || 0);
    const balanceDue = Math.max(fee-total,0);
    const paidLedger = {
      ...(ledger || {}),
      entry_fee:fee,
      payment_received_total:total,
      balance_due:balanceDue,
      payment_status:fee > 0 && balanceDue <= 0 ? "paid" : (total > 0 ? "partial" : "unpaid")
    };
    return {
      ...team,
      progressLabels:getWhatsAppEntryProgress(paidLedger,true,fee > 0 && balanceDue <= 0)
    };
  };

  // Only unassigned receipts are used for the "Entry fees received only" list.
  // Multiple receipts for the same sport/team are combined; a team appears only
  // when its full sport entry fee has been received.
  const unassignedByTeam = new Map();
  adminEntryPayments.forEach(payment => {
    if (payment.entry_id || payment.payment_status !== "received") return;
    const fee = entryFees[payment.sport];
    const teamName = String(payment.team_name || "").normalize("NFKC").replace(/\s+/g," ").trim();
    if (!fee || !teamName) return;
    const key = getTeamKey(payment.sport,teamName);
    const current = unassignedByTeam.get(key) || {
      sport:payment.sport,
      team_name:teamName,
      amount:0,
      latestReceivedAt:""
    };
    current.amount += Number(payment.amount || 0);
    const receivedAtMs = Date.parse(payment.received_at || "");
    const latestReceivedAtMs = Date.parse(current.latestReceivedAt || "");
    if (Number.isFinite(receivedAtMs) &&
        (!Number.isFinite(latestReceivedAtMs) || receivedAtMs > latestReceivedAtMs)) {
      current.latestReceivedAt = payment.received_at || current.latestReceivedAt;
    }
    unassignedByTeam.set(key,current);
  });

  const unassignedFeeReceivedEntries = new Map();
  unassignedByTeam.forEach(reference => {
    const entryFee = entryFees[reference.sport];
    if (reference.amount < entryFee) return;

    const key = getTeamKey(reference.sport,reference.team_name);
    const matchingFullTeam = fullTeams.find(team =>
      getTeamKey(team.sport,team.team_name) === key
    );
    if (matchingFullTeam) {
      // Keep a real submitted team as the visible row when the saved receipt name matches it.
      unassignedFeeReceivedEntries.set(
        key,
        getFeeReceivedTeam(matchingFullTeam,reference.amount)
      );
      return;
    }

    const matchingProvisional = provisionalEntries.find(entry =>
      !entry.linked_team_id && getTeamKey(entry.sport,entry.team_name) === key
    );
    const paidReference = {
      ...(matchingProvisional || {}),
      id:matchingProvisional?.id || "unassigned-reference:" + key,
      sport:reference.sport,
      team_name:reference.team_name,
      entry_source:"unassigned_payment_reference",
      entry_status:"active",
      created_at:reference.latestReceivedAt || matchingProvisional?.created_at || "",
      entry_fee:entryFee,
      payment_received_total:reference.amount,
      balance_due:Math.max(entryFee-reference.amount,0),
      payment_status:"paid",
      isProvisionalEntry:false,
      progressLabels:getWhatsAppEntryProgress({
        entry_fee:entryFee,
        payment_received_total:reference.amount,
        balance_due:Math.max(entryFee-reference.amount,0),
        payment_status:"paid"
      },false,false)
    };
    unassignedFeeReceivedEntries.set(key,paidReference);
  });

  // "Team list received only" means the full roster is in the portal but no
  // payment has been received against that team, and no full unassigned receipt
  // is waiting to be matched to it.
  const teamListReceivedEntries = fullTeams.filter(team => {
    const key = getTeamKey(team.sport,team.team_name);
    if (unassignedFeeReceivedEntries.has(key)) return false;
    // Girls Volleyball has no entry fee. For this sport, this filter means
    // the separate player-list status is Received; no payment is expected.
    if (team.sport === "Volleyball-Girls") {
      return team.player_list_received !== false;
    }
    const ledger = ledgerByTeamId.get(String(team.id));
    const fee = ledger?.entry_fee !== null && ledger?.entry_fee !== undefined
      ? Number(ledger.entry_fee)
      : Number(entryFees[team.sport] || 0);
    const received = Number(ledger?.payment_received_total || 0);
    return fee > 0 &&
      received <= 0 &&
      !team.payment_verified_at &&
      !ledger?.legacy_payment_unreconciled;
  });

  // "All entries received" combines the above groups plus submitted full teams
  // where both roster and fee have been received. A sport/name key is listed once.
  const allEntriesReceived = new Map();
  fullTeams.forEach(team => {
    const key = getTeamKey(team.sport,team.team_name);
    allEntriesReceived.set(key,team);
  });
  unassignedFeeReceivedEntries.forEach((entry,key) => {
    allEntriesReceived.set(key,entry);
  });

  if (selectedStatus === "entryFeesReceived") {
    includedEntries = [...unassignedFeeReceivedEntries.values()];
  } else if (selectedStatus === "teamListReceived") {
    includedEntries = teamListReceivedEntries;
  } else if (selectedStatus === "allReceived") {
    includedEntries = [...allEntriesReceived.values()];
  } else {
    includedEntries = fullTeams.filter(team => team.status === "Confirmed");
  }

  // Priority order:
  // 1) Complete roster + entry fee fully settled
  // 2) Complete roster + fee pending/partial
  // 3) Incomplete submitted roster (paid entries before unpaid entries)
  // 4) Provisional name reservations without a submitted team roster
  // A team earns its place in group 1 only when BOTH the minimum roster and
  // full payment are complete. FIFO inside that group uses that later
  // completion milestone, not the team's initial registration timestamp.
  const playerCountByTeamId = new Map();
  const latestPlayerAddedAtByTeamId = new Map();
  adminDirectoryPlayers.forEach(player => {
    const teamId = String(player.team_id || "");
    if (!teamId) return;
    playerCountByTeamId.set(teamId, (playerCountByTeamId.get(teamId) || 0) + 1);
    const addedAt = Date.parse(player.created_at || "");
    const previousAt = Date.parse(latestPlayerAddedAtByTeamId.get(teamId) || "");
    if (Number.isFinite(addedAt) && (!Number.isFinite(previousAt) || addedAt > previousAt)) {
      latestPlayerAddedAtByTeamId.set(teamId, player.created_at);
    }
  });

  const receivedPaymentsByEntryId = new Map();
  adminEntryPayments.forEach(payment => {
    if (payment.payment_status !== "received") return;
    const entryId = String(payment.entry_id || "");
    if (!entryId) return;
    if (!receivedPaymentsByEntryId.has(entryId)) receivedPaymentsByEntryId.set(entryId, []);
    receivedPaymentsByEntryId.get(entryId).push(payment);
  });

  includedEntries = includedEntries
    .map((entry, index) => {
      const rosterTeamId = String(entry.linked_team_id || entry.id || "");
      const rosterTeam = adminDirectoryTeams.find(team => String(team.id) === rosterTeamId);
      const hasSubmittedTeam = Boolean(rosterTeam);
      const minimumRequired = rosterTeam ? minimumPlayersForSport(rosterTeam.sport) : 0;
      const rosterMembers = rosterTeam
        ? (playerCountByTeamId.get(String(rosterTeam.id)) || 0) + 1
        : 0;
      const hasCompleteRoster = minimumRequired > 0 && rosterMembers >= minimumRequired;

      const paymentRecord = rosterTeam
        ? (ledgerByTeamId.get(String(rosterTeam.id)) || entry)
        : entry;
      const hasPaymentRecord = Boolean(paymentRecord) && (
        paymentRecord.entry_fee !== undefined ||
        paymentRecord.balance_due !== undefined ||
        paymentRecord.payment_status !== undefined
      );
      const entryFee = Number(paymentRecord?.entry_fee ?? 0);
      const hasBalanceValue = paymentRecord?.balance_due !== undefined &&
        paymentRecord?.balance_due !== null;
      const balanceDue = hasBalanceValue ? Number(paymentRecord.balance_due) : Number.POSITIVE_INFINITY;
      const paymentStatus = paymentRecord?.payment_status || "";
      const feeSettled = Boolean(rosterTeam?.payment_verified_at) ||
        (hasPaymentRecord && (
          entryFee <= 0 ||
          paymentStatus === "paid" ||
          paymentStatus === "not_required" ||
          (hasBalanceValue && balanceDue <= 0)
        ));

      const registrationTime = rosterTeam?.created_at || entry.created_at || "";
      const registrationMs = Date.parse(registrationTime);
      const latestPlayerTime = rosterTeam
        ? latestPlayerAddedAtByTeamId.get(String(rosterTeam.id))
        : "";
      const latestPlayerMs = Date.parse(latestPlayerTime || "");

      // Find the receipt that first brought the reservation's received total
      // up to the full entry fee. Reversed receipts are excluded above.
      let paymentCompletedTime = "";
      const paymentRows = receivedPaymentsByEntryId.get(String(paymentRecord?.id || "")) || [];
      if (feeSettled && entryFee > 0) {
        let runningReceived = 0;
        const chronologicalPayments = paymentRows.slice().sort((a, b) =>
          Date.parse(a.received_at || "") - Date.parse(b.received_at || "")
        );
        for (const payment of chronologicalPayments) {
          runningReceived += Number(payment.amount || 0);
          if (runningReceived >= entryFee) {
            paymentCompletedTime = payment.received_at || "";
            break;
          }
        }
      }
      // If a full-payment receipt is unavailable in the ledger export, use the
      // organiser's payment verification timestamp as the reliable fallback.
      if (feeSettled && !paymentCompletedTime) {
        paymentCompletedTime = rosterTeam?.payment_verified_at || "";
      }
      const paymentCompletedMs = Date.parse(paymentCompletedTime || "");

      const validMilestones = [registrationMs, latestPlayerMs, paymentCompletedMs]
        .filter(Number.isFinite);
      const fullyEligibleAt = validMilestones.length
        ? Math.max(...validMilestones)
        : Number.POSITIVE_INFINITY;
      const rosterReadyAt = [registrationMs, latestPlayerMs]
        .filter(Number.isFinite);
      const rosterReadyMs = rosterReadyAt.length
        ? Math.max(...rosterReadyAt)
        : Number.POSITIVE_INFINITY;

      // Once a team is confirmed, freeze its WhatsApp-list position at the
      // confirmation milestone. Later organiser-added players must not move it.
      const confirmedAtMs = Date.parse(rosterTeam?.confirmed_at || "");
      const completionTime = rosterTeam?.status === "Confirmed"
        ? (Number.isFinite(confirmedAtMs) ? confirmedAtMs : fullyEligibleAt)
        : (hasCompleteRoster && feeSettled ? fullyEligibleAt : rosterReadyMs);

      return {
        entry,
        index,
        rosterPriority: !hasSubmittedTeam ? 2 : (hasCompleteRoster ? 0 : 1),
        feePriority: feeSettled ? 0 : 1,
        completionTime
      };
    })
    .sort((a, b) =>
      a.rosterPriority - b.rosterPriority ||
      a.feePriority - b.feePriority ||
      a.completionTime - b.completionTime ||
      a.index - b.index
    )
    .map(item => item.entry);

  const mainHeading = "अखिल मेवाड़ मालवा पुष्करणा प्रीमियर लीग 2026 - मेहरों का गुड़ा (PPL-16)";
  const sections = [
    { sport: "Cricket", heading: "क्रिकेट एंट्री लिस्ट" },
    { sport: "Volleyball", heading: "वॉलीबॉल एंट्री लिस्ट" },
    { sport: "Shooting Ball", heading: "शूटिंगबॉल एंट्री लिस्ट" },
    { sport: "Volleyball-Girls", heading: "बालिका वॉलीबॉल एंट्री लिस्ट" }
  ];

  const counts = { Cricket: 0, Volleyball: 0, "Volleyball-Girls": 0, "Shooting Ball": 0 };
  const visualSections = [];
  const messageSections = sections.map(({ sport, heading }) => {
    const names = includedEntries
      .filter(entry => entry.sport === sport)
      .map(entry => {
        // Preserve source spacing for the translation lookup; normalize only the displayed result.
        const rawName = String(entry.team_name || "").replace(/[\r\n]+/g, " ").trim();
        if (!rawName) return "";
        const name = directoryText(rawName).replace(/\s+/g, " ").trim();
        // Girls' Volleyball and Mehro Ka Guda teams show only the team name.
        // Do not append roster progress or fee-exemption labels for these entries.
        const labels = entry.sport === "Volleyball-Girls" || isAayojakVillage(entry.village)
          ? []
          : (entry.progressLabels || []);
        const statusText = labels.length ? " (" + labels.join(" • ") + ")" : "";
        const provisionalText = entry.isProvisionalEntry ? " (प्रारंभिक)" : "";
        return name + provisionalText + statusText;
      })
      .filter(Boolean);
    counts[sport] = names.length;
    const list = names.length
      ? names.map((name, index) => (index + 1) + ". " + name).join("\n")
      : "अभी कोई एंट्री नहीं";
    visualSections.push({ heading, list });
    return "*" + heading + "*\n" + list;
  });

  preview.value = [
    "*" + mainHeading + "*",
    "",
    messageSections.join("\n\n")
  ].join("\n");

  const visualPreview = $("#whatsappEntryPreview");
  if (visualPreview) {
    const fragment = document.createDocumentFragment();
    const mainTitle = document.createElement("strong");
    mainTitle.className = "whatsapp-entry-main-heading";
    mainTitle.textContent = mainHeading;
    fragment.append(mainTitle, document.createElement("br"), document.createElement("br"));

    visualSections.forEach(({ heading, list }, index) => {
      if (index > 0) fragment.append(document.createElement("br"), document.createElement("br"));
      const sectionTitle = document.createElement("strong");
      sectionTitle.className = "whatsapp-entry-sport-heading";
      sectionTitle.textContent = heading;
      fragment.append(sectionTitle, document.createElement("br"), document.createTextNode(list));
    });
    visualPreview.replaceChildren(fragment);
  }

  const countsElement = $("#whatsappEntryCounts");
  if (countsElement) {
    countsElement.textContent = t("whatsappEntryCount", {
      cricket: counts.Cricket,
      volleyball: counts.Volleyball,
      volleyballGirls: counts["Volleyball-Girls"],
      shooting: counts["Shooting Ball"]
    });
  }
}
async function refreshWhatsAppEntryList() {
  const button = $("#refreshWhatsappEntryList");
  setBusy(button, true, t("whatsappEntryRefreshing"));
  try {
    const refreshed = await loadAdmin();
    if (!refreshed) throw new Error(t("whatsappEntryRefreshFailed"));
    showMessage("#whatsappEntryFeedback", t("whatsappEntryRefreshed"));
  } catch (error) {
    showMessage("#whatsappEntryFeedback", error.message || t("whatsappEntryRefreshFailed"), true);
  } finally {
    setBusy(button, false);
  }
}

async function copyWhatsAppEntryMessage() {
  const preview = $("#whatsappEntryText");
  if (!preview?.value) return;
  try {
    await navigator.clipboard.writeText(preview.value);
    showMessage("#whatsappEntryFeedback", t("whatsappEntryCopied"));
  } catch (_) {
    preview.focus();
    preview.select();
    const copied = document.execCommand("copy");
    showMessage(
      "#whatsappEntryFeedback",
      copied ? t("whatsappEntryCopied") : t("whatsappEntryCopyManual"),
      !copied
    );
  }
}

function getGirlsVolleyballAnnouncement() {
  return adminAnnouncements.find((item) => item.title === GIRLS_VOLLEY_ANNOUNCEMENT_TITLE) || null;
}

function renderWebsiteAnnouncementApproval() {
  const button = $("#websiteAnnouncementPublishToggle");
  if (!button) return;
  const record = getGirlsVolleyballAnnouncement();
  const title = $("#websiteAnnouncementPreviewTitle");
  const body = $("#websiteAnnouncementPreviewBody");
  const state = $("#websiteAnnouncementState");
  if (!record) {
    if (title) title.textContent = GIRLS_VOLLEY_ANNOUNCEMENT_TITLE;
    if (body) body.textContent = GIRLS_VOLLEY_ANNOUNCEMENT_BODY;
    if (state) state.textContent = t("websiteAnnouncementUnavailable");
    button.disabled = true;
    button.textContent = t("websiteAnnouncementUnavailable");
    return;
  }
  if (title) title.textContent = record.title;
  if (body) body.textContent = record.body;
  const publishedAt = Date.parse(record.published_at || "");
  const elapsed = Number.isFinite(publishedAt) ? Date.now() - publishedAt : Number.POSITIVE_INFINITY;
  const isCurrentlyLive = Boolean(record.published) && elapsed >= 0 && elapsed < GIRLS_VOLLEY_BANNER_DURATION_MS;
  const isExpired = Boolean(record.published) && !isCurrentlyLive;
  if (state) {
    state.textContent = isCurrentlyLive ? t("websiteAnnouncementLive") :
      (isExpired ? t("websiteAnnouncementExpired") : t("websiteAnnouncementDraft"));
    state.classList.toggle("is-published", isCurrentlyLive);
  }
  button.disabled = false;
  button.dataset.announcementId = record.id;
  button.textContent = isCurrentlyLive ? t("websiteAnnouncementHide") :
    (isExpired ? t("websiteAnnouncementRepublish") : t("websiteAnnouncementApprove"));
  button.classList.toggle("primary", !isCurrentlyLive);
  button.classList.toggle("outline", isCurrentlyLive);
}

async function toggleWebsiteAnnouncementPublication() {
  if (!isAdmin) return;
  const record = getGirlsVolleyballAnnouncement();
  if (!record?.id) {
    showMessage("#websiteAnnouncementFeedback", t("websiteAnnouncementUnavailable"), true);
    return;
  }
  const publishedAt = Date.parse(record.published_at || "");
  const elapsed = Number.isFinite(publishedAt) ? Date.now() - publishedAt : Number.POSITIVE_INFINITY;
  const isCurrentlyLive = Boolean(record.published) && elapsed >= 0 && elapsed < GIRLS_VOLLEY_BANNER_DURATION_MS;
  const publish = !isCurrentlyLive;
  const confirmationKey = publish ? "websiteAnnouncementConfirmPublish" : "websiteAnnouncementConfirmHide";
  if (!window.confirm(t(confirmationKey))) return;

  const button = $("#websiteAnnouncementPublishToggle");
  setBusy(button, true, t(publish ? "websiteAnnouncementPublishing" : "websiteAnnouncementHiding"));
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_set_announcement_publication", {
      p_announcement_id: record.id,
      p_published: publish
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#websiteAnnouncementFeedback", t(publish ? "websiteAnnouncementPublished" : "websiteAnnouncementHidden"));
  } catch (error) {
    showMessage("#websiteAnnouncementFeedback", t("websiteAnnouncementSaveFailed") + (error.message || ""), true);
  } finally {
    if (button?.isConnected) {
      setBusy(button, false);
      renderWebsiteAnnouncementApproval();
    }
  }
}

async function loadAdmin() {
  if (!supabaseClient || !isAdmin) return false;
  startAdminPendingChangesPolling();
  const { data: rawData, error } = await supabaseClient.rpc("ppl_admin_sheet_export");
  if (error) {
    $("#adminList").textContent = error.message;
    return false;
  }
  const data = typeof rawData === "string" ? JSON.parse(rawData) : rawData;
  adminDirectoryTeams = Array.isArray(data?.teams) ? data.teams : [];
  adminDirectoryPlayers = Array.isArray(data?.players) ? data.players : [];
  invalidateAdminDuplicateMeetingRegister();

  // Show team registrations as soon as the primary admin export arrives.
  // The entry/payment ledger and announcements are supplementary data and
  // must not delay the Teams & Players panel from rendering.
  renderAdminDirectory();

  const { data: entryRegisterRaw, error: entryRegisterError } = await supabaseClient.rpc("ppl_admin_entry_register_export");
  if (entryRegisterError) {
    adminProvisionalEntries = [];
    adminEntryPayments = [];
    adminEntryRisks = [];
    adminEntrySummary = {};
    showMessage("#entryPaymentFeedback", entryRegisterError.message || t("entryPaymentSaveFailed"), true);
  } else {
    const entryRegister = typeof entryRegisterRaw === "string" ? JSON.parse(entryRegisterRaw) : entryRegisterRaw;
    adminProvisionalEntries = entryRegister?.entries || [];
    adminEntryPayments = entryRegister?.payments || [];
    adminEntryRisks = entryRegister?.risks || [];
    adminEntrySummary = entryRegister?.summary || {};
  }
  const { data: announcementRows, error: announcementError } = await supabaseClient
    .from("ppl_announcements")
    .select("id,title,body,published,published_at,created_at")
    .order("created_at", { ascending: false });
  if (announcementError) {
    adminAnnouncements = [];
    showMessage("#websiteAnnouncementFeedback", announcementError.message || t("websiteAnnouncementUnavailable"), true);
  } else {
    adminAnnouncements = announcementRows || [];
  }
  await refreshAdminPendingTeamChanges();
  renderAdminDirectory();
  renderAdminEntryRegister();
  renderWhatsAppEntryList();
  renderWebsiteAnnouncementApproval();
  // Start directory transliteration in the background. Reports are re-rendered
  // by the translation loader as soon as their missing names are ready.
  void loadDirectoryTranslations();
  await loadAdminTranslations();
  renderAdminCaptainUpdates();
  return true;
}


async function refreshAdminPendingTeamChanges() {
  if (!supabaseClient || !isAdmin || adminPendingChangesRefreshInFlight) return false;
  adminPendingChangesRefreshInFlight = true;
  try {
    const { data: pendingChangeRows, error } =
      await supabaseClient.rpc("ppl_admin_list_team_change_requests");
    if (error) throw error;
    const pendingChanges = typeof pendingChangeRows === "string"
      ? JSON.parse(pendingChangeRows) : pendingChangeRows;
    adminPendingTeamChanges = Array.isArray(pendingChanges) ? pendingChanges : [];
    renderAdminCaptainUpdates();
    return true;
  } catch (error) {
    console.warn("Could not refresh captain-submitted team updates:", error);
    renderAdminCaptainUpdates();
    return false;
  } finally {
    adminPendingChangesRefreshInFlight = false;
  }
}

function startAdminPendingChangesPolling() {
  if (adminPendingChangesRefreshTimer) return;
  adminPendingChangesRefreshTimer = window.setInterval(() => {
    if (!isAdmin) {
      window.clearInterval(adminPendingChangesRefreshTimer);
      adminPendingChangesRefreshTimer = null;
      return;
    }
    if (!document.hidden) {
      refreshAdminPendingTeamChanges();
      loadDuplicateQueue();
    }
  }, 60000);
}

async function refreshCaptainUpdatesFromButton() {
  const button = $("#refreshCaptainUpdates");
  setBusy(button, true, currentLanguage === "hi" ? "अपडेट हो रहा है…" : "Refreshing…");
  const refreshed = await refreshAdminPendingTeamChanges();
  if (!refreshed) {
    showMessage("#captainUpdatesFeedback", currentLanguage === "hi"
      ? "अपडेट लोड नहीं हो सके। कृपया फिर प्रयास करें।"
      : "Updates could not be refreshed. Please try again.", true);
  } else {
    showMessage("#captainUpdatesFeedback", currentLanguage === "hi"
      ? "लंबित अपडेट की सूची ताज़ा हो गई।"
      : "Pending updates refreshed.");
  }
  setBusy(button, false);
}

function applyAdminTranslationOverrides() {
  if (!isAdmin || !Array.isArray(adminTranslations)) return;
  adminTranslations.forEach(item => {
    const key = normalizeDirectoryText(item.source_text);
    if (!key) return;
    if (item.hindi_is_override && item.hindi_text) {
      directoryTextTranslations.set("hi::" + key, item.hindi_text);
    }
    if (item.english_is_override && item.english_text) {
      directoryTextTranslations.set("en::" + key, item.english_text);
    }
  });
}

async function loadAdminTranslations() {
  if (!supabaseClient || !isAdmin) return false;
  const requestId = ++adminTranslationsRequestId;
  const pageSize = 500;
  const allRows = [];

  // Supabase/PostgREST applies a maximum row limit to a single RPC response.
  // Load every distinct directory name in stable, ordered pages so later
  // team/player/father/village names are not silently omitted.
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseClient
      .rpc("ppl_admin_list_transliterations")
      .range(offset, offset + pageSize - 1);

    if (requestId !== adminTranslationsRequestId || !isAdmin) return false;
    if (error) {
      $("#adminTranslationsList").textContent = t("adminTranslationsLoadFailed") + error.message;
      return false;
    }

    const page = Array.isArray(data) ? data : [];
    allRows.push(...page);
    if (page.length < pageSize) break;
  }

  if (requestId !== adminTranslationsRequestId || !isAdmin) return false;
  adminTranslations = allRows;
  adminTranslationBySource = new Map(
    allRows.map(item => [normalizeDirectoryText(item.source_text),item]).filter(([key]) => Boolean(key))
  );

  applyAdminTranslationOverrides();
  renderAdminTranslations();
  renderTeams();
  renderAdminDirectory();
  renderAdminEntryRegister();
  renderAdminCaptainUpdates();
  renderWhatsAppEntryList();
  if (adminParganaObjectionRegister) renderParganaObjectionRegister(getParganaAutoReviewCases());
  if (adminDuplicateScanMatches.length) renderAdminDuplicateScanResults(adminDuplicateScanMatches,adminDuplicateScanRecordCount);
  if (adminDuplicateMeetingRegister) {
    renderAdminDuplicateMeetingRegister(adminDuplicateMeetingRegister.cases,adminDuplicateMeetingRegister.generatedAt);
  }
  return true;
}

function rerenderAdminTranslatedSurfaces() {
  if (!isAdmin) return;
  renderAdminDirectory();
  renderAdminEntryRegister();
  renderAdminCaptainUpdates();
  renderWhatsAppEntryList();
  renderAdminDuplicateQueue();
  if (adminParganaObjectionRegister) {
    renderParganaObjectionRegister(getParganaAutoReviewCases());
  }
  if (adminDuplicateScanMatches.length) {
    renderAdminDuplicateScanResults(adminDuplicateScanMatches,adminDuplicateScanRecordCount);
  }
  if (adminDuplicateMeetingRegister) {
    renderAdminDuplicateMeetingRegister(
      adminDuplicateMeetingRegister.cases,
      adminDuplicateMeetingRegister.generatedAt
    );
  }
}

function getAdminTranslationCategories() {
  const categories = new Map();
  const add = (value, category) => {
    const key = normalizeDirectoryText(value);
    if (!key) return;
    if (!categories.has(key)) categories.set(key, new Set());
    categories.get(key).add(category);
  };

  adminDirectoryTeams.forEach((team) => {
    add(team.team_name, "team");
    add(team.captain_name, "player");
    add(team.captain_father_name, "father");
    add(team.village, "village");
  });
  adminDirectoryPlayers.forEach((player) => {
    add(player.name, "player");
    add(player.father_name, "father");
    add(player.village, "village");
  });
  return categories;
}

function setTranslationCategory(category) {
  const allowed = ["team", "player", "father", "village"];
  activeTranslationCategory = allowed.includes(category) ? category : "team";
  allowed.forEach((key) => {
    const button = $('#adminTranslationTabs [data-translation-category="' + key + '"]');
    if (button) {
      const active = key === activeTranslationCategory;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.tabIndex = active ? 0 : -1;
    }
  });
  renderAdminTranslations();
}

function getAdminTranslationRecency() {
  const newestBySource = new Map();
  const remember = (value, createdAt) => {
    const source = normalizeDirectoryText(value);
    const timestamp = Date.parse(createdAt || "");
    if (!source || !Number.isFinite(timestamp)) return;
    const previous = newestBySource.get(source) || 0;
    if (timestamp > previous) newestBySource.set(source, timestamp);
  };

  // Team names, captain names, father names and village names inherit the
  // registration's creation timestamp.
  adminDirectoryTeams.forEach((team) => {
    remember(team.team_name, team.created_at);
    remember(team.captain_name, team.created_at);
    remember(team.captain_father_name, team.created_at);
    remember(team.village, team.created_at);
  });

  // Player name fields use each individual player's creation timestamp.
  adminDirectoryPlayers.forEach((player) => {
    remember(player.name, player.created_at);
    remember(player.father_name, player.created_at);
    remember(player.village, player.created_at);
  });

  return newestBySource;
}

function renderAdminTranslations() {
  const list = $("#adminTranslationsList");
  if (!list) return;
  const query = ($("#adminTranslationsSearch")?.value || "").trim().toLocaleLowerCase();
  const categoryMap = getAdminTranslationCategories();
  const newestBySource = getAdminTranslationRecency();
  const filtered = adminTranslations.filter((item) => {
    const source = normalizeDirectoryText(item.source_text);
    const sourceCategories = categoryMap.get(source);
    // Keep historical/unclassified sources reachable in the Team Name group.
    const belongs = sourceCategories
      ? sourceCategories.has(activeTranslationCategory)
      : activeTranslationCategory === "team";
    if (!belongs) return false;
    return [item.source_text, item.hindi_text, item.english_text]
      .filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
  }).sort((a, b) => {
    // Translation work order:
    // 1) Hindi field is empty.
    // 2) Hindi translation exists but is automatic (not manually corrected).
    // 3) Manually corrected Hindi translations, kept at the bottom.
    const hindiPriority = item => {
      if (!String(item.hindi_text || "").trim()) return 0;
      return item.hindi_is_override ? 2 : 1;
    };
    const priorityA = hindiPriority(a);
    const priorityB = hindiPriority(b);
    if (priorityA !== priorityB) return priorityA - priorityB;

    // Within each work group, retain newest-registration-first ordering.
    const sourceA = normalizeDirectoryText(a.source_text);
    const sourceB = normalizeDirectoryText(b.source_text);
    const timeA = newestBySource.get(sourceA) || 0;
    const timeB = newestBySource.get(sourceB) || 0;
    return (timeB - timeA) || sourceA.localeCompare(sourceB);
  });
  const count = $("#adminTranslationsCount");
  if (count) count.textContent = t("adminTranslationCount", {count: filtered.length});
  list.innerHTML = filtered.length ? filtered.map((item) => {
    const canMarkReviewed = Boolean(String(item.hindi_text || "").trim()) && !item.hindi_is_override;
    return '<article class="admin-translation-row" data-translation-source="' + escapeHtml(item.source_text) + '">' +
      '<label class="admin-translation-select-row" title="' + escapeHtml(currentLanguage === "hi" ? "मैन्युअल समीक्षा के लिए चुनें" : "Select for manual review") + '">' +
        '<input type="checkbox" data-bulk-translation value="' + escapeHtml(item.source_text) + '"' +
        (canMarkReviewed ? "" : " disabled") + ' aria-label="' + escapeHtml(item.source_text) + '">' +
      '</label>' +
      '<div class="admin-translation-original"><span>' + escapeHtml(t("adminTranslationOriginal")) +
      '</span><strong>' + escapeHtml(item.source_text) + '</strong></div>' +
      '<label class="admin-translation-field"><span>' + escapeHtml(t("adminTranslationHindi")) +
      (item.hindi_is_override ? ' <small class="translation-state corrected">' + escapeHtml(t("adminTranslationCorrected")) + '</small>' :
        ' <small class="translation-state">' + escapeHtml(t("adminTranslationAuto")) + '</small>') +
      '</span><div class="admin-translation-control"><input type="text" maxlength="500" data-translation-field="hi" value="' +
      escapeHtml(preserveStandaloneLatinLetters(item.source_text, item.hindi_text || "")) + '" placeholder="' + escapeHtml(t("adminTranslationNotGenerated")) + '">' +
      '<button type="button" class="small primary" data-save-translation="hi">' + escapeHtml(t("adminSaveTranslation")) + '</button></div></label>' +
      '<label class="admin-translation-field"><span>' + escapeHtml(t("adminTranslationEnglish")) +
      (item.english_is_override ? ' <small class="translation-state corrected">' + escapeHtml(t("adminTranslationCorrected")) + '</small>' :
        ' <small class="translation-state">' + escapeHtml(t("adminTranslationAuto")) + '</small>') +
      '</span><div class="admin-translation-control"><input type="text" maxlength="500" data-translation-field="en" value="' +
      escapeHtml(properCaseName(item.english_text || "")) + '" placeholder="' + escapeHtml(t("adminTranslationNotGenerated")) + '">' +
      '<button type="button" class="small primary" data-save-translation="en">' + escapeHtml(t("adminSaveTranslation")) + '</button></div></label>' +
    '</article>';
  }).join("") : '<p class="muted">' + escapeHtml(t("adminNoTranslations")) + '</p>';
  updateAdminTranslationBulkControls();
}

function updateAdminTranslationBulkControls() {
  const list = $("#adminTranslationsList");
  const selectVisible = $("#adminTranslationsSelectVisible");
  const selectedCount = $("#adminTranslationsSelectedCount");
  const selectVisibleLabel = $("#adminTranslationsSelectVisibleLabel");
  const markButton = $("#adminTranslationsMarkCorrected");
  if (!list || !selectVisible || !selectedCount || !markButton) return;

  if (selectVisibleLabel) {
    selectVisibleLabel.textContent = currentLanguage === "hi"
      ? "दिखाई गई सभी उपलब्ध एंट्री चुनें"
      : "Select all available translations shown";
  }
  const selectable = [...list.querySelectorAll("[data-bulk-translation]:not(:disabled)")];
  const selected = selectable.filter(input => input.checked);
  selectVisible.disabled = !selectable.length;
  selectVisible.checked = selectable.length > 0 && selected.length === selectable.length;
  selectVisible.indeterminate = selected.length > 0 && selected.length < selectable.length;
  selectedCount.textContent = currentLanguage === "hi"
    ? selected.length + " चयनित"
    : selected.length + " selected";
  markButton.textContent = currentLanguage === "hi"
    ? "चयनित को मैन्युअल रूप से सही चिह्नित करें"
    : "Mark selected as manually corrected";
  markButton.disabled = !isAdmin || selected.length === 0;
}

async function markSelectedAdminTranslationsCorrected() {
  if (!isAdmin || !supabaseClient) return;
  const list = $("#adminTranslationsList");
  const button = $("#adminTranslationsMarkCorrected");
  const selectedSources = [...(list?.querySelectorAll("[data-bulk-translation]:checked") || [])]
    .map(input => input.value)
    .filter(Boolean);
  if (!selectedSources.length) return;

  setBusy(button, true, currentLanguage === "hi" ? "सेव हो रहा है…" : "Saving…");
  try {
    const { data, error } = await supabaseClient.rpc("ppl_admin_mark_transliterations_reviewed", {
      p_source_texts: selectedSources
    });
    if (error) throw error;

    const result = typeof data === "string" ? JSON.parse(data) : (data || {});
    directoryTranslationRequestId += 1;
    const refreshed = await loadAdminTranslations();
    if (!refreshed) throw new Error(currentLanguage === "hi"
      ? "अनुवाद सूची रीफ्रेश नहीं हो सकी।"
      : "The translation list could not be refreshed.");

    const marked = Number(result.marked_count || 0);
    const skipped = Number(result.skipped_count || 0);
    const message = currentLanguage === "hi"
      ? marked + " अनुवाद मैन्युअल रूप से सही चिह्नित किए गए।" +
        (skipped ? " " + skipped + " बिना हिंदी अनुवाद के छोड़े गए।" : "")
      : marked + " translations marked as manually corrected." +
        (skipped ? " " + skipped + " without a Hindi translation were skipped." : "");
    showMessage("#adminTranslationsMessage", message);
  } catch (error) {
    showMessage("#adminTranslationsMessage",
      (currentLanguage === "hi" ? "चयनित अनुवाद सेव नहीं हुए: " : "Could not mark selected translations: ") +
      (error?.message || ""),
      true
    );
  } finally {
    setBusy(button, false);
    updateAdminTranslationBulkControls();
  }
}

async function saveAdminTranslation(button) {
  if (!isAdmin) return;
  const row = button.closest("[data-translation-source]");
  const sourceText = row?.dataset.translationSource || "";
  const targetLanguage = button.dataset.saveTranslation;
  const input = row?.querySelector('[data-translation-field="' + targetLanguage + '"]');
  const enteredTranslation = input?.value.trim() || "";
  const translatedText = targetLanguage === "en"
    ? properCaseName(enteredTranslation)
    : preserveStandaloneLatinLetters(sourceText, enteredTranslation);
  if (input && targetLanguage === "en") input.value = translatedText;
  if (!sourceText || !["hi", "en"].includes(targetLanguage) || !translatedText) {
    showMessage("#adminTranslationsMessage", t("adminTranslationSaveFailed") + t("adminTranslationNotGenerated"), true);
    return;
  }

  setBusy(button, true, t("savingChanges"));
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_save_transliteration", {
      p_source_text: sourceText,
      p_target_language: targetLanguage,
      p_translated_text: translatedText
    });
    if (error) throw error;

    directoryTranslationRequestId += 1;
    directoryTextTranslations.set(targetLanguage + "::" + normalizeDirectoryText(sourceText), translatedText);
    await loadAdminTranslations();
    renderTeams();
    if (isAdmin) {
      renderAdminDirectory();
      renderWhatsAppEntryList();
    }
    showMessage("#adminTranslationsMessage", t("adminTranslationSaved"));
  } catch (error) {
    showMessage("#adminTranslationsMessage", t("adminTranslationSaveFailed") + (error.message || ""), true);
  } finally {
    setBusy(button, false);
  }
}

function normalizePlayerFinderName(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("en-IN")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function playerFinderLevenshtein(left, right) {
  const a = Array.from(left);
  const b = Array.from(right);
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({length:b.length+1}, (_,index)=>index);
  for (let i=1;i<=a.length;i++) {
    const current = [i];
    for (let j=1;j<=b.length;j++) {
      current[j] = Math.min(
        current[j-1] + 1,
        previous[j] + 1,
        previous[j-1] + (a[i-1] === b[j-1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function playerFinderSimilarity(left, right) {
  const a = left.replace(/\s+/g, "");
  const b = right.replace(/\s+/g, "");
  if (Math.min(a.length,b.length) < 5) return 0;
  return 1 - playerFinderLevenshtein(a,b) / Math.max(a.length,b.length);
}

function buildPlayerFinderTranslationIndex() {
  const index = new Map();
  adminTranslations.forEach(item => {
    const key = normalizePlayerFinderName(item.source_text);
    if (key) index.set(key,item);
  });
  return index;
}

function getPlayerFinderNameVariants(value, translationIndex) {
  const raw = String(value || "").trim();
  const variants = [raw];
  const row = translationIndex.get(normalizePlayerFinderName(raw));
  if (row) variants.push(row.hindi_text,row.english_text);
  ["hi","en"].forEach(language => {
    const converted = directoryTextTranslations.get(language + "::" + normalizeDirectoryText(raw));
    if (converted) variants.push(converted);
  });
  const seen = new Set();
  return variants.filter(item => {
    const normalized = normalizePlayerFinderName(item);
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
}

function getAdminPlayerFinderRecords(options = {}) {
  const teamsById = new Map(
    adminDirectoryTeams
      .filter(team => options.includeRejected || team.status !== "Rejected")
      .map(team => [String(team.id),team])
  );
  const records = [];
  adminDirectoryPlayers.forEach(player => {
    const team = teamsById.get(String(player.team_id));
    if (!team) return;
    records.push({
      id:"player:" + String(player.id),
      team_id:String(team.id),
      role:"player",
      name:player.name || "",
      father_name:player.father_name || "",
      village:player.village || team.village || "",
      mobile:player.mobile || "",
      team_name:player.team_name || team.team_name || "",
      sport:player.sport || team.sport || "",
      status:team.status || "",
      created_at:player.created_at || team.created_at || ""
    });
  });

  // Captains are part of the team roster but stored on the team record.
  // Include them so a captain entered in another team's player list can match.
  teamsById.forEach(team => {
    if (!String(team.captain_name || "").trim()) return;
    records.push({
      id:"captain:" + String(team.id),
      team_id:String(team.id),
      role:"captain",
      name:team.captain_name || "",
      father_name:team.captain_father_name || "",
      village:team.village || "",
      mobile:team.captain_phone || "",
      team_name:team.team_name || "",
      sport:team.sport || "",
      status:team.status || "",
      created_at:team.created_at || ""
    });
  });
  return records;
}

function scorePlayerFinderMatch(queryVariants, candidateVariants) {
  let best = 0;
  for (const queryValue of queryVariants) {
    const query = normalizePlayerFinderName(queryValue);
    if (!query) continue;
    const queryCompact = query.replace(/\s+/g,"");
    for (const candidateValue of candidateVariants) {
      const candidate = normalizePlayerFinderName(candidateValue);
      if (!candidate) continue;
      const candidateCompact = candidate.replace(/\s+/g,"");
      if (query === candidate || queryCompact === candidateCompact) {
        best = Math.max(best,100);
        continue;
      }
      if (query.length >= 3 && candidate.includes(query)) {
        best = Math.max(best,90);
        continue;
      }
      if (queryCompact.length >= 3 && candidateCompact.includes(queryCompact)) {
        best = Math.max(best,88);
        continue;
      }
      if (query.length >= 4 && query.includes(candidate)) {
        best = Math.max(best,82);
        continue;
      }
      const similarity = playerFinderSimilarity(query,candidate);
      if (similarity >= 0.80) {
        best = Math.max(best,82 + Math.round((similarity - 0.80) * 90));
      }
    }
  }
  return best;
}

function getPlayerFinderMatchLabel(score) {
  if (score >= 98) return t("adminPlayerFinderMatchExact");
  if (score >= 88) return t("adminPlayerFinderMatchContains");
  return t("adminPlayerFinderMatchSimilar");
}

function renderAdminPlayerFinderResults(matches, translationIndex) {
  const list = $("#adminPlayerFinderResults");
  if (!list) return;
  if (!matches.length) {
    list.innerHTML = '<p class="muted">' + escapeHtml(t("adminPlayerFinderNoMatches")) + '</p>';
    return;
  }
  const sameSportCounts = new Map();
  matches.forEach(item => sameSportCounts.set(item.record.sport,(sameSportCounts.get(item.record.sport)||0)+1));
  list.innerHTML = matches.map(({record,score}) => {
    const row = translationIndex.get(normalizePlayerFinderName(record.name));
    const hindi = row?.hindi_text || directoryTextTranslations.get("hi::"+normalizeDirectoryText(record.name)) || "";
    const english = row?.english_text || directoryTextTranslations.get("en::"+normalizeDirectoryText(record.name)) || "";
    const alternatives = [];
    if (hindi && normalizePlayerFinderName(hindi)!==normalizePlayerFinderName(record.name)) {
      alternatives.push('<span><strong>'+escapeHtml(t("adminPlayerFinderHindi"))+':</strong> '+escapeHtml(hindi)+'</span>');
    }
    if (english && normalizePlayerFinderName(english)!==normalizePlayerFinderName(record.name)) {
      alternatives.push('<span><strong>'+escapeHtml(t("adminPlayerFinderEnglish"))+':</strong> '+escapeHtml(english)+'</span>');
    }
    const sameSportFlag = (sameSportCounts.get(record.sport)||0) > 1
      ? '<span class="admin-player-finder-same-sport">'+escapeHtml(t("adminPlayerFinderSameSport"))+'</span>'
      : '';
    const roleLabel = record.role==="captain" ? t("adminPlayerFinderCaptain") : t("adminPlayerFinderPlayer");
    const detailParts = [];
    if (record.father_name) detailParts.push('<span><strong>'+escapeHtml(t("adminPlayerFinderFather"))+':</strong> '+escapeHtml(directoryText(record.father_name))+'</span>');
    if (record.village) detailParts.push('<span><strong>'+escapeHtml(t("adminPlayerFinderVillage"))+':</strong> '+escapeHtml(directoryText(record.village))+'</span>');
    if (record.mobile) detailParts.push('<span><strong>'+escapeHtml(t("adminPlayerFinderMobile"))+':</strong> '+escapeHtml(record.mobile)+'</span>');
    return '<article class="admin-player-finder-card">' +
      '<div class="admin-player-finder-card-main"><div class="admin-player-finder-card-title"><strong>'+escapeHtml(directoryText(record.name))+'</strong>' +
      '<span class="entry-sport-tag">'+escapeHtml(displaySport(record.sport))+'</span>' +
      '<span class="admin-player-finder-role">'+escapeHtml(roleLabel)+'</span>'+sameSportFlag+'</div>' +
      '<small>'+escapeHtml(getPlayerFinderMatchLabel(score))+' • '+escapeHtml(displayStatus(record.status))+'</small>' +
      '<p><strong>'+escapeHtml(t("adminPlayerFinderTeam"))+':</strong> '+escapeHtml(directoryText(record.team_name))+'</p>' +
      '<div class="admin-player-finder-details">'+detailParts.join("")+'</div>' +
      (alternatives.length ? '<div class="admin-player-finder-alternatives">'+alternatives.join("")+'</div>' : '') +
      '</div></article>';
  }).join("");
}

async function findAdminPlayerNameMatches(event) {
  event.preventDefault();
  if (!isAdmin || !supabaseClient) return;
  const query = ($("#adminPlayerFinderSearch")?.value || "").trim();
  const sportFilter = $("#adminPlayerFinderSport")?.value || "";
  if (Array.from(query).length < 2) {
    $("#adminPlayerFinderMessage").textContent = t("adminPlayerFinderTooShort");
    return;
  }
  const button = $("#adminPlayerFinderSubmit");
  setBusy(button,true,t("adminPlayerFinderSearching"));
  $("#adminPlayerFinderMessage").textContent = t("adminPlayerFinderSearching");
  $("#adminPlayerFinderMessage").classList.remove("error");
  const queryVariants = [query];
  let crossLanguageUnavailable = false;
  try {
    const hasHindi = /[\u0900-\u097F]/u.test(query);
    const hasLatin = /[A-Za-z]/u.test(query);
    const targets = hasHindi && hasLatin ? ["hi","en"] : [hasHindi ? "en" : "hi"];
    for (const targetLanguage of targets) {
      const {data,error} = await supabaseClient.functions.invoke("ppl-transliterate",{
        body:{texts:[query],target_language:targetLanguage,conversion_mode:"transliterate"}
      });
      if (error) throw error;
      const converted = data?.translations?.find(item=>item?.source_text===query)?.translated_text;
      if (converted && converted.trim()) {
        queryVariants.push(converted);
        directoryTextTranslations.set(targetLanguage+"::"+normalizeDirectoryText(query),converted);
      }
    }
  } catch (error) {
    crossLanguageUnavailable = true;
    console.warn("PPL player-name finder transliteration:",error);
  }

  try {
    const records = getAdminPlayerFinderRecords().filter(record=>!sportFilter||record.sport===sportFilter);
    if (!records.length) {
      $("#adminPlayerFinderResults").innerHTML = '<p class="muted">'+escapeHtml(t("adminPlayerFinderNoRecords"))+'</p>';
      $("#adminPlayerFinderMessage").textContent = t("adminPlayerFinderNoRecords");
      return;
    }
    const translationIndex = buildPlayerFinderTranslationIndex();
    queryVariants.push(...getPlayerFinderNameVariants(query,translationIndex));
    const uniqueQueryVariants = [...new Set(queryVariants.map(item=>String(item||"").trim()).filter(Boolean))];
    const matches = records.map(record => ({
      record,
      score:scorePlayerFinderMatch(uniqueQueryVariants,getPlayerFinderNameVariants(record.name,translationIndex))
    })).filter(item=>item.score>=82);
    matches.sort((a,b)=>
      b.score-a.score ||
      String(a.record.name||"").localeCompare(String(b.record.name||"")) ||
      String(a.record.team_name||"").localeCompare(String(b.record.team_name||""))
    );
    renderAdminPlayerFinderResults(matches,translationIndex);
    const countMessage = t("adminPlayerFinderResultsCount",{count:matches.length});
    $("#adminPlayerFinderMessage").textContent = (matches.length ? countMessage : t("adminPlayerFinderNoMatches")) +
      (crossLanguageUnavailable ? " " + t("adminPlayerFinderCrossLanguageUnavailable") : "");
  } catch (error) {
    $("#adminPlayerFinderMessage").textContent = error?.message || t("loadFailed");
    $("#adminPlayerFinderMessage").classList.add("error");
  } finally {
    setBusy(button,false);
  }
}

function clearAdminPlayerNameFinder() {
  $("#adminPlayerFinderForm").reset();
  $("#adminPlayerFinderMessage").textContent = "";
  $("#adminPlayerFinderMessage").classList.remove("error");
  $("#adminPlayerFinderResults").innerHTML = '<p class="muted">'+escapeHtml(t("adminPlayerFinderReady"))+'</p>';
}


function playerIdentityVariantsMatch(leftVariants, rightVariants) {
  if (!leftVariants?.length || !rightVariants?.length) return false;
  const right = new Set(rightVariants);
  return leftVariants.some(value => right.has(value));
}

function playerIdentityVariantsSimilarity(leftVariants, rightVariants) {
  let best = 0;
  for (const left of leftVariants || []) {
    for (const right of rightVariants || []) {
      best = Math.max(best, playerFinderSimilarity(left, right));
      if (best >= 0.99) return best;
    }
  }
  return best;
}

function getPlayerIdentityTokenVariants(value, translationIndex, firstOnly = false) {
  const honorifics = new Set([
    "ji","jii","shri","sri","shree","late","smt","mr","mrs","ms",
    "जी","श्री","श्रीमान","श्रीमती","स्वर्गीय","लेट"
  ]);
  // Common blank markers entered as text must not become identity evidence.
  // "नील" occurs in this dataset as the equivalent of "nil" for missing values.
  const placeholders = new Set([
    "nil","nill","neel","na","n a","n/a","none","unknown",
    "not available","not provided","-","0",
    "नील","नहीं","उपलब्ध नहीं"
  ]);
  return getPlayerFinderNameVariants(value,translationIndex)
    .map(item => {
      const allTokens = normalizePlayerFinderName(item).split(" ").filter(token =>
        token && !honorifics.has(token)
      );
      const wholeValue = allTokens.join(" ");
      if (!wholeValue || placeholders.has(wholeValue)) return [];
      return firstOnly ? allTokens.slice(0,1) : allTokens;
    })
    .map(tokens => tokens.join(" "))
    .filter(Boolean);
}

function prepareAdminDuplicateRecord(record, translationIndex) {
  return {
    ...record,
    _nameVariants:getPlayerFinderNameVariants(record.name,translationIndex).map(normalizePlayerFinderName).filter(Boolean),
    _fatherVariants:getPlayerFinderNameVariants(record.father_name,translationIndex).map(normalizePlayerFinderName).filter(Boolean),
    _givenNameVariants:getPlayerIdentityTokenVariants(record.name,translationIndex,true),
    _fatherCoreVariants:getPlayerIdentityTokenVariants(record.father_name,translationIndex,false),
    _villageVariants:getPlayerFinderNameVariants(record.village,translationIndex).map(normalizePlayerFinderName).filter(Boolean),
    _villageIdentityVariants:getPlayerIdentityTokenVariants(record.village,translationIndex,false),
    _mobile:record.mobile && isValidPlayerMobile(record.mobile) ? canonicalMobile(record.mobile) : ""
  };
}

function compareAdminDuplicateRecords(left, right) {
  if (!left.sport || left.sport !== right.sport) return null;

  const sameName = playerIdentityVariantsMatch(left._nameVariants,right._nameVariants);
  const sameFather = playerIdentityVariantsMatch(left._fatherVariants,right._fatherVariants);
  const sameVillage = playerIdentityVariantsMatch(left._villageVariants,right._villageVariants);
  const sameMobile = Boolean(left._mobile && right._mobile && left._mobile === right._mobile);
  const sameGivenName = playerIdentityVariantsMatch(left._givenNameVariants,right._givenNameVariants);
  const sameFatherCore = playerIdentityVariantsMatch(left._fatherCoreVariants,right._fatherCoreVariants);
  const sameVillageIdentity = playerIdentityVariantsMatch(left._villageIdentityVariants,right._villageIdentityVariants);
  const sameGivenNameAndFather = sameGivenName && sameFatherCore;
  const sameGivenNameAndVillage = sameGivenName && sameVillageIdentity;
  // Independent duplicate signals: same valid mobile; same/similar name + father;
  // or, at low priority, same father + village only when the player names are
  // clearly different. Similar or matching names are handled by the stronger
  // name-based checks below.
  const sameFatherAndVillageOnly = sameFatherCore && sameVillageIdentity;
  const nameSimilarity = sameName ? 1 : ((sameFather || sameFatherCore || sameVillage) ? playerIdentityVariantsSimilarity(left._nameVariants,right._nameVariants) : 0);
  const namesClearlyDifferent = !sameName && nameSimilarity <= 0.55;
  const reasons = [];

  if (sameMobile) reasons.push(sameName ? "adminDuplicateReasonNameMobile" : "adminDuplicateReasonMobile");

  if (sameName && sameFather && sameVillage) {
    reasons.push("adminDuplicateReasonNameFatherVillage");
  } else if (sameName && sameFather) {
    reasons.push("adminDuplicateReasonNameFather");
  } else if (sameName && sameVillage) {
    reasons.push("adminDuplicateReasonNameVillage");
  }

  // Surname differences and optional honorifics must not hide an otherwise
  // strong identity match: same given name + same father-name core.
  if (sameGivenNameAndFather && !(sameName && sameFather)) {
    reasons.push("adminDuplicateReasonGivenNameFather");
  }

  // Catch likely cross-team repeats such as Pranjal in Lakadwas A and
  // Pranjal in Lakadwas B even when surname or father details differ.
  // This remains a review-only signal, not an automatic duplicate decision.
  if (sameGivenNameAndVillage && !sameName && !sameGivenNameAndFather) {
    reasons.push("adminDuplicateReasonGivenVillage");
  }

  if (sameFatherAndVillageOnly && namesClearlyDifferent) {
    reasons.push("adminDuplicateReasonFatherVillageOnly");
  }

  if (!sameName && nameSimilarity >= 0.87 && sameFather && sameVillage) {
    reasons.push("adminDuplicateReasonSimilarFatherVillage");
  } else if (!sameName && nameSimilarity >= 0.90 && sameFather) {
    reasons.push("adminDuplicateReasonSimilarFather");
  } else if (!sameName && nameSimilarity >= 0.90 && sameVillage) {
    reasons.push("adminDuplicateReasonSimilarVillage");
  }

  if (!reasons.length) return null;

  let priority = 1;
  let levelKey = "adminDuplicateLevelMedium";
  if (
    (sameName && sameFather && sameVillage) ||
    (sameGivenNameAndFather && sameVillage) ||
    (sameName && sameMobile)
  ) {
    priority = 3;
    levelKey = "adminDuplicateLevelVeryHigh";
  } else if (
    (sameName && sameFather) ||
    sameGivenNameAndFather ||
    sameMobile ||
    (!sameName && nameSimilarity >= 0.87 && sameFather && sameVillage)
  ) {
    priority = 2;
    levelKey = "adminDuplicateLevelHigh";
  }

  return {
    left,
    right,
    reasons,
    priority,
    levelKey,
    sameTeam:Boolean(left.team_id && right.team_id && left.team_id === right.team_id),
    nameSimilarity
  };
}

function getAdminDuplicatePairIdentity(match) {
  const recordKeys = [String(match.left.id),String(match.right.id)].sort();
  return {
    pair_key:recordKeys[0] + "|" + recordKeys[1],
    left_record_key:recordKeys[0],
    right_record_key:recordKeys[1]
  };
}

function duplicateMeetingLabel(key) {
  const labels = {
    confirmed: { en:"Confirmed Duplicate", hi:"डुप्लीकेट की पुष्टि" },
    confirmedSaved: { en:"Confirmed Duplicate decision saved.", hi:"डुप्लीकेट की पुष्टि का निर्णय सेव हो गया।" },
    pending: { en:"Pending Verification", hi:"सत्यापन लंबित" },
    notDuplicate: { en:"Not Duplicate", hi:"डुप्लीकेट नहीं" },
    conflict: { en:"Conflicting Decisions", hi:"निर्णयों में अंतर" },
    caseLabel: { en:"Case", hi:"प्रकरण" },
    fullScan: { en:"Full Player Scan", hi:"सभी खिलाड़ियों की जाँच" },
    registrationAlert: { en:"Registration Duplicate Alert", hi:"रजिस्ट्रेशन डुप्लीकेट अलर्ट" },
    player: { en:"Player", hi:"खिलाड़ी" },
    captain: { en:"Captain", hi:"कप्तान" },
    team: { en:"Team", hi:"टीम" },
    teamCaptain: { en:"Team Captain", hi:"टीम कप्तान" },
    father: { en:"Father's Name", hi:"पिता का नाम" },
    village: { en:"Village", hi:"गाँव" },
    mobile: { en:"Mobile", hi:"मोबाइल" },
    teamStatus: { en:"Team Status", hi:"टीम की स्थिति" },
    sourceDecision: { en:"Existing portal decisions", hi:"पोर्टल पर दर्ज निर्णय" },
    evidence: { en:"Match evidence", hi:"मिलान का आधार" },
    committeeDecision: { en:"Committee decision", hi:"कमेटी का निर्णय" },
    validEntry: { en:"Valid team / registration", hi:"मान्य टीम / रजिस्ट्रेशन" },
    remarks: { en:"Remarks", hi:"टिप्पणी" },
    noAction: { en:"Previously cleared — no duplicate action pending.", hi:"पहले ही डुप्लीकेट नहीं माना गया — आगे कोई कार्रवाई लंबित नहीं।" },
    noCases: { en:"No duplicate cases were found in this sport.", hi:"इस खेल में कोई डुप्लीकेट मामला नहीं मिला।" },
    title: { en:"PPL 2026 — Duplicate Player Verification Register", hi:"PPL 2026 — डुप्लीकेट खिलाड़ी सत्यापन रजिस्टर" },
    intro: { en:"Sport-wise consolidated list from registration alerts and the full player scan. The same player pair is shown once, with every source decision retained.", hi:"रजिस्ट्रेशन अलर्ट और सभी खिलाड़ियों की जाँच से तैयार खेल-वार संयुक्त सूची। एक ही खिलाड़ी जोड़ी को एक बार दिखाया गया है और सभी स्रोतों के निर्णय साथ रखे गए हैं।" },
    note: { en:"A portal decision is a review status, not an automatic player removal or team rejection. The committee should verify identity and record its final decision below.", hi:"पोर्टल पर दर्ज स्थिति केवल जाँच का रिकॉर्ड है; इससे खिलाड़ी अपने-आप हटता या टीम रिजेक्ट नहीं होती। कमेटी पहचान की पुष्टि करके नीचे अंतिम निर्णय दर्ज करे।" },
    generated: { en:"Generated", hi:"तैयार किया गया" },
    emptyPrompt: { en:"Build the register to see the consolidated duplicate cases by sport.", hi:"खेल-वार संयुक्त डुप्लीकेट सूची देखने के लिए मीटिंग रजिस्टर तैयार करें।" },
    sources: { en:"Source", hi:"स्रोत" },
    people: { en:"Entries linked to this case", hi:"इस मामले से जुड़ी एंट्री" },
    buildFailed: { en:"The meeting register could not be generated.", hi:"मीटिंग रजिस्टर तैयार नहीं हो सका।" },
    generatedMessage: { en:"Meeting register updated. Review each sport section, then print or save as PDF.", hi:"मीटिंग रजिस्टर अपडेट हो गया है। प्रत्येक खेल का सेक्शन देखें, फिर प्रिंट करें या PDF के रूप में सेव करें।" },
    scanReady: { en:"Preparing the full scan and registration-alert records…", hi:"सभी खिलाड़ियों की जाँच और रजिस्ट्रेशन अलर्ट लोड किए जा रहे हैं…" },
    build: { en:"Build / Refresh Meeting Register", hi:"मीटिंग रजिस्टर तैयार / रिफ्रेश करें" },
    print: { en:"Print / Save as PDF", hi:"प्रिंट / PDF सेव करें" },
    noConfirmedForPdf: { en:"No cases are currently marked Confirmed Duplicate, so the PDF is unavailable.", hi:"अभी कोई मामला डुप्लीकेट के रूप में Confirm नहीं है, इसलिए PDF उपलब्ध नहीं है।" },
    confirmedGroup: { en:"Confirmed Duplicate", hi:"डुप्लीकेट की पुष्टि" },
    pendingGroup: { en:"Pending Verification", hi:"सत्यापन लंबित" },
    conflictGroup: { en:"Conflicting Decisions — Committee Review", hi:"अलग-अलग निर्णय — कमेटी की जाँच" },
    notDuplicateGroup: { en:"Previously Marked Not Duplicate", hi:"पहले डुप्लीकेट नहीं माने गए" }
  };
  const item = labels[key];
  return item ? item[currentLanguage === "hi" ? "hi" : "en"] : key;
}

function applyDuplicateMeetingInterfaceLanguage() {
  const title = $("#adminDuplicateMeetingTitle");
  const intro = $("#adminDuplicateMeetingIntro");
  const buildButton = $("#adminDuplicateMeetingBuild");
  const printButton = $("#adminDuplicateMeetingPrint");
  const report = $("#adminDuplicateMeetingReport");
  if (title) title.textContent = duplicateMeetingLabel("title");
  if (intro) intro.textContent = duplicateMeetingLabel("intro");
  if (buildButton) buildButton.textContent = duplicateMeetingLabel("build");
  if (printButton) printButton.textContent = duplicateMeetingLabel("print");
  if (report && !adminDuplicateMeetingRegister) {
    report.innerHTML = '<p class="muted">' + escapeHtml(duplicateMeetingLabel("emptyPrompt")) + '</p>';
  }
}

function renderAdminDuplicateScanResults(matches, recordCount) {
  const list = $("#adminDuplicateScanResults");
  if (!list) return;
  adminDuplicateScanMatches = matches;
  adminDuplicateScanRecordCount = recordCount;

  const confirmed = matches.filter(match => match.resolution === "Confirmed Duplicate");
  const pending = matches.filter(match => !["Confirmed Duplicate","Not Duplicate"].includes(match.resolution));
  const notDuplicate = matches.filter(match => match.resolution === "Not Duplicate");
  const renderRecord = record => {
    const role = record.role === "captain" ? t("adminPlayerFinderCaptain") : t("adminPlayerFinderPlayer");
    const facts = [
      [t("adminPlayerFinderTeam"),directoryText(record.team_name)],
      [t("adminPlayerFinderFather"),directoryText(record.father_name)],
      [t("adminPlayerFinderVillage"),directoryText(record.village)],
      [t("adminPlayerFinderMobile"),record.mobile],
      [t("adminDuplicateStatusLabel"),displayStatus(record.status)]
    ].filter(item => String(item[1] || "").trim());

    return '<div class="admin-duplicate-player-card">' +
      '<div class="admin-duplicate-player-name"><strong>' + escapeHtml(directoryText(record.name || "—")) + '</strong>' +
      '<span class="admin-player-finder-role">' + escapeHtml(role) + '</span></div>' +
      '<div class="admin-duplicate-player-facts">' + facts.map(item =>
        '<span><b>' + escapeHtml(item[0]) + ':</b> ' + escapeHtml(item[1]) + '</span>'
      ).join("") + '</div></div>';
  };

  const renderPair = (match,index) => {
    let action = "";
    if (match.resolution === "Confirmed Duplicate") {
      action = '<span class="admin-duplicate-confirmed-pill">' + escapeHtml(duplicateMeetingLabel("confirmed")) + '</span>' +
        '<button type="button" class="small outline" data-admin-duplicate-review data-review-resolution="Pending" data-review-index="' + index + '">' + escapeHtml(t("adminDuplicateReopenButton")) + '</button>';
    } else if (match.resolution === "Not Duplicate") {
      action = '<span class="admin-duplicate-reviewed-pill">' + escapeHtml(duplicateMeetingLabel("notDuplicate")) + '</span>' +
        '<button type="button" class="small outline" data-admin-duplicate-review data-review-resolution="Pending" data-review-index="' + index + '">' + escapeHtml(t("adminDuplicateReopenButton")) + '</button>';
    } else {
      action = '<button type="button" class="small primary" data-admin-duplicate-review data-review-resolution="Confirmed Duplicate" data-review-index="' + index + '">' + escapeHtml(t("confirmDuplicate")) + '</button> ' +
        '<button type="button" class="small outline" data-admin-duplicate-review data-review-resolution="Not Duplicate" data-review-index="' + index + '">' + escapeHtml(t("markDifferent")) + '</button>';
    }

    return '<article class="admin-duplicate-pair-card">' +
      '<div class="admin-duplicate-pair-head">' +
        '<span class="admin-duplicate-level level-' + match.priority + '">' + escapeHtml(t(match.levelKey)) + '</span>' +
        '<span class="entry-sport-tag">' + escapeHtml(displaySport(match.left.sport)) + '</span>' +
        (match.sameTeam ? '<span class="admin-player-finder-same-sport">' + escapeHtml(t("adminDuplicateSameTeam")) + '</span>' : '') +
        '<span class="admin-duplicate-pair-number">#' + (index + 1) + '</span>' +
      '</div>' +
      '<div class="admin-duplicate-reasons">' + match.reasons.map(reason =>
        '<span>' + escapeHtml(t(reason)) + '</span>'
      ).join("") + '</div>' +
      '<div class="admin-duplicate-pair-grid">' +
        renderRecord(match.left) +
        '<div class="admin-duplicate-pair-separator" aria-hidden="true">↔</div>' +
        renderRecord(match.right) +
      '</div>' +
      '<div class="admin-duplicate-pair-actions">' + action + '</div>' +
    '</article>';
  };

  const renderGroup = (items,title,open) => {
    if (!items.length) return "";
    const cards = items.slice(0,400).map(match => renderPair(match,matches.indexOf(match))).join("");
    return '<section class="admin-duplicate-result-group"><h4>' + escapeHtml(title) + ' (' + items.length + ')</h4>' + cards + '</section>';
  };

  const markup = [
    renderGroup(confirmed,duplicateMeetingLabel("confirmedGroup"),true),
    renderGroup(pending,duplicateMeetingLabel("pendingGroup"),true),
    renderGroup(notDuplicate,duplicateMeetingLabel("notDuplicateGroup"),true)
  ].join("");
  list.innerHTML = markup || '<p class="muted">' + escapeHtml(t("adminDuplicateScanNoMatches")) + '</p>';

  const shown = Math.min(confirmed.length,400) + Math.min(pending.length,400) + Math.min(notDuplicate.length,400);
  const message = t("adminDuplicateScanResultsCount",{
    count:matches.length,
    records:recordCount,
    open:pending.length,
    reviewed:confirmed.length + notDuplicate.length,
    shown
  });
  $("#adminDuplicateScanMessage").textContent = message + " " + t("adminDuplicateScanTranslationNote");
}

async function saveAdminDuplicatePairReview(button) {
  if (!isAdmin || !supabaseClient) return;
  const index = Number(button?.dataset.reviewIndex);
  const match = Number.isInteger(index) ? adminDuplicateScanMatches[index] : null;
  const resolution = button?.dataset.reviewResolution;
  if (!match || !["Confirmed Duplicate","Not Duplicate","Pending"].includes(resolution)) return;

  const userId = currentSession?.user?.id;
  if (!userId) {
    $("#adminDuplicateScanMessage").textContent = t("loadFailed");
    $("#adminDuplicateScanMessage").classList.add("error");
    return;
  }

  const identity = getAdminDuplicatePairIdentity(match);
  setBusy(button,true);
  try {
    const {error} = await supabaseClient
      .from("ppl_duplicate_scan_reviews")
      .upsert({
        ...identity,
        sport:match.left.sport,
        resolution,
        reviewed_by:userId,
        reviewed_at:new Date().toISOString()
      },{onConflict:"pair_key"});
    if (error) throw error;

    match.resolution = resolution;
    invalidateAdminDuplicateMeetingRegister();
    renderAdminDuplicateScanResults(adminDuplicateScanMatches,adminDuplicateScanRecordCount);
    const savedMessage = resolution === "Pending"
      ? t("adminDuplicateReviewReopened")
      : resolution === "Confirmed Duplicate"
        ? duplicateMeetingLabel("confirmedSaved")
        : t("adminDuplicateReviewSaved");
    $("#adminDuplicateScanMessage").textContent += " " + savedMessage;
  } catch (error) {
    $("#adminDuplicateScanMessage").textContent = error?.message || t("loadFailed");
    $("#adminDuplicateScanMessage").classList.add("error");
    setBusy(button,false);
  }
}

async function scanAdminDuplicatePlayers(options = {}) {
  if (!isAdmin || !supabaseClient) return null;
  const button = $("#adminDuplicateScanButton");
  setBusy(button,true,t("adminDuplicateScanRunning"));
  $("#adminDuplicateScanMessage").textContent = t("adminDuplicateScanRunning");
  $("#adminDuplicateScanMessage").classList.remove("error");
  $("#adminDuplicateScanResults").innerHTML = "";
  adminDuplicateScanMatches = [];
  adminDuplicateScanRecordCount = 0;

  try {
    const translationsLoaded = await loadAdminTranslations();
    if (!translationsLoaded) throw new Error(t("adminTranslationsLoadFailed"));

    const sportFilter = options.allSports ? "" : ($("#adminDuplicateScanSport")?.value || "");
    const records = getAdminPlayerFinderRecords().filter(record =>
      (!sportFilter || record.sport === sportFilter)
    );

    if (records.length < 2 && !options.includePersistedConfirmed) {
      renderAdminDuplicateScanResults([],records.length);
      $("#adminDuplicateScanMessage").textContent = t("adminDuplicateScanNoRecords");
      return [];
    }

    const translationIndex = buildPlayerFinderTranslationIndex();
    const prepared = records.map(record => prepareAdminDuplicateRecord(record,translationIndex));
    const bySport = new Map();
    prepared.forEach(record => {
      if (!bySport.has(record.sport)) bySport.set(record.sport,[]);
      bySport.get(record.sport).push(record);
    });

    const matches = [];
    bySport.forEach(group => {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const match = compareAdminDuplicateRecords(group[i],group[j]);
          if (match) matches.push(match);
        }
      }
    });

    matches.sort((a,b) =>
      b.priority-a.priority ||
      b.nameSimilarity-a.nameSimilarity ||
      String(a.left.sport).localeCompare(String(b.left.sport)) ||
      String(a.left.name).localeCompare(String(b.left.name))
    );

    const reviewRows = [];
    const reviewPageSize = 1000;
    for (let offset = 0; ; offset += reviewPageSize) {
      const {data:page,error:reviewError} = await supabaseClient
        .from("ppl_duplicate_scan_reviews")
        .select("pair_key,sport,resolution")
        .order("pair_key",{ascending:true})
        .range(offset,offset + reviewPageSize - 1);
      if (reviewError) throw reviewError;
      const rows = Array.isArray(page) ? page : [];
      reviewRows.push(...rows);
      if (rows.length < reviewPageSize) break;
    }
    const reviewsByPair = new Map(reviewRows.map(row => [row.pair_key,row.resolution]));
    matches.forEach(match => {
      const identity = getAdminDuplicatePairIdentity(match);
      match.resolution = reviewsByPair.get(identity.pair_key) || "Pending";
    });

    // A saved Confirmed Duplicate decision remains authoritative for the meeting
    // register even when later edits make that pair fall below today's fuzzy-match
    // threshold. Rehydrate those exact persisted pairs from current organiser data.
    if (options.includePersistedConfirmed) {
      const persistedRecords = getAdminPlayerFinderRecords({includeRejected:true});
      const persistedById = new Map(persistedRecords.map(record => [record.id,record]));
      const existingPairKeys = new Set(matches.map(match => getAdminDuplicatePairIdentity(match).pair_key));
      reviewRows
        .filter(row => row.resolution === "Confirmed Duplicate" && (!sportFilter || row.sport === sportFilter))
        .forEach(row => {
          const [leftKey,rightKey] = String(row.pair_key || "").split("|");
          if (!leftKey || !rightKey || existingPairKeys.has(row.pair_key)) return;
          const left = persistedById.get(leftKey);
          const right = persistedById.get(rightKey);
          if (!left || !right || left.sport !== row.sport || right.sport !== row.sport) return;
          matches.push({
            left,
            right,
            reasons:["adminDuplicatePreviouslyConfirmed"],
            priority:3,
            levelKey:"adminDuplicateLevelVeryHigh",
            sameTeam:Boolean(left.team_id && right.team_id && left.team_id === right.team_id),
            nameSimilarity:1,
            resolution:"Confirmed Duplicate",
            persistedConfirmed:true
          });
          existingPairKeys.add(row.pair_key);
        });
      matches.sort((a,b) =>
        b.priority-a.priority ||
        b.nameSimilarity-a.nameSimilarity ||
        String(a.left.sport).localeCompare(String(b.left.sport)) ||
        String(a.left.name).localeCompare(String(b.left.name))
      );
    }

    const displayRecords = matches.flatMap(match => [match.left,match.right]).filter(Boolean);
    const displayLanguage = currentLanguage;
    await ensureDirectoryValuesInLanguage(duplicateRecordDisplayValues(displayRecords),displayLanguage);
    if (displayLanguage !== currentLanguage) {
      throw new Error("The selected language changed while the scan was running. Please scan again.");
    }
    renderAdminDuplicateScanResults(matches,records.length);
    if (!matches.length) {
      $("#adminDuplicateScanMessage").textContent = t("adminDuplicateScanNoMatches") + " " + t("adminDuplicateScanTranslationNote");
    }
    return matches;
  } catch (error) {
    $("#adminDuplicateScanMessage").textContent = error?.message || t("loadFailed");
    $("#adminDuplicateScanMessage").classList.add("error");
    return null;
  } finally {
    setBusy(button,false);
  }
}

function invalidateAdminDuplicateMeetingRegister() {
  adminDuplicateMeetingRegister = null;
  const report = $("#adminDuplicateMeetingReport");
  const printButton = $("#adminDuplicateMeetingPrint");
  if (printButton) printButton.disabled = true;
  if (report) {
    report.innerHTML = '<p class="muted">' + escapeHtml(currentLanguage === "hi"
      ? "निर्णय बदल गए हैं। मीटिंग रजिस्टर दोबारा तैयार करें।"
      : "Review decisions changed. Rebuild the meeting register before printing.") + '</p>';
  }
}

function buildDuplicateMeetingCases(scanMatches, registrationRows) {
  const teamsById = new Map(adminDirectoryTeams.map(team => [String(team.id),team]));
  const pairMap = new Map();

  const enrichRecord = record => {
    const team = teamsById.get(String(record.team_id || "")) || {};
    return {
      id:String(record.id || ""),
      role:record.role || "player",
      name:record.name || "",
      father_name:record.father_name || "",
      village:record.village || "",
      mobile:record.mobile || "",
      team_id:String(record.team_id || ""),
      team_name:record.team_name || team.team_name || "",
      sport:record.sport || team.sport || "",
      status:record.status || team.status || "",
      captain_name:record.captain_name || team.captain_name || ""
    };
  };

  const addPair = (sport,leftRecord,rightRecord,source,resolution,evidence,flagId) => {
    if (!sport || !leftRecord?.id) return;
    const left = enrichRecord(leftRecord);
    const right = rightRecord?.id ? enrichRecord(rightRecord) : null;
    const recordIds = [left.id];
    if (right && right.id !== left.id) recordIds.push(right.id);
    recordIds.sort();
    const identity = recordIds.length > 1
      ? recordIds.join("|")
      : "single:" + recordIds[0] + ":" + String(flagId || source);
    const key = String(sport) + "::" + identity;
    let pair = pairMap.get(key);
    if (!pair) {
      pair = { sport, records:new Map(), recordIds, sources:[] };
      pairMap.set(key,pair);
    }
    pair.records.set(left.id,left);
    if (right) pair.records.set(right.id,right);
    pair.sources.push({
      source,
      resolution:String(resolution || "Pending"),
      evidence:String(evidence || "")
    });
  };

  (Array.isArray(scanMatches) ? scanMatches : []).forEach(match => {
    const evidence = (match.reasons || []).map(reason => t(reason)).join(", ");
    addPair(
      match.left?.sport,
      match.left,
      match.right,
      duplicateMeetingLabel("fullScan"),
      match.resolution || "Pending",
      evidence,
      null
    );
  });

  (Array.isArray(registrationRows) ? registrationRows : []).forEach(row => {
    // A registration-time alert can outlive the matched player because the
    // duplicate_flags FK uses ON DELETE SET NULL. Never report a one-person
    // record as a confirmed duplicate; a confirmed pair needs two live players.
    if (row.resolution === "Confirmed Duplicate" &&
        (!row.submitted_player_id || !row.matched_player_id)) return;

    const submitted = {
      id:"player:" + String(row.submitted_player_id || ""),
      role:"player",
      name:row.submitted_name || "",
      father_name:row.submitted_father_name || "",
      village:row.submitted_village || "",
      mobile:row.submitted_mobile || "",
      team_id:row.submitted_team_id || "",
      team_name:row.submitted_team_name || "",
      sport:row.sport || "",
      status:row.submitted_team_status || ""
    };
    const matched = row.matched_player_id ? {
      id:"player:" + String(row.matched_player_id),
      role:"player",
      name:row.matched_name || "",
      father_name:row.matched_father_name || "",
      village:row.matched_village || "",
      mobile:row.matched_mobile || "",
      team_id:row.matched_team_id || "",
      team_name:row.matched_team_name || "",
      sport:row.sport || "",
      status:row.matched_team_status || ""
    } : null;
    const resolution = row.resolution === "Cleared" ? "Not Duplicate" : row.resolution;
    addPair(
      row.sport,
      submitted,
      matched,
      duplicateMeetingLabel("registrationAlert"),
      resolution || "Pending",
      displayDuplicateReason(row.reason || ""),
      row.flag_id
    );
  });

  const parent = new Map();
  const ensure = key => { if (!parent.has(key)) parent.set(key,key); };
  const find = key => {
    ensure(key);
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root);
    let current = key;
    while (parent.get(current) !== root) {
      const next = parent.get(current);
      parent.set(current,root);
      current = next;
    }
    return root;
  };
  const union = (left,right) => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent.set(b,a);
  };
  pairMap.forEach(pair => {
    const nodes = pair.recordIds.map(id => pair.sport + "::" + id);
    nodes.forEach(ensure);
    for (let index=1; index<nodes.length; index++) union(nodes[0],nodes[index]);
  });

  const clustersByKey = new Map();
  pairMap.forEach(pair => {
    const first = pair.recordIds[0];
    const root = find(pair.sport + "::" + first);
    let cluster = clustersByKey.get(root);
    if (!cluster) {
      cluster = { sport:pair.sport, records:new Map(), pairs:[] };
      clustersByKey.set(root,cluster);
    }
    pair.records.forEach((record,id) => cluster.records.set(id,record));
    cluster.pairs.push(pair);
  });

  const priority = { "Confirmed Duplicate":0, "Conflicting Decisions":1, "Pending Verification":2, "Not Duplicate":3 };
  const cases = [...clustersByKey.values()].map(cluster => {
    const resolutions = cluster.pairs.flatMap(pair => pair.sources.map(item => item.resolution));
    const confirmedPairs = cluster.pairs.filter(pair =>
      pair.sources.some(item => item.resolution === "Confirmed Duplicate")
    );
    const confirmedPairDetails = confirmedPairs.map(pair => ({
      records:[...pair.records.values()],
      sources:pair.sources.filter(item => item.resolution === "Confirmed Duplicate").map(item => item.source),
      evidence:pair.sources.filter(item => item.resolution === "Confirmed Duplicate").map(item => item.evidence).filter(Boolean)
    }));
    const confirmedRecords = new Map();
    const confirmedSources = [];
    const confirmedEvidence = [];
    confirmedPairs.forEach(pair => {
      pair.records.forEach((record,id) => confirmedRecords.set(id,record));
      pair.sources.filter(item => item.resolution === "Confirmed Duplicate").forEach(item => {
        const detail = item.source + ": " + duplicateMeetingLabel("confirmed");
        if (!confirmedSources.includes(detail)) confirmedSources.push(detail);
        if (item.evidence && !confirmedEvidence.includes(item.evidence)) confirmedEvidence.push(item.evidence);
      });
    });
    const hasDuplicate = resolutions.includes("Confirmed Duplicate");
    const hasNotDuplicate = resolutions.some(value => ["Not Duplicate","Cleared"].includes(value));
    const hasPending = resolutions.includes("Pending");
    let status = "Pending Verification";
    if (hasDuplicate && hasNotDuplicate) status = "Conflicting Decisions";
    else if (hasDuplicate) status = "Confirmed Duplicate";
    else if (hasPending) status = "Pending Verification";
    else if (resolutions.length) status = "Not Duplicate";
    const sources = [];
    const evidence = [];
    cluster.pairs.forEach(pair => pair.sources.forEach(item => {
      const decision = item.resolution === "Cleared" || item.resolution === "Not Duplicate"
        ? duplicateMeetingLabel("notDuplicate")
        : item.resolution === "Confirmed Duplicate"
          ? duplicateMeetingLabel("confirmed")
          : duplicateMeetingLabel("pending");
      const detail = item.source + ": " + decision;
      if (!sources.includes(detail)) sources.push(detail);
      if (item.evidence && !evidence.includes(item.evidence)) evidence.push(item.evidence);
    }));
    return {
      sport:cluster.sport,
      status,
      records:[...cluster.records.values()].sort((a,b) =>
        String(a.team_name).localeCompare(String(b.team_name)) ||
        String(a.name).localeCompare(String(b.name))
      ),
      confirmedRecords:[...confirmedRecords.values()].sort((a,b) =>
        String(a.team_name).localeCompare(String(b.team_name)) ||
        String(a.name).localeCompare(String(b.name))
      ),
      confirmedPairs:confirmedPairDetails,
      confirmedSources,
      confirmedEvidence,
      sources,
      evidence,
      pairCount:cluster.pairs.length
    };
  });

  cases.sort((a,b) =>
    priority[a.status]-priority[b.status] ||
    String(a.sport).localeCompare(String(b.sport)) ||
    String(a.records[0]?.name || "").localeCompare(String(b.records[0]?.name || ""))
  );
  return cases;
}

function renderAdminDuplicateMeetingRegister(cases, generatedAt) {
  const report = $("#adminDuplicateMeetingReport");
  const printButton = $("#adminDuplicateMeetingPrint");
  if (!report) return;
  const statusLabel = status => ({
    "Confirmed Duplicate":duplicateMeetingLabel("confirmed"),
    "Pending Verification":duplicateMeetingLabel("pending"),
    "Not Duplicate":duplicateMeetingLabel("notDuplicate"),
    "Conflicting Decisions":duplicateMeetingLabel("conflict")
  })[status] || status;

  const statusClass = status => ({
    "Confirmed Duplicate":"confirmed",
    "Pending Verification":"pending",
    "Not Duplicate":"not-duplicate",
    "Conflicting Decisions":"conflict"
  })[status] || "pending";

  const renderPerson = record =>
    '<article class="duplicate-meeting-person">' +
      '<strong>' + escapeHtml(directoryText(record.name || "—")) + '</strong>' +
      '<span class="duplicate-meeting-role">' + escapeHtml(record.role === "captain" ? duplicateMeetingLabel("captain") : duplicateMeetingLabel("player")) + '</span>' +
      '<div><b>' + escapeHtml(duplicateMeetingLabel("team")) + ':</b> ' + escapeHtml(directoryText(record.team_name || "—")) +
        (record.captain_name ? ' &nbsp; <b>' + escapeHtml(duplicateMeetingLabel("teamCaptain")) + ':</b> ' + escapeHtml(directoryText(record.captain_name)) : '') + '</div>' +
      '<div><b>' + escapeHtml(duplicateMeetingLabel("father")) + ':</b> ' + escapeHtml(directoryText(record.father_name || "—")) +
        ' &nbsp; <b>' + escapeHtml(duplicateMeetingLabel("village")) + ':</b> ' + escapeHtml(directoryText(record.village || "—")) + '</div>' +
      '<div><b>' + escapeHtml(duplicateMeetingLabel("mobile")) + ':</b> ' + escapeHtml(record.mobile || "—") +
        ' &nbsp; <b>' + escapeHtml(duplicateMeetingLabel("teamStatus")) + ':</b> ' + escapeHtml(displayStatus(record.status || "")) + '</div>' +
    '</article>';

  const renderCase = (item,index) => {
    const people = item.records.map(renderPerson).join("");
    const confirmedPeople = (item.confirmedRecords || []).map(renderPerson).join("");
    return '<article class="duplicate-meeting-case">' +
      '<header class="duplicate-meeting-case-head"><strong>' + escapeHtml(duplicateMeetingLabel("caseLabel")) + ' ' + (index + 1) + '</strong>' +
        '<span class="duplicate-meeting-status ' + statusClass(item.status) + '">' + escapeHtml(statusLabel(item.status)) + '</span></header>' +
      '<div class="duplicate-meeting-meta duplicate-meeting-screen-meta"><b>' + escapeHtml(duplicateMeetingLabel("sourceDecision")) + ':</b> ' +
        escapeHtml(item.sources.join(" • ") || "—") + '</div>' +
      (item.evidence.length ? '<div class="duplicate-meeting-meta duplicate-meeting-screen-meta"><b>' + escapeHtml(duplicateMeetingLabel("evidence")) + ':</b> ' + escapeHtml(item.evidence.join(" • ")) + '</div>' : '') +
      (item.status === "Confirmed Duplicate"
        ? '<div class="duplicate-meeting-meta duplicate-meeting-print-confirmed-meta"><b>' + escapeHtml(duplicateMeetingLabel("sourceDecision")) + ':</b> ' + escapeHtml((item.confirmedSources || []).join(" • ")) + '</div>' +
          ((item.confirmedEvidence || []).length ? '<div class="duplicate-meeting-meta duplicate-meeting-print-confirmed-meta"><b>' + escapeHtml(duplicateMeetingLabel("evidence")) + ':</b> ' + escapeHtml(item.confirmedEvidence.join(" • ")) + '</div>' : '')
        : '') +
      '<div class="duplicate-meeting-people duplicate-meeting-screen-people"><div class="duplicate-meeting-section-label">' + escapeHtml(duplicateMeetingLabel("people")) + '</div>' + people + '</div>' +
      (item.status === "Confirmed Duplicate"
        ? '<div class="duplicate-meeting-people duplicate-meeting-print-confirmed-people"><div class="duplicate-meeting-section-label">' + escapeHtml(duplicateMeetingLabel("people")) + '</div>' + confirmedPeople + '</div>'
        : '') +
      (item.status === "Not Duplicate"
        ? '<p class="duplicate-meeting-cleared">' + escapeHtml(duplicateMeetingLabel("noAction")) + '</p>'
        : '<div class="duplicate-meeting-decision-lines">' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("committeeDecision")) + ':</b> ____________________________________</div>' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("validEntry")) + ':</b> ____________________________________</div>' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("remarks")) + ':</b> ________________________________________________</div>' +
          '</div>') +
    '</article>';
  };

  const sports = ["Cricket","Volleyball","Volleyball-Girls","Shooting Ball"];
  const totals = {
    "Confirmed Duplicate":cases.reduce((sum,item) => sum + (item.confirmedPairs || []).length,0),
    "Pending Verification":cases.filter(item => item.status === "Pending Verification").length,
    "Conflicting Decisions":cases.filter(item => item.status === "Conflicting Decisions").length,
    "Not Duplicate":cases.filter(item => item.status === "Not Duplicate").length
  };
  const sportSections = sports.map((sport,sportIndex) => {
    const sportCases = cases.filter(item => item.sport === sport);
    const confirmedSportPairs = sportCases.flatMap(item => item.confirmedPairs || []);
    const groups = [
      ["Confirmed Duplicate",duplicateMeetingLabel("confirmedGroup")],
      ["Conflicting Decisions",duplicateMeetingLabel("conflictGroup")],
      ["Pending Verification",duplicateMeetingLabel("pendingGroup")],
      ["Not Duplicate",duplicateMeetingLabel("notDuplicateGroup")]
    ];
    const content = groups.map(([status,title]) => {
      const groupCases = sportCases.filter(item => item.status === status);
      if (!groupCases.length) return "";
      const groupClass = status === "Confirmed Duplicate" ? "status-group-confirmed" :
        status === "Not Duplicate" ? "status-group-not-duplicate" :
        status === "Conflicting Decisions" ? "status-group-conflict" : "status-group-pending";
      return '<section class="duplicate-meeting-status-group ' + groupClass + '"><h4>' + escapeHtml(title) + ' (' + groupCases.length + ')</h4>' +
        groupCases.map(item => renderCase(item,sportCases.indexOf(item))).join("") + '</section>';
    }).join("");
    return '<section class="duplicate-meeting-sport' + (confirmedSportPairs.length ? ' has-confirmed-duplicates' : '') + '">' +
      '<header class="duplicate-meeting-sport-head"><h2>' + escapeHtml(displaySport(sport)) + '</h2>' +
      '<span class="duplicate-meeting-sport-count-all">' + sportCases.length + ' ' + escapeHtml(currentLanguage === "hi" ? "मामले" : "cases") + '</span>' +
      '<span class="duplicate-meeting-sport-count-confirmed">' + confirmedSportPairs.length + ' ' + escapeHtml(currentLanguage === "hi" ? "पुष्ट डुप्लीकेट" : "confirmed duplicate pairs") + '</span></header>' +
      (content || '<p class="duplicate-meeting-no-cases">' + escapeHtml(duplicateMeetingLabel("noCases")) + '</p>') +
      '</section>';
  }).join("");

  const confirmedPairs = cases.flatMap(item =>
    (item.confirmedPairs || []).map(pair => ({sport:item.sport,...pair}))
  ).sort((a,b) =>
    String(a.sport).localeCompare(String(b.sport)) ||
    String(a.records?.[0]?.team_name || "").localeCompare(String(b.records?.[0]?.team_name || "")) ||
    String(a.records?.[0]?.name || "").localeCompare(String(b.records?.[0]?.name || ""))
  );

  let renderedSportIndex = 0;
  const confirmedPdfSections = sports.map(sport => {
    const pairs = confirmedPairs.filter(pair => pair.sport === sport);
    if (!pairs.length) return "";
    const pageBreak = renderedSportIndex++ > 0 ? " page-break-before" : "";
    return '<section class="duplicate-meeting-pdf-sport' + pageBreak + '">' +
      '<header class="duplicate-meeting-sport-head"><h2>' + escapeHtml(displaySport(sport)) + '</h2>' +
        '<span>' + pairs.length + ' ' + escapeHtml(currentLanguage === "hi" ? "पुष्ट डुप्लीकेट मामले" : "confirmed duplicate cases") + '</span></header>' +
      pairs.map((pair,index) => {
        const sources = [...new Set(pair.sources || [])];
        const evidence = [...new Set(pair.evidence || [])];
        return '<article class="duplicate-meeting-case duplicate-meeting-pdf-case">' +
          '<header class="duplicate-meeting-case-head"><strong>' + escapeHtml(duplicateMeetingLabel("caseLabel")) + ' ' + (index+1) + '</strong>' +
          '<span class="duplicate-meeting-status confirmed">' + escapeHtml(duplicateMeetingLabel("confirmed")) + '</span></header>' +
          '<div class="duplicate-meeting-meta"><b>' + escapeHtml(duplicateMeetingLabel("sourceDecision")) + ':</b> ' + escapeHtml(sources.join(" • ")) + '</div>' +
          (evidence.length ? '<div class="duplicate-meeting-meta"><b>' + escapeHtml(duplicateMeetingLabel("evidence")) + ':</b> ' + escapeHtml(evidence.join(" • ")) + '</div>' : '') +
          '<div class="duplicate-meeting-people"><div class="duplicate-meeting-section-label">' + escapeHtml(duplicateMeetingLabel("people")) + '</div>' +
          (pair.records || []).map(renderPerson).join("") + '</div>' +
          '<div class="duplicate-meeting-decision-lines">' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("committeeDecision")) + ':</b> ____________________________________</div>' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("validEntry")) + ':</b> ____________________________________</div>' +
            '<div><b>' + escapeHtml(duplicateMeetingLabel("remarks")) + ':</b> ________________________________________________</div>' +
          '</div>' +
        '</article>';
      }).join("") +
    '</section>';
  }).join("");

  const generated = formatVerificationTimestamp(generatedAt || new Date().toISOString());
  const screenHeader =
    '<div class="duplicate-meeting-print-head duplicate-meeting-screen-report-head">' +
      '<div class="duplicate-meeting-kicker">PPL-2026</div>' +
      '<h1>' + escapeHtml(duplicateMeetingLabel("title")) + '</h1>' +
      '<p class="duplicate-meeting-screen-intro">' + escapeHtml(duplicateMeetingLabel("intro")) + '</p>' +
      '<div class="duplicate-meeting-generated">' + escapeHtml(duplicateMeetingLabel("generated")) + ': ' + escapeHtml(generated) + '</div>' +
      '<div class="duplicate-meeting-summary">' +
        '<span>' + escapeHtml(duplicateMeetingLabel("confirmed")) + ': <b>' + totals["Confirmed Duplicate"] + ' ' + escapeHtml(currentLanguage === "hi" ? "जोड़े" : "pairs") + '</b></span>' +
        '<span>' + escapeHtml(duplicateMeetingLabel("conflict")) + ': <b>' + totals["Conflicting Decisions"] + '</b></span>' +
        '<span>' + escapeHtml(duplicateMeetingLabel("pending")) + ': <b>' + totals["Pending Verification"] + '</b></span>' +
        '<span>' + escapeHtml(duplicateMeetingLabel("notDuplicate")) + ': <b>' + totals["Not Duplicate"] + '</b></span>' +
      '</div>' +
      '<p class="duplicate-meeting-note">' + escapeHtml(duplicateMeetingLabel("note")) + '</p>' +
    '</div>';

  const printHeader =
    '<div class="duplicate-meeting-confirmed-print-head">' +
      '<div class="duplicate-meeting-kicker">PPL-2026</div>' +
      '<h1>' + escapeHtml(duplicateMeetingLabel("title")) + '</h1>' +
      '<p>' + escapeHtml(currentLanguage === "hi"
        ? "इस PDF में केवल वे खिलाड़ी जोड़े शामिल हैं जिन्हें डुप्लीकेट के रूप में Confirm किया गया है।"
        : "This PDF contains only player pairs confirmed as duplicates.") + '</p>' +
      '<div class="duplicate-meeting-generated">' + escapeHtml(duplicateMeetingLabel("generated")) + ': ' + escapeHtml(generated) + '</div>' +
      '<div class="duplicate-meeting-summary"><span>' + escapeHtml(duplicateMeetingLabel("confirmed")) +
        ': <b>' + confirmedPairs.length + ' ' + escapeHtml(currentLanguage === "hi" ? "जोड़े" : "pairs") + '</b></span></div>' +
    '</div>';

  report.innerHTML =
    screenHeader + sportSections +
    '<div class="duplicate-meeting-confirmed-pdf">' + printHeader + confirmedPdfSections + '</div>';

  if (printButton) printButton.disabled = confirmedPairs.length === 0;
  adminDuplicateMeetingRegister = { cases, confirmedPairs, generatedAt:generatedAt || new Date().toISOString() };
}


async function buildAdminDuplicateMeetingRegister() {
  if (!isAdmin || !supabaseClient) return;
  const button = $("#adminDuplicateMeetingBuild");
  setBusy(button,true,duplicateMeetingLabel("scanReady"));
  $("#adminDuplicateMeetingMessage").textContent = duplicateMeetingLabel("scanReady");
  $("#adminDuplicateMeetingMessage").classList.remove("error");
  try {
    const scanMatches = await scanAdminDuplicatePlayers({allSports:true,includePersistedConfirmed:true});
    if (!Array.isArray(scanMatches)) throw new Error(duplicateMeetingLabel("buildFailed"));
    const {data,error} = await supabaseClient.rpc("ppl_admin_duplicate_meeting_export");
    if (error) throw error;
    const registrationRows = Array.isArray(data) ? data : [];
    const cases = buildDuplicateMeetingCases(scanMatches,registrationRows);
    const displayLanguage = currentLanguage;
    await ensureDirectoryValuesInLanguage(duplicateMeetingDisplayValues(cases),displayLanguage);
    if (displayLanguage !== currentLanguage) {
      throw new Error("The selected language changed while the register was being built. Please build it again.");
    }
    renderAdminDuplicateMeetingRegister(cases,new Date().toISOString());
    $("#adminDuplicateMeetingMessage").textContent = duplicateMeetingLabel("generatedMessage") +
      " " + registrationRows.length + " " + (currentLanguage === "hi" ? "रजिस्ट्रेशन अलर्ट शामिल" : "registration alerts included") + "." +
      (cases.some(item => (item.confirmedPairs || []).length) ? "" : " " + duplicateMeetingLabel("noConfirmedForPdf"));
  } catch(error) {
    $("#adminDuplicateMeetingMessage").textContent = duplicateMeetingLabel("buildFailed") + " " + (error?.message || "");
    $("#adminDuplicateMeetingMessage").classList.add("error");
  } finally {
    setBusy(button,false);
  }
}

async function printAdminDuplicateMeetingRegister() {
  if (!isAdmin || !adminDuplicateMeetingRegister?.confirmedPairs?.length) return;
  const button = $("#adminDuplicateMeetingPrint");
  const language = currentLanguage;
  setBusy(button,true,language === "hi" ? "नामों का भाषा रूपांतरण हो रहा है…" : "Preparing names in selected language…");
  try {
    await ensureDirectoryValuesInLanguage(duplicateMeetingDisplayValues(adminDuplicateMeetingRegister.cases),language);
    if (language !== currentLanguage) throw new Error("The selected language changed. Please print again.");
    renderAdminDuplicateMeetingRegister(adminDuplicateMeetingRegister.cases,adminDuplicateMeetingRegister.generatedAt);
    const source = $("#adminDuplicateMeetingReport .duplicate-meeting-confirmed-pdf");
    if (!source) return;

    // Print a standalone clone so the hidden portal shell and other report panels
    // do not participate in browser pagination or generate trailing blank pages.
    $("#pplDuplicatePrintRoot")?.remove();
    const printRoot = document.createElement("div");
    printRoot.id = "pplDuplicatePrintRoot";
    printRoot.className = "ppl-duplicate-print-root";
    printRoot.append(source.cloneNode(true));
    document.body.append(printRoot);

    document.body.classList.add("printing-duplicate-meeting-register");
    window.addEventListener("afterprint",() => {
      printRoot.remove();
      document.body.classList.remove("printing-duplicate-meeting-register");
    },{once:true});
    window.print();
  } catch (error) {
    const message = $("#adminDuplicateMeetingMessage");
    if (message) {
      message.textContent = error?.message || duplicateMeetingLabel("buildFailed");
      message.classList.add("error");
    }
  } finally {
    setBusy(button,false);
  }
}

function clearAdminDuplicateScan() {
  $("#adminDuplicateScanMessage").textContent = t("adminDuplicateScanReady");
  $("#adminDuplicateScanMessage").classList.remove("error");
  $("#adminDuplicateScanResults").innerHTML = "";
}

function formatVerificationTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(currentLanguage === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function renderAdminQueueSummary() {
  const sportFilter = $("#adminManageSport")?.value || "";
  const teams = adminDirectoryTeams.filter((team) => !sportFilter || team.sport === sportFilter);
  const inReview = teams.filter((team) => team.status !== "Rejected" && team.status !== "Confirmed");
  const requiresPayment = (team) => team.sport !== "Volleyball-Girls" && !isAayojakVillage(team.village);
  const captainPending = inReview.filter((team) => !team.captain_verified_at).length;
  const paymentPending = inReview.filter((team) => requiresPayment(team) && !team.payment_verified_at).length;
  const ready = inReview.filter((team) => Boolean(team.captain_verified_at) && (!requiresPayment(team) || Boolean(team.payment_verified_at)) && team.status === "Pending").length;
  const confirmed = teams.filter((team) => team.status === "Confirmed").length;
  const attention = inReview.filter((team) => !team.captain_verified_at || (requiresPayment(team) && !team.payment_verified_at)).length;
  const badge = $("#adminNeedsAttention");
  if (badge) badge.textContent = t("adminNeedsAttention") + ": " + attention;
  const tabBadge = $("#adminTabAttentionBadge");
  if (tabBadge) {
    tabBadge.textContent = attention;
    tabBadge.hidden = attention === 0;
  }
  const cards = [
    { key: "all", label: "adminQueueAll", count: teams.length },
    { key: "captain_pending", label: "adminQueueCaptainPending", count: captainPending },
    { key: "payment_pending", label: "adminQueuePaymentPending", count: paymentPending },
    { key: "ready", label: "adminQueueReady", count: ready },
    { key: "confirmed", label: "adminQueueConfirmed", count: confirmed }
  ];
  const grid = $("#adminQueueGrid");
  if (grid) grid.innerHTML = cards.map((card) =>
    '<button type="button" class="admin-queue-card' + (activeAdminQuickFilter === card.key ? ' active' : '') + '" data-admin-quick-filter="' + card.key + '" aria-pressed="' + (activeAdminQuickFilter === card.key ? "true" : "false") + '">' +
      '<span>' + escapeHtml(t(card.label)) + '</span><strong>' + card.count + '</strong><small>' + escapeHtml(t("adminQueueViewHint")) + '</small></button>'
  ).join("");
}



function renderAdminPendingReviewAlerts() {
  const captainCount = Array.isArray(adminPendingTeamChanges) ? adminPendingTeamChanges.length : 0;
  const duplicateCount = Array.isArray(adminPendingDuplicateFlags) ? adminPendingDuplicateFlags.length : 0;

  const captainBadge = $("#adminCaptainUpdatesTabBadge");
  if (captainBadge) {
    captainBadge.textContent = captainCount;
    captainBadge.hidden = captainCount === 0;
  }
  const duplicateBadge = $("#adminTabDuplicateBadge");
  if (duplicateBadge) {
    duplicateBadge.textContent = duplicateCount;
    duplicateBadge.hidden = duplicateCount === 0;
  }

  const banner = $("#adminPendingReviewBanner");
  const captainAlert = $("#adminPendingCaptainAlert");
  const duplicateAlert = $("#adminPendingDuplicateAlert");
  if (captainAlert) captainAlert.hidden = captainCount === 0;
  if (duplicateAlert) duplicateAlert.hidden = duplicateCount === 0;
  if (banner) banner.hidden = captainCount === 0 && duplicateCount === 0;

  const captainValue = $("#adminPendingCaptainCount");
  const duplicateValue = $("#adminPendingDuplicateCount");
  if (captainValue) captainValue.textContent = captainCount;
  if (duplicateValue) duplicateValue.textContent = duplicateCount;
}

function renderAdminCaptainUpdates() {
  const requests = Array.isArray(adminPendingTeamChanges) ? adminPendingTeamChanges : [];
  renderAdminPendingReviewAlerts();
  const count = $("#captainUpdatesCount");
  if (count) count.textContent = t("captainUpdatesCount", { count: requests.length });
  const list = $("#adminCaptainUpdatesList");
  if (!list) return;

  if (!requests.length) {
    list.innerHTML = '<div class="captain-updates-empty"><strong>' +
      escapeHtml(t("captainUpdatesEmpty")) + '</strong></div>';
    return;
  }

  const fields = [
    ["team_name", "captainUpdatesTeamName"],
    ["captain_name", "captainUpdatesCaptain"],
    ["captain_father_name", "captainUpdatesFatherName"],
    ["village", "captainUpdatesVillage"],
    ["captain_phone", "captainUpdatesPhone"]
  ];

  list.innerHTML = requests.map((changeRequest) => {
    const team = adminDirectoryTeams.find(item => String(item.id) === String(changeRequest.team_id)) || {};
    const proposedTeam = changeRequest.proposed_team || {};
    const proposedPlayers = Array.isArray(changeRequest.proposed_players) ? changeRequest.proposed_players : [];
    const teamName = team.team_name || changeRequest.team_name || "—";
    const changedFields = fields.filter(([key]) => {
      const proposedValue = proposedTeam[key];
      if (proposedValue === undefined || proposedValue === null || String(proposedValue).trim() === "") return false;
      const currentValue = team[key] ?? (key === "team_name" ? changeRequest.team_name : "");
      return normalizeDirectoryText(currentValue) !== normalizeDirectoryText(proposedValue);
    });
    const changesHtml = changedFields.length
      ? '<div class="captain-update-change-list">' + changedFields.map(([key, labelKey]) => {
          const proposedValue = proposedTeam[key];
          const currentValue = team[key] ?? (key === "team_name" ? changeRequest.team_name : "");
          return '<div class="captain-update-change-row"><strong>' + escapeHtml(t(labelKey)) +
            '</strong><span>' + escapeHtml(directoryText(currentValue || "—")) +
            ' <span class="captain-update-arrow">→</span> ' +
            escapeHtml(directoryText(proposedValue)) + '</span></div>';
        }).join("") + '</div>'
      : '<p class="captain-update-roster-note">' + escapeHtml(t("captainUpdatesRosterOnly")) + '</p>';
    const playersHtml = proposedPlayers.length
      ? '<details class="captain-update-players"><summary>' + escapeHtml(t("captainUpdatesProposedPlayers")) +
        ' <span class="roster-count">' + proposedPlayers.length + '</span></summary><div class="admin-roster-list">' +
        proposedPlayers.map((player, index) =>
          '<article class="admin-player-row"><div><strong>' + (index + 1) + '. ' +
          escapeHtml(directoryText(player.name || "—")) + '</strong><p>' +
          escapeHtml(t("adminFatherName")) + ': ' + escapeHtml(directoryText(player.father_name || "—")) +
          ' • ' + escapeHtml(t("adminVillage")) + ': ' + escapeHtml(directoryText(player.village || "—")) +
          (player.mobile ? ' • ' + escapeHtml(player.mobile) : '') + '</p></div></article>'
        ).join("") + '</div></details>'
      : '<p class="muted smalltext">' + escapeHtml(t("captainUpdatesNoPlayers")) + '</p>';
    const submittedAt = formatVerificationTimestamp(changeRequest.submitted_at);
    return '<article class="captain-update-card">' +
      '<div class="captain-update-card-head"><div><strong>' + escapeHtml(directoryText(teamName)) +
      '</strong><span class="entry-sport-tag">' + escapeHtml(displaySport(changeRequest.sport || team.sport)) +
      '</span></div><small>' + escapeHtml(t("captainUpdatesSubmitted")) + ': ' +
      escapeHtml(submittedAt || "—") + '</small></div>' +
      '<div class="captain-update-card-body"><h4>' + escapeHtml(t("captainUpdatesChanges")) +
      '</h4>' + changesHtml + playersHtml + '</div>' +
      '<div class="admin-roster-change-actions">' +
      '<button type="button" class="small primary" data-review-team-change="approve" data-id="' +
      escapeHtml(changeRequest.id) + '">' + escapeHtml(t("captainChangeApprove")) + '</button>' +
      '<button type="button" class="small danger-button" data-review-team-change="reject" data-id="' +
      escapeHtml(changeRequest.id) + '">' + escapeHtml(t("captainChangeReject")) + '</button>' +
      '</div></article>';
  }).join("");
}

function renderAdminDirectory() {
  renderAdminQueueSummary();
  const statusFilter = $("#adminStatus")?.value || "";
  const sportFilter = $("#adminManageSport")?.value || "";
  const query = ($("#adminManageSearch")?.value || "").trim().toLocaleLowerCase();
  const teams = adminDirectoryTeams.filter((team) => {
    if (activeAdminQuickFilter === "captain_pending" && (team.status === "Rejected" || team.status === "Confirmed" || team.captain_verified_at)) return false;
    if (activeAdminQuickFilter === "payment_pending" && (team.status === "Rejected" || team.status === "Confirmed" || team.sport === "Volleyball-Girls" || isAayojakVillage(team.village) || team.payment_verified_at)) return false;
    if (activeAdminQuickFilter === "ready" && (team.status !== "Pending" || !team.captain_verified_at || (team.sport !== "Volleyball-Girls" && !isAayojakVillage(team.village) && !team.payment_verified_at))) return false;
    if (activeAdminQuickFilter === "confirmed" && team.status !== "Confirmed") return false;
    if (statusFilter && team.status !== statusFilter) return false;
    if (sportFilter && team.sport !== sportFilter) return false;
    const players = adminDirectoryPlayers.filter((player) => String(player.team_id) === String(team.id));
    const haystack = [
      team.team_name, team.captain_name, team.captain_father_name, team.captain_phone, team.village,
      ...players.flatMap((player) => [player.name, player.father_name, player.village, player.mobile])
    ].filter(Boolean).map(directorySearchText).join(" ");
    return !query || haystack.includes(query);
  });
  $("#adminList").innerHTML = teams.length ? teams.map((team) => {
    const players = adminDirectoryPlayers.filter((player) => String(player.team_id) === String(team.id));
    const count = players.length + 1;
    const roster = players.length ? '<details class="admin-roster"><summary>' +
      escapeHtml(t("adminManagePlayers")) + ' <span class="roster-count">' + players.length + '</span></summary>' +
      '<div class="admin-roster-list">' + players.map((player,index) =>
        '<article class="admin-player-row"><div><strong>' + (index+1) + '. ' + escapeHtml(directoryText(player.name)) +
        '</strong><p>' + escapeHtml(t("adminFatherName")) + ': ' + escapeHtml(directoryText(player.father_name)) +
        ' • ' + escapeHtml(t("adminVillage")) + ': ' + escapeHtml(directoryText(player.village)) +
        (player.mobile ? ' • ' + escapeHtml(player.mobile) : '') + '</p></div><div class="admin-row-actions">' +
        '<button type="button" class="small outline" data-admin-edit-player="' + escapeHtml(player.id) + '">' +
        escapeHtml(t("adminEditPlayer")) + '</button><button type="button" class="small danger-button" data-admin-delete-player="' +
        escapeHtml(player.id) + '">' + escapeHtml(t("adminDeletePlayer")) + '</button></div></article>'
      ).join("") + '</div></details>' : '<p class="muted admin-no-players">' + escapeHtml(t("adminNoPlayers")) + '</p>';
    const pendingTeamChange = adminPendingTeamChanges.find(
      request => String(request.team_id) === String(team.id)
    );
    const pendingProposedTeam = pendingTeamChange?.proposed_team || {};
    const pendingProposedPlayers = Array.isArray(pendingTeamChange?.proposed_players)
      ? pendingTeamChange.proposed_players : [];
    const pendingReviewPanel = pendingTeamChange
      ? '<details class="admin-roster admin-roster-change-review"><summary>' +
          '<strong>' + escapeHtml(t("captainChangeReview")) + '</strong> <span class="roster-count">' +
          pendingProposedPlayers.length + '</span></summary>' +
          '<p class="muted smalltext">' + escapeHtml(t("captainChangeReviewHint")) + '</p>' +
          (pendingProposedTeam.team_name && normalizeDirectoryText(pendingProposedTeam.team_name) !== normalizeDirectoryText(team.team_name)
            ? '<p><strong>' + escapeHtml(t("adminTeamName")) + ':</strong> ' + escapeHtml(directoryText(pendingProposedTeam.team_name)) + '</p>'
            : '') +
          '<div class="admin-roster-list">' + pendingProposedPlayers.map((player,index) =>
            '<article class="admin-player-row"><div><strong>' + (index+1) + '. ' + escapeHtml(directoryText(player.name)) +
            '</strong><p>' + escapeHtml(t("adminFatherName")) + ': ' + escapeHtml(directoryText(player.father_name)) +
            ' • ' + escapeHtml(t("adminVillage")) + ': ' + escapeHtml(directoryText(player.village)) + '</p></div></article>'
          ).join("") + '</div>' +
          '<div class="admin-roster-change-actions">' +
            '<button type="button" class="small primary" data-review-team-change="approve" data-id="' + escapeHtml(pendingTeamChange.id) + '">' +
              escapeHtml(t("captainChangeApprove")) + '</button>' +
            '<button type="button" class="small danger-button" data-review-team-change="reject" data-id="' + escapeHtml(pendingTeamChange.id) + '">' +
              escapeHtml(t("captainChangeReject")) + '</button>' +
          '</div></details>'
      : '';
    const isGirlsVolleyball = team.sport === "Volleyball-Girls";
    const noEntryFee = isGirlsVolleyball || isAayojakVillage(team.village);
    const girlsRosterPending = isGirlsVolleyball && team.player_list_received === false;
    const girlsRosterPlayersReady = players.length >= minimumPlayersForSport("Volleyball-Girls") - 1;
    const girlsRosterStatusPanel = isGirlsVolleyball
      ? '<div class="team-verification-row girls-roster-status-row"><div><strong>' +
          escapeHtml(t("girlsRosterLabel")) + '</strong><small>' +
          escapeHtml(girlsRosterPending ? t("girlsRosterPendingBadge") : t("girlsRosterReceived")) +
          '</small></div><span class="verification-state ' + (girlsRosterPending ? 'is-pending' : 'is-verified') + '">' +
          escapeHtml(girlsRosterPending ? t("girlsRosterPendingShort") : t("girlsRosterReceived")) + '</span>' +
          '<button type="button" class="small ' + (girlsRosterPending ? 'primary' : 'outline') +
          '" data-girls-player-list-received="' + girlsRosterPending + '" data-id="' + escapeHtml(team.id) + '"' +
          (girlsRosterPending && !girlsRosterPlayersReady ? ' disabled title="' + escapeHtml(t("girlsRosterNeedPlayers")) + '"' : '') + '>' +
          escapeHtml(girlsRosterPending ? t("girlsRosterMarkReceived") : t("girlsRosterMarkPending")) + '</button></div>' +
          (girlsRosterPending && !girlsRosterPlayersReady
            ? '<small class="verification-blocked-note">' + escapeHtml(t("girlsRosterNeedPlayers")) + '</small>'
            : '')
      : '';
    const teamCountText = girlsRosterPending
      ? t("girlsRosterAdminPendingCount")
      : t("teamPlayersCount",{count:count});
    const captainVerified = Boolean(team.captain_verified_at);
    const paymentVerified = Boolean(team.payment_verified_at);
    const paymentSatisfied = noEntryFee || paymentVerified;
    const captainVerifiedDate = formatVerificationTimestamp(team.captain_verified_at);
    const paymentVerifiedDate = formatVerificationTimestamp(team.payment_verified_at);
    const captainVerificationRow =
      '<div class="team-verification-row"><div><strong>' + escapeHtml(t("captainVerificationLabel")) + '</strong><small>' +
        escapeHtml(t("captainMatchInstruction")) + '</small>' +
        (captainVerifiedDate ? '<small>' + escapeHtml(captainVerifiedDate) + (team.captain_verification_method ? ' · ' + escapeHtml(team.captain_verification_method) : '') + '</small>' : '') +
      '</div><span class="verification-state ' + (captainVerified ? 'is-verified' : 'is-pending') + '">' +
        escapeHtml(t(captainVerified ? "verificationDone" : "verificationPending")) + '</span>' +
        (!captainVerified ? '<select class="verification-method-select" data-captain-method aria-label="' + escapeHtml(t("verificationMethodLabel")) + '">' +
          '<option value="whatsapp">' + escapeHtml(t("verificationMethodWhatsApp")) + '</option>' +
          '<option value="phone">' + escapeHtml(t("verificationMethodPhone")) + '</option>' +
          '<option value="in_person">' + escapeHtml(t("verificationMethodInPerson")) + '</option>' +
          '<option value="community_reference">' + escapeHtml(t("verificationMethodCommunity")) + '</option>' +
        '</select>' : '') +
        '<button type="button" class="small ' + (captainVerified ? 'outline' : 'primary') + '" data-captain-verify="' + (!captainVerified) + '" data-id="' + escapeHtml(team.id) + '">' +
        escapeHtml(t(captainVerified ? "undoCaptainVerification" : "verifyCaptainAction")) + '</button></div>';
    const linkedLedgerEntry = adminProvisionalEntries.find(entry=>String(entry.linked_team_id||"")===String(team.id));
    const recordTeamPaymentButton = linkedLedgerEntry && Number(linkedLedgerEntry.balance_due)>0
      ? '<button type="button" class="small primary" data-open-team-entry-payment="' + escapeHtml(linkedLedgerEntry.id) + '">' +
        escapeHtml(t("entryRecordTeamPayment")) + '</button>'
      : '';
    const paymentVerificationRow = noEntryFee
      ? '<div class="team-verification-row"><div><strong>' + escapeHtml(t("paymentVerificationLabel")) + '</strong><small>' +
          escapeHtml(t("noEntryFeeHelp")) + '</small></div><span class="verification-state is-verified">' +
          escapeHtml(t("noEntryFeeStatus")) + '</span></div>'
      : linkedLedgerEntry
        ? '<div class="team-verification-row"><div><strong>' + escapeHtml(t("paymentVerificationLabel")) + '</strong><small>' +
            escapeHtml(t("entryLedgerManaged")) + '</small><small>' +
            escapeHtml(formatEntryCurrency(linkedLedgerEntry.payment_received_total)) + ' / ' +
            escapeHtml(formatEntryCurrency(linkedLedgerEntry.entry_fee)) + ' • ' +
            escapeHtml(t("entryBalanceLabel")) + ': ' + escapeHtml(formatEntryCurrency(linkedLedgerEntry.balance_due)) +
            (paymentVerifiedDate ? ' • ' + escapeHtml(paymentVerifiedDate) : '') + '</small></div>' +
          '<span class="verification-state ' + (paymentVerified ? 'is-verified' : 'is-pending') + '">' +
          escapeHtml(t(paymentVerified ? "verificationDone" : "verificationPending")) + '</span>' + recordTeamPaymentButton + '</div>'
        : '<div class="team-verification-row"><div><strong>' + escapeHtml(t("paymentVerificationLabel")) + '</strong>' +
          (paymentVerifiedDate ? '<small>' + escapeHtml(paymentVerifiedDate) + '</small>' : '') +
        '</div><span class="verification-state ' + (paymentVerified ? 'is-verified' : 'is-pending') + '">' +
          escapeHtml(t(paymentVerified ? "verificationDone" : "verificationPending")) + '</span>' +
          '<button type="button" class="small ' + (paymentVerified ? 'outline' : 'primary') + '" data-payment-verify="' + (!paymentVerified) + '" data-id="' + escapeHtml(team.id) + '">' +
          escapeHtml(t(paymentVerified ? "undoPaymentVerification" : "markPaymentVerified")) + '</button></div>';
    const verificationPanel =
      '<div class="team-verification-panel">' + captainVerificationRow + paymentVerificationRow +
        ((!captainVerified || !paymentSatisfied) && team.status !== "Rejected"
          ? '<small class="verification-blocked-note">' + escapeHtml(t(noEntryFee ? "confirmationCaptainOnly" : "confirmationBlocked")) + '</small>'
          : '') +
      '</div>';
    const canConfirm = captainVerified && paymentSatisfied;
    return '<article class="admincard admin-team-card"><div class="admin-team-main"><strong>' +
      escapeHtml(directoryText(team.team_name)) + ' • ' + escapeHtml(displaySport(team.sport)) + '</strong>' +
      '<p>' + escapeHtml(t("adminCaptainName")) + ': ' + escapeHtml(directoryText(team.captain_name)) +
      ' • ' + escapeHtml(t("adminCaptainFatherName")) + ': ' + escapeHtml(directoryText(team.captain_father_name || "—")) +
      '<br>' + escapeHtml(t("adminVillage")) + ': ' + escapeHtml(directoryText(team.village)) +
      ' • ' + escapeHtml(team.captain_phone) + '</p><small>' + escapeHtml(teamCountText) +
      (girlsRosterPending ? ' • ' + escapeHtml(t("girlsRosterPendingShort")) : '') +
      (team.duplicate_review ? escapeHtml(t("duplicateReviewFlag")) : '') + '</small>' +
      girlsRosterStatusPanel + verificationPanel + pendingReviewPanel + roster + '</div>' +
      '<div class="admin-team-actions"><span class="tag ' + escapeHtml(String(team.status).toLowerCase()) + '">' +
      escapeHtml(displayStatus(team.status)) + '</span>' +
      (team.status !== "Rejected" ? '<button type="button" class="small outline" data-admin-add-player="' +
        escapeHtml(team.id) + '">' + escapeHtml(t("adminAddPlayer")) + '</button>' : '') +
      '<button type="button" class="small outline" data-admin-edit-team="' +
      escapeHtml(team.id) + '">' + escapeHtml(t("adminEditTeam")) + '</button>' +
      (team.status !== "Confirmed" ? '<button class="small ' + (canConfirm ? 'outline' : 'outline confirm-blocked') + '" data-status="Confirmed" data-id="' + escapeHtml(team.id) + '"' +
        (canConfirm ? '' : ' disabled title="' + escapeHtml(t("confirmationBlocked")) + '"') + '>' + escapeHtml(t("confirm")) + '</button> ' : '') +
      (team.status !== "Rejected" ? '<button class="small outline" data-status="Rejected" data-id="' + escapeHtml(team.id) + '">' + escapeHtml(t("reject")) + '</button> ' : '') +
      '<button class="small danger-button" data-delete-team="' + escapeHtml(team.id) + '">' + escapeHtml(t("delete")) + '</button></div></article>';
  }).join("") : '<p class="muted">' + escapeHtml(t("adminFilterEmpty")) + '</p>';
}



async function reviewCaptainTeamChange(requestId, decision, sourceButton = null) {
  if (!isAdmin || !["approve","reject"].includes(decision)) return;
  const confirmKey = decision === "approve"
    ? "captainChangeApproveConfirm"
    : "captainChangeRejectConfirm";
  if (!window.confirm(t(confirmKey))) return;
  const button = sourceButton || document.activeElement?.closest?.('[data-review-team-change="' + decision + '"][data-id="' + requestId + '"]') || $('[data-review-team-change="' + decision + '"][data-id="' + requestId + '"]');
  setBusy(button,true,t("savingChanges"));
  try {
    const { data, error } = await supabaseClient.rpc("ppl_admin_review_team_change", {
      p_request_id: requestId,
      p_action: decision
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    alert(t(decision === "approve" ? "captainChangeApproved" : "captainChangeRejected"));
  } catch (error) {
    alert(error.message || t("loadFailed"));
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

function formatEntryCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function entryStatusLabel(status) {
  const key = ({
    unpaid:"entryPaymentUnpaid",
    partial:"entryPaymentPartial",
    legacy_unreconciled:"entryPaymentLegacyUnreconciled",
    paid:"entryPaymentPaid",
    not_required:"entryPaymentNotRequired",
    withdrawn:"entryPaymentWithdrawn"
  })[status] || "entryPaymentUnpaid";
  return t(key);
}

function setDefaultEntryPaymentDate() {
  const input = $("#entryPaymentReceivedAt");
  if (!input || input.value) return;
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  input.value = now.toISOString().slice(0,16);
}

function isAayojakVillage(value) {
  const normalized = String(value || "")
    .normalize("NFKC")
    .toLocaleLowerCase("en-IN")
    .replace(/[\s\p{P}\p{S}_-]+/gu, "");
  return [
    "mehrokaguda",
    "meherokaguda",
    "मेहरोंकागुड़ा",
    "मेहरोकागुड़ा",
    "मेहरोंकागुडा",
    "मेहरोकागुडा"
  ].includes(normalized);
}

function updateEntryCreateFeeHint() {
  const sport = $("#provisionalSport")?.value || "";
  const fees = {Cricket:1100,Volleyball:500,"Shooting Ball":500,"Volleyball-Girls":0};
  const hint = $("#entryCreateFeeHint");
  if (!hint) return;
  if (!sport) {
    hint.textContent = t("entryFeeSelectSport");
    return;
  }
  const isAayojak = isAayojakVillage($("#provisionalVillage")?.value || "");
  const fee = isAayojak ? 0 : (fees[sport] ?? 0);
  const waiverNote = isAayojak
    ? (currentLanguage === "hi" ? " • आयोजक टीम की छूट लागू" : " • Aayojak fee waiver applied")
    : "";
  hint.textContent = (fee <= 0
    ? t("entryFeeNoCharge")
    : t("entryFeeForSport",{fee:formatEntryCurrency(fee)})) + waiverNote;
}

function updateEntryPaymentHint() {
  const allocation = $("#entryPaymentAllocation")?.value || "assigned";
  const entryRow = $("#entryPaymentEntryRow");
  const sportRow = $("#entryPaymentSportRow");
  const teamNameRow = $("#entryPaymentUnassignedTeamNameRow");
  const teamNameInput = $("#entryPaymentUnassignedTeamName");
  const entrySelect = $("#entryPaymentEntry");
  const sportSelect = $("#entryPaymentSport");
  const entryId = entrySelect?.value || "";
  const entry = adminProvisionalEntries.find(item => String(item.id)===String(entryId));
  const hint = $("#entryPaymentBalanceHint");
  const amount = $("#entryPaymentAmount");
  const isUnassigned = allocation === "unassigned";

  if (entryRow) entryRow.hidden = isUnassigned;
  if (sportRow) sportRow.hidden = !isUnassigned;
  if (teamNameRow) teamNameRow.hidden = !isUnassigned;
  if (entrySelect) entrySelect.required = !isUnassigned;
  if (sportSelect) sportSelect.required = isUnassigned;
  if (teamNameInput) teamNameInput.required = isUnassigned;
  if (!hint) return;

  if (isUnassigned) {
    const sport = sportSelect?.value || "";
    const fees = {Cricket:1100,Volleyball:500,"Shooting Ball":500};
    hint.textContent = t("entryUnassignedPaymentHint");
    if (amount) {
      if (sport && fees[sport]) amount.max = String(fees[sport]);
      else amount.removeAttribute("max");
    }
    return;
  }

  if (!entry) {
    hint.textContent = t("entryPaymentSelectHint");
    if (amount) amount.removeAttribute("max");
    return;
  }
  hint.textContent = t("entryPaymentBalanceHint",{
    fee:formatEntryCurrency(entry.entry_fee),
    received:formatEntryCurrency(entry.payment_received_total),
    balance:formatEntryCurrency(entry.balance_due)
  });
  if (amount) amount.max = String(Number(entry.balance_due || 0));
}

function openEntryPaymentForm(entryId) {
  const entry = adminProvisionalEntries.find(item => String(item.id) === String(entryId));
  if (!entry || Number(entry.balance_due) <= 0) return;
  setAdminTab("entries");
  const select = $("#entryPaymentEntry");
  if (select) select.value = entry.id;
  updateEntryPaymentHint();
  const amount = $("#entryPaymentAmount");
  if (amount) amount.value = String(Number(entry.balance_due));
  $("#entryPaymentForm").scrollIntoView({ behavior: "smooth", block: "center" });
  amount?.focus();
}

function renderAdminEntryRegister() {
  const list = $("#entryRegisterList");
  if (!list) return;
  const activeEntries = adminProvisionalEntries.filter(entry => entry.entry_status === "active");
  // Show only entries with an outstanding amount explicitly assigned
  // to an organiser's risk. Keep all underlying records and payment options intact.
  const entries = activeEntries.filter(entry => {
    if (Number(entry.organiser_risk_total || 0) <= 0) return false;
    if (entry.entry_source === "provisional") {
      return !entry.linked_team_id || entry.linked_team_status === "Pending";
    }
    return entry.entry_source === "team_registration" && Number(entry.balance_due || 0) > 0;
  });
  const summary = adminEntrySummary || {};
  const setAmount = (id,value) => { const el=$(id); if(el) el.textContent=formatEntryCurrency(value); };
  setAmount("#entryExpectedTotal",summary.expected_total);
  setAmount("#entryCollectedTotal",summary.collected_total);
  setAmount("#entryOutstandingTotal",summary.outstanding_total);
  setAmount("#entryOrganiserRiskTotal",summary.organiser_risk_total);
  setAmount("#entryRiskRoshanTotal",summary.organiser_risk_roshan_total);
  setAmount("#entryRiskSanjayTotal",summary.organiser_risk_sanjay_total);
  setAmount("#entryLegacyReconcileTotal",summary.legacy_unreconciled_total);
  const collectorTotals = summary.collector_totals || [];
  const collectorTotal = name => collectorTotals.find(item=>item.collector===name)?.total_received || 0;
  setAmount("#entryRoshanTotal",collectorTotal("Roshan Vyas"));
  setAmount("#entrySanjayTotal",collectorTotal("Sanjay Pushkarna"));

  if (!entries.length) {
    list.innerHTML = '<p class="muted">' + escapeHtml(t("entryEmpty")) + '</p>';
  } else {
    const linkedIds = new Set(activeEntries.map(entry=>String(entry.linked_team_id||"")).filter(Boolean));
    list.innerHTML = entries.map(entry => {
      const ledgerFullyPaid = entry.payment_status==="paid" || entry.payment_status==="not_required";
      const pendingTeamsToLink = adminDirectoryTeams.filter(team=>
        team.sport===entry.sport &&
        !linkedIds.has(String(team.id)) &&
        (team.status==="Pending" || (team.status==="Confirmed" && ledgerFullyPaid)) &&
        (!team.payment_verified_at || ledgerFullyPaid)
      );
      const linkedTeam = entry.linked_team_id
        ? '<div class="entry-roster-linked">' + escapeHtml(t("entryLinkedTeam",{
            team:directoryText(entry.linked_team_name || "—"),
            status:entry.linked_team_status ? displayStatus(entry.linked_team_status) : "—"
          })) + '</div>'
        : pendingTeamsToLink.length
          ? '<div class="entry-link-row"><select data-entry-team-select="' + escapeHtml(entry.id) + '">' +
            '<option value="">' + escapeHtml(t("entrySelectTeamToLink")) + '</option>' +
            pendingTeamsToLink.map(team=>
              '<option value="' + escapeHtml(team.id) + '">' + escapeHtml(directoryText(team.team_name) + (team.village ? " • "+directoryText(team.village) : "")) + '</option>'
            ).join("") +
            '</select><button type="button" class="small outline" data-link-entry-team="' + escapeHtml(entry.id) + '">' +
            escapeHtml(t("entryLinkTeam")) + '</button></div>'
          : '<div class="entry-roster-linked">' + escapeHtml(t("entryNoPendingTeams")) + '</div>';
      const statusClass = entry.payment_status==="paid" ? "is-verified" :
        (entry.payment_status==="partial" ? "is-partial" : "is-pending");
      const sourceLabel = entry.entry_source==="provisional" ? t("entrySourceProvisional") : t("entrySourceTeamRegistration");
      const rosterText = entry.linked_team_id
        ? t("entryRosterReceived")
        : t("entryRosterDue",{date:new Date(entry.roster_due_date+"T00:00:00").toLocaleDateString(currentLanguage==="hi"?"hi-IN":"en-IN")});
      const entryPayments = adminEntryPayments.filter(payment=>String(payment.entry_id)===String(entry.id) && payment.payment_status==="received");
      const roshanReceived=entryPayments.filter(payment=>payment.collector==="Roshan Vyas").reduce((total,payment)=>total+Number(payment.amount||0),0);
      const sanjayReceived=entryPayments.filter(payment=>payment.collector==="Sanjay Pushkarna").reduce((total,payment)=>total+Number(payment.amount||0),0);
      const entryRisks = Array.isArray(entry.organiser_risks) ? entry.organiser_risks : [];
      const riskTotal = Number(entry.organiser_risk_total || 0);
      const roshanRisk = entryRisks.filter(risk=>risk.responsible_organiser==="Roshan Vyas").reduce((sum,risk)=>sum+Number(risk.outstanding_amount||0),0);
      const sanjayRisk = entryRisks.filter(risk=>risk.responsible_organiser==="Sanjay Pushkarna").reduce((sum,risk)=>sum+Number(risk.outstanding_amount||0),0);
      const unassignedRiskBalance = Math.max(0,Number(entry.balance_due||0)-riskTotal);
      const riskSummaryHtml = riskTotal > 0
        ? '<div class="entry-risk-summary"><strong>' + escapeHtml(t("entryRiskSummaryLabel")) + ': ' + formatEntryCurrency(riskTotal) + '</strong><small>Roshan: ' + formatEntryCurrency(roshanRisk) + ' • Sanjay: ' + formatEntryCurrency(sanjayRisk) + '</small></div>'
        : '';
      const riskAssignmentHtml = unassignedRiskBalance > 0 && Number(entry.entry_fee||0) > 0
        ? '<div class="entry-risk-control"><select data-entry-risk-owner="' + escapeHtml(entry.id) + '" aria-label="' + escapeHtml(t("entryRiskOwnerPlaceholder")) + '"><option value="">' + escapeHtml(t("entryRiskOwnerPlaceholder")) + '</option><option value="Roshan Vyas">Roshan Vyas</option><option value="Sanjay Pushkarna">Sanjay Pushkarna</option></select><label class="entry-risk-amount-field"><span>' + escapeHtml(t("entryRiskAmountLabel")) + '</span><input data-entry-risk-amount="' + escapeHtml(entry.id) + '" type="number" min="0.01" step="0.01" max="' + unassignedRiskBalance.toFixed(2) + '" value="' + unassignedRiskBalance.toFixed(2) + '" aria-label="' + escapeHtml(t("entryRiskAmountLabel")) + '"></label><button type="button" class="small outline" data-add-entry-risk="' + escapeHtml(entry.id) + '">' + escapeHtml(t("entryRiskAssign")) + '</button></div>'
        : '';
      return '<article class="entry-register-card">' +
        '<div class="entry-register-card-main"><div class="entry-register-card-title"><strong>' +
          escapeHtml(directoryText(entry.team_name)) + '</strong><span class="entry-sport-tag">' + escapeHtml(displaySport(entry.sport)) + '</span><span class="entry-source-tag">' + escapeHtml(sourceLabel) + '</span></div>' +
          '<p>' + escapeHtml(directoryText(entry.village || "—")) + (entry.contact_name ? ' • '+escapeHtml(directoryText(entry.contact_name)) : '') +
          (entry.contact_phone ? ' • '+escapeHtml(entry.contact_phone) : '') + '</p>' +
          '<div class="entry-status-line"><span class="verification-state ' + statusClass + '">' +
          escapeHtml(entryStatusLabel(entry.payment_status)) + '</span><span class="entry-roster-state">' + escapeHtml(rosterText) + '</span></div>' +
           (entry.legacy_payment_unreconciled ? '<small class="entry-legacy-reconcile-note">' + escapeHtml(t("entryPaymentLegacyUnreconciled")) + '</small>' : '') +
          '<div class="entry-amount-grid"><span>' + escapeHtml(t("entryFeeLabel")) + '<strong>' + formatEntryCurrency(entry.entry_fee) + '</strong></span>' +
          '<span>' + escapeHtml(t("entryReceivedLabel")) + '<strong>' + formatEntryCurrency(entry.payment_received_total) + '</strong></span>' +
          '<span>' + escapeHtml(t("entryBalanceLabel")) + '<strong>' + formatEntryCurrency(entry.balance_due) + '</strong></span></div>' +
          '<small>' + escapeHtml(t("entryRoshan")) + ': ' + formatEntryCurrency(roshanReceived) +
          ' • ' + escapeHtml(t("entrySanjay")) + ': ' + formatEntryCurrency(sanjayReceived) + '</small>' +
          riskSummaryHtml + riskAssignmentHtml +
          (entry.notes ? '<p class="entry-register-notes">' + escapeHtml(entry.notes) + '</p>' : '') +
          linkedTeam + '</div>' +
        '<div class="entry-register-card-side"><small>' + escapeHtml(t("entryCreatedAt")) + ': ' + escapeHtml(formatVerificationTimestamp(entry.created_at)) + '</small>' +
        (entry.entry_fee>0 && entry.balance_due>0 ? '<button type="button" class="small primary" data-select-entry-payment="' + escapeHtml(entry.id) + '">' + escapeHtml(t("entryPaymentSubmit")) + '</button>' : '') +
        (entry.entry_source==="provisional" && !entry.linked_team_id && Number(entry.payment_received_total||0)===0
          ? '<button type="button" class="small danger-button" data-withdraw-entry="' + escapeHtml(entry.id) + '">' + escapeHtml(t("entryCloseDuplicate")) + '</button>'
          : '') +
        '</div></article>';
    }).join("");
  }

  const paymentSelect = $("#entryPaymentEntry");
  if (paymentSelect) {
    const selected = paymentSelect.value;
    const payableEntries = activeEntries.filter(entry=>Number(entry.balance_due)>0 && Number(entry.entry_fee)>0);
    paymentSelect.innerHTML = '<option value="">' + escapeHtml(t(payableEntries.length ? "entrySelectPlaceholder" : "entryEmpty")) + '</option>' +
      payableEntries.map(entry => '<option value="' + escapeHtml(entry.id) + '">' +
        escapeHtml(directoryText(entry.team_name) + " • " + displaySport(entry.sport) + " • " + t("entryBalanceLabel") + " " + formatEntryCurrency(entry.balance_due)) +
        '</option>').join("");
    if (payableEntries.some(entry=>String(entry.id)===String(selected))) paymentSelect.value=selected;
  }
  const unassignedList = $("#unassignedEntryPaymentsList");
  if (unassignedList) {
    const unassignedPayments = adminEntryPayments.filter(payment =>
      !payment.entry_id && payment.payment_status === "received"
    );
    if (!unassignedPayments.length) {
      unassignedList.innerHTML = '<p class="muted">' + escapeHtml(t("entryUnassignedEmpty")) + '</p>';
    } else {
      unassignedList.innerHTML = '<table class="entry-payments-table"><thead><tr>' +
        ["entryTableDate","entryUnassignedTeamNameLabel","entryTableSport","entryTableAmount","entryTableCollector","entryTableMode"].map(key =>
          '<th>' + escapeHtml(t(key)) + '</th>'
        ).join("") +
        '<th>' + escapeHtml(t("entryUnassignedSelectTeam")) + '</th></tr></thead><tbody>' +
        unassignedPayments.map(payment => {
          const referenceName = String(payment.team_name || "").trim().toLocaleLowerCase("en-IN");
          const targets = activeEntries.filter(entry =>
            entry.entry_source === "team_registration" &&
            Boolean(entry.linked_team_id) &&
            entry.linked_team_status === "Pending" &&
            entry.sport === payment.sport &&
            Number(entry.entry_fee) > 0 &&
            Number(entry.balance_due) > 0 &&
            !entry.legacy_payment_unreconciled
          ).sort((a,b) => {
            const aMatch = String(a.linked_team_name || a.team_name || "").trim().toLocaleLowerCase("en-IN") === referenceName ? 0 : 1;
            const bMatch = String(b.linked_team_name || b.team_name || "").trim().toLocaleLowerCase("en-IN") === referenceName ? 0 : 1;
            return aMatch - bMatch;
          });
          const assignmentControl = targets.length
            ? '<div class="entry-link-row"><select data-unassigned-entry-select="' + escapeHtml(payment.id) + '">' +
              '<option value="">' + escapeHtml(t("entryUnassignedSelectTeam")) + '</option>' +
              targets.map(entry =>
                '<option value="' + escapeHtml(entry.id) + '">' +
                escapeHtml(directoryText(entry.linked_team_name || entry.team_name) + (entry.village ? " • " + directoryText(entry.village) : "") +
                  " • " + t("entryBalanceLabel") + " " + formatEntryCurrency(entry.balance_due)) +
                '</option>'
              ).join("") +
              '</select><button type="button" class="small primary" data-assign-unassigned-payment="' +
              escapeHtml(payment.id) + '">' + escapeHtml(t("entryUnassignedAssignButton")) + '</button></div>'
            : '<span class="muted">' + escapeHtml(t("entryUnassignedNoTeams")) + '</span>';
          const modeText = payment.payment_mode +
            (payment.transaction_reference ? '<small>' + escapeHtml(payment.transaction_reference) + '</small>' : '');
          return '<tr><td>' + escapeHtml(formatVerificationTimestamp(payment.received_at)) + '</td>' +
            '<td>' + escapeHtml(directoryText(payment.team_name || "—")) + '</td>' +
            '<td>' + escapeHtml(displaySport(payment.sport)) + '</td>' +
            '<td>' + formatEntryCurrency(payment.amount) + '</td>' +
            '<td>' + escapeHtml(payment.collector) + '</td><td>' + modeText + '</td>' +
            '<td class="entry-unassigned-assign-cell">' + assignmentControl + '</td></tr>';
        }).join("") + '</tbody></table>';
    }
  }

  updateEntryCreateFeeHint();
  updateEntryPaymentHint();

  const history = $("#entryPaymentsList");
  if (!history) return;
  // Keep the immutable reversed receipt in the database/audit ledger, but do not
  // show payment rows belonging to withdrawn duplicate register entries here.
  const withdrawnEntryIds = new Set(
    adminProvisionalEntries
      .filter(entry => entry.entry_status === "withdrawn")
      .map(entry => String(entry.id))
  );
  const visibleHistoryPayments = adminEntryPayments.filter(payment =>
    payment.payment_status !== "reversed" &&
    (!payment.entry_id || !withdrawnEntryIds.has(String(payment.entry_id)))
  );
  if (!visibleHistoryPayments.length) {
    history.innerHTML = '<p class="muted">' + escapeHtml(t("entryPaymentHistoryEmpty")) + '</p>';
  } else {
    history.innerHTML = '<table class="entry-payments-table"><thead><tr>' +
      ['entryTableDate','entryTableTeam','entryTableSport','entryTableAmount','entryTableCollector','entryTableMode','entryTableStatus','entryTableAction'].map(key=>'<th>'+escapeHtml(t(key))+'</th>').join("") +
      '</tr></thead><tbody>' + visibleHistoryPayments.map(payment => {
        const reversed = payment.payment_status==="reversed";
        const modeText = payment.payment_mode + (payment.transaction_reference ? '<small>'+escapeHtml(payment.transaction_reference)+'</small>' : '');
        const dateText = formatVerificationTimestamp(payment.received_at);
        const convertControl = !reversed && payment.entry_id
          ? '<div class="entry-risk-convert-control"><select data-convert-risk-owner="' + escapeHtml(payment.id) + '" aria-label="' + escapeHtml(t("entryRiskOwnerPlaceholder")) + '"><option value="">' + escapeHtml(t("entryRiskOwnerPlaceholder")) + '</option><option value="Roshan Vyas">Roshan Vyas</option><option value="Sanjay Pushkarna">Sanjay Pushkarna</option></select><button type="button" class="small outline" data-convert-entry-risk="' + escapeHtml(payment.id) + '">' + escapeHtml(t("entryRiskConvert")) + '</button></div>'
          : '';
        return '<tr class="' + (reversed?'entry-payment-reversed':'') + '"><td>' + escapeHtml(dateText) + '</td>' +
          '<td>' + escapeHtml(directoryText(payment.team_name || "—")) + '</td><td>' + escapeHtml(displaySport(payment.sport)) + '</td>' +
          '<td>' + formatEntryCurrency(payment.amount) + '</td><td>' + escapeHtml(payment.collector) + '</td>' +
          '<td>' + modeText + '</td><td>' + escapeHtml(t(reversed?"entryPaymentReversed":"entryPaymentReceived")) +
          (reversed && payment.reversal_reason ? '<small>'+escapeHtml(payment.reversal_reason)+'</small>' : '') + '</td><td>' +
          (!reversed ? '<div class="entry-payment-actions"><button type="button" class="small danger-button" data-reverse-entry-payment="' + escapeHtml(payment.id) + '">' +
            escapeHtml(t("entryReversePayment")) + '</button>' + convertControl + '</div>' : '—') + '</td></tr>';
      }).join("") + '</tbody></table>';
  }

  const riskHistory = $("#entryOrganiserRisksList");
  if (riskHistory) {
    if (!adminEntryRisks.length) {
      riskHistory.innerHTML = '<p class="muted">' + escapeHtml(t("entryRiskHistoryEmpty")) + '</p>';
    } else {
      riskHistory.innerHTML = '<table class="entry-payments-table"><thead><tr>' +
        ['entryTableDate','entryTableTeam','entryTableSport','entryTableAmount','entryRiskResponsible','entryRiskRemaining','entryTableStatus'].map(key=>'<th>'+escapeHtml(t(key))+'</th>').join('') +
        '</tr></thead><tbody>' + adminEntryRisks.map(risk => {
          const settled = risk.status === "settled";
          return '<tr class="' + (settled ? 'entry-risk-settled' : 'entry-risk-open') + '">' +
            '<td>' + escapeHtml(formatVerificationTimestamp(risk.created_at)) + '</td>' +
            '<td>' + escapeHtml(directoryText(risk.team_name || "—")) + (risk.source_payment_id ? '<small>' + escapeHtml(t("entryRiskSourceReceipt")) + '</small>' : '') + '</td>' +
            '<td>' + escapeHtml(displaySport(risk.sport)) + '</td>' +
            '<td>' + formatEntryCurrency(risk.amount) + '</td>' +
            '<td>' + escapeHtml(risk.responsible_organiser) + '</td>' +
            '<td>' + formatEntryCurrency(risk.outstanding_amount) + '</td>' +
            '<td>' + escapeHtml(t(settled ? "entryRiskSettled" : "entryRiskOutstanding")) +
              (risk.notes ? '<small>' + escapeHtml(risk.notes) + '</small>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
  }
  setDefaultEntryPaymentDate();
}

async function createProvisionalEntry(event) {
  event.preventDefault();
  if (!isAdmin) return;
  const form = $("#entryCreateForm");
  const button = form.querySelector('[type="submit"]');
  setBusy(button,true,t("entryCreating"));
  try {
    const {error} = await supabaseClient.rpc("ppl_admin_entry_create",{
      p_sport:$("#provisionalSport").value,
      p_team_name:$("#provisionalTeamName").value.trim(),
      p_village:$("#provisionalVillage").value.trim() || null,
      p_contact_name:$("#provisionalContactName").value.trim() || null,
      p_contact_phone:$("#provisionalContactPhone").value.trim() || null,
      p_notes:$("#provisionalNotes").value.trim() || null
    });
    if(error) throw error;
    form.reset();
    updateEntryCreateFeeHint();
    await loadAdmin();
    showMessage("#entryCreateFeedback",t("entryCreated"));
  } catch(error) {
    showMessage("#entryCreateFeedback",t("entryCreateFailed")+(error.message||""),true);
  } finally {
    if(button?.isConnected) setBusy(button,false);
  }
}

async function createGirlsTeamWithPendingRoster(event) {
  event.preventDefault();
  if (!isAdmin) return;
  const form = $("#adminGirlsPendingTeamForm");
  const button = $("#girlsPendingTeamSubmit");
  const phone = normalisePhone($("#girlsPendingCaptainPhone").value);
  if (!phone) {
    showMessage("#girlsPendingTeamFeedback", t("adminMobileError"), true);
    return;
  }
  if (!isValidFatherName($("#girlsPendingCaptainFather").value.trim())) {
    showMessage("#girlsPendingTeamFeedback", t("invalidFatherName"), true);
    return;
  }
  setBusy(button,true,t("girlsPendingTeamCreating"));
  try {
    const {data,error} = await supabaseClient.rpc("ppl_admin_create_girls_team_pending_roster",{
      p_team_name:$("#girlsPendingTeamName").value.trim(),
      p_village:$("#girlsPendingVillage").value.trim(),
      p_captain_name:$("#girlsPendingCaptainName").value.trim(),
      p_captain_father_name:$("#girlsPendingCaptainFather").value.trim(),
      p_captain_phone:phone
    });
    if (error) throw error;
    form.reset();
    await loadAdmin();
    await loadPublicData();
    showMessage("#girlsPendingTeamFeedback",t("girlsPendingTeamCreated"));
    $("#adminManageSport").value = "Volleyball-Girls";
    $("#adminStatus").value = "Confirmed";
    activeAdminQuickFilter = "all";
    renderAdminDirectory();
  } catch(error) {
    showMessage("#girlsPendingTeamFeedback",t("girlsPendingTeamFailed") + (error.message || ""),true);
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function setGirlsPlayerListReceived(teamId, received, button = null) {
  if (!isAdmin) return;
  const team = adminDirectoryTeams.find(item => String(item.id) === String(teamId));
  if (!team || team.sport !== "Volleyball-Girls") return;
  const players = adminDirectoryPlayers.filter(item => String(item.team_id) === String(teamId));
  if (received && players.length < minimumPlayersForSport("Volleyball-Girls") - 1) {
    showMessage("#adminVerificationMessage",t("girlsRosterNeedPlayers"),true);
    return;
  }
  if (received && !window.confirm(t("girlsRosterMarkReceived") + "?")) return;
  setBusy(button,true,t("savingChanges"));
  try {
    const {error} = await supabaseClient.rpc("ppl_admin_set_girls_player_list_received",{
      p_team_id:teamId,
      p_received:received
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#adminVerificationMessage",t(received ? "girlsRosterMarkReceivedDone" : "girlsRosterMarkPendingDone"));
  } catch(error) {
    showMessage("#adminVerificationMessage",t("girlsRosterMarkFailed") + (error.message || ""),true);
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function recordProvisionalEntryPayment(event) {
  event.preventDefault();
  if (!isAdmin) return;
  const allocation = $("#entryPaymentAllocation")?.value || "assigned";
  const unassigned = allocation === "unassigned";
  const entryId = $("#entryPaymentEntry").value;
  const sport = $("#entryPaymentSport")?.value || "";
  const teamName = $("#entryPaymentUnassignedTeamName")?.value.trim() || "";
  const receivedAt = $("#entryPaymentReceivedAt").value;
  if ((!unassigned && !entryId) || (unassigned && (!sport || !teamName)) || !receivedAt) {
    showMessage("#entryPaymentFeedback",t("entryPaymentSaveFailed") +
      (unassigned ? (!sport ? t("entryUnassignedSportLabel") : t("entryUnassignedTeamNameRequired")) : t("entrySelectPlaceholder")),true);
    return;
  }
  const date = new Date(receivedAt);
  if (Number.isNaN(date.getTime())) {
    showMessage("#entryPaymentFeedback",t("entryPaymentSaveFailed")+t("entryPaymentDateLabel"),true);
    return;
  }
  const button = $("#entryPaymentForm").querySelector('[type="submit"]');
  setBusy(button,true,t("entryPaymentSaving"));
  try {
    const commonPaymentDetails = {
      p_amount:Number($("#entryPaymentAmount").value),
      p_collector:$("#entryPaymentCollector").value,
      p_payment_mode:$("#entryPaymentMode").value,
      p_transaction_reference:$("#entryPaymentReference").value.trim() || null,
      p_received_at:date.toISOString(),
      p_notes:$("#entryPaymentNotes").value.trim() || null
    };
    const {error} = unassigned
      ? await supabaseClient.rpc("ppl_admin_entry_record_unassigned_payment",{
          p_sport:sport,
          p_team_name:teamName,
          ...commonPaymentDetails
        })
      : await supabaseClient.rpc("ppl_admin_entry_record_payment",{
          p_entry_id:entryId,
          ...commonPaymentDetails
        });
    if (error) throw error;

    $("#entryPaymentAmount").value = "";
    $("#entryPaymentUnassignedTeamName").value = "";
    $("#entryPaymentReference").value = "";
    $("#entryPaymentNotes").value = "";
    $("#entryPaymentCollector").value = "";
    $("#entryPaymentMode").value = "";
    $("#entryPaymentAllocation").value = "assigned";
    $("#entryPaymentSport").value = "";
    await loadAdmin();
    await loadPublicData();
    updateEntryPaymentHint();
    showMessage("#entryPaymentFeedback",t(unassigned ? "entryUnassignedPaymentSaved" : "entryPaymentSaved"));
  } catch(error) {
    showMessage("#entryPaymentFeedback",t("entryPaymentSaveFailed")+(error.message||""),true);
  } finally {
    if(button?.isConnected) setBusy(button,false);
  }
}

async function assignUnassignedEntryPayment(paymentId) {
  if (!isAdmin) return;
  const select = $('[data-unassigned-entry-select="' + CSS.escape(paymentId) + '"]');
  const entryId = select?.value || "";
  if (!entryId) {
    showMessage("#entryPaymentFeedback",t("entryUnassignedAssignFailed") + t("entryUnassignedSelectTeam"),true);
    return;
  }
  const button = $('[data-assign-unassigned-payment="' + CSS.escape(paymentId) + '"]');
  setBusy(button,true,t("entryUnassignedAssigning"));
  try {
    const {error} = await supabaseClient.rpc("ppl_admin_entry_assign_unassigned_payment",{
      p_payment_id:paymentId,
      p_entry_id:entryId
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#entryPaymentFeedback",t("entryUnassignedAssignSuccess"));
  } catch(error) {
    showMessage("#entryPaymentFeedback",t("entryUnassignedAssignFailed") + (error.message || ""),true);
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function assignEntryOrganiserRisk(entryId) {
  if (!isAdmin) return;
  const ownerSelect = $('[data-entry-risk-owner="' + CSS.escape(entryId) + '"]');
  const amountInput = $('[data-entry-risk-amount="' + CSS.escape(entryId) + '"]');
  const responsible = ownerSelect?.value || "";
  const amount = Number(amountInput?.value || 0);
  if (!responsible) {
    showMessage("#entryPaymentFeedback", t("entryRiskAssignFailed") + t("entryRiskOwnerPlaceholder"), true);
    return;
  }
  const button = $('[data-add-entry-risk="' + CSS.escape(entryId) + '"]');
  setBusy(button, true, t("entryRiskAssigning"));
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_entry_add_organiser_risk", {
      p_entry_id: entryId,
      p_amount: amount,
      p_responsible_organiser: responsible,
      p_notes: null
    });
    if (error) throw error;
    await loadAdmin();
    showMessage("#entryPaymentFeedback", t("entryRiskAssigned"));
  } catch (error) {
    showMessage("#entryPaymentFeedback", t("entryRiskAssignFailed") + (error.message || ""), true);
  } finally {
    if (button?.isConnected) setBusy(button, false);
  }
}

async function convertEntryPaymentToOrganiserRisk(paymentId) {
  if (!isAdmin) return;
  const ownerSelect = $('[data-convert-risk-owner="' + CSS.escape(paymentId) + '"]');
  const responsible = ownerSelect?.value || "";
  const payment = adminEntryPayments.find(item => String(item.id) === String(paymentId));
  if (!payment || payment.payment_status !== "received" || !payment.entry_id) return;
  if (!responsible) {
    showMessage("#entryPaymentFeedback", t("entryRiskConvertFailed") + t("entryRiskOwnerPlaceholder"), true);
    return;
  }
  const confirmText = t("entryRiskConvertConfirm", {
    amount: formatEntryCurrency(payment.amount),
    owner: responsible
  });
  if (!window.confirm(confirmText)) return;
  const button = $('[data-convert-entry-risk="' + CSS.escape(paymentId) + '"]');
  setBusy(button, true, t("entryRiskAssigning"));
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_entry_convert_payment_to_organiser_risk", {
      p_payment_id: paymentId,
      p_responsible_organiser: responsible,
      p_notes: null
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#entryPaymentFeedback", t("entryRiskConverted"));
  } catch (error) {
    showMessage("#entryPaymentFeedback", t("entryRiskConvertFailed") + (error.message || ""), true);
  } finally {
    if (button?.isConnected) setBusy(button, false);
  }
}

async function linkProvisionalEntryTeam(entryId) {
  if(!isAdmin) return;
  const select=$('[data-entry-team-select="'+CSS.escape(entryId)+'"]');
  const teamId=select?.value || "";
  if(!teamId) {
    showMessage("#entryCreateFeedback",t("entryLinkFailed")+t("entrySelectTeamToLink"),true);
    return;
  }
  const button=$('[data-link-entry-team="'+CSS.escape(entryId)+'"]');
  setBusy(button,true,t("entryLinking"));
  try {
    const {error}=await supabaseClient.rpc("ppl_admin_entry_link_team",{p_entry_id:entryId,p_team_id:teamId});
    if(error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#entryCreateFeedback",t("entryLinkSuccess"));
  } catch(error) {
    showMessage("#entryCreateFeedback",t("entryLinkFailed")+(error.message||""),true);
  } finally {
    if(button?.isConnected) setBusy(button,false);
  }
}

async function withdrawProvisionalEntry(entryId) {
  if (!isAdmin) return;
  const entry = adminProvisionalEntries.find(item => String(item.id) === String(entryId));
  if (!entry || entry.entry_source !== "provisional" || entry.linked_team_id ||
      Number(entry.payment_received_total || 0) > 0) return;
  if (!window.confirm(t("entryCloseDuplicateConfirm"))) return;
  const button = $('[data-withdraw-entry="' + CSS.escape(entryId) + '"]');
  setBusy(button, true, t("savingChanges"));
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_entry_withdraw", {
      p_entry_id: entryId,
      p_reason: "Duplicate provisional reservation; full team registration and its payment ledger are already recorded."
    });
    if (error) throw error;
    await loadAdmin();
    showMessage("#entryPaymentFeedback", t("entryCloseDuplicateDone"));
  } catch (error) {
    showMessage("#entryPaymentFeedback", t("entryCloseDuplicateFailed") + (error.message || ""), true);
  } finally {
    if (button?.isConnected) setBusy(button, false);
  }
}

async function reverseProvisionalEntryPayment(paymentId) {
  if(!isAdmin) return;
  const reason=window.prompt(t("entryReversePrompt"));
  if(!reason || reason.trim().length<3) return;
  if(!window.confirm(t("entryReverseConfirm"))) return;
  try {
    const {error}=await supabaseClient.rpc("ppl_admin_entry_reverse_payment",{p_payment_id:paymentId,p_reason:reason.trim()});
    if(error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#entryPaymentFeedback",t("entryReverseDone"));
  } catch(error) {
    showMessage("#entryPaymentFeedback",t("entryReverseFailed")+(error.message||""),true);
  }
}

async function refreshAdminEntryRegister() {
  const button=$("#refreshEntryRegister");
  setBusy(button,true,t("entryCreating"));
  try {
    const refreshed=await loadAdmin();
    if(!refreshed) throw new Error(t("loadFailed"));
  } catch(error) {
    showMessage("#entryPaymentFeedback",error.message || t("loadFailed"),true);
  } finally {
    if(button?.isConnected) setBusy(button,false);
  }
}

function closeAdminEditor() {
  const editor = $("#adminEditor");
  editor.hidden = true;
  editor.innerHTML = "";
}

function renderAdminEditorField(label, id, value, maxLength, type = "text", required = true) {
  return '<label>' + escapeHtml(label) + '<input id="' + id + '" type="' + type + '" value="' +
    escapeHtml(value || "") + '" maxlength="' + maxLength + '"' + (required ? ' required' : '') + '></label>';
}

function openAdminTeamEditor(teamId) {
  const team = adminDirectoryTeams.find((item) => String(item.id) === String(teamId));
  if (!team || !isAdmin) return;
  const editor = $("#adminEditor");
  editor.hidden = false;
  editor.innerHTML = '<h3>' + escapeHtml(t("adminEditorTeamTitle")) + '</h3><p class="muted smalltext">' +
    escapeHtml(t("adminOriginalTextNote")) + '</p><form id="adminTeamEditForm">' +
    renderAdminEditorField(t("adminTeamName"),"adminEditTeamName",team.team_name,80) +
    '<label>' + escapeHtml(t("adminTeamSport")) + '<select id="adminEditTeamSport" required>' +
    ['Cricket','Volleyball','Shooting Ball','Volleyball-Girls'].map((sport) => '<option value="' + sport + '"' +
      (team.sport === sport ? ' selected' : '') + '>' + escapeHtml(displaySport(sport)) + '</option>').join("") + '</select></label>' +
    renderAdminEditorField(t("adminCaptainName"),"adminEditCaptainName",team.captain_name,100) +
    renderAdminEditorField(t("adminCaptainFatherName"),"adminEditCaptainFather",team.captain_father_name,100) +
    renderAdminEditorField(t("adminVillage"),"adminEditTeamVillage",team.village,80) +
    renderAdminEditorField(t("adminCaptainMobile"),"adminEditCaptainPhone",team.captain_phone,18,"tel") +
    '<label>' + escapeHtml(t("adminStatusLabel")) + '<select id="adminEditTeamStatus">' +
    ['Pending','Confirmed','Rejected'].map((value) => '<option value="' + value + '"' +
      (team.status === value ? ' selected' : '') + '>' + escapeHtml(displayStatus(value)) + '</option>').join("") + '</select></label>' +
    '<div class="admin-editor-actions"><button type="submit" class="primary small">' + escapeHtml(t("adminSave")) +
    '</button><button type="button" class="outline small" data-admin-cancel>' + escapeHtml(t("adminCancel")) +
    '</button></div><p id="adminEditorMessage" class="message" aria-live="polite"></p></form>';
  editor.dataset.recordId = String(team.id);
  editor.dataset.recordType = "team";
  editor.scrollIntoView({behavior:"smooth",block:"start"});
}

function openAdminPlayerEditor(playerId) {
  const player = adminDirectoryPlayers.find((item) => String(item.id) === String(playerId));
  if (!player || !isAdmin) return;
  const editor = $("#adminEditor");
  editor.hidden = false;
  editor.innerHTML = '<h3>' + escapeHtml(t("adminEditorPlayerTitle")) + '</h3><p class="muted smalltext">' +
    escapeHtml(directoryText(player.team_name)) + ' • ' + escapeHtml(displaySport(player.sport)) + '</p><p class="muted smalltext">' +
    escapeHtml(t("adminOriginalTextNote")) + '</p><form id="adminPlayerEditForm">' +
    renderAdminEditorField(t("adminPlayerName"),"adminEditPlayerName",player.name,100) +
    renderAdminEditorField(t("adminFatherName"),"adminEditPlayerFather",player.father_name,100) +
    renderAdminEditorField(t("adminVillage"),"adminEditPlayerVillage",player.village,80) +
    renderAdminEditorField(t("adminPlayerMobile"),"adminEditPlayerMobile",player.mobile||"",18,"tel",false) +
    '<div class="admin-editor-actions"><button type="submit" class="primary small">' + escapeHtml(t("adminSave")) +
    '</button><button type="button" class="outline small" data-admin-cancel>' + escapeHtml(t("adminCancel")) +
    '</button></div><p id="adminEditorMessage" class="message" aria-live="polite"></p></form>';
  editor.dataset.recordId = String(player.id);
  editor.dataset.recordType = "player";
  editor.scrollIntoView({behavior:"smooth",block:"start"});
}

function openAdminAddPlayerEditor(teamId) {
  if (!isAdmin) return;
  const team = adminDirectoryTeams.find(item => String(item.id) === String(teamId));
  if (!team || team.status === "Rejected") return;

  const editor = $("#adminEditor");
  editor.hidden = false;
  editor.innerHTML =
    '<h3>' + escapeHtml(t("adminAddPlayersTitle")) + '</h3>' +
    '<p class="muted smalltext"><strong>' + escapeHtml(directoryText(team.team_name)) + '</strong> • ' +
      escapeHtml(displaySport(team.sport)) + '</p>' +
    '<p class="muted smalltext">' + escapeHtml(t("adminAddPlayersHint")) + '</p>' +
    '<form id="adminAddPlayersForm">' +
      '<div id="adminAddPlayerRows" class="admin-add-player-rows"></div>' +
      '<div class="admin-editor-actions">' +
        '<button type="button" class="outline small" data-admin-add-player-row>' + escapeHtml(t("adminAddAnotherPlayer")) + '</button>' +
        '<button type="submit" class="primary small">' + escapeHtml(t("adminSave")) + '</button>' +
        '<button type="button" class="outline small" data-admin-cancel>' + escapeHtml(t("adminCancel")) + '</button>' +
      '</div>' +
      '<p id="adminEditorMessage" class="message" aria-live="polite"></p>' +
    '</form>';
  editor.dataset.recordId = String(team.id);
  editor.dataset.recordType = "add-players";
  addAdminNewPlayerRow(team.sport);
  editor.scrollIntoView({behavior:"smooth",block:"start"});
}

function addAdminNewPlayerRow(sport) {
  const container = $("#adminAddPlayerRows");
  if (!container) return;
  const teamId = $("#adminEditor")?.dataset.recordId || "";
  const existingCount = adminDirectoryPlayers.filter(player => String(player.team_id) === String(teamId)).length;
  if (existingCount + container.children.length >= 40) {
    const message = $("#adminEditorMessage");
    if (message) {
      message.textContent = t("adminMaxPlayersReached");
      message.classList.add("error");
    }
    return;
  }

  const row = document.createElement("div");
  row.className = "admin-add-player-row";
  const fields = [
    [t("adminPlayerName"),"name","admin-new-player-name",100,true],
    [t("adminFatherName"),"father_name","admin-new-player-father",100,true],
    [t("adminVillage"),"village","admin-new-player-village",80,true],
    [t("adminPlayerMobile"),"mobile","admin-new-player-mobile",18,sport === "Cricket"]
  ];
  fields.forEach(([label,key,className,maxLength,required]) => {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const input = document.createElement("input");
    input.type = key === "mobile" ? "tel" : "text";
    input.className = className;
    input.maxLength = maxLength;
    input.autocomplete = "off";
    if (key === "mobile") input.inputMode = "tel";
    if (required) input.required = true;
    wrapper.append(input);
    row.append(wrapper);
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.textContent = "×";
  remove.title = t("removePlayer");
  remove.setAttribute("aria-label",t("removePlayer"));
  remove.addEventListener("click",() => {
    if (container.children.length > 1) row.remove();
  });
  row.append(remove);
  container.append(row);
}

async function submitAdminAddPlayers(event) {
  event.preventDefault();
  if (!isAdmin) return;

  const teamId = $("#adminEditor").dataset.recordId;
  const team = adminDirectoryTeams.find(item => String(item.id) === String(teamId));
  if (!team || team.status === "Rejected") return;

  const rows = $$("#adminAddPlayerRows .admin-add-player-row");
  const players = rows.map(row => ({
    name: row.querySelector(".admin-new-player-name")?.value.trim() || "",
    father_name: row.querySelector(".admin-new-player-father")?.value.trim() || "",
    village: row.querySelector(".admin-new-player-village")?.value.trim() || "",
    mobile: rawMobileDigits(row.querySelector(".admin-new-player-mobile")?.value || "")
  }));

  if (!players.length || players.some(player =>
    !player.name || player.name.length < 2 ||
    !player.father_name || player.father_name.length < 2 ||
    !player.village || player.village.length < 2
  )) {
    $("#adminEditorMessage").textContent = t("completeAllPlayerDetails");
    $("#adminEditorMessage").classList.add("error");
    return;
  }
  if (players.some(player => !isValidFatherName(player.father_name))) {
    $("#adminEditorMessage").textContent = t("invalidFatherName");
    $("#adminEditorMessage").classList.add("error");
    return;
  }

  const invalidMobile = players.find(player =>
    (team.sport === "Cricket" && !player.mobile) ||
    (player.mobile && !isValidPlayerMobile(player.mobile))
  );
  if (invalidMobile) {
    $("#adminEditorMessage").textContent = team.sport === "Cricket" && !invalidMobile.mobile
      ? t("cricketEveryMobile")
      : t("adminPlayerMobileError");
    $("#adminEditorMessage").classList.add("error");
    return;
  }

  const existingTeamPlayers = adminDirectoryPlayers.filter(player => String(player.team_id) === String(team.id));
  if (existingTeamPlayers.length + players.length > 40) {
    $("#adminEditorMessage").textContent = t("adminMaxPlayersReached");
    $("#adminEditorMessage").classList.add("error");
    return;
  }
  const existingPlayers = existingTeamPlayers.map(player => ({name:player.name,mobile:player.mobile || ""}));
  const mobileIssue = findRosterMobileIssue(
    [...existingPlayers,...players],
    team.captain_phone,
    team.captain_name
  );
  if (mobileIssue) {
    $("#adminEditorMessage").textContent = rosterMobileIssueText(mobileIssue);
    $("#adminEditorMessage").classList.add("error");
    return;
  }

  const button = event.submitter || event.target.querySelector('button[type="submit"]');
  setBusy(button,true,t("savingChanges"));
  try {
    const {data,error} = await supabaseClient.rpc("ppl_admin_add_players_to_team",{
      p_team_id:team.id,
      p_players:players
    });
    if (error) throw error;

    closeAdminEditor();
    await loadAdmin();
    await loadPublicData();
    alert(t("adminPlayersAdded"));
  } catch(error) {
    const message = error.message || t("loadFailed");
    const output = $("#adminEditorMessage");
    if (output) {
      output.textContent = message;
      output.classList.add("error");
    }
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function submitAdminTeamEdit(event) {
  event.preventDefault();
  if (!isAdmin) return;
  const phone = normalisePhone($("#adminEditCaptainPhone").value);
  if (!phone) {
    $("#adminEditorMessage").textContent = t("adminMobileError");
    return;
  }
  const team = {
    id: $("#adminEditor").dataset.recordId, action:"UPDATE",
    team_name: $("#adminEditTeamName").value.trim(),
    sport: $("#adminEditTeamSport").value,
    captain_name: $("#adminEditCaptainName").value.trim(),
    captain_father_name: $("#adminEditCaptainFather").value.trim(),
    village: $("#adminEditTeamVillage").value.trim(),
    captain_phone: phone,
    status: $("#adminEditTeamStatus").value
  };
  if (!isValidFatherName(team.captain_father_name)) {
    $("#adminEditorMessage").textContent = t("invalidFatherName");
    $("#adminEditorMessage").classList.add("error");
    return;
  }
  const button = event.submitter || event.target.querySelector('button[type="submit"]');
  setBusy(button,true,t("savingChanges"));
  try {
    const {error} = await supabaseClient.rpc("ppl_admin_sheet_apply",{
      p_team_changes:[team],p_player_changes:[],p_fixture_changes:[],p_result_changes:[],p_announcement_changes:[]
    });
    if (error) throw error;
    closeAdminEditor();
    await loadAdmin();
    await loadPublicData();
    alert(t("adminSaveSuccess"));
  } catch(error) {
    $("#adminEditorMessage").textContent = error.message || t("loadFailed");
    $("#adminEditorMessage").classList.add("error");
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function submitAdminPlayerEdit(event) {
  event.preventDefault();
  if (!isAdmin) return;
  const mobileRaw = $("#adminEditPlayerMobile").value.trim();
  if (mobileRaw && !isValidPlayerMobile(mobileRaw)) {
    $("#adminEditorMessage").textContent = t("adminPlayerMobileError");
    return;
  }
  const player = {
    id: $("#adminEditor").dataset.recordId, action:"UPDATE",
    name: $("#adminEditPlayerName").value.trim(),
    father_name: $("#adminEditPlayerFather").value.trim(),
    village: $("#adminEditPlayerVillage").value.trim(),
    mobile: mobileRaw ? (normalisePhone(mobileRaw) || mobileRaw) : ""
  };
  if (!isValidFatherName(player.father_name)) {
    $("#adminEditorMessage").textContent = t("invalidFatherName");
    $("#adminEditorMessage").classList.add("error");
    return;
  }
  const button = event.submitter || event.target.querySelector('button[type="submit"]');
  setBusy(button,true,t("savingChanges"));
  try {
    const {error} = await supabaseClient.rpc("ppl_admin_sheet_apply",{
      p_team_changes:[],p_player_changes:[player],p_fixture_changes:[],p_result_changes:[],p_announcement_changes:[]
    });
    if (error) throw error;
    closeAdminEditor();
    await loadAdmin();
    await loadPublicData();
    alert(t("adminSaveSuccess"));
  } catch(error) {
    $("#adminEditorMessage").textContent = error.message || t("loadFailed");
    $("#adminEditorMessage").classList.add("error");
  } finally {
    if (button?.isConnected) setBusy(button,false);
  }
}

async function deleteAdminPlayer(playerId) {
  if (!isAdmin) return;
  if (!window.confirm(t("adminDeletePlayerConfirm"))) return;
  const {error} = await supabaseClient.rpc("ppl_admin_sheet_apply",{
    p_team_changes:[],p_player_changes:[{id:playerId,action:"DELETE"}],
    p_fixture_changes:[],p_result_changes:[],p_announcement_changes:[]
  });
  if (error) {
    alert(error.message);
    return;
  }
  closeAdminEditor();
  await loadAdmin();
  await loadPublicData();
  // Rebuild the objection register immediately so a team that falls below
  // its sport minimum appears as a team-level case after this deletion.
  await buildParganaObjectionRegister();
  alert(t("adminPlayerDeleteSuccess"));
}



function renderAdminDuplicateQueue() {
  const pending = Array.isArray(adminPendingDuplicateFlags) ? adminPendingDuplicateFlags : [];
  renderAdminPendingReviewAlerts();
  const list = $("#duplicateQueue");
  if (!list) return;
  list.innerHTML = pending.length ? pending.map((item) =>
    '<article class="duplicate"><strong>' + escapeHtml(directoryText(item.submitted_name)) + ' — ' + escapeHtml(t("submittedIdentity")) + '</strong>' +
    '<p>' + escapeHtml(directoryText(item.submitted_father_name)) + ' • ' + escapeHtml(directoryText(item.submitted_village)) +
    ' • ' + escapeHtml(item.submitted_mobile || t("noMobileProvided")) + '</p>' +
    '<p><strong>' + escapeHtml(t("possibleMatch")) + '</strong> ' + escapeHtml(directoryText(item.matched_name || t("unavailable"))) +
    ' — ' + escapeHtml(directoryText(item.matched_father_name || "")) + ' • ' + escapeHtml(directoryText(item.matched_village || "")) +
    ' • ' + escapeHtml(item.matched_mobile || t("noMobileOnRecord")) + '</p>' +
    '<small>' + escapeHtml(displaySport(item.sport)) + ' • ' + escapeHtml(directoryText(item.matched_team_name || t("previousTeam"))) +
    ' • ' + escapeHtml(displayDuplicateReason(item.reason)) + ' • ' + escapeHtml(t("teamLabel")) + ' ' + escapeHtml(directoryText(item.team_name)) + '</small><div class="queue-actions">' +
    '<button class="small outline" data-flag="' + escapeHtml(item.flag_id) + '" data-resolution="Cleared">' + escapeHtml(t("markDifferent")) + '</button> ' +
    '<button class="small outline" data-flag="' + escapeHtml(item.flag_id) + '" data-resolution="Confirmed Duplicate">' + escapeHtml(t("confirmDuplicate")) + '</button>' +
    '</div></article>'
  ).join("") : '<p>' + escapeHtml(t("noPendingDuplicates")) + '</p>';
}

async function loadDuplicateQueue() {
  if (!supabaseClient || !isAdmin) return;
  const translationsLoaded = await loadAdminTranslations();
  if (!translationsLoaded) {
    $("#duplicateQueue").textContent = t("adminTranslationsLoadFailed");
    return;
  }
  const { data, error } = await supabaseClient.rpc("ppl_admin_duplicate_flags", { p_team_id: null });
  if (error) {
    $("#duplicateQueue").textContent = error.message;
    return;
  }
  const pending = Array.isArray(data) ? data : [];
  adminPendingDuplicateFlags = pending;
  renderAdminDuplicateQueue();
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
  invalidateAdminDuplicateMeetingRegister();
  await loadDuplicateQueue();
  await loadAdmin();
}

async function updateCaptainVerification(teamId, verified, method = "whatsapp") {
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_set_captain_verification", {
      p_team_id: teamId,
      p_verified: verified,
      p_method: method
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#adminVerificationMessage", t(verified ? "captainVerifyDone" : "captainVerifyResetDone"));
  } catch (error) {
    alert(t("verificationUpdateFailed") + (error.message || ""));
  }
}

async function updatePaymentVerification(teamId, verified) {
  try {
    const { error } = await supabaseClient.rpc("ppl_admin_set_payment_verification", {
      p_team_id: teamId,
      p_verified: verified
    });
    if (error) throw error;
    await loadAdmin();
    await loadPublicData();
    showMessage("#adminVerificationMessage", t(verified ? "paymentVerifyDone" : "paymentVerifyResetDone"));
  } catch (error) {
    alert(t("verificationUpdateFailed") + (error.message || ""));
  }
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
  const confirmed = window.confirm(t("deleteTeamConfirm"));
  if (!confirmed) return;
  const { error } = await supabaseClient.rpc("ppl_admin_sheet_apply", {
    p_team_changes: [{ id: teamId, action: "DELETE" }],
    p_player_changes: []
  });
  if (error) {
    alert(t("deleteTeamFailed") + error.message);
    return;
  }
  await loadAdmin();
  await loadDuplicateQueue();
  await loadPublicData();
  alert(t("teamDeleted"));
}

$("#adminLoginForm").addEventListener("submit", adminLogin);
$("#enablePplPush").addEventListener("click", enablePplPushNotifications);
$("#testPplPush").addEventListener("click", testPplPushNotifications);
$("#disablePplPush").addEventListener("click", disablePplPushNotifications);
$("#organiserSessionButton").addEventListener("click", async () => {
  if (isAdmin) {
    if (supabaseClient) await supabaseClient.auth.signOut();
    setView("home");
    return;
  }
  setView("organiserLogin");
});
$("#teamForm").addEventListener("reset", () => { setTimeout(() => { $("#players").replaceChildren(); addPlayerRow(); updateRosterMobileRequirements(); }, 0); });
$("#sport").addEventListener("change", updateRosterMobileRequirements);
$("#teamForm").addEventListener("submit", submitTeam);
$("#teamForm").addEventListener("input", refreshAllMobileFeedback);
$("#captainEditForm").addEventListener("input", refreshAllMobileFeedback);
$("#captainPhone").addEventListener("input", refreshAllMobileFeedback);
$("#captainEditPhone").addEventListener("input", refreshAllMobileFeedback);

$("#loadCaptainEdit").addEventListener("click",loadCaptainEditTeam);
$("#captainEditForm").addEventListener("submit",saveCaptainEdit);
$("#addCaptainEditPlayer").addEventListener("click",()=>addCaptainEditPlayerRow());
$("#copyEditCode").addEventListener("click",copyCaptainEditCode);
$("#home .stats").addEventListener("click", (event) => {
  const button = event.target.closest("[data-open-directory-sport]");
  if (!button) return;
  const sport = button.dataset.openDirectorySport;
  if (!sport) return;
  activePublicSport = sport;
  expandAllPlayerGroups = true;
  $("#teamDirectorySearch").value = "";
  $("#playerDirectorySearch").value = "";
  $("#playerTeamFilter").value = "";
  setView("teams");
  setDirectoryView("players");
  loadDirectoryTranslations();
});
$("#directoryTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-directory-view]");
  if (button) setDirectoryView(button.dataset.directoryView);
});
$("#adminGenerateSportRosterPdf").addEventListener("click", async () => {
  if (!isAdmin) return;
  const button = $("#adminGenerateSportRosterPdf");
  setBusy(button, true, currentLanguage === "hi" ? "अनुवाद अपडेट हो रहे हैं…" : "Refreshing translations…");
  try {
    // Always load the latest saved Admin overrides/cache immediately before
    // generating the PDF, including corrections saved in another tab/session.
    const translationsLoaded = await loadAdminTranslations();
    if (!translationsLoaded) {
      showMessage("#adminSportRosterPdfFeedback",
        currentLanguage === "hi"
          ? "हिंदी अनुवाद लोड नहीं हो सके। कृपया फिर प्रयास करें।"
          : "Saved translations could not be refreshed. Please try again.",
        true
      );
      return;
    }
    const scope = $("#adminSportRosterScope")?.value || "all";
    const language = $("#adminSportRosterLanguage")?.value || "en";
    printAdminSportRoster(scope, language);
  } finally {
    setBusy(button, false);
  }
});
$("#adminPrintTournamentBrackets").addEventListener("click", async () => {
  if (!isAdmin) return;
  const button=$("#adminPrintTournamentBrackets");
  setBusy(button,true,currentLanguage==="hi"?"ब्रैकेट जाँचे जा रहे हैं…":"Checking bracket setup…");
  try {
    const loaded=await loadAdminTranslations();
    if(!loaded) {
      showMessage("#adminBracketPrintFeedback",
        currentLanguage==="hi"?"मैन्युअल अनुवाद लोड नहीं हो सके।":"Saved manual translations could not be loaded.",true);
      return;
    }
    const scope=$("#adminBracketPrintScope")?.value||"all";
    const language=$("#adminBracketPrintLanguage")?.value||"hi";
    await printAdminTournamentBrackets(scope,language);
  } finally {
    setBusy(button,false);
  }
});

function adminScheduleDateKey(value) {
  if (!value) return "__unscheduled__";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "__unscheduled__";
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function adminScheduleDateLabel(key, language) {
  if (key === "__unscheduled__") {
    return language === "hi" ? "दिनांक तय होना शेष" : "Date to be confirmed";
  }
  const parts = key.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2], 12);
  return date.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

function adminScheduleTimeLabel(value, language) {
  const raw = String(value || "").trim();
  const match = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)/);
  if (!match) return language === "hi" ? "समय तय होना शेष" : "Time to be confirmed";
  const date = new Date(2000, 0, 1, Number(match[1]), Number(match[2]));
  return date.toLocaleTimeString(language === "hi" ? "hi-IN" : "en-IN", {
    hour: "numeric", minute: "2-digit", hour12: true
  });
}

function splitAdminScheduleFixtures(items, forceTwoColumns = true) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= 1) return list.length ? [list] : [];
  // When two different grounds are already represented by the two poster
  // columns, keep small schedules together instead of splitting 2/3 matches
  // into separate one-match pages. A single-ground poster still needs two
  // balanced columns even for a small number of matches.
  if (!forceTwoColumns && list.length <= 7) return [list];
  let partCount = Math.max(2, Math.ceil(list.length / 7));
  if (partCount % 2) partCount += 1;
  partCount = Math.min(partCount, list.length);
  const parts = [];
  const baseSize = Math.floor(list.length / partCount);
  const remainder = list.length % partCount;
  let offset = 0;
  for (let index = 0; index < partCount; index += 1) {
    const size = baseSize + (index < remainder ? 1 : 0);
    if (size > 0) parts.push(list.slice(offset, offset + size));
    offset += size;
  }
  return parts;
}

function groupAdminScheduleVenueEntries(venueEntries) {
  const remaining = Array.isArray(venueEntries) ? venueEntries.slice() : [];
  const grouped = [];
  const normaliseVenue = value => String(value || "")
    .toLocaleLowerCase("en-IN")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  const takePair = (matchesA, matchesB) => {
    const indexA = remaining.findIndex(entry => matchesA(normaliseVenue(entry[0])));
    const indexB = remaining.findIndex(entry => matchesB(normaliseVenue(entry[0])));
    if (indexA < 0 || indexB < 0 || indexA === indexB) return;

    const groundA = remaining[indexA];
    const groundB = remaining[indexB];
    remaining.splice(Math.max(indexA, indexB), 1);
    remaining.splice(Math.min(indexA, indexB), 1);
    grouped.push([groundA, groundB]);
  };

  // Keep adjacent grounds on the same poster page, in A/B order.
  takePair(
    venue => /maharana pratap khelgaon stadium\s*-\s*a$/.test(venue),
    venue => /maharana pratap khelgaon stadium\s*-\s*b$/.test(venue)
  );
  takePair(
    venue => /^royal kheda stadium(?:\s*-\s*a)?$/.test(venue),
    venue => /^royal kheda stadium\s*-\s*b$/.test(venue)
  );

  // Keep any other grounds in their original time-based order.
  for (let offset = 0; offset < remaining.length; offset += 2) {
    grouped.push(remaining.slice(offset, offset + 2));
  }
  return grouped;
}


function buildAdminGroundSchedulePages(sports, fixtures, results, language, dateFilter = "") {
  const previousLanguage = currentLanguage;
  const previousFixtures = publicFixtures;
  const previousResults = publicResults;
  currentLanguage = language;
  publicFixtures = fixtures;
  publicResults = results;

  try {
    const allSportFixtures = (fixtures || []).filter(item =>
      item && sports.includes(item.sport)
    );
    const cleanFixtures = allSportFixtures.filter(item =>
      !(item.is_bye === true || String(item.is_bye).toLowerCase() === "true") &&
      (!dateFilter || adminScheduleDateKey(item.match_date) === dateFilter)
    );

    // Mark export context and map tournament dates to Day-1, Day-2, etc.
    // A filtered single-day export suppresses day suffixes on feeder references.
    const tournamentDateKeys = [...new Set(allSportFixtures
      .map(fixture => adminScheduleDateKey(fixture.match_date))
      .filter(key => key !== "__unscheduled__"))].sort();
    const tournamentDayByDate = new Map(
      tournamentDateKeys.map((key, index) => [key, index + 1])
    );
    allSportFixtures.forEach(fixture => {
      fixture.admin_schedule_day_number = tournamentDayByDate.get(adminScheduleDateKey(fixture.match_date)) || 0;
      fixture.admin_schedule_show_day_context = !dateFilter;
    });

    // Number matches independently for each physical ground and date.
    // This applies to Cricket, Boys Volleyball and Shooting Ball schedules,
    // and also works when a single ground continues across multiple poster pages.
    // Number all dates (not only the selected download date) so feeder labels
    // can reference earlier matches. This does not alter bracket match_number.
    const numberedScheduleSports = new Set(["Cricket", "Volleyball", "Volleyball-Girls", "Shooting Ball"]);
    const scheduleFixturesByGroundDate = new Map();
    allSportFixtures.forEach(fixture => {
      if (!numberedScheduleSports.has(fixture.sport) ||
          fixture.is_bye === true || String(fixture.is_bye).toLowerCase() === "true") return;
      const groundKey = String(fixture.venue || "").trim() || "__unassigned_ground__";
      const sequenceKey = fixture.sport + "::" + adminScheduleDateKey(fixture.match_date) + "::" + groundKey;
      if (!scheduleFixturesByGroundDate.has(sequenceKey)) scheduleFixturesByGroundDate.set(sequenceKey, []);
      scheduleFixturesByGroundDate.get(sequenceKey).push(fixture);
    });
    scheduleFixturesByGroundDate.forEach(items => {
      items.sort((a, b) =>
        String(a.match_time || "99:99").localeCompare(String(b.match_time || "99:99")) ||
        Number(a.round_order || 0) - Number(b.round_order || 0) ||
        Number(a.match_number || 0) - Number(b.match_number || 0) ||
        String(a.match_key || "").localeCompare(String(b.match_key || ""))
      );
      items.forEach((fixture, index) => {
        fixture.admin_schedule_match_number = index + 1;
      });
    });

    const fixtureByKey = new Map(
      allSportFixtures
        .filter(item => String(item.match_key || "").trim())
        .map(item => [String(item.match_key).trim(), item])
    );
    const resultByKey = new Map(
      (results || [])
        .filter(item => String(item.match_key || "").trim())
        .map(item => [String(item.match_key).trim(), item])
    );
    const teamColorPalette = ["blue", "red", "navy", "green", "teal", "charcoal", "gold", "purple"];
    const teamColorMap = new Map();
    allSportFixtures.forEach(fixture => {
      [fixture.team_a, fixture.team_b].forEach(teamName => {
        const key = normalizeDirectoryText(teamName || "");
        if (key && !teamColorMap.has(key)) {
          teamColorMap.set(key, "ppl-team-color-" + teamColorPalette[teamColorMap.size % teamColorPalette.length]);
        }
      });
    });
    const pages = [];

    sports.forEach(sport => {
      const sportFixtures = cleanFixtures.filter(item => item.sport === sport);
      if (!sportFixtures.length) {
        if (!dateFilter) {
          pages.push({
            sport,
            dateKey: "__unscheduled__",
            groundCards: [{
              venue: "", location: "", mapsUrl: "",
              continuation: 0, continuationTotal: 1, fixtures: []
            }]
          });
        }
        return;
      }

      const byDate = new Map();
      sportFixtures.forEach(fixture => {
        const dateKey = adminScheduleDateKey(fixture.match_date);
        if (!byDate.has(dateKey)) byDate.set(dateKey, new Map());
        const venueKey = String(fixture.venue || "").trim() || "__unassigned_ground__";
        const byGround = byDate.get(dateKey);
        if (!byGround.has(venueKey)) byGround.set(venueKey, []);
        byGround.get(venueKey).push(fixture);
      });

      const dateKeys = [...byDate.keys()].sort((a, b) => {
        if (a === "__unscheduled__") return 1;
        if (b === "__unscheduled__") return -1;
        return a.localeCompare(b);
      });

      dateKeys.forEach(dateKey => {
        const venueEntries = [...byDate.get(dateKey).entries()];
        venueEntries.forEach(([, items]) => {
          items.sort((a, b) =>
            String(a.match_time || "99:99").localeCompare(String(b.match_time || "99:99")) ||
            Number(a.round_order || 0) - Number(b.round_order || 0) ||
            Number(a.match_number || 0) - Number(b.match_number || 0) ||
            String(a.match_key || "").localeCompare(String(b.match_key || ""))
          );
        });
        venueEntries.sort((a, b) => {
          if (a[0] === "__unassigned_ground__") return 1;
          if (b[0] === "__unassigned_ground__") return -1;
          const firstA = String(a[1][0]?.match_time || "99:99");
          const firstB = String(b[1][0]?.match_time || "99:99");
          return firstA.localeCompare(firstB) || a[0].localeCompare(b[0]);
        });

        // Volleyball is displayed one physical ground per page. Keep the
        // complete ground schedule together, balanced into two columns on
        // that page instead of splitting the same ground across pages.
        if (sport === "Volleyball") {
          venueEntries.forEach(([venue, items]) => {
            const splitAt = Math.ceil(items.length / 2);
            const matchColumns = items.length > 1
              ? [items.slice(0, splitAt), items.slice(splitAt)]
              : null;
            pages.push({
              sport,
              dateKey,
              groundCards: [{
                venue: venue === "__unassigned_ground__" ? "" : venue,
                location: String(items[0]?.venue_location || "").trim(),
                mapsUrl: String(items[0]?.venue_maps_url || "").trim(),
                continuation: 0,
                continuationTotal: 1,
                fixtures: items,
                matchColumns
              }]
            });
          });
          return;
        }

        const venueGroups = groupAdminScheduleVenueEntries(venueEntries);
        for (const venueGroup of venueGroups) {
          const venuePair = venueGroup.map(([venue, items]) => ({
            venue,
            // Paired adjacent grounds always occupy the left/right columns.
            // Split small schedules only when one ground is displayed alone.
            parts: splitAdminScheduleFixtures(items, venueGroup.length === 1)
          }));
          const maxParts = Math.max(1, ...venuePair.map(item => item.parts.length));

          if (venuePair.length === 1) {
            const item = venuePair[0];
            for (let partOffset = 0; partOffset < item.parts.length; partOffset += 2) {
              const groundCards = item.parts.slice(partOffset, partOffset + 2).map((chunk, cardIndex) => ({
                venue: item.venue === "__unassigned_ground__" ? "" : item.venue,
                location: String(chunk[0]?.venue_location || "").trim(),
                mapsUrl: String(chunk[0]?.venue_maps_url || "").trim(),
                continuation: partOffset + cardIndex,
                continuationTotal: item.parts.length,
                fixtures: chunk
              }));
              pages.push({sport, dateKey, groundCards});
            }
          } else {
            for (let partIndex = 0; partIndex < maxParts; partIndex += 1) {
              const groundCards = venuePair
                .filter(item => item.parts[partIndex]?.length)
                .map(item => {
                  const chunk = item.parts[partIndex];
                  return {
                    venue: item.venue === "__unassigned_ground__" ? "" : item.venue,
                    location: String(chunk[0]?.venue_location || "").trim(),
                    mapsUrl: String(chunk[0]?.venue_maps_url || "").trim(),
                    continuation: partIndex,
                    continuationTotal: item.parts.length,
                    fixtures: chunk
                  };
                });
              if (groundCards.length) pages.push({sport, dateKey, groundCards});
            }
          }
        }
      });
    });

    return {pages, fixtureByKey, resultByKey, teamColorMap};
  } finally {
    currentLanguage = previousLanguage;
    publicFixtures = previousFixtures;
    publicResults = previousResults;
  }
}

function adminGroundScheduleTeamColorClass(teamName, avoidClass = "", assignedColors = null) {
  const palette = ["blue", "red", "navy", "green", "teal", "charcoal", "gold", "purple"];
  const key = normalizeDirectoryText(teamName || "");
  const assigned = assignedColors instanceof Map ? assignedColors.get(key) : "";
  let className = assigned || "ppl-team-color-" + palette[0];
  if (!assigned) {
    let hash = 2166136261;
    for (let index = 0; index < key.length; index += 1) {
      hash ^= key.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    className = "ppl-team-color-" + palette[(hash >>> 0) % palette.length];
  }
  if (className === avoidClass) {
    const currentName = className.replace("ppl-team-color-", "");
    let nextIndex = (palette.indexOf(currentName) + 1) % palette.length;
    className = "ppl-team-color-" + palette[nextIndex];
  }
  return className;
}

function renderAdminGroundSchedulePoster(page, fixtureByKey, resultByKey, teamColorMap, language, pageNumber, pageCount) {
  const sportLabel = displaySport(page.sport);
  const dateLabel = adminScheduleDateLabel(page.dateKey, language);
  const heading = language === "hi" ? "आधिकारिक मैच कार्यक्रम" : "OFFICIAL MATCH SCHEDULE";
  const memorial = language === "hi"
    ? "स्वर्गीय श्री लक्ष्मीलाल जी पुष्करणा की स्मृति में"
    : "In memory of Late Shri Lakshmilal Ji Pushkarna";
  const organiser = language === "hi" ? "आयोजक: मेहरों का गुड़ा" : "Organiser: Mehro Ka Guda";
  const footer = language === "hi"
    ? "कृपया सभी टीमें अपने निर्धारित मैच से कम से कम 45 मिनट पूर्व मैदान पर उपस्थित हों।"
    : "All teams must report to the ground at least 45 minutes before their scheduled match.";
  const sportIcon = page.sport === "Cricket" ? "🏏" : "🏐";
  const groundsHeading = language === "hi" ? "मैदान" : "GROUND";
  const noGround = language === "hi" ? "मैदान तय होना शेष" : "Ground to be confirmed";
  const noMatches = language === "hi" ? "इस खेल के मैच अभी उपलब्ध नहीं हैं।" : "No fixtures are available for this sport yet.";
  const draftLabel = language === "hi" ? "अप्रकाशित" : "UNPUBLISHED";
  const mapLabel = language === "hi" ? "मैप उपलब्ध" : "MAP AVAILABLE";

  const renderGroundLocation = card => {
    const mapMarkup = card.mapsUrl
      ? '<a class="ppl-ground-schedule-map-link" href="' + escapeHtml(card.mapsUrl) +
        '" data-schedule-map="' + escapeHtml(card.mapsUrl) + '">' + escapeHtml(mapLabel) + ' ↗</a>'
      : "";
    return card.location || mapMarkup
      ? '<div class="ppl-ground-schedule-location">' +
        (card.location ? '<span>📍 ' + escapeHtml(card.location) + '</span>' : '') +
        mapMarkup + '</div>'
      : "";
  };

  const renderMatchList = card => {
    const rows = card.fixtures.length
      ? card.fixtures.map(fixture => {
          const scheduleMatchNumber = Number(fixture.admin_schedule_match_number || 0);
          const matchTitle = scheduleMatchNumber
            ? (language === "hi" ? "मैच " : "Match ") + scheduleMatchNumber
            : (bracketMatchDisplayTitle(fixture) || (language === "hi" ? "फाइनल" : "FINAL"));
          const roundLabel = displayScheduleRound(fixture.round_name || (language === "hi" ? "मैच" : "Match"));
          const groupLabel = fixture.group_name ? displayBracketGroup(fixture.group_name) : "";
          const meta = [matchTitle, roundLabel, groupLabel].filter(Boolean).join(" · ");
          const teamA = displayAdminScheduleBracketParticipant(fixture.team_a, fixtureByKey, resultByKey, fixture);
          const teamB = displayAdminScheduleBracketParticipant(fixture.team_b, fixtureByKey, resultByKey, fixture);
          const teamAColor = adminGroundScheduleTeamColorClass(fixture.team_a, "", teamColorMap);
          const teamBColor = adminGroundScheduleTeamColorClass(fixture.team_b, teamAColor, teamColorMap);
          const timeLabel = adminScheduleTimeLabel(fixture.match_time, language);
          const draft = fixture.published === false || String(fixture.published).toLowerCase() === "false";
          return '<article class="ppl-ground-schedule-match">' +
            '<div class="ppl-ground-schedule-match-top">' +
              '<span class="ppl-ground-schedule-time">' + escapeHtml(timeLabel) + '</span>' +
              '<span class="ppl-ground-schedule-match-number">' + escapeHtml(matchTitle) + '</span>' +
              (draft ? '<span class="ppl-ground-schedule-draft">' + escapeHtml(draftLabel) + '</span>' : '') +
            '</div>' +
            '<div class="ppl-ground-schedule-matchup">' +
              '<span class="ppl-ground-schedule-team ppl-ground-schedule-team-a ' + teamAColor + '">' + escapeHtml(teamA) + '</span>' +
              '<b class="ppl-ground-schedule-vs">VS</b>' +
              '<span class="ppl-ground-schedule-team ppl-ground-schedule-team-b ' + teamBColor + '">' + escapeHtml(teamB) + '</span>' +
            '</div>' +
            '<div class="ppl-ground-schedule-match-meta">' + escapeHtml(meta) + '</div>' +
          '</article>';
        }).join("")
      : '<div class="ppl-ground-schedule-empty">' + escapeHtml(noMatches) + '</div>';
    return '<div class="ppl-ground-schedule-match-list">' + rows + '</div>';
  };

  const renderGroundHeader = (card, title, matchCount) =>
    '<header class="ppl-ground-schedule-card-head"><div><small>' + escapeHtml(groundsHeading) + '</small><h2>' +
      escapeHtml(title) + '</h2></div><span class="ppl-ground-schedule-count">' +
      matchCount + ' ' + (language === "hi" ? "मैच" : "MATCHES") + '</span></header>';

  // When the page represents two balanced columns for the same physical ground,
  // render one shared ground heading and keep the two match lists underneath.
  const cards = page.groundCards || [];
  const oneGroundTwoColumns = (cards.length === 2 &&
    normalizeDirectoryText(cards[0].venue || "") === normalizeDirectoryText(cards[1].venue || "") &&
    Number(cards[0].continuationTotal || 1) === Number(cards[1].continuationTotal || 1) &&
    Math.abs(Number(cards[0].continuation || 0) - Number(cards[1].continuation || 0)) === 1) ||
    (page.sport === "Volleyball" && cards.length === 1 &&
      Array.isArray(cards[0].matchColumns) && cards[0].matchColumns.length === 2);

  let cardsMarkup = "";
  if (oneGroundTwoColumns) {
    const first = cards[0];
    const second = cards[1] || first;
    const firstFixtures = Array.isArray(first.matchColumns) ? first.matchColumns[0] : first.fixtures;
    const secondFixtures = Array.isArray(first.matchColumns) ? first.matchColumns[1] : second.fixtures;
    const groundTitle = first.venue ? displayGround(first.venue) : noGround;
    const totalMatches = first.fixtures.length + (cards.length === 2 ? second.fixtures.length : 0);
    const locationMarkup = renderGroundLocation({
      location:first.location || second.location,
      mapsUrl:first.mapsUrl || second.mapsUrl
    });
    cardsMarkup =
      '<section class="ppl-ground-schedule-card ppl-ground-schedule-card-single-ground">' +
        renderGroundHeader(first, groundTitle, totalMatches) +
        locationMarkup +
        '<div class="ppl-ground-schedule-ground-columns">' +
          '<div class="ppl-ground-schedule-ground-column">' + renderMatchList({...first, fixtures:firstFixtures}) + '</div>' +
          '<div class="ppl-ground-schedule-ground-column">' + renderMatchList({...second, fixtures:secondFixtures}) + '</div>' +
        '</div>' +
      '</section>';
  } else {
    cardsMarkup = cards.map((card, cardIndex) => {
      const venueName = card.venue ? displayGround(card.venue) : noGround;
      return '<section class="ppl-ground-schedule-card ppl-ground-schedule-card-' + (cardIndex % 2 ? "green" : "blue") + '">' +
        renderGroundHeader(card, venueName, card.fixtures.length) +
        renderGroundLocation(card) +
        renderMatchList(card) +
      '</section>';
    }).join("");
  }

  return '<div class="ppl-ground-schedule-poster">' +
    '<header class="ppl-ground-schedule-header">' +
      '<div class="ppl-ground-schedule-emblem"><span>PPL</span><strong>2026</strong></div>' +
      '<div class="ppl-ground-schedule-title-block">' +
        '<div class="ppl-ground-schedule-society-title">पुष्करणा प्रीमियर लीग 2026</div>' +
        '<h1>' + escapeHtml(heading) + '</h1>' +
        '<p>' + escapeHtml(sportLabel) + ' · ' + escapeHtml(memorial) + '</p>' +
        '<small>' + escapeHtml(organiser) + '</small>' +
      '</div>' +
      '<div class="ppl-ground-schedule-ball" aria-hidden="true">' + sportIcon + '</div>' +
    '</header>' +
    '<div class="ppl-ground-schedule-date-ribbon"><span>' + escapeHtml(dateLabel) + '</span></div>' +
    '<div class="ppl-ground-schedule-grid ' + (cards.length === 1 ? "single" : "") + '">' + cardsMarkup + '</div>' +
    '<footer class="ppl-ground-schedule-footer"><strong>' + escapeHtml(footer) + '</strong>' +
      '<span>PPL 2026 · ' + pageNumber + ' / ' + pageCount + '</span></footer>' +
  '</div>';
}

async function captureAdminGroundSchedulePage(page, fixtureByKey, resultByKey, teamColorMap, language, html2canvas, jsPDF, existingPdf, pageNumber, pageCount) {
  const root = document.createElement("div");
  root.className = "ppl-ground-schedule-pdf-root";
  root.innerHTML = renderAdminGroundSchedulePoster(page, fixtureByKey, resultByKey, teamColorMap, language, pageNumber, pageCount);
  document.body.append(root);

  try {
    if (document.fonts?.ready) await document.fonts.ready;
    await waitForBracketLayoutFrames(4);
    const canvas = await html2canvas(root, {
      scale: 2,
      backgroundColor: "#071a32",
      useCORS: true,
      logging: false,
      width: 1080,
      windowWidth: 1080,
      scrollX: 0,
      scrollY: 0,
      onclone: clonedDocument => {
        const clonedRoot = clonedDocument.querySelector(".ppl-ground-schedule-pdf-root");
        if (!clonedRoot) return;
        Object.assign(clonedRoot.style, {
          position: "static",
          left: "0",
          top: "0",
          display: "block",
          visibility: "visible",
          width: "1080px",
          maxWidth: "none",
          height: "auto",
          margin: "0",
          padding: "0",
          overflow: "visible"
        });
        clonedDocument.body.style.background = "#071a32";
        clonedDocument.body.style.margin = "0";
      }
    });

    if (!canvas.width || !canvas.height) throw new Error("The schedule poster image was empty.");
    const pdf = existingPdf || new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true
    });
    if (existingPdf) pdf.addPage("a4", "portrait");

    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 4;
    const availableWidth = pageWidth - margin * 2;
    const availableHeight = pageHeight - margin * 2;
    const scale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height);
    const imageWidth = canvas.width * scale;
    const imageHeight = canvas.height * scale;
    const imageX = (pageWidth - imageWidth) / 2;
    const imageY = (pageHeight - imageHeight) / 2;
    pdf.addImage(
      canvas.toDataURL("image/jpeg", 0.94),
      "JPEG",
      imageX,
      imageY,
      imageWidth,
      imageHeight,
      undefined,
      "FAST"
    );
    // Preserve the Grounds-tab Google Maps URLs as clickable PDF links.
    const rootRect = root.getBoundingClientRect();
    root.querySelectorAll("[data-schedule-map]").forEach(link => {
      const rect = link.getBoundingClientRect();
      const x = (rect.left - rootRect.left) / rootRect.width * imageWidth + imageX;
      const y = (rect.top - rootRect.top) / rootRect.height * imageHeight + imageY;
      const width = rect.width / rootRect.width * imageWidth;
      const height = rect.height / rootRect.height * imageHeight;
      const url = link.getAttribute("data-schedule-map");
      if (url) pdf.link(x, y, width, height, {url});
    });
    return pdf;
  } finally {
    root.remove();
  }
}

async function downloadAdminGroundSchedulePdf(scope, language, dateFilter = "") {
  if (!isAdmin || !supabaseClient) throw new Error("Administrator sign-in is required.");
  const sports = ["Cricket", "Volleyball", "Shooting Ball", "Volleyball-Girls"];
  const selectedSports = scope === "all" ? sports : sports.filter(sport => sport === scope);
  if (!selectedSports.length) throw new Error("Select a valid sport.");

  const { data, error } = await supabaseClient.rpc("ppl_admin_sheet_export");
  if (error) throw error;
  let payload = data;
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); } catch (_) { payload = {}; }
  }
  if (Array.isArray(payload)) payload = payload[0] || {};
  const fixtures = Array.isArray(payload?.fixtures) ? payload.fixtures : [];
  const results = Array.isArray(payload?.results) ? payload.results : [];
  if (!fixtures.length) throw new Error(language === "hi" ? "पोर्टल में कोई मैच उपलब्ध नहीं है।" : "No fixtures were returned by the portal.");

  const previousLanguage = currentLanguage;
  const previousFixtures = publicFixtures;
  const previousResults = publicResults;
  currentLanguage = language;
  publicFixtures = fixtures;
  publicResults = results;

  try {
    const built = buildAdminGroundSchedulePages(selectedSports, fixtures, results, language, dateFilter);
    if (!built.pages.length) throw new Error("No schedule pages could be prepared.");
    const tools = await getPplBracketPdfTools();
    let pdf = null;
    for (let index = 0; index < built.pages.length; index += 1) {
      pdf = await captureAdminGroundSchedulePage(
        built.pages[index],
        built.fixtureByKey,
        built.resultByKey,
        built.teamColorMap,
        language,
        tools.html2canvas,
        tools.jsPDF,
        pdf,
        index + 1,
        built.pages.length
      );
    }

    const sportPart = scope === "all"
      ? "All-Sports"
      : String(scope).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    const datePart = dateFilter ? "-" + dateFilter.replace(/-/g, "") : "-All-Dates";
    const fileName = "PPL-2026-" + sportPart + "-Ground-wise-Schedule" + datePart + "-" +
      (language === "hi" ? "Hindi" : "English") + ".pdf";
    pdf.save(fileName);
    const fixtureCount = built.pages.reduce((total, page) =>
      total + page.groundCards.reduce((groundTotal, card) =>
        groundTotal + card.fixtures.length, 0), 0);
    return {fixtureCount, pageCount: built.pages.length};
  } finally {
    currentLanguage = previousLanguage;
    publicFixtures = previousFixtures;
    publicResults = previousResults;
  }
}


async function getPplScheduleJpegTools() {
  await loadPplPdfLibrary(
    "html2canvas",
    "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
    () => typeof window.html2canvas === "function"
  );
  await loadPplPdfLibrary(
    "jszip",
    "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
    () => typeof window.JSZip === "function"
  );
  return {html2canvas:window.html2canvas, JSZip:window.JSZip};
}

async function captureAdminGroundScheduleJpeg(page, fixtureByKey, resultByKey, teamColorMap, language, html2canvas, pageNumber, pageCount) {
  const root = document.createElement("div");
  root.className = "ppl-ground-schedule-pdf-root";
  root.innerHTML = renderAdminGroundSchedulePoster(page, fixtureByKey, resultByKey, teamColorMap, language, pageNumber, pageCount);
  document.body.append(root);

  try {
    if (document.fonts?.ready) await document.fonts.ready;
    await waitForBracketLayoutFrames(4);
    const canvas = await html2canvas(root, {
      scale: 2,
      backgroundColor: "#071a32",
      useCORS: true,
      logging: false,
      width: 1080,
      windowWidth: 1080,
      scrollX: 0,
      scrollY: 0,
      onclone: clonedDocument => {
        const clonedRoot = clonedDocument.querySelector(".ppl-ground-schedule-pdf-root");
        if (!clonedRoot) return;
        Object.assign(clonedRoot.style, {
          position: "static", left: "0", top: "0",
          display: "block", visibility: "visible",
          width: "1080px", maxWidth: "none", height: "auto",
          margin: "0", padding: "0", overflow: "visible"
        });
        clonedDocument.body.style.background = "#071a32";
        clonedDocument.body.style.margin = "0";
      }
    });
    if (!canvas.width || !canvas.height) throw new Error("The schedule JPEG image was empty.");
    return canvas.toDataURL("image/jpeg", 0.96);
  } finally {
    root.remove();
  }
}

function adminScheduleDataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(",");
  const mime = (parts[0].match(/data:([^;]+)/) || [])[1] || "image/jpeg";
  const binary = atob(parts[1] || "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], {type:mime});
}

function triggerAdminScheduleBlobDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function downloadAdminGroundScheduleJpegs(scope, language, dateFilter = "") {
  if (!isAdmin || !supabaseClient) throw new Error("Administrator sign-in is required.");
  const sports = ["Cricket", "Volleyball", "Shooting Ball", "Volleyball-Girls"];
  const selectedSports = scope === "all" ? sports : sports.filter(sport => sport === scope);
  if (!selectedSports.length) throw new Error("Select a valid sport.");

  const {data, error} = await supabaseClient.rpc("ppl_admin_sheet_export");
  if (error) throw error;
  let payload = data;
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); } catch (_) { payload = {}; }
  }
  if (Array.isArray(payload)) payload = payload[0] || {};
  const fixtures = Array.isArray(payload?.fixtures) ? payload.fixtures : [];
  const results = Array.isArray(payload?.results) ? payload.results : [];
  if (!fixtures.length) throw new Error(language === "hi" ? "पोर्टल में कोई मैच उपलब्ध नहीं है।" : "No fixtures were returned by the portal.");

  const previousLanguage = currentLanguage;
  const previousFixtures = publicFixtures;
  const previousResults = publicResults;
  currentLanguage = language;
  publicFixtures = fixtures;
  publicResults = results;

  try {
    const built = buildAdminGroundSchedulePages(selectedSports, fixtures, results, language, dateFilter);
    if (!built.pages.length) throw new Error(language === "hi" ? "चुनी हुई तारीख़ के लिए कोई मैच नहीं मिला।" : "No fixtures found for the selected date.");
    const tools = await getPplScheduleJpegTools();
    const sportPart = scope === "all"
      ? "All-Sports"
      : String(scope).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    const datePart = dateFilter ? "-" + dateFilter.replace(/-/g, "") : "-All-Dates";
    const languagePart = language === "hi" ? "Hindi" : "English";
    const images = [];

    for (let index = 0; index < built.pages.length; index += 1) {
      const dataUrl = await captureAdminGroundScheduleJpeg(
        built.pages[index], built.fixtureByKey, built.resultByKey, built.teamColorMap,
        language, tools.html2canvas, index + 1, built.pages.length
      );
      images.push({
        name: "PPL-2026-" + sportPart + "-Ground-wise-Schedule" + datePart + "-" +
          languagePart + "-Page-" + String(index + 1).padStart(2, "0") + ".jpg",
        dataUrl
      });
    }

    if (images.length === 1) {
      triggerAdminScheduleBlobDownload(adminScheduleDataUrlToBlob(images[0].dataUrl), images[0].name);
    } else {
      const zip = new tools.JSZip();
      images.forEach(image => zip.file(image.name, image.dataUrl.split(",")[1], {base64:true}));
      const blob = await zip.generateAsync({
        type:"blob", compression:"DEFLATE", compressionOptions:{level:6}
      });
      triggerAdminScheduleBlobDownload(
        blob,
        "PPL-2026-" + sportPart + "-Ground-wise-Schedule" + datePart + "-" + languagePart + "-JPEGs.zip"
      );
    }

    const fixtureCount = built.pages.reduce((total, page) =>
      total + page.groundCards.reduce((groundTotal, card) =>
        groundTotal + card.fixtures.length, 0), 0);
    return {fixtureCount, pageCount:built.pages.length, imageCount:images.length, zipped:images.length > 1};
  } finally {
    currentLanguage = previousLanguage;
    publicFixtures = previousFixtures;
    publicResults = previousResults;
  }
}


$("#adminDownloadGroundScheduleJpeg")?.addEventListener("click", async () => {
  if (!isAdmin) return;
  const button = $("#adminDownloadGroundScheduleJpeg");
  setBusy(button, true, currentLanguage === "hi" ? "JPEG इमेज बन रही हैं…" : "Creating JPEG images…");
  try {
    const translationsLoaded = await loadAdminTranslations();
    if (!translationsLoaded) {
      showMessage("#adminGroundSchedulePdfFeedback",
        currentLanguage === "hi"
          ? "मैन्युअल हिंदी नाम लोड नहीं हो सके। कृपया फिर प्रयास करें।"
          : "Saved manual team-name translations could not be loaded. Please try again.",
        true
      );
      return;
    }
    const scope = $("#adminGroundScheduleScope")?.value || "all";
    const language = $("#adminGroundScheduleLanguage")?.value || "hi";
    const dateFilter = $("#adminGroundScheduleDate")?.value || "";
    const result = await downloadAdminGroundScheduleJpegs(scope, language, dateFilter);
    showMessage("#adminGroundSchedulePdfFeedback",
      language === "hi"
        ? result.imageCount + " JPEG इमेज डाउनलोड हो गईं" +
          (result.zipped ? " (ZIP फ़ाइल में अलग-अलग इमेज)।" : "।")
        : result.imageCount + " JPEG image(s) downloaded" +
          (result.zipped ? " in one ZIP archive." : ".")
    );
  } catch (error) {
    console.error("PPL ground-wise schedule JPEG generation failed:", error);
    showMessage("#adminGroundSchedulePdfFeedback",
      (currentLanguage === "hi"
        ? "JPEG इमेज नहीं बन सकीं। कृपया इंटरनेट कनेक्शन जाँचें: "
        : "Could not generate schedule JPEG images. Check the internet connection: ") +
      String(error?.message || error),
      true
    );
  } finally {
    setBusy(button, false);
  }
});

$("#adminDownloadGroundSchedulePdf")?.addEventListener("click", async () => {
  if (!isAdmin) return;
  const button = $("#adminDownloadGroundSchedulePdf");
  setBusy(button, true, currentLanguage === "hi" ? "मैच शेड्यूल PDF बन रहा है…" : "Creating schedule PDF…");
  try {
    const translationsLoaded = await loadAdminTranslations();
    if (!translationsLoaded) {
      showMessage("#adminGroundSchedulePdfFeedback",
        currentLanguage === "hi"
          ? "मैन्युअल हिंदी नाम लोड नहीं हो सके। कृपया फिर प्रयास करें।"
          : "Saved manual team-name translations could not be loaded. Please try again.",
        true
      );
      return;
    }
    const scope = $("#adminGroundScheduleScope")?.value || "all";
    const language = $("#adminGroundScheduleLanguage")?.value || "hi";
    const dateFilter = $("#adminGroundScheduleDate")?.value || "";
    const result = await downloadAdminGroundSchedulePdf(scope, language, dateFilter);
    showMessage("#adminGroundSchedulePdfFeedback",
      language === "hi"
        ? result.fixtureCount + " मैचों का " + (dateFilter ? "दैनिक" : "सभी तारीख़ों का") + " PDF (" + result.pageCount + " पेज) डाउनलोड हो गया।"
        : "Downloaded the " + (dateFilter ? "single-day" : "all-dates") + " schedule: " + result.fixtureCount + " fixtures across " + result.pageCount + " pages."
    );
  } catch (error) {
    console.error("PPL ground-wise schedule PDF generation failed:", error);
    showMessage("#adminGroundSchedulePdfFeedback",
      (currentLanguage === "hi"
        ? "PDF नहीं बन सका। कृपया इंटरनेट कनेक्शन जाँचें: "
        : "Could not generate the PDF. Check the internet connection: ") +
      String(error?.message || error),
      true
    );
  } finally {
    setBusy(button, false);
  }
});
$("#fixtureSportTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-fixture-sport]");
  if (!button) return;
  activeFixtureSport = button.dataset.fixtureSport;
  renderPublicFixturesResults();
});
$("#resultSportTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-result-sport]");
  if (!button) return;
  activeResultSport = button.dataset.resultSport;
  renderPublicFixturesResults();
});
$("#teamDirectorySearch").addEventListener("input", renderTeams);
$("#playerDirectorySearch").addEventListener("input", renderTeams);
$("#playerTeamFilter").addEventListener("change", renderTeams);
$("#publicSportTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-public-sport]");
  if (!button) return;
  activePublicSport = button.dataset.publicSport;
  loadDirectoryTranslations();
});
$("#adminStatus").addEventListener("change", () => { activeAdminQuickFilter = "all"; renderAdminDirectory(); });
$("#adminManageSport").addEventListener("change", renderAdminDirectory);
$("#adminManageSearch").addEventListener("input", renderAdminDirectory);
$("#adminQueueGrid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-admin-quick-filter]");
  if (!button || !isAdmin) return;
  activeAdminQuickFilter = button.dataset.adminQuickFilter || "all";
  $("#adminStatus").value = "";
  renderAdminDirectory();
  $("#adminList").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("#adminEditor").addEventListener("click", (event) => {
  if (event.target.closest("[data-admin-cancel]")) { closeAdminEditor(); return; }
  if (event.target.closest("[data-admin-add-player-row]")) {
    const team = adminDirectoryTeams.find(item => String(item.id) === String($("#adminEditor").dataset.recordId));
    if (team) addAdminNewPlayerRow(team.sport);
  }
});
$("#adminEditor").addEventListener("submit", (event) => {
  if (event.target.id === "adminTeamEditForm") submitAdminTeamEdit(event);
  if (event.target.id === "adminPlayerEditForm") submitAdminPlayerEdit(event);
  if (event.target.id === "adminAddPlayersForm") {
    submitAdminAddPlayers(event).catch(error => {
      const output = $("#adminEditorMessage");
      if (output) {
        output.textContent = error?.message || t("loadFailed");
        output.classList.add("error");
      }
    });
  }
});
$("#adminTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-admin-tab]");
  if (button) setAdminTab(button.dataset.adminTab);
});
$("#adminPendingReviewBanner").addEventListener("click", (event) => {
  const button = event.target.closest("[data-review-admin-tab]");
  if (!button || !isAdmin) return;
  setAdminTab(button.dataset.reviewAdminTab);
  $("#adminTabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
});
$("#adminCaptainUpdatesList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-review-team-change]");
  if (button && isAdmin) reviewCaptainTeamChange(button.dataset.id, button.dataset.reviewTeamChange, button);
});
$("#refreshCaptainUpdates").addEventListener("click", refreshCaptainUpdatesFromButton);
$("#entryCreateForm").addEventListener("submit", createProvisionalEntry);
$("#adminGirlsPendingTeamForm").addEventListener("submit", (event) => {
  createGirlsTeamWithPendingRoster(event).catch(error => {
    showMessage("#girlsPendingTeamFeedback",t("girlsPendingTeamFailed") + (error?.message || ""),true);
  });
});
$("#entryPaymentForm").addEventListener("submit", recordProvisionalEntryPayment);
$("#provisionalSport").addEventListener("change", updateEntryCreateFeeHint);
$("#provisionalVillage").addEventListener("input", updateEntryCreateFeeHint);
$("#entryPaymentEntry").addEventListener("change", updateEntryPaymentHint);
$("#entryPaymentAllocation").addEventListener("change", updateEntryPaymentHint);
$("#entryPaymentSport").addEventListener("change", updateEntryPaymentHint);
$("#refreshEntryRegister").addEventListener("click", refreshAdminEntryRegister);
$("#entryRegisterList").addEventListener("click", (event) => {
  const riskButton=event.target.closest("[data-add-entry-risk]");
  if (riskButton) {
    assignEntryOrganiserRisk(riskButton.dataset.addEntryRisk);
    return;
  }
  const payButton=event.target.closest("[data-select-entry-payment]");
  if(payButton) {
    openEntryPaymentForm(payButton.dataset.selectEntryPayment);
    return;
  }
  const linkButton=event.target.closest("[data-link-entry-team]");
  if(linkButton) {
    linkProvisionalEntryTeam(linkButton.dataset.linkEntryTeam);
    return;
  }
  const withdrawButton=event.target.closest("[data-withdraw-entry]");
  if(withdrawButton) withdrawProvisionalEntry(withdrawButton.dataset.withdrawEntry);
});
$("#unassignedEntryPaymentsList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-assign-unassigned-payment]");
  if (button) assignUnassignedEntryPayment(button.dataset.assignUnassignedPayment);
});
$("#entryPaymentsList").addEventListener("click", (event) => {
  const convertButton = event.target.closest("[data-convert-entry-risk]");
  if (convertButton) {
    convertEntryPaymentToOrganiserRisk(convertButton.dataset.convertEntryRisk);
    return;
  }
  const button=event.target.closest("[data-reverse-entry-payment]");
  if(button) reverseProvisionalEntryPayment(button.dataset.reverseEntryPayment);
});
$("#whatsappEntryStatus").addEventListener("change", renderWhatsAppEntryList);
$("#refreshWhatsappEntryList").addEventListener("click", refreshWhatsAppEntryList);
$("#copyWhatsappEntryList").addEventListener("click", copyWhatsAppEntryMessage);
$("#websiteAnnouncementPublishToggle").addEventListener("click", toggleWebsiteAnnouncementPublication);
$("#girlsVolleyPopupClose").addEventListener("click", dismissGirlsVolleyballAnnouncementPopup);
$("#girlsVolleyPopupRegister").addEventListener("click", dismissGirlsVolleyballAnnouncementPopup);
$("#girlsVolleyAnnouncementPopup").addEventListener("click", (event) => {
  if (event.target.id === "girlsVolleyAnnouncementPopup") dismissGirlsVolleyballAnnouncementPopup();
});
$("#adminTranslationTabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-translation-category]");
  if (button) setTranslationCategory(button.dataset.translationCategory);
});
$("#adminTranslationsSearch").addEventListener("input", renderAdminTranslations);
$("#adminTranslationsSelectVisible").addEventListener("change", (event) => {
  if (!isAdmin) return;
  $("#adminTranslationsList").querySelectorAll("[data-bulk-translation]:not(:disabled)")
    .forEach(input => { input.checked = event.target.checked; });
  updateAdminTranslationBulkControls();
});
$("#adminTranslationsList").addEventListener("change", (event) => {
  if (event.target.matches("[data-bulk-translation]")) updateAdminTranslationBulkControls();
});
$("#adminTranslationsMarkCorrected").addEventListener("click", markSelectedAdminTranslationsCorrected);
$("#adminPlayerFinderForm").addEventListener("submit", findAdminPlayerNameMatches);
$("#adminPlayerFinderClear").addEventListener("click", clearAdminPlayerNameFinder);
$("#adminDuplicateScanButton").addEventListener("click", scanAdminDuplicatePlayers);
$("#adminDuplicateScanClear").addEventListener("click", clearAdminDuplicateScan);
$("#adminDuplicateMeetingBuild").addEventListener("click",buildAdminDuplicateMeetingRegister);
$("#adminDuplicateMeetingPrint").addEventListener("click",printAdminDuplicateMeetingRegister);
$("#adminParganaObjectionBuild").addEventListener("click",buildParganaObjectionRegister);
$("#adminParganaObjectionPrint").addEventListener("click",printParganaObjectionRegister);
$("#adminParganaObjectionSelectedPrint").addEventListener("click",printParganaObjectionShortlist);
$("#adminParganaObjectionDownload").addEventListener("click",() => downloadParganaObjectionList(false));
$("#adminParganaObjectionSelectedDownload").addEventListener("click",() => downloadParganaObjectionList(true));
$("#adminParganaObjectionForm").addEventListener("submit",saveManualParganaObjection);
$("#parganaObjectionPlayerSearch").addEventListener("input",() => {
  const select = $("#parganaObjectionPlayer");
  if (select) select.value = "";
  renderParganaObjectionPlayerOptions();
});
$("#parganaObjectionPlayer").addEventListener("change",() => {
  const select = $("#parganaObjectionPlayer");
  const search = $("#parganaObjectionPlayerSearch");
  if (select?.value && search) {
    search.value = "";
    renderParganaObjectionPlayerOptions(select.value);
  }
});
$("#adminParganaObjectionReport").addEventListener("click",(event) => {
  const filterButton = event.target.closest("[data-pargana-filter]");
  if (filterButton) {
    const nextFilter = filterButton.dataset.parganaFilter || "all";
    applyParganaObjectionFilter(
      nextFilter === adminParganaObjectionActiveFilter && nextFilter !== "all" ? "all" : nextFilter
    );
    return;
  }
  const reviewButton = event.target.closest("[data-pargana-review-decision]");
  if (reviewButton && isAdmin) { void saveParganaPlayerReviewDecision(reviewButton); return; }
  const autoButton = event.target.closest("[data-record-pargana-auto]");
  if (autoButton && isAdmin) {
    void recordAutomaticParganaObjection(
      autoButton.dataset.recordParganaAuto,
      autoButton.dataset.objectionType || "pargana_mismatch"
    );
    return;
  }
  const prefillButton = event.target.closest("[data-prefill-pargana-player]");
  if (prefillButton && isAdmin) { prefillParganaObjectionPlayer(prefillButton.dataset.prefillParganaPlayer); return; }
  const saveButton = event.target.closest("[data-save-pargana-decision]");
  if (saveButton && isAdmin) void saveParganaObjectionDecision(saveButton);
});
$("#adminDuplicateScanResults").addEventListener("click", (event) => {
  const button = event.target.closest("[data-admin-duplicate-review]");
  if (button && isAdmin) saveAdminDuplicatePairReview(button);
});
$("#adminTranslationsList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-save-translation]");
  if (button) saveAdminTranslation(button);
});
$("#adminList").addEventListener("click", (event) => {
  const teamChangeButton = event.target.closest("[data-review-team-change]");
  if (teamChangeButton && isAdmin) {
    reviewCaptainTeamChange(teamChangeButton.dataset.id,teamChangeButton.dataset.reviewTeamChange);
    return;
  }
  const quickPaymentButton = event.target.closest("[data-open-team-entry-payment]");
  if (quickPaymentButton && isAdmin) { openEntryPaymentForm(quickPaymentButton.dataset.openTeamEntryPayment); return; }
  const captainVerifyButton = event.target.closest("[data-captain-verify]");
  if (captainVerifyButton && isAdmin) {
    const method = captainVerifyButton.closest(".team-verification-row")?.querySelector("[data-captain-method]")?.value || "whatsapp";
    updateCaptainVerification(captainVerifyButton.dataset.id, captainVerifyButton.dataset.captainVerify === "true", method);
    return;
  }
  const paymentVerifyButton = event.target.closest("[data-payment-verify]");
  if (paymentVerifyButton && isAdmin) {
    updatePaymentVerification(paymentVerifyButton.dataset.id, paymentVerifyButton.dataset.paymentVerify === "true");
    return;
  }
  const girlsRosterButton = event.target.closest("[data-girls-player-list-received]");
  if (girlsRosterButton && isAdmin) {
    setGirlsPlayerListReceived(
      girlsRosterButton.dataset.id,
      girlsRosterButton.dataset.girlsPlayerListReceived === "true",
      girlsRosterButton
    );
    return;
  }
  const addPlayerButton = event.target.closest("[data-admin-add-player]");
  if (addPlayerButton && isAdmin) { openAdminAddPlayerEditor(addPlayerButton.dataset.adminAddPlayer); return; }
  const editTeamButton = event.target.closest("[data-admin-edit-team]");
  if (editTeamButton && isAdmin) { openAdminTeamEditor(editTeamButton.dataset.adminEditTeam); return; }
  const editPlayerButton = event.target.closest("[data-admin-edit-player]");
  if (editPlayerButton && isAdmin) { openAdminPlayerEditor(editPlayerButton.dataset.adminEditPlayer); return; }
  const deletePlayerButton = event.target.closest("[data-admin-delete-player]");
  if (deletePlayerButton && isAdmin) { deleteAdminPlayer(deletePlayerButton.dataset.adminDeletePlayer); return; }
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

$("#languageToggle").addEventListener("click", () => {
  applyLanguage(currentLanguage === "hi" ? "en" : "hi");
  if(isAdmin) {
    // Convert directory names and visible duplicate-report names to the selected language.
    void loadDirectoryTranslations();
    void ensureDuplicateReportsInSelectedLanguage().catch(error => {
      const message = $("#adminDuplicateMeetingMessage");
      if (message) {
        message.textContent = error?.message || duplicateMeetingLabel("buildFailed");
        message.classList.add("error");
      }
    });
    renderAdminDirectory();
    renderAdminEntryRegister();
    updateEntryCreateFeeHint();
    renderWhatsAppEntryList();
    renderAdminCaptainUpdates();
  }
});
// Always land on the public Overview page on a fresh page load, including when an organiser session is remembered.
setDirectoryView("teams");
setView("home");
applyLanguage(currentLanguage);

if (!$("#players").children.length) addPlayerRow();

if (supabaseClient) {
  $("#setupNotice").hidden = true;
  supabaseClient.auth.onAuthStateChange((event, session) => {
    currentSession = session || null;
    if (event === "SIGNED_OUT") {
      removeAdminNav();
      setView("home");
      return;
    }
    if (session && ["INITIAL_SESSION", "SIGNED_IN", "USER_UPDATED"].includes(event)) {
      // Defer work until Supabase has finished its internal auth-state callback.
      setTimeout(() => {
        restoreAdminSession(session, true).catch((error) => {
          console.warn("Could not restore the PPL organiser session:", error);
        });
      }, 0);
    }
  });
  supabaseClient.auth.getSession().then(async ({ data, error }) => {
    if (error) {
      console.warn("Could not read the saved PPL session:", error);
    }
    currentSession = data?.session || null;
    if (currentSession) {
      try {
        await restoreAdminSession(currentSession, true);
      } catch (restoreError) {
        console.warn("Could not restore the PPL organiser session:", restoreError);
      }
    } else {
      removeAdminNav();
    }
    await loadPublicData();
  });
} else {
  $("#setupNotice").hidden = false;
  $("#teamList").innerHTML = '<p>' + escapeHtml(t("previewMode")) + '</p>';
  console.info("PPL 2026 is running in preview mode. Supabase configuration is required for live use.");
}

$("#closeModal").addEventListener("click", () => { $("#modal").hidden = true; });
$("#submitAnyway").addEventListener("click", () => { $("#modal").hidden = true; });
