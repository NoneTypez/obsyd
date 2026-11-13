/* Module 0a: shell reference board (SH-01…SH-09). Not an app screen: it shows the shared shell components and their overlays. */
(function () {
  var O = window.OBSYD, u = O.ui, t = function (k, v) { return O.t(k, v); };

  function menu(items, anchor, place) {
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="' + place + '">' + items.map(function (i) {
      if (i === "sep") { return '<div class="menu__sep" role="separator"></div>'; }
      return '<button type="button" class="menu__item' + (i.danger ? " menu__item--danger" : "") + '" role="menuitem"' + (i.checked ? ' aria-checked="true"' : "") + ">" +
        (i.icon ? u.ic(i.icon, "icon--sm") : "") + "<span>" + u.esc(i.text) + "</span>" + (i.checked ? '<span class="check-slot">' + u.ic("check", "icon--sm") + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  }

  O.screens.kit = function (c) {
    var f = O.format, d = O.data, ov = c.overlay;
    var banner = c.state === "offline"
      ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + u.esc(t("shell.stale.banner", { time: f.time(d.sources.lastOkOffline) })) + "</p>" + u.btn({ text: t("common.button.retry"), icon: "refresh" }) + "</div>" : "";

    var buttons = '<div class="kit__row">' +
      u.btn({ kind: "primary", text: t("kit.buttons.primary"), icon: "runs" }) + u.btn({ text: t("kit.buttons.secondary"), icon: "download" }) +
      u.btn({ kind: "ghost", text: t("kit.buttons.ghost") }) + u.btn({ kind: "danger", text: t("kit.buttons.danger"), icon: "trash" }) + "</div>" +
      '<div class="kit__row">' + u.btn({ kind: "primary", text: t("kit.buttons.disabled"), disabled: true }) + u.btn({ text: t("kit.buttons.loading"), loading: true }) +
      u.btn({ iconOnly: true, icon: "more", aria: t("common.button.more") }) + u.btn({ kind: "ghost", iconOnly: true, icon: "settings", aria: t("shell.nav.settings") }) + "</div>";

    var fields = '<div class="kit__fields">' +
      u.field({ id: "k-name", label: t("kit.fields.name"), value: t("kit.fields.nameValue") }) +
      u.field({ id: "k-pw", label: t("kit.fields.password"), type: "password", value: "harbor-lamp-42", toggle: true }) +
      '<div class="field"><span class="field__label">' + t("kit.fields.group") + '</span><button type="button" id="k-select" class="input select" data-overlay="menu-select" aria-haspopup="menu"><span>' +
      t("kit.fields.groupValue") + "</span>" + u.ic("chevron-down", "icon--sm") + "</button></div>" +
      u.field({ id: "k-err", label: t("kit.fields.name"), value: "", error: t("kit.fields.error") }) + "</div>" +
      '<div class="kit__row kit__row--col">' + u.check({ id: "k-c1", label: t("kit.fields.checkOn"), checked: true }) + u.check({ id: "k-c2", label: t("kit.fields.checkOff") }) + "</div>";

    var net = function (s) { return '<span class="net" data-state="' + s + '"><span class="net__dot"></span>' + t("shell.net." + s) + "</span>"; };
    var status = '<div class="kit__row">' + u.pill("run", t("kit.status.running"), "runs") + u.pill("done", t("kit.status.done"), "check") + u.pill("failed", t("kit.status.failed"), "alert") +
      u.pill("stopped", t("kit.status.stopped"), "stop") + u.pill("", t("kit.status.queued"), "clock") + "</div>" +
      '<div class="kit__row">' + net("ok") + net("partial") + net("off") + "</div>" +
      '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + u.esc(t("kit.status.banner", { time: f.time(d.sources.lastOkOffline) })) + "</p></div>";

    var limits = d.runs.map(u.run).join("") +
      '<div class="kit__walletrow"><span class="kit__walletname">' + t("kit.rows.wallet") + ' <b>' + u.esc(d.sampleRow.wallet) + '</b></span><span class="mono muted">' + u.esc(d.sampleRow.address) + "</span>" +
      u.btn({ id: "k-info", kind: "ghost", iconOnly: true, icon: "info", aria: t("shell.tooltip.updated", { time: f.time(d.tooltipTime) }), overlay: "tooltip" }) +
      u.btn({ id: "k-more", kind: "ghost", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "menu-row" }) + "</div>";

    var card = function (key, inner) { return '<section class="card"><h2 class="card__title">' + t(key) + '</h2><div class="card__scroll kit__body">' + inner + "</div></section>"; };
    return {
      layout: "app", nav: "dashboard", title: "kit.title",
      actions: u.btn({ kind: "primary", icon: "refresh", text: t("kit.action.refresh") }),
      body: banner + '<div class="kit">' + card("kit.buttons.title", buttons) + card("kit.fields.title", fields) + card("kit.status.title", status) + card("kit.limits.title", limits) + "</div>"
    };
  };

  /* overlays that live in the overlay root */
  O.overlays["menu-row"] = function () {
    return menu([{ text: t("shell.menu.edit"), icon: "edit" }, { text: t("shell.menu.move"), icon: "folder" }, { text: t("shell.menu.copyAddress"), icon: "copy" }, "sep", { text: t("shell.menu.delete"), icon: "trash", danger: true }], "k-more", "bottom-end");
  };
  O.overlays["menu-select"] = function () {
    return menu([{ text: t("kit.groups.main"), checked: true }, { text: t("kit.groups.pool") }, { text: t("kit.groups.cold") }], "k-select", "bottom-fill");
  };
  O.overlays.tooltip = function () {
    return '<div class="tooltip" role="tooltip" data-opening data-anchor="k-info" data-place="top-end">' + u.esc(t("shell.tooltip.updated", { time: O.format.time(O.data.tooltipTime) })) + "</div>";
  };
  O.overlays.net = function (c) {
    var f = O.format, s = O.data.sources, st = c.net;
    var rows = function (names, label) {
      var total = names.length, down = st === "ok" ? [] : (st === "off" ? [] : s.downPartial.filter(function (n) { return names.indexOf(n) >= 0; }));
      var up = st === "off" ? 0 : total - down.length;
      return '<div class="source"><span class="source__name">' + t(label) + '</span><span class="source__state">' + u.esc(t("shell.net.popover.count", { up: up, total: total })) + "</span></div>" +
        down.map(function (n) {
          return '<div class="source source--down"><span class="source__name">' + u.esc(n) + '</span><span class="source__state"><span class="net__dot net__dot--negative"></span>' + t("shell.net.popover.down") + " · " + u.esc(t("shell.net.popover.lastOk", { time: f.time(s.lastOk) })) + "</span></div>";
        }).join("");
    };
    var note = st === "off" ? '<p class="muted">' + t("shell.net.popover.offline") + "</p>" : "";
    return '<div class="popover" role="dialog" aria-label="' + u.esc(t("shell.net.popover.title")) + '" data-opening><p class="popover__title">' + t("shell.net.popover.title") + "</p>" +
      rows(s.networks, "shell.net.popover.networks") + rows(s.exchanges, "shell.net.popover.exchanges") + note + "</div>";
  };
  O.overlays["dialog-confirm"] = function () {
    return u.dialog({ icon: "info", title: t("shell.dialog.confirm.title"), body: t("shell.dialog.confirm.body"),
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", text: t("shell.dialog.confirm.action"), close: true }) });
  };
  O.overlays["dialog-danger"] = function () {
    return u.dialog({ danger: true, icon: "trash", title: t("shell.dialog.danger.title"), body: t("shell.dialog.danger.body"),
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "danger", text: t("shell.dialog.danger.action"), close: true }) });
  };
  O.overlays["dialog-typed"] = function () {
    var word = t("shell.dialog.typed.value");
    var content = '<div class="field"><label class="field__label" for="typed-input">' + t("shell.dialog.typed.prompt") + '</label><input class="input input--mono" id="typed-input" value="" data-typed="' + u.esc(word) + '" data-gates="typed-go" autocomplete="off"></div>';
    return u.dialog({ danger: true, icon: "alert", title: t("shell.dialog.typed.title"), body: t("shell.dialog.typed.body"), content: content,
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "typed-go", kind: "danger", text: t("shell.dialog.typed.action"), disabled: true, close: true }) });
  };
  O.overlays.toasts = function () {
    return '<div class="toasts">' + u.toast("success", t("shell.toast.success.title"), t("shell.toast.success.text"), "check") + u.toast("error", t("shell.toast.error.title"), t("shell.toast.error.text"), "alert") +
      u.toast("warning", t("shell.toast.warning.title"), t("shell.toast.warning.text"), "alert") + u.toast("info", t("shell.toast.run.title"), t("shell.toast.run.text"), "runs") + "</div>";
  };
})();
