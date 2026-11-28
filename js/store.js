/* QR Menu — data layer used by every page.
 *
 * Two modes, chosen by js/config.js:
 *  - DEMO (config empty): everything is saved in this browser. The guest, kitchen and admin pages
 *    update each other when open on the same device. Used for sales demos.
 *  - LIVE (Supabase URL + key filled in): data lives in the restaurant's Supabase database, so guest
 *    phones, the kitchen phone and the admin screen work from anywhere. Screens refresh every few seconds.
 *
 * Reading (DB.menu(), DB.orders() …) is instant from a local copy. Changing data (DB.placeOrder() …)
 * returns a Promise. Pages call DB.init(role) once and DB.onChange(fn) to redraw.
 */
(function () {
  'use strict';
  var CFG = window.QM_CONFIG || {};
  var LIVE = !!(CFG.supabaseUrl && CFG.supabaseKey);
  var KEY = 'qrmenu-demo-v1';
  var listeners = [];
  var role = null, pin = '', offset = 0;

  function uid() {
    if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) {} }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function iso(t) { return new Date(t == null ? Date.now() : t).toISOString(); }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function dayStart(t) { var d = new Date(t == null ? Date.now() : t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function emit() { listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); }
  function promise(fn) { return new Promise(function (res) { res(fn()); }); }
  function pinStore(r, v) {
    try { if (v === undefined) return sessionStorage.getItem('qm-pin-' + r) || ''; if (v === null) sessionStorage.removeItem('qm-pin-' + r); else sessionStorage.setItem('qm-pin-' + r, v); }
    catch (e) { return ''; }
  }

  // =================================================================== DEMO DATA
  function seed() {
    var M = [
      ['Starters', 'Paneer Tikka', 'Char-grilled cottage cheese, peppers and onion in smoky tandoori masala', 280, true, 12, '🧀', true],
      ['Starters', 'Crispy Corn', 'Golden fried corn tossed with pepper, onion and green chilli', 190, true, 8, '🌽', false],
      ['Starters', 'Chicken 65', 'Spicy South Indian fried chicken with curry leaves', 260, false, 12, '🍗', true],
      ['Starters', 'Hara Bhara Kebab', 'Spinach, peas and potato patties with mint chutney', 220, true, 10, '🥬', false],
      ['Main Course', 'Butter Chicken', 'Tandoori chicken in a rich tomato, butter and cream gravy', 360, false, 18, '🍛', true],
      ['Main Course', 'Paneer Butter Masala', 'Soft paneer cubes in a creamy tomato gravy', 320, true, 15, '🍲', false],
      ['Main Course', 'Dal Makhani', 'Black lentils slow-cooked overnight with butter', 260, true, 10, '🥣', true],
      ['Main Course', 'Mutton Rogan Josh', 'Kashmiri-style slow-cooked mutton curry', 420, false, 22, '🍖', false],
      ['Breads', 'Butter Naan', 'Tandoor-baked bread brushed with butter', 60, true, 6, '🫓', false],
      ['Breads', 'Garlic Naan', 'Naan topped with garlic and coriander', 75, true, 6, '🧄', false],
      ['Breads', 'Tandoori Roti', 'Whole-wheat bread from the tandoor', 35, true, 5, '🫓', false],
      ['Rice & Biryani', 'Chicken Dum Biryani', 'Basmati and chicken sealed and slow-cooked, served with raita', 340, false, 20, '🍚', true],
      ['Rice & Biryani', 'Veg Biryani', 'Fragrant basmati with seasonal vegetables, served with raita', 280, true, 18, '🍚', false],
      ['Rice & Biryani', 'Jeera Rice', 'Basmati tempered with cumin', 160, true, 8, '🍚', false],
      ['Desserts', 'Gulab Jamun (2 pc)', 'Warm milk dumplings in cardamom syrup', 110, true, 4, '🍮', false],
      ['Desserts', 'Rasmalai (2 pc)', 'Soft cheese discs in saffron milk', 140, true, 4, '🍨', false],
      ['Beverages', 'Masala Chai', 'Ginger and cardamom tea', 50, true, 4, '☕', false],
      ['Beverages', 'Sweet Lassi', 'Chilled churned yoghurt', 90, true, 3, '🥛', false],
      ['Beverages', 'Fresh Lime Soda', 'Sweet, salted or mixed', 80, true, 3, '🍋', false],
      ['Beverages', 'Cold Coffee', 'Blended with vanilla ice cream', 140, true, 5, '🧋', true]
    ];
    var items = M.map(function (r, i) {
      return { id: uid(), category: r[0], name: r[1], description: r[2], price: r[3], veg: r[4], prep: r[5], emoji: r[6], bestseller: r[7], photo: '', available: true, sort: i };
    });
    var d = {
      settings: {
        name: 'Saffron Table', tagline: 'North Indian kitchen & tandoor', logo: '', color: '#b3261e', currency: '₹',
        address: '12 MG Road, Bhubaneswar 751001', phone: '+91 98765 43210', gstin: '21ABCDE1234F1Z5', fssai: '12345678901234',
        gstRate: 5, upiId: 'saffrontable@upi', upiName: 'Saffron Table', tables: 12, kitchenPin: '1111', adminPin: '1234', billFooter: 'Thank you! Visit again.'
      },
      items: items, orders: [], bills: [], feedback: [], calls: [], billCounter: 0, sample: true
    };
    var now = Date.now(), byName = {};
    items.forEach(function (i) { byName[i.name] = i; });
    function past(table, minsAgo, lines, status) {
      var created = now - minsAgo * 6e4;
      var ls = lines.map(function (l) { var it = byName[l[0]]; return { id: it.id, name: it.name, price: it.price, qty: l[1], veg: it.veg, prep: it.prep }; });
      var o = { id: uid(), number: 0, table: String(table), name: '', note: '', items: ls, subtotal: ls.reduce(function (s, l) { return s + l.price * l.qty; }, 0),
                status: status, prep_minutes: 15, created_at: iso(created), accepted_at: iso(created + 6e4), eta: iso(created + 16 * 6e4),
                ready_at: status === 'preparing' ? null : iso(created + 15 * 6e4), served_at: status === 'served' ? iso(created + 17 * 6e4) : null, bill_id: null, sample: true };
      if (status === 'preparing') { o.accepted_at = iso(now - 4 * 6e4); o.eta = iso(now + 11 * 6e4); }
      d.orders.push(o); return o;
    }
    [[2, 190, [['Paneer Tikka', 1], ['Dal Makhani', 1], ['Butter Naan', 3], ['Masala Chai', 2]]],
     [7, 160, [['Chicken Dum Biryani', 2], ['Sweet Lassi', 2]]],
     [4, 120, [['Butter Chicken', 1], ['Garlic Naan', 2], ['Jeera Rice', 1], ['Gulab Jamun (2 pc)', 2]]],
     [9, 75, [['Crispy Corn', 1], ['Cold Coffee', 2], ['Veg Biryani', 1]]]].forEach(function (h, i) {
      var b = makeBill(d, [past(h[0], h[1], h[2], 'served')], 0, 'Guest');
      b.status = 'paid'; b.method = ['UPI', 'Cash', 'Card', 'UPI'][i]; b.paid_at = iso(now - (h[1] - 40) * 6e4); b.created_at = iso(now - (h[1] - 35) * 6e4); b.sample = true;
    });
    past(5, 35, [['Chicken 65', 1], ['Paneer Butter Masala', 1], ['Butter Naan', 4], ['Fresh Lime Soda', 2]], 'served');
    past(3, 6, [['Hara Bhara Kebab', 1], ['Mutton Rogan Josh', 1], ['Tandoori Roti', 4]], 'preparing');
    var num = 0;
    d.orders.sort(function (a, b) { return Date.parse(a.created_at) - Date.parse(b.created_at); }).forEach(function (o) { o.number = ++num; });
    d.feedback = [
      { id: uid(), order_id: '', table: '2', food: 5, service: 5, comment: 'Dal makhani was excellent. Fast service!', created_at: iso(now - 140 * 6e4), sample: true },
      { id: uid(), order_id: '', table: '7', food: 4, service: 5, comment: 'Biryani was good, a bit less spicy would be nice.', created_at: iso(now - 100 * 6e4), sample: true },
      { id: uid(), order_id: '', table: '4', food: 5, service: 4, comment: '', created_at: iso(now - 60 * 6e4), sample: true }
    ];
    return d;
  }
  function makeBill(d, orders, discount, customer) {
    var lines = {}, keys = [], sub = 0;
    orders.forEach(function (o) {
      o.items.forEach(function (l) {
        var k = l.name + '|' + l.price;
        if (!lines[k]) { lines[k] = { name: l.name, price: l.price, qty: 0 }; keys.push(k); }
        lines[k].qty += l.qty; sub += l.price * l.qty;
      });
    });
    sub = r2(sub);
    var disc = Math.min(sub, Math.max(0, r2(discount))), taxable = r2(sub - disc), rate = Number(d.settings.gstRate) || 0;
    var half = r2(taxable * rate / 200), exact = taxable + half * 2, total = Math.round(exact);
    d.billCounter = (d.billCounter || 0) + 1;
    var b = { id: uid(), number: d.billCounter, table: orders[0].table, order_ids: orders.map(function (o) { return o.id; }),
              lines: keys.map(function (k) { var l = lines[k]; l.amount = r2(l.price * l.qty); return l; }),
              subtotal: sub, discount: disc, taxable: taxable, gst_rate: rate, cgst: half, sgst: half, round_off: r2(total - exact), total: total,
              customer: String(customer || '').trim().slice(0, 60), status: 'unpaid', method: '', created_at: iso(), paid_at: null };
    orders.forEach(function (o) { o.bill_id = b.id; });
    d.bills.push(b);
    return b;
  }

  var demoDb = null;
  function ddb() {
    if (demoDb) return demoDb;
    try { demoDb = JSON.parse(localStorage.getItem(KEY)); } catch (e) { demoDb = null; }
    if (!demoDb || !demoDb.settings) { demoDb = seed(); dsave(true); }
    return demoDb;
  }
  function dsave(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(demoDb)); }
    catch (e) { fail('This device is out of storage space. Remove some food photos and try again.'); }
    if (!quiet) emit();
  }
  if (!LIVE) window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) { demoDb = null; emit(); } });

  // =================================================================== LIVE DATA (Supabase)
  var live = { settings: null, items: [], orders: [], bills: [], feedback: [], calls: [], fb: {}, sv: 0, mv: 0 };
  var track = [], pollT = null, lastSig = '', online = true;

  function rpc(fn, args) {
    var headers = { 'Content-Type': 'application/json', apikey: CFG.supabaseKey };
    if (/^eyJ/.test(CFG.supabaseKey)) headers.Authorization = 'Bearer ' + CFG.supabaseKey;
    return fetch(CFG.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers, body: JSON.stringify(args || {}) })
      .then(function (r) {
        return r.text().then(function (t) {
          var data = null; try { data = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) fail((data && data.message) ? 'Server: ' + data.message : 'The server did not answer (' + r.status + '). Please try again.');
          if (data && data.error) fail(data.error === 'not_setup' ? 'This restaurant is not set up yet. Run supabase/setup.sql and qm_setup in Supabase.' : data.error);
          setOnline(true);
          return data;
        });
      }, function () { setOnline(false); fail('No internet connection. Please check Wi-Fi or mobile data and try again.'); });
  }
  function setOnline(v) {
    if (v === online) return;
    online = v;
    var el = document.getElementById('qm-offline');
    if (!v && !el) {
      el = document.createElement('div'); el.id = 'qm-offline';
      el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99;background:#8c1d17;color:#fff;text-align:center;padding:8px 12px;font:600 14px system-ui,sans-serif';
      el.textContent = 'No internet connection. Retrying…';
      document.body.appendChild(el);
    } else if (v && el) el.remove();
  }
  function norm(o) { if (o && o.table_no != null) o.table = o.table_no; return o; }
  function normS(s) {
    return { name: s.name, tagline: s.tagline, logo: s.logo, color: s.color, currency: s.currency, address: s.address, phone: s.phone,
             gstin: s.gstin, fssai: s.fssai, gstRate: Number(s.gst_rate), upiId: s.upi_id, upiName: s.upi_name, billFooter: s.bill_footer, tables: s.tables };
  }
  function upsert(list, rows) {
    var by = {}; list.forEach(function (x, i) { by[x.id] = i; });
    (rows || []).forEach(function (r) { norm(r); if (by[r.id] != null) list[by[r.id]] = r; else { by[r.id] = list.length; list.push(r); } });
    return list;
  }
  function changed() {
    var sig = JSON.stringify([live.settings, live.mv, live.orders, live.bills, live.feedback.length, live.feedback[0] && live.feedback[0].id, live.calls, live.fb]);
    if (sig !== lastSig) { lastSig = sig; emit(); }
  }
  function loadSettings() { return rpc('qm_public').then(function (s) { live.settings = normS(s); live.sv = s.settings_version; live.mv0 = s.menu_version; offset = Date.parse(s.now) - Date.now(); }); }
  function loadMenu() { return rpc('qm_menu').then(function (m) { live.items = m || []; }); }
  function versions(v) {
    if (v.now) offset = Date.parse(v.now) - Date.now();
    var jobs = [];
    if (v.sv !== live.sv) jobs.push(loadSettings());
    if (v.mv !== live.mv && (role === 'guest' || role === 'admin')) jobs.push(loadMenu());
    live.mv = v.mv;
    return Promise.all(jobs);
  }
  function poll(first) {
    var p;
    if (role === 'guest') {
      p = rpc('qm_guest', { p_ids: track }).then(function (d) {
        live.orders = (d.orders || []).map(norm); live.bills = (d.bills || []).map(norm);
        live.fb = {}; (d.fb || []).forEach(function (id) { live.fb[id] = 1; });
        return versions(d);
      });
    } else if (role === 'kitchen') {
      p = rpc('qm_kitchen', { p_pin: pin }).then(function (d) { live.orders = (d.orders || []).map(norm); live.calls = (d.calls || []).map(norm); return versions(d); });
    } else if (role === 'admin') {
      var since = iso(Date.now() + offset - (first ? 32 * 864e5 : 36 * 36e5));
      p = rpc('qm_admin', { p_pin: pin, p_since: since }).then(function (d) {
        upsert(live.orders, d.orders); upsert(live.bills, d.bills); upsert(live.feedback, d.feedback);
        live.feedback.sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); });
        live.calls = (d.calls || []).map(norm);
        return versions(d);
      });
    } else return Promise.resolve();
    return p.then(changed, function (e) {
      if (/PIN/.test(e.userMessage || '') && role !== 'guest') { pinStore(role, null); location.reload(); }
      if (first) throw e;
    });
  }
  function startPolling() {
    if (pollT) return;
    var ms = role === 'kitchen' ? 3000 : role === 'admin' ? 5000 : 4000;
    pollT = setInterval(function () { if (!document.hidden) poll(); }, ms);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  }

  // =================================================================== READ (instant)
  function C() { return LIVE ? live : ddb(); }
  var DB = {
    live: LIVE,
    onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    now: function () { return Date.now() + offset; },
    dayStart: dayStart,
    settings: function () { var s = clone(C().settings) || {}; delete s.kitchenPin; delete s.adminPin; return s; },
    menu: function () { return clone(C().items).sort(function (a, b) { return a.sort - b.sort || (a.name < b.name ? -1 : 1); }); },
    categories: function () { var c = []; DB.menu().forEach(function (i) { if (c.indexOf(i.category) < 0) c.push(i.category); }); return c; },
    order: function (id) { return clone(C().orders.find(function (o) { return o.id === id; }) || null); },
    orders: function (sinceMs) { return clone(C().orders.filter(function (o) { return Date.parse(o.created_at) >= (sinceMs || 0); })); },
    calls: function () { return clone(C().calls.filter(function (c) { return !c.done; })); },
    unbilled: function (table) { return clone(C().orders.filter(function (o) { return o.table === String(table) && !o.bill_id && o.status !== 'rejected'; })); },
    bills: function (sinceMs) { return clone(C().bills.filter(function (b) { return Date.parse(b.created_at) >= (sinceMs || 0) || (b.status === 'unpaid' && !sinceMs); })); },
    bill: function (id) { return clone(C().bills.find(function (b) { return b.id === id; }) || null); },
    billForOrder: function (orderId) { var o = C().orders.find(function (x) { return x.id === orderId; }); return o && o.bill_id ? DB.bill(o.bill_id) : null; },
    feedback: function () { return clone(C().feedback).sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); }); },
    hasFeedback: function (orderId) { return LIVE ? !!live.fb[orderId] || live.feedback.some(function (f) { return f.order_id === orderId; }) : ddb().feedback.some(function (f) { return f.order_id === orderId; }); },
    hasSample: function () { return !LIVE && !!ddb().sample; },

    // ------------------------------------------------------------- start-up & sign-in
    // role: 'guest' | 'kitchen' | 'admin'. Resolves when the data is loaded.
    init: function (r, opts) {
      role = r; opts = opts || {};
      if (!LIVE) { ddb(); return Promise.resolve(); }
      if (opts.track) track = opts.track.slice(0, 30);
      pin = pinStore(r);
      var first = [loadSettings()];
      if (r === 'guest' || r === 'admin') first.push(loadMenu());
      return Promise.all(first).then(function () { live.mv = live.mv0; return poll(true); }).then(function () { lastSig = ''; changed(); startPolling(); });
    },
    track: function (id) { if (LIVE && track.indexOf(id) < 0) { track.unshift(id); track = track.slice(0, 30); return poll(); } return Promise.resolve(); },
    login: function (r, p) {
      p = String(p || '').trim();
      if (!LIVE) return promise(function () {
        var s = ddb().settings;
        if (p !== String(s.adminPin) && !(r === 'kitchen' && p === String(s.kitchenPin))) fail('Wrong PIN.');
        pinStore(r, p);
      });
      return rpc('qm_check', { p_role: r, p_pin: p }).then(function () { pinStore(r, p); pin = p; });
    },
    restore: function (r) { var p = pinStore(r); return p ? DB.login(r, p).then(function () { return true; }, function () { pinStore(r, null); return false; }) : Promise.resolve(false); },
    logout: function (r) { pinStore(r, null); pin = ''; },

    // ------------------------------------------------------------- guest actions
    placeOrder: function (table, cart, note, name) {
      if (LIVE) return rpc('qm_place_order', { p_table: String(table || ''), p_items: cart.map(function (c) { return { id: c.id, qty: c.qty }; }), p_note: note || '', p_name: name || '' })
        .then(function (o) { norm(o); upsert(live.orders, [o]); if (track.indexOf(o.id) < 0) track.unshift(o.id); changed(); return clone(o); });
      return promise(function () {
        var d = ddb();
        table = String(table || '').trim().slice(0, 12);
        if (!table) fail('Please enter your table number.');
        if (!cart.length) fail('Your cart is empty.');
        var lines = [], sub = 0;
        cart.forEach(function (c) {
          var it = d.items.find(function (i) { return i.id === c.id; });
          if (!it || !it.available) fail((it ? it.name : 'A dish') + ' has just sold out. Please remove it from your cart.');
          var q = Math.max(1, Math.min(50, c.qty | 0));
          lines.push({ id: it.id, name: it.name, price: it.price, qty: q, veg: it.veg, prep: it.prep }); sub += it.price * q;
        });
        var t0 = dayStart();
        var num = d.orders.filter(function (o) { return Date.parse(o.created_at) >= t0; }).reduce(function (m, o) { return Math.max(m, o.number); }, 0) + 1;
        var o = { id: uid(), number: num, table: table, name: String(name || '').slice(0, 40), note: String(note || '').slice(0, 300), items: lines, subtotal: r2(sub),
                  status: 'placed', prep_minutes: null, created_at: iso(), accepted_at: null, eta: null, ready_at: null, served_at: null, bill_id: null };
        d.orders.push(o);
        var cut = Date.now() - 30 * 864e5;
        d.orders = d.orders.filter(function (x) { return Date.parse(x.created_at) > cut; });
        dsave(); return clone(o);
      });
    },
    call: function (table, type) {
      if (LIVE) return rpc('qm_call', { p_table: String(table), p_type: type });
      return promise(function () {
        var d = ddb();
        if (!d.calls.some(function (c) { return c.table === String(table) && c.type === type && !c.done; })) d.calls.push({ id: uid(), table: String(table), type: type, created_at: iso(), done: false });
        d.calls = d.calls.filter(function (c) { return !c.done || Date.now() - Date.parse(c.created_at) < 864e5; });
        dsave();
      });
    },
    addFeedback: function (table, food, service, comment, orderId) {
      if (LIVE) return rpc('qm_add_feedback', { p_order: orderId, p_food: food | 0, p_service: service | 0, p_comment: comment || '' }).then(function () { live.fb[orderId] = 1; changed(); });
      return promise(function () {
        if (!(food >= 1 && food <= 5)) fail('Please choose a rating.');
        ddb().feedback.push({ id: uid(), table: String(table || ''), order_id: orderId || '', food: food | 0, service: (service | 0) || food | 0, comment: String(comment || '').trim().slice(0, 500), created_at: iso() });
        dsave();
      });
    },

    // ------------------------------------------------------------- kitchen actions
    updateOrder: function (id, action, minutes) {
      if (LIVE) return rpc('qm_update_order', { p_pin: pin, p_id: id, p_action: action, p_minutes: minutes | 0 }).then(function (o) { upsert(live.orders, [o]); changed(); return clone(norm(o)); });
      return promise(function () {
        var o = ddb().orders.find(function (x) { return x.id === id; });
        if (!o) fail('Order not found.');
        var now = Date.now(), m = Math.max(1, Math.min(180, minutes | 0 || 5));
        if (action === 'accept') {
          if (o.status !== 'placed') fail('This order was already accepted.');
          o.status = 'preparing'; o.accepted_at = iso(now); o.prep_minutes = m; o.eta = iso(now + m * 6e4);
        } else if (action === 'extend') {
          if (o.status !== 'preparing') fail('Only orders being cooked can get more time.');
          o.eta = iso(Math.max(Date.parse(o.eta) || now, now) + m * 6e4); o.prep_minutes = (o.prep_minutes || 0) + m;
        } else if (action === 'ready') { if (!o.accepted_at) o.accepted_at = iso(now); o.status = 'ready'; o.ready_at = iso(now); }
        else if (action === 'served') { o.status = 'served'; o.served_at = iso(now); if (!o.ready_at) o.ready_at = o.served_at; }
        else if (action === 'reject') { if (o.status !== 'placed') fail('Only new orders can be rejected.'); o.status = 'rejected'; }
        else if (action === 'undo') {
          if (o.status === 'served') { o.status = 'ready'; o.served_at = null; }
          else if (o.status === 'ready') { o.status = 'preparing'; o.ready_at = null; if (!o.eta || Date.parse(o.eta) < now) o.eta = iso(now + 5 * 6e4); }
        } else fail('Unknown action.');
        dsave(); return clone(o);
      });
    },
    doneCall: function (id) {
      if (LIVE) return rpc('qm_done_call', { p_pin: pin, p_id: id }).then(function () { live.calls = live.calls.filter(function (c) { return c.id !== id; }); changed(); });
      return promise(function () { var c = ddb().calls.find(function (x) { return x.id === id; }); if (c) { c.done = true; dsave(); } });
    },

    // ------------------------------------------------------------- admin actions
    saveSettings: function (f) {
      if (LIVE) return rpc('qm_save_settings', { p_pin: pin, p_data: f }).then(function (s) {
        live.settings = normS(s); live.sv = s.settings_version;
        if (f.adminPin) { pin = f.adminPin; pinStore(role, pin); }
        changed(); return DB.settings();
      });
      return promise(function () {
        var s = ddb().settings;
        ['name', 'tagline', 'address', 'phone', 'gstin', 'fssai', 'upiId', 'upiName', 'billFooter', 'currency', 'color', 'logo'].forEach(function (k) { if (f[k] != null) s[k] = String(f[k]).slice(0, k === 'logo' ? 400000 : 160); });
        if (f.gstRate != null && f.gstRate !== '') s.gstRate = Math.max(0, Math.min(28, Number(f.gstRate) || 0));
        if (f.tables != null && f.tables !== '') s.tables = Math.max(1, Math.min(200, f.tables | 0));
        if (f.kitchenPin) s.kitchenPin = String(f.kitchenPin);
        if (f.adminPin) { s.adminPin = String(f.adminPin); pinStore(role, s.adminPin); }
        dsave(); return DB.settings();
      });
    },
    saveItem: function (it) {
      if (LIVE) return rpc('qm_save_item', { p_pin: pin, p_item: it }).then(function (x) { upsert(live.items, [x]); live.mv++; changed(); return clone(x); });
      return promise(function () {
        var d = ddb(), ex = it.id && d.items.find(function (i) { return i.id === it.id; });
        var c = { name: String(it.name || '').trim().slice(0, 80), description: String(it.description || '').trim().slice(0, 300), category: String(it.category || '').trim().slice(0, 40) || 'Menu',
                  price: Math.max(0, r2(it.price)), veg: !!it.veg, bestseller: !!it.bestseller, prep: Math.max(1, Math.min(120, it.prep | 0 || 10)),
                  emoji: String(it.emoji || '').slice(0, 8), photo: it.photo || '', available: it.available !== false };
        if (!c.name) fail('Please give the dish a name.');
        if (it.price === '' || it.price == null || !(Number(it.price) >= 0)) fail('Please enter a price.');
        if (ex) Object.assign(ex, c);
        else { ex = Object.assign({ id: uid(), sort: d.items.reduce(function (m, i) { return Math.max(m, i.sort); }, 0) + 1 }, c); d.items.push(ex); }
        dsave(); return clone(ex);
      });
    },
    setAvailable: function (id, on) {
      if (LIVE) return rpc('qm_set_available', { p_pin: pin, p_id: id, p_on: !!on }).then(function () { var i = live.items.find(function (x) { return x.id === id; }); if (i) i.available = !!on; live.mv++; changed(); });
      return promise(function () { var i = ddb().items.find(function (x) { return x.id === id; }); if (i) { i.available = !!on; dsave(); } });
    },
    deleteItem: function (id) {
      if (LIVE) return rpc('qm_delete_item', { p_pin: pin, p_id: id }).then(function () { live.items = live.items.filter(function (i) { return i.id !== id; }); live.mv++; changed(); });
      return promise(function () { var d = ddb(); d.items = d.items.filter(function (i) { return i.id !== id; }); dsave(); });
    },
    moveItem: function (id, dir) {
      if (LIVE) return rpc('qm_move_item', { p_pin: pin, p_id: id, p_dir: dir }).then(loadMenu).then(function () { live.mv++; changed(); });
      return promise(function () {
        var list = ddb().items.slice().sort(function (a, b) { return a.sort - b.sort; });
        var i = list.findIndex(function (x) { return x.id === id; }), j = i + dir;
        while (list[j] && list[j].category !== list[i].category) j += dir;
        if (i < 0 || !list[j]) return;
        var t = list[i].sort; list[i].sort = list[j].sort; list[j].sort = t; dsave();
      });
    },
    createBill: function (table, discount, customer) {
      if (LIVE) return rpc('qm_create_bill', { p_pin: pin, p_table: String(table), p_discount: r2(discount), p_customer: customer || '' }).then(function (b) {
        norm(b); upsert(live.bills, [b]);
        live.orders.forEach(function (o) { if (b.order_ids.indexOf(o.id) >= 0) o.bill_id = b.id; });
        live.calls = live.calls.filter(function (c) { return !(c.table === b.table && c.type === 'bill'); });
        changed(); return clone(b);
      });
      return promise(function () {
        var d = ddb();
        var os = d.orders.filter(function (o) { return o.table === String(table) && !o.bill_id && o.status !== 'rejected'; });
        if (!os.length) fail('Table ' + table + ' has no orders to bill.');
        var b = makeBill(d, os, discount, customer);
        d.calls.forEach(function (c) { if (c.table === String(table) && c.type === 'bill') c.done = true; });
        dsave(); return clone(b);
      });
    },
    payBill: function (id, method) {
      if (LIVE) return rpc('qm_pay_bill', { p_pin: pin, p_id: id, p_method: method }).then(function (b) { upsert(live.bills, [b]); changed(); return clone(norm(b)); });
      return promise(function () {
        var b = ddb().bills.find(function (x) { return x.id === id; }); if (!b) fail('Bill not found.');
        if (b.status !== 'unpaid') fail('This bill is already paid or cancelled.');
        b.status = 'paid'; b.method = method; b.paid_at = iso(); dsave(); return clone(b);
      });
    },
    cancelBill: function (id) {
      if (LIVE) return rpc('qm_cancel_bill', { p_pin: pin, p_id: id }).then(function () {
        var b = live.bills.find(function (x) { return x.id === id; }); if (b) b.status = 'cancelled';
        live.orders.forEach(function (o) { if (o.bill_id === id) o.bill_id = null; }); changed();
      });
      return promise(function () {
        var d = ddb(), b = d.bills.find(function (x) { return x.id === id; }); if (!b) fail('Bill not found.');
        if (b.status !== 'unpaid') fail('A paid bill cannot be cancelled.');
        d.orders.forEach(function (o) { if (o.bill_id === id) o.bill_id = null; });
        b.status = 'cancelled'; dsave();
      });
    },
    // demo only
    clearSample: function () {
      return promise(function () {
        if (LIVE) return;
        var d = ddb();
        d.orders = d.orders.filter(function (o) { return !o.sample; }); d.bills = d.bills.filter(function (b) { return !b.sample; });
        d.feedback = d.feedback.filter(function (f) { return !f.sample; }); d.sample = false; dsave();
      });
    },
    reset: function () { return promise(function () { if (LIVE) return; demoDb = seed(); dsave(); }); }
  };
  window.DB = DB;
})();
