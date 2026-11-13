/* Dashboard layout engine: 12-column grid, collision push-down, compaction, drag/resize with FLIP (transform only), persistence. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });
  var COLS = 12, KEY = "obsyd.dashboard.layout.v1";

  var overlaps = function (a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; };
  var clone = function (items) { return items.map(function (i) { return Object.assign({}, i); }); };

  function compact(items, keepId) {
    var placed = [];
    items.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (it) {
      while (it.y > 0 && !placed.some(function (p) { return overlaps({ x: it.x, y: it.y - 1, w: it.w, h: it.h }, p); })) { it.y--; }
      placed.push(it);
    });
    return items;
  }
  /* set item geometry, push colliding items down, then compact */
  function place(items, id, x, y, w, h) {
    var list = clone(items), me = list.filter(function (i) { return i.id === id; })[0];
    if (!me) { return list; }
    me.w = Math.max(1, Math.min(COLS, w === undefined ? me.w : w));
    me.h = Math.max(1, h === undefined ? me.h : h);
    me.x = Math.max(0, Math.min(COLS - me.w, x === undefined ? me.x : x));
    me.y = Math.max(0, y === undefined ? me.y : y);
    var queue = [me], guard = 0;
    while (queue.length && guard++ < 200) {
      var m = queue.shift();
      list.filter(function (o) { return o !== m && overlaps(o, m); }).sort(function (a, b) { return a.y - b.y; }).forEach(function (o) { o.y = m.y + m.h; queue.push(o); });
    }
    return compact(list);
  }
  function rows(items) { return items.reduce(function (m, i) { return Math.max(m, i.y + i.h); }, 0); }
  function firstFree(items, w, h) {
    for (var y = 0; y < 60; y++) { for (var x = 0; x + w <= COLS; x++) { if (!items.some(function (p) { return overlaps({ x: x, y: y, w: w, h: h }, p); })) { return { x: x, y: y }; } } }
    return { x: 0, y: rows(items) };
  }

  var current = null;
  var storage = {
    read: function () { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } },
    write: function (v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage may be blocked */ } },
    clear: function () { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  };

  O.layout = {
    COLS: COLS, place: place, compact: compact, rows: rows, clone: clone, firstFree: firstFree,
    /* layout for the current screen state; screenshots (freeze) always use defaults */
    get: function (c, def) {
      if (c.state === "edit-empty") { current = []; return current; }
      if (!c.freeze) { var s = storage.read(); if (s && s.length) { current = s; return current; } }
      current = clone(def);
      return current;
    },
    set: function (items, c) { current = items; if (!(c && c.freeze)) { storage.write(items); } },
    current: function () { return current; },
    reset: function () { storage.clear(); current = null; }
  };

  /* ---------- interactions ---------- */
  var drag = null, reduce = function () { return document.documentElement.hasAttribute("data-freeze") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); };

  function setVars(el, it) { el.style.setProperty("--x", it.x); el.style.setProperty("--y", it.y); el.style.setProperty("--w", it.w); el.style.setProperty("--h", it.h); }
  function applyLayout(items, skipId) {
    var grid = document.querySelector(".dash__grid");
    if (!grid) { return; }
    var els = [].slice.call(grid.querySelectorAll(".widget")), first = {};
    els.forEach(function (el) { first[el.getAttribute("data-widget")] = el.getBoundingClientRect(); });
    grid.style.setProperty("--rows", Math.max(O.layout.MIN_ROWS || 6, rows(items)));
    items.forEach(function (it) { var el = grid.querySelector('[data-widget="' + it.id + '"]'); if (el && it.id !== skipId) { setVars(el, it); el.setAttribute("data-size", O.layout.sizeClass(it.w)); } });
    if (reduce()) { return; }
    els.forEach(function (el) {
      var id = el.getAttribute("data-widget"); if (id === skipId) { return; }
      var a = first[id], b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) { return; }
      el.style.transition = "none"; el.style.transform = "translate(" + dx + "px," + dy + "px)";
      void el.offsetWidth;
      el.style.transition = ""; el.style.transform = "";
    });
  }
  O.layout.sizeClass = function (w) { return w <= 3 ? "s" : (w <= 6 ? "m" : "l"); };

  function metrics(grid, el, it) {
    var gr = grid.getBoundingClientRect(), cs = getComputedStyle(grid), gap = parseFloat(cs.columnGap) || 0;
    var colW = (grid.clientWidth - gap * (COLS - 1)) / COLS, r = el.getBoundingClientRect();
    var rowH = (r.height - (it.h - 1) * gap) / it.h;
    return { gr: gr, gap: gap, colW: colW, rowH: rowH, rect: r };
  }
  function ghost(grid, it) {
    var g = grid.querySelector(".widget-ghost");
    if (!g) { g = document.createElement("div"); g.className = "widget-ghost"; grid.appendChild(g); }
    setVars(g, it);
  }

  document.addEventListener("pointerdown", function (e) {
    var grip = e.target.closest("[data-grip]"), rs = e.target.closest("[data-resize]");
    if (!grip && !rs) { return; }
    var el = e.target.closest(".widget"), grid = el.parentElement, id = el.getAttribute("data-widget");
    var items = O.layout.current(), it = items.filter(function (i) { return i.id === id; })[0], spec = O.dash.spec(id);
    var m = metrics(grid, el, it);
    drag = { mode: rs ? "resize" : "move", el: el, grid: grid, id: id, sx: e.clientX, sy: e.clientY, m: m, it: Object.assign({}, it), items: items, spec: spec, last: null };
    el.setPointerCapture(e.pointerId);
    el.classList.add("is-dragging");
    ghost(grid, it);
    e.preventDefault();
  });
  document.addEventListener("pointermove", function (e) {
    if (!drag) { return; }
    var d = drag, dx = e.clientX - d.sx, dy = e.clientY - d.sy, m = d.m, it = d.it, x = it.x, y = it.y, w = it.w, h = it.h;
    if (d.mode === "move") {
      d.el.style.transform = "translate(" + dx + "px," + dy + "px)";
      x = Math.round((m.rect.left + dx - m.gr.left + d.grid.scrollLeft) / (m.colW + m.gap));
      y = Math.round((m.rect.top + dy - m.gr.top + d.grid.scrollTop) / (m.rowH + m.gap));
      x = Math.max(0, Math.min(COLS - w, x)); y = Math.max(0, y);
    } else {
      w = Math.round((m.rect.width + dx + m.gap) / (m.colW + m.gap));
      h = Math.round((m.rect.height + dy + m.gap) / (m.rowH + m.gap));
      w = Math.max(d.spec.min[0], Math.min(Math.min(d.spec.max[0], COLS - it.x), w));
      h = Math.max(d.spec.min[1], Math.min(d.spec.max[1], h));
    }
    var key = x + "," + y + "," + w + "," + h;
    if (key === d.last) { return; }
    d.last = key;
    d.next = place(d.items, d.id, x, y, w, h);
    var mine = d.next.filter(function (i) { return i.id === d.id; })[0];
    ghost(d.grid, mine);
    if (d.mode === "resize") { setVars(d.el, mine); d.el.setAttribute("data-size", O.layout.sizeClass(mine.w)); }
    applyLayout(d.next, d.id);
  });
  function finish() {
    if (!drag) { return; }
    var d = drag, grid = d.grid, items = d.next || d.items;
    drag = null;
    var before = d.el.getBoundingClientRect(), g = grid.querySelector(".widget-ghost");
    if (g) { g.remove(); }
    items.forEach(function (it) { var el = grid.querySelector('[data-widget="' + it.id + '"]'); if (el) { setVars(el, it); } });
    d.el.classList.remove("is-dragging"); d.el.style.transform = "";
    O.layout.set(items, { freeze: document.documentElement.hasAttribute("data-freeze") });
    grid.style.setProperty("--rows", Math.max(O.layout.MIN_ROWS || 6, rows(items)));
    if (!reduce() && d.mode === "move") {
      var after = d.el.getBoundingClientRect();
      d.el.style.transition = "none"; d.el.style.transform = "translate(" + (before.left - after.left) + "px," + (before.top - after.top) + "px)";
      void d.el.offsetWidth; d.el.style.transition = ""; d.el.style.transform = "";
    }
  }
  document.addEventListener("pointerup", finish);
  document.addEventListener("pointercancel", finish);

  /* keyboard: arrows move the focused handle's widget by one cell, shift+arrows resize */
  document.addEventListener("keydown", function (e) {
    var grip = e.target.closest && e.target.closest("[data-grip]");
    if (!grip || !/^Arrow/.test(e.key)) { return; }
    var id = grip.closest(".widget").getAttribute("data-widget"), items = O.layout.current(), it = items.filter(function (i) { return i.id === id; })[0], spec = O.dash.spec(id);
    var dx = e.key === "ArrowRight" ? 1 : (e.key === "ArrowLeft" ? -1 : 0), dy = e.key === "ArrowDown" ? 1 : (e.key === "ArrowUp" ? -1 : 0);
    var next = e.shiftKey ? place(items, id, it.x, it.y, Math.max(spec.min[0], Math.min(spec.max[0], it.w + dx)), Math.max(spec.min[1], Math.min(spec.max[1], it.h + dy))) : place(items, id, it.x + dx, it.y + dy);
    O.layout.set(next, { freeze: document.documentElement.hasAttribute("data-freeze") });
    applyLayout(next, null);
    e.preventDefault();
  });
})();
