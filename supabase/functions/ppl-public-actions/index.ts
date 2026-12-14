import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ppl2026.pages.dev",
  "https://roshanvyas72.github.io"
]);

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function jsonResponse(body: unknown, status: number, origin: string, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders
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
    // Fall back to the legacy server-only environment variable.
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function requestIp(request: Request): string {
  // Prefer headers set by the edge proxy. For X-Forwarded-For, use the last
  // address, which is the closest proxy-appended address rather than a
  // potentially caller-supplied first entry.
  const cloudflareIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cloudflareIp) return cloudflareIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for") || "";
  const forwardedParts = forwarded.split(",").map((value) => value.trim()).filter(Boolean);
  return forwardedParts[0] || "";
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function consumeRateLimit(
  supabaseUrl: string,
  secret: string,
  ipHash: string,
  action: string,
  maximum: number
): Promise<boolean> {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/ppl_consume_public_rate_limit", {
    method: "POST",
    headers: {
      apikey: secret,
      Authorization: "Bearer " + secret,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      p_ip_hash: ipHash,
      p_action: action,
      p_window_seconds: 600,
      p_max_requests: maximum
    })
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("PPL public rate-limit check failed:", response.status, detail.slice(0, 250));
    const unavailable = new Error("The registration service is temporarily unavailable. Please retry shortly.") as Error & { httpStatus?: number };
    unavailable.httpStatus = 503;
    throw unavailable;
  }

  const allowed = await response.json().catch(() => null);
  if (typeof allowed !== "boolean") {
    throw new Error("The registration service returned an invalid rate-limit response.");
  }
  return allowed;
}

async function callRpc(
  supabaseUrl: string,
  secret: string,
  name: string,
  args: Record<string, unknown>
) {
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: secret,
      Authorization: "Bearer " + secret,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(args)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(data?.message || data?.details || data?.hint || "The request could not be completed.");
    throw new Error(message.slice(0, 450));
  }
  return data;
}

function isValidFatherName(value: unknown): boolean {
  const name = String(value ?? "").trim();
  if (name.length < 2 || name.length > 100 || !/[A-Za-zऀ-ॿ]/u.test(name)) return false;
  const compact = name.toLocaleLowerCase("en-IN").replace(/[^A-Za-zऀ-ॿ0-9]/gu, "");
  return !new Set([
    "na","unknown","none","nil","notapplicable","notavailable",
    "notknown","notgiven","notprovided","notdisclosed","undisclosed"
  ]).has(compact);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";

  if (request.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 32_000) {
    return jsonResponse({ error: "The submitted data is too large." }, 413, origin);
  }

  const publishableKey = request.headers.get("apikey") || "";
  if (!validPublishableKey(publishableKey)) {
    return jsonResponse({ error: "Invalid project API key." }, 401, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const secret = supabaseSecretKey();
  if (!supabaseUrl || !secret) {
    return jsonResponse({ error: "The PPL registration service is not configured." }, 503, origin);
  }

  try {
    const payload = await request.json();
    if (!isRecord(payload)) {
      return jsonResponse({ error: "Invalid request." }, 400, origin);
    }

    // Hidden form field: legitimate visitors leave this empty. Basic bots
    // that indiscriminately fill every input are rejected before database use.
    if (String(payload.website || "").trim()) {
      return jsonResponse({ error: "The request could not be verified." }, 400, origin);
    }

    const action = String(payload.action || "");
    const allowedActions = new Set(["register_team", "captain_edit_load", "captain_edit_save"]);
    if (!allowedActions.has(action)) {
      return jsonResponse({ error: "Unknown PPL public action." }, 400, origin);
    }

    const ip = requestIp(request);
    if (!ip) {
      return jsonResponse({
        error: "The connection could not be verified. Please refresh the page and retry."
      }, 503, origin);
    }

    // Store a keyed SHA-256 fingerprint, never the visitor's raw IP address.
    const ipHash = await sha256("ppl-2026-public-actions|" + secret + "|" + ip);
    const maximum = action === "register_team" ? 10 : 15;
    const allowed = await consumeRateLimit(supabaseUrl, secret, ipHash, action, maximum);
    if (!allowed) {
      return jsonResponse(
        { error: "Too many requests from this connection. Please wait a few minutes and try again." },
        429,
        origin,
        { "Retry-After": "600" }
      );
    }

    let result: unknown;

    if (action === "register_team") {
      const team = payload.team;
      if (!isRecord(team) || !Array.isArray(team.players)) {
        return jsonResponse({ error: "Team details are incomplete." }, 400, origin);
      }
      if (!isValidFatherName(team.captain_father_name) ||
          team.players.some((player: unknown) =>
            !isRecord(player) || !isValidFatherName(player.father_name)
          )) {
        return jsonResponse({
          error: "Enter actual father names. Dashes, dots, N/A, Unknown and other placeholders are not accepted."
        }, 400, origin);
      }

      result = await callRpc(supabaseUrl, secret, "ppl_submit_team", {
        p_sport: team.sport,
        p_team_name: team.team_name,
        p_village: team.village,
        p_captain_name: team.captain_name,
        p_captain_father_name: team.captain_father_name,
        p_captain_phone: team.captain_phone,
        p_players: team.players
      });
    } else if (action === "captain_edit_load") {
      result = await callRpc(supabaseUrl, secret, "ppl_captain_edit_load", {
        p_registration_code: payload.registration_code,
        p_edit_code: payload.edit_code
      });
    } else {
      if (!isRecord(payload.team) || !Array.isArray(payload.players)) {
        return jsonResponse({ error: "Updated team details are incomplete." }, 400, origin);
      }
      if (!isValidFatherName(payload.team.captain_father_name) ||
          payload.players.some((player: unknown) =>
            !isRecord(player) || !isValidFatherName(player.father_name)
          )) {
        return jsonResponse({
          error: "Enter actual father names. Dashes, dots, N/A, Unknown and other placeholders are not accepted."
        }, 400, origin);
      }
      result = await callRpc(supabaseUrl, secret, "ppl_captain_edit_team", {
        p_registration_code: payload.registration_code,
        p_edit_code: payload.edit_code,
        p_team: payload.team,
        p_players: payload.players
      });
    }

    return jsonResponse(result, 200, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The PPL request could not be completed.";
    const status = Number((error as Error & { httpStatus?: number })?.httpStatus) || 400;
    return jsonResponse({ error: message.slice(0, 450) }, status, origin);
  }
});
