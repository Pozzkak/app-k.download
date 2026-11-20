// routes/contact.js — contact message endpoint (DB persistence + optional SMTP)
const router = require('express').Router();
const nodemailer = require('nodemailer');
const db = require('../db');

const TARGET_EMAIL = process.env.CONTACT_EMAIL || 'khievsokkakrona@gmail.com';

// Helper to create SMTP transporter if configured in environment
function getTransporter() {
  const user = process.env.SMTP_USER || process.env.GMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass || pass.includes('PASTE_YOUR_16_DIGIT')) return null;

  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
}

// GET /api/contact — list recent contact messages stored in SQLite
router.get('/contact', (req, res) => {
  try {
    const messages = db.listContactMessages(100);
    res.json({ ok: true, messages });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/contact — receive contact form submission
router.post('/contact', async (req, res) => {
  const { name, email, message } = req.body || {};

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email, and message are required.' });
  }

  // 1. Always persist to local SQLite database (ytdl.db)
  try {
    db.insertContactMessage({ name, email, message });
    console.log(`✉️  Saved contact message from ${name} <${email}>`);
  } catch (dbErr) {
    console.error('❌  Failed to save message in database:', dbErr.message);
  }

  // 2. If SMTP credentials exist, send direct email via Nodemailer
  const transporter = getTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from: `"${name}" <${process.env.SMTP_USER || process.env.GMAIL_USER}>`,
        to: TARGET_EMAIL,
        replyTo: email,
        subject: `K99-YT Downloader Message from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
        html: `
          <div style="font-family: sans-serif; padding: 20px; color: #111;">
            <h2 style="color: #ff007a;">New Message from K99-YT Downloader</h2>
            <p><strong>From:</strong> ${name} (&lt;${email}&gt;)</p>
            <p><strong>Message:</strong></p>
            <blockquote style="background: #f4f4f5; padding: 12px 16px; border-left: 4px solid #ff007a; border-radius: 4px;">
              ${message.replace(/\n/g, '<br/>')}
            </blockquote>
          </div>
        `,
      });
      console.log(`🚀  Direct SMTP email sent to ${TARGET_EMAIL}`);
    } catch (mailErr) {
      console.error('⚠️  SMTP send failed:', mailErr.message);
    }
  }

  return res.json({ ok: true, message: 'Message received and saved!' });
});

module.exports = router;
