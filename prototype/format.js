/* One formatter for numbers, money, dates and plurals (Intl, language-aware). Mirrors core/format.ts of the product. */
(function () {
  var O = (window.OBSYD = window.OBSYD || { screens: {}, overlays: {} });
  var loc = function (lang) { return lang === "ru" ? "ru-RU" : "en-US"; };

  O.format = {
    number: function (n, opts) { return new Intl.NumberFormat(loc(O.lang), opts).format(n); },
    /* money is held as integer cents; display only converts */
    usd: function (cents, opts) {
      return new Intl.NumberFormat(loc(O.lang), Object.assign({ style: "currency", currency: "USD", maximumFractionDigits: 0 }, opts)).format(cents / 100);
    },
    percent: function (n) { return new Intl.NumberFormat(loc(O.lang), { style: "percent", maximumFractionDigits: 0 }).format(n); },
    time: function (iso) { return new Intl.DateTimeFormat(loc(O.lang), { hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }).format(new Date(iso)); },
    date: function (iso) { return new Intl.DateTimeFormat(loc(O.lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)); },
    duration: function (minutes) {
      var h = Math.floor(minutes / 60), m = minutes % 60;
      return h ? O.t("common.duration.hm", { h: h, m: m }) : O.t("common.duration.m", { m: m });
    }
  };

  /* t(): the only way UI text reaches the screen. Missing key is rendered loudly. */
  O.t = function (key, vars) {
    var table = (window.STRINGS || {})[O.lang] || {};
    var s = table[key];
    if (s === undefined) { return "⟦" + key + "⟧"; }
    return s.replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] !== undefined ? vars[k] : "{" + k + "}"; });
  };
  /* plural(): key.one/few/many/other via Intl.PluralRules */
  O.plural = function (key, n, vars) {
    var cat = new Intl.PluralRules(loc(O.lang)).select(n);
    var table = (window.STRINGS || {})[O.lang] || {};
    var k = table[key + "." + cat] !== undefined ? key + "." + cat : key + ".other";
    return O.t(k, Object.assign({ count: O.format.number(n) }, vars || {}));
  };
})();
