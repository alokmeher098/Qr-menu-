# QR Menu

QR code menu and ordering for restaurants and cafes.

Guests scan the QR code on their table, choose food and order from their phone, then watch a live cooking timer. The chef confirms each order on any phone and sets the preparation time. Waiters can take orders on their phone too. The owner sees a dashboard (sales, expenses, profit), and manages the menu, prices, photos, GST bills with UPI payment, stock (which goes down by itself from each dish's recipe), expenses, staff attendance, monthly reports with Excel download, and customer feedback. Owner, manager, cashier and kitchen each have their own PIN and see only their part.

## Screens

| Page | Who uses it | What it does |
|---|---|---|
| `index.html` | You, in a sales demo | Guest phone, waiter phone, chef phone and owner admin side by side |
| `menu.html?t=5` | Guests (opened from the table QR) | Menu, cart, live order timer, call waiter, bill with UPI pay button, feedback |
| `kitchen.html` | Chef (any phone or tablet) | New orders with sound, accept with cooking time, ready, served |
| `waiter.html` | Waiters (own phone, kitchen PIN) | Pick a table, add dishes, send to kitchen; food-ready alerts, mark served, table calls |
| `admin.html` | Owner, manager, cashier | Dashboard (sales, expenses, profit), tables, GST bills, menu and photos, stock and recipes, expenses, staff attendance, monthly report with Excel download, feedback, QR codes, settings |

Demo PINs (change them in Admin, Settings):

| Login | PIN | Can use |
|---|---|---|
| Owner | `1234` | Everything |
| Manager | `5555` | Tables, bills, menu sold-out switch, stock, staff, expenses, feedback, QR codes |
| Cashier | `7777` | Tables and bills (cannot cancel a bill) |
| Kitchen & waiters | `1111` | Kitchen page and waiter page |

## Run it

No installation is needed. Serve the folder with any static web server, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Two modes

**Demo mode** (default, `js/config.js` left empty): all data is saved in the browser, with a sample restaurant and sample orders. The guest, kitchen and admin screens update each other when open on the same device. Use it for sales demos.

**Live mode** (a restaurant's Supabase URL and key in `js/config.js`): guest phones, the kitchen phone and the admin screen connect through the restaurant's own free Supabase project, from anywhere. Screens refresh every 3 to 5 seconds.

To set up a real restaurant, follow **[SETUP.md](SETUP.md)** step by step.

## Files

- `supabase/setup.sql`: database tables and secure functions (paste into Supabase SQL Editor)
- `js/config.js`: the restaurant's Supabase URL and publishable key (empty = demo mode)
- `js/store.js`: all data access for both modes
- `js/ui.js`: shared helpers (money format, receipt, UPI link, QR, photo resize, sounds)
- `js/qrcode.js`: QR code generator by Kazuhiko Arase (MIT licence)

## Security

- Every database table is locked (Row Level Security, no direct access). The website can only call the `qm_*` functions in `supabase/setup.sql`.
- Guests do not log in. They can read the menu, place orders (prices always come from the database), see only their own orders by their secret order id, call a waiter and leave feedback.
- Staff actions need a PIN, stored only as a bcrypt hash. The database checks each login's permission on every action, so a cashier PIN cannot read expenses or cancel bills even outside the website. 10 wrong PINs in 15 minutes pause PIN sign-in for 15 minutes.
- Only the publishable (anon) key goes in `js/config.js`, never the secret key.
