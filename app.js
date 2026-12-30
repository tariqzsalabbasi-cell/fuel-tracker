/* Fuel Tracker – screens, and syncing with the Google Sheet. */
(function () {
  'use strict';
  var VERSION = '1.0.0', F = window.Fuel, FUELS = ['Mumtaz 95', 'Super 98'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var $ = function (s) { return document.querySelector(s); };
  function get(k, d) { try { return JSON.parse(localStorage.getItem('fuel.' + k)) || d; } catch (e) { return d; } }
  function put(k, v) { localStorage.setItem('fuel.' + k, JSON.stringify(v)); }

  var conf = get('conf', { url: '', key: '' });
  var data = get('data', { prices: [], cars: [], refuels: [], pending: [] });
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
    var list = F.keyed(data.refuels), pending = data.pending.slice();
    outbox.forEach(function (o) {
      if (o.smsId) pending = pending.filter(function (p) { return p.id !== o.smsId; });
      if (o.type === 'add') list.push(Object.assign({ waiting: true }, o.refuel));
      if (o.type === 'edit') list = list.map(function (r) { return r.key === o.key ? Object.assign({ waiting: true }, o.refuel) : r; });
      if (o.type === 'delete') list = list.filter(function (r) { return r.key !== o.key; });
    });
    return { rows: F.compute(list, data.prices), pending: pending };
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
        data = { prices: d.prices, cars: d.cars, refuels: d.refuels, pending: d.pending }; put('data', data);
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
    m.replaceChildren.apply(m, { home: home, log: log, prices: prices, settings: settings }[view](s));
  }
  function go(v) { view = v; render(); scrollTo(0, 0); }

  function home(s) {
    var out = [], ps = data.prices, p = ps[ps.length - 1], q = ps[ps.length - 2];
    if (s.pending.length) out.push(h('section', { c: 'card sms' }, h('h2', {}, s.pending.length === 1 ? 'Refuel found in your SMS' : s.pending.length + ' refuels found in your SMS'),
      s.pending.map(function (x) {
        return h('div', { c: 'item' }, h('div', { c: 'g' }, h('b', { c: 'num' }, bhd(x.amount)), h('div', { c: 'sm' }, day(x.date) + (x.time ? ', ' + x.time : '')), h('div', { c: 'sm' }, x.place)),
          h('div', { c: 'acts' }, h('button', { c: 'btn alt', on: function () { queue({ type: 'dismiss', smsId: x.id }); toast('Ignored'); } }, 'Ignore'), h('button', { c: 'btn', on: function () { fromSms(x); } }, 'Add')));
      })));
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
    return [h('section', { c: 'card' }, h('table', { c: 'num' }, h('tr', {}, h('th', {}, 'Month'), h('th', {}, 'Jayyid 91'), h('th', {}, 'Mumtaz 95'), h('th', {}, 'Super 98')),
      ps.map(function (p, i) {
        var q = ps[i - 1], cell = function (k) { return h('td', {}, String(p[k]), q && h('small', {}, diff(p[k] - q[k]))); };
        return h('tr', {}, h('td', {}, month(p.month)), cell('jayyid'), cell('mumtaz'), cell('super'));
      }).reverse())), h('p', { c: 'sm mut' }, 'Fils per litre. Your monthly task updates these in the sheet.')];
  }

  function settings() {
    var url = h('input', { type: 'url', value: conf.url, placeholder: 'https://script.google.com/…/exec', autocomplete: 'off' });
    var key = h('input', { type: 'password', value: conf.key, autocomplete: 'off' });
    var msg = h('p', { c: 'err', role: 'status' });
    var box = h('textarea', { rows: 4, placeholder: 'Paste the bank SMS here' }), smsMsg = h('p', { c: 'err', role: 'status' });
    var link = conf.url ? conf.url + '?action=sms&key=' + encodeURIComponent(conf.key) : '';
    return [h('section', { c: 'card' }, h('h2', {}, 'Your sheet'), h('label', {}, 'Web app link', url), h('label', {}, 'Key', key), msg,
      h('button', { c: 'btn w', on: function () {
        var u = url.value.trim();
        if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u) && !/^http:\/\/localhost/.test(u)) { msg.textContent = 'The link should start with https://script.google.com and end with /exec.'; return; }
        conf = { url: u, key: key.value.trim() }; put('conf', conf); msg.textContent = 'Connecting…';
        sync().then(function (ok) { if (ok) { toast('Connected'); go('home'); } else msg.textContent = 'Could not connect. Check the link and key.'; });
      } }, 'Save and connect')),
    h('section', { c: 'card' }, h('h2', {}, 'Add from an SMS'), h('p', { c: 'sm mut' }, 'Or, on Android, press and hold the SMS, tap Share, then choose Fuel.'), box, smsMsg,
      h('button', { c: 'btn alt w', on: function () { if (!read(box.value)) smsMsg.textContent = 'No petrol station payment found in this SMS.'; } }, 'Read SMS')),
    h('section', { c: 'card' }, h('h2', {}, 'Catch refuel SMS automatically'), h('p', { c: 'sm mut' }, 'A web app cannot read your SMS itself. A small automation on the phone sends only petrol station messages to your sheet.'),
      link ? h('button', { c: 'btn alt w', on: function () { navigator.clipboard.writeText(link).then(function () { toast('SMS link copied. Keep it private.'); }, function () { toast('Could not copy.'); }); } }, 'Copy SMS link') : h('p', {}, 'Connect your sheet first.'),
      h('h3', {}, 'Android (MacroDroid app)'), h('ol', { c: 'sm' }, h('li', {}, 'Trigger: SMS Received, any number, content contains ', h('code', {}, 'BAPCO')), h('li', {}, 'Action: HTTP Request, method POST, URL = the SMS link'),
        h('li', {}, 'Content body: type text/plain, text ', h('code', {}, '{sms_message}')), h('li', {}, 'Save, and allow SMS access')),
      h('h3', {}, 'iPhone (Shortcuts app)'), h('ol', { c: 'sm' }, h('li', {}, 'Automation, +, Message, message contains ', h('code', {}, 'BAPCO')), h('li', {}, 'Choose Run Immediately'),
        h('li', {}, 'Action: Get Contents of URL, URL = the SMS link, method POST'), h('li', {}, 'Request body JSON: a text field named ', h('code', {}, 'text'), ' = Shortcut Input, Content'))),
    h('p', { c: 'sm mut' }, 'Version ' + VERSION)];
  }

  /* ---------- SMS shared or pasted into the app ---------- */
  function read(text) {
    var p = F.parseSms(text, today());
    if (p) fromSms(p);
    return !!p;
  }
  function fromSms(p) {
    if (now().rows.some(function (r) { return r.date === p.date && Math.abs(r.amount - p.amount) < 0.0005; })) toast('You may already have this refuel. Check before saving.');
    form({ date: p.date, amount: p.amount, note: p.place + (p.time ? ' · ' + p.time : '') }, null, p.id);
  }

  /* ---------- add / edit ---------- */
  function form(r, key, smsId) {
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
      if (key) op.key = key; if (smsId) op.smsId = smsId;
      d.close(); if (view === 'settings') view = 'home'; queue(op); toast(key ? 'Changed' : 'Refuel added');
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
  var q = new URLSearchParams(location.search), shared = [q.get('share_title'), q.get('share_text')].filter(Boolean).join(' ');
  if (shared) {
    history.replaceState(null, '', location.pathname);
    if (!data.cars.length) toast('Connect your sheet first.'); else if (!read(shared)) toast('No petrol station payment found in this SMS.');
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
