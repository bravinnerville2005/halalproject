(() => {
  const css = document.createElement("style");
  css.textContent = `
.hc-btn,.hc-box{position:fixed;left:16px;z-index:9999;font:15px/1.4 system-ui,sans-serif}
.hc-btn{bottom:16px;background:#25582f;color:#fff;border:1px solid #7ac92f;border-radius:30px;padding:12px 18px;cursor:pointer}
.hc-box{bottom:76px;width:min(340px,calc(100vw - 32px));height:min(440px,70vh);display:flex;flex-direction:column;background:#fff;color:#0b120d;border-radius:16px;box-shadow:0 20px 50px #0006;overflow:hidden}
.hc-box[hidden]{display:none}
.hc-head{background:#25582f;color:#fff;padding:12px 14px}
.hc-log{flex:1;overflow-y:auto;padding:12px}
.hc-log p{margin:0 0 8px;padding:8px 12px;border-radius:12px;background:#eef5ea;white-space:pre-wrap;width:fit-content;max-width:85%}
.hc-log p.me{margin-left:auto;background:#d8f0c2}
.hc-form{display:flex;gap:6px;padding:8px;border-top:1px solid #ddd}
.hc-form input{flex:1;min-width:0;font-size:16px;padding:8px;border:1px solid #bbb;border-radius:8px}
.hc-form button{background:#25582f;color:#fff;border:0;border-radius:8px;padding:0 14px}`;
  document.head.append(css);
  document.body.insertAdjacentHTML("beforeend", `
<button class="hc-btn" type="button">💬 Ask us</button>
<div class="hc-box" hidden role="dialog" aria-label="Chat with Hilman Halal Foods">
  <div class="hc-head">Hilman Halal Foods · AI assistant</div>
  <div class="hc-log" aria-live="polite"></div>
  <form class="hc-form"><input aria-label="Your question" placeholder="Type your question" maxlength="1000"><button>Send</button></form>
</div>`);
  const $ = (s) => document.querySelector(s);
  const box = $(".hc-box"), log = $(".hc-log"), form = $(".hc-form"), input = form.querySelector("input");
  const history = [];
  let busy = false;
  const add = (text, me) => {
    const p = document.createElement("p");
    p.textContent = text;
    if (me) p.className = "me";
    log.append(p);
    log.scrollTop = log.scrollHeight;
    return p;
  };
  add("Hello! Ask me about our meat, fresh produce or how to get a quote.");
  $(".hc-btn").onclick = () => { box.hidden = !box.hidden; if (!box.hidden) input.focus(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q || busy) return;
    busy = true;
    input.value = "";
    add(q, true);
    history.push({ role: "user", content: q });
    const p = add("…");
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history }) });
      const d = await r.json();
      if (!r.ok || !d.reply) throw new Error();
      p.textContent = d.reply;
      history.push({ role: "assistant", content: d.reply });
    } catch {
      history.pop();
      p.textContent = "Sorry, I can't answer right now. WhatsApp or call +254 798 727 483.";
    }
    log.scrollTop = log.scrollHeight;
    busy = false;
  };
})();
