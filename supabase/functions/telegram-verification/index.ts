import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS") || "{}";
const secretKeys = JSON.parse(secretKeysRaw);
const serviceRoleKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET")!;
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

type TelegramMessage = {
  message_id: number;
  from?: { id: number; is_bot?: boolean; first_name?: string };
  chat: { id: number; type: string };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
};

function normalisePhone(value: string): string {
  const raw = String(value || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15) return "+" + digits;
  if (digits.length === 10) return "+91" + digits;
  if (digits.length === 12 && digits.startsWith("91")) return "+" + digits;
  if (digits.length >= 8 && digits.length <= 15) return "+" + digits;
  return "";
}

async function sendMessage(chatId: number, text: string, replyMarkup?: unknown) {
  const payload: Record<string, unknown> = { chat_id: chatId, text };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  const response = await fetch("https://api.telegram.org/bot" + botToken + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error("Telegram sendMessage failed: " + body);
  }
}

const contactKeyboard = {
  keyboard: [[{ text: "Share My Phone Number", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
  is_persistent: true
};

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response("PPL Telegram verification webhook", { status: 200 });
  if (!supabaseUrl || !serviceRoleKey || !botToken || !webhookSecret) {
    return new Response("Function secrets are not configured", { status: 500 });
  }
  const receivedSecret = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (receivedSecret !== webhookSecret) return new Response("Unauthorized", { status: 401 });

  try {
    const update = await request.json();
    const message = update?.message as TelegramMessage | undefined;
    if (!message?.from || message.from.is_bot || message.chat?.type !== "private") {
      return new Response("ok", { status: 200 });
    }

    if (message.text?.startsWith("/start")) {
      const parts = message.text.trim().split(/\s+/);
      const token = parts[1] || "";
      if (!/^[a-f0-9]{36}$/i.test(token)) {
        await sendMessage(message.chat.id, "To verify your mobile for PPL 2026, start from the registration website and open the unique Telegram verification link.");
        return new Response("ok", { status: 200 });
      }
      const { data: challenge, error } = await admin
        .from("ppl_telegram_challenges")
        .select("token, phone_e164, expires_at, verified_at")
        .eq("token", token)
        .is("verified_at", null)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error || !challenge) {
        await sendMessage(message.chat.id, "This PPL verification link is invalid or has expired. Return to the PPL website and create a new link.");
        return new Response("ok", { status: 200 });
      }
      const { error: saveError } = await admin
        .from("ppl_telegram_challenges")
        .update({ telegram_user_id: message.from.id, telegram_chat_id: message.chat.id })
        .eq("token", token);
      if (saveError) throw saveError;
      await sendMessage(
        message.chat.id,
        "PPL 2026 mobile verification\n\nTap the button below to share your own Telegram phone number. It must match the number you entered on the PPL website. This one-time link expires in 10 minutes.",
        contactKeyboard
      );
      return new Response("ok", { status: 200 });
    }

    if (message.contact) {
      const contact = message.contact;
      if (!contact.user_id || contact.user_id !== message.from.id) {
        await sendMessage(message.chat.id, "Please use the Share My Phone Number button. Sending another person's contact cannot verify your PPL registration.");
        return new Response("ok", { status: 200 });
      }
      const { data: challenge, error } = await admin
        .from("ppl_telegram_challenges")
        .select("token, user_id, phone_e164, expires_at")
        .eq("telegram_user_id", message.from.id)
        .eq("telegram_chat_id", message.chat.id)
        .is("verified_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !challenge) {
        await sendMessage(message.chat.id, "No active PPL verification request was found. Return to the PPL website and create a new verification link.");
        return new Response("ok", { status: 200 });
      }

      const sharedPhone = normalisePhone(contact.phone_number);
      if (!sharedPhone || sharedPhone !== challenge.phone_e164) {
        await sendMessage(message.chat.id, "The Telegram number you shared does not match the mobile number entered on the PPL website. Return to the website and start again with the correct number.");
        return new Response("ok", { status: 200 });
      }

      const now = new Date().toISOString();
      const { error: verificationError } = await admin
        .from("ppl_captain_verifications")
        .upsert({
          user_id: challenge.user_id,
          phone_e164: sharedPhone,
          provider: "telegram",
          telegram_user_id: message.from.id,
          verified_at: now
        }, { onConflict: "user_id" });
      if (verificationError) {
        await sendMessage(message.chat.id, "This Telegram account or mobile number is already linked to another PPL captain session. Please contact the tournament organiser.");
        return new Response("ok", { status: 200 });
      }

      const { error: challengeError } = await admin
        .from("ppl_telegram_challenges")
        .update({ verified_at: now })
        .eq("token", challenge.token);
      if (challengeError) throw challengeError;

      await sendMessage(message.chat.id, "Your mobile number has been verified for PPL 2026. Return to the registration website and continue.");
      return new Response("ok", { status: 200 });
    }

    await sendMessage(message.chat.id, "To verify for PPL 2026, open the verification link from the registration website and follow the Share My Phone Number step.");
    return new Response("ok", { status: 200 });
  } catch (error) {
    console.error("PPL Telegram verification error:", error);
    return new Response("Webhook processing failed", { status: 500 });
  }
});
