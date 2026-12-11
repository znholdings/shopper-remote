// remote/box-names-view.js - B-2744. The phone's Settings card "Names Shopper learned": the words Zach says for his products (from his
// past box lists), each with Remove, and "Learn from past lists". Reads payload.boxes.names (the laptop's list, newest 60); owns no rule -
// Remove / Learn go to the laptop as commands (boxesNamesRemove / boxesNamesLearn). Built with textContent only.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function toast(text, isError) {
    const t = $("toast");
    if (!t) return;
    t.textContent = text;
    t.hidden = false;
    t.classList.toggle("error", !!isError);
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 3500);
  }
  function day(ms) {
    try { return new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" }); } catch { return ""; }
  }
  async function send(btn, name, payload, ok) {
    const R = self.ShopperRemote;
    if (!R || btn.disabled) return;
    btn.disabled = true;
    try {
      const id = await R.sendCommand(name, payload || {});
      if (!id) { toast("Not sent - check the connection.", true); return; }
      const status = await R.waitFor(id);
      toast(status === "done" ? ok : "Not done (" + status + ")", status !== "done");
    } catch (e) {
      toast("Not sent: " + ((e && e.message) || "no connection"), true);
    } finally {
      btn.disabled = false;
    }
  }

  let sig = "";
  function render(p) {
    const host = $("stgBoxNamesHost");
    if (!host) return;
    const b = p && p.boxes ? p.boxes : null;
    const names = b && Array.isArray(b.names) ? b.names : [];
    const total = b && Number.isFinite(Number(b.namesTotal)) ? Number(b.namesTotal) : names.length;
    const s = JSON.stringify([names, total]);
    if (s === sig && host.childNodes.length) return;
    // never redraw under a finger
    if (host.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    const open = !!host.querySelector("details[open]");
    sig = s;
    host.textContent = "";
    const card = el("section", "section stg-card bx-names-card");
    card.appendChild(el("h3", "section-head", "Boxes: names Shopper learned"));
    card.appendChild(el("p", "muted small", "The words you say for a product (\"hair dryers\", \"Kotex liners JX6\"), learned from your past box lists. Shopper tells Claude about them on the next read. A name you stop using drops off after 120 days."));
    const det = el("details", "bx-names-fold");
    if (open) det.open = true;
    det.appendChild(el("summary", null, "Names Shopper learned (" + total + ")"));
    if (!names.length) det.appendChild(el("p", "muted small", "None yet. They come from every box list you upload - or tap Learn from past lists."));
    for (const n of names) {
      const row = el("div", "stg-row bx-name-row");
      const txt = el("div", "bx-name-text");
      txt.appendChild(el("div", null, "\"" + n.words + "\" = " + (n.title || n.asin)));
      txt.appendChild(el("div", "muted small", n.asin + (n.at ? " · used " + day(n.at) : "")));
      row.appendChild(txt);
      const rm = el("button", "ghost-btn bx-name-remove", "Remove");
      rm.type = "button";
      rm.setAttribute("aria-label", "Remove the name " + n.words);
      rm.addEventListener("click", () => send(rm, "boxesNamesRemove", { key: n.key }, "Name removed"));
      row.appendChild(rm);
      det.appendChild(row);
    }
    card.appendChild(det);
    const learn = el("button", "secondary-btn bx-names-learn", "Learn from past lists");
    learn.type = "button";
    learn.addEventListener("click", () => send(learn, "boxesNamesLearn", {}, "Learned from your past lists"));
    card.appendChild(learn);
    host.appendChild(card);
  }

  self.ShopperBoxNames = Object.freeze({ render });
})();
