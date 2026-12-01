import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ppl2026.pages.dev",
  "https://roshanvyas72.github.io"
]);
const recentRequests = new Map<string, { startedAt: number; count: number }>();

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
    headers: { ...corsHeaders(origin), "Content-Type": "application/json", "Cache-Control": "no-store" }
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

function allowRequest(ip: string): boolean {
  const now = Date.now();
  const existing = recentRequests.get(ip);
  if (!existing || now - existing.startedAt >= 60_000) {
    recentRequests.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  existing.count += 1;
  return existing.count <= 10;
}

function cleanText(value: unknown, maxLength: number): string {
  return String(value ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, maxLength);
}

async function restRequest(url: string, secret: string, path: string, init: RequestInit = {}) {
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

async function updateNotificationLog(
  url: string,
  secret: string,
  teamId: string,
  update: Record<string, unknown>
) {
  const response = await restRequest(
    url,
    secret,
    "ppl_whatsapp_notification_log?team_id=eq." + encodeURIComponent(teamId),
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(update)
    }
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Could not update PPL WhatsApp notification log:", response.status, detail);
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

  const ip = request.headers.get("cf-connecting-ip") ||
    (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  if (!allowRequest(ip)) return jsonResponse({ error: "Too many notification requests." }, 429, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = supabaseSecretKey();
  const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN") || "";
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";
  const recipient = (Deno.env.get("PPL_WHATSAPP_TO") || "").replace(/\D/g, "");
  const templateName = Deno.env.get("PPL_WHATSAPP_TEMPLATE_NAME") || "ppl_new_team_registration";
  const templateLanguage = Deno.env.get("PPL_WHATSAPP_TEMPLATE_LANGUAGE") || "en";
  const graphVersion = Deno.env.get("META_GRAPH_API_VERSION") || "v27.0";

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: "Supabase server configuration is unavailable." }, 503, origin);
  }
  if (!accessToken || !phoneNumberId || !recipient) {
    return jsonResponse({
      configured: false,
      error: "WhatsApp secrets are not configured. Add WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and PPL_WHATSAPP_TO."
    }, 503, origin);
  }
  if (!/^\d{8,15}$/.test(recipient)) {
    return jsonResponse({ error: "PPL_WHATSAPP_TO must be an international phone number with country code, digits only." }, 503, origin);
  }
  if (!/^[a-z0-9_]{1,512}$/.test(templateName)) {
    return jsonResponse({ error: "Invalid WhatsApp template name configuration." }, 503, origin);
  }

  try {
    const payload = await request.json();
    const teamId = String(payload?.team_id || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(teamId)) {
      return jsonResponse({ error: "A valid team_id is required." }, 400, origin);
    }

    // Fetch the registration server-side. Never trust team/captain names from the browser.
    const teamResponse = await restRequest(
      supabaseUrl,
      serviceKey,
      "ppl_teams?id=eq." + encodeURIComponent(teamId) +
        "&select=id,sport,team_name,village,captain_name,registration_ref,status,created_at&limit=1"
    );
    if (!teamResponse.ok) {
      const detail = await teamResponse.text().catch(() => "");
      throw new Error("Could not verify the registration (" + teamResponse.status + "): " + detail.slice(0, 250));
    }
    const teams = await teamResponse.json();
    const team = Array.isArray(teams) ? teams[0] : null;
    if (!team) return jsonResponse({ error: "Registration not found." }, 404, origin);
    if (team.status !== "Pending") return jsonResponse({ error: "Only a new Pending registration can trigger this notification." }, 409, origin);

    const createdAt = new Date(team.created_at).getTime();
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > 15 * 60_000 || createdAt > Date.now() + 60_000) {
      return jsonResponse({ error: "This notification request is outside the new-registration window." }, 409, origin);
    }

    // One notification attempt per team. The unique team_id prevents duplicate sends.
    const claimResponse = await restRequest(
      supabaseUrl,
      serviceKey,
      "ppl_whatsapp_notification_log?on_conflict=team_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ team_id: teamId, status: "processing" })
      }
    );
    if (!claimResponse.ok) {
      const detail = await claimResponse.text().catch(() => "");
      throw new Error("Could not claim notification delivery (" + claimResponse.status + "): " + detail.slice(0, 250));
    }
    const claimed = await claimResponse.json().catch(() => []);
    if (!Array.isArray(claimed) || claimed.length === 0) {
      return jsonResponse({ sent: false, duplicate: true, message: "A WhatsApp notification attempt already exists for this registration." }, 200, origin);
    }

    const parameters = [
      cleanText(team.sport, 40),
      cleanText(team.team_name, 80),
      cleanText(team.captain_name, 100),
      cleanText(team.village, 80),
      cleanText(team.registration_ref, 32)
    ];
    const messageBody = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "template",
      template: {
        name: templateName,
        language: { code: templateLanguage },
        components: [{
          type: "body",
          parameters: parameters.map((text) => ({ type: "text", text }))
        }]
      }
    };

    try {
      const whatsappResponse = await fetch(
        "https://graph.facebook.com/" + graphVersion + "/" + encodeURIComponent(phoneNumberId) + "/messages",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + accessToken,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(messageBody)
        }
      );
      const whatsappBody = await whatsappResponse.json().catch(() => ({}));
      if (!whatsappResponse.ok) {
        const metaMessage = cleanText(whatsappBody?.error?.message || "WhatsApp API error (" + whatsappResponse.status + ")", 700);
        throw new Error(metaMessage);
      }

      const messageId = String(whatsappBody?.messages?.[0]?.id || "");
      await updateNotificationLog(supabaseUrl, serviceKey, teamId, {
        status: "sent",
        provider_message_id: messageId || null,
        error_message: null,
        sent_at: new Date().toISOString()
      });
      return jsonResponse({ sent: true, message_id: messageId }, 200, origin);
    } catch (sendError) {
      const errorMessage = cleanText(sendError instanceof Error ? sendError.message : "WhatsApp send failed.", 700);
      await updateNotificationLog(supabaseUrl, serviceKey, teamId, {
        status: "failed",
        error_message: errorMessage
      });
      console.error("PPL WhatsApp delivery failed:", errorMessage);
      return jsonResponse({ sent: false, error: "WhatsApp notification could not be delivered." }, 502, origin);
    }
  } catch (error) {
    console.error("ppl-whatsapp-notify:", error);
    return jsonResponse({
      error: error instanceof Error ? error.message : "WhatsApp notification failed."
    }, 502, origin);
  }
});
