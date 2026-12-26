const nodemailer = require('nodemailer');
function isConfigured() { return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD); }
function getTransporter() {
  if (!isConfigured()) return null;
  return nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, secure: String(process.env.SMTP_SECURE) === 'true', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } });
}
async function sendMail({ to, subject, html, text }) {
  const transporter = getTransporter();
  if (!transporter) return { skipped: true, reason: 'SMTP is not configured' };
  return transporter.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, html, text });
}
module.exports = { sendMail, isConfigured };
