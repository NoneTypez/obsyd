/* UI builders: small functions that return HTML for shared components. Text arrives already translated via O.t. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });
  var ic = function (n, c) { return O.icons.render(n, c); };
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  };

  function btn(o) {
    var cls = "btn" + (o.kind ? " btn--" + o.kind : "") + (o.size ? " btn--" + o.size : "") + (o.block ? " btn--block" : "") + (o.iconOnly ? " btn--icon" : "");
    var a = ' type="button"';
    if (o.go) { a += ' data-go="' + esc(o.go) + '"'; }
    if (o.overlay) { a += ' data-overlay="' + o.overlay + '"'; }
    if (o.target) { a += ' data-target="' + o.target + '"'; }
    if (o.close) { a += " data-close"; }
    if (o.id) { a += ' id="' + o.id + '"'; }
    if (o.aria) { a += ' aria-label="' + esc(o.aria) + '"'; }
    if (o.attrs) { a += " " + o.attrs; }
    if (o.disabled || o.loading) { a += " disabled"; }
    if (o.loading) { a += ' aria-busy="true"'; }
    var lead = o.loading ? '<span class="spinner" aria-hidden="true"></span>' : (o.icon ? ic(o.icon, o.iconOnly ? "" : "icon--sm") : "");
    return "<button" + a + ' class="' + cls + '">' + lead + (o.text ? "<span>" + esc(o.text) + "</span>" : "") + "</button>";
  }

  function field(o) {
    var id = o.id, err = o.error ? '<p class="field__error" id="' + id + '-err">' + ic("alert", "icon--sm") + "<span>" + esc(o.error) + "</span></p>" : "";
    var input = '<input class="input' + (o.mono ? " input--mono" : "") + '" id="' + id + '" type="' + (o.type || "text") + '" value="' + esc(o.value || "") + '"' +
      (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") + (o.error ? ' aria-invalid="true" aria-describedby="' + id + '-err"' : "") +
      (o.disabled ? " disabled" : "") + ' autocomplete="off" spellcheck="false"' + (o.attrs ? " " + o.attrs : "") + ">";
    var toggle = o.toggle ? '<button type="button" class="btn btn--ghost btn--icon" data-toggle="' + id + '" aria-label="' + esc(O.t("common.field.show")) + '">' + ic("eye") + "</button>" : "";
    return '<div class="field"><label class="field__label" for="' + id + '">' + esc(o.label) + '</label><div class="input-wrap">' + input + toggle + "</div>" +
      (o.hint ? '<p class="field__hint">' + esc(o.hint) + "</p>" : "") + err + "</div>";
  }

  function check(o) {
    return '<label class="check' + (o.label ? "" : " check--bare") + '"><input type="checkbox" id="' + o.id + '"' + (o.checked ? " checked" : "") + (o.gates ? ' data-gates="' + o.gates + '"' : "") + (o.aria ? ' aria-label="' + esc(o.aria) + '"' : "") + (o.attrs ? " " + o.attrs : "") + '><span class="check__box">' + ic("check") + "</span>" + (o.label ? "<span>" + esc(o.label) + "</span>" : "") + "</label>";
  }

  function pill(kind, text, icon) {
    return '<span class="pill' + (kind ? " pill--" + kind : "") + '">' + (icon ? ic(icon) : "") + esc(text) + "</span>";
  }

  /* meter with the limit drawn as an amber end-stop before anything runs */
  function meter(pct, withStop) {
    return '<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.min(Math.round(pct), 100) + '" aria-label="' + esc(O.t("common.progress")) + '" style="--fill:' + pct + '%"><div class="meter__fill"></div>' + (withStop === false ? "" : '<span class="meter__stop"></span>') + "</div>";
  }

  function run(r) {
    var f = O.format;
    return '<div class="run"><div class="run__row"><span>' + esc(r.project) + " · " + esc(r.plugin) + '</span><span class="run__meta">' +
      esc(O.plural("run.actions", r.total, { done: f.number(r.done) })) + "</span></div>" +
      meter(Math.round((r.spentCents / r.limitCents) * 100)) +
      '<div class="run__row run__meta"><span>' + esc(O.t("run.limit", { spent: f.usd(r.spentCents), limit: f.usd(r.limitCents) })) + "</span><span>" +
      esc(O.t("run.timeLeft", { time: f.duration(r.minutesLeft) })) + "</span></div></div>";
  }

  function dialog(o) {
    return '<div class="overlay" data-opening role="dialog" aria-modal="true" aria-labelledby="dlg-title"><div class="overlay__scrim" data-close></div>' +
      '<div class="dialog' + (o.wide ? " dialog--wide" : "") + (o.xl ? " dialog--xl" : "") + (o.tall ? " dialog--tall" : "") + '"><div class="dialog__icon' + (o.danger ? " dialog__icon--danger" : "") + '">' + ic(o.icon || "info") + "</div>" +
      '<h2 class="dialog__title" id="dlg-title">' + esc(o.title) + '</h2><p class="dialog__body">' + esc(o.body) + "</p>" + (o.content || "") +
      '<div class="dialog__footer">' + o.footer + "</div></div></div>";
  }

  function toast(kind, title, text, icon) {
    return '<div class="toast toast--' + kind + '" data-opening role="status">' + ic(icon) + "<div><p class=\"toast__title\">" + esc(title) + '</p><p class="toast__text">' + esc(text) + "</p></div>" +
      btn({ kind: "ghost", iconOnly: true, icon: "x", aria: O.t("common.button.close"), close: true }) + "</div>";
  }

  /* summary of what is about to happen, shown inside a confirmation: rows are [label, html, "addr"?]; "addr" shows the full address in mono */
  function sumbox(rows, note) {
    return '<dl class="sumbox">' + rows.map(function (r) { return '<div class="sumbox__row' + (r[2] === "addr" ? " sumbox__row--addr" : "") + '"><dt>' + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      (note ? '<p class="sumbox__note">' + ic("alert", "icon--sm") + "<span>" + note + "</span></p>" : "");
  }

  /* a bar that runs down while a secret is shown (transform only; stays full under reduced motion and freeze) */
  function drain(seconds) { return '<div class="drain" role="presentation" style="--drain: ' + seconds + 's"></div>'; }

  /* sortable table headers. spec = { def: { key, dir }, text: [keys sorted as text], cols: { key: row => number | string } }.
     The URL says which column (by) and which way (sort); an unknown or missing column falls back to the default. Stable, numbers as numbers. */
  function sorter(c, spec) {
    var known = c.by && spec.cols[c.by], key = known ? c.by : spec.def.key, dir = known ? (c.sort === "asc" ? "asc" : "desc") : spec.def.dir;
    var isText = function (k) { return spec.text && spec.text.indexOf(k) >= 0; };
    return {
      key: key, dir: dir,
      rows: function (list) {
        if (!key) { return list.slice(); }
        var get = spec.cols[key], sign = dir === "asc" ? 1 : -1, text = isText(key);
        return list.map(function (r, i) { return { r: r, i: i, v: get(r) }; }).sort(function (x, y) {
          var d = text ? String(x.v).localeCompare(String(y.v), O.lang, { numeric: true, sensitivity: "base" }) : x.v - y.v;
          return d ? d * sign : x.i - y.i;
        }).map(function (x) { return x.r; });
      },
      th: function (k, label, cls) {
        var on = key === k, next = on ? (dir === "asc" ? "desc" : "asc") : (isText(k) ? "asc" : "desc");
        return "<th" + (cls ? ' class="' + cls + '"' : "") + ' aria-sort="' + (on ? (dir === "asc" ? "ascending" : "descending") : "none") + '"><button type="button" class="sortbtn" id="sort-' + k + '" data-keep data-param="by=' + k + "&sort=" + next + '"' + (on ? ' data-dir="' + dir + '"' : "") + ">" + label + ic("chevron-down", "icon--sm") + "</button></th>";
      }
    };
  }

  O.ui = { sorter: sorter, drain: drain, esc: esc, ic: ic, btn: btn, field: field, check: check, pill: pill, meter: meter, run: run, dialog: dialog, toast: toast, sumbox: sumbox };
})();
