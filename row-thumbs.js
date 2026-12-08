// remote/row-thumbs.js - B-2666: the listing photo at the left of a product row on the phone (Products, House / Prep list, Arrivals, What showed up).
// The phone payload carries `th` (the image id) per row, from Main's shopperAsinThumbs (lib/asin-thumbs.js). No id -> a grey box of the same size, so rows keep one shape.
// Display only: the title beside it is the Amazon link (remote/title-links.js).
(function (root) {
  "use strict";
  const HOST = "https://m.media-amazon.com/images/I/";
  const ID_RE = /^[A-Za-z0-9%+_-]{6,40}$/;
  // Same size rule as lib/asin-thumbs.js thumbSrc (_SL100_ here: 44 px at 2x+).
  function src(id) {
    const s = String(id == null ? "" : id);
    return ID_RE.test(s) ? HOST + s + "._SL100_.jpg" : "";
  }
  // B-2668: a photo with a valid ASIN opens amazon.com/dp/<ASIN> (the same target as the title and the laptop); the grey box stays a plain span.
  const ASIN_RE = /^[0-9A-Z]{10}$/;
  function node(id, asin) {
    const el = bare(id);
    const a = String(asin == null ? "" : asin).trim().toUpperCase();
    if (!ASIN_RE.test(a) || el.tagName !== "IMG") return el;
    const doc = root.document;
    const link = doc.createElement("a");
    link.className = "inv-thumb-link";
    link.href = "https://www.amazon.com/dp/" + a;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", "Open on Amazon");
    link.addEventListener("click", (e) => { e.stopPropagation(); }); // the row's own tap (fold / details) must not also fire
    link.appendChild(el);
    return link;
  }
  function bare(id) {
    const u = src(id);
    const doc = root.document;
    if (!u) {
      const ph = doc.createElement("span");
      ph.className = "inv-thumb inv-thumb-none";
      ph.setAttribute("aria-hidden", "true");
      return ph;
    }
    const img = doc.createElement("img");
    img.className = "inv-thumb";
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.width = 44;
    img.height = 44;
    img.src = u;
    img.addEventListener("error", () => { const ph = doc.createElement("span"); ph.className = "inv-thumb inv-thumb-none"; ph.setAttribute("aria-hidden", "true"); img.replaceWith(ph); }, { once: true });
    return img;
  }
  root.ShopperRowThumbs = Object.freeze({ src, node });
})(self);
