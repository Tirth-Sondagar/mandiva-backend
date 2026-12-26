require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { connectDatabase, pool } = require('./config/database');
const { assertJwtSecrets } = require('./utils/tokens');
const { attachSocket } = require('./config/socket');
const PORT = Number(process.env.PORT) || 5000;
let server;
async function start() {
    try {
        assertJwtSecrets(); await connectDatabase(); server = http.createServer(app); const allowedOrigins = [
            ...(process.env.CLIENT_URL || "").split(","),
            ...(process.env.WEBSITE_URL || "").split(","),
        ]
            .map(origin => origin.trim())
            .filter(Boolean);

        const io = new Server(server, {
            cors: {
                origin: allowedOrigins,
                credentials: true
            }
        }); attachSocket(io); app.set('io', io); server.listen(PORT, () => { console.log('----------------------------------------'); console.log('        MANDIVA BACKEND v2.0'); console.log('----------------------------------------'); console.log(`API: http://localhost:${PORT}`); console.log(`Environment: ${process.env.NODE_ENV || 'development'}`); console.log('Single-admin mode: enabled'); console.log('----------------------------------------'); });
    } catch (error) { console.error('Startup failed:', error.message); process.exit(1); }
}
async function shutdown(signal) { console.log(`${signal} received. Closing Mandiva...`); if (server) { server.close(async () => { try { await pool.end(); process.exit(0); } catch (e) { console.error(e); process.exit(1); } }); } else process.exit(0); }
process.on('SIGINT', () => shutdown('SIGINT')); process.on('SIGTERM', () => shutdown('SIGTERM'));
start();
