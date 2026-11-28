# Setting up QR Menu for a new restaurant

Time needed: about 1 hour, plus the time to type in the menu.
Cost to the restaurant: ₹0 (free Supabase and Netlify plans). A web address of their own (domain) is optional.

Do this **with the owner sitting next to you**, because the accounts are created with **their email** and they receive the verification codes. The restaurant owns its accounts and data; you are added as a helper.

---

## Before you go: collect these

- [ ] Restaurant name, logo (photo or file), address, phone
- [ ] An email address the owner uses (for the accounts)
- [ ] GSTIN, FSSAI number, GST rate (usually 5%)
- [ ] UPI ID for payments (e.g. `name@okicici`), check it in their UPI app
- [ ] Number of tables
- [ ] Menu: dish names, prices, categories, veg / non-veg, cooking time. Take dish photos with your phone
- [ ] PINs, 4 to 8 digits, all different: **owner**, **kitchen** (also used by waiters), and if they want, **manager** and **cashier**

---

## Step 1: Create the database (Supabase)

1. Go to **https://supabase.com** and click **Start your project**. Sign up with the **owner's email**.
2. Click **New project**.
   - **Name:** the restaurant name, e.g. `spice-garden`
   - **Database password:** click *Generate a password* and save it in the owner's notes (you will not need it day to day)
   - **Region:** **South Asia (Mumbai)** for India
   - Click **Create new project** and wait 1–2 minutes.
3. In the left menu click **SQL Editor**, then **New query**.
4. Open the file **`supabase/setup.sql`** from this project, copy **everything**, paste it into the editor and click **Run**. You should see *Success. No rows returned*.
5. Clear the editor, paste this line, **change the name and the two PINs**, and click **Run**:

   ```sql
   select public.qm_setup('Spice Garden', '4821', '9637');
   ```

   The first PIN is for the kitchen, the second is for the owner. You should see *Done. Open admin.html…*
6. Get the two connection values. Click **Connect** at the top of the project page, or go to **Project Settings → API Keys** and **Project Settings → Data API**:
   - **Project URL**, which looks like `https://abcdefghijklmnop.supabase.co`
   - **Publishable key**, which starts with `sb_publishable_` (older projects call it the **anon public** key, starting with `eyJ`)

   ⚠️ Never use the **secret** or **service_role** key. It must not go on a website.

7. Invite yourself so you can help later: **Organization settings (top left) → Team → Invite**, using your own email, role **Developer**.

## Step 2: Put the restaurant's settings into the website files

1. Download this project: on GitHub, click **Code → Download ZIP**, then unzip it.
2. Open **`js/config.js`** in Notepad and fill in the two values from Step 1:

   ```js
   window.QM_CONFIG = {
     supabaseUrl: 'https://abcdefghijklmnop.supabase.co',
     supabaseKey: 'sb_publishable_xxxxxxxxxxxxxxxxxxxx'
   };
   ```

3. Save the file. Keep this folder; it is now this restaurant's own copy.

## Step 3: Put the website online (Netlify)

1. Go to **https://app.netlify.com/signup** and sign up with the **owner's email**.
2. Go to **https://app.netlify.com/drop** and **drag the whole project folder** onto the page.
3. After a few seconds Netlify shows a web address like `https://silly-name-123.netlify.app`.
4. Rename it: **Site configuration → Change site name**, e.g. `spice-garden-menu` → `https://spice-garden-menu.netlify.app`.
5. Optional: if the owner buys a domain (e.g. `menu.spicegarden.in`, about ₹800 a year), connect it under **Domain management**.
6. Invite yourself: **Team settings → Members → Invite**.

Later, to update the website (for example a new version of this app), drag the folder onto **Deploys** again in that site.

## Step 4: Fill in the restaurant (on the website)

Open `https://<their-site>/admin.html` and sign in with the **owner PIN**.

1. **Settings:** logo, brand colour, tagline, address, phone, GSTIN, FSSAI, GST %, UPI ID, bill message. Under **Logins (PINs)** set a manager and cashier PIN if they need them. Click **Save settings**.
2. **Menu:** click **+ Add dish** for every dish: name, price, category, cooking time, veg, photo, description. Use the ↑ ↓ buttons to change the order.
3. **Stock (optional):** add the main items (milk, paneer, rice, chicken…) with the amount in stock and a "warn me below" level. Then in **Menu → ✏️ → Uses from stock**, set how much each plate uses. Stock goes down by itself when the kitchen accepts an order.
4. **Staff:** add each person for attendance.
5. **QR codes:** set the number of tables, click **Update**, then **🖨 Print all**.

## Step 5: Test before the guests come

Use three devices: your phone (guest), the chef's phone, and the owner's phone or laptop.

- [ ] Scan a table QR with your phone, so the menu opens with the right name and photos
- [ ] Place an order, which beeps on the kitchen page (`/kitchen.html`, kitchen PIN)
- [ ] Waiter page (`/waiter.html`, kitchen PIN): pick a table, add a dish, **Send to kitchen**
- [ ] Kitchen: choose minutes and tap **Accept**, so the countdown starts on your phone
- [ ] Kitchen: **Food ready** → **Served**, which shows on your phone
- [ ] Your phone: **Call waiter → Ask for the bill**
- [ ] Admin: **Tables → your table → Generate bill**, so the bill with the UPI button appears on your phone
- [ ] Pay ₹1 by UPI to check the UPI ID is right, then mark the bill **Paid**
- [ ] Give a star rating, which shows in **Admin → Feedback**
- [ ] Admin: **Bills** → cancel the test bill if needed

## Step 6: Set up the restaurant

- **Tables:** laminate the QR cards or put them in acrylic stands.
- **Kitchen:** an Android phone or tablet. Open the kitchen page in Chrome → menu ⋮ → **Add to Home screen**. Sign in, turn the sound on, keep it charging, and set the screen timeout to the longest setting.
- **Counter / owner:** the admin page on a phone or laptop, also added to the home screen.
- **Internet:** the restaurant needs Wi-Fi or mobile data for the kitchen and admin devices.

## Step 7: Train the staff (30 minutes)

- **Chef:** New order beeps → tap minutes → **Accept**. When cooked → **Food ready**. Use **+5 min** if it takes longer. **Reject** only if a dish has run out (the guest is told to ask a waiter).
- **Waiters:** **Ready** tab → serve → **Served to table**. Purple boxes at the top are waiter / water / bill requests, so tap **Done** after helping.
- **Waiters:** open `/waiter.html` on their phone (kitchen PIN), add it to the home screen. Tap the table number → add dishes → **Review** → **Send to kitchen**. A beep means food is ready: **Ready** tab → **Served to table**.
- **Manager:** when goods arrive, **Stock → Update → Bought** (and the amount paid, which also goes into Expenses). Once a week, **Counted** to correct the numbers.
- **Cashier:** signs in with the cashier PIN and only sees **Tables** and **Bills**.
- **Owner / manager:** **Dashboard** shows today's sales, expenses and profit. Add every payment in **Expenses** (+ Entry). Mark staff in **Staff** each morning. At month end open **Monthly report** and download the Excel files for the accountant.
- **Owner:** **Tables** shows every table; tap a table → **Generate bill** → mark **Paid by UPI / Cash / Card**. Switch a dish off in **Menu** when it runs out. See **Reports** and **Feedback** at the end of the day.

## Step 8: Hand over

Give the owner a sheet with:
- Website address, kitchen page and admin page
- Kitchen PIN and owner PIN (they can change them in **Settings**)
- Their Supabase and Netlify logins (their own email)
- Your phone number for support

---

## Good to know

- **Free Supabase projects pause after 7 days with no use.** A restaurant that takes orders every day stays awake. If a restaurant closes for a week, open the Supabase dashboard and click **Restore project**.
- **Backups:** the free plan has no automatic backups you can download. For important data, the paid Supabase plan (about $25/month) adds daily backups.
- **Forgot a PIN?** In Supabase → SQL Editor, run `select public.qm_setup('Restaurant Name', 'new-kitchen-PIN', 'new-owner-PIN');`. Data stays; only the PINs and name change.
- **10 wrong PINs** in 15 minutes pause PIN sign-in for 15 minutes (protection against guessing).
- **Updating the app:** run the newest `supabase/setup.sql` again in the SQL Editor (safe, keeps data), then upload the new website folder to Netlify, keeping that restaurant's `js/config.js`.
- **Guest privacy:** guests never log in. Their phone only sees the menu and their own orders.
- **Money:** UPI payments go straight to the restaurant's UPI ID. The app never handles money.
