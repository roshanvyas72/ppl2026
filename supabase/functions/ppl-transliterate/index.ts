import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://ppl2026.pages.dev",
  "https://roshanvyas72.github.io"
]);
const recentRequests = new Map<string, { start: number; count: number }>();

function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

function valuesFromEnvJson(name: string): string[] {
  try {
    const raw = JSON.parse(Deno.env.get(name) || "{}");
    return Object.values(raw).flatMap((item: any) => {
      if (typeof item === "string") return [item];
      if (item && typeof item === "object") {
        return [item.api_key, item.key, item.value].filter((v) => typeof v === "string");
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

function keyFromEnvJson(name: string): string {
  try {
    const raw = JSON.parse(Deno.env.get(name) || "{}");
    const item = raw.default ?? Object.values(raw)[0];
    if (typeof item === "string") return item;
    if (item && typeof item === "object") return item.api_key || item.key || item.value || "";
  } catch {
    return "";
  }
  return "";
}

function serviceKey(): string {
  return keyFromEnvJson("SUPABASE_SECRET_KEYS") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function allowRequest(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const existing = recentRequests.get(ip);
  if (!existing || now - existing.start >= windowMs) {
    recentRequests.set(ip, { start: now, count: 1 });
    return true;
  }
  existing.count += 1;
  return existing.count <= 60;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function apiKeys() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const secret = serviceKey();
  const sarvam = Deno.env.get("SARVAM_API_KEY") || "";
  return { url, secret, sarvam };
}

async function cacheRead(url: string, key: string, hashes: string[]) {
  const found = new Map<string, string>();
  for (let i = 0; i < hashes.length; i += 100) {
    const group = hashes.slice(i, i + 100);
    const query = new URLSearchParams({
      select: "source_hash,translated_text",
      source_hash: "in.(" + group.join(",") + ")"
    });
    const headers = { apikey: key, Authorization: "Bearer " + key };
    const cacheResponse = await fetch(
      url + "/rest/v1/ppl_public_transliteration_cache?" + query.toString(),
      { headers }
    );
    if (!cacheResponse.ok) throw new Error("Translation cache read failed (" + cacheResponse.status + ").");
    const cacheRows = await cacheResponse.json();
    for (const row of cacheRows) found.set(row.source_hash, row.translated_text);

    // Organiser-approved values always win over automatic cache values.
    const overrideResponse = await fetch(
      url + "/rest/v1/ppl_public_transliteration_overrides?" + query.toString(),
      { headers }
    );
    if (!overrideResponse.ok) throw new Error("Translation override read failed (" + overrideResponse.status + ").");
    const overrideRows = await overrideResponse.json();
    for (const row of overrideRows) found.set(row.source_hash, row.translated_text);
  }
  return found;
}
async function cacheWrite(url: string, key: string, rows: Array<Record<string, string>>) {
  if (!rows.length) return;
  const response = await fetch(url + "/rest/v1/ppl_public_transliteration_cache?on_conflict=source_hash", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify(rows)
  });
  if (!response.ok) throw new Error("Translation cache write failed (" + response.status + ").");
}

const SARVAM_MIN_INTERVAL_MS = 1200;
let lastSarvamRequestAt = 0;

async function callSarvam(input: string, targetCode: string, apiKey: string) {
  const retryDelays = [3000, 6000, 12000, 20000];
  for (let attempt = 0; ; attempt++) {
    const waitForSlot = SARVAM_MIN_INTERVAL_MS - (Date.now() - lastSarvamRequestAt);
    if (waitForSlot > 0) await new Promise((resolve) => setTimeout(resolve, waitForSlot));
    lastSarvamRequestAt = Date.now();

    const response = await fetch("https://api.sarvam.ai/transliterate", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        input,
        source_language_code: "auto",
        target_language_code: targetCode,
        numerals_format: "international",
        spoken_form: false
      })
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body;
    const message = body?.error?.message || body?.message ||
      "Transliteration provider error (" + response.status + ").";
    if ((response.status === 429 || response.status === 503) && attempt < retryDelays.length) {
      const retryAfter = Number(response.headers.get("retry-after") || 0);
      const delay = retryAfter > 0 ? Math.min(retryAfter * 1000, 60000) : retryDelays[attempt];
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }
    throw new Error(message);
  }
}

async function callSarvamTranslate(input: string, targetCode: string, apiKey: string) {
  const retryDelays = [3000, 6000, 12000, 20000];
  for (let attempt = 0; ; attempt++) {
    const waitForSlot = SARVAM_MIN_INTERVAL_MS - (Date.now() - lastSarvamRequestAt);
    if (waitForSlot > 0) await new Promise((resolve) => setTimeout(resolve, waitForSlot));
    lastSarvamRequestAt = Date.now();

    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        input,
        source_language_code: "auto",
        target_language_code: targetCode,
        model: "mayura:v1",
        mode: "formal",
        numerals_format: "international"
      })
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body;
    const message = body?.error?.message || body?.message ||
      "Translation provider error (" + response.status + ").";
    if ((response.status === 429 || response.status === 503) && attempt < retryDelays.length) {
      const retryAfter = Number(response.headers.get("retry-after") || 0);
      const delay = retryAfter > 0 ? Math.min(retryAfter * 1000, 60000) : retryDelays[attempt];
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }
    throw new Error(message);
  }
}

function splitIntoBatches(texts: string[]) {
  const batches: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const text of texts) {
    const nextSize = text.length + (current.length ? 1 : 0);
    if (current.length && size + nextSize > 850) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(text);
    size += text.length + (current.length > 1 ? 1 : 0);
  }
  if (current.length) batches.push(current);
  return batches;
}

function preserveStandaloneLatinLetters(source: string, translated: string): string {
  const originalWords = source.match(/\S+/g) || [];
  const translatedWords = translated.match(/\S+/g) || [];
  if (originalWords.length !== translatedWords.length) return translated;
  return translatedWords.map((word, index) => {
    const original = originalWords[index];
    const identifier = original.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    return /^[A-Z]$/.test(identifier) ? original : word;
  }).join(" ");
}

async function convertBatch(
  texts: string[],
  targetCode: string,
  apiKey: string,
  conversionMode: "transliterate" | "translate",
  onResult: (source: string, output: string) => Promise<void>
) {
  const results: string[] = [];
  // Both providers return one output per request. Process sequentially with
  // spacing so a directory refresh cannot burst the provider API.
  for (const source of texts) {
    const body = conversionMode === "translate"
      ? await callSarvamTranslate(source, targetCode, apiKey)
      : await callSarvam(source, targetCode, apiKey);
    const rawOutput = conversionMode === "translate" ? body.translated_text : body.transliterated_text;
    const rawResult = String(rawOutput || "").trim() || source;
    const output = conversionMode === "transliterate" && targetCode === "hi-IN"
      ? preserveStandaloneLatinLetters(source, rawResult)
      : rawResult;
    results.push(output);
    await onResult(source, output);
  }
  return results;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  if (request.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response("ok", { headers: cors(origin) });
  }
  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), {
      status: 403, headers: { "Content-Type": "application/json" }
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);

  const publishableKey = request.headers.get("apikey") || "";
  if (!validPublishableKey(publishableKey)) return json({ error: "Invalid project API key." }, 401, origin);

  const ip = request.headers.get("cf-connecting-ip") ||
    (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  if (!allowRequest(ip)) return json({ error: "Too many transliteration requests. Please retry shortly." }, 429, origin);

  const { url, secret, sarvam } = apiKeys();
  if (!url || !secret) return json({ error: "Supabase server configuration is unavailable." }, 503, origin);
  if (!sarvam) return json({
    error: "Transliteration is not configured. Add SARVAM_API_KEY under Supabase Edge Function Secrets."
  }, 503, origin);

  try {
    const payload = await request.json();
    const target = payload?.target_language;
    const conversionMode = payload?.conversion_mode === "translate" ? "translate" : "transliterate";
    if (!["hi", "en"].includes(target)) return json({ error: "target_language must be hi or en." }, 400, origin);
    if (!Array.isArray(payload?.texts) || payload.texts.length > 800) {
      return json({ error: "Send an array of up to 800 text values." }, 400, origin);
    }

    const texts = [...new Set(payload.texts.map((value: unknown) =>
      String(value ?? "").trim().replace(/[\r\n]+/g, " ")
    ).filter((value: string) => value.length > 0))];
    const maxTextLength = conversionMode === "translate" ? 1000 : 250;
    if (texts.some((value) => value.length > maxTextLength) || texts.reduce((sum, value) => sum + value.length, 0) > 40_000) {
      return json({ error: "Text values exceed the allowed length for this conversion mode." }, 400, origin);
    }

    const targetCode = target === "hi" ? "hi-IN" : "en-IN";
    const scriptRegex = /[\u0900-\u097F]/u;
    // Keep semantic translations in a separate cache namespace from existing
    // transliterations so proper names retain their approved romanized forms.
    const hashPrefix = conversionMode === "translate" ? "translate\u0000" : "";
    const hashes = await Promise.all(texts.map((text) => sha256(hashPrefix + target + "\u0000" + text)));
    const cached = await cacheRead(url, secret, hashes);
    const results = new Map<string, string>();
    const pending: Array<{ text: string; hash: string }> = [];
    const cacheRows: Array<Record<string, string>> = [];

    for (let i = 0; i < texts.length; i++) {
      const text = texts[i];
      const hash = hashes[i];
      const hasDevanagari = scriptRegex.test(text);
      const hasLatin = /[A-Za-z]/.test(text);
      const alreadyTarget = target === "hi" ? (hasDevanagari && !hasLatin) : !hasDevanagari;
      if (cached.has(hash)) {
        const cachedOutput = cached.get(hash)!;
        const adjustedOutput = target === "hi" && conversionMode === "transliterate"
          ? preserveStandaloneLatinLetters(text, cachedOutput)
          : cachedOutput;
        results.set(text, adjustedOutput);
        if (adjustedOutput !== cachedOutput) {
          cacheRows.push({
            source_hash: hash,
            source_text: text,
            target_language: target,
            translated_text: adjustedOutput
          });
        }      } else if (alreadyTarget || !/[A-Za-z\u0900-\u097F]/u.test(text)) {
        results.set(text, text);
        pending.push({ text, hash });
      } else {
        pending.push({ text, hash });
      }
    }

    const needsConversion = pending.filter(({ text }) => {
      const hasDevanagari = scriptRegex.test(text);
      const hasLatin = /[A-Za-z]/.test(text);
      return target === "hi" ? hasLatin : hasDevanagari;
    });

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      if (results.has(item.text)) continue;
      const hasDevanagari = scriptRegex.test(item.text);
      const hasLatin = /[A-Za-z]/.test(item.text);
      if ((target === "hi" && !hasLatin) || (target === "en" && !hasDevanagari)) {
        results.set(item.text, item.text);
        cacheRows.push({
          source_hash: item.hash, source_text: item.text,
          target_language: target, translated_text: item.text
        });
      }
    }

    // Persist unchanged-script entries before making provider calls.
    await cacheWrite(url, secret, cacheRows);
    cacheRows.length = 0;

    const hashByText = new Map(texts.map((text, index) => [text, hashes[index]]));
    const toConvert = needsConversion.filter(({ text }) => !results.has(text));
    for (const batch of splitIntoBatches(toConvert.map((item) => item.text))) {
      try {
        await convertBatch(batch, targetCode, sarvam, conversionMode, async (source, output) => {
          results.set(source, output);
          cacheRows.push({
            source_hash: hashByText.get(source)!,
            source_text: source,
            target_language: target,
            translated_text: output
          });
          if (cacheRows.length >= 5) {
            await cacheWrite(url, secret, cacheRows);
            cacheRows.length = 0;
          }
        });
      } finally {
        // Preserve partial progress if the provider rate-limits midway through a batch.
        if (cacheRows.length) {
          await cacheWrite(url, secret, cacheRows);
          cacheRows.length = 0;
        }
      }
    }
    return json({
      target_language: target,
      translations: texts.map((source_text) => ({
        source_text,
        translated_text: results.get(source_text) || source_text
      }))
    }, 200, origin);
  } catch (error) {
    console.error("ppl-transliterate:", error);
    return json({ error: error instanceof Error ? error.message : "Transliteration failed." }, 502, origin);
  }
});
