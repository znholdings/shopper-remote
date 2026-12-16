// remote/reimb-look-view.js - B-2841: the phone's "second look" on Money > Reimbursements - rows left out because of the match, looked at again while the claim can still be filed.
// The SAME words as the laptop page (reimb/reimb-look.js): the summary line, a CARD for each find with Claim it / Skip, your answers (changeable) and the rows left out. The card list rides on the
// payload as reimb.look (lib/reimb-second-look.js lookPhoneView). Claim it / Skip go through Main (reimbMatchAnswer { key, answer }); the phone files nothing and never touches Amazon. textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  if (!P) return;
  var U = P.ui;
  var IMG = "https://m.media-amazon.com/images/I/";
  var sent = {}; // key -> { answer, at }: an answer just sent shows at once (Main's payload takes a moment)
  try { if (typeof REMOTE_LABELS !== "undefined") REMOTE_LABELS.reimbMatchAnswer = "Claim it / Skip a product left out for the match"; } catch (e) { /* labels are cosmetic */ }

  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function money(n) { var v = Number(n); if (n == null || !isFinite(v)) return "$?"; var a = Math.abs(v); return (v < 0 ? "-$" : "$") + (a < 100 ? a.toFixed(2) : group(Math.round(a))); }
  function dayShow(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); return m ? (+m[2]) + "/" + (+m[3]) : ""; }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  function again() { try { if (root.ShopperReimbRedraw) root.ShopperReimbRedraw(); } catch (e) { /* the next payload redraws */ } }
  function said(c) {
    if (!c.look || !c.look.line) return "";
    if (c.look.from === "facts") return "Amazon's facts: " + c.look.line;
    if (c.look.from === "pack") return "Only you can tell: " + c.look.line; // B-2854: Claude is not asked about the number in a pack
    var w = c.look.verdict === "yes" ? "Claude says it is the same" : c.look.verdict === "no" ? "Claude says it is not the same" : "Claude could not tell";
    return w + ": " + c.look.line;
  }
  function answer(key, a, btn) {
    U.send("reimbMatchAnswer", { key: key, answer: a }, btn).then(function (r) {
      if (r && r.ok) sent[key] = { answer: a, at: Date.now() };
      U.say(r, a === "claim" ? "Claim it - Main adds it to the claim. Nothing is filed until the claim files by itself or you file it." : a === "skip" ? "Skipped - Shopper will not ask about this product again." : "Answer taken back.");
      again();
    });
  }
  function photo(c) {
    var box = U.el("div", "rb-lk-photo");
    if (c.thumb && /^[A-Za-z0-9%+_-]+$/.test(c.thumb)) {
      var im = root.document.createElement("img");
      im.src = IMG + c.thumb + "._SL75_.jpg"; im.alt = "Amazon listing picture"; im.width = 56; im.height = 56; im.loading = "lazy";
      box.appendChild(im);
    }
    return box;
  }
  function names(c) {
    var d = U.el("div", "rb-lk-names");
    var a = U.el("p", "rb-lk-name"); a.appendChild(U.el("b", "", "Amazon: ")); a.appendChild(root.document.createTextNode(c.listing || c.asin));
    var s = U.el("p", "rb-lk-name"); s.appendChild(U.el("b", "", (c.retailer || "Store") + ": ")); s.appendChild(root.document.createTextNode(c.store));
    d.appendChild(a); d.appendChild(s);
    return d;
  }
  function card(c) {
    var li = U.el("li", "rb-lk-card");
    li.setAttribute("data-key", c.key);
    var top = U.el("div", "rb-lk-top");
    top.appendChild(photo(c));
    var body = U.el("div", "rb-lk-body");
    body.appendChild(U.el("p", "rb-lk-head", "Worth a look: " + money(c.dollars) + (c.closes ? ", closes " + dayShow(c.closes) : "")));
    body.appendChild(names(c));
    if (c.differs) body.appendChild(U.el("p", "rb-lk-differs", "What differs: " + c.differs));
    var w = said(c);
    if (w) body.appendChild(U.el("p", "rb-lk-said", w));
    if (c.others) body.appendChild(U.el("p", "muted small rb-lk-note", plural(c.others, "other order") + " of this product " + (c.others === 1 ? "has" : "have") + " no store item name read yet."));
    top.appendChild(body);
    li.appendChild(top);
    var act = U.el("div", "rb-lk-act");
    var yes = U.el("button", "primary-btn mini-btn rb-lk-claim", "Claim it"); yes.type = "button";
    yes.addEventListener("click", function () { answer(c.key, "claim", yes); });
    var no = U.el("button", "mini-btn rb-lk-skip", "Skip"); no.type = "button";
    no.addEventListener("click", function () { answer(c.key, "skip", no); });
    act.appendChild(yes); act.appendChild(no);
    li.appendChild(act);
    return li;
  }
  function answeredRow(c) {
    var li = U.el("li", "rb-lk-done");
    var t = U.el("p", "rb-lk-done-t");
    t.appendChild(U.el("b", "", c.answer === "claim" ? "Claimed it: " : "Skipped: "));
    t.appendChild(root.document.createTextNode((c.listing || c.asin) + " - " + c.store + " (" + money(c.dollars) + (c.closes ? ", closes " + dayShow(c.closes) : "") + ")"));
    li.appendChild(t);
    var other = c.answer === "claim" ? "skip" : "claim";
    var ch = U.el("button", "mini-btn rb-lk-change", "Change to " + (other === "claim" ? "Claim it" : "Skip")); ch.type = "button";
    ch.addEventListener("click", function () { answer(c.key, other, ch); });
    li.appendChild(ch);
    return li;
  }
  function foldRow(c) {
    var li = U.el("li", "rb-lk-fold-row");
    li.appendChild(U.el("p", "rb-lk-fold-t", (c.listing || c.asin) + " - " + c.store));
    li.appendChild(U.el("p", "muted small rb-lk-fold-w", money(c.dollars) + (c.closes ? ", closes " + dayShow(c.closes) : "") + " - " + (c.differs || "left out for the match") + (c.look && c.look.line ? " - " + said(c) : "")));
    return li;
  }
  function fold(head, list, rowFn, more) {
    var d = root.document.createElement("details");
    d.className = "rb-lk-more";
    d.appendChild(U.el("summary", "", head));
    var ul = U.el("ul", "rb-lk-list");
    list.forEach(function (c) { ul.appendChild(rowFn(c)); });
    if (more) ul.appendChild(U.el("li", "muted small", "... and " + more + " more"));
    d.appendChild(ul);
    return d;
  }
  // look = the payload's reimb.look (lib/reimb-second-look.js lookView) or null (nothing left out / an older Main)
  root.ShopperReimbLook = function (look) {
    var wrap = U.el("section", "rb-look");
    wrap.setAttribute("aria-label", "Left out for the match");
    if (!look || !look.leftOut || (!look.leftOut.products && !(look.answered || []).length)) { wrap.hidden = true; return wrap; }
    wrap.appendChild(U.el("p", "rb-look-line", look.line));
    // an answer just sent: the card leaves at once, the answered list shows it (until the payload says the same)
    var cards = (look.cards || []).filter(function (c) { return !sent[c.key] || Date.now() - sent[c.key].at > 180000; });
    var ul = U.el("ul", "rb-lk-cards");
    cards.forEach(function (c) { ul.appendChild(card(c)); });
    wrap.appendChild(ul);
    var answered = (look.answered || []).slice();
    Object.keys(sent).forEach(function (k) {
      if (Date.now() - sent[k].at > 180000) return;
      var c = (look.cards || []).filter(function (x) { return x.key === k; })[0];
      if (c && !answered.some(function (x) { return x.key === k; })) answered.unshift({ key: k, answer: sent[k].answer, listing: c.listing, store: c.store, dollars: c.dollars, closes: c.closes, asin: c.asin });
    });
    if (answered.length) wrap.appendChild(fold("Your answers (" + answered.length + ")", answered, answeredRow, 0));
    if ((look.fold || []).length) wrap.appendChild(fold("Left out for the match (" + ((look.fold || []).length + (look.foldMore || 0)) + ")", look.fold, foldRow, look.foldMore || 0));
    return wrap;
  };
})(self);
