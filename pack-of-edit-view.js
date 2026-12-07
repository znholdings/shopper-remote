// remote/pack-of-edit-view.js - B-2680 (v2.0.249) + B-2679 (v2.0.249). Classic script: sets self.ShopperPackOfEdit.
//
//   bubble(r)    the "Pack N" bubble (B-2488 text and place unchanged) made tappable: a tap opens a small sheet to change the Pack Of.
//                An edited pack looks edited (r.packEdited); while a save is on its way the bubble says "Saving...".
//   sizeChip(r)  B-2679: the separate "Amazon 3 x 4.6 oz" chip (r.sz, r.szTip - read on the laptop from the FULL Amazon title).
//   openSheet(r) the sheet: numeric box (1-999), Save, Automatic (only when edited), Cancel.
//
// Saved with the packOfSet command (laptop: SHOPPER_PACK_OF_SET -> shopperPackOfOverrides, the same record the laptop Pipeline's Pack Of box
// writes; the key is mirrored to the other computers). Needs self.ShopperRemote (app.js) at call time.
(function (root) {
  "use strict";
  const doc = root.document;
  const PENDING_MS = 45000;
  const pending = new Map(); // asin -> { want: "3" | "auto", at }

  function el(tag, cls, text) {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const ERR = "Type a whole number from 1 to 999 (1 = a single).";

  // Is the save for this row still waiting for a payload that shows it?
  function pendingFor(r) {
    const p = pending.get(r.asin);
    if (!p) return null;
    const shown = p.want === "auto" ? !r.packEdited : String(r.packText) === p.want && !!r.packEdited;
    if (shown || Date.now() - p.at > PENDING_MS) { pending.delete(r.asin); return null; }
    return p;
  }

  function tipFor(r) {
    const base = r.packText === "?" ? "Pack count unknown - the Amazon title does not say" : "Pack Of " + r.packText + " (same as the laptop Pipeline)";
    return base + (r.packEdited ? " - edited by you" : "") + ". Tap to change.";
  }

  function paint(b, r) {
    const p = pendingFor(r);
    b.textContent = p ? "Saving…" : "Pack " + r.packText;
    b.classList.toggle("inv-pack-edited", !!r.packEdited && !p);
    b.classList.toggle("inv-pack-saving", !!p);
    b.title = tipFor(r);
  }

  function bubble(r) {
    const b = el("span", "inv-pack-bubble inv-pack-edit");
    b.setAttribute("role", "button");
    b.tabIndex = 0;
    b.setAttribute("aria-label", "Change the Pack Of for " + (r.title || r.asin));
    paint(b, r);
    // The Products card toggles on a tap / Enter / Space anywhere in its top line: the bubble keeps its own.
    const open = (e) => { e.stopPropagation(); e.preventDefault(); openSheet(r, b); };
    b.addEventListener("click", open);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") open(e); else e.stopPropagation(); });
    return b;
  }

  function sizeChip(r) {
    if (!r || typeof r.sz !== "string" || !r.sz) return null;
    const c = el("span", "inv-size-chip" + (/size not in title/.test(r.sz) ? " inv-size-none" : ""), "Amazon " + r.sz);
    if (r.szTip) c.title = r.szTip;
    return c;
  }

  function close() { const s = doc.getElementById("poSheet"); if (s) s.remove(); }

  async function send(r, n, ui) {
    const R = root.ShopperRemote;
    if (!R || !R.sendCommand) { ui.say("Not connected to the laptop.", true); return false; }
    ui.busy(true);
    ui.say("Sending to the laptop...", false);
    let status = "not sent", res = null;
    try {
      const id = await R.sendCommand("packOfSet", { asin: r.asin, n });
      status = id ? await R.waitFor(id) : "not sent";
      if (id && R.commandRow) { const row = await R.commandRow(id).catch(() => null); res = row && row.result && typeof row.result === "object" ? row.result : null; }
    } catch (err) { status = "error"; }
    if (status === "done" && !(res && res.ok === false)) return true;
    ui.busy(false);
    const why = status === "not sent" ? "The command did not reach the laptop, so nothing was saved."
      : status === "timeout" ? "The laptop did not answer, so nothing is confirmed."
      : (res && res.error) || "The laptop could not save it.";
    ui.say(why, true);
    return false;
  }

  function openSheet(r, bubbleEl) {
    close();
    const wrap = el("div", "po-sheet-wrap");
    wrap.id = "poSheet";
    const sheet = el("div", "po-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", "Pack Of");
    sheet.appendChild(el("div", "po-title", r.title || r.asin));
    const auto = r.packEdited ? (r.packAuto || "?") : r.packText;
    sheet.appendChild(el("div", "po-auto muted", "Automatic: " + (auto && auto !== "?" ? "Pack of " + auto : "unknown")));
    const input = el("input", "need-input po-input");
    input.type = "text";
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("maxlength", "3");
    input.placeholder = "?";
    input.value = r.packText && r.packText !== "?" ? r.packText : "";
    input.setAttribute("aria-label", "Pack Of for " + (r.title || r.asin));
    sheet.appendChild(input);
    const msg = el("div", "po-msg", "");
    sheet.appendChild(msg);
    const row = el("div", "po-btns");
    const save = el("button", "primary-btn po-save", "Save");
    const autoBtn = el("button", "secondary-btn po-auto-btn", "Automatic");
    const cancel = el("button", "ghost-btn po-cancel", "Cancel");
    for (const b of [save, autoBtn, cancel]) b.type = "button";
    row.appendChild(save);
    if (r.packEdited) row.appendChild(autoBtn);
    row.appendChild(cancel);
    sheet.appendChild(row);
    sheet.appendChild(el("div", "po-print muted small", "Same as editing it on the laptop: changes the units math on this row, the Amazon size chip and Investigate. The Source Database is not touched."));
    const ui = {
      say(t, bad) { msg.textContent = t; msg.classList.toggle("po-bad", !!bad); },
      busy(on) { for (const b of [save, autoBtn, cancel, input]) b.disabled = !!on; },
    };
    const run = async (n) => {
      const ok = await send(r, n, ui);
      if (!ok) return;
      pending.set(r.asin, { want: n == null ? "auto" : String(n), at: Date.now() });
      if (bubbleEl) { bubbleEl.textContent = "Saving…"; bubbleEl.classList.add("inv-pack-saving"); }
      close();
    };
    save.addEventListener("click", () => {
      const t = input.value.trim();
      if (!t) { run(null); return; }
      const n = /^\d{1,3}$/.test(t) ? Number(t) : 0;
      if (n < 1 || n > 999) { ui.say(ERR, true); return; }
      run(n);
    });
    autoBtn.addEventListener("click", () => run(null));
    cancel.addEventListener("click", close);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save.click(); } else if (e.key === "Escape") close(); });
    wrap.appendChild(sheet);
    doc.body.appendChild(wrap);
    input.focus();
    input.select();
  }

  root.ShopperPackOfEdit = Object.freeze({ bubble, sizeChip, openSheet, _pending: pending });
})(self);
