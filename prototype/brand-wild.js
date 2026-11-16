/* OBSYD brand marks, wild-style direction: letters and symbols built from interlocking ribbons with arrow tips, cut ends and a slant.
   Extends OBSYD.brand (brand.js). Same rules: vector paths and masks only, transparent background, no font, no raster. */
(function (root) {
  var B = (typeof module !== "undefined" && module.exports) ? require("./brand.js") : (root.OBSYD && root.OBSYD.brand);
  var f2 = function (x) { return Number(x.toFixed(2)); };

  /* ---------- a small path reader (M L H V C Z, absolute) so crossings can be found from the geometry ---------- */
  function sample(d) {
    var tok = d.match(/[MLHVCZ]|-?\d*\.?\d+/g), i = 0, pts = [], cx = 0, cy = 0, sx = 0, sy = 0, cmd = "", num = function () { return parseFloat(tok[i++]); };
    while (i < tok.length) {
      if (/[MLHVCZ]/.test(tok[i])) { cmd = tok[i++]; if (cmd === "Z") { pts.push([sx, sy]); continue; } }
      if (cmd === "M") { cx = num(); cy = num(); sx = cx; sy = cy; pts.push([cx, cy]); cmd = "L"; }
      else if (cmd === "L") { cx = num(); cy = num(); pts.push([cx, cy]); }
      else if (cmd === "H") { cx = num(); pts.push([cx, cy]); }
      else if (cmd === "V") { cy = num(); pts.push([cx, cy]); }
      else if (cmd === "C") {
        var x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
        for (var s = 1; s <= 24; s++) { var u = s / 24, v = 1 - u; pts.push([v * v * v * cx + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * cy + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3]); }
        cx = x3; cy = y3;
      }
    }
    return pts;
  }
  function segHit(a, b, c, d) {
    var r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) { return null; }
    var t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a[0] + t * r[0], y: a[1] + t * r[1], t: t } : null;
  }
  /* crossings between two ribbons, in order along the first one */
  function cross(pa, pb) {
    var out = [], ends = function (p, x, y) { return Math.hypot(p[0][0] - x, p[0][1] - y) < 2.5 || Math.hypot(p[p.length - 1][0] - x, p[p.length - 1][1] - y) < 2.5; };
    for (var i = 0; i < pa.length - 1; i++) { for (var j = 0; j < pb.length - 1; j++) { var h = segHit(pa[i], pa[i + 1], pb[j], pb[j + 1]); if (h && !(ends(pa, h.x, h.y) && ends(pb, h.x, h.y))) { out.push({ x: h.x, y: h.y, at: i + h.t }); } } }
    out.sort(function (p, q) { return p.at - q.at; });
    var merged = [];
    out.forEach(function (c) { if (!merged.some(function (m) { return Math.hypot(m.x - c.x, m.y - c.y) < 6; })) { merged.push(c); } });
    return merged;
  }
  /* an arrowhead at the end of a ribbon: base on the end point, tip beyond it along the last direction */
  function arrow(p, q, len, wid) {
    var dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    return "M" + f2(q[0] + ux * len) + " " + f2(q[1] + uy * len) + "L" + f2(q[0] - uy * wid / 2) + " " + f2(q[1] + ux * wid / 2) + "L" + f2(q[0] + uy * wid / 2) + " " + f2(q[1] - ux * wid / 2) + "Z";
  }

  var seq = 0;
  /* render(spec, opt): spec = { vb: [w, h], slant, w, join, cut, ribbons: [{ d, w, arrow: "start"|"end"|"both", len, wid }], flip }; opt = { id, mono, ink, title, size, width } */
  function render(spec, o) {
    o = o || {};
    var id = o.id || "bk" + ++seq, mono = !!o.mono, ink = o.ink || "currentColor", R = spec.ribbons, polys = R.map(function (r) { return sample(r.d); }), g = spec.gap || 2.2;
    /* crossings of every pair, alternating over and under along the lower-indexed ribbon */
    var X = [];
    for (var i = 0; i < R.length; i++) { for (var j = i + 1; j < R.length; j++) { cross(polys[i], polys[j]).forEach(function (c, k) { X.push({ x: f2(c.x), y: f2(c.y), over: (k + (spec.flip ? 1 : 0)) % 2 ? j : i, under: (k + (spec.flip ? 1 : 0)) % 2 ? i : j }); }); } }
    var tan = Math.tan((spec.slant || 0) * Math.PI / 180), W = spec.vb[0], H = spec.vb[1], shift = f2(Math.abs(tan) * H), vbw = f2(W + shift);
    var defs = "", cr = spec.cr || 11;
    if (!mono) {
      defs += '<linearGradient id="' + id + 'g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + W + '" y2="' + H + '"><stop offset="0" style="stop-color:var(--brand-steel-light)"/><stop offset="0.55" style="stop-color:var(--brand-steel-mid)"/><stop offset="1" style="stop-color:var(--brand-steel-deep)"/></linearGradient>';
      defs += '<linearGradient id="' + id + 'h" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + W + '" y2="' + H + '"><stop offset="0" style="stop-color:white" stop-opacity="0.55"/><stop offset="1" style="stop-color:white" stop-opacity="0"/></linearGradient>';
    }
    X.forEach(function (c, k) { defs += '<clipPath id="' + id + "c" + k + '"><circle cx="' + c.x + '" cy="' + c.y + '" r="' + cr + '"/></clipPath>'; });
    R.forEach(function (r, k) {
      var cuts = "";
      X.forEach(function (c, n) { if (c.under === k) { cuts += '<g clip-path="url(#' + id + "c" + n + ')"><path d="' + R[c.over].d + '" fill="none" stroke="black" stroke-width="' + f2((R[c.over].w || spec.w) + 2 * g) + '" stroke-linejoin="' + (spec.join || "round") + '"/></g>'; } });
      defs += '<mask id="' + id + "m" + k + '" maskUnits="userSpaceOnUse" x="-20" y="-20" width="' + f2(W + 60) + '" height="' + f2(H + 40) + '"><rect x="-20" y="-20" width="' + f2(W + 60) + '" height="' + f2(H + 40) + '" fill="white"/>' + cuts + "</mask>";
    });
    var paint = mono ? ink : "url(#" + id + "g)", cap = spec.cut ? "butt" : "round", join = spec.join || "round", body = "", echo = "";
    R.forEach(function (r, k) {
      var w = r.w || spec.w, p = polys[k], heads = "";
      if (r.arrow === "end" || r.arrow === "both") { heads += '<path d="' + arrow(p[p.length - 2], p[p.length - 1], r.len || 12, r.wid || w * 1.9) + '"/>'; }
      if (r.arrow === "start" || r.arrow === "both") { heads += '<path d="' + arrow(p[1], p[0], r.len || 12, r.wid || w * 1.9) + '"/>'; }
      var shape = '<path d="' + r.d + '" fill="none" stroke-width="' + w + '" stroke-linejoin="' + join + '" stroke-linecap="' + cap + '"/>' + (heads ? '<g stroke="none">' + heads + "</g>" : "");
      echo += shape;
      body += '<g mask="url(#' + id + "m" + k + ')"><g stroke="' + paint + '" fill="' + paint + '">' + shape + "</g>" +
        (mono ? "" : '<path d="' + r.d + '" fill="none" stroke="url(#' + id + 'h)" stroke-width="' + f2(w * 0.28) + '" stroke-linejoin="' + join + '" stroke-linecap="' + cap + '" opacity="0.7"/>') + "</g>";
    });
    var echoLayer = mono || !spec.echo ? "" : '<g transform="translate(' + spec.echo[0] + " " + spec.echo[1] + ')" style="fill:var(--brand-steel-deep);stroke:var(--brand-steel-deep)" opacity="0.5">' + echo + "</g>";
    var tf = tan ? ' transform="translate(' + shift + ' 0) skewX(' + (-spec.slant) + ')"' : "";
    /* room around the drawing: arrowheads, the echo and the slant never touch the edge of the viewBox */
    var pad = 10, bw = f2(vbw + 2 * pad), bh = f2(H + 2 * pad);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-' + pad + " -" + pad + " " + bw + " " + bh + '"' + (o.size ? ' width="' + o.size + '" height="' + f2(o.size * bh / bw) + '"' : (o.width ? ' width="' + o.width + '" height="' + f2(o.width * bh / bw) + '"' : "")) + (o.title ? ' role="img" aria-label="' + o.title + '"' : ' aria-hidden="true"') + ' fill="none">' + (o.title ? "<title>" + o.title + "</title>" : "") + "<defs>" + defs + "</defs><g" + tf + ">" + echoLayer + body + "</g></svg>";
  }

  /* ---------- the marks ---------- */
  function spiral(cx, cy, r0, r1, a0, a1, steps) {
    var d = "";
    for (var i = 0; i <= steps; i++) { var u = i / steps, a = (a0 + (a1 - a0) * u) * Math.PI / 180, r = r0 + (r1 - r0) * u; d += (i ? "L" : "M") + f2(cx + r * Math.cos(a)) + " " + f2(cy + r * Math.sin(a)); }
    return d;
  }
  /* a closed ellipse as a path, tilted by rot degrees */
  function ellipse(cx, cy, rx, ry, rot) {
    var a = rot * Math.PI / 180, k = 0.5523, pts = [[0, -ry], [rx, 0], [0, ry], [-rx, 0]], put = function (x, y) { return f2(cx + x * Math.cos(a) - y * Math.sin(a)) + " " + f2(cy + x * Math.sin(a) + y * Math.cos(a)); };
    var c = [[[k * rx, -ry], [rx, -k * ry]], [[rx, k * ry], [k * rx, ry]], [[-k * rx, ry], [-rx, k * ry]], [[-rx, -k * ry], [-k * rx, -ry]]], d = "M" + put(pts[0][0], pts[0][1]);
    for (var i = 0; i < 4; i++) { var n = pts[(i + 1) % 4]; d += "C" + put(c[i][0][0], c[i][0][1]) + " " + put(c[i][1][0], c[i][1][1]) + " " + put(n[0], n[1]); }
    return d + "Z";
  }
  var SYMBOLS = {
    /* Loop: one ribbon that rolls over itself and shoots out as an arrow (split in two where it crosses itself) */
    a: { vb: [64, 64], w: 8, cr: 10, echo: [1.4, 1.4], ribbons: [
      { d: "M4 52C16 56 34 54 44 42C52 32 46 16 32 16C18 16 14 32 22 42" },
      { d: "M22 42C30 52 48 46 54 30C57 22 58 16 60 8", arrow: "end", len: 10, wid: 16 }
    ] },
    /* Shard: a ring of three angular ribbons, each overshooting into a spike over the next */
    b: { vb: [64, 64], w: 8, cr: 10, join: "miter", cut: true, echo: [1.4, 1.4], ribbons: [0, 1, 2].map(function (k) {
      var pts = [-14, 36, 86, 136].map(function (deg, n) { var a = (deg + k * 120) * Math.PI / 180, r = n === 0 ? 14 : (n === 3 ? 33 : 25); return [32 + r * Math.cos(a), 32 + r * Math.sin(a)]; });
      return { d: "M" + pts.map(function (q) { return f2(q[0]) + " " + f2(q[1]); }).join("L"), arrow: "end", len: 10, wid: 16 };
    }) }
  };
  var WORDS = {
    /* Tag: flowing letters that interlock, arrows on the spurs */
    a: { vb: [300, 92], slant: 12, w: 8, cr: 11, gap: 2.6, echo: [2.2, 2.2], ribbons: [
      { d: "M34 17C44.5 17 53 29 53 44C53 59 44.5 71 34 71C23.5 71 15 59 15 44C15 29 23.5 17 34 17Z" },
            { d: "M96 10L94 82", arrow: "both", len: 9, wid: 14 },
      { d: "M46 24C72 14 124 18 120 34C117 44 108 46 101 46" },
      { d: "M74 49C106 44 134 50 128 64C123 76 106 76 80 73" },
      { d: "M168 26C160 14 140 16 142 32C144 46 170 44 170 60C170 76 146 74 138 64", arrow: "both", len: 12, wid: 16 },
      { d: "M180 14L204 46C204 60 198 70 184 80", arrow: "both", len: 12, wid: 16 },
      { d: "M234 10L198 56", arrow: "start", len: 12, wid: 16 },
      { d: "M248 8L248 82", arrow: "both", len: 9, wid: 14 },
      { d: "M238 20L264 20C294 20 298 74 262 74L238 74" }
    ] },
    /* Shard: angular letters, heavier, with spikes */
    b: { vb: [292, 92], slant: 12, w: 10, cr: 12, gap: 2.6, join: "miter", cut: true, echo: [2.4, 2.4], ribbons: [
      { d: "M34 14L56 26L56 62L34 74L12 62L12 26Z" },
      { d: "M84 10L84 80", arrow: "both", len: 9, wid: 16 },
      { d: "M72 20L98 20L110 31L98 43L84 43" },
      { d: "M72 48L100 48L114 59L100 73L72 73" },
      { d: "M158 24L136 24L128 34L140 46L152 52L158 62L148 74L126 74", arrow: "both", len: 10, wid: 17 },
      { d: "M170 12L196 46L196 82", arrow: "both", len: 9, wid: 16 },
      { d: "M222 10L184 56", arrow: "start", len: 12, wid: 17 },
      { d: "M236 8L236 82", arrow: "both", len: 9, wid: 16 },
      { d: "M224 20L250 20L270 38L270 58L250 74L224 74" }
    ] }
  };
  B.wildSymbolIds = ["a", "b"]; B.wildWordmarkIds = ["a", "b"];
  B.wildSymbolNames = { a: "Swoosh", b: "Shard" }; B.wildWordmarkNames = { a: "Tag", b: "Shard" };
  B.wildSymbol = function (v, o) { return render(SYMBOLS[v] || SYMBOLS.a, o); };
  B.wildWordmark = function (v, o) { return render(WORDS[v] || WORDS.a, o); };
  B.wildSpec = { SYMBOLS: SYMBOLS, WORDS: WORDS, render: render };
  /* the files: every wild mark in steel, plus the three mono files */
  var baseFiles = B.files;
  B.files = function () {
    var out = baseFiles(), INK = { "": null, "-on-dark": "var(--brand-ink-on-dark)", "-on-light": "var(--brand-ink-on-light)" };
    B.wildSymbolIds.forEach(function (v) {
      out["obsyd-wild-symbol-" + v + ".svg"] = B.wildSymbol(v, { id: "ws" + v, title: "OBSYD" });
      Object.keys(INK).forEach(function (k) { out["obsyd-wild-symbol-" + v + "-mono" + k + ".svg"] = B.wildSymbol(v, { id: "ws" + v, mono: true, ink: INK[k], title: "OBSYD" }); });
    });
    B.wildWordmarkIds.forEach(function (v) {
      out["obsyd-wild-wordmark-" + v + ".svg"] = B.wildWordmark(v, { id: "ww" + v, title: "OBSYD" });
      Object.keys(INK).forEach(function (k) { out["obsyd-wild-wordmark-" + v + "-mono" + k + ".svg"] = B.wildWordmark(v, { id: "ww" + v, mono: true, ink: INK[k], title: "OBSYD" }); });
    });
    return out;
  };
})(typeof window !== "undefined" ? window : globalThis);
