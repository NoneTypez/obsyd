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
  O.screens.brand = function (c) {
    var body = '<section class="card brand"><div class="card__scroll brand__scroll">' +
      '<h2 class="sec__title">' + t("brand.symbols") + '</h2><p class="muted">' + t("brand.symbols.note") + '</p><div class="brand__grid3">' + B.symbolIds.map(symbolTile).join("") + "</div>" +
      '<h2 class="sec__title">' + t("brand.words") + '</h2><p class="muted">' + t("brand.words.note") + '</p><div class="brand__grid2">' + B.wordmarkIds.map(wordTile).join("") + "</div>" +
      '<h2 class="sec__title">' + t("brand.lockups") + "</h2>" + lockups() +
      '<h2 class="sec__title">' + t("brand.rail") + '</h2><div class="brand__rails">' + B.symbolIds.map(railMock).join("") + "</div>" +
      "</div></section>";
    return { layout: "app", nav: "", title: "brand.title", body: body };
  };
})();
