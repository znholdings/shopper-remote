// remote/pack-rank-view.js - B-1137 (v2.0.60): the pack-rank pop-up on
// the phone. The laptop sends the question with the prompt (lib/remote-protocol.js
// phoneRankQuestion); this draws the same editor as the Buy Queue page - drag
// (a pointer drag on the grip) or up / down, pieces per pack, "never", and
// Zach's own link with its pieces - and answers through approveOrder with
// choice = the rank as JSON. The laptop checks it against the very question
// (lib/walmart-pack-rank-ask.js packRankAnswerCheck) and refuses anything else.
// ⚠ It never answers on its own and never times anything out.
(function () {
  "use strict";
  const MAX_DEN = 120; // B-2382: = lib/walmart-pack-rank.js PIECES_MAX_DEN (a typed fraction up to 1/120)
  const DECIMAL_MAX_DEN = 12; // a typed decimal is read as the simplest fraction up to /12
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const money = (n) => (Number(n) > 0 ? "$" + Number(n).toFixed(2) : "");
  function parsePieces(input) {
    // B-2391: a space BETWEEN digits is never dropped ("1 1/2" was read 11/2, "1/2 4" 1/24). A mixed number "W N/D" (0 < N < D) is W + N/D,
    // spaces round the "/" go, any other space leaves the text unreadable (null - never a guess). The lib, Buy Queue pop-up and phone copies agree.
    const t0 = String(input == null ? "" : input).trim();
    const mx = t0.match(/^(\d{1,4})\s+(\d{1,4})\s*\/\s*(\d{1,3})$/);
    const t = mx ? (Number(mx[2]) > 0 && Number(mx[2]) < Number(mx[3]) ? `${Number(mx[1]) * Number(mx[3]) + Number(mx[2])}/${Number(mx[3])}` : "x") : t0.replace(/\s*\/\s*/g, "/");
    let m = t.match(/^(\d{1,4})\/(\d{1,3})$/);
    if (m) {
      let n = Number(m[1]);
      let d = Number(m[2]);
      if (!(n > 0 && d > 0)) return null;
      let a = n;
      let b = d;
      while (b) [a, b] = [b, a % b];
      n /= a;
      d /= a;
      return d <= MAX_DEN ? { n, d } : null;
    }
    m = t.match(/^(\d{1,4})(?:\.(\d{1,4}))?$|^\.(\d{1,4})$/);
    if (!m) return null;
    const v = Number(t);
    if (!(v > 0)) return null;
    for (let d = 1; d <= DECIMAL_MAX_DEN; d++) {
      const n = Math.round(v * d);
      if (n > 0 && Math.abs(n / d - v) <= 0.005 + 1e-9) return { n, d };
    }
    return null;
  }
  function canonicalLink(u) {
    let url;
    try {
      url = new URL(String(u || "").trim());
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || !/^(www\.|business\.)?walmart\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const ip = parts.indexOf("ip");
    if (ip < 0) return null;
    const id = parts.slice(ip + 1).reverse().find((s) => /^\d{5,15}$/.test(s));
    return id ? "https://business.walmart.com/ip/" + id : null; // B-1437
  }

  // Is the editor for THIS question already drawn? (kept while Zach works on it)
  function isOpen(container, q) {
    return !!(container && q && container.dataset.packRankAsk === String(q.askedAt) && container.querySelector(".prp-list"));
  }

  /** container: the prompt's fields box; q: prompt.packRank; answer(choiceJson) sends approveOrder. opts.saveWords: B-3004, outside a buy the button buys nothing. */
  function render(container, q, answer, opts) {
    const saveWords = (opts && opts.saveWords) || "Save rank and buy";
    if (!container || !q) return;
    container.dataset.packRankAsk = String(q.askedAt);
    const vars = new Map((q.variations || []).map((v) => [v.key, v]));
    const wrap = el("div", "prp");
    // B-2375: a question for another store (Sam's, Target, ...) names it and has no Walmart link; a Walmart question keeps its words.
    const store = q.retailer && q.retailer !== "walmart" ? String(q.storeLabel || q.retailer) : null;
    // B-2438: the phone cannot open a window on the computer - a link to the store page, so the page can be checked here too.
    const pageLink = q.listing && q.listing.url && /^https:\/\//i.test(String(q.listing.url)) ? String(q.listing.url) : q.sourceUrl; // B-2500: the listing's own link when the card has one
    if (pageLink && /^https:\/\//i.test(String(pageLink))) {
      const open = el("a", "secondary-btn prp-open-page", "Open " + (store || "Walmart") + " page");
      open.href = String(pageLink);
      open.target = "_blank";
      open.rel = "noopener noreferrer";
      wrap.appendChild(open);
    }
    if (q.amazonTitle) wrap.appendChild(el("p", "prp-product", "Amazon: " + q.amazonTitle));
    // B-2500: the source listing the question is about - picture (when the page gave one), title, size / count, price (the same block as the Buy Queue card).
    if (q.listing && typeof q.listing === "object") {
      const l = q.listing;
      const box = el("div", "prp-listing");
      if (l.image && /^https:\/\//i.test(String(l.image))) {
        const img = el("img", "prp-listing-img");
        img.src = String(l.image);
        img.alt = l.title || "The listing's picture";
        img.loading = "lazy";
        box.appendChild(img);
      }
      const body = el("div", "prp-listing-body");
      body.appendChild(el("p", "prp-listing-head", (store || "The store") + " listing" + (l.from === "page" ? "" : " - as the Source Database has it, the page was not read")));
      body.appendChild(el("p", "prp-listing-title", l.title || "(title not read)"));
      const facts = [l.size, Number(l.price) > 0 ? money(l.price) : null].filter(Boolean);
      if (facts.length) body.appendChild(el("p", "prp-listing-facts", facts.join(" \u00b7 ")));
      box.appendChild(body);
      wrap.appendChild(box);
    }
    if (q.walmartTitle && !store) wrap.appendChild(el("p", "prp-product", "Walmart: " + q.walmartTitle));
    if (q.titleDoubt) wrap.appendChild(el("p", "prp-doubt", q.titleDoubt));
    if (q.landedNote) wrap.appendChild(el("p", "prp-doubt", q.landedNote));
    wrap.appendChild(el("p", "prp-help", store
      ? "The box = sellable Amazon units you get from 1 " + store + " unit (a fraction is fine). Example: a 5-pack sold as a 5-pack = 1; a 2-pack made from a 5-pack = 5/2. Saving also sets columns C / M in the Source Database to match."
      : "Drag (or ▲▼) into buying order. The box = sellable Amazon units from 1 Walmart unit of that pack (a 5-pack sold as a 5-pack = 1; a 2-pack made from a 5-pack = 5/2). One pack per Walmart order. A box is never split: a smaller pack on an Amazon multipack, or a bigger pack on a single, comes pre-marked never."));
    if (store && q.prefillWhy) wrap.appendChild(el("p", "prp-help prp-prefill-why", q.prefillWhy)); // B-2409: where the box's start came from
    const list = el("ol", "prp-list");
    wrap.appendChild(list);
    const renumber = () => {
      let i = 0;
      for (const r of list.children) r.querySelector(".prp-pos").textContent = r.querySelector(".prp-never-box").checked ? "-" : ++i + ".";
    };
    function row(entry) {
      const isUrl = !!entry.url || String(entry.key || "").startsWith("url:");
      const v = vars.get(entry.key) || null;
      const li = el("li", "prp-row");
      li.dataset.key = entry.key;
      if (isUrl) li.dataset.url = entry.url || String(entry.key).slice(4);
      const grip = el("span", "prp-grip", "⡇");
      grip.setAttribute("aria-hidden", "true");
      li.appendChild(grip);
      li.appendChild(el("span", "prp-pos", ""));
      const label = isUrl ? "Your link " + li.dataset.url : v ? v.label : entry.key;
      const name = el("span", "prp-name", label);
      const tags = [];
      if (v && v.price) tags.push(money(v.price));
      if (v && v.inStock === false) tags.push("out of stock now");
      if (entry.isNew) tags.push("NEW");
      if (tags.length) name.appendChild(el("small", "prp-tags", " " + tags.join(" · ")));
      if (v && v.boxNote) name.appendChild(el("small", "prp-box", v.boxNote)); // B-2111 / B-2115: a box is never split
      li.appendChild(name);
      const pieces = el("input", "prp-pieces");
      pieces.type = "text";
      pieces.inputMode = "decimal";
      pieces.value = entry.pieces || (v && v.suggested) || (store ? "" : "1"); // B-2409: a store row with nothing known stays blank
      const pieceWords = "Sellable Amazon units per 1 " + (store || "Walmart") + " unit";
      pieces.setAttribute("aria-label", store ? pieceWords : pieceWords + " - " + label);
      pieces.addEventListener("input", () => pieces.classList.toggle("prp-bad", !parsePieces(pieces.value)));
      li.appendChild(el("small", "prp-pieces-word", pieceWords)); // B-2409: says what the box means
      li.appendChild(pieces);
      const nl = el("label", "prp-never");
      const never = el("input", "prp-never-box");
      never.type = "checkbox";
      never.checked = !!entry.never;
      never.addEventListener("change", renumber);
      nl.appendChild(never);
      nl.appendChild(el("span", "", "never"));
      li.appendChild(nl);
      if (v && v.boxSplit) {
        const sep = el("button", "secondary-btn prp-box-split", v.number + " separate");
        sep.type = "button";
        sep.addEventListener("click", () => {
          pieces.value = v.boxSplit;
          pieces.classList.remove("prp-bad");
          never.checked = false;
          renumber();
        });
        li.appendChild(sep);
      }
      const up = el("button", "prp-move", "▲");
      up.type = "button";
      up.addEventListener("click", () => {
        if (li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
        renumber();
      });
      const down = el("button", "prp-move", "▼");
      down.type = "button";
      down.addEventListener("click", () => {
        if (li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
        renumber();
      });
      if (!store) { // a store's rank is one row - nothing to move
        li.appendChild(up);
        li.appendChild(down);
      }
      if (isUrl) {
        const rm = el("button", "prp-move", "✕");
        rm.type = "button";
        rm.addEventListener("click", () => {
          li.remove();
          renumber();
        });
        li.appendChild(rm);
      }
      grip.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        li.classList.add("prp-dragging");
        const move = (ev) => {
          let before = null;
          for (const r of Array.from(list.children)) {
            if (r === li) continue;
            const b = r.getBoundingClientRect();
            if (ev.clientY < b.top + b.height / 2) {
              before = r;
              break;
            }
          }
          if (before) list.insertBefore(li, before);
          else list.appendChild(li);
          renumber();
        };
        // on the document: moving the row in the list drops a pointer capture
        const done = () => {
          li.classList.remove("prp-dragging");
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", done);
          document.removeEventListener("pointercancel", done);
        };
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", done);
        document.addEventListener("pointercancel", done);
      });
      return li;
    }
    for (const e of q.entries || []) list.appendChild(row(e));
    renumber();
    const add = el("div", "prp-add");
    const url = el("input", "prp-url");
    url.type = "url";
    url.placeholder = "Your link: https://business.walmart.com/ip/...";
    const pcs = el("input", "prp-pieces");
    pcs.type = "text";
    pcs.placeholder = "pieces";
    const addBtn = el("button", "secondary-btn", "Add link");
    addBtn.type = "button";
    add.appendChild(url);
    add.appendChild(pcs);
    add.appendChild(addBtn);
    if (!store) wrap.appendChild(add); // a store's rank is this listing only - no Walmart link
    const err = el("p", "prp-error");
    err.hidden = true;
    wrap.appendChild(err);
    const say = (t) => {
      err.textContent = t || "";
      err.hidden = !t;
    };
    addBtn.addEventListener("click", () => {
      const c = canonicalLink(url.value);
      if (!c) return say("That is not a Walmart item link.");
      if (!parsePieces(pcs.value)) return say("Give the link its pieces, e.g. 2 or 4/3.");
      if (Array.from(list.children).some((r) => r.dataset.url === c)) return say("That link is already in the rank.");
      list.appendChild(row({ key: "url:" + c, url: c, pieces: pcs.value.trim(), never: false }));
      url.value = "";
      pcs.value = "";
      say("");
      renumber();
    });
    const save = el("button", "primary-btn", saveWords);
    save.type = "button";
    save.addEventListener("click", () => {
      const entries = Array.from(list.children).map((r) => ({
        key: r.dataset.key,
        ...(r.dataset.url ? { url: r.dataset.url } : {}),
        pieces: r.querySelector(".prp-pieces").value.trim(),
        never: !!r.querySelector(".prp-never-box").checked,
      }));
      const bad = entries.find((e) => !parsePieces(e.pieces));
      if (bad) return say(bad.pieces ? '"' + bad.pieces + '" is not a pieces number - use a whole number or a fraction like 4/3.' : "Type the sellable Amazon units per 1 " + (store || "Walmart") + " unit first (e.g. 1, or 5/2)."); // B-2409
      say("");
      save.disabled = true;
      answer(JSON.stringify({ askedAt: q.askedAt, entries }));
      save.textContent = "Sent - waiting for the laptop...";
      // A refused answer (the laptop says why in the command result) can be fixed and sent again.
      setTimeout(() => {
        save.disabled = false;
        save.textContent = saveWords;
      }, 20000);
    });
    wrap.appendChild(save);
    container.appendChild(wrap);
  }

  window.ShopperPackRankPhone = { render, isOpen, parsePieces, canonicalLink };
})();
