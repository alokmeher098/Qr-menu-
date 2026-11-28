# QR Menu

QR code menu and ordering for restaurants and cafes.

Guests scan the QR code on their table, choose food and order from their phone, then watch a live cooking timer. The chef confirms each order on any phone and sets the preparation time. The owner manages the menu, prices, photos, GST bills with UPI payment, reports and customer feedback.

## Screens

| Page | Who uses it | What it does |
|---|---|---|
| `index.html` | You, in a sales demo | Guest phone, chef phone and owner admin side by side |
| `menu.html?t=5` | Guests (opened from the table QR) | Menu, cart, live order timer, call waiter, bill with UPI pay button, feedback |
| `kitchen.html` | Chef (any phone or tablet) | New orders with sound, accept with cooking time, ready, served |
| `admin.html` | Owner / manager | Tables, GST bills, menu and photos, feedback, reports, QR codes, settings |

Demo PINs: kitchen `1111`, admin `1234` (change them in Admin, Settings).

## Run it

No installation is needed. Serve the folder with any static web server, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Current status: demo (no backend)

All data is saved in the browser's local storage, so the guest, kitchen and admin screens only update each other when they are open on the same device. This is meant for showing the product to restaurant owners.

To run it in a real restaurant, the next step is a backend (planned: Supabase for the database, real-time orders and photo storage). Only `js/store.js` needs to be replaced; the pages call the data through its functions.

## Files

- `js/store.js`: all data (menu, orders, bills, feedback, settings)
- `js/ui.js`: shared helpers (money format, receipt, UPI link, QR, photo resize, sounds)
- `js/qrcode.js`: QR code generator by Kazuhiko Arase (MIT licence)
