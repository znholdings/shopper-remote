// remote/amazon-trial-view.js - B-2752: the phone's Amazon trial card on the Buy Queue - the SAME words as the laptop's Buy Queue card
// (lib/amazon-trial.js trialCardView, built on the computer and carried on the payload as amazonTrial):
//   "Amazon trial: X of N placed · Y stopped (<reasons>)", the line now / the last one, the switch (amazonTrialToggle { on } - the computer
//   writes the shared setting), "Try one Amazon line now" (amazonTrialTryOne - ONE trial line, every money gate still runs) and, when the
//   trial finished with every line placed, "Keep Shopper buying Amazon by itself?" (amazonTrialKeep { on }). Amazon pushing back shows the
//   next path. The phone never touches Amazon. textContent only.
(function (root) {
  "use strict";
  try {
    if (typeof REMOTE_LABELS !== "undefined") {
      REMOTE_LABELS.amazonTrialTryOne = "Try one Amazon line now";
      REMOTE_LABELS.amazonTrialToggle = "Amazon trial on / off";
      REMOTE_LABELS.amazonTrialKeep = "Keep Shopper buying Amazon by itself";
    }
  } catch (e) {
    /* labels are cosmetic */
  }
  var want = null;
  var wantAt = 0; // a switch tap just made wins over an older payload for 2 minutes

  function el(tag, cls, text) {
    var n = root.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function btn(text, cls, onClick) {
    var b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", function () {
      b.disabled = true;
      Promise.resolve(onClick(b)).catch(function () {}).then(function () { b.disabled = false; });
    });
    return b;
  }

  root.ShopperAmazonTrialPhone = {
    // v = the payload's amazonTrial (or null: an older computer / nothing read yet); deps.send(name, payload) = app.js sendCommand
    render: function (v, deps) {
      var host = root.document.getElementById("amazonTrialHost");
      if (!host) return;
      host.textContent = "";
      if (!v || typeof v !== "object") return;
      var send = deps && typeof deps.send === "function" ? deps.send : function () { return Promise.resolve(null); };
      var card = el("section", "section azt-card");
      card.setAttribute("aria-label", "Amazon trial");
      card.appendChild(el("h3", "azt-title", "Amazon trial"));
      card.appendChild(el("p", "azt-line", v.line || "Amazon trial: off"));
      var sub = v.sub || v.settingWords || "";
      if (sub) card.appendChild(el("p", "muted small azt-sub", sub));
      if (v.last && v.last.words) card.appendChild(el("p", "muted small azt-last", "Last: " + v.last.words));
      if (v.offer) card.appendChild(el("p", "azt-offer", v.offerWords || ""));

      var on = want != null && Date.now() - wantAt < 120000 ? want : !!v.on;
      var lab = el("label", "azt-switch");
      var box = root.document.createElement("input");
      box.type = "checkbox";
      box.setAttribute("role", "switch");
      box.checked = on;
      box.addEventListener("change", function () {
        want = !!box.checked;
        wantAt = Date.now();
        send("amazonTrialToggle", { on: !!box.checked });
      });
      lab.appendChild(box);
      lab.appendChild(el("span", "", "Let Shopper buy the next " + (Number(v.n) || 5) + " Amazon lines by itself (labelled as a bot)"));
      card.appendChild(lab);

      var row = el("div", "controls azt-actions");
      var tryWords = v.armed ? "Armed - try one more" : "Try one Amazon line now";
      var t = btn(tryWords, "secondary-btn azt-try", function () { return send("amazonTrialTryOne", {}); });
      if (v.running) t.disabled = true;
      row.appendChild(t);
      if (v.offer === "keep") {
        row.appendChild(btn("Yes, keep it", "primary-btn azt-keep-yes", function () { return send("amazonTrialKeep", { on: true }); }));
        row.appendChild(btn("No", "secondary-btn azt-keep-no", function () { return send("amazonTrialKeep", { on: false }); }));
      }
      card.appendChild(row);
      card.appendChild(el("p", "muted small azt-note", "Every money gate still runs: your approval mode, the safety cap, the saved card, the business account."));
      if (v.approvalWords) card.appendChild(el("p", "muted small azt-approval", v.approvalWords));
      host.appendChild(card);
    },
  };
})(self);
