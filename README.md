# Mandiva Backend v2.0

A modular single-admin e-commerce backend using Node.js, Express 5, MySQL (`mysql2`), and JavaScript/CommonJS. This project intentionally does **not** implement RBAC, admin roles, or permission tables. There is one admin account. Customer accounts are separate.

## Included modules

- Single-admin authentication: JWT access tokens, rotating refresh tokens stored as SHA-256 hashes, HttpOnly refresh cookie, profile update, password change, session revocation.
- Customers: registration, login, refresh/logout, profile, addresses, guest-cart merge, forgot/reset password.
- Catalog: categories, brands, products, product variants, images, SEO fields and public product search/filtering.
- Inventory: stock levels, reservations, adjustments, low-stock listing, movement ledger.
- Shopping: guest/customer cart, cart quantities, wishlist, coupons and coupon validation.
- Orders: server-side price/tax/coupon/shipping calculations, stock reservation, guest checkout, order history, cancellation and admin status lifecycle.
- Payments: COD and Razorpay order creation, checkout signature verification, raw-body webhook validation, refund API support.
- Shipping: Shiprocket order creation and tracking support, shipment record updates.
- Returns/refunds, moderated reviews, banners, CMS pages, public/admin settings, notifications, invoices, dashboard reports and activity logs.
- Cloudinary image uploads, Nodemailer email helper and authenticated Socket.IO rooms.

## Requirements

- Node.js 20 or newer (Node 22 is fine).
- XAMPP MySQL/MariaDB running.
- npm.
- Postman for API checks.

## Setup on Windows / XAMPP

1. Extract this folder as `mandiva-backend`.
2. Open it in VS Code and run `npm install`.
3. Copy `.env.example` to `.env`.
4. Edit `.env` locally. Set MySQL database/user/password and two different JWT secrets (each at least 32 characters). Never share `.env` or commit it.
5. Start MySQL in XAMPP. Open phpMyAdmin and run the complete `sql/schema.sql` script. It creates the database if needed and uses `CREATE TABLE IF NOT EXISTS`; it does not drop existing tables or admin data.
6. Run `npm run db:check`.
7. Import the Postman collection and environment from `postman/` to try the documented APIs.
8. If you already have the admin account from the previous backend, keep it; do not run the create command again. To create a first admin only, set `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` in `.env` and run `npm run admin:create`.
9. Run `npm run dev`.
10. Open `http://localhost:5000/api/v1/health`.

If you are replacing an existing backend folder, back up that folder first. Import the additive schema into the **same** `mandiva_db` database; it leaves `admin_users` and existing refresh sessions intact. If your existing tables differ from the schema, inspect them before applying any ALTER statements—this package intentionally does not auto-alter existing tables.

## Environment integrations

- Razorpay: set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Configure the webhook URL as `https://YOUR_API_DOMAIN/api/v1/webhooks/razorpay`. Test first with Razorpay test mode.
- Shiprocket: set `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_POSTCODE`, `SHIPROCKET_PICKUP_LOCATION`, optional `SHIPROCKET_BASE_URL`, and package dimensions/weight. Public courier-rate quotes are available; checkout totals currently use server-side flat-rate settings. Set `shipping_flat_rate` and `free_shipping_threshold` in admin settings; a threshold of `0` disables the free-shipping threshold. `return_window_days` defaults to 7 days after delivery.
- Cloudinary: set all three `CLOUDINARY_*` variables before using image upload endpoints.
- SMTP: set all SMTP variables before expecting outgoing emails. Password-reset requests still return a generic response; in development without SMTP, a one-time test token is returned in the response.
- Socket.IO: connect with `socket.handshake.auth.token` set to the current access token. Admin sockets join `admins` and `admin:<id>`; customer sockets join `customer:<id>`.

Third-party integrations are implemented but cannot be considered live/verified until you configure real sandbox or production credentials and complete provider-side setup. Tax rates, shipping fee thresholds, store legal details and GST settings must be configured for your business before production.

## Useful commands

```bash
npm run dev
npm start
npm run db:check
npm run orders:expire
npm run admin:create
npm run admin:reset-password
npm run check
npm test
```

`npm run orders:expire` expires unpaid Razorpay orders older than `PENDING_PAYMENT_EXPIRY_MINUTES` (default 30), releases reserved stock/coupon usage, and removes expired guest carts. Schedule it with Windows Task Scheduler or your production cron service. COD orders are never auto-expired by this job.

`npm run admin:reset-password` takes the new password from `.env`, updates the existing admin password hash, and revokes all admin refresh sessions.

## API base URL

`http://localhost:5000/api/v1`

See [`docs/API.md`](docs/API.md) for the route catalogue and payload examples. All admin routes require `Authorization: Bearer <adminAccessToken>` unless explicitly described as a webhook/config endpoint. Customer routes use a separate customer access token. Refresh tokens are HttpOnly cookies.

## Important implementation notes

- Amounts and stock used by checkout are read from MySQL; frontend-submitted totals are not trusted.
- Cart checkout reserves stock transactionally. Admin shipment/delivery transitions convert reserved stock into sold stock. Cancellation releases reservations.
- Refresh tokens are hashed in the database and rotated atomically. Access tokens remain valid until expiry (15 minutes by default); password change revokes refresh sessions.
- Guest carts use `X-Cart-Token`; send the token returned by the cart API on subsequent cart/checkout requests. Login merges the guest cart into the customer cart.
- Product images are stored through Cloudinary. Only safe raster image MIME types up to 8 MB are accepted.
- Invoices are generated after payment (or after a delivered COD order) and persisted as structured invoice snapshots. A printable/PDF rendering layer can be added to the website or a PDF service; GST registration and legal invoice content must be reviewed before live billing.
- The API is a strong functional foundation, not a substitute for production QA, payment reconciliation testing, legal/GST review, backup/restore drills, monitoring, and deployment hardening.
