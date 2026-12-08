// remote/underwater-view.js - B-2700: the phone's Virtual Bank > Underwater ASINs.
//
// The laptop's list on the phone: one card per ASIN (title + ASIN, Over by/unit, the last 3 buys, Avg 30 d / Avg 90 d / Sellerboard /
// Source DB as a 2x2 grid, Margin 30 d / 90 d and the Bank effect) and a Fix button. The rows come from the laptop's last Dashboard refresh
// (payload spend.underwater, lib/remote-bank.js); the figures, the margin-if-fixed and the confirm text are lib/underwater-detail.js,
// wrapped unchanged in underwater-lib.js. The Fix: three choices (Source Database preselected, 30-day average, my own cost) -> the phone's
// in-page confirm (one Yes) -> the command underwaterFix -> the laptop writes Sellerboard, Replen Pulse, SellerAmp and Shopper's cost
// (never Seller Snap) and refuses a Source Database / 30-day cost that moved since this phone read it. Text nodes only.
(function () {
  "use strict";
  const U = self.ShopperUnderwater;
  const C = self.ShopperCatalog; // parseCatalogCost (the custom cost)
  if (!U) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const say = (t, bad) => { try { if (self.ShopperRemote && self.ShopperRemote.toast) self.ShopperRemote.toast(String(t).slice(0, 200), !!bad); } catch (e) { /* no toast */ } };
  try { if (typeof REMOTE_LABELS !== "undefined") REMOTE_LABELS.underwaterFix = "Fix an underwater cost"; } catch (e) { /* labels are cosmetic */ }
  const money = (n) => (n == null || !isFinite(Number(n)) ? "" : "$" + (Math.round(Number(n) * 100) / 100).toFixed(2));
  const signed = (n) => (Number(n) < 0 ? "-" : "") + "$" + Math.abs(Math.round(Number(n) * 100) / 100).toFixed(2);
  const pct1 = (v) => (Math.round(Number(v) * 10) / 10).toFixed(1) + "%";

  let rows = [];
  const ui = new Map(); // asin -> { open, pick, text, mode: "input" | "busy" | "done", line, bad, fixed }

  function stateFor(r) {
    let s = ui.get(r.asin);
    if (!s) { s = { open: false, pick: r.fixDefault, text: "", mode: "input", line: "", bad: "", fixed: null }; ui.set(r.asin, s); }
    return s;
  }
  function arrowCost(r) {
    const s = stateFor(r);
    if (s.pick === "custom") {
      if (!s.open || !s.text.trim() || !C) return null;
      const p = C.parseCatalogCost(s.text);
      return p.ok ? p.cost : null;
    }
    return U.underwaterPickCost(r, s.pick);
  }

  function fig(label, value, sub, cls) {
    const f = el("div", "uwm-fig");
    f.append(el("span", "uwm-fig-l", label));
    f.append(value == null || value === "" ? el("b", "uwm-fig-v uwm-blank", "—") : el("b", "uwm-fig-v" + (cls ? " " + cls : ""), value));
    if (sub) f.append(el("span", "uwm-fig-s", sub));
    return f;
  }
  function marginFig(label, win, now, r) {
    const f = el("div", "uwm-fig uwm-margin");
    f.dataset.win = label;
    f.append(el("span", "uwm-fig-l", label));
    if (now == null) { f.append(el("b", "uwm-fig-v uwm-blank", "—")); return f; }
    const v = el("b", "uwm-fig-v");
    v.append(el("span", "uwm-m-now", pct1(now)));
    const cost = arrowCost(r);
    const fixed = cost != null ? U.fixedMarginPct(win, cost) : null;
    if (fixed != null) {
      v.append(el("span", "uwm-m-arrow", " → "));
      v.append(el("span", "uwm-m-fixed " + (fixed < now - 0.05 ? "uwm-down" : fixed > now + 0.05 ? "uwm-up" : ""), pct1(fixed)));
    }
    f.append(v);
    return f;
  }

  function buysLine(r) {
    const b = r.last3 || [];
    if (!b.length) return null;
    const line = el("div", "uwm-buys");
    line.append(el("span", "uwm-fig-l", "Last buys "));
    line.append(el("span", "uwm-buys-v", b.map((x) => money(x.costPerUnit) + " " + (x.date || "") + (x.units != null ? " · " + x.units + "u" : "")).join("  |  ")));
    return line;
  }

  function costFigs(r) {
    const g = el("div", "uwm-grid");
    g.append(fig("Avg 30 d", money(r.avg30)), fig("Avg 90 d", money(r.avg90)),
      fig("Sellerboard", money(r.sbNow), r.sbNowSource === "last-buy" ? "at last buy" : ""),
      fig("Source DB", money(r.sourceDb), r.sourceDb == null ? (r.sourceDbWhy || "not in Source Database") : ""));
    return g;
  }

  function panel(r, card) {
    const s = stateFor(r);
    if (!s.open) return null;
    const p = el("div", "uwm-fix");
    p.dataset.asin = r.asin;
    const close = () => { s.open = false; s.mode = "input"; s.line = ""; s.bad = ""; redraw(r); };
    if (s.mode === "input") {
      p.append(el("div", "uwm-fix-head", "Set the cost everywhere to:"));
      for (const ch of U.underwaterFixChoices(r)) {
        const lab = el("label", "uwm-opt" + (ch.disabled ? " uwm-opt-off" : ""));
        const rb = document.createElement("input");
        rb.type = "radio"; rb.name = "uwmpick-" + r.asin; rb.value = ch.pick; rb.disabled = !!ch.disabled; rb.checked = s.pick === ch.pick;
        rb.addEventListener("change", () => { s.pick = ch.pick; refreshMargins(r, card); });
        lab.append(rb, el("span", "uwm-opt-t", ch.label));
        if (ch.disabled) lab.append(el("span", "uwm-opt-why", " — " + ch.reason));
        if (ch.pick === "custom") {
          const inp = document.createElement("input");
          inp.type = "text"; inp.inputMode = "decimal"; inp.autocomplete = "off"; inp.spellcheck = false;
          inp.className = "uwm-custom"; inp.placeholder = "13.97"; inp.value = s.text;
          inp.setAttribute("aria-label", "My own cost for " + r.title);
          const pickCustom = () => { s.pick = "custom"; const radio = p.querySelector('input[type="radio"][value="custom"]'); if (radio) radio.checked = true; };
          inp.addEventListener("focus", () => { if (s.pick !== "custom") { pickCustom(); refreshMargins(r, card); } });
          inp.addEventListener("input", () => { s.text = inp.value; pickCustom(); refreshMargins(r, card); });
          lab.append(el("span", "uwm-dollar", "$"), inp);
        }
        p.append(lab);
      }
      const bar = el("div", "uwm-fix-bar");
      const sv = el("button", "primary-btn mini-btn uwm-save", "Save"); sv.type = "button";
      const cn = el("button", "mini-btn uwm-cancel", "Cancel"); cn.type = "button";
      cn.addEventListener("click", close);
      sv.addEventListener("click", async () => {
        let cost = null;
        if (s.pick === "custom") {
          const parsed = C ? C.parseCatalogCost(s.text) : { ok: false, reason: "Type a cost like 13.97" };
          if (!parsed.ok) { s.bad = parsed.reason; redraw(r); return; }
          cost = parsed.cost;
        } else {
          cost = U.underwaterPickCost(r, s.pick);
          if (cost == null) { s.bad = "That choice has no cost - pick another."; redraw(r); return; }
        }
        s.bad = "";
        const q = U.underwaterConfirmText(r.title, r.asin, cost, s.pick);
        const yes = typeof inPageConfirm === "function" ? await inPageConfirm(sv, q, { yes: "Yes, set it", no: "No" }) : false; // B-2180: the shared in-page confirm, never window.confirm
        if (!yes) { redraw(r); return; }
        await run(r, cost);
      });
      bar.append(sv, cn);
      p.append(bar);
      if (s.bad) { const e = el("div", "uwm-err", s.bad); e.setAttribute("role", "alert"); p.append(e); }
    } else if (s.mode === "busy") {
      const t = el("div", "uwm-busy", "Writing Sellerboard, Replen Pulse, SellerAmp, then Shopper's cost on the computer - one after the other, each read back. This can take a minute...");
      t.setAttribute("role", "status");
      p.append(t);
    } else {
      const t = el("div", "uwm-result" + (s.bad ? " uwm-result-bad" : ""), s.line);
      t.setAttribute("role", "status");
      const ok = el("button", "mini-btn uwm-dismiss", "Dismiss"); ok.type = "button"; ok.addEventListener("click", close);
      p.append(t, ok);
    }
    return p;
  }

  // One command; waits for the computer's answer (the shape remote/catalog-view.js uses for the Catalog's cost).
  async function run(r, cost) {
    const s = stateFor(r);
    const R = self.ShopperRemote;
    if (!R) { say("Not connected.", true); return; }
    s.mode = "busy";
    redraw(r);
    const fail = (why) => { s.mode = "done"; s.bad = true; s.line = "Not saved - " + why; say(s.line, true); redraw(r); };
    try {
      const id = await R.sendCommand("underwaterFix", { asin: r.asin, pick: s.pick, cost: cost, confirmed: true });
      if (!id) { s.mode = "input"; s.bad = "Not sent - check the connection and try again."; redraw(r); return; }
      const status = await R.waitFor(id);
      let row = null;
      try { row = await R.commandRow(id); } catch (e) { row = null; }
      const res = row && row.result && typeof row.result === "object" ? row.result : null;
      if (status !== "done") { fail(String((row && row.reason) || "not done (" + status + ")").slice(0, 200)); return; }
      if (!res || res.ok === false) { fail(String((res && (res.reason || res.error)) || "the computer refused").slice(0, 200)); return; }
      if (res.note === "no direct response") { s.mode = "done"; s.bad = true; s.line = "Still writing on the computer - check the Virtual Bank there."; say(s.line); redraw(r); return; }
      s.mode = "done";
      s.line = String(res.line || "Done.");
      s.bad = !(res.result && res.result.done);
      if (res.fixed) s.fixed = cost;
      say(s.bad ? "Cost: some places did not save - see the line under the product" : "Cost saved in every place", s.bad);
      redraw(r);
    } catch (e) {
      fail("no answer (" + ((e && e.message) || "no connection") + ")");
    }
  }

  function refreshMargins(r, card) {
    if (!card) return;
    const m30 = card.querySelector('.uwm-margin[data-win="Margin 30 d"]');
    const m90 = card.querySelector('.uwm-margin[data-win="Margin 90 d"]');
    if (m30) m30.replaceWith(marginFig("Margin 30 d", r.sb30, r.margin30, r));
    if (m90) m90.replaceWith(marginFig("Margin 90 d", r.sb90, r.margin90, r));
  }

  // B-2709: "was $3.62 · 10/6" or "as of 10/6"
  function uwWas(r) {
    const d = r.asOf ? String(r.asOf).replace(/^\d{4}-(\d{1,2})-(\d{1,2}).*$/, "$1/$2").replace(/^(\d{1,2}\/\d{1,2})\/.*$/, "$1") : "";
    if (r.overStale) return d ? "as of " + d : "";
    if (r.overNow != null && r.overpayingBy != null && Math.abs(r.overpayingBy - r.overNow) >= 0.01) return "was " + money(r.overpayingBy) + (d ? " · " + d : "");
    return "";
  }

  function card(r) {
    const s = stateFor(r);
    const c = el("div", "uwm-card" + (s.fixed ? " uwm-fixed" : ""));
    c.dataset.asin = r.asin;
    const top = el("div", "uwm-top");
    top.append(el("span", "uwm-title" + (r.titleMissing ? " uwm-title-missing" : ""), r.title));
    const shown = r.overShown != null ? r.overShown : r.overpayingBy;
    top.append(el("b", "uwm-over", shown != null ? "Over " + money(shown) + "/unit" : ""));
    c.append(top, el("div", "uwm-asin", r.asin));
    const was = uwWas(r);
    if (was) c.append(el("div", "uwm-asin", was));
    const buys = buysLine(r);
    if (buys) c.append(buys);
    c.append(costFigs(r));
    const g2 = el("div", "uwm-grid uwm-grid3");
    g2.append(marginFig("Margin 30 d", r.sb30, r.margin30, r), marginFig("Margin 90 d", r.sb90, r.margin90, r));
    const eff = fig("Bank effect", r.bankEffect == null ? "" : signed(r.bankEffect), r.bankBuys ? r.bankBuys + " buy" + (r.bankBuys === 1 ? "" : "s") + (r.bankFirst ? " since " + U.underwaterShowDay(r.bankFirst) : "") : "", r.bankEffect < 0 ? "uwm-neg" : "uwm-pos");
    g2.append(eff);
    c.append(g2);
    if (s.fixed) c.append(el("div", "uwm-fixed-tag", "Fixed → " + money(s.fixed)));
    else {
      const b = el("button", "mini-btn uwm-fix-btn", "Fix");
      b.type = "button";
      b.setAttribute("aria-expanded", String(!!s.open));
      b.setAttribute("aria-label", "Fix the cost of " + r.title + " (" + r.asin + ")");
      b.addEventListener("click", () => { if (s.mode === "busy") return; s.open = !s.open; if (s.open && s.mode === "done") { s.mode = "input"; s.line = ""; s.bad = ""; } redraw(r); });
      c.append(b);
    }
    const p = panel(r, c);
    if (p) c.append(p);
    return c;
  }

  function host() { return document.getElementById("bankUwRows"); }
  function redraw(r) {
    const h = host();
    if (!h) return;
    const old = h.querySelector('.uwm-card[data-asin="' + r.asin + '"]');
    if (!old) return;
    const hadFocus = old.contains(document.activeElement) && document.activeElement && document.activeElement.classList.contains("uwm-custom");
    const n = card(r);
    old.replaceWith(n);
    if (hadFocus) { const i = n.querySelector(".uwm-custom"); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (e) { /* no caret */ } } }
  }

  // The Dashboard payload's underwater list (null = the laptop has not sent one yet).
  function render(list) {
    const h = host();
    const cnt = document.getElementById("bankUwCount");
    if (!h) return;
    // a card being typed in or written is left alone (its state is kept by ASIN; the next refresh redraws it)
    const a = document.activeElement;
    if (a && h.contains(a) && (a.tagName === "INPUT")) return;
    for (const s of ui.values()) if (s.mode === "busy") return;
    h.textContent = "";
    if (!Array.isArray(list)) { if (cnt) cnt.textContent = ""; h.append(el("div", "muted", "Not read yet - refresh the Dashboard on the laptop.")); return; }
    rows = list;
    for (const k of Array.from(ui.keys())) if (!rows.some((r) => r.asin === k)) ui.delete(k);
    if (cnt) cnt.textContent = "(" + rows.length + ")";
    if (!rows.length) { h.append(el("div", "muted", "No underwater ASINs - nice.")); return; }
    for (const r of rows) h.append(card(r));
  }

  self.ShopperUnderwaterView = Object.freeze({ render: render });
})();
