/* Fuel Tracker – all the sums, with no page code, so it can be tested.
   The sums copy the formulas in the Refuel Log tab. */
(function (root) {
  'use strict';
  function days(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }

  /* Price for a date. est = that month is not in the sheet yet, so the last known month is used. */
  function priceFor(prices, date, fuel) {
    var ym = date.slice(0, 7), hit = null;
    prices.forEach(function (p) { if (p.month <= ym && (!hit || p.month > hit.month)) hit = p; });
    var v = hit && hit[fuel === 'Super 98' ? 'super' : fuel === 'Mumtaz 95' ? 'mumtaz' : ''];
    return v ? { fils: v, month: hit.month, est: hit.month !== ym } : null;
  }

  function keyed(list) {
    var seen = {};
    return list.map(function (r) {
      var k = [r.date, r.car, r.fuel, Number(r.amount).toFixed(3)].join('|');
      seen[k] = (seen[k] || 0) + 1;
      return Object.assign({}, r, { key: k + '#' + seen[k] });
    });
  }

  function compute(refuels, prices) {
    var rows = refuels.map(function (r, i) { return Object.assign({ i: i }, r); })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i; });
    rows.forEach(function (r, n) {
      var p = priceFor(prices, r.date, r.fuel);
      r.price = p && p.fils; r.est = !!(p && p.est);
      r.litres = p ? r.amount / (p.fils / 1000) : null;
      if (r.full === false) return;
      var prev = null;
      for (var j = n - 1; j >= 0; j--) if (rows[j].car === r.car && rows[j].full !== false) { prev = rows[j]; break; }
      if (!prev) return;
      r.days = days(prev.date, r.date);
      if (r.days <= 0) return;
      var used = rows.slice(0, n + 1).filter(function (x) { return x.car === r.car && x.date > prev.date && x.date <= r.date; });
      r.used = used.reduce(function (s, x) { return s + (x.litres || 0); }, 0);
      r.perDay = r.used / r.days;
    });
    return rows;
  }

  function stats(rows, car, today) {
    var mine = rows.filter(function (r) { return r.car === car; });
    var spans = mine.filter(function (r) { return r.days > 0; });
    var sum = function (a, f) { return a.reduce(function (s, r) { return s + (f(r) || 0); }, 0); };
    var d = sum(spans, function (r) { return r.days; });
    return {
      count: mine.length, last: mine[mine.length - 1] || null,
      month: sum(mine.filter(function (r) { return r.date.slice(0, 7) === today.slice(0, 7); }), function (r) { return r.amount; }),
      year: sum(mine.filter(function (r) { return r.date.slice(0, 4) === today.slice(0, 4); }), function (r) { return r.amount; }),
      avgPaid: mine.length ? sum(mine, function (r) { return r.amount; }) / mine.length : null,
      avgDays: spans.length ? d / spans.length : null,
      perDay: d ? sum(spans, function (r) { return r.used; }) / d : null
    };
  }

  var api = { priceFor: priceFor, keyed: keyed, compute: compute, stats: stats, days: days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Fuel = api;
})(this);
