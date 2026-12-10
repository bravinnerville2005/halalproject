// WhatsApp customer assistant for Hilman Halal Foods.
// Runs as a Vercel serverless function at /api/whatsapp
// Needs these environment variables in Vercel (Settings > Environment Variables):
//   WEBHOOK_KEY, VERIFY_TOKEN, WHATSAPP_TOKEN, PHONE_NUMBER_ID, ANTHROPIC_API_KEY
// Optional: CLAUDE_MODEL (default claude-haiku-5-5)

const { KNOWLEDGE } = require("./_knowledge");

const GRAPH = "https://graph.facebook.com/v21.0";
const FALLBACK =
  "Sorry, I couldn't answer that just now. Please call us on +254 798 727 483 or email info@hilmanhalal.co.ke and our team will help you.";

// Short-term memory, kept while the function instance stays warm.
// It can reset between visits, which is fine for quick questions.
const history = globalThis.__hhfHistory || (globalThis.__hhfHistory = new Map());
const seen = globalThis.__hhfSeen || (globalThis.__hhfSeen = new Set());
const MAX_TURNS = 8;
const TTL_MS = 60 * 60 * 1000;

function remember(from, role, content) {
  const now = Date.now();
  const h = history.get(from);
  const fresh = h && now - h.t < TTL_MS ? h.msgs : [];
  fresh.push({ role, content });
  history.set(from, { t: now, msgs: fresh.slice(-MAX_TURNS) });
}

function recall(from) {
  const h = history.get(from);
  return h && Date.now() - h.t < TTL_MS ? h.msgs : [];
}

async function sendText(to, body) {
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = process.env;
  const r = await fetch(`${GRAPH}/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: body.slice(0, 3800) },
    }),
  });
  if (!r.ok) console.error("WhatsApp send failed", r.status, await r.text());
}

async function markRead(messageId) {
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = process.env;
  try {
    await fetch(`${GRAPH}/${PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      }),
    });
  } catch (e) {
    /* not important */
  }
}

async function askClaude(from, text) {
  const model = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  const messages = [...recall(from), { role: "user", content: text }];
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      system: KNOWLEDGE,
      messages,
    }),
  });
  if (!r.ok) {
    console.error("Claude request failed", r.status, await r.text());
    return null;
  }
  const data = await r.json();
  const block = (data.content || []).find((b) => b.type === "text");
  return block && block.text ? block.text.trim() : null;
}

module.exports = async (req, res) => {
  const { WEBHOOK_KEY, VERIFY_TOKEN, PHONE_NUMBER_ID } = process.env;

  // The secret in the webhook address keeps strangers out.
  if (!WEBHOOK_KEY || req.query.key !== WEBHOOK_KEY) {
    return res.status(403).send("Forbidden");
  }

  // Meta checks the webhook with a GET request when you set it up.
  if (req.method === "GET") {
    if (
      req.query["hub.mode"] === "subscribe" &&
      req.query["hub.verify_token"] === VERIFY_TOKEN
    ) {
      return res.status(200).send(req.query["hub.challenge"]);
    }
    return res.status(403).send("Forbidden");
  }

  if (req.method !== "POST") return res.status(405).end();

  try {
    const value = req.body && req.body.entry && req.body.entry[0] &&
      req.body.entry[0].changes && req.body.entry[0].changes[0] &&
      req.body.entry[0].changes[0].value;
    const msg = value && value.messages && value.messages[0];

    // Delivery receipts and other events: nothing to answer.
    if (!msg) return res.status(200).send("ok");
    if (value.metadata && value.metadata.phone_number_id !== PHONE_NUMBER_ID) {
      return res.status(200).send("ok");
    }

    // Meta can send the same message twice; answer it once.
    if (seen.has(msg.id)) return res.status(200).send("ok");
    seen.add(msg.id);
    if (seen.size > 500) seen.delete(seen.values().next().value);

    const from = msg.from;
    markRead(msg.id);

    if (msg.type !== "text") {
      await sendText(
        from,
        "Thanks for your message! I can only read text messages. Please type your question, or call us on +254 798 727 483."
      );
      return res.status(200).send("ok");
    }

    const text = String(msg.text.body || "").slice(0, 1000);
    const reply = (await askClaude(from, text)) || FALLBACK;

    remember(from, "user", text);
    remember(from, "assistant", reply);
    console.log(JSON.stringify({ from, in: text, out: reply }));

    await sendText(from, reply);
    return res.status(200).send("ok");
  } catch (err) {
    console.error("Assistant error", err);
    return res.status(200).send("ok");
  }
};
