/* Fuel Tracker – screens, and syncing with the Google Sheet. */
(function () {
  'use strict';
  var VERSION = '1.3.0', F = window.Fuel, FUELS = ['Mumtaz 95', 'Super 98'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var $ = function (s) { return document.querySelector(s); };
  function get(k, d) { try { return JSON.parse(localStorage.getItem('fuel.' + k)) || d; } catch (e) { return d; } }
  function put(k, v) { localStorage.setItem('fuel.' + k, JSON.stringify(v)); }

  var conf = get('conf', { url: '', key: '' });
  var data = get('data', { prices: [], cars: [], refuels: [] });
  var outbox = get('outbox', []);
  var view = 'home', busy = false, timer, wait = 5000, toastT;

  /* ---------- small helpers ---------- */
  function h(tag, props) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'on') e.addEventListener('click', props.on);
      else if (k === 'c') e.className = props.c;
      else if (k === 'style') e.style.cssText = props.style;
      else if (k in e && k !== 'list') e[k] = props[k]; else e.setAttribute(k, props[k]);
    });
    for (var i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function (x) { if (x != null && x !== false) e.append(x); });
    return e;
  }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bahrain', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  function day(s) { return +s.slice(8) + ' ' + MONTHS[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4); }
  function month(s) { return MONTHS[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4); }
  function bhd(n) { return n.toFixed(3) + ' BHD'; }
  function or(v, f) { return v == null ? 'None yet' : f(v); }
  function toast(m) { var t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4000); }
  function colour(car) { var i = data.cars.findIndex(function (c) { return c.id === car; }); return '--c:var(--c' + (i < 0 ? 0 : i) + ')'; }

  /* ---------- what to show = the sheet + changes not sent yet ---------- */
  function now() {
    var list = F.keyed(data.refuels);
    outbox.forEach(function (o) {
      if (o.type === 'add') list.push(Object.assign({ waiting: true }, o.refuel));
      if (o.type === 'edit') list = list.map(function (r) { return r.key === o.key ? Object.assign({ waiting: true }, o.refuel) : r; });
      if (o.type === 'delete') list = list.filter(function (r) { return r.key !== o.key; });
    });
    return { rows: F.compute(list, data.prices) };
  }
  function queue(op) {
    op.opId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    outbox.push(op); put('outbox', outbox); render(); sync();
  }

  /* ---------- network ---------- */
  function status(c, t) { $('#sync').className = 'sync ' + c; $('#sync span').textContent = t; }
  function sync() {
    clearTimeout(timer);
    if (!conf.url || !conf.key) { status('bad', 'Not set up'); return Promise.resolve(false); }
    if (busy) return Promise.resolve(false);
    busy = true; status('busy', 'Syncing');
    var sent = outbox.slice(), fatal = false;
    return fetch(conf.url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: conf.key, action: sent.length ? 'batch' : 'load', ops: sent }) })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var d; fatal = true;
        try { d = JSON.parse(t); } catch (e) { throw new Error('The link did not return data. Check it in Settings.'); }
        if (!d.ok) throw new Error(d.code === 'AUTH' ? 'The key is wrong. Check it in Settings.' : d.error);
        data = { prices: d.prices, cars: d.cars, refuels: d.refuels }; put('data', data);
        outbox = outbox.slice(sent.length); put('outbox', outbox);
        var bad = (d.results || []).filter(function (r) { return !r.ok; })[0];
        if (bad) toast('Not saved: ' + bad.error);
        busy = false; wait = 5000; status('', 'Synced'); render();
        if (outbox.length) sync();
        return true;
      }).catch(function (e) {
        busy = false;
        if (fatal) { status('bad', 'Problem'); toast(e.message); }
        else { status('bad', outbox.length ? outbox.length + ' waiting' : 'Offline'); timer = setTimeout(sync, wait); wait = Math.min(wait * 2, 300000); }
        return false;
      });
  }

  /* ---------- screens ---------- */
  function render() {
    var s = now(), m = $('#main');
    document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === view); if (b.dataset.v === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('#title').textContent = { home: 'Fuel', log: 'Refuels', prices: 'Prices', settings: 'Settings' }[view];
    var ready = data.cars.length > 0;
    $('#add').hidden = !ready || view === 'settings' || view === 'prices';
    if (!ready && view !== 'settings') {
      m.replaceChildren(h('div', { c: 'card' }, h('h2', {}, 'Connect your sheet'), h('p', {}, 'Add the link and key from your Google Sheet to start.'),
        h('button', { c: 'btn w', on: function () { go('settings'); } }, 'Open Settings')));
      return;
    }
    m.replaceChildren.apply(m, { home: home, log: log, prices: prices, settings: settings }[view](s).filter(Boolean));
  }
  function go(v) { view = v; render(); scrollTo(0, 0); }

  function home(s) {
    var out = [], ps = data.prices, p = ps[ps.length - 1], q = ps[ps.length - 2];
    if (p) out.push(h('section', { c: 'board' }, h('div', { c: 'cap' }, h('span', {}, month(p.month)), h('span', {}, 'fils per litre')),
      [['Jayyid 91', 'jayyid'], ['Mumtaz 95', 'mumtaz'], ['Super 98', 'super']].map(function (f) {
        return h('div', { c: 'r num' }, h('span', {}, f[0]), h('span', { c: 'v' }, String(p[f[1]])), h('span', { c: 'd' }, q ? diff(p[f[1]] - q[f[1]]) : ''));
      }), p.month < today().slice(0, 7) && h('p', { c: 'sm' }, month(today()) + ' prices are not in the sheet yet.')));
    data.cars.forEach(function (c) {
      var t = F.stats(s.rows, c.id, today()), l = t.last;
      out.push(h('section', { c: 'card car', style: colour(c.id) }, h('div', { c: 'top' }, h('h2', {}, c.name), l && h('span', { c: 'sm mut' }, F.days(l.date, today()) === 0 ? 'Filled today' : F.days(l.date, today()) + ' days since refuel')),
        l ? [h('p', { c: 'num' }, day(l.date) + ': ' + bhd(l.amount) + (l.litres ? ', ' + l.litres.toFixed(2) + ' L' : '')),
          h('div', { c: 'facts num' },
            h('div', {}, h('b', {}, or(t.perDay, function (v) { return v.toFixed(2); })), h('span', {}, 'litres a day')),
            h('div', {}, h('b', {}, or(t.avgDays, function (v) { return v.toFixed(1); })), h('span', {}, 'days per fill')),
            h('div', {}, h('b', {}, t.month.toFixed(3)), h('span', {}, 'BHD this month')))]
          : h('p', { c: 'mut' }, 'No refuels yet.')));
    });
    return out;
  }
  function diff(n) { return n > 0 ? '▲ ' + n : n < 0 ? '▼ ' + -n : 'same'; }

  function log(s) {
    if (!s.rows.length) return [h('div', { c: 'card' }, 'No refuels yet.')];
    return [h('section', { c: 'card' }, s.rows.slice().reverse().map(function (r) {
      return h('button', { c: 'item', style: colour(r.car), on: function () { r.waiting ? toast('This one is still being saved.') : form(r, r.key); } },
        h('span', { c: 'tag' }), h('div', { c: 'g' }, h('b', {}, r.car + ', ' + r.fuel), h('div', { c: 'sm mut num' }, day(r.date) + (r.litres ? ', ' + r.litres.toFixed(2) + ' L' : '') + (r.est ? ' (estimate)' : '') + (r.full === false ? ', not full' : '')),
          r.note && h('div', { c: 'sm mut' }, r.note)), h('b', { c: 'num' }, r.waiting ? 'Saving' : r.amount.toFixed(3)));
    }))];
  }

  function prices() {
    var ps = data.prices;
    return [ps.length > 1 && chart(ps), h('section', { c: 'card' }, h('table', { c: 'num' }, h('tr', {}, h('th', {}, 'Month'), h('th', {}, 'Jayyid 91'), h('th', {}, 'Mumtaz 95'), h('th', {}, 'Super 98')),
      ps.map(function (p, i) {
        var q = ps[i - 1], cell = function (k) { return h('td', {}, String(p[k]), q && h('small', {}, diff(p[k] - q[k]))); };
        return h('tr', {}, h('td', {}, month(p.month)), cell('jayyid'), cell('mumtaz'), cell('super'));
      }).reverse())), h('p', { c: 'sm mut' }, 'Fils per litre. Your monthly task updates these in the sheet.')];
  }

  /* Price chart: one fuel at a time, stepped because a price holds for the whole month. */
  function chart(ps) {
    var KINDS = [['Jayyid 91', 'jayyid', '91'], ['Mumtaz 95', 'mumtaz', '95'], ['Super 98', 'super', '98']];
    var W = 340, H = 170, L = 34, R = 8, T = 10, B = 24, NS = 'http://www.w3.org/2000/svg';
    var pick = get('chart', 'jayyid'), at = ps.length - 1, x = function (i) { return L + i * (W - L - R) / ps.length; }, y;
    var read = h('p', { c: 'read num', role: 'status' }), plot = h('div', { c: 'plot', tabIndex: 0, role: 'img' }), cross;
    var btns = KINDS.map(function (k) { return h('button', { type: 'button', style: '--f:var(--f' + k[2] + ')', 'aria-label': k[0], on: function () { pick = k[1]; put('chart', pick); draw(); } }, h('i', {}), k[2]); });
    // the first row of the sheet is the price for all of 2025
    function name(i) { return i === 0 && ps[1].month > '2025-12' && ps[0].month < '2026-01' ? '2025' : month(ps[i].month); }
    function s(tag, a, t) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (t) e.textContent = t; return e; }
    function show(i) {
      at = Math.max(0, Math.min(ps.length - 1, i));
      var v = ps[at][pick], mid = (x(at) + x(at + 1)) / 2;
      read.replaceChildren(h('b', {}, v + ' fils'), h('span', {}, name(at) + (at ? ', ' + diff(v - ps[at - 1][pick]) : '')));
      cross.replaceChildren(s('line', { x1: mid, x2: mid, y1: T, y2: H - B, class: 'cross' }), s('circle', { cx: mid, cy: y(v), r: 5, class: 'dot' }));
    }
    function draw() {
      var k = KINDS.filter(function (f) { return f[1] === pick; })[0], vs = ps.map(function (p) { return p[pick]; });
      var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), step = hi - lo > 100 ? 50 : hi - lo > 40 ? 25 : 10;
      lo = Math.floor(lo / step) * step; hi = Math.max(lo + step, Math.ceil(hi / step) * step);
      y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
      var g = s('svg', { viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true' });
      for (var t = lo; t <= hi; t += step) { g.append(s('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }), s('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, String(t))); }
      var every = Math.max(1, Math.ceil(ps.length / 5));
      for (var i = ps.length - 1; i >= 0; i -= every) if (i >= every || i === 0) g.append(s('text', { x: (x(i) + x(i + 1)) / 2, y: H - 6, 'text-anchor': i === ps.length - 1 ? 'end' : 'middle', dx: i === ps.length - 1 ? 10 : 0 }, name(i).replace(/ 20(\d\d)$/, ' $1')));
      if ((ps.length - 1) % every) g.append(s('text', { x: x(0), y: H - 6 }, name(0).replace(/ 20(\d\d)$/, ' $1')));
      g.append(s('path', { d: vs.map(function (v, i) { return (i ? 'V' : 'M' + x(0) + ' ') + y(v) + 'H' + x(i + 1); }).join(''), class: 'line' }));
      cross = s('g', {}); g.append(cross);
      plot.replaceChildren(g); plot.style.setProperty('--f', 'var(--f' + k[2] + ')');
      plot.setAttribute('aria-label', k[0] + ' price by month, ' + name(0) + ' to ' + name(ps.length - 1) + ', from ' + vs[0] + ' to ' + vs[vs.length - 1] + ' fils. The table below has every price.');
      btns.forEach(function (b, i) { b.setAttribute('aria-pressed', String(KINDS[i][1] === pick)); });
      show(at);
    }
    function point(e) { var b = plot.getBoundingClientRect(); show(Math.floor(((e.clientX - b.left) / b.width * W - L) / (W - L - R) * ps.length)); }
    plot.addEventListener('pointerdown', point); plot.addEventListener('pointermove', point);
    plot.addEventListener('keydown', function (e) { var d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } });
    draw();
    return h('section', { c: 'card' }, h('div', { c: 'pick fuels', role: 'group', 'aria-label': 'Fuel' }, btns), read, plot);
  }

  function settings() {
    var url = h('input', { type: 'url', value: conf.url, placeholder: 'https://script.google.com/…/exec', autocomplete: 'off' });
    var key = h('input', { type: 'password', value: conf.key, autocomplete: 'off' });
    var msg = h('p', { c: 'err', role: 'status' });
    return [h('section', { c: 'card' }, h('h2', {}, 'Your sheet'), h('label', {}, 'Web app link', url), h('label', {}, 'Key', key), msg,
      h('button', { c: 'btn w', on: function () {
        var u = url.value.trim();
        if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u) && !/^http:\/\/localhost/.test(u)) { msg.textContent = 'The link should start with https://script.google.com and end with /exec.'; return; }
        conf = { url: u, key: key.value.trim() }; put('conf', conf); msg.textContent = 'Connecting…';
        sync().then(function (ok) { if (ok) { toast('Connected'); go('home'); } else msg.textContent = 'Could not connect. Check the link and key.'; });
      } }, 'Save and connect')),
    h('p', { c: 'sm mut' }, 'Version ' + VERSION)];
  }

  /* ---------- add / edit ---------- */
  function form(r, key) {
    var d = $('#dlg'), rows = now().rows, v = { car: r.car || '', fuel: r.fuel || '', full: r.full !== false };
    var date = h('input', { type: 'date', value: r.date || today(), max: today() });
    var amount = h('input', { type: 'text', inputMode: 'decimal', value: r.amount ? r.amount.toFixed(3) : '', placeholder: '0.000', autocomplete: 'off' });
    var note = h('input', { type: 'text', value: r.note || '', maxLength: 200 });
    var calc = h('div', { c: 'calc num' }), err = h('p', { c: 'err', role: 'alert' });
    function num() { return Number(amount.value.replace(/,/g, '.').trim()); }
    function pick(name, label, opts) {
      var btns = opts.map(function (o) { return h('button', { type: 'button', on: function () {
        v[name] = o[0];
        if (name === 'car' && !key) { var last = rows.filter(function (x) { return x.car === o[0]; }).pop(); if (last) v.fuel = last.fuel; } // same fuel as last time
        draw();
      } }, o[1]); });
      return { el: h('fieldset', {}, h('legend', {}, label), h('div', { c: 'pick' }, btns)), draw: function () { btns.forEach(function (b, i) { b.setAttribute('aria-pressed', String(v[name] === opts[i][0])); }); } };
    }
    var picks = [pick('car', 'Car', data.cars.map(function (c) { return [c.id, c.name]; })), pick('fuel', 'Fuel', FUELS.map(function (f) { return [f, f]; })), pick('full', 'Full tank?', [[true, 'Yes'], [false, 'No']])];
    function draw() {
      err.textContent = '';
      picks.forEach(function (p) { p.draw(); });
      var p = v.fuel && date.value && F.priceFor(data.prices, date.value, v.fuel), n = num();
      calc.replaceChildren(h('b', {}, p && n > 0 ? (n / (p.fils / 1000)).toFixed(2) + ' L' : '– L'),
        h('div', { c: 'sm' }, !v.fuel ? 'Choose the car and fuel' : !p ? 'No price for this date' : 'at ' + p.fils + ' fils' + (p.est ? '. Estimate: uses the ' + month(p.month) + ' price until the new one is added.' : ' (' + month(p.month) + ')')));
    }
    date.addEventListener('input', draw); amount.addEventListener('input', draw);
    function save() {
      var n = num();
      err.textContent = !(n > 0 && n < 200) ? 'Enter the amount paid in BHD.' : !v.car ? 'Choose the car.' : !v.fuel ? 'Choose the fuel.' : !date.value || date.value > today() ? 'Check the date.' : '';
      if (err.textContent) return;
      var op = { type: key ? 'edit' : 'add', refuel: { date: date.value, car: v.car, fuel: v.fuel, amount: Math.round(n * 1000) / 1000, full: v.full, note: note.value.trim() } };
      if (key) op.key = key;
      d.close(); queue(op); toast(key ? 'Changed' : 'Refuel added');
    }
    var sure = false, del = key && h('button', { c: 'btn del w', on: function () {
      if (!sure) { sure = true; del.textContent = 'Tap again to delete'; return; }
      d.close(); queue({ type: 'delete', key: key }); toast('Deleted');
    } }, 'Delete refuel');
    d.replaceChildren(h('h2', {}, key ? 'Change refuel' : 'Add refuel'), h('label', {}, 'Amount paid (BHD)', amount), picks[0].el, picks[1].el, calc,
      h('label', {}, 'Date', date), picks[2].el, h('label', {}, 'Note', note), err,
      h('button', { c: 'btn w', on: save }, key ? 'Save changes' : 'Save refuel'), h('button', { c: 'btn alt w', on: function () { d.close(); } }, 'Cancel'), del || '');
    draw(); d.showModal();
  }

  /* ---------- start ---------- */
  $('#nav').addEventListener('click', function (e) { if (e.target.dataset.v) go(e.target.dataset.v); });
  $('#add').addEventListener('click', function () { form({}); });
  $('#sync').addEventListener('click', sync);
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  render(); sync();
  /* New versions: check when the app is opened or shown again, then reload once, but never while a form is open. */
  if ('serviceWorker' in navigator) {
    var sw = navigator.serviceWorker, had = !!sw.controller, newer = false;
    var reload = function () { if (newer && !$('#dlg').open && view !== 'settings') { newer = false; location.reload(); } };
    sw.addEventListener('controllerchange', function () { if (had) { newer = true; reload(); } had = true; });
    $('#dlg').addEventListener('close', function () { setTimeout(reload, 0); });
    $('#nav').addEventListener('click', reload);
    sw.register('sw.js', { updateViaCache: 'none' }).then(function (r) {
      document.addEventListener('visibilitychange', function () { if (!document.hidden) r.update().catch(function () {}); });
    });
  }
})();
