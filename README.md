# Smart QR Restaurant

QR table ordering for a restaurant: guests order and pay from their phone, the kitchen sees tickets live, and the owner manages menu, orders and sales.

Frontend is plain HTML, CSS and JavaScript. Backend is Node.js with Express and Socket.IO.

## Run locally

Requirement: Node.js 18 or newer.

```bash
cd backend
npm install
npm start
```

Then open http://localhost:3000 (home page). It has links to:

- Customer ordering: http://localhost:3000/order.html?table=5
- Kitchen display: http://localhost:3000/kitchen.html
- Owner dashboard: http://localhost:3000/dashboard.html

Kitchen and dashboard need the staff password. Set it before starting the server. On Windows PowerShell:

```powershell
$env:OWNER_PASSWORD="choose-a-password"; npm start
```

If `OWNER_PASSWORD` is not set, the server prints a temporary password in the terminal each time it starts.

Open them in different windows or browsers to see the live sync. Orders placed on a phone show on the kitchen screen at once.

## Project layout

```
index.html          home page with links to the three pages
order.html          customer ordering (opened from the table QR code)
kitchen.html        kitchen display
dashboard.html      owner dashboard
css/styles.css      shared styles
js/store.js         data layer: reads state, calls the API, listens for live updates
js/customer.js      customer page logic
js/kitchen.js       kitchen display logic
js/dashboard.js     owner dashboard logic
backend/
  server.js         Express routes, Socket.IO, serves the pages
  db.js             JSON-file storage (writes backend/data/db.json)
  package.json
```

## How it works

- Every change goes to the server through REST calls under `/api`.
- After each change the server sends the full state to all connected pages through Socket.IO. A 10-second poll is the fallback.
- Stock is checked and reduced when an order is placed. Stock at or below 4 raises a low-stock alert.
- Tax is 5%. Prices are stored in rupees.

Main endpoints:

| Method and path | Purpose |
| --- | --- |
| `GET /api/state` | Full state (menu, orders, requests, reviews, alerts) |
| `POST /api/orders` | Place an order from a cart |
| `PATCH /api/orders/:id` | Change status: new, preparing, ready, served |
| `POST /api/orders/:id/paid` | Mark one order as paid |
| `POST /api/tables/:table/pay` | Customer pays the table's open bill (online, cash or counter) |
| `POST /api/requests` | Waiter or bill request |
| `PATCH /api/requests/:id` | Mark a request done |
| `POST /api/reviews` | Submit a review |
| `PATCH /api/menu/:id` | Change price, stock or availability |
| `DELETE /api/alerts/:id` | Dismiss an alert |
| `POST /api/admin/reset` | Restore sample data (demo only) |

## Database (PostgreSQL)

- **Without `DATABASE_URL`:** data is saved in `backend/data/db.json`. Fine for local testing.
- **With `DATABASE_URL`:** data is saved in PostgreSQL. The table `app_state` is created automatically on the first start. Data survives restarts.

Example for local PostgreSQL:

```
DATABASE_URL=postgres://postgres:password@localhost:5432/smartqr
```

## Deploy on Render

1. Push this repo to GitHub (already done).
2. Go to https://render.com, sign in with GitHub, and choose **New → Web Service**.
3. Pick this repository.
4. Set **Root Directory** to `backend`, **Build Command** to `npm install`, and **Start Command** to `npm start`.
5. Create the service. Render gives you a public link. That one link serves the home page, the customer page, the kitchen and the dashboard.

**Set the staff password.** In the Render service, open **Environment → Add Environment Variable**. Set the key to `OWNER_PASSWORD` and the value to the password you want staff to use. Save. Render restarts the service with it. Without this variable, the password is a random one printed in the Render logs.

**Connect the database.** Create a free PostgreSQL database (for example on Neon at https://neon.tech). Copy its connection string. In Render's **Environment**, add `DATABASE_URL` with that string. Without it, the data is lost whenever Render restarts the service.

## Not built yet

- **Individual staff accounts.** Login uses one shared password (`OWNER_PASSWORD`). Separate logins and roles for each staff member come later.
- **Real payments.** "Online" is marked paid immediately. Plan: Razorpay or UPI.
- **WhatsApp.** Alerts show in the dashboard only. Plan: WhatsApp Business API.
- **Staff count** is a fixed sample value (12).
- **QR images** load qrcodejs from cdnjs. If that fails, each table still shows a copyable link.
