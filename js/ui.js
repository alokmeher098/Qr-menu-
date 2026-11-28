/* Shared helpers for all pages. */
(function () {
  'use strict';
  var UI = {};
  UI.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  UI.money = function (n, cur) {
    n = Number(n) || 0;
    var s = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (n < 0 ? '−' : '') + (cur == null ? '₹' : cur) + s;
  };
  UI.time = function (iso) { return iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; };
  UI.dateTime = function (iso) {
    return iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  };
  UI.ago = function (iso) {
    var m = Math.max(0, Math.floor(((window.DB ? DB.now() : Date.now()) - Date.parse(iso)) / 6e4));
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago';
  };
  UI.param = function (k) { return new URLSearchParams(location.search).get(k) || ''; };
  UI.toast = function (msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  };
  UI.local = function (k, v) {
    try {
      if (v === undefined) { var x = localStorage.getItem(k); return x == null ? null : JSON.parse(x); }
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  };
  UI.session = function (k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { return null; }
  };
  // QR code as inline SVG (uses js/qrcode.js)
  UI.qrSvg = function (text) {
    var q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  };
  // UPI payment link understood by GPay, PhonePe, Paytm, BHIM etc.
  UI.upiLink = function (s, amount, note) {
    if (!s.upiId) return '';
    return 'upi://pay?pa=' + encodeURIComponent(s.upiId) + '&pn=' + encodeURIComponent(s.upiName || s.name) +
      '&am=' + Number(amount).toFixed(2) + '&cu=INR&tn=' + encodeURIComponent(note || 'Bill');
  };
  // Resize a photo the owner picks so it stays small (stored in the browser for this demo).
  UI.readImage = function (file, max, type) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\//.test(file.type)) return rej(new Error('Please choose a photo (JPG or PNG).'));
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error('Could not read that photo.')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { rej(new Error('Could not open that photo.')); };
        img.onload = function () {
          var k = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL(type || 'image/jpeg', 0.8));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  };
  // Sounds (browsers allow sound only after the first tap on the page)
  var ctx = null;
  UI.unlockAudio = function () {
    try { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
  };
  UI.beep = function (times, freq) {
    if (!ctx) return;
    for (var i = 0; i < (times || 1); i++) {
      var t0 = ctx.currentTime + i * 0.28, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = freq || 880;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + 0.25);
    }
  };
  // Apply the restaurant's brand colour
  UI.brand = function (s) {
    if (s && /^#[0-9a-f]{6}$/i.test(s.color)) document.documentElement.style.setProperty('--brand', s.color);
  };
  // Printable 80 mm receipt (thermal printer size); also used on screen.
  UI.receipt = function (b, s) {
    var m = function (n) { return UI.money(n, s.currency); }, e = UI.esc;
    var upi = b.status !== 'paid' && b.status !== 'cancelled' ? UI.upiLink(s, b.total, 'Bill ' + b.number) : '';
    return '<div class="receipt">' +
      (s.logo ? '<img class="r-logo" src="' + e(s.logo) + '" alt="">' : '') +
      '<div class="r-name">' + e(s.name) + '</div>' +
      '<div class="r-small">' + e(s.address) + (s.phone ? '<br>Ph: ' + e(s.phone) : '') + (s.gstin ? '<br>GSTIN: ' + e(s.gstin) : '') + (s.fssai ? '<br>FSSAI: ' + e(s.fssai) : '') + '</div>' +
      '<div class="r-title">' + (b.status === 'cancelled' ? 'CANCELLED BILL' : 'TAX INVOICE') + '</div>' +
      '<div class="r-row r-small"><span>Bill No: ' + b.number + '</span><span>Table: ' + e(b.table) + '</span></div>' +
      '<div class="r-row r-small"><span>' + UI.dateTime(b.created_at) + '</span><span>' + (b.customer ? e(b.customer) : '') + '</span></div>' +
      '<table class="r-items"><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amt</th></tr></thead><tbody>' +
      b.lines.map(function (l) { return '<tr><td>' + e(l.name) + '</td><td>' + l.qty + '</td><td>' + l.price + '</td><td>' + l.amount.toFixed(2) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<div class="r-row"><span>Sub total</span><span>' + m(b.subtotal) + '</span></div>' +
      (b.discount ? '<div class="r-row"><span>Discount</span><span>−' + m(b.discount) + '</span></div>' : '') +
      (b.gst_rate ? '<div class="r-row"><span>CGST @ ' + b.gst_rate / 2 + '%</span><span>' + m(b.cgst) + '</span></div><div class="r-row"><span>SGST @ ' + b.gst_rate / 2 + '%</span><span>' + m(b.sgst) + '</span></div>' : '') +
      (b.round_off ? '<div class="r-row"><span>Round off</span><span>' + (b.round_off > 0 ? '+' : '') + b.round_off.toFixed(2) + '</span></div>' : '') +
      '<div class="r-row r-total"><span>TOTAL</span><span>' + m(b.total) + '</span></div>' +
      (b.status === 'paid' ? '<div class="r-paid">PAID · ' + e(b.method) + '</div>' : '') +
      (upi ? '<div class="r-upi">' + UI.qrSvg(upi) + '<div class="r-small">Scan with any UPI app to pay ' + m(b.total) + '<br>' + e(s.upiId) + '</div></div>' : '') +
      '<div class="r-small r-foot">' + e(s.billFooter || '') + '</div></div>';
  };
  // Plain-text bill for WhatsApp (bold with *stars*).
  UI.billText = function (b, s) {
    var m = function (n) { return UI.money(n, s.currency); }, L = [];
    L.push('*' + s.name + '*');
    if (s.gstin) L.push('GSTIN: ' + s.gstin);
    L.push('Bill No: ' + b.number + ' | Table: ' + b.table, UI.dateTime(b.created_at), '');
    b.lines.forEach(function (l) { L.push(l.qty + ' x ' + l.name + ' = ' + m(l.amount)); });
    L.push('', 'Sub total: ' + m(b.subtotal));
    if (b.discount) L.push('Discount: -' + m(b.discount));
    if (b.gst_rate) L.push('CGST @ ' + b.gst_rate / 2 + '%: ' + m(b.cgst), 'SGST @ ' + b.gst_rate / 2 + '%: ' + m(b.sgst));
    if (b.round_off) L.push('Round off: ' + b.round_off.toFixed(2));
    L.push('*TOTAL: ' + m(b.total) + '*');
    if (b.status === 'paid') L.push('PAID by ' + b.method);
    else if (b.status === 'cancelled') L.push('CANCELLED');
    else if (s.upiId) L.push('', 'Pay by UPI: ' + s.upiId);
    if (s.billFooter) L.push('', s.billFooter);
    return L.join('\n');
  };
  // WhatsApp link. phone: 10-digit Indian number or with country code; empty = choose contact in WhatsApp.
  UI.waLink = function (phone, text) {
    var d = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 10) d = '91' + d;
    return 'https://wa.me/' + d + '?text=' + encodeURIComponent(text);
  };
  UI.receiptCss =
    '.receipt{width:302px;max-width:100%;margin:0 auto;background:#fff;color:#000;font:13px/1.35 ui-monospace,Menlo,Consolas,monospace;padding:16px 14px;border:1px dashed #bbb}' +
    '.receipt .r-logo{display:block;max-width:90px;max-height:70px;margin:0 auto 6px}' +
    '.receipt .r-name{text-align:center;font-weight:800;font-size:17px}' +
    '.receipt .r-small{font-size:11px;text-align:center}' +
    '.receipt .r-title{text-align:center;font-weight:700;margin:10px 0 6px;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:4px 0}' +
    '.receipt .r-row{display:flex;justify-content:space-between;gap:8px;text-align:left;padding:1px 0}' +
    '.receipt .r-row.r-small{font-size:11px}' +
    '.receipt table{width:100%;border-collapse:collapse;margin:6px 0;border-top:1px dashed #000;border-bottom:1px dashed #000}' +
    '.receipt th,.receipt td{font-size:12px;padding:3px 0;text-align:right;font-weight:400}' +
    '.receipt th:first-child,.receipt td:first-child{text-align:left;width:50%}' +
    '.receipt th{font-weight:700;border-bottom:1px dashed #000}' +
    '.receipt .r-total{font-weight:800;font-size:16px;border-top:1px dashed #000;margin-top:4px;padding-top:5px}' +
    '.receipt .r-paid{text-align:center;font-weight:800;margin-top:8px;border:2px solid #000;padding:4px}' +
    '.receipt .r-upi{text-align:center;margin-top:10px}' +
    '.receipt .r-upi svg{width:150px;height:150px}' +
    '.receipt .r-foot{margin-top:10px}';
  window.UI = UI;
})();
