// Website chat box for Hilman Halal Foods: /api/chat
// Needs ANTHROPIC_API_KEY in Vercel. Business facts live in _knowledge.js
const { KNOWLEDGE } = require("./_knowledge");

const WEB = `\nYOU ARE NOW ON THE WEBSITE CHAT BOX, not WhatsApp. Follow the same rules. You cannot send or save enquiries from here, so when a customer wants a quote or a person, give them the WhatsApp number, email or Contact page to send their details. Never say the team already has them.`;
const hits = new Map(); // simple per-visitor limit while the function stays warm

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0];
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 600000);
  if (recent.length >= 20) return res.status(429).json({ error: "limit" });
  hits.set(ip, [...recent, now]);

  const messages = (Array.isArray(req.body && req.body.messages) ? req.body.messages : [])
    .slice(-9)
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return res.status(400).json({ error: "empty" });

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.CLAUDE_MODEL || "claude-haiku-5-5",
        max_tokens: 400,
        system: KNOWLEDGE + WEB,
        messages,
      }),
    });
    if (!r.ok) throw new Error(r.status + " " + (await r.text()));
    const block = ((await r.json()).content || []).find((b) => b.type === "text");
    if (!block) throw new Error("no text");
    return res.status(200).json({ reply: block.text.trim() });
  } catch (e) {
    console.error("chat error", e);
    return res.status(502).json({ error: "unavailable" });
  }
};
