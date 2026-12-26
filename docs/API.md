# Mandiva API Route Catalogue

Base: `/api/v1`. JSON request/response unless noted. Pagination query parameters: `page` (default 1), `limit` (default 20, maximum 100). Admin authentication uses `Authorization: Bearer <accessToken>`. Customer authentication uses a separate customer access token.

## Admin authentication

| Method | Route | Purpose |
|---|---|---|
| POST | `/admin/auth/login` | Admin login |
| POST | `/admin/auth/refresh` | Rotate refresh cookie |
| POST | `/admin/auth/logout` | Revoke refresh session |
| GET | `/admin/auth/me` | Current admin |
| PATCH | `/admin/auth/profile` | Update name/email |
| PATCH | `/admin/auth/password` | Change password; revokes refresh sessions |

## Customer account

| Method | Route | Purpose |
|---|---|---|
| POST | `/store/auth/register` | Register |
| POST | `/store/auth/login` | Login; merges guest cart when `X-Cart-Token` supplied |
| POST | `/store/auth/refresh` | Rotate customer refresh token |
| POST | `/store/auth/logout` | Logout |
| POST | `/store/auth/forgot-password` | Request reset email |
| POST | `/store/auth/reset-password` | Use reset token |
| PATCH | `/store/auth/password` | Change current password (revokes refresh sessions) |
| GET | `/store/auth/me` | Current customer |
| PATCH | `/store/profile` | Update profile |
| GET/POST | `/store/addresses` | List/add address |
| PATCH/DELETE | `/store/addresses/:id` | Update/delete address |

## Public catalog and content

| Method | Route | Purpose |
|---|---|---|
| GET | `/store/catalog/categories` | Active categories |
| GET | `/store/catalog/brands` | Active brands |
| GET | `/store/catalog/products` | Search/filter/sort products |
| GET | `/store/catalog/products/:slug` | Product detail with variants/images/reviews summary |
| GET | `/content/banners` | Active banners |
| GET | `/content/pages/:slug` | Published CMS page |
| GET | `/settings` | Public settings only |
| GET | `/seo/sitemap.xml` | XML sitemap |
| GET | `/seo/robots.txt` | Robots rules |
| GET | `/seo/meta/:type/:slug` | SEO metadata for product/category/page |
| POST | `/newsletter/subscribe` | Subscribe email |
| POST | `/newsletter/unsubscribe` | Unsubscribe email |

Product list query: `search`, `category`, `brand`, `featured=true`, `minPrice`, `maxPrice`, `sort=price_asc|price_desc|oldest`.

## Admin catalog and stock

- `/admin/catalog/categories` — GET, GET `/:id`, POST, PATCH `/:id`, DELETE `/:id` (deactivates).
- `/admin/catalog/brands` — same pattern.
- `/admin/catalog/products` — GET, GET `/:id`, POST product with variants, PATCH `/:id`, DELETE `/:id` (archives).
- `/admin/catalog/products/:id/variants` — POST a variant.
- `/admin/catalog/variants/:id` — PATCH variant.
- `/admin/inventory` — GET inventory; `?lowStock=true` / `?search=`.
- `/admin/inventory/:variantId` — PATCH absolute `quantity` and optional `note`.
- `/admin/inventory/:variantId/movements` — GET movement history.

Product create example:

```json
{
  "name": "Everyday Shirt",
  "categoryId": 1,
  "brandId": 1,
  "status": "active",
  "taxRate": 5,
  "variants": [
    { "title": "Medium / Black", "sku": "SHIRT-M-BLK", "attributes": { "size": "M", "color": "Black" }, "price": 1299, "compareAtPrice": 1599, "stock": 25 }
  ]
}
```

## Cart, wishlist and coupons

- `/store/cart` — GET cart, DELETE clear cart.
- `/store/cart/items` — POST `{ "variantId": 1, "quantity": 2 }`.
- `/store/cart/items/:itemId` — PATCH `{ "quantity": 3 }`, DELETE.
- `/store/wishlist` — GET; `/store/wishlist/:productId` — POST/DELETE (customer login required).
- `/admin/coupons` — GET/POST; `/admin/coupons/:id` — GET/PATCH/DELETE.
- `/store/coupons/validate` — POST `{ "code": "WELCOME10", "subtotal": 1000 }` (guest or customer; final checkout always recalculates the discount on the server).

For guest carts, retain the `X-Cart-Token` response header and send it back with cart and checkout requests.

## Orders and payments

- `POST /store/orders/checkout` — `{ "shippingAddress": {...}, "email": "...", "phone": "...", "paymentMethod": "cod|razorpay", "couponCode": "..." }`. Registered customers are associated automatically; guests must supply `X-Cart-Token`.
- `GET /store/orders`, `GET /store/orders/:id`, `POST /store/orders/:id/cancel`.
- `GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/status` with `confirmed|processing|shipped|delivered|cancelled`; `PATCH /admin/orders/:id/payment-status` for COD/manual statuses; `POST /admin/orders/:id/refund` to process Razorpay or record a manual COD refund (Razorpay is verified only by signed provider callbacks/webhooks).
- `GET /store/payments/config`, `POST /store/payments/:orderId/create-order` (retry/start payment), `POST /store/payments/verify` with `orderId`, `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature`.
- Razorpay webhook: `POST /webhooks/razorpay` (provider raw-body signature checked).

Razorpay checkout response returns `payment.keyId`, `payment.razorpayOrderId`, `payment.amount`, and `payment.currency`. The frontend should open Razorpay Checkout and then call `/store/payments/verify` with the returned values.

## Shipping, returns and reviews

- Shiprocket: `GET /shipping/config`, public `POST /shipping/rates` with `{ "deliveryPostalCode":"380001", "weightKg":0.8, "paymentMethod":"cod", "declaredValue":1299 }`, admin `POST /shipping/admin/orders/:orderId/create`, `GET /shipping/admin/orders/:orderId`, `GET /shipping/admin/track/:awb`, `PATCH /shipping/admin/:shipmentId`. Set the pickup PIN code and pickup location in `.env`. The return window defaults to 7 days after delivery and is configurable with the public `return_window_days` setting. Checkout itself uses the server-configured `shipping_flat_rate` and `free_shipping_threshold`; the rates endpoint is a live courier quote, not a client-trusted checkout amount.
- Returns: `POST /returns/orders/:orderId`, `GET /returns/mine`; admin `GET /returns/admin`, `PATCH /returns/admin/:id/status`, `POST /returns/admin/:id/refund` with `{ "amount": 250 }` (amount cannot exceed the remaining captured payment). State path is requested → approved → picked_up → completed → refunded; rejected requests cannot be completed/refunded.
- Reviews: `GET /reviews/product/:productId`, `POST /reviews/product/:productId`; admin `GET /reviews/admin`, `PATCH /reviews/admin/:id/status`.

## Content, operations and reporting

- Admin banners: `/admin/content/banners` (CRUD).
- Admin CMS pages: `/admin/content/pages` (CRUD). Public page endpoint is `/content/pages/:slug`.
- Admin settings: `/admin/settings` (GET/PUT). Save `{ "settings": [{ "key":"shipping_flat_rate", "value":49, "type":"number", "isPublic":false }] }`.
- Notifications: `/notifications/admin`, `/notifications/admin/:id/read`, `/notifications/admin` POST; customer `/notifications/mine`, `/notifications/mine/:id/read`.
- Reports: `/admin/reports/dashboard`, `/admin/reports/sales?days=30`, `/admin/reports/top-products`, `/admin/reports/inventory`.
- Activity: `/admin/activity`.
- Invoices: admin `/admin/invoices/:orderId/generate`, `/admin/invoices/:orderId`; customer `/store/invoices/:orderId`.
- Uploads: `POST /admin/uploads/image` multipart field `file` (optional `folder`); `POST /admin/uploads/products/:productId/images` multipart field `file`; `DELETE /admin/uploads/products/:productId/images/:imageId` removes the database entry and Cloudinary asset.
- Customer admin: `/admin/customers`, `/admin/customers/:id`, `/admin/customers/:id/status`.

## Example response envelope

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Products fetched",
  "data": [],
  "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```
