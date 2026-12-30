/* Fuel Tracker – all the sums and SMS reading, with no page code, so it can be tested.
   The sums copy the formulas in the Refuel Log tab. */
(function (root) {
  'use strict';
  var MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  var STATION = /BAPCO|TAZWEED|PETROL|FUEL|FILLING\s*ST|GAS\s*STATION/i;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function days(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function validDate(s) { var d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; }

  /* Reads one bank SMS. Returns null unless it is a card payment at a petrol station. */
  function parseSms(text, today) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t || /\bOTP\b|one.time pass|declined|unsuccessful|not successful|revers|refund|cashback/i.test(t)) return null;
    var am = /(?:BHD|BD)\s*([\d,]+(?:\.\d{1,3})?)/i.exec(t);
    var me = /\bat\s+(.+?)\s+on\s+(?=[A-Z]{3}\s+\d{1,2}\b|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4})/i.exec(t);
    if (!am || !me || !STATION.test(me[1])) return null;
    var amount = Number(am[1].replace(/,/g, ''));
    if (!(amount > 0)) return null;
    var rest = t.slice(me.index + me[0].length), m, date = '', time = '';
    if ((m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/.exec(rest))) {
      date = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    } else if ((m = /^([A-Z]{3})\s+(\d{1,2})/i.exec(rest)) && MON.indexOf(m[1].toUpperCase()) >= 0) {
      var y = +today.slice(0, 4), md = '-' + pad(MON.indexOf(m[1].toUpperCase()) + 1) + '-' + pad(+m[2]);
      date = y + md;
      if (days(today, date) > 1) date = (y - 1) + md; // a December SMS read in January
    }
    if (!validDate(date)) date = today;
    if ((m = /\b(\d{1,2}):(\d{2})\b/.exec(rest.slice(0, 24)))) time = pad(+m[1]) + ':' + m[2];
    var wll = /^(.*?\bW\.?L\.?L\b\.?)/i.exec(me[1]);
    var place = (wll ? wll[1] : me[1].replace(/\s+BH$/i, '')).trim().slice(0, 60);
    return { id: [date, time, amount.toFixed(3)].join('|'), date: date, time: time, amount: amount, place: place };
  }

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

  var api = { parseSms: parseSms, priceFor: priceFor, keyed: keyed, compute: compute, stats: stats, days: days };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Fuel = api;
})(this);
