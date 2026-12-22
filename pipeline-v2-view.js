// remote/pipeline-v2-view.js - B-2958 (V2 Stage 2, Pipeline, phone). Classic script, before app.js.
// V2 off: returns at once (self.ShopperPipeV2 stays undefined, nothing is added). V2 on: the stage tiles get their value line and picture, a fifth tile
// "Needs you", and one "Arriving today" block with a bar per carrier. Display only: values and Needs you = the dashboard part of the payload, arrivals =
// inv.dueToday (lib/arrivals-today-by-dest.js on the computer). Built with textContent only.
(function (root) {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2")) return;
  const $ = (id) => document.getElementById(id);
  function node(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }
  function figure(n) { n.setAttribute("data-v2-figure", ""); return n; } // a live figure = the body face
  // "36 due today": the number is a live figure (body face); its words are a short label (Starlight in Retro when they fit).
  function setHead(b, text) {
    if (b.textContent === text) return;
    const m = /^(\d[\d,.]*(?: \d+\/\d+)?|\d+\/\d+) (\D+)$/.exec(text);
    b.textContent = m ? "" : text;
    if (m) b.append(figure(node("span", null, m[1])), " ", node("span", "inv-foot-word s-v2-short-label", m[2]));
  }
  function head(text) { const b = node("b", "inv-foot-head"); setHead(b, text); return b; }

  // The page controls in one tight block: both refresh buttons with "Updated ..." beside them, the sync line (and any running / problem line) under them.
  function controls() {
    const box = node("div", "pv2-controls");
    $("invRefresh").before(box);
    box.append($("invRefresh"), $("invAsOf"), $("invLiveSync"));
  }
  // The jump row scrolls sideways; its edges say when there is more (.pv2-more-l / .pv2-more-r). B-2961: --pv2-cut-l / -r = how wide each edge strip must be to
  // cover a chip that is only partly in view, so the Retro row never shows half a label.
  let jump = null;
  const retro = () => document.documentElement.getAttribute("data-theme") === "retro";
  const edge = () => (retro() ? 24 : 40); // the strip with the "more" arrow
  function chipBoxes() {
    const j = jump.getBoundingClientRect();
    return [...jump.children].map((c) => { const r = c.getBoundingClientRect(); return { c, x: r.left - j.left, r: r.right - j.left }; });
  }
  function jumpCue() {
    if (!jump || !jump.clientWidth) return;
    const w = jump.clientWidth, left = jump.scrollWidth - w - jump.scrollLeft, moreR = left > 4, moreL = jump.scrollLeft > 4;
    jump.classList.toggle("pv2-more-r", moreR);
    jump.classList.toggle("pv2-more-l", moreL);
    let l = edge(), r = edge();
    for (const b of chipBoxes()) {
      if (moreL && b.x < edge() - 1 && b.r > l) l = b.r;
      if (moreR && b.r > w - edge() + 1 && w - b.x > r) r = w - b.x;
    }
    jump.style.setProperty("--pv2-cut-l", Math.ceil(l) + "px");
    jump.style.setProperty("--pv2-cut-r", Math.ceil(r) + "px");
  }
  // Bring a chip fully into view - only ever after a tap or the keyboard in this row. The row rests with a whole chip first.
  function reveal(chip, first) {
    const w = jump.clientWidth, e = edge(), max = jump.scrollWidth - w, boxes = chipBoxes(), at = jump.scrollLeft;
    const k = boxes.findIndex((b) => b.c === chip);
    if (k < 0) return;
    const start = (i) => (i ? Math.min(max, Math.max(0, boxes[i].x + at - e)) : 0);
    const fits = (p) => boxes[k].x + at >= p + (p > 4 ? e : 0) - 1 && boxes[k].r + at <= p + w - (p < max - 4 ? e : 0) + 1;
    if (!first && fits(at)) return;
    let i = k;
    if (!first && boxes[k].x >= e) { i = 0; while (i < k && !fits(start(i))) i++; }
    jump.scrollLeft = start(i);
  }
  // A tap on an edge strip (Retro: the strip itself takes the tap) = the next or the previous chips.
  function turn(x) {
    const w = jump.clientWidth, boxes = chipBoxes();
    if (x > w / 2) { const b = boxes.find((q) => q.r > w - edge() + 1); if (b) reveal(b.c, true); return; }
    const hid = boxes.filter((q) => q.x < edge() - 1);
    if (hid.length) { const b = hid[hid.length - 1]; let i = 0; const at = jump.scrollLeft; while (i < hid.length - 1 && b.r + at > (i ? boxes[i].x + at - edge() : 0) + w - edge()) i++; reveal(boxes[i].c, true); }
  }
  // B-2961: the chip of the section on screen carries aria-current="true" (Top while the totals or the stage list are up). At the very bottom, where a short last
  // section can not reach the row, the chip last tapped keeps it. Only the Retro look draws it; reading never moves the row.
  let tapped = "", queued = false;
  function markCurrent() {
    queued = false;
    const SS = root.ShopperStockSections;
    if (!jump || !SS || !jump.offsetHeight) return;
    const line = jump.getBoundingClientRect().bottom + 40;
    const atEnd = root.innerHeight + root.scrollY >= document.documentElement.scrollHeight - 2;
    let key = "top";
    for (const s of SS.SECTIONS) {
      const host = s.tab !== "ship" && $(s.id);
      if (!host || !host.offsetHeight) continue;
      const top = host.getBoundingClientRect().top;
      if (top <= line || (atEnd && root.scrollY > 0 && s.key === tapped && top < root.innerHeight)) key = s.key;
    }
    const on = jump.querySelector('[data-s55="' + key + '"]');
    if (!on || on.getAttribute("aria-current") === "true") return;
    for (const c of jump.querySelectorAll("[aria-current]")) c.removeAttribute("aria-current");
    on.setAttribute("aria-current", "true");
  }
  let settle = 0;
  function queueCurrent() { // once now, once after the thin bar has come or gone (it moves the row without a scroll)
    if (!queued) { queued = true; root.requestAnimationFrame(markCurrent); }
    clearTimeout(settle);
    settle = setTimeout(markCurrent, 160);
  }
  function watchJump() {
    if (jump) { queueCurrent(); return; }
    jump = document.querySelector("#inventoryPane > .s55-jump");
    if (!jump) return;
    jump.addEventListener("click", (e) => {
      const c = e.target.closest(".s55-chip");
      if (c) { tapped = c.dataset.s55; reveal(c); queueCurrent(); } else if (retro()) turn(e.clientX - jump.getBoundingClientRect().left);
    });
    jump.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) root.requestAnimationFrame(() => reveal(e.target)); });
    root.addEventListener("scroll", queueCurrent, { passive: true });
    queueCurrent();
    jump.addEventListener("scroll", jumpCue, { passive: true });
    if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(jumpCue); ro.observe(jump); for (const c of jump.children) ro.observe(c); } // a count that grows, a turned phone, the tab opening
  }

  const TILES = [["house", "house", "invHouse", "house"], ["prep", "prep", "invPrep", "prep"], ["helper", "helper", "invHelper", "helper"], ["transit", "transit", "invTransit", "inTransit"]];
  const LABELS = { house: "House on hand", prep: "Prep on hand" };
  const values = {};
  let needsFig = null, block = null, blockTotal = null, blockRows = null, transitHead = null;
  const bars = new Map(); // key -> { row, name, meter } (kept across repaints)
  let meters = null;

  function build() {
    if (needsFig) return true;
    const wrap = document.querySelector("#inventoryPane .inv-totals");
    if (!wrap) return false;
    for (const [bucket, stage, fig, money] of TILES) {
      const tile = wrap.querySelector('.inv-total[data-bucket="' + bucket + '"]');
      tile.dataset.stage = stage;
      if (LABELS[bucket]) tile.querySelector(".t-label").textContent = LABELS[bucket];
      const v = figure(node("span", "inv-total-sub"));
      $(fig).after(v);
      values[money] = v;
    }
    controls();
    transitHead = head("");
    $("invTransitToday").before(transitHead);
    const needs = node("div", "inv-total inv-needs");
    needs.dataset.stage = "review";
    needs.setAttribute("role", "button");
    needs.tabIndex = 0;
    needsFig = node("b", null, "-");
    needsFig.id = "invNeeds";
    needs.append(node("span", "t-label", "Needs you"), needsFig, node("span", "inv-foot-head inv-foot-word s-v2-short-label", "Open Needs you"));
    const go = () => { if (root.ShopperStockSections) root.ShopperStockSections.go("needs"); }; // opens it when it is closed
    needs.addEventListener("click", go);
    needs.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    wrap.append(needs);

    block = node("div", "section inv-due");
    block.id = "invDueToday";
    block.hidden = true;
    const h = node("div", "inv-due-head");
    blockTotal = figure(node("span", "inv-due-total"));
    h.append(node("h3", "s-v2-short-label", "Arriving today"), blockTotal);
    blockRows = node("div", "inv-due-rows");
    block.append(h, blockRows);
    wrap.after(block);
    return true;
  }

  // One bar per place + carrier, prep first; units with no destination last. The order inside a place is the computer's own.
  function channels(d) {
    const out = [];
    for (const [key, place] of [["prep", "Prep"], ["house", "House"], ["unresolved", "Destination unknown"]]) {
      const dest = d[key];
      if (!dest) continue;
      if (key === "unresolved") { if (dest.units > 0.0005) out.push({ key, place, carrier: null, units: dest.units, tone: "unknown" }); continue; }
      for (const c of dest.byCarrier || []) out.push({ key: key + "|" + c.carrier, place, carrier: c.carrier, units: Number(c.units) || 0, tone: c.carrier === "" ? "unknown" : c.carrier === "not shipped yet" ? "pending" : key });
    }
    return out.filter((c) => c.units > 0.0005);
  }
  function paintBlock(d, fmt) {
    const list = d && d.known ? channels(d) : [];
    block.hidden = !list.length;
    if (list.length && !meters && root.ShopperMeter) meters = root.ShopperMeter.makeMeters();
    if (list.length) blockTotal.textContent = fmt(d.total) + " units";
    const seen = new Set(), cap = Math.max(0, ...list.map((c) => c.units));
    for (const c of list) {
      seen.add(c.key);
      let b = bars.get(c.key);
      if (!b) {
        b = { row: node("div", "inv-due-row"), name: node("span", "inv-due-name"), meter: node("div", "s-v2-meter") };
        b.meter.append(node("span"));
        const L = root.ShopperCarrierLogos;
        const known = c.carrier && L && L.match && L.match(c.carrier);
        b.name.append(c.place + (c.carrier === null ? "" : " \u00b7 "));
        if (known) b.name.append(L.node(c.carrier, { height: 14 }));
        else if (c.carrier !== null) b.name.append(c.carrier || "carrier not read yet");
        b.row.append(b.name, b.meter);
        bars.set(c.key, b);
      }
      b.meter.dataset.tone = c.tone;
      blockRows.append(b.row); // the payload's order
      if (meters) meters.paint(b.meter, c.units, cap, fmt(c.units));
    }
    for (const [k, b] of [...bars]) if (!seen.has(k)) { if (meters) meters.remove(b.meter); b.row.remove(); bars.delete(k); }
  }

  // "168 1/4" -> 168 + a smaller 1/4 (the text stays the formatter's); --pp-len = its length in digit widths, so the CSS shrinks a long figure instead of cutting or wrapping it
  function figureSize() {
    for (const t of TILES) {
      const box = $(t[2]), text = box.textContent;
      const m = /^(.* )?(\d+\/\d+)$/.exec(text);
      const whole = m ? (m[1] || "").trimEnd() : text;
      box.style.setProperty("--pp-len", String(Math.max(1, whole.replace(/[,.]/g, "").length + (/[,.]/.test(whole) ? 0.5 : 0) + (m ? 0.3 + m[2].length * 0.7 : 0))));
      if (m && !box.querySelector(".inv-frac")) { box.textContent = m[1] || ""; box.append(node("span", "inv-frac", m[2])); }
    }
  }

  const usd = (v) => (v < 0 ? "-$" : "$") + Math.abs(Math.round(v)).toLocaleString("en-US");
  function setText(n, t) { if (n.textContent !== t) n.textContent = t; }

  function paint(inv, dashboard, fmt) {
    if (!build()) return;
    watchJump();
    const ok = !!(inv && inv.available);
    const p = ok && dashboard && dashboard.pipeline && dashboard.pipeline.available ? dashboard.pipeline : null;
    for (const k of Object.keys(values)) setText(values[k], p && p.money && p.money[k] != null && Number.isFinite(Number(p.money[k])) ? "Value " + usd(Number(p.money[k])) : "");
    setText(needsFig, p && p.needsYou != null ? String(p.needsYou) : "-");
    const d = ok ? inv.dueToday : null;
    setHead(transitHead, d && d.known && d.total > 0.0005 ? fmt(d.total) + " due today" : "");
    paintBlock(d, fmt);
  }

  // ---- the row's status for screen readers (no pixel; the searches skip it) ----
  function status(label) { const s = node("span", "inv-sr-status", "Status: " + label + ". "); s.setAttribute("data-search-skip", ""); return s; }
  // Products card: the button has its own name, so the words are its description. The text itself is `hidden`: read once, never as a second stop.
  function productStatus(row, top, r, labels) {
    if (!labels) return;
    const s = status(r.shadeLabel || labels.none);
    s.id = "invSt-" + r.asin;
    s.hidden = true;
    row.append(s);
    top.setAttribute("aria-describedby", s.id);
  }
  // House / Prep / Helper / In transit list: the row's colour and its words come from the same key.
  function bucketRow(tr, cell, r, bucket, labels) {
    const shade = (r.shades && r.shades[bucket]) || "";
    if (shade) tr.classList.add("inv-shade-" + shade);
    if (labels && r.shades) cell.append(status(labels[shade || "none"]));
  }

  // B-2961: "House - 15 product(s)" keeps its text; the name, the dash and the count get their own spans so Retro can set them apart.
  function bucketHead(h, bucket) {
    const m = /^(.+?)( - )(.+)$/.exec(h.textContent);
    if (!m) return;
    h.textContent = "";
    h.append(node("span", "pv2-head-name", m[1]), node("span", "pv2-head-dash", m[2]), node("span", "pv2-head-count", m[3]));
    h.parentNode.dataset.stage = bucket;
  }

  // B-2961: the Retro row shows the ASIN line above the count and expiry, so there (only) those nodes sit after the ASIN line in the page too: Tab follows the eye.
  // Light and Dark keep the released order; a theme switch moves the same nodes, nothing is redrawn.
  function arrange(table) {
    const on = retro();
    for (const tr of table.querySelectorAll("tbody > tr")) {
      const body = tr.querySelector(".inv-title-body"), asin = tr.querySelector("td.inv-asin");
      if (!body || !asin) continue;
      let box = asin.querySelector(":scope > .pv2-status");
      if (on && !box) {
        const star = body.querySelector(":scope > .inv-helper-star") || body.querySelector(":scope > .inv-title-text");
        box = node("div", "pv2-status");
        while (star && star.nextSibling) box.append(star.nextSibling);
        asin.append(box);
      } else if (!on && box) { body.append(...box.childNodes); box.remove(); }
    }
  }
  if (typeof MutationObserver === "function") new MutationObserver(() => { const t = $("invBucketTable"); if (t) arrange(t); jumpCue(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  root.ShopperPipeV2 = Object.freeze({ paint, arrange, bucketHead, figureSize, head, productStatus, bucketRow });
})(typeof self !== "undefined" ? self : globalThis);
