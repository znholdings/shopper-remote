// lib/bag-stock-view.js - B-2973. Zach's poly bags on screen: the "Poly bags" card (stock by size, counts, products with no bag size) and the
// "Bagged" column for the last shipments. ONE copy for the Prep Helper page, the Box contents panel and the phone (remote/bag-stock-view.js is a
// byte copy). Plain script: sets self.ShopperBagView. textContent only. Styled by .bsk-* (lib/helper-bag-view.css, lib/box-contents-panel.css,
// wizard/wizard.css, remote/helper-send.css).
(function () {
  function mount(doc, host, opts) {
    // opts: { card: bool, ticks: bool, send(action, payload) -> Promise<{ ok, error? }>, inputClass, buttonClass }
    const inputClass = opts.inputClass || "s-input";
    const buttonClass = opts.buttonClass || "s-btn s-btn-sm";
    const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
    const btn = (label, fn) => { const b = el("button", buttonClass, label); b.type = "button"; b.addEventListener("click", () => fn(b)); return b; };
    const day = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" }) : "");
    const when = (ms) => (ms ? new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
    const n = (v) => Number(v || 0).toLocaleString("en-US");
    const open = new Map(); // batchId -> its list is open
    let view = null, sig = "", note = "", noteBad = false, busy = false, asked = false, later = false;

    const sizeSelect = (sizes, first, label) => {
      const s = el("select", inputClass + " bsk-sel");
      s.setAttribute("aria-label", label);
      for (const [v, t] of [["", first], ...sizes.map((x) => [x, x])]) { const o = el("option", "", t); o.value = v; s.append(o); }
      return s;
    };
    const numBox = (label, value, max) => {
      const i = el("input", inputClass + " bsk-num");
      i.type = "number"; i.min = "0"; i.step = "1"; i.inputMode = "numeric"; if (max != null) i.max = String(max);
      i.setAttribute("aria-label", label);
      if (value != null) i.value = String(value);
      return i;
    };
    async function act(action, payload, button, done) {
      if (button) button.disabled = true;
      let r = null;
      try { r = await opts.send(action, payload); } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
      if (button) button.disabled = false;
      noteBad = !(r && r.ok);
      note = noteBad ? (r && r.error) || "No answer - nothing is known to be saved. Press it again." : done || "";
      sig = "";
      draw();
    }
    async function check(button) {
      if (busy) return;
      busy = true; note = "Checking the bags..."; noteBad = false; sig = ""; draw();
      await act("refresh", {}, button, "Checked.");
      busy = false; sig = ""; draw();
    }
    const countRow = (size, input) => btn("Set count", (b) => {
      const s = typeof size === "function" ? size() : size;
      const v = Number(input.value);
      if (!s || input.value.trim() === "" || !Number.isInteger(v) || v < 0) { note = "Pick a size and type a whole number."; noteBad = true; sig = ""; draw(); return; }
      input.blur();
      act("count", { size: s, n: v }, b, s + ": count saved.");
    });

    function drawCard(box) {
      const list = el("div", "bsk-sizes");
      for (const s of view.sizes) {
        const row = el("div", "bsk-row bsk-size-row");
        row.dataset.size = s.size;
        row.append(el("b", "bsk-size", s.size));
        row.append(el("span", "bsk-have", !s.counted ? "On hand: not counted yet" : "On hand: " + (s.short ? "0, about " + n(s.short) + " short" : n(s.onHand))));
        row.append(el("span", "bsk-fig", "With the helper: " + n(s.withHelper)));
        row.append(el("span", "bsk-fig", "Used in the last 30 days: " + n(s.used30)));
        if (s.onTheWay) row.append(el("span", "bsk-fig", "On the way: " + n(s.onTheWay)));
        const input = numBox(s.size + ": bags you have now", null);
        input.placeholder = "Count";
        row.append(input, countRow(s.size, input));
        if (s.countedAt) row.append(el("span", "bsk-hint", "counted " + day(s.countedAt)));
        list.append(row);
      }
      box.append(list);
      if (!view.sizes.length) box.append(el("p", "bsk-hint", "No bag sizes yet. Count one below, or press Check bags."));
      if (view.otherSizes.length) {
        const row = el("div", "bsk-row");
        const sel = sizeSelect(view.otherSizes, "Another size", "A bag size not in the list");
        const input = numBox("Bags of that size you have now", null);
        input.placeholder = "Count";
        row.append(sel, input, countRow(() => sel.value, input));
        box.append(row);
      }
      if (view.noSize.length) {
        const k = view.noSize.length;
        box.append(el("p", "bsk-warn", k + " product" + (k === 1 ? " has" : "s have") + " no bag size on file. Pick it here."));
        for (const p of view.noSize) {
          const row = el("div", "bsk-row");
          const sel = sizeSelect(view.allSizes, "Pick a size", "Bag size for " + p.name);
          const none = el("option", "", "No bag"); none.value = "none"; sel.append(none);
          const save = btn("Save", (b) => {
            if (!sel.value) { note = "Pick a size first."; noteBad = true; sig = ""; draw(); return; }
            const rest = (p.prep || []).filter((x) => x !== "none" && x !== "polybag");
            const prep = sel.value === "none" ? (rest.length ? rest : ["none"]) : rest.concat("polybag");
            sel.blur();
            act("prep", { asin: p.asin, prep: prep, polybag: sel.value === "none" ? "" : sel.value, prepNotes: p.prepNotes || "" }, b, p.name + ": saved.");
          });
          row.append(el("span", "bsk-name", p.name), el("span", "bsk-hint", n(p.units) + " units"), sel, save);
          box.append(row);
        }
      }
      for (const x of view.problems) box.append(el("p", "bsk-err", "Order #" + x.order + ": a line could not be read, so those bags are not counted (" + x.text + "). Type your count for that size."));
      for (const e of view.status.errors || []) box.append(el("p", "bsk-err", e));
      const foot = el("div", "bsk-row");
      foot.append(btn("Check bags", check), el("span", "bsk-hint", view.status.at ? "Checked " + when(view.status.at) : "Not checked yet"));
      box.append(foot);
    }

    function drawTicks(box) {
      if (!view.shipments.length) return;
      box.append(el("h3", "bsk-head", "Bagged"));
      box.append(el("p", "bsk-hint", "Ticked units take one bag each. Untick, or type how many were bagged. Units the helper bagged take no new bag."));
      view.shipments.forEach((s, i) => {
        const d = el("details", "bsk-ship");
        d.open = open.has(s.batchId) ? open.get(s.batchId) : i === 0;
        d.addEventListener("toggle", () => open.set(s.batchId, d.open));
        const total = s.lines.reduce((t, l) => t + l.bagged, 0);
        d.append(el("summary", "bsk-sum", (s.name || "Batch " + s.batchId) + " - " + (s.uploaded ? day(s.leftAt) : "not uploaded yet") + " - " + n(total) + " bagged"));
        for (const l of s.lines) {
          const row = el("div", "bsk-row bsk-line");
          row.dataset.asin = l.asin;
          const lab = el("label", "bsk-tick");
          const cb = el("input");
          cb.type = "checkbox"; cb.checked = l.bagged > 0; cb.disabled = !l.size;
          cb.addEventListener("change", () => { cb.blur(); act("tick", { batchId: s.batchId, asin: l.asin, bagged: cb.checked ? l.units : 0 }, cb, ""); });
          lab.append(cb, " Bagged");
          const num = numBox(l.name + ": units bagged", l.bagged, l.units);
          num.disabled = !l.size;
          num.addEventListener("change", () => {
            const v = Number(num.value);
            if (num.value.trim() === "" || !Number.isInteger(v) || v < 0 || v > l.units) { note = "Type a whole number from 0 to " + l.units + "."; noteBad = true; sig = ""; num.blur(); draw(); return; }
            num.blur();
            act("tick", { batchId: s.batchId, asin: l.asin, bagged: v }, num, "");
          });
          row.append(lab, num, el("span", "bsk-name", l.name), el("span", "bsk-hint", "of " + n(l.units) + " - " + (l.size ? l.size + (l.size2 ? " + " + l.size2 : "") : "no bag size") + (l.fromHelper ? " - " + n(l.fromHelper) + " bagged by the helper" : "")));
          d.append(row);
        }
        box.append(d);
      });
    }

    const typing = () => { const a = doc.activeElement; return !!a && host.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName); };
    function draw() {
      if (!view) return;
      const next = JSON.stringify([view, note, busy]);
      if (next === sig) return;
      if (typing()) { later = true; return; } // never takes a box he is typing in
      sig = next;
      host.textContent = "";
      const box = el("div", "bsk-box");
      if (note) { const p = el("p", noteBad ? "bsk-err" : "bsk-hint", note); p.setAttribute("role", "status"); box.append(p); }
      if (opts.card) drawCard(box);
      if (opts.ticks) drawTicks(box);
      host.append(box);
    }
    host.addEventListener("focusout", () => { if (later) setTimeout(() => { if (!typing()) { later = false; draw(); } }, 80); });

    return {
      update(v) {
        if (!v || v.ok === false) {
          if (!view && v && v.error) { host.textContent = ""; host.append(el("p", "bsk-err", v.error)); }
          return;
        }
        view = v;
        draw();
        if (opts.card && !asked && !view.status.at) { asked = true; check(null); } // day one: the card fetches its own first data
      },
      has: () => !!view && !!view.shipments.length,
    };
  }
  (typeof self !== "undefined" ? self : globalThis).ShopperBagView = Object.freeze({ mount: mount });
})();
