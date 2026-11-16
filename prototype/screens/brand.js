/* Brand preview: the OBSYD symbol (three variants) and wordmark (two variants) on dark and light grounds, mono, lockups, sizes, and a rail mock. */
(function () {
  var O = window.OBSYD, u = O.ui, B = O.brand, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var SIZES = [16, 24, 32, 48, 64, 128];
  var name = function (v) { return t("brand.symbol." + v); };

  function ladder(v, mono) { return '<div class="brand__ladder">' + SIZES.map(function (s) { return '<span class="brand__size">' + B.symbol(v, { size: s, mono: mono }) + "<small>" + s + "</small></span>"; }).join("") + "</div>"; }
  function symbolTile(v) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(name(v)) + '</h3><span class="muted">' + esc(t("brand.variant", { id: v.toUpperCase() })) + "</span></header>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark">' + B.symbol(v, { size: 128, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light">' + B.symbol(v, { size: 128, title: t("brand.name") }) + "</div></div>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark brand__ink--on-dark">' + B.symbol(v, { size: 64, mono: true }) + '<span class="brand__cap">' + t("brand.mono") + '</span></div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.symbol(v, { size: 64, mono: true }) + '<span class="brand__cap">' + t("brand.mono") + "</span></div></div>" +
      '<div class="brand__ground brand__ground--dark">' + ladder(v, false) + "</div></article>";
  }
  function wordTile(v) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.word." + v)) + '</h3><span class="muted">' + esc(t("brand.variant", { id: v })) + "</span></header>" +
      '<div class="brand__ground brand__ground--dark">' + B.wordmark(v, { width: 300, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.wordmark(v, { width: 300, mono: true, title: t("brand.name") }) + "</div>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark brand__ink--on-dark">' + B.wordmark(v, { width: 140, mono: true }) + '</div><div class="brand__ground brand__ground--dark">' + B.wordmark(v, { width: 96 }) + "</div></div></article>";
  }
  function lockups() {
    var h = "", v;
    ["a", "b", "c"].forEach(function (s) { h += '<div class="brand__ground brand__ground--dark">' + B.lockup("horizontal", { sv: s, wv: "1", symbolSize: 40, wordWidth: 130, title: t("brand.name") }) + "</div>"; });
    ["a", "b", "c"].forEach(function (s) { h += '<div class="brand__ground brand__ground--dark">' + B.lockup("horizontal", { sv: s, wv: "2", symbolSize: 40, wordWidth: 130, title: t("brand.name") }) + "</div>"; });
    ["a", "b", "c"].forEach(function (s) { h += '<div class="brand__ground brand__ground--dark brand__ground--tall">' + B.lockup("vertical", { sv: s, wv: "1", symbolSize: 64, wordWidth: 110, title: t("brand.name") }) + "</div>"; });
    ["a", "b", "c"].forEach(function (s) { h += '<div class="brand__ground brand__ground--light brand__ground--tall brand__ink--on-light">' + B.lockup("vertical", { sv: s, wv: "2", symbolSize: 64, wordWidth: 110, mono: true, title: t("brand.name") }) + "</div>"; });
    return '<div class="brand__grid3">' + h + "</div>";
  }
  function railMock(v) {
    return '<div class="brandrail"><div class="brandrail__cell">' + B.symbol(v, { size: 28 }) + "</div>" + ["dashboard", "profiles", "wallets", "exchanges"].map(function (n, i) { return '<div class="brandrail__item' + (i === 0 ? " is-current" : "") + '">' + u.ic(n) + "</div>"; }).join("") + '<span class="brandrail__cap muted">' + esc(name(v)) + "</span></div>";
  }
  /* wild style: the same tiles for the graffiti direction */
  function wildSymbolTile(v) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.wsym." + v)) + '</h3><span class="muted">' + esc(t("brand.variant", { id: "W" + v.toUpperCase() })) + "</span></header>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark">' + B.wildSymbol(v, { size: 128, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.wildSymbol(v, { size: 128, mono: true, title: t("brand.name") }) + "</div></div>" +
      '<div class="brand__ground brand__ground--dark"><div class="brand__ladder">' + SIZES.slice(0, 5).map(function (s) { return '<span class="brand__size">' + B.wildSymbol(v, { size: s }) + "<small>" + s + "</small></span>"; }).join("") + "</div></div></article>";
  }
  function wildWordTile(v) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.wword." + v)) + '</h3><span class="muted">' + esc(t("brand.variant", { id: "W" + v.toUpperCase() })) + "</span></header>" +
      '<div class="brand__ground brand__ground--dark">' + B.wildWordmark(v, { width: 360, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.wildWordmark(v, { width: 360, mono: true, title: t("brand.name") }) + "</div>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark brand__ink--on-dark">' + B.wildWordmark(v, { width: 150, mono: true }) + '</div><div class="brand__ground brand__ground--dark">' + B.wildWordmark(v, { width: 100 }) + "</div></div></article>";
  }
  function wildLockups() {
    var h = "";
    [["a", "a"], ["a", "b"], ["b", "a"], ["b", "b"]].forEach(function (p) { h += '<div class="brand__ground brand__ground--dark"><span class="lockup lockup--horizontal" role="img" aria-label="' + esc(t("brand.name")) + '">' + B.wildSymbol(p[0], { size: 48 }) + B.wildWordmark(p[1], { width: 170 }) + "</span></div>"; });
    return '<div class="brand__grid2">' + h + "</div>";
  }
  /* the direction drawn from the author's reference screenshots */
  function refSymbolTile() {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.ref.sym")) + '</h3><span class="muted">' + esc(t("brand.variant", { id: "R" })) + "</span></header>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark">' + B.refSymbol("h", { size: 160, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.refSymbol("h", { size: 160, mono: true, title: t("brand.name") }) + "</div></div>" +
      '<div class="brand__ground brand__ground--dark"><div class="brand__ladder">' + SIZES.slice(0, 5).map(function (s) { return '<span class="brand__size">' + B.refSymbol("h", { size: s }) + "<small>" + s + "</small></span>"; }).join("") + "</div></div></article>";
  }
  function refWordTile(v) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.ref.word." + v)) + '</h3><span class="muted">' + esc(t("brand.variant", { id: v === "thin" ? "R2" : "R1" })) + "</span></header>" +
      '<div class="brand__ground brand__ground--dark">' + B.refWordmark(v, { width: 420, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.refWordmark(v, { width: 420, mono: true, title: t("brand.name") }) + "</div>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark brand__ink--on-dark">' + B.refWordmark(v, { width: 170, mono: true }) + '</div><div class="brand__ground brand__ground--dark">' + B.refWordmark(v, { width: 110 }) + "</div></div></article>";
  }
  function refLockups() {
    var h = "";
    ["thin", "bold"].forEach(function (w) { h += '<div class="brand__ground brand__ground--dark"><span class="lockup lockup--horizontal" role="img" aria-label="' + esc(t("brand.name")) + '">' + B.refSymbol("h", { size: 56 }) + B.refWordmark(w, { width: 220 }) + "</span></div>"; });
    ["thin", "bold"].forEach(function (w) { h += '<div class="brand__ground brand__ground--dark brand__ground--tall"><span class="lockup lockup--vertical" role="img" aria-label="' + esc(t("brand.name")) + '">' + B.refSymbol("h", { size: 84 }) + B.refWordmark(w, { width: 200 }) + "</span></div>"; });
    return '<div class="brand__grid2">' + h + "</div>";
  }
  O.screens.brand = function (c) {
    var body = '<section class="card brand"><div class="card__scroll brand__scroll">' +
      '<h2 class="sec__title">' + t("brand.ref") + '</h2><p class="muted">' + t("brand.ref.note") + '</p><div class="brand__grid3">' + refSymbolTile() + refWordTile("thin") + refWordTile("bold") + "</div>" + refLockups() +
      '<h2 class="sec__title">' + t("brand.symbols") + '</h2><p class="muted">' + t("brand.symbols.note") + '</p><div class="brand__grid3">' + B.symbolIds.map(symbolTile).join("") + "</div>" +
      '<h2 class="sec__title">' + t("brand.words") + '</h2><p class="muted">' + t("brand.words.note") + '</p><div class="brand__grid2">' + B.wordmarkIds.map(wordTile).join("") + "</div>" +
      '<h2 class="sec__title">' + t("brand.lockups") + "</h2>" + lockups() +
      '<h2 class="sec__title">' + t("brand.wild") + '</h2><p class="muted">' + t("brand.wild.note") + '</p><div class="brand__grid2">' + B.wildSymbolIds.map(wildSymbolTile).join("") + "</div>" +
      '<div class="brand__grid2">' + B.wildWordmarkIds.map(wildWordTile).join("") + "</div>" + wildLockups() +
      '<h2 class="sec__title">' + t("brand.rail") + '</h2><div class="brand__rails">' + B.symbolIds.map(railMock).join("") + "</div>" +
      "</div></section>";
    return { layout: "app", nav: "", title: "brand.title", body: body };
  };
})();
