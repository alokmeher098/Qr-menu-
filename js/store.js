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
  function dayKey(t) { var d = new Date(t == null ? Date.now() : t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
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
        gstRate: 5, upiId: 'saffrontable@upi', upiName: 'Saffron Table', tables: 12, kitchenPin: '1111', adminPin: '1234', managerPin: '5555', cashierPin: '7777', billFooter: 'Thank you! Visit again.'
      },
      items: items, orders: [], bills: [], feedback: [], calls: [], expenses: [], staff: [], attendance: [], stock: [], stockLog: [], billCounter: 0, sample: true
    };
    var now = Date.now(), byName = {};
    items.forEach(function (i) { byName[i.name] = i; });
    function past(table, minsAgo, lines, status) {
      var created = now - minsAgo * 6e4;
      var ls = lines.map(function (l) { var it = byName[l[0]]; return { id: it.id, name: it.name, price: it.price, qty: l[1], veg: it.veg, prep: it.prep }; });
      var o = { id: uid(), number: 0, table: String(table), name: '', note: '', items: ls, subtotal: ls.reduce(function (s, l) { return s + l.price * l.qty; }, 0),
                status: status, stock_done: true, prep_minutes: 15, created_at: iso(created), accepted_at: iso(created + 6e4), eta: iso(created + 16 * 6e4),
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
    // ---- past 2 months of paid bills, expenses, staff and attendance, so reports are not empty
    var rnd = (function () { var x = 7; return function () { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; })();
    for (var back = 62; back >= 1; back--) {
      var day0 = dayStart(now - back * 864e5), nb = 7 + Math.floor(rnd() * 9);
      for (var k = 0; k < nb; k++) {
        var t0 = day0 + (11 + rnd() * 11) * 36e5, ls = [], used = {};
        for (var j = 0, nl = 2 + Math.floor(rnd() * 3); j < nl; j++) {
          var it = items[Math.floor(Math.pow(rnd(), 1.6) * items.length)];
          if (used[it.id]) continue; used[it.id] = 1;
          ls.push({ name: it.name, price: it.price, qty: 1 + Math.floor(rnd() * 2) });
        }
        var fake = { table: String(1 + Math.floor(rnd() * 12)), items: ls };
        var pb = makeBill(d, [fake], 0, '');
        pb.order_ids = []; pb.status = 'paid'; pb.method = rnd() < 0.55 ? 'UPI' : rnd() < 0.75 ? 'Cash' : 'Card';
        pb.created_at = iso(t0); pb.paid_at = iso(t0 + 9e5); pb.sample = true;
      }
    }
    d.bills.sort(function (a, b) { return Date.parse(a.created_at) - Date.parse(b.created_at); });
    d.bills.forEach(function (b, i) { b.number = i + 1; });
    d.billCounter = d.bills.length;
    var mStart = new Date(now); mStart.setDate(1); mStart.setHours(0, 0, 0, 0);
    var prevM = new Date(mStart); prevM.setMonth(prevM.getMonth() - 1);
    function exp(dt, title, cat, amt) { d.expenses.push({ id: uid(), day: dayKey(dt), title: title, category: cat, amount: amt, created_at: iso(dt), sample: true }); }
    [prevM.getTime(), mStart.getTime()].forEach(function (m0) {
      exp(m0, 'Shop rent', 'Rent', 45000);
      exp(m0 + 4 * 864e5, 'Electricity bill', 'Utilities', 6200);
      exp(m0 + 2 * 864e5, 'Staff salary (advance)', 'Salary', 18000);
    });
    for (var e = 0; e <= 62; e++) {
      var dt = dayStart(now - e * 864e5) + 9 * 36e5;
      if (dt > now) continue;
      exp(dt, 'Sabzi mandi', 'Kitchen', 600 + Math.round(rnd() * 8) * 50);
      if (e % 3 === 0) exp(dt + 36e5, 'Sharma Dairy (milk, paneer)', 'Vendor', 1800 + Math.round(rnd() * 10) * 100);
      if (e % 9 === 4) exp(dt + 72e5, 'Gas cylinder', 'Utilities', 1100);
    }
    d.staff = [['Ravi Kumar', 'Chef', '9 AM – 6 PM'], ['Pooja Das', 'Cashier', '10 AM – 7 PM'], ['Suresh Nayak', 'Waiter', '11 AM – 10 PM'], ['Amit Sahu', 'Helper', '9 AM – 6 PM']]
      .map(function (r, i) { return { id: uid(), name: r[0], role: r[1], shift: r[2], phone: '', active: true, created_at: iso(now - 90 * 864e5 + i), sample: true }; });
    for (var a = 1; a <= 62; a++) {
      d.staff.forEach(function (st) {
        var r = rnd(), stt = r < 0.86 ? 'present' : r < 0.92 ? 'half' : r < 0.97 ? 'absent' : 'leave';
        d.attendance.push({ id: uid(), staff_id: st.id, day: dayKey(now - a * 864e5), status: stt, at: iso(now - a * 864e5), sample: true });
      });
    }
    d.staff.slice(0, 3).forEach(function (st) { d.attendance.push({ id: uid(), staff_id: st.id, day: dayKey(now), status: 'present', at: iso(now), sample: true }); });
    // ---- stock and recipes (amount per plate, in the stock item's unit)
    var SK = [['Milk (Doodh)', 'L', 3, 5, 15], ['Paneer', 'kg', 2.2, 1, 4], ['Chicken', 'kg', 6.5, 2, 10], ['Basmati rice', 'kg', 14, 5, 25], ['Maida / Atta', 'kg', 9, 3, 15],
      ['Butter', 'kg', 1.8, 0.5, 3], ['Coffee powder', 'kg', 1.4, 0.3, 2], ['Onion', 'kg', 7, 3, 10], ['Curd (Dahi)', 'kg', 1.2, 1.5, 5], ['Mutton', 'kg', 3.5, 1.5, 6]];
    var sid = {};
    d.stock = SK.map(function (r) { var x = { id: uid(), name: r[0], unit: r[1], qty: r[2], low_at: r[3], full_at: r[4], updated_at: iso(now - 36e5), sample: true }; sid[r[0]] = x.id; return x; });
    var REC = { 'Paneer Tikka': [['Paneer', 0.15], ['Onion', 0.05], ['Curd (Dahi)', 0.03]], 'Paneer Butter Masala': [['Paneer', 0.15], ['Butter', 0.03], ['Onion', 0.05]],
      'Butter Chicken': [['Chicken', 0.25], ['Butter', 0.04]], 'Chicken 65': [['Chicken', 0.2]], 'Chicken Dum Biryani': [['Chicken', 0.2], ['Basmati rice', 0.15], ['Onion', 0.05]],
      'Mutton Rogan Josh': [['Mutton', 0.25], ['Onion', 0.06]], 'Veg Biryani': [['Basmati rice', 0.15]], 'Jeera Rice': [['Basmati rice', 0.12]], 'Dal Makhani': [['Butter', 0.02]],
      'Butter Naan': [['Maida / Atta', 0.08], ['Butter', 0.01]], 'Garlic Naan': [['Maida / Atta', 0.08]], 'Tandoori Roti': [['Maida / Atta', 0.07]],
      'Masala Chai': [['Milk (Doodh)', 0.1]], 'Cold Coffee': [['Milk (Doodh)', 0.25], ['Coffee powder', 0.01]], 'Sweet Lassi': [['Curd (Dahi)', 0.2]], 'Rasmalai (2 pc)': [['Milk (Doodh)', 0.1]] };
    items.forEach(function (it) { it.recipe = (REC[it.name] || []).map(function (r) { return { s: sid[r[0]], q: r[1] }; }); });
    d.stockLog = [
      ['Chicken', 5, 'buy', 'Fresh Meat Shop', 26], ['Milk (Doodh)', 10, 'buy', 'Sharma Dairy', 25], ['Paneer', 2, 'buy', 'Sharma Dairy', 25], ['Milk (Doodh)', -1, 'use', 'Spilled', 5], ['Basmati rice', 10, 'buy', 'Wholesale market', 50]
    ].map(function (r) { var x = d.stock.find(function (k) { return k.name === r[0]; }); return { id: uid(), stock_id: x.id, change: r[1], qty_after: x.qty, kind: r[2], note: r[3], at: iso(now - r[4] * 36e5), sample: true }; });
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

  // Takes an order's ingredients from stock once, using each dish's recipe (demo mode).
  function takeStock(d, o) {
    o.stock_done = true;
    o.items.forEach(function (l) {
      var it = d.items.find(function (i) { return i.id === l.id; });
      ((it && it.recipe) || []).forEach(function (r) {
        var k = d.stock.find(function (x) { return x.id === r.s; }); if (!k) return;
        var amt = Math.round(r.q * l.qty * 1000) / 1000;
        k.qty = Math.round((k.qty - amt) * 1000) / 1000; k.updated_at = iso();
        d.stockLog.push({ id: uid(), stock_id: k.id, change: -amt, qty_after: k.qty, kind: 'sale', note: 'Order #' + o.number + ' · ' + l.qty + ' × ' + l.name, at: iso() });
      });
    });
    if (d.stockLog.length > 400) d.stockLog = d.stockLog.slice(-300);
  }
  var demoDb = null;
  function ddb() {
    if (demoDb) return demoDb;
    try { demoDb = JSON.parse(localStorage.getItem(KEY)); } catch (e) { demoDb = null; }
    if (!demoDb || !demoDb.settings) { demoDb = seed(); dsave(true); }
    ['expenses', 'staff', 'attendance', 'stock', 'stockLog'].forEach(function (k) { if (!demoDb[k]) demoDb[k] = []; });
    if (demoDb.settings.managerPin === undefined) { demoDb.settings.managerPin = '5555'; demoDb.settings.cashierPin = '7777'; }
    return demoDb;
  }
  function dsave(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(demoDb)); }
    catch (e) { fail('This device is out of storage space. Remove some food photos and try again.'); }
    if (!quiet) emit();
  }
  if (!LIVE) window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) { demoDb = null; emit(); } });

  // =================================================================== LIVE DATA (Supabase)
  var live = { settings: null, items: [], orders: [], bills: [], feedback: [], calls: [], expenses: [], staff: [], attendance: [], stock: [], stockLog: [], recipes: {}, role: '', fb: {}, sv: 0, mv: 0 };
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
             gstin: s.gstin, fssai: s.fssai, gstRate: Number(s.gst_rate), upiId: s.upi_id, upiName: s.upi_name, billFooter: s.bill_footer, tables: s.tables,
             hasManager: !!s.has_manager, hasCashier: !!s.has_cashier };
  }
  function upsert(list, rows) {
    var by = {}; list.forEach(function (x, i) { by[x.id] = i; });
    (rows || []).forEach(function (r) { norm(r); if (by[r.id] != null) list[by[r.id]] = r; else { by[r.id] = list.length; list.push(r); } });
    return list;
  }
  function changed() {
    var sig = JSON.stringify([live.settings, live.mv, live.orders, live.bills, live.feedback.length, live.feedback[0] && live.feedback[0].id, live.calls, live.fb, live.expenses, live.staff, live.attendance, live.stock, live.stockLog, live.recipes, live.role]);
    if (sig !== lastSig) { lastSig = sig; emit(); }
  }
  function loadSettings() { return rpc('qm_public').then(function (s) { live.settings = normS(s); live.sv = s.settings_version; live.mv0 = s.menu_version; offset = Date.parse(s.now) - Date.now(); }); }
  function loadMenu() { return rpc('qm_menu').then(function (m) { live.items = m || []; }); }
  function versions(v) {
    if (v.now) offset = Date.parse(v.now) - Date.now();
    var jobs = [];
    if (v.sv !== live.sv) jobs.push(loadSettings());
    if (v.mv !== live.mv && role !== 'kitchen') jobs.push(loadMenu());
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
    } else if (role === 'kitchen' || role === 'waiter') {
      p = rpc('qm_kitchen', { p_pin: pin }).then(function (d) { live.orders = (d.orders || []).map(norm); live.calls = (d.calls || []).map(norm); return versions(d); });
    } else if (role === 'admin') {
      var since = iso(Date.now() + offset - (first ? 32 * 864e5 : 36 * 36e5));
      p = rpc('qm_admin', { p_pin: pin, p_since: since }).then(function (d) {
        upsert(live.orders, d.orders); upsert(live.bills, d.bills); upsert(live.feedback, d.feedback);
        live.feedback.sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); });
        live.calls = (d.calls || []).map(norm);
        upsert(live.expenses, d.expenses); live.staff = d.staff || []; upsert(live.attendance, d.attendance);
        live.stock = d.stock || []; live.stockLog = d.stock_log || []; live.recipes = d.recipes || {};
        if (d.role && d.role !== live.role) { live.role = d.role; pinStore('who', d.role); }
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
    var ms = role === 'kitchen' || role === 'waiter' ? 3000 : role === 'admin' ? 5000 : 4000;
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
    settings: function () {
      var s = clone(C().settings) || {};
      if (!LIVE) { s.hasManager = !!s.managerPin; s.hasCashier = !!s.cashierPin; }
      delete s.kitchenPin; delete s.adminPin; delete s.managerPin; delete s.cashierPin; return s;
    },
    // who signed in on the admin page: 'owner' | 'manager' | 'cashier'
    who: function () { return (LIVE && live.role) || pinStore('who') || 'owner'; },
    can: function (what) { var w = DB.who(); return what === 'billing' ? true : what === 'manage' ? w !== 'cashier' : w === 'owner'; },
    menu: function () {
      var list = clone(C().items);
      if (LIVE) list.forEach(function (i) { i.recipe = live.recipes[i.id] || []; });
      return list.sort(function (a, b) { return a.sort - b.sort || (a.name < b.name ? -1 : 1); }); },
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
    dayKey: dayKey,
    // days are 'YYYY-MM-DD' strings, both ends included
    expenses: function (from, to) { return clone(C().expenses.filter(function (e) { return e.day >= from && e.day <= to; })).sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : Date.parse(a.created_at) - Date.parse(b.created_at); }); },
    stock: function () { return clone(C().stock).sort(function (a, b) { return a.name.localeCompare(b.name); }); },
    stockLog: function () { return clone(C().stockLog).sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at); }).slice(0, 80); },
    staff: function (all) { return clone(C().staff.filter(function (x) { return all || x.active; })); },
    attendance: function (from, to) { return clone(C().attendance.filter(function (a) { return a.day >= from && a.day <= (to || from); })); },
    // Bills, expenses and attendance for any period (also older months), for reports.
    range: function (from, to) {
      if (LIVE) return rpc('qm_range', { p_pin: pin, p_from: from, p_to: to }).then(function (d) {
        return { bills: (d.bills || []).map(norm), expenses: d.expenses || [], attendance: d.attendance || [], staff: d.staff || [] };
      });
      return promise(function () {
        var d = ddb();
        return clone({ bills: d.bills.filter(function (b) { var k = dayKey(Date.parse(b.created_at)); return k >= from && k <= to; }),
          expenses: DB.expenses(from, to), attendance: DB.attendance(from, to), staff: d.staff });
      });
    },

    // ------------------------------------------------------------- start-up & sign-in
    // role: 'guest' | 'kitchen' | 'waiter' | 'admin' (the waiter signs in with the kitchen PIN). Resolves when the data is loaded.
    init: function (r, opts) {
      role = r; opts = opts || {};
      if (!LIVE) { ddb(); return Promise.resolve(); }
      if (opts.track) track = opts.track.slice(0, 30);
      pin = pinStore(r);
      var first = [loadSettings()];
      if (r !== 'kitchen') first.push(loadMenu());
      return Promise.all(first).then(function () { live.mv = live.mv0; return poll(true); }).then(function () { lastSig = ''; changed(); startPolling(); });
    },
    track: function (id) { if (LIVE && track.indexOf(id) < 0) { track.unshift(id); track = track.slice(0, 30); return poll(); } return Promise.resolve(); },
    login: function (r, p) {
      p = String(p || '').trim();
      if (!LIVE) return promise(function () {
        var s = ddb().settings;
        var w = p === String(s.adminPin) ? 'owner' : s.managerPin && p === String(s.managerPin) ? 'manager' : s.cashierPin && p === String(s.cashierPin) ? 'cashier' : p === String(s.kitchenPin) ? 'kitchen' : '';
        if (!w) fail('Wrong PIN.');
        if (r === 'admin' && w === 'kitchen') fail('This is the kitchen PIN. Use it on the kitchen or waiter page.');
        pinStore(r, p); if (r === 'admin') pinStore('who', w);
      });
      return rpc('qm_check', { p_role: r === 'admin' ? 'admin' : 'kitchen', p_pin: p }).then(function (x) { pinStore(r, p); pin = p; if (r === 'admin') { live.role = x.role; pinStore('who', x.role); } });
    },
    restore: function (r) { var p = pinStore(r); return p ? DB.login(r, p).then(function () { return true; }, function () { pinStore(r, null); return false; }) : Promise.resolve(false); },
    logout: function (r) { pinStore(r, null); if (r === 'admin') pinStore('who', null); pin = ''; },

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
                  status: 'placed', stock_done: false, prep_minutes: null, created_at: iso(), accepted_at: null, eta: null, ready_at: null, served_at: null, bill_id: null };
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
        if (!o.stock_done && ['preparing', 'ready', 'served'].indexOf(o.status) >= 0) takeStock(ddb(), o);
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
        var K = ['adminPin', 'managerPin', 'cashierPin', 'kitchenPin'], fin = K.map(function (k) { var v = f[k] ? String(f[k]) : ''; return v === 'off' ? '' : v || String(s[k] || ''); });
        fin.forEach(function (v, i) { if (v && fin.indexOf(v) !== i) fail('Every login needs a different PIN.'); });
        if (f.kitchenPin) s.kitchenPin = String(f.kitchenPin);
        if (f.managerPin) s.managerPin = f.managerPin === 'off' ? '' : String(f.managerPin);
        if (f.cashierPin) s.cashierPin = f.cashierPin === 'off' ? '' : String(f.cashierPin);
        if (f.adminPin) { s.adminPin = String(f.adminPin); pinStore(role, s.adminPin); }
        dsave(); return DB.settings();
      });
    },
    saveItem: function (it) {
      if (LIVE) return rpc('qm_save_item', { p_pin: pin, p_item: it }).then(function (x) { live.recipes[x.id] = x.recipe || []; delete x.recipe; upsert(live.items, [x]); live.mv++; changed(); return clone(x); });
      return promise(function () {
        var d = ddb(), ex = it.id && d.items.find(function (i) { return i.id === it.id; });
        var c = { name: String(it.name || '').trim().slice(0, 80), description: String(it.description || '').trim().slice(0, 300), category: String(it.category || '').trim().slice(0, 40) || 'Menu',
                  price: Math.max(0, r2(it.price)), veg: !!it.veg, bestseller: !!it.bestseller, prep: Math.max(1, Math.min(120, it.prep | 0 || 10)),
                  emoji: String(it.emoji || '').slice(0, 8), photo: it.photo || '', available: it.available !== false };
        if (it.recipe) c.recipe = it.recipe.filter(function (r) { return r.q > 0 && d.stock.some(function (k) { return k.id === r.s; }); }).slice(0, 20).map(function (r) { return { s: r.s, q: Math.round(r.q * 1000) / 1000 }; });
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
    // ------------------------------------------------------------- expenses, staff, attendance (admin)
    saveExpense: function (x) {
      if (LIVE) return rpc('qm_save_expense', { p_pin: pin, p_data: x }).then(function (e) { upsert(live.expenses, [e]); changed(); return clone(e); });
      return promise(function () {
        var d = ddb(), title = String(x.title || '').trim().slice(0, 80), amt = Number(x.amount);
        if (!title) fail('Please write what the money was spent on.');
        if (x.amount === '' || x.amount == null || !(amt >= 0)) fail('Please enter the amount.');
        var c = { title: title, amount: r2(amt), category: String(x.category || '').trim().slice(0, 30) || 'Other', day: /^\d{4}-\d\d-\d\d$/.test(x.day) ? x.day : dayKey() };
        var ex = x.id && d.expenses.find(function (e) { return e.id === x.id; });
        if (ex) Object.assign(ex, c); else { ex = Object.assign({ id: uid(), created_at: iso() }, c); d.expenses.push(ex); }
        dsave(); return clone(ex);
      });
    },
    deleteExpense: function (id) {
      if (LIVE) return rpc('qm_delete_expense', { p_pin: pin, p_id: id }).then(function () { live.expenses = live.expenses.filter(function (e) { return e.id !== id; }); changed(); });
      return promise(function () { var d = ddb(); d.expenses = d.expenses.filter(function (e) { return e.id !== id; }); dsave(); });
    },
    saveStaff: function (x) {
      if (LIVE) return rpc('qm_save_staff', { p_pin: pin, p_data: x }).then(function (st) { upsert(live.staff, [st]); changed(); return clone(st); });
      return promise(function () {
        var d = ddb(), name = String(x.name || '').trim().slice(0, 60);
        if (!name) fail('Please enter the name.');
        var c = { name: name, role: String(x.role || '').trim().slice(0, 30), shift: String(x.shift || '').trim().slice(0, 30), phone: String(x.phone || '').trim().slice(0, 20), active: x.active !== false };
        var ex = x.id && d.staff.find(function (s) { return s.id === x.id; });
        if (ex) Object.assign(ex, c); else { ex = Object.assign({ id: uid(), created_at: iso() }, c); d.staff.push(ex); }
        dsave(); return clone(ex);
      });
    },
    // status: 'present' | 'half' | 'absent' | 'leave' | '' (remove)
    markAttendance: function (staffId, day, status) {
      if (LIVE) return rpc('qm_mark_attendance', { p_pin: pin, p_staff: staffId, p_day: day, p_status: status || '' }).then(function (a) {
        live.attendance = live.attendance.filter(function (x) { return !(x.staff_id === staffId && x.day === day); });
        if (a && a.id) live.attendance.push(a);
        changed();
      });
      return promise(function () {
        var d = ddb();
        if (day > dayKey(Date.now() + 864e5)) fail('Attendance cannot be marked for a future day.');
        d.attendance = d.attendance.filter(function (x) { return !(x.staff_id === staffId && x.day === day); });
        if (status) d.attendance.push({ id: uid(), staff_id: staffId, day: day, status: status, at: iso() });
        dsave();
      });
    },
    // ------------------------------------------------------------- stock (owner or manager)
    saveStock: function (x) {
      if (LIVE) return rpc('qm_save_stock', { p_pin: pin, p_data: x }).then(function (k) { upsert(live.stock, [k]); changed(); return clone(k); });
      return promise(function () {
        var d = ddb(), name = String(x.name || '').trim().slice(0, 60);
        if (!name) fail('Please enter the name.');
        var c = { name: name, unit: String(x.unit || '').trim().slice(0, 10) || 'pcs', low_at: Math.max(0, Number(x.low_at) || 0) };
        var ex = x.id && d.stock.find(function (k) { return k.id === x.id; });
        if (ex) Object.assign(ex, c);
        else {
          var q = Number(x.qty) || 0;
          ex = Object.assign({ id: uid(), qty: q, full_at: Math.max(0, q), updated_at: iso() }, c); d.stock.push(ex);
          if (q) d.stockLog.push({ id: uid(), stock_id: ex.id, change: q, qty_after: q, kind: 'new', note: 'Opening stock', at: iso() });
        }
        dsave(); return clone(ex);
      });
    },
    // kind: 'buy' (add) | 'use' (used or wasted) | 'count' (set to the counted amount)
    moveStock: function (id, kind, amount, note) {
      if (LIVE) return rpc('qm_stock_move', { p_pin: pin, p_id: id, p_kind: kind, p_amount: Number(amount) || 0, p_note: note || '' }).then(function (k) { upsert(live.stock, [k]); return poll(); }).then(function () { changed(); });
      return promise(function () {
        var d = ddb(), k = d.stock.find(function (x) { return x.id === id; }), a = Math.round((Number(amount) || 0) * 1000) / 1000;
        if (!k) fail('Stock item not found.');
        if (!(a >= 0)) fail('Please check the amount.');
        var ch = kind === 'buy' ? a : kind === 'use' ? -a : a - k.qty;
        k.qty = Math.round((k.qty + ch) * 1000) / 1000; k.updated_at = iso();
        if (kind === 'buy') k.full_at = Math.max(k.full_at, k.qty); else if (kind === 'count') k.full_at = Math.max(k.qty, k.full_at);
        d.stockLog.push({ id: uid(), stock_id: id, change: ch, qty_after: k.qty, kind: kind, note: String(note || '').trim().slice(0, 120), at: iso() });
        dsave(); return clone(k);
      });
    },
    deleteStock: function (id) {
      if (LIVE) return rpc('qm_delete_stock', { p_pin: pin, p_id: id }).then(function () { live.stock = live.stock.filter(function (k) { return k.id !== id; }); changed(); });
      return promise(function () { var d = ddb(); d.stock = d.stock.filter(function (k) { return k.id !== id; }); dsave(); });
    },
    // demo only
    clearSample: function () {
      return promise(function () {
        if (LIVE) return;
        var d = ddb();
        d.orders = d.orders.filter(function (o) { return !o.sample; }); d.bills = d.bills.filter(function (b) { return !b.sample; });
        d.feedback = d.feedback.filter(function (f) { return !f.sample; });
        ['expenses', 'staff', 'attendance', 'stockLog'].forEach(function (k) { d[k] = d[k].filter(function (x) { return !x.sample; }); });
        d.billCounter = d.bills.reduce(function (m, b) { return Math.max(m, b.number); }, 0);
        d.sample = false; dsave();
      });
    },
    reset: function () { return promise(function () { if (LIVE) return; demoDb = seed(); dsave(); }); }
  };
  window.DB = DB;
})();
