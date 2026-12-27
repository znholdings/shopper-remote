// lib/bag-stock-view.js - B-2973. Zach's poly bags on screen: the stock by size, the counts and the products missing info (B-3020), and the
// "Bagged" column for the last shipments. ONE copy for the Poly bags page (bags/bags.html), the Box contents panel and the phone (remote/bag-stock-view.js is a
// byte copy). Plain script: sets self.ShopperBagView. textContent only. Styled by .bsk-* (lib/helper-bag-view.css, lib/box-contents-panel.css,
// wizard/wizard.css, remote/helper-send.css).
(function () {
  function mount(doc, host, opts) {
    // opts: { card: bool, ticks: bool, send(action, payload) -> Promise<{ ok, error? }>, inputClass, buttonClass,
    //   fill(p, { host, next, saved, closed }) - B-3020: draws the packing form for one product. host = the box under its row; next = null when it is the last one.
    //     saved(goNext) after a save, closed() when it goes away without one. fillInline false = the form opens over the page (the phone's sheet), host is null. }
    const inputClass = opts.inputClass || "s-input";
    const buttonClass = opts.buttonClass || "s-btn s-btn-sm";
    const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
    const btn = (label, fn) => { const b = el("button", buttonClass, label); b.type = "button"; b.addEventListener("click", () => fn(b)); return b; };
    const day = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" }) : "");
    const when = (ms) => (ms ? new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
    const n = (v) => Number(v || 0).toLocaleString("en-US");
    const open = new Map(); // batchId -> its list is open
    const PART = 20; // products shown at once
    let shown = PART, libOpen = false, formFor = "", formHost = null;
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

    // B-2974: the order that waits for his yes, the cart that waits for his card, and what is ordered. Paying and Place order happen on the store's page.
    const usd = (cents) => "$" + (Number(cents || 0) / 100).toFixed(2);
    function drawOrder(box) {
      const o = view.order;
      if (!o) return;
      const card = el("div", "bsk-order");
      card.append(el("h3", "bsk-order-head", "Order bags"));
      for (const a of o.asked) {
        card.append(el("p", "", "Your cart: " + a.text + " for " + usd(a.total) + "."));
        card.append(el("p", "bsk-hint", "Open checkout, enter your card on the store's page and press Place order. Then come back and say if you ordered."));
        const row = el("div", "bsk-row");
        const link = el("a", buttonClass + " bsk-go", "Open checkout");
        link.href = a.link; link.target = "_blank"; link.rel = "noopener";
        row.append(link, btn("I ordered them", (b) => act("orderAnswer", { id: a.id, placed: true }, b, "Saved. They count as on the way when the store ships them.")), btn("I didn't", (b) => act("orderAnswer", { id: a.id, placed: false }, b, "Saved.")));
        card.append(row);
      }
      for (const p of o.placed) {
        const row = el("div", "bsk-row");
        row.append(el("span", "", "Ordered " + day(p.at) + ": " + p.text + (p.part ? "" : " for " + usd(p.total)) + (p.part ? ". The store shipped the rest; these were not in its mail." : ". Waiting for the store to ship.")), btn("I didn't order these", (b) => act("orderAnswer", { id: p.id, placed: false }, b, "Saved.")));
        card.append(row);
      }
      if (o.lines.length) {
        const list = el("div", "bsk-order-list");
        for (const l of o.lines) {
          const row = el("div", "bsk-order-row");
          row.append(el("b", "", l.size), el("b", "", n(l.bags) + " bags"), el("span", "bsk-hint", n(l.waiting) + " units need one, " + n(l.onHand) + " bags left"));
          list.append(row);
        }
        card.append(list);
        const row = el("div", "bsk-row");
        const yes = btn("Yes, fill the cart", (b) => act("orderYes", { products: o.products, total: o.total }, b, "The cart is ready. Press Open checkout."));
        yes.classList.add("bsk-go");
        row.append(el("b", "", "Total " + usd(o.total)), yes, el("span", "bsk-hint", "Free shipping. You pay on the store's page."));
        card.append(row);
      } else if (!o.asked.length && !o.placed.length) {
        card.append(el("p", "bsk-hint", o.stale ? (o.at ? "Last worked out " + when(o.at) + ". Press Check bags for a new list." : "Press Check bags to see what to order.") : "Nothing to order right now."));
      }
      for (const t of o.notes) card.append(el("p", "bsk-hint", t));
      box.append(card);
    }

    function drawCard(box) {
      drawOrder(box);
      const list = el("div", "bsk-sizes");
      for (const s of view.sizes) {
        const row = el("div", "bsk-row bsk-size-row");
        row.dataset.size = s.size;
        row.append(el("b", "bsk-size", s.size));
        row.append(el("span", "bsk-have", !s.counted ? "On hand: not counted yet" : "On hand: " + (s.short ? "0, about " + n(s.short) + " short" : n(s.onHand))));
        row.append(el("span", "bsk-fig", "With the helper: " + n(s.withHelper)));
        row.append(el("span", "bsk-fig", "Used in the last 30 days: " + n(s.used30)));
        if (s.onTheWay) row.append(el("span", "bsk-fig bsk-way", "On the way: " + n(s.onTheWay)));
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
      for (const x of view.problems) box.append(el("p", "bsk-err", "Order #" + x.order + ": a line could not be read, so those bags are not counted (" + x.text + "). Type your count for that size."));
      for (const e of view.status.errors || []) box.append(el("p", "bsk-err", e));
      drawTodo(box);
      const foot = el("div", "bsk-row");
      foot.append(btn("Check bags", check), el("span", "bsk-hint", view.status.at ? "Checked " + when(view.status.at) : "Not checked yet"));
      box.append(foot);
    }

    // B-3020: name first, then the pack size; the ASIN is small print
    function nameCell(p) {
      const c = el("div", "bsk-prod");
      const top = el("div", "bsk-prod-top");
      top.append(el("span", "bsk-name", p.name && p.name !== p.asin ? p.name : "Name not found yet"));
      if (p.packText) top.append(el("span", "bsk-pack", p.packText));
      c.append(top);
      return c;
    }
    const todoList = () => view.todo || (view.noSize || []).map((p) => ({ ...p, needs: ["bag size"] })); // a computer on the version before sends noSize only
    function openForm(p) {
      if (formFor && formHost && formHost.isConnected) { formHost.scrollIntoView({ block: "center" }); return; } // never throws away a form he is filling in
      if (p.units) shown = Math.max(shown, todoList().filter((x) => x.units).findIndex((x) => x.asin === p.asin) + 1);
      const list = todoList(), after = list.slice(list.findIndex((x) => x.asin === p.asin) + 1).filter((x) => !x.units === !p.units)[0] || null;
      const saved = (goNext) => {
        formFor = ""; formHost = null; sig = ""; note = (p.name || p.asin) + ": saved."; noteBad = false; draw();
        if (goNext && after) { const n2 = todoList().find((x) => x.asin === after.asin); if (n2) openForm(n2); }
      };
      const closed = () => { formFor = ""; formHost = null; sig = ""; draw(); };
      if (opts.fillInline === false) { opts.fill(p, { host: null, next: after, saved: saved, closed: closed }); return; }
      formFor = p.asin; formHost = null; sig = ""; draw();
      if (formHost) { opts.fill(p, { host: formHost, next: after, saved: saved, closed: closed }); const row = formHost.parentNode; if (row && row.scrollIntoView) row.scrollIntoView({ block: "start" }); }
    }
    function todoRow(p) {
      const wrap = el("div", "bsk-todo");
      wrap.dataset.asin = p.asin;
      const row = el("div", "bsk-todo-row");
      const c = nameCell(p);
      c.append(el("span", "bsk-hint", p.asin + (p.units ? " - " + n(p.units) + " units shipped lately" : "")), el("span", "bsk-needs", "Missing: " + p.needs.join(", ")));
      row.append(c);
      const acts = el("div", "bsk-acts");
      if (p.needs.includes("bag size") || p.needs.includes("prep")) {
        const sel = sizeSelect(view.allSizes, "Bag size only", "Bag size for " + (p.name || p.asin));
        const none = el("option", "", "No bag"); none.value = "none"; sel.append(none);
        const save = btn("Save", (b) => {
          if (!sel.value) { note = "Pick a size first."; noteBad = true; sig = ""; draw(); return; }
          const rest = (p.prep || []).filter((x) => x !== "none" && x !== "polybag");
          const prep = sel.value === "none" ? (rest.length ? rest : ["none"]) : rest.concat("polybag");
          sel.blur();
          act("prep", { asin: p.asin, prep: prep, polybag: sel.value === "none" ? "" : sel.value, prepNotes: p.prepNotes || "" }, b, (p.name || p.asin) + ": saved.");
        });
        acts.append(sel, save);
      }
      if (opts.fill) { const b = btn("Fill in", () => openForm(p)); b.classList.add("bsk-fill"); acts.append(b); }
      row.append(acts);
      wrap.append(row);
      if (formFor === p.asin && opts.fillInline !== false) { formHost = el("div", "bsk-form"); wrap.append(formHost); }
      return wrap;
    }
    function drawTodo(box) {
      const list = todoList();
      const sent = list.filter((p) => p.units), lib = list.filter((p) => !p.units);
      if (!list.length) return;
      box.append(el("h3", "bsk-head", "Products missing info"));
      if (sent.length) {
        box.append(el("p", "bsk-hint", n(sent.length) + " product" + (sent.length === 1 ? "" : "s") + " in your last shipments. Fill in saves the bag size, dimensions, weight and prep instructions together, for Plan boxes too."));
        for (const p of sent.slice(0, shown)) box.append(todoRow(p));
        if (sent.length > shown) { const m = el("div", "bsk-row"); m.append(btn("Show " + n(Math.min(PART, sent.length - shown)) + " more", () => { shown += PART; sig = ""; draw(); }), el("span", "bsk-hint", n(shown) + " of " + n(sent.length) + " shown")); box.append(m); }
      }
      if (lib.length) {
        const d = el("details", "bsk-ship");
        d.open = libOpen;
        d.addEventListener("toggle", () => { libOpen = d.open; });
        d.append(el("summary", "bsk-sum", "The rest of your library: " + n(lib.length + (view.todoMore || 0)) + " more"));
        for (const p of lib) d.append(todoRow(p));
        box.append(d);
      }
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
          row.append(lab, num, el("span", "bsk-name", l.name + (l.packText && !l.name.includes(l.packText) ? " (" + l.packText + ")" : "")), el("span", "bsk-hint", "of " + n(l.units) + " - " + (l.size ? l.size + (l.size2 ? " + " + l.size2 : "") : "no bag size") + (l.fromHelper ? " - " + n(l.fromHelper) + " bagged by the helper" : "")));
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
      if (typing() || (formFor && formHost && formHost.isConnected)) { later = true; return; } // never takes a box he is typing in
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
        if (opts.card && !asked && (!view.status.at || todoList().some((p) => !p.name || p.name === p.asin))) { asked = true; check(null); } // day one (and a product with no name yet): the card fetches it itself
      },
      has: () => !!view && !!view.shipments.length,
    };
  }
  (typeof self !== "undefined" ? self : globalThis).ShopperBagView = Object.freeze({ mount: mount });
})();
