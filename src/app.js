const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { pool } = require('./config/database');
const notFound = require('./middlewares/notFound.middleware');
const errorHandler = require('./middlewares/error.middleware');
const requestLogger = require('./middlewares/requestLogger.middleware');
const { apiLimiter } = require('./middlewares/rateLimit.middleware');
const ApiResponse = require('./utils/ApiResponse');
const ApiError = require('./utils/ApiError');
const razorpay = require('./modules/payments/razorpay.service');

const app = express();
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const allowedOrigins = [
  ...(process.env.CLIENT_URL || "").split(","),
  ...(process.env.WEBSITE_URL || "").split(","),
]
  .map(origin => origin.trim())
  .filter(Boolean);
app.use(helmet());
app.use(cors({ origin(origin, cb) { if (!origin || allowedOrigins.includes(origin)) return cb(null, true); return cb(new ApiError(403, 'Origin is not allowed by CORS')); }, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization', 'X-Cart-Token', 'X-Requested-With'] }));
app.use(cookieParser());
app.use(requestLogger);

// Razorpay webhook must receive the untouched raw request body for signature verification.
app.post('/api/v1/webhooks/razorpay', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res, next) => { try { const event = await razorpay.verifyWebhook(req.body, req.get('x-razorpay-signature')); await razorpay.processWebhook(event); res.status(200).json({ success: true, received: true }); } catch (e) { next(e); } });
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use('/api/v1', apiLimiter);
app.get('/', (_req, res) => res.json(new ApiResponse(200, 'Welcome to Mandiva API', { version: '2.0.0', docs: 'See docs/API.md' })));
app.get('/api/v1/health', async (_req, res) => { try { const [rows] = await pool.execute('SELECT 1 AS ok'); res.json(new ApiResponse(200, 'Mandiva API is healthy', { server: 'healthy', database: rows[0].ok === 1 ? 'connected' : 'unavailable', environment: process.env.NODE_ENV || 'development', timestamp: new Date().toISOString() })); } catch (_) { res.status(503).json({ success: false, message: 'Database health check failed' }); } });

// Single-admin authentication and admin-only modules.
app.use('/api/v1/admin/auth', require('./modules/auth/auth.routes'));
app.use('/api/v1/admin/catalog', require('./modules/catalog/catalog.admin.routes'));
app.use('/api/v1/admin/inventory', require('./modules/catalog/inventory.routes'));
app.use('/api/v1/admin/customers', require('./modules/customers/customers.admin.routes'));
app.use('/api/v1/admin/orders', require('./modules/orders/orders.routes').admin);
app.use('/api/v1/admin/coupons', require('./modules/coupons/coupons.routes').admin);
app.use('/api/v1/admin/invoices', require('./modules/orders/invoices.routes').admin);
app.use('/api/v1/admin/activity', require('./modules/activity/activity.routes'));
app.use('/api/v1/admin/reports', require('./modules/reports/reports.routes'));
app.use('/api/v1/admin/uploads', require('./modules/uploads/uploads.routes'));
app.use('/api/v1/shipping', require('./modules/shipping/shipping.routes'));
app.use('/api/v1/returns', require('./modules/returns/returns.routes'));
app.use('/api/v1/reviews', require('./modules/reviews/reviews.routes'));
app.use('/api/v1/admin/content', require('./modules/content/content.routes').admin);



// Customer-facing store APIs.
app.use('/api/v1/store', require('./modules/customers/customers.routes'));
app.use('/api/v1/store/catalog', require('./modules/catalog/catalog.public.routes'));
app.use('/api/v1/store/cart', require('./modules/cart/cart.routes'));
app.use('/api/v1/store/wishlist', require('./modules/wishlist/wishlist.routes'));
app.use('/api/v1/store/orders', require('./modules/orders/orders.routes').store);
app.use('/api/v1/store/coupons', require('./modules/coupons/coupons.routes').store);
app.use('/api/v1/store/payments', require('./modules/payments/payments.routes'));
app.use('/api/v1/store/invoices', require('./modules/orders/invoices.routes').store);
app.use('/api/v1/notifications', require('./modules/notifications/notifications.routes'));




// Public content and public settings.
app.use('/api/v1/content', require('./modules/content/content.routes').public);
app.use('/api/v1/settings', require('./modules/settings/settings.routes').public);
app.use('/api/v1/seo', require('./modules/seo/seo.routes'));
app.use('/api/v1/newsletter', require('./modules/customers/newsletter.routes'));
app.use('/api/v1/admin/settings', require('./modules/settings/settings.routes').admin);

app.use(notFound);
app.use(errorHandler);
module.exports = app;
