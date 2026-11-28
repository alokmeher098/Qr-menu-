/* QR Menu — data layer (demo version, no server).
 * Everything is saved in this browser's localStorage, so the customer menu, kitchen and admin
 * pages update each other instantly when they are open on the same device (tabs or windows).
 *
 * When a backend is added later, only this file changes: every page talks to the data
 * through the DB functions below and listens for changes with DB.onChange().
 */
(function () {
  'use strict';
  var KEY = 'qrmenu-demo-v1';
  var listeners = [];

  function uid() {
    if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) {} }
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function iso(t) { return new Date(t == null ? Date.now() : t).toISOString(); }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function dayStart(t) { var d = new Date(t == null ? Date.now() : t); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // ---------------- sample restaurant ----------------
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
      return { id: uid(), category: r[0], name: r[1], description: r[2], price: r[3], veg: r[4], prep: r[5], emoji: r[6],
               bestseller: r[7], photo: '', available: true, sort: i };
    });
    var d = {
      settings: {
        name: 'Saffron Table', tagline: 'North Indian kitchen & tandoor', logo: '', color: '#b3261e', currency: '₹',
        address: '12 MG Road, Bhubaneswar 751001', phone: '+91 98765 43210', gstin: '21ABCDE1234F1Z5', fssai: '12345678901234',
        gstRate: 5, upiId: 'saffrontable@upi', upiName: 'Saffron Table', tables: 12,
        kitchenPin: '1111', adminPin: '1234', billFooter: 'Thank you! Visit again.'
      },
      items: items, orders: [], bills: [], feedback: [], calls: [], billCounter: 0, sample: true
    };
    // A little history so the admin pages are not empty on first look (marked as sample data).
    var now = Date.now(), byName = {};
    items.forEach(function (i) { byName[i.name] = i; });
    function pastOrder(table, minsAgo, lines, status) {
      var created = now - minsAgo * 6e4;
      var ls = lines.map(function (l) { var it = byName[l[0]]; return { id: it.id, name: it.name, price: it.price, qty: l[1], veg: it.veg, prep: it.prep }; });
      var sub = ls.reduce(function (s, l) { return s + l.price * l.qty; }, 0);
      var o = { id: uid(), number: 0, table: String(table), name: '', note: '', items: ls, subtotal: sub, status: status,
                prep_minutes: 15, created_at: iso(created), accepted_at: iso(created + 6e4), eta: iso(created + 16 * 6e4),
                ready_at: status === 'preparing' ? null : iso(created + 15 * 6e4), served_at: status === 'served' ? iso(created + 17 * 6e4) : null,
                bill_id: null, sample: true };
      if (status === 'preparing') { o.accepted_at = iso(now - 4 * 6e4); o.eta = iso(now + 11 * 6e4); }
      d.orders.push(o); return o;
    }
    var hist = [
      [2, 190, [['Paneer Tikka', 1], ['Dal Makhani', 1], ['Butter Naan', 3], ['Masala Chai', 2]]],
      [7, 160, [['Chicken Dum Biryani', 2], ['Sweet Lassi', 2]]],
      [4, 120, [['Butter Chicken', 1], ['Garlic Naan', 2], ['Jeera Rice', 1], ['Gulab Jamun (2 pc)', 2]]],
      [9, 75, [['Crispy Corn', 1], ['Cold Coffee', 2], ['Veg Biryani', 1]]]
    ];
    hist.forEach(function (h, i) {
      var o = pastOrder(h[0], h[1], h[2], 'served');
      var b = makeBill(d, [o], 0, 'Guest');
      b.status = 'paid'; b.method = ['UPI', 'Cash', 'Card', 'UPI'][i]; b.paid_at = iso(now - (h[1] - 40) * 6e4);
      b.created_at = iso(now - (h[1] - 35) * 6e4); b.sample = true;
    });
    // Table 5 is eating now, table 3 is waiting for food.
    pastOrder(5, 35, [['Chicken 65', 1], ['Paneer Butter Masala', 1], ['Butter Naan', 4], ['Fresh Lime Soda', 2]], 'served');
    pastOrder(3, 6, [['Hara Bhara Kebab', 1], ['Mutton Rogan Josh', 1], ['Tandoori Roti', 4]], 'preparing');
    var num = 0;
    d.orders.sort(function (a, b) { return Date.parse(a.created_at) - Date.parse(b.created_at); }).forEach(function (o) { o.number = ++num; });
    d.feedback = [
      { id: uid(), table: '2', food: 5, service: 5, comment: 'Dal makhani was excellent. Fast service!', created_at: iso(now - 140 * 6e4), sample: true },
      { id: uid(), table: '7', food: 4, service: 5, comment: 'Biryani was good, a bit less spicy would be nice.', created_at: iso(now - 100 * 6e4), sample: true },
      { id: uid(), table: '4', food: 5, service: 4, comment: '', created_at: iso(now - 60 * 6e4), sample: true }
    ];
    return d;
  }

  // ---------------- storage ----------------
  var cache = null;
  function db() {
    if (cache) return cache;
    try { cache = JSON.parse(localStorage.getItem(KEY)); } catch (e) { cache = null; }
    if (!cache || !cache.settings) { cache = seed(); save(true); }
    return cache;
  }
  function save(quiet) {
    try { localStorage.setItem(KEY, JSON.stringify(cache)); }
    catch (e) { fail('This device is out of storage space. Remove some food photos and try again.'); }
    if (!quiet) emit();
  }
  function emit() { listeners.slice().forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); }
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) { cache = null; emit(); }
  });

  // ---------------- bills ----------------
  function makeBill(d, orders, discount, customer) {
    var lines = {}, sub = 0;
    orders.forEach(function (o) {
      o.items.forEach(function (l) {
        var k = l.name + '|' + l.price;
        if (!lines[k]) lines[k] = { name: l.name, price: l.price, qty: 0 };
        lines[k].qty += l.qty; sub += l.price * l.qty;
      });
    });
    sub = r2(sub);
    var disc = Math.min(sub, Math.max(0, r2(discount)));
    var taxable = r2(sub - disc), rate = Number(d.settings.gstRate) || 0;
    var cgst = r2(taxable * rate / 200), sgst = cgst;
    var exact = taxable + cgst + sgst, total = Math.round(exact);
    d.billCounter = (d.billCounter || 0) + 1;
    var b = {
      id: uid(), number: d.billCounter, table: orders[0].table, order_ids: orders.map(function (o) { return o.id; }),
      lines: Object.keys(lines).map(function (k) { var l = lines[k]; l.amount = r2(l.price * l.qty); return l; }),
      subtotal: sub, discount: disc, taxable: taxable, gst_rate: rate, cgst: cgst, sgst: sgst, round_off: r2(total - exact), total: total,
      customer: String(customer || '').slice(0, 60), status: 'unpaid', method: '', created_at: iso(), paid_at: null
    };
    orders.forEach(function (o) { o.bill_id = b.id; });
    d.bills.push(b);
    return b;
  }

  // ---------------- public API ----------------
  var DB = {
    onChange: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    reset: function (empty) {
      cache = seed();
      if (empty) { cache.orders = []; cache.bills = []; cache.feedback = []; cache.calls = []; cache.billCounter = 0; cache.sample = false; }
      save();
    },
    clearSample: function () {
      var d = db();
      d.orders = d.orders.filter(function (o) { return !o.sample; });
      d.bills = d.bills.filter(function (b) { return !b.sample; });
      d.feedback = d.feedback.filter(function (f) { return !f.sample; });
      d.sample = false; save();
    },
    hasSample: function () { return !!db().sample; },

    // settings & PINs
    settings: function () { var s = clone(db().settings); delete s.kitchenPin; delete s.adminPin; return s; },
    saveSettings: function (f) {
      var s = db().settings;
      ['name', 'tagline', 'address', 'phone', 'gstin', 'fssai', 'upiId', 'upiName', 'billFooter', 'currency', 'color', 'logo'].forEach(function (k) {
        if (f[k] != null) s[k] = String(f[k]).slice(0, k === 'logo' ? 400000 : 160);
      });
      if (f.gstRate != null) s.gstRate = Math.max(0, Math.min(28, Number(f.gstRate) || 0));
      if (f.tables != null) s.tables = Math.max(1, Math.min(200, f.tables | 0));
      if (f.kitchenPin) s.kitchenPin = String(f.kitchenPin);
      if (f.adminPin) s.adminPin = String(f.adminPin);
      save(); return DB.settings();
    },
    checkPin: function (role, pin) {
      var s = db().settings, want = role === 'admin' ? s.adminPin : s.kitchenPin;
      if (String(pin) !== String(want) && !(role === 'kitchen' && String(pin) === String(s.adminPin))) fail('Wrong PIN.');
      return true;
    },

    // menu
    menu: function () { return clone(db().items).sort(function (a, b) { return a.sort - b.sort; }); },
    categories: function () { var c = []; DB.menu().forEach(function (i) { if (c.indexOf(i.category) < 0) c.push(i.category); }); return c; },
    saveItem: function (it) {
      var d = db(), ex = it.id && d.items.find(function (i) { return i.id === it.id; });
      var c = {
        name: String(it.name || '').trim().slice(0, 80), description: String(it.description || '').trim().slice(0, 300),
        category: String(it.category || '').trim().slice(0, 40) || 'Menu', price: Math.max(0, r2(it.price)),
        veg: !!it.veg, bestseller: !!it.bestseller, prep: Math.max(1, Math.min(120, it.prep | 0 || 10)),
        emoji: String(it.emoji || '').slice(0, 8), photo: it.photo || '', available: it.available !== false
      };
      if (!c.name) fail('Please give the dish a name.');
      if (!(Number(it.price) >= 0) || it.price === '') fail('Please enter a price.');
      if (ex) Object.assign(ex, c);
      else { ex = Object.assign({ id: uid(), sort: d.items.reduce(function (m, i) { return Math.max(m, i.sort); }, 0) + 1 }, c); d.items.push(ex); }
      save(); return clone(ex);
    },
    setAvailable: function (id, on) { var i = db().items.find(function (x) { return x.id === id; }); if (i) { i.available = !!on; save(); } },
    deleteItem: function (id) { var d = db(); d.items = d.items.filter(function (i) { return i.id !== id; }); save(); },
    moveItem: function (id, dir) {
      var list = db().items.slice().sort(function (a, b) { return a.sort - b.sort; });
      var i = list.findIndex(function (x) { return x.id === id; }), j = i + dir;
      while (list[j] && list[j].category !== list[i].category) j += dir;
      if (i < 0 || !list[j]) return;
      var t = list[i].sort; list[i].sort = list[j].sort; list[j].sort = t; save();
    },

    // orders
    placeOrder: function (table, cart, note, name) {
      var d = db();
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
      var o = { id: uid(), number: num, table: table, name: String(name || '').slice(0, 40), note: String(note || '').slice(0, 300),
                items: lines, subtotal: r2(sub), status: 'placed', prep_minutes: null, created_at: iso(), accepted_at: null, eta: null,
                ready_at: null, served_at: null, bill_id: null };
      d.orders.push(o);
      // keep storage small: drop orders older than 30 days
      var cut = Date.now() - 30 * 864e5;
      d.orders = d.orders.filter(function (x) { return Date.parse(x.created_at) > cut; });
      save(); return clone(o);
    },
    order: function (id) { return clone(db().orders.find(function (o) { return o.id === id; }) || null); },
    orders: function (sinceMs) {
      var since = sinceMs == null ? 0 : sinceMs;
      return clone(db().orders.filter(function (o) { return Date.parse(o.created_at) >= since; }));
    },
    updateOrder: function (id, action, minutes) {
      var o = db().orders.find(function (x) { return x.id === id; });
      if (!o) fail('Order not found.');
      var now = Date.now(), m = Math.max(1, Math.min(180, minutes | 0 || 5));
      if (action === 'accept') {
        if (o.status !== 'placed') fail('This order was already accepted.');
        o.status = 'preparing'; o.accepted_at = iso(now); o.prep_minutes = m; o.eta = iso(now + m * 6e4);
      } else if (action === 'extend') {
        if (o.status !== 'preparing') fail('Only orders being cooked can get more time.');
        o.eta = iso(Math.max(Date.parse(o.eta) || now, now) + m * 6e4); o.prep_minutes = (o.prep_minutes || 0) + m;
      } else if (action === 'ready') {
        if (!o.accepted_at) o.accepted_at = iso(now);
        o.status = 'ready'; o.ready_at = iso(now);
      } else if (action === 'served') {
        o.status = 'served'; o.served_at = iso(now); if (!o.ready_at) o.ready_at = o.served_at;
      } else if (action === 'reject') {
        if (o.status !== 'placed') fail('Only new orders can be rejected.');
        o.status = 'rejected';
      } else if (action === 'undo') {
        if (o.status === 'served') { o.status = 'ready'; o.served_at = null; }
        else if (o.status === 'ready') { o.status = 'preparing'; o.ready_at = null; if (!o.eta || Date.parse(o.eta) < now) o.eta = iso(now + 5 * 6e4); }
      } else fail('Unknown action.');
      save(); return clone(o);
    },

    // waiter calls
    call: function (table, type) {
      var d = db();
      var open = d.calls.find(function (c) { return c.table === String(table) && c.type === type && !c.done; });
      if (!open) d.calls.push({ id: uid(), table: String(table), type: type, created_at: iso(), done: false });
      d.calls = d.calls.filter(function (c) { return !c.done || Date.now() - Date.parse(c.created_at) < 864e5; });
      save();
    },
    calls: function () { return clone(db().calls.filter(function (c) { return !c.done; })); },
    doneCall: function (id) { var c = db().calls.find(function (x) { return x.id === id; }); if (c) { c.done = true; save(); } },

    // billing
    unbilled: function (table) {
      return clone(db().orders.filter(function (o) { return o.table === String(table) && !o.bill_id && o.status !== 'rejected'; }));
    },
    createBill: function (table, discount, customer) {
      var d = db();
      var os = d.orders.filter(function (o) { return o.table === String(table) && !o.bill_id && o.status !== 'rejected'; });
      if (!os.length) fail('Table ' + table + ' has no orders to bill.');
      var b = makeBill(d, os, discount, customer);
      d.calls.forEach(function (c) { if (c.table === String(table) && c.type === 'bill') c.done = true; });
      save(); return clone(b);
    },
    bills: function (sinceMs) { return clone(db().bills.filter(function (b) { return Date.parse(b.created_at) >= (sinceMs || 0); })); },
    bill: function (id) { return clone(db().bills.find(function (b) { return b.id === id; }) || null); },
    billForOrder: function (orderId) {
      var o = db().orders.find(function (x) { return x.id === orderId; });
      return o && o.bill_id ? DB.bill(o.bill_id) : null;
    },
    payBill: function (id, method) {
      var b = db().bills.find(function (x) { return x.id === id; }); if (!b) fail('Bill not found.');
      b.status = 'paid'; b.method = method; b.paid_at = iso(); save(); return clone(b);
    },
    cancelBill: function (id) {
      var d = db(), b = d.bills.find(function (x) { return x.id === id; }); if (!b) fail('Bill not found.');
      if (b.status === 'paid') fail('A paid bill cannot be cancelled.');
      d.orders.forEach(function (o) { if (o.bill_id === id) o.bill_id = null; });
      b.status = 'cancelled'; save();
    },

    // feedback
    addFeedback: function (table, food, service, comment, orderId) {
      var d = db();
      if (!(food >= 1 && food <= 5)) fail('Please choose a rating.');
      d.feedback.push({ id: uid(), table: String(table || ''), order_id: orderId || '', food: food | 0, service: (service | 0) || food | 0,
                        comment: String(comment || '').trim().slice(0, 500), created_at: iso() });
      save();
    },
    feedback: function () { return clone(db().feedback).sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); }); },
    hasFeedback: function (orderId) { return db().feedback.some(function (f) { return f.order_id === orderId; }); },

    dayStart: dayStart
  };
  window.DB = DB;
})();
