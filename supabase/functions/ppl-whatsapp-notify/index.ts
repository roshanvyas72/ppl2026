import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * Retired legacy WhatsApp notification endpoint.
 *
 * PPL no longer sends registration alerts through WhatsApp. The portal uses
 * the separately authenticated ppl-push organiser browser-notification
 * function. Keep this endpoint as an explicit 410 response so stale callers
 * fail safely instead of sending unsolicited messages.
 */
Deno.serve((_request: Request) => {
  return new Response(
    JSON.stringify({
      error: "This legacy PPL WhatsApp notification endpoint has been retired."
    }),
    {
      status: 410,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    }
  );
});
