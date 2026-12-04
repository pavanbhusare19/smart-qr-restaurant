# Smart QR Restaurant (prototype)

A clickable prototype of the QR-based restaurant ordering system shown in the reel: guests scan a table QR code, order and pay from their phone, and the kitchen and owner see everything live.

It is plain HTML, CSS and JavaScript with no build step. Sample data (menu, prices in INR, tables, WiFi) is placeholder content.

## Run it

```bash
cd smart-qr-restaurant
python3 -m http.server 8000
```

Then open the home page, which links to all three pages (one link to share):

- Home: http://localhost:8000/

Or open the pages directly:

- Customer (table 5): http://localhost:8000/order.html?table=5
- Kitchen display: http://localhost:8000/kitchen.html
- Owner dashboard: http://localhost:8000/dashboard.html

Open the three in separate tabs of the same browser. Placing an order on the customer page appears on the kitchen board at once and on the dashboard alerts. Moving a ticket to "Served" updates the customer's status steps.

## What each reel feature maps to

| Reel feature | Where it lives |
| --- | --- |
| Scan to Order (table QR) | `dashboard.html` → Tables & QR; guests open `order.html?table=N` |
| Digital menu with categories | `order.html` → Menu (`js/customer.js`, `menu` in `js/store.js`) |
| Order from your table, cart, confirmation | `order.html` → Cart, Order Confirmed, status steps |
| Request Waiter (Waiting → Late timer) | `order.html` → Services; owner sees it under Open requests |
| Free WiFi with copy password | `order.html` → Services |
| Request Bill, Bill view | `order.html` → Bill |
| Payments: Online, Cash at Table, Pay at Counter | `order.html` → Pay bill sheet; owner marks cash/counter as paid |
| Kitchen display (New / Preparing / Ready) | `kitchen.html`, `js/kitchen.js` |
| Owner dashboard (orders, tables, staff, menu items) | `dashboard.html` → Overview |
| Menu & prices, availability | `dashboard.html` → Menu & Prices |
| Low-stock alert | Stock at or below 4 raises an alert (`LOW_STOCK` in `js/store.js`) |
| WhatsApp notifications | Alerts panel and toasts. **Mock only, nothing is sent** |
| Daily Sales Report | `dashboard.html` → Sales, with CSV download |
| Reviews, 5-star "Review on Google" | `order.html` → Review; owner sees reviews on Overview |

## What is mocked or simplified

- **Payments.** "Online Payment" marks the bill paid immediately. No gateway is involved.
- **WhatsApp.** Alerts are shown in the dashboard only. No messages are sent.
- **QR images.** `dashboard.html` loads qrcodejs from cdnjs. If that script can't load, each table still shows a working link you can copy or open. This QR library version was not tested here, because the build sandbox could not reach cdnjs.
- **Staff count.** The "Staff on shift" tile is a fixed sample value (12).
- **Storage.** State is kept in the browser's `localStorage` under `sqr:v1`. It is shared between tabs of one browser, not between devices. Use "Reset demo" on the dashboard to restore the sample data.
- **Auth.** None. Anyone with the dashboard URL can change prices and orders.

## Taking it further

1. Move state to a backend (for example Node + a database) with WebSocket or server-sent events, so kitchen, dashboard and guest phones sync across devices.
2. Add staff logins and roles (waiter, kitchen, owner).
3. Connect a payment gateway for online payments and a WhatsApp Business API provider for real notifications.
4. Generate printable table QR codes and a per-restaurant guest URL.
5. Add modifiers, allergens and a proper tax setup per region.

## Files

```
index.html          home page with links to the three pages (share this one link)
order.html          customer ordering page (opened from table QR)
kitchen.html        kitchen display
dashboard.html      owner dashboard
css/styles.css      shared styles
js/store.js         shared data layer (menu, orders, requests, reviews, alerts)
js/customer.js      customer page logic
js/kitchen.js       kitchen display logic
js/dashboard.js     owner dashboard logic
```
