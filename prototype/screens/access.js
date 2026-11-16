/* Module 0b: vault, first run, unlock (AC-01…AC-09). */
(function () {
  var O = window.OBSYD, u = O.ui, t = function (k, v) { return O.t(k, v); };
  var VALID = "harbor-lamp-42-silent";

  function card(inner, titleKey, step) {
    return {
      layout: "auth",
      title: titleKey,
      html: '<main class="auth"><section class="auth__card"><header class="auth__head"><span class="auth__brand lockup" role="img" aria-label="' + u.esc(t("access.brand")) + '">' + O.brand.refSymbol("h") + O.brand.refWordmark("bold") + "</span>" +
        (step ? '<span class="auth__step">' + u.esc(t("access.step", step)) + "</span>" : "") + "</header>" + inner + "</section></main>"
    };
  }
  function head(titleKey, leadKey) {
    return '<div class="auth__text"><h1 class="auth__title">' + t(titleKey) + "</h1>" + (leadKey ? '<p class="auth__lead">' + t(leadKey) + "</p>" : "") + "</div>";
  }
  function back(go) { return '<div class="auth__back">' + u.btn({ kind: "ghost", icon: "arrow-left", text: t("common.button.back"), go: go }) + "</div>"; }

  function strength(level) {
    var word = level ? '<span class="strength__word">' + t("access.password.strength." + level) + "</span>" : "";
    return '<div class="strength" data-level="' + level + '"><span class="strength__seg"></span><span class="strength__seg"></span><span class="strength__seg"></span>' + word + "</div>";
  }
  function rule(met, key) {
    return '<li class="rule" data-met="' + (met ? "1" : "0") + '">' + u.ic(met ? "check" : "circle", "icon--sm") + "<span>" + t(key) + "</span></li>";
  }
  function passwordPair(p1, p2, level, e1, e2, disabled) {
    var long = p1.length >= 12, mix = /[a-z]/i.test(p1) && /\d/.test(p1);
    return '<div class="auth__form">' +
      u.field({ id: "pw1", label: t("access.password.field"), type: "password", value: p1, error: e1, toggle: true, disabled: disabled }) +
      strength(level) + '<ul class="rules">' + rule(long, "access.password.rule.length") + rule(mix, "access.password.rule.mix") + "</ul>" +
      u.field({ id: "pw2", label: t("access.password.repeat"), type: "password", value: p2, error: e2, toggle: true, disabled: disabled }) + "</div>";
  }

  O.screens.welcome = function () {
    return card(head("access.welcome.title", "access.welcome.lead") + '<div class="auth__actions">' +
      u.btn({ kind: "primary", size: "lg", block: true, text: t("access.welcome.create"), go: "screen=create-password" }) +
      u.btn({ size: "lg", block: true, text: t("access.welcome.restore"), go: "screen=restore-backup" }) + "</div>", "access.welcome.title");
  };

  O.screens["create-password"] = function (c) {
    var s = c.state, body, ready = s === "ready" || s === "loading";
    if (s === "weak") { body = passwordPair("summer2026", "", 1, t("access.password.error.short"), "", false); }
    else if (s === "mismatch") { body = passwordPair(VALID, VALID + "1", 3, "", t("access.password.error.mismatch"), false); }
    else if (ready) { body = passwordPair(VALID, VALID, 3, "", "", s === "loading"); }
    else { body = passwordPair("", "", 0, "", "", false); }
    var submit = u.btn({ kind: "primary", size: "lg", block: true, text: s === "loading" ? t("access.password.loading") : t("access.password.submit"), loading: s === "loading", disabled: !ready, go: "screen=recovery-key" });
    return card(back("screen=welcome") + head("access.password.title", "access.password.lead") + body + '<div class="auth__actions">' + submit + "</div>", "access.password.title", { n: 1, total: 2 });
  };

  function keyScreen(titleKey, leadKey, keyValue, confirmed, step, nextGo) {
    var inner = head(titleKey, leadKey) + '<div class="keybox mono" aria-label="' + u.esc(t(titleKey)) + '">' + u.esc(keyValue) + "</div>" +
      '<div class="auth__row">' + u.btn({ icon: "copy", text: t("common.button.copy") }) + u.btn({ icon: "download", text: t("access.recovery.save") }) + "</div>" +
      '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + t("access.recovery.warning") + "</p></div>" +
      u.check({ id: "saved", label: t("access.recovery.confirm"), checked: confirmed, gates: "key-next" }) +
      '<div class="auth__actions">' + u.btn({ id: "key-next", kind: "primary", size: "lg", block: true, text: t("common.button.continue"), disabled: !confirmed, go: nextGo }) + "</div>";
    return card(inner, titleKey, step);
  }
  O.screens["recovery-key"] = function (c) {
    return keyScreen("access.recovery.title", "access.recovery.lead", O.data.recoveryKey, c.state === "confirmed", { n: 2, total: 2 }, "screen=dashboard");
  };

  O.screens["restore-backup"] = function (c) {
    var s = c.state, b = O.data.backup, f = O.format, inner = back("screen=welcome") + head("access.restore.title", "access.restore.lead");
    var fileRow = '<div class="filerow">' + u.ic("file") + '<span class="filerow__name mono">' + u.esc(b.name) + '</span><span class="muted">' + t("access.restore.size", { size: f.number(b.sizeKb) }) + "</span></div>";
    if (s === "normal") {
      inner += '<div class="field"><span class="field__label">' + t("access.restore.file") + "</span>" + u.btn({ size: "lg", block: true, icon: "folder", text: t("access.restore.choose"), go: "screen=restore-backup&state=selected" }) + "</div>";
    } else if (s === "done") {
      inner = head("access.restore.done.title", null) + '<dl class="stats"><div><dt>' + t("access.restore.done.profiles") + "</dt><dd>" + f.number(b.profiles) + "</dd></div><div><dt>" + t("access.restore.done.wallets") + "</dt><dd>" + f.number(b.wallets) +
        "</dd></div><div><dt>" + t("access.restore.done.exchanges") + "</dt><dd>" + f.number(b.exchanges) + "</dd></div></dl>" +
        '<div class="auth__actions">' + u.btn({ kind: "primary", size: "lg", block: true, text: t("access.restore.done.open"), go: "screen=dashboard" }) + "</div>";
      return card(inner, "access.restore.done.title");
    } else {
      var loading = s === "loading", wrong = s === "wrong";
      inner += fileRow + (loading
        ? '<div class="auth__progress">' + u.meter(64, false) + '<p class="muted">' + t("access.restore.loading", { percent: f.percent(0.64) }) + "</p></div>"
        : u.field({ id: "bk-pw", label: t("access.restore.password"), type: "password", value: wrong ? "harbor-lamp-41" : "", error: wrong ? t("access.restore.error") : "", toggle: true }) +
          '<div class="auth__actions">' + u.btn({ kind: "primary", size: "lg", block: true, text: t("access.restore.submit"), disabled: s === "selected", go: "screen=restore-backup&state=done" }) + "</div>");
    }
    return card(inner, "access.restore.title");
  };

  function unlockBody(c, extra) {
    var s = c.state;
    var f = u.field({ id: "unlock-pw", label: t("access.unlock.field"), type: "password", value: s === "normal" ? "" : "harbor-lamp-41", error: s === "error" ? t("access.unlock.error") : "", toggle: true, disabled: s === "loading" });
    var go = u.btn({ kind: "primary", size: "lg", block: true, text: s === "loading" ? t("access.unlock.loading") : t("access.unlock.submit"), loading: s === "loading", go: "screen=dashboard" });
    return (extra || "") + '<div class="auth__form">' + f + "</div>" + '<div class="auth__actions">' + go + u.btn({ kind: "ghost", block: true, text: t("access.unlock.forgot"), go: "screen=forgot" }) + "</div>";
  }
  O.screens.unlock = function (c) { return card(head("access.unlock.title", null) + unlockBody(c), "access.unlock.title"); };
  O.screens.autolock = function (c) {
    var runs = O.data.runs, extra = '<p class="auth__lead">' + u.esc(O.plural("access.autolock.runs", runs.length)) + " " + t("access.autolock.lead") + "</p>" +
      '<div class="auth__runs">' + runs.map(u.run).join("") + "</div>";
    return card(head("access.autolock.title", null) + unlockBody(c, extra), "access.autolock.title");
  };
  O.screens.forgot = function (c) {
    var err = c.state === "error";
    var inner = back("screen=unlock") + head("access.forgot.title", "access.forgot.lead") + '<div class="auth__form">' +
      u.field({ id: "rk", label: t("access.forgot.field"), mono: true, value: err ? "OBSYD-K7MQ-X94H-D3VR-8TN5" : "", placeholder: t("access.forgot.placeholder"), error: err ? t("access.forgot.error") : "" }) + "</div>" +
      '<div class="auth__actions">' + u.btn({ kind: "primary", size: "lg", block: true, text: t("common.button.continue"), disabled: !err && c.state === "normal", go: "screen=new-password" }) +
      u.btn({ kind: "ghost", block: true, text: t("access.forgot.lost"), overlay: "wipe" }) + "</div>";
    return card(inner, "access.forgot.title");
  };
  O.screens["new-password"] = function () {
    return card(head("access.newPassword.title", "access.newPassword.lead") + passwordPair(VALID, VALID, 3, "", "", false) +
      '<div class="auth__actions">' + u.btn({ kind: "primary", size: "lg", block: true, text: t("common.button.continue"), go: "screen=new-key" }) + "</div>", "access.newPassword.title");
  };
  O.screens["new-key"] = function (c) {
    return keyScreen("access.newKey.title", "access.newKey.lead", O.data.newRecoveryKey, c.state === "confirmed", null, "screen=dashboard");
  };

  function wipe(ready) {
    var word = t("access.wipe.word");
    var content = '<div class="field"><label class="field__label" for="wipe-input">' + t("access.wipe.prompt") + '</label><input class="input input--mono" id="wipe-input" value="' + (ready ? u.esc(word) : "") +
      '" data-typed="' + u.esc(word) + '" data-gates="wipe-go" autocomplete="off" spellcheck="false"></div>';
    return u.dialog({
      danger: true, icon: "alert", title: t("access.wipe.title"), body: t("access.wipe.body"), content: content,
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "wipe-go", kind: "danger", text: t("access.wipe.action"), disabled: !ready, go: "screen=welcome" })
    });
  }
  O.overlays.wipe = function () { return wipe(false); };
  O.overlays["wipe-ready"] = function () { return wipe(true); };
})();
