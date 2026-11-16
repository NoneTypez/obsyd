/* Brand preview: the OBSYD symbol (Hex) and wordmark (Metal, thin and bold) on dark and light grounds, mono, lockups, sizes, and a rail mock. */
(function () {
  var O = window.OBSYD, u = O.ui, B = O.brand, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var SIZES = [16, 24, 32, 48, 64];

  function symbolTile() {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.hex")) + "</h3></header>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark">' + B.symbol({ size: 160, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.symbol({ size: 160, mono: true, title: t("brand.name") }) + "</div></div>" +
      '<div class="brand__ground brand__ground--dark"><div class="brand__ladder">' + SIZES.map(function (s) { return '<span class="brand__size">' + B.symbol({ size: s }) + "<small>" + s + "</small></span>"; }).join("") + "</div></div></article>";
  }
  function wordTile(kind) {
    return '<article class="brand__tile"><header class="brand__thead"><h3 class="sec__title">' + esc(t("brand.word." + kind)) + '</h3><span class="muted">' + esc(t("brand.word." + kind + ".use")) + "</span></header>" +
      '<div class="brand__ground brand__ground--dark">' + B.wordmark(kind, { width: 420, title: t("brand.name") }) + '</div><div class="brand__ground brand__ground--light brand__ink--on-light">' + B.wordmark(kind, { width: 420, mono: true, title: t("brand.name") }) + "</div>" +
      '<div class="brand__pair"><div class="brand__ground brand__ground--dark brand__ink--on-dark">' + B.wordmark(kind, { width: 170, mono: true }) + '</div><div class="brand__ground brand__ground--dark">' + B.wordmark(kind, { width: 110 }) + "</div></div></article>";
  }
  function lockups() {
    var h = "";
    ["thin", "bold"].forEach(function (w) { h += '<div class="brand__ground brand__ground--dark">' + B.lockup("horizontal", { wordKind: w, symbolSize: 56, wordWidth: 220, title: t("brand.name") }) + "</div>"; });
    ["thin", "bold"].forEach(function (w) { h += '<div class="brand__ground brand__ground--dark brand__ground--tall">' + B.lockup("vertical", { wordKind: w, symbolSize: 84, wordWidth: 200, title: t("brand.name") }) + "</div>"; });
    ["thin", "bold"].forEach(function (w) { h += '<div class="brand__ground brand__ground--light brand__ground--tall brand__ink--on-light">' + B.lockup("horizontal", { wordKind: w, symbolSize: 56, wordWidth: 220, mono: true, title: t("brand.name") }) + "</div>"; });
    return '<div class="brand__grid2">' + h + "</div>";
  }
  function railMock() {
    return '<div class="brandrail"><div class="brandrail__cell">' + B.symbol({ size: 32 }) + "</div>" + ["dashboard", "profiles", "wallets", "exchanges"].map(function (n, i) { return '<div class="brandrail__item' + (i === 0 ? " is-current" : "") + '">' + u.ic(n) + "</div>"; }).join("") + "</div>";
  }
  O.screens.brand = function () {
    var body = '<section class="card brand"><div class="card__scroll brand__scroll">' +
      '<h2 class="sec__title">' + t("brand.symbol") + '</h2><p class="muted">' + t("brand.symbol.note") + '</p><div class="brand__grid3">' + symbolTile() + wordTile("thin") + wordTile("bold") + "</div>" +
      '<h2 class="sec__title">' + t("brand.lockups") + "</h2>" + lockups() +
      '<h2 class="sec__title">' + t("brand.rail") + '</h2><div class="brand__rails">' + railMock() + "</div></div></section>";
    return { layout: "app", nav: "", title: "brand.title", body: body };
  };
})();
