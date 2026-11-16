/* OBSYD brand marks: the Hex symbol (a hexagonal S of two folded ribbons) and the Metal wordmark (wide, flat-ended letters with a metallic edge, thin and bold),
   drawn from the author's reference screenshots. One source of geometry: this file builds inline SVG for the prototype, and tools/p2/brand.mjs writes the same markup to
   prototype/assets/brand/*.svg. Vector paths only, transparent background, no font, no raster. Brand colours are tokens (--brand-*) that follow the app palette. */
(function (root) {
  var B = {};
  var f2 = function (x) { return Number(x.toFixed(2)); };
  var seq = 0;

  /* a polygon with rounded corners: each corner is cut by r along both edges and joined with a quadratic curve */
  function rounded(pts, r) {
    var n = pts.length, d = "";
    for (var i = 0; i < n; i++) {
      var p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n], rr = Array.isArray(r) ? r[i] : r;
      var a = [c[0] - p[0], c[1] - p[1]], b = [q[0] - c[0], q[1] - c[1]], la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]), k = Math.min(rr, la / 2, lb / 2);
      var s = [c[0] - a[0] / la * k, c[1] - a[1] / la * k], e = [c[0] + b[0] / lb * k, c[1] + b[1] / lb * k];
      d += (i ? "L" : "M") + f2(s[0]) + " " + f2(s[1]) + "Q" + f2(c[0]) + " " + f2(c[1]) + " " + f2(e[0]) + " " + f2(e[1]);
    }
    return d + "Z";
  }

  /* ---------- the symbol: two C-shaped ribbons that face each other, drawn in a 900-unit space read from the reference ---------- */
  var R1 = [[188, 303], [545, 92], [838, 263], [838, 335], [628, 205], [300, 412], [300, 444], [478, 548], [400, 594], [188, 470]];
  var R2 = [[520, 342], [618, 286], [838, 420], [838, 548], [495, 778], [195, 595], [196, 540], [250, 572], [400, 660], [700, 490], [700, 445]];
  var WALL = [[838, 335], [838, 420], [618, 290], [628, 205]];
  var UNDER = [[188, 470], [196, 595], [495, 778], [470, 778], [214, 610]];
  /* symbol({ size, mono, ink, id, title }): inline SVG; mono paints with currentColor (or ink), an id makes the markup deterministic for files */
  B.symbol = function (o) {
    o = o || {};
    var id = o.id || "br" + ++seq, mono = !!o.mono, ink = o.ink || "currentColor", paint = function (k) { return mono ? ink : "url(#" + id + k + ")"; };
    var defs = "";
    if (!mono) {
      var stop = function (off, col, op) { return '<stop offset="' + off + '" style="stop-color:' + col + '"' + (op == null ? "" : ' stop-opacity="' + op + '"') + "/>"; };
      /* upper ribbon: bright at the top left, fading to the right; lower ribbon: bright along the bottom, fading to the left */
      defs += '<linearGradient id="' + id + 'a" gradientUnits="userSpaceOnUse" x1="200" y1="300" x2="840" y2="330">' + stop(0, "var(--brand-steel-mid)", 0.92) + stop(0.4, "var(--brand-steel-deep)", 0.85) + stop(1, "var(--brand-steel-deep)", 0.18) + "</linearGradient>";
      defs += '<linearGradient id="' + id + 'b" gradientUnits="userSpaceOnUse" x1="840" y1="430" x2="200" y2="620">' + stop(0, "var(--brand-steel-mid)", 0.95) + stop(0.5, "var(--brand-steel-deep)", 0.9) + stop(1, "var(--brand-steel-deep)", 0.12) + "</linearGradient>";
      defs += '<linearGradient id="' + id + 't" gradientUnits="userSpaceOnUse" x1="520" y1="340" x2="700" y2="450">' + stop(0, "var(--brand-steel-light)", 0.9) + stop(1, "var(--brand-steel-mid)", 0.8) + "</linearGradient>";
      defs += '<linearGradient id="' + id + 'w" gradientUnits="userSpaceOnUse" x1="628" y1="205" x2="838" y2="420">' + stop(0, "var(--brand-steel-deep)", 0.16) + stop(1, "var(--brand-steel-deep)", 0.04) + "</linearGradient>";
    }
    var tab1 = [[300, 444], [478, 548], [400, 594], [188, 470], [188, 450]], tab2 = [[520, 342], [618, 286], [700, 336], [700, 445]];
    var body = (mono ? "" : '<path d="' + rounded(WALL, 6) + '" fill="url(#' + id + 'w)"/><path d="' + rounded(UNDER, 10) + '" fill="var(--brand-steel-deep)" opacity="0.22"/>') +
      '<path d="' + rounded(R2, 22) + '" fill="' + paint("b") + '"/>' +
      '<path d="' + rounded(R1, 22) + '" fill="' + paint("a") + '"/>' +
      (mono ? "" : '<path d="' + rounded(tab2, 14) + '" fill="url(#' + id + 't)" opacity="0.9"/>');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="140 50 760 780"' + (o.size ? ' width="' + o.size + '" height="' + f2(o.size * 780 / 760) + '"' : "") + (o.title ? ' role="img" aria-label="' + o.title + '"' : ' aria-hidden="true"') + ' fill="none">' + (o.title ? "<title>" + o.title + "</title>" : "") + "<defs>" + defs + "</defs>" + body + "</svg>";
  };

  /* ---------- the wordmarks: wide letters on a flat grid, caps 40 high; "bold" (stroke 7.2) and "thin" (stroke 3.4) ---------- */
  function word(kind, o) {
    o = o || {};
    var id = o.id || "bq" + ++seq, mono = !!o.mono, ink = o.ink || "currentColor", thin = kind === "thin";
    var H = 40, s = thin ? 3.4 : 7.2, yt = s / 2, ym = H / 2, yb = H - s / 2, r1 = (ym - yt) / 2, r2 = (yb - ym) / 2, x = 0, paths = [];
    var put = function (d, w) { paths.push('<path d="' + d + '" transform="translate(' + f2(x) + ' 0)"/>'); x += w; };
    var gap = thin ? 5 : 4.5;
    /* O: a stadium */
    var wO = thin ? 79 : 82, rO = (H - s) / 2;
    put("M" + f2(s / 2 + rO) + " " + yt + "H" + f2(wO - s / 2 - rO) + "A" + rO + " " + rO + " 0 0 1 " + f2(wO - s / 2 - rO) + " " + yb + "H" + f2(s / 2 + rO) + "A" + rO + " " + rO + " 0 0 1 " + f2(s / 2 + rO) + " " + yt + "Z", wO + gap);
    /* B: two stacked bowls, open on the left (bold) or with a stem (thin) */
    var wB = thin ? 66 : 52;
    put((thin ? "M" + f2(s / 2) + " " + yt + "V" + yb : "") + "M" + (thin ? f2(s / 2) : 0) + " " + yt + "H" + f2(wB - r1) + "A" + r1 + " " + r1 + " 0 0 1 " + f2(wB - r1) + " " + f2(ym) + "H" + (thin ? f2(s / 2) : 0) + "M" + (thin ? f2(s / 2) : 0) + " " + f2(ym) + "H" + f2(wB - r2) + "A" + r2 + " " + r2 + " 0 0 1 " + f2(wB - r2) + " " + yb + "H" + (thin ? f2(s / 2) : 0), wB + gap);
    /* S: a flat S, two arcs joined by a middle bar */
    var wS = thin ? 60 : 56;
    put("M" + wS + " " + yt + "H" + f2(r1) + "A" + r1 + " " + r1 + " 0 0 0 " + f2(r1) + " " + f2(ym) + "H" + f2(wS - r2) + "A" + r2 + " " + r2 + " 0 0 1 " + f2(wS - r2) + " " + yb + "H0", wS + (thin ? 3 : 1));
    /* Y: two arms and a stem; the thin one ends in a long blade below the baseline */
    var wY = thin ? 62 : 58;
    if (thin) { put("M" + f2(wY * 0.52) + " " + f2(ym * 0.9) + "L2 0M" + f2(wY) + " -1L" + f2(wY * 0.08) + " " + f2(H + 14), wY + 2); }
    else { put("M" + f2(s * 0.45) + " 0L" + f2(wY / 2) + " " + f2(ym + 2) + "M" + f2(wY - s * 0.45) + " 0L" + f2(wY / 2) + " " + f2(ym + 2) + "M" + f2(wY / 2) + " " + f2(ym) + "V" + H, wY - 4); }
    /* D: a reversed C, open on the left */
    var wD = thin ? 76 : 68, rD = (yb - yt) / 2;
    put("M0 " + yt + "H" + f2(wD - rD) + "A" + f2(rD) + " " + f2(rD) + " 0 0 1 " + f2(wD - rD) + " " + yb + "H0", wD);
    var total = f2(x), paint = mono ? ink : "url(#" + id + "g)";
    var defs = mono ? "" : '<linearGradient id="' + id + 'g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + H + '"><stop offset="0" style="stop-color:var(--brand-steel-light)"/><stop offset="1" style="stop-color:var(--brand-steel-mid)"/></linearGradient>';
    var edge = mono ? "" : '<g stroke="white" stroke-opacity="0.35" stroke-width="' + f2(s * 0.18) + '" stroke-linecap="butt" stroke-linejoin="round" fill="none" transform="translate(0 ' + f2(-s * 0.3) + ')">' + paths.join("") + "</g>";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ' + f2(total + 8) + " " + (H + 22) + '"' + (o.width ? ' width="' + o.width + '" height="' + f2(o.width * (H + 22) / (total + 8)) + '"' : "") + (o.title ? ' role="img" aria-label="' + o.title + '"' : ' aria-hidden="true"') + ' fill="none">' + (o.title ? "<title>" + o.title + "</title>" : "") + "<defs>" + defs + '</defs><g stroke="' + paint + '" stroke-width="' + s + '" stroke-linecap="butt" stroke-linejoin="round" fill="none">' + paths.join("") + "</g>" + edge + "</svg>";
  }
  B.wordmarkIds = ["thin", "bold"];
  /* wordmark(kind, { width, mono, ink, id, title }): kind is "thin" (from 150 px wide) or "bold" (smaller) */
  B.wordmark = function (kind, o) { return word(kind, o); };
  /* lockup(layout, { wordKind, symbolSize, wordWidth, mono, title }): the symbol with the wordmark */
  B.lockup = function (layout, o) {
    o = o || {};
    return '<span class="lockup lockup--' + (layout === "vertical" ? "vertical" : "horizontal") + '"' + (o.title ? ' role="img" aria-label="' + o.title + '"' : "") + ">" + B.symbol({ size: o.symbolSize, mono: o.mono }) + B.wordmark(o.wordKind || "thin", { width: o.wordWidth, mono: o.mono }) + "</span>";
  };

  /* the files written to prototype/assets/brand (ids are fixed so the files are stable) */
  B.files = function () {
    var out = {}, INK = { "": null, "-on-dark": "var(--brand-ink-on-dark)", "-on-light": "var(--brand-ink-on-light)" };
    out["obsyd-symbol.svg"] = B.symbol({ id: "s", title: "OBSYD" });
    /* -mono paints with currentColor (inline use); the two ink files are ready to use as an image on a dark or a light ground */
    Object.keys(INK).forEach(function (k) { out["obsyd-symbol-mono" + k + ".svg"] = B.symbol({ id: "s", mono: true, ink: INK[k], title: "OBSYD" }); });
    B.wordmarkIds.forEach(function (v) {
      out["obsyd-wordmark-" + v + ".svg"] = B.wordmark(v, { id: "w" + v, title: "OBSYD" });
      Object.keys(INK).forEach(function (k) { out["obsyd-wordmark-" + v + "-mono" + k + ".svg"] = B.wordmark(v, { id: "w" + v, mono: true, ink: INK[k], title: "OBSYD" }); });
    });
    return out;
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = B; }
  else { var O = (root.OBSYD = root.OBSYD || { screens: {}, overlays: {} }); O.brand = B; }
})(typeof window !== "undefined" ? window : globalThis);
