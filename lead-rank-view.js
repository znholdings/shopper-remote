// remote/lead-rank-view.js - B-3004: the pack rank right after Send to Buylist on the phone, and "Pack rank missing - Rank packs" on a sent lead / its
// Buy list card. The same question as the Buy Queue's Rank button (packRankStatus / packRankQuestion / packRankSave, the editor of pack-rank-view.js),
// with "Open source page" on top. One pop-up at a time; what is still unanswered is kept on the phone, so it is there when he comes back from the store
// page. Nothing is ordered or started from here.
(function () {
  "use strict";
  const KEY = "shopperPhoneRankPending";
  const STALE_MS = 5 * 60 * 1000;
  const CHUNK = 20; // one status answer must fit the relay's result limit
  const missing = new Map(); // asin -> the line the question is built from
  const checked = new Map();
  let want = new Set(), timer = null, box = null;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const btn = (text, cls, fn) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); fn(); });
    return b;
  };
  const load = () => {
    try { const a = JSON.parse(window.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => x && x.line && x.line.asin) : []; } catch (e) { return []; }
  };
  let pending = load();
  const persist = () => { try { window.localStorage.setItem(KEY, JSON.stringify(pending)); } catch (e) { /* kept while the app is open */ } };

  async function run(name, payload) {
    const M = window.ShopperManualPrint;
    if (!M || typeof M.runCommand !== "function") return { ok: false, reason: "The phone is not connected yet." };
    const out = await M.runCommand(name, payload);
    const r = out && out.result;
    if (out && out.status === "done" && r && r.ok !== false && !r.truncated) return r;
    return { ok: false, reason: String((r && (r.reason || r.error)) || (out && out.reason) || "The computer did not answer.").slice(0, 200) };
  }

  function fill(node) {
    const asin = node.getAttribute("data-rank-asin");
    node.textContent = "";
    node.hidden = !missing.has(asin);
    if (node.hidden) return;
    node.appendChild(el("span", "lr-words", "Pack rank missing"));
    node.appendChild(btn("Rank packs", "mini-btn lr-btn", () => { if (missing.has(asin)) queue(missing.get(asin), true); }));
  }
  const repaint = () => { for (const node of document.querySelectorAll("[data-rank-asin]")) fill(node); };

  async function status(asins) {
    for (let i = 0; i < asins.length; i += CHUNK) {
      const part = asins.slice(i, i + CHUNK);
      for (const a of part) checked.set(a, Date.now());
      const r = await run("packRankStatus", { asins: part, details: true });
      if (!r.ok) { for (const a of part) checked.set(a, Date.now() - STALE_MS + 60 * 1000); continue; } // asked again in a minute
      for (const a of part) missing.delete(a);
      for (const [a, line] of Object.entries(r.lines || {})) missing.set(a, line);
      repaint();
    }
  }

  /** an element that shows "Pack rank missing [Rank packs]" while this product has no saved rank */
  function mark(asin) {
    const node = el("span", "lr-mark");
    node.setAttribute("data-rank-asin", asin);
    node.setAttribute("data-nosearch", "1");
    fill(node);
    if (!(Date.now() - (checked.get(asin) || 0) < STALE_MS)) {
      want.add(asin);
      if (!timer) timer = setTimeout(() => { timer = null; const asins = [...want]; want = new Set(); status(asins).catch(() => null); }, 300);
    }
    return node;
  }

  function close() {
    if (box) box.remove();
    box = null;
  }
  function finish(entry) {
    pending = pending.filter((x) => x !== entry);
    persist();
    close();
    repaint();
    show();
  }

  function show() {
    if (box || !pending.length) return;
    const entry = pending[0];
    const line = entry.line;
    box = el("div", "rc-overlay lr-phone");
    const card = el("div", "rc-card lr-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "Pack rank");
    box.appendChild(card);
    card.appendChild(el("h3", "lr-head", "Pack rank - " + line.asin));
    if (line.title) card.appendChild(el("p", "lr-title", line.title));
    if (line.sourceUrl && /^https:\/\//i.test(line.sourceUrl)) {
      const a = el("a", "secondary-btn lr-open", "Open source page");
      a.href = line.sourceUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      card.appendChild(a);
    }
    const note = el("p", "lr-note");
    note.setAttribute("aria-live", "polite");
    card.appendChild(note);
    const slot = el("div", "lr-slot");
    card.appendChild(slot);
    const foot = el("div", "lr-foot");
    const again = btn("Read again", "secondary-btn lr-again", () => read());
    again.hidden = true;
    foot.appendChild(again);
    foot.appendChild(btn("Not now", "secondary-btn lr-later", () => { missing.set(line.asin, line); finish(entry); }));
    card.appendChild(foot);
    document.body.appendChild(box);
    const mine = box;

    const fail = (text) => { note.textContent = text; note.hidden = false; again.hidden = false; };
    function draw() {
      slot.textContent = "";
      note.hidden = true;
      if (!window.ShopperPackRankPhone) return fail("The pack-rank editor is not loaded.");
      window.ShopperPackRankPhone.render(slot, entry.q, async (choice) => {
        note.hidden = true;
        const r = await run("packRankSave", { token: entry.token, choice });
        if (box !== mine) return;
        if (!r.ok) return fail(r.reason);
        missing.delete(line.asin);
        checked.set(line.asin, Date.now());
        finish(entry);
      }, { saveWords: "Save pack rank" });
    }
    async function read() {
      again.hidden = true;
      slot.textContent = "";
      note.hidden = false;
      note.textContent = "Reading the source page on the computer...";
      const r = await run("packRankQuestion", { asin: line.asin, url: line.sourceUrl || "", title: String(line.title || "").slice(0, 200), itemsPerUnit: line.itemsPerUnit || 1, unitCost: line.unitCost || 0, retailer: line.retailer || "" });
      if (box !== mine) return; // "Not now" while it was reading
      if (!r.ok || !r.token || !r.question) return fail("Pack rank not read: " + (r.reason || "no question came back"));
      entry.q = r.question;
      entry.token = r.token;
      persist();
      draw();
    }
    if (entry.q && entry.token) draw();
    else read();
  }

  function queue(line, front) {
    let entry = pending.find((x) => x.line.asin === line.asin);
    if (!entry) {
      entry = { line };
      if (front) pending.unshift(entry);
      else pending.push(entry);
      persist();
    }
    show();
  }

  /** after an ok Send to Buylist: unranked -> the pop-up; ranked -> nothing */
  async function afterSend(line) {
    if (!line || !line.asin) return;
    const r = await run("packRankStatus", { asins: [line.asin] });
    if (!r.ok) { checked.delete(line.asin); return; } // the mark asks again, and the Buy Queue asks if nothing is saved
    checked.set(line.asin, Date.now());
    if (!(r.unranked || []).includes(line.asin)) return;
    missing.set(line.asin, line);
    repaint();
    queue(line, false);
  }

  window.ShopperLeadRankPhone = { afterSend, mark };
  if (pending.length) setTimeout(show, 2500); // the app was closed with a question open
})();
