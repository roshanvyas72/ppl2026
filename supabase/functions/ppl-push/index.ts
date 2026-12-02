import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ppl2026.pages.dev",
  "https://roshanvyas72.github.io"
]);
const GOOGLE_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const recentRequests = new Map<string, { startedAt: number; count: number }>();
let cachedGoogleToken: { token: string; expiresAt: number } | null = null;

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function jsonResponse(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

function valuesFromEnvJson(name: string): string[] {
  try {
    const raw = JSON.parse(Deno.env.get(name) || "{}");
    return Object.values(raw).flatMap((item: any) => {
      if (typeof item === "string") return [item];
      if (item && typeof item === "object") {
        return [item.api_key, item.key, item.value].filter((value) => typeof value === "string");
      }
      return [];
    });
  } catch {
    return [];
  }
}

function validPublishableKey(key: string): boolean {
  const keys = valuesFromEnvJson("SUPABASE_PUBLISHABLE_KEYS");
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) keys.push(legacy);
  return Boolean(key) && keys.includes(key);
}

function supabaseSecretKey(): string {
  try {
    const raw = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const item = raw.default ?? Object.values(raw)[0];
    if (typeof item === "string") return item;
    if (item && typeof item === "object") return item.api_key || item.key || item.value || "";
  } catch {
    // Fall back to the legacy environment variable.
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function allowRegistrationRequest(ip: string): boolean {
  const now = Date.now();
  const existing = recentRequests.get(ip);
  if (!existing || now - existing.startedAt >= 60_000) {
    recentRequests.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  existing.count += 1;
  return existing.count <= 12;
}

function cleanText(value: unknown, maxLength: number): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLength);
}

async function restRequest(
  url: string,
  secret: string,
  path: string,
  init: RequestInit = {}
) {
  return await fetch(url + "/rest/v1/" + path, {
    ...init,
    headers: {
      apikey: secret,
      Authorization: "Bearer " + secret,
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
}

function getJwtSubject(authorization: string): string | null {
  if (authorization.slice(0, 7).toLowerCase() !== "bearer ") return null;
  const token = authorization.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const encoded = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = encoded + "=".repeat((4 - encoded.length % 4) % 4);
    const claims = JSON.parse(atob(padded));
    const subject = String(claims?.sub || "");
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject)
      ? subject
      : null;
  } catch {
    return null;
  }
}

async function requireAdmin(
  request: Request,
  supabaseUrl: string,
  publishableKey: string,
  secret: string
): Promise<{ admin: { id: string } | null; error?: string; status: number }> {
  const authorization = request.headers.get("authorization") || "";
  if (authorization.slice(0, 7).toLowerCase() !== "bearer " || !authorization.slice(7).trim()) {
    console.warn("PPL push request did not include a Bearer authorisation header.");
    return { admin: null, error: "No organiser access token reached the PPL notification service. Refresh the portal and sign in again.", status: 401 };
  }

  // First validate the exact access token with Supabase Auth.
  const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
    headers: { apikey: publishableKey, Authorization: authorization }
  });
  if (!userResponse.ok) {
    const detail = await userResponse.json().catch(() => ({}));
    console.warn("PPL push Supabase Auth check failed:", userResponse.status, detail?.msg || detail?.message || detail?.error || "");
    return {
      admin: null,
      error: "Supabase rejected the organiser session (HTTP " + userResponse.status + "). Sign out of the PPL portal and sign in again.",
      status: 401
    };
  }
  const user = await userResponse.json().catch(() => null);
  if (!user?.id) {
    return { admin: null, error: "Supabase did not return a valid organiser user. Please sign in again.", status: 401 };
  }

  // Check membership using the private organiser allowlist and service credentials.
  const adminResponse = await restRequest(
    supabaseUrl,
    secret,
    "ppl_admins?user_id=eq." + encodeURIComponent(user.id) + "&select=user_id&limit=1"
  );
  if (!adminResponse.ok) {
    console.error("PPL push organiser allowlist query failed:", adminResponse.status);
    return { admin: null, error: "The PPL organiser allowlist could not be checked (HTTP " + adminResponse.status + ").", status: 503 };
  }
  const admins = await adminResponse.json().catch(() => []);
  if (!Array.isArray(admins) || admins.length === 0) {
    return { admin: null, error: "This account is signed in, but it is not on the PPL organiser allowlist.", status: 403 };
  }
  return { admin: { id: user.id }, status: 200 };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodePemPrivateKey(pem: string): Uint8Array {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function googleAccessToken(serviceAccount: any): Promise<string> {
  if (cachedGoogleToken && cachedGoogleToken.expiresAt > Date.now() + 60_000) {
    return cachedGoogleToken.token;
  }
  if (!serviceAccount?.client_email || !serviceAccount?.private_key || !serviceAccount?.project_id) {
    throw new Error("Firebase service account JSON is missing client_email, private_key or project_id.");
  }

  const tokenUri = serviceAccount.token_uri || "https://oauth2.googleapis.com/token";
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: tokenUri,
    scope: GOOGLE_SCOPE,
    iat: issuedAt,
    exp: issuedAt + 3600
  })));
  const unsignedJwt = header + "." + payload;
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    decodePemPrivateKey(String(serviceAccount.private_key).replace(/\\n/g, "\n")),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(unsignedJwt)
  ));
  const assertion = unsignedJwt + "." + base64Url(signature);
  const tokenResponse = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const tokenBody = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenBody.access_token) {
    throw new Error("Google OAuth token exchange failed: " + cleanText(tokenBody.error_description || tokenBody.error || tokenResponse.status, 300));
  }
  cachedGoogleToken = {
    token: tokenBody.access_token,
    expiresAt: Date.now() + Number(tokenBody.expires_in || 3600) * 1000
  };
  return cachedGoogleToken.token;
}

async function sendFcm(
  serviceAccount: any,
  accessToken: string,
  fcmToken: string,
  title: string,
  body: string,
  url: string,
  tag: string
): Promise<string> {
  const projectId = serviceAccount.project_id;
  const response = await fetch(
    "https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(projectId) + "/messages:send",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          data: {
            title: cleanText(title, 80),
            body: cleanText(body, 180),
            url,
            tag
          },
          webpush: {
            headers: { Urgency: "high" }
          }
        }
      })
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.details?.find((item: any) => item?.errorCode)?.errorCode ||
      payload?.error?.message || "FCM HTTP " + response.status;
    const error = new Error(cleanText(detail, 300));
    (error as any).status = response.status;
    (error as any).fcmCode = detail;
    throw error;
  }
  return String(payload?.name || "");
}

async function deleteStaleToken(url: string, secret: string, token: string) {
  await restRequest(
    url,
    secret,
    "ppl_push_subscriptions?fcm_token=eq." + encodeURIComponent(token),
    { method: "DELETE", headers: { Prefer: "return=minimal" } }
  );
}

async function sendToSubscriptions(
  subscriptions: Array<{ fcm_token: string }>,
  serviceAccount: any,
  supabaseUrl: string,
  secret: string,
  title: string,
  body: string,
  targetUrl: string,
  tag: string
) {
  const accessToken = await googleAccessToken(serviceAccount);
  const results = await Promise.all(subscriptions.map(async (subscription) => {
    try {
      const messageId = await sendFcm(
        serviceAccount, accessToken, subscription.fcm_token,
        title, body, targetUrl, tag
      );
      return { ok: true, messageId };
    } catch (error) {
      const status = Number((error as any)?.status || 0);
      const fcmCode = String((error as any)?.fcmCode || "");
      if (status === 404 || fcmCode === "UNREGISTERED") {
        await deleteStaleToken(supabaseUrl, secret, subscription.fcm_token);
      }
      return { ok: false, error: cleanText(error instanceof Error ? error.message : "FCM send failed.", 250) };
    }
  }));
  return {
    successCount: results.filter((result) => result.ok).length,
    failureCount: results.filter((result) => !result.ok).length,
    errors: results.filter((result) => !result.ok).map((result: any) => result.error).slice(0, 3)
  };
}

async function updatePushLog(
  supabaseUrl: string,
  secret: string,
  teamId: string,
  update: Record<string, unknown>
) {
  const response = await restRequest(
    supabaseUrl,
    secret,
    "ppl_push_notification_log?team_id=eq." + encodeURIComponent(teamId),
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(update)
    }
  );
  if (!response.ok) {
    console.error("Could not update PPL push notification log:", response.status);
  }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  if (request.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), {
      status: 403, headers: { "Content-Type": "application/json" }
    });
  }
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405, origin);

  const publishableKey = request.headers.get("apikey") || "";
  if (!validPublishableKey(publishableKey)) {
    return jsonResponse({ error: "Invalid project API key." }, 401, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const secret = supabaseSecretKey();
  if (!supabaseUrl || !secret) {
    return jsonResponse({ error: "Supabase server configuration is unavailable." }, 503, origin);
  }

  const serviceAccountRaw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON") || "";
  let serviceAccount: any = null;
  if (serviceAccountRaw) {
    try { serviceAccount = JSON.parse(serviceAccountRaw); }
    catch { return jsonResponse({ error: "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON." }, 503, origin); }
  }

  try {
    const payload = await request.json();
    const action = String(payload?.action || "");

    if (action === "registration") {
      const ip = request.headers.get("cf-connecting-ip") ||
        (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
      if (!allowRegistrationRequest(ip)) {
        return jsonResponse({ error: "Too many push notification requests." }, 429, origin);
      }
      if (!serviceAccount) {
        return jsonResponse({
          configured: false,
          error: "Firebase server credentials are not configured yet."
        }, 503, origin);
      }

      const teamId = String(payload?.team_id || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(teamId)) {
        return jsonResponse({ error: "A valid team_id is required." }, 400, origin);
      }

      const teamResponse = await restRequest(
        supabaseUrl, secret,
        "ppl_teams?id=eq." + encodeURIComponent(teamId) +
          "&select=id,sport,team_name,village,status,created_at&limit=1"
      );
      if (!teamResponse.ok) {
        return jsonResponse({ error: "Could not verify the registration." }, 502, origin);
      }
      const teams = await teamResponse.json().catch(() => []);
      const team = Array.isArray(teams) ? teams[0] : null;
      if (!team) return jsonResponse({ error: "Registration not found." }, 404, origin);
      if (team.status !== "Pending") {
        return jsonResponse({ error: "Only a new Pending registration can trigger this notification." }, 409, origin);
      }
      const createdAt = new Date(team.created_at).getTime();
      if (!Number.isFinite(createdAt) || Date.now() - createdAt > 15 * 60_000 || createdAt > Date.now() + 60_000) {
        return jsonResponse({ error: "This notification request is outside the new-registration window." }, 409, origin);
      }

      const subscriptionsResponse = await restRequest(
        supabaseUrl, secret,
        "ppl_push_subscriptions?select=fcm_token&limit=1000"
      );
      if (!subscriptionsResponse.ok) {
        return jsonResponse({ error: "Could not load organiser notification devices." }, 502, origin);
      }
      const subscriptions = await subscriptionsResponse.json().catch(() => []);
      if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
        return jsonResponse({ sent: false, noRecipients: true, message: "No organiser devices have enabled push notifications." }, 200, origin);
      }

      const claimResponse = await restRequest(
        supabaseUrl, secret,
        "ppl_push_notification_log?on_conflict=team_id",
        {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify({ team_id: teamId, status: "processing" })
        }
      );
      if (!claimResponse.ok) return jsonResponse({ error: "Could not reserve the notification attempt." }, 502, origin);
      const claimed = await claimResponse.json().catch(() => []);
      if (!Array.isArray(claimed) || claimed.length === 0) {
        return jsonResponse({ sent: false, duplicate: true }, 200, origin);
      }

      const title = "PPL-2026: New team registration";
      const body = cleanText(team.sport, 40) + ": " +
        cleanText(team.team_name, 80) + " — " + cleanText(team.village, 80);
      const result = await sendToSubscriptions(
        subscriptions, serviceAccount, supabaseUrl, secret,
        title, body, "https://ppl2026.pages.dev/", "ppl-team-" + teamId
      );
      const status = result.successCount === 0 ? "failed" :
        result.failureCount > 0 ? "partial" : "sent";
      await updatePushLog(supabaseUrl, secret, teamId, {
        status,
        success_count: result.successCount,
        failure_count: result.failureCount,
        error_message: result.errors.join("; ").slice(0, 700) || null,
        sent_at: new Date().toISOString()
      });
      return jsonResponse({
        sent: result.successCount > 0,
        success_count: result.successCount,
        failure_count: result.failureCount
      }, 200, origin);
    }

    const adminCheck = await requireAdmin(request, supabaseUrl, publishableKey, secret);
    const admin = adminCheck.admin;
    if (!admin) return jsonResponse({ error: adminCheck.error || "Organiser sign-in is required." }, adminCheck.status || 401, origin);
    if (!serviceAccount) {
      return jsonResponse({ configured: false, error: "Firebase server credentials are not configured yet." }, 503, origin);
    }

    if (action === "subscribe") {
      const token = String(payload?.token || "").trim();
      if (token.length < 50 || token.length > 4096) {
        return jsonResponse({ error: "The Firebase device token is invalid." }, 400, origin);
      }
      const deviceLabel = cleanText(payload?.device_label || "Organiser device", 180);
      const response = await restRequest(
        supabaseUrl, secret,
        "ppl_push_subscriptions?on_conflict=fcm_token",
        {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify({
            user_id: admin.id,
            fcm_token: token,
            device_label: deviceLabel,
            updated_at: new Date().toISOString(),
            last_seen_at: new Date().toISOString()
          })
        }
      );
      if (!response.ok) {
        console.error("Could not save push subscription:", response.status, await response.text().catch(() => ""));
        return jsonResponse({ error: "Could not save this device's push subscription." }, 502, origin);
      }
      return jsonResponse({ subscribed: true }, 200, origin);
    }

    if (action === "unsubscribe") {
      const token = String(payload?.token || "").trim();
      if (!token) return jsonResponse({ error: "A device token is required." }, 400, origin);
      const response = await restRequest(
        supabaseUrl, secret,
        "ppl_push_subscriptions?user_id=eq." + encodeURIComponent(admin.id) +
          "&fcm_token=eq." + encodeURIComponent(token),
        { method: "DELETE", headers: { Prefer: "return=minimal" } }
      );
      if (!response.ok) return jsonResponse({ error: "Could not remove this device's push subscription." }, 502, origin);
      return jsonResponse({ unsubscribed: true }, 200, origin);
    }

    if (action === "test") {
      const response = await restRequest(
        supabaseUrl, secret,
        "ppl_push_subscriptions?user_id=eq." + encodeURIComponent(admin.id) +
          "&select=fcm_token&limit=100"
      );
      if (!response.ok) return jsonResponse({ error: "Could not load your registered devices." }, 502, origin);
      const subscriptions = await response.json().catch(() => []);
      if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
        return jsonResponse({ error: "Enable notifications on this device first." }, 404, origin);
      }
      const result = await sendToSubscriptions(
        subscriptions, serviceAccount, supabaseUrl, secret,
        "PPL-2026: Test notification",
        "Browser notifications are working on your organiser device.",
        "https://ppl2026.pages.dev/", "ppl-test-" + admin.id
      );
      return jsonResponse({
        sent: result.successCount > 0,
        success_count: result.successCount,
        failure_count: result.failureCount
      }, 200, origin);
    }

    return jsonResponse({ error: "Unknown push notification action." }, 400, origin);
  } catch (error) {
    console.error("ppl-push:", error);
    return jsonResponse({
      error: error instanceof Error ? cleanText(error.message, 400) : "Push notification request failed."
    }, 500, origin);
  }
});
