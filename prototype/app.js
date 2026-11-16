/* App: URL router (?screen&state&overlay&lang&net&freeze), shell layout, overlay lifecycle, event delegation. */
(function () {
  var O = window.OBSYD, u = O.ui, t = function (k, v) { return O.t(k, v); };
  var NAV = ["dashboard", "profiles", "wallets", "exchanges", "projects", "runs", "plugins", "log", "spacer", "settings"];

  function ctx() {
    var p = new URLSearchParams(location.search);
    return {
      screen: p.get("screen") || "index", state: p.get("state") || "normal", overlay: p.get("overlay") || "",
      lang: p.get("lang") === "ru" ? "ru" : "en", net: p.get("net") || (p.get("state") === "offline" ? "off" : "ok"), freeze: p.has("freeze"),
      network: p.get("network") || "all", period: p.get("period") || "30d", target: p.get("target") || "", tab: p.get("tab") || "overview", group: p.get("group") || "all", owner: p.get("owner") || "all", step: p.get("step") || "config", ex: p.get("ex") || "binance", sort: p.get("sort") || "desc", by: p.get("by") || "", run: p.get("run") || "",
      /* transfers: sel = ids of the checked rows ("*" = all rows, null = the demo default), src = wallets|profiles, dir = deposit|withdraw, tok = token, amt = the typed amount text, seed = random amounts, sub = open submenu, acc = source exchange account */
      sel: p.get("sel"), src: p.get("src") || "wallets", dir: p.get("dir") || "deposit", tok: p.get("tok") || "", amt: p.get("amt") || "", seed: p.get("seed") || "1", sub: p.get("sub") || "", acc: p.get("acc") || ""
    };
  }
  O.ctx = ctx;
  function go(qs, replaceOverlay) {
    var cur = new URLSearchParams(location.search), next = new URLSearchParams(qs);
    ["lang", "net", "freeze"].forEach(function (k) { if (cur.has(k) && !next.has(k)) { next.set(k, cur.get(k)); } });
    history.pushState(null, "", "?" + next.toString());
    render();
  }
  function setParam(k, v) {
    var p = new URLSearchParams(location.search);
    if (v === null || v === "") { p.delete(k); } else { p.set(k, v); }
    if (k === "overlay" && !v) { p.delete("target"); }
    history.pushState(null, "", "?" + p.toString());
    render();
  }
  function setParams(qs) {
    var p = new URLSearchParams(location.search), q = new URLSearchParams(qs);
    q.forEach(function (v, k) { if (v === "") { p.delete(k); } else { p.set(k, v); } });
    history.pushState(null, "", "?" + p.toString());
    render();
  }

  function shell(c, r) {
    var rail = '<nav class="rail" aria-label="' + u.esc(t("shell.nav.label")) + '"><div class="rail__brand" role="img" aria-label="' + u.esc(t("shell.brand")) + '">' + O.brand.symbol() + "</div>" +
      NAV.map(function (id) {
        if (id === "spacer") { return '<span class="rail__spacer"></span>'; }
        var quiet = ["empty", "loading", "error"].indexOf(c.state) >= 0 && c.screen === id, badge = quiet ? 0 : (id === "runs" ? O.data.counters.runsActive : (id === "log" ? O.data.counters.logErrors : 0));
        return '<button type="button" class="rail__item" data-go="screen=' + id + '" data-tip="' + u.esc(t("shell.nav." + id)) + '" aria-label="' + u.esc(t("shell.nav." + id)) + '"' + (r.nav === id ? ' aria-current="page"' : "") +
          (c.overlay === "rail-tip" && id === "runs" ? " data-tip-open" : "") + ">" + u.ic(id) +
          (badge ? '<span class="rail__badge">' + badge + "</span>" : "") + "</button>";
      }).join("") + "</nav>";
    var net = '<button type="button" class="net" data-state="' + c.net + '" data-overlay="net" aria-haspopup="dialog"><span class="net__dot"></span>' + t("shell.net." + c.net) + "</button>";
    return '<div class="app">' + rail + '<div class="page"><header class="page__head"><div class="page__titlebox">' + (r.crumb || "") + '<h1 class="page__title">' + (r.titleText ? u.esc(r.titleText) : t(r.title)) + "</h1></div><div class=\"page__actions\">" + (r.actions || "") + "</div></header>" +
      '<main class="page__body">' + r.body + '</main><footer class="statusbar">' + net + "</footer></div></div>";
  }

  O.screens.index = function (c) {
    var by = {};
    O.registry.forEach(function (e) { (by[e.module] = by[e.module] || []).push(e); });
    var html = '<main class="index"><h1 class="index__title">' + t("dev.index.title") + '</h1><p class="muted">' + t("dev.index.hint") + "</p>" +
      Object.keys(by).map(function (m) {
        return '<section class="index__group"><h2 class="index__module">' + m + "</h2><ul class=\"index__list\">" + by[m].map(function (e) {
          return '<li><a href="' + O.urlFor(e, c.lang) + '">' + e.name + "</a></li>";
        }).join("") + "</ul></section>";
      }).join("") + "</main>";
    return { layout: "plain", title: "dev.index.title", html: html };
  };
  function notBuilt(c) {
    return { layout: "app", nav: c.screen, title: "shell.nav." + (O.icons.names.indexOf(c.screen) >= 0 ? c.screen : "dashboard"), body: '<section class="card"><p class="muted">' + t("dev.notBuilt") + "</p></section>" };
  }

  /* every radio group and every table has an accessible name, taken from the label or the title next to it (one rule, so none is missed) */
  var nameSeq = 0;
  function idOf(el) { if (!el.id) { el.id = "nm-" + (++nameSeq); } return el.id; }
  function nameParts() {
    document.querySelectorAll("#app .choices, #overlay-root .choices").forEach(function (g) {
      if (!g.hasAttribute("role")) { g.setAttribute("role", "radiogroup"); }
      if (g.hasAttribute("aria-label") || g.hasAttribute("aria-labelledby")) { return; }
      var lab = g.closest(".field") && g.closest(".field").querySelector(".field__label");
      if (!lab) { var dlg = g.closest("[role=dialog]"); lab = dlg && dlg.querySelector(".dialog__title"); }
      if (lab) { g.setAttribute("aria-labelledby", idOf(lab)); }
    });
    document.querySelectorAll("#app table, #overlay-root table").forEach(function (tb) {
      if (tb.hasAttribute("aria-label") || tb.hasAttribute("aria-labelledby")) { return; }
      var prev = tb.previousElementSibling, lab = prev && prev.matches(".sec__title, .card__title") ? prev : null;
      if (!lab) { var host = tb.closest(".card, .widget, .drawer, [role=dialog]"); lab = host && host.querySelector(".card__title, .widget__head .card__title, .dialog__title, .drawer__title"); }
      if (!lab) { lab = document.querySelector("#app .page__title"); }
      if (lab) { tb.setAttribute("aria-labelledby", idOf(lab)); }
    });
  }
  /* a card or widget that scrolls fades its bottom edge while there is more below */
  function fadeScroller(el) { el.classList.toggle("is-more", el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1); }
  function fadeScrollers() { document.querySelectorAll("#app .card__scroll, #app .widget__body").forEach(fadeScroller); }
  document.addEventListener("scroll", function (e) { if (e.target && e.target.matches && e.target.matches(".card__scroll, .widget__body")) { fadeScroller(e.target); } }, true);
  window.addEventListener("resize", fadeScrollers);

  var prevNavKey = null;
  function render() {
    var c = ctx();
    O.lang = c.lang;
    var root = document.documentElement;
    root.lang = c.lang;
    if (c.freeze) { root.setAttribute("data-freeze", ""); } else { root.removeAttribute("data-freeze"); }
    var res = (O.screens[c.screen] || notBuilt)(c);
    var html = res.layout === "app" ? shell(c, res) : res.html;
    var ov = O.overlays[c.overlay] ? O.overlays[c.overlay](c) : "";
    document.getElementById("app").innerHTML = html + '<div id="overlay-root">' + ov + "</div>";
    /* a change of screen, card tab, wizard step or exchange enters softly (opacity + shift, like a modal); filters, sorting, selection, language and overlays keep the same key and do not animate; an open overlay is anchored to the settled layout, so it skips the entrance */
    var navKey = [c.screen, c.tab, c.step, c.ex].join("|");
    if (navKey !== prevNavKey && prevNavKey !== null && !c.freeze && !c.overlay) {
      document.querySelectorAll("#app .page__head, #app .page__body").forEach(function (el) { el.classList.add("is-entering"); });
    }
    prevNavKey = navKey;
    document.title = (res.titleText || t(res.title)) + " · OBSYD";
    var gap = parseFloat(getComputedStyle(root).getPropertyValue("--space-1")) || 0;
    var edge = gap * 2, vw = window.innerWidth, vh = window.innerHeight, at = O.pointerAt;
    document.querySelectorAll("[data-anchor]").forEach(function (el) {
      var a = document.getElementById(el.getAttribute("data-anchor"));
      if (!a) { return; }
      var r = a.getBoundingClientRect(), place = el.getAttribute("data-place") || "bottom-end", w = el.offsetWidth, h = el.offsetHeight, left, top;
      el.style.position = "fixed";
      if (place.indexOf("fill") >= 0) { el.style.width = r.width + "px"; }
      if (place === "right-start") { left = r.right + gap; top = r.top - gap; if (left + w > vw - edge) { left = r.left - w - gap; } }
      else { left = place.indexOf("end") >= 0 ? r.right - w : r.left; top = place.indexOf("bottom") === 0 ? r.bottom + gap : r.top - h - gap; }
      if (el.hasAttribute("data-pointer") && at) { left = at.x; top = at.y; }
      /* a menu or popover never leaves the window */
      el.style.left = Math.min(Math.max(edge, left), Math.max(edge, vw - w - edge)) + "px";
      el.style.top = Math.min(Math.max(edge, top), Math.max(edge, vh - h - edge)) + "px";
    });
    if (at && at.overlay !== c.overlay) { O.pointerAt = null; }
    var open = function (el) { el.setAttribute("data-open", ""); };
    document.querySelectorAll("[data-opening]").forEach(function (el) {
      if (c.freeze) { open(el); } else { requestAnimationFrame(function () { requestAnimationFrame(function () { open(el); }); }); }
    });
    (O.afterRender || []).forEach(function (fn) { fn(c); });
    nameParts();
    fadeScrollers();
    /* a truncated text always has its full text as a title */
    document.querySelectorAll("#app .ellipsis, #app .evt__msg").forEach(function (el) {
      if (!el.hasAttribute("title") && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) { el.setAttribute("title", el.textContent.trim()); }
    });
    if (c.state === "loading") {
      var body = document.querySelector("#app .page__body");
      if (body) { body.setAttribute("aria-busy", "true"); body.insertAdjacentHTML("afterbegin", '<span class="sr-only" role="status">' + t("common.loading") + "</span>"); }
    }
    /* focus: a modal takes focus (not a disabled field, not a toast); closing returns it to the opener; a re-render keeps it on the same control */
    if (ov && !c.freeze && !document.querySelector("#overlay-root .toasts")) { var kept = focusKey && document.querySelector(focusKey), f = kept && kept.closest("#overlay-root") ? kept : document.querySelector("#overlay-root input:not([disabled]), #overlay-root button:not([disabled])"); if (f) { f.focus(); } }
    else if (!ov && !c.freeze) {
      var back = (hadOverlay && openerKey) || (focusKey && document.activeElement === document.body ? focusKey : "");
      var again = back ? document.querySelector(back) : null;
      if (again) { again.focus(); }
    }
    hadOverlay = !!ov; focusKey = null;
  }
  /* selector of the control that was just used, to find it again after a re-render */
  var focusKey = null, openerKey = null, hadOverlay = false;
  function keyOf(el) {
    var q = function (a) { return "[" + a + '="' + String(el.getAttribute(a)).replace(/"/g, '\\"') + '"]'; };
    if (el.hasAttribute("data-keep") && el.id) { return "#" + el.id; }
    if (el.hasAttribute("data-param")) { return q("data-param"); }
    if (el.hasAttribute("data-overlay")) { return q("data-overlay") + (el.hasAttribute("data-target") ? q("data-target") : ""); }
    if (el.hasAttribute("data-go")) { return q("data-go"); }
    return el.id ? "#" + el.id : "";
  }

  document.addEventListener("click", function (e) {
    var el = e.target;
    var used = el.closest("[data-param],[data-overlay],[data-go]");
    if (used && !used.closest("#overlay-root")) { focusKey = keyOf(used); if (used.hasAttribute("data-overlay")) { openerKey = focusKey; } }
    var lang = el.closest("[data-lang]");
    if (lang) { setParam("lang", lang.getAttribute("data-lang")); return; }
    var pr = el.closest("[data-param]");
    if (pr) { setParams(pr.getAttribute("data-param")); return; }
    var g = el.closest("[data-go]");
    if (g && !g.disabled) { go(g.getAttribute("data-go")); return; }
    var sp = el.closest(".menu__item--sub");
    if (sp) { openSub(sp.getAttribute("data-sub-of"), true); return; }
    var dis = el.closest('[aria-disabled="true"]');
    if (dis && dis.closest("#overlay-root")) { return; }
    var cb = el.closest("[data-ctx]");
    if (cb && !cb.closest("#overlay-root")) {
      if (ctx().overlay === cb.getAttribute("data-overlay") && ctx().target === cb.getAttribute("data-target")) { setParam("overlay", null); } else { openRowMenu(cb.closest("tr[data-row]"), null); }
      return;
    }
    var o = el.closest("[data-overlay]");
    if (o) {
      var cur = ctx().overlay, nm = o.getAttribute("data-overlay"), tgt = o.getAttribute("data-target");
      if (cur === nm && (!tgt || tgt === ctx().target)) { setParam("overlay", null); } else { setParams("overlay=" + nm + (tgt ? "&target=" + tgt : "")); }
      return;
    }
    if (el.closest("[data-close]") && ctx().overlay) { setParam("overlay", null); return; }
    var tg = el.closest("[data-toggle]");
    if (tg) {
      var inp = document.getElementById(tg.getAttribute("data-toggle")), shown = inp.type === "text";
      inp.type = shown ? "password" : "text";
      tg.innerHTML = u.ic(shown ? "eye" : "eye-off");
      tg.setAttribute("aria-label", t(shown ? "common.field.show" : "common.field.hide"));
      return;
    }
    if (ctx().overlay && !el.closest(".menu, .popover, .tooltip, .dialog, .toasts, .drawer")) { setParam("overlay", null); }
  });
  document.addEventListener("keydown", function (e) {
    var el = document.activeElement;
    if (e.key === "Escape" && document.querySelector("#overlay-root .menu--sub[data-subopen]")) {
      var openName = document.querySelector("#overlay-root .menu--sub[data-subopen]").getAttribute("data-sub"); closeSubs(null);
      var par = document.getElementById("mi-" + openName); if (par) { par.focus(); }
      return;
    }
    if (e.key === "Escape" && ctx().overlay) { setParam("overlay", null); return; }
    /* the Menu key or Shift+F10 on a row opens the same menu as a right click */
    if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && el && el.closest) {
      var crow = el.closest("tr[data-row][data-id]");
      if (crow && crow.querySelector("[data-ctx]")) { e.preventDefault(); openRowMenu(crow, null); return; }
    }
    if (el && el.closest && e.key === "ArrowRight" && el.classList.contains("menu__item--sub")) { e.preventDefault(); openSub(el.getAttribute("data-sub-of"), true); return; }
    if (el && el.closest && e.key === "ArrowLeft" && el.closest(".menu--sub")) {
      var nm = el.closest(".menu--sub").getAttribute("data-sub"); e.preventDefault(); closeSubs(null);
      var back = document.getElementById("mi-" + nm); if (back) { back.focus(); }
      return;
    }
    /* focus stays inside an open modal */
    if (e.key === "Tab") {
      var modal = document.querySelector("#overlay-root .overlay[aria-modal=\"true\"]");
      if (modal) {
        var list = [].filter.call(modal.querySelectorAll("button, input, select, textarea, a[href], [tabindex]"), function (n) { return !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null; });
        if (list.length) {
          var first = list[0], last = list[list.length - 1], inside = modal.contains(el);
          if (e.shiftKey && (!inside || el === first)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (!inside || el === last)) { e.preventDefault(); first.focus(); }
        }
      }
      return;
    }
    /* arrow keys inside menus and tab lists */
    var group = el && el.closest && el.closest('[role="menu"], [role="tablist"]');
    if (group && ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].indexOf(e.key) >= 0) {
      var menu = group.getAttribute("role") === "menu", items = [].slice.call(group.querySelectorAll(menu ? '[role="menuitem"]' : '[role="tab"]')).filter(function (n) { return !n.disabled; });
      var i = items.indexOf(el), next = e.key === "Home" ? 0 : (e.key === "End" ? items.length - 1 : (e.key === (menu ? "ArrowDown" : "ArrowRight") ? i + 1 : (e.key === (menu ? "ArrowUp" : "ArrowLeft") ? i - 1 : -2)));
      if (next !== -2 && i >= 0) { e.preventDefault(); items[(next + items.length) % items.length].focus(); }
    }
  });
  document.addEventListener("input", function (e) {
    var el = e.target, typed = el.getAttribute && el.getAttribute("data-typed"), gate = el.getAttribute && el.getAttribute("data-gates");
    if (typed !== null && gate) { var b = document.getElementById(gate); if (b) { b.disabled = el.value !== typed; } }
    if (el.id === "tx-amt" && O.tx && O.tx.live) { O.tx.live(); }
    if ((el.id === "ex-pw" || el.id === "ex-word") && O.tx.exportLive) { O.tx.exportLive(); }
  });
  document.addEventListener("change", function (e) {
    var el = e.target, gate = el.getAttribute && el.getAttribute("data-gates");
    if (el.type === "checkbox" && gate) { var b = document.getElementById(gate); if (b) { b.disabled = !el.checked; } }
    /* a select that filters through the URL: <select data-param-key="run"> with option values; the value "all" clears the parameter */
    var key = el.getAttribute && el.getAttribute("data-param-key");
    if (key) { if (el.id && el.hasAttribute("data-keep")) { focusKey = "#" + el.id; } setParam(key, el.value === "all" ? null : el.value); }
    if (el.hasAttribute && (el.hasAttribute("data-col") || el.name === "exwhat") && O.tx.exportLive) { O.tx.exportLive(); }
    /* a radio that switches a dependent field in place (no re-render, so what was typed survives): the order type enables the price field */
    var dep = el.type === "radio" && el.getAttribute("data-price-toggle");
    if (dep) {
      var price = document.getElementById(dep), total = document.getElementById("or-total"), lim = el.value === "limit";
      if (price) {
        if (!lim && !price.disabled) { price.setAttribute("data-last", price.value); }
        price.disabled = !lim;
        price.value = lim ? (price.getAttribute("data-last") || price.getAttribute("data-limit-value")) : price.getAttribute("data-market-value");
      }
      if (total) { total.textContent = total.getAttribute(lim ? "data-limit" : "data-market"); }
    }
  });
  /* ---------- selection in the URL ---------- */
  /* the checked rows are written to sel (no re-render), so a menu, a dialog or any re-render sees what is selected; "*" = every row, empty = none */
  function syncSel() {
    var rows = document.querySelectorAll("tr[data-row][data-id]");
    if (!rows.length) { return; }
    var ids = [].filter.call(rows, function (tr) { return tr.querySelector("[data-select]:checked"); }).map(function (tr) { return tr.getAttribute("data-id"); });
    var p = new URLSearchParams(location.search);
    p.set("sel", ids.length === rows.length && rows.length > 1 ? "*" : ids.join(","));
    history.replaceState(null, "", "?" + p.toString());
  }
  document.addEventListener("change", function (e) {
    var el = e.target;
    if (el.hasAttribute && (el.hasAttribute("data-select") || el.hasAttribute("data-select-all"))) { setTimeout(syncSel, 0); }
  });
  /* a right click, a "..." click, the Menu key: the same row menu; an unselected row is selected alone, a selected row keeps the selection */
  function openRowMenu(row, at) {
    var btn = row && row.querySelector("[data-ctx]");
    if (!btn) { return; }
    var chk = row.querySelector("[data-select]");
    if (chk && !chk.checked) {
      document.querySelectorAll("[data-select]:checked").forEach(function (x) { x.checked = false; });
      chk.checked = true;
      chk.dispatchEvent(new Event("change", { bubbles: true }));
    }
    syncSel();
    var nm = btn.getAttribute("data-overlay");
    O.pointerAt = at ? { x: at.x, y: at.y, overlay: nm } : null;
    focusKey = "#" + btn.id; openerKey = focusKey;
    setParams("overlay=" + nm + "&target=" + btn.getAttribute("data-target") + "&sub=");
  }
  document.addEventListener("contextmenu", function (e) {
    var row = e.target.closest && e.target.closest("tr[data-row][data-id]");
    if (!row || !row.querySelector("[data-ctx]") || e.target.closest("#overlay-root")) { return; }
    e.preventDefault();
    openRowMenu(row, { x: e.clientX, y: e.clientY });
  });
  /* ---------- exchange submenus ---------- */
  function closeSubs(except) {
    document.querySelectorAll("#overlay-root .menu--sub").forEach(function (p) {
      if (p === except) { return; }
      p.removeAttribute("data-subopen");
      var it = document.getElementById("mi-" + p.getAttribute("data-sub")); if (it) { it.setAttribute("aria-expanded", "false"); }
    });
  }
  function openSub(name, focusFirst) {
    var p = document.querySelector('#overlay-root .menu--sub[data-sub="' + name + '"]'), it = document.getElementById("mi-" + name);
    if (!p || !it) { return; }
    closeSubs(p);
    p.setAttribute("data-subopen", ""); it.setAttribute("aria-expanded", "true");
    if (focusFirst) { var first = p.querySelector('[role="menuitem"]'); if (first) { first.focus(); } }
  }
  var subTimer = 0;
  document.addEventListener("mouseover", function (e) {
    var tg = e.target; if (!tg.closest) { return; }
    var par = tg.closest("#overlay-root .menu__item--sub");
    if (par) { clearTimeout(subTimer); openSub(par.getAttribute("data-sub-of"), false); return; }
    if (tg.closest("#overlay-root .menu--sub")) { clearTimeout(subTimer); return; }
    if (tg.closest("#overlay-root .menu")) { clearTimeout(subTimer); subTimer = setTimeout(function () { closeSubs(null); }, 160); }
  });
  window.addEventListener("popstate", render);

  var ready = function () { render(); };
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { window.__ready = true; }); } else { window.__ready = true; }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", ready); } else { ready(); }
  O.render = render;
})();
