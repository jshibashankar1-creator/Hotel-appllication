import { Router } from 'express';

const router = Router();

const PRIVACY_POLICY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Privacy Policy — Bengal Stay</title>
  <style>
    :root {
      --bg: #FFF8F1;
      --card: #FFFFFF;
      --text: #172033;
      --muted: #5B6476;
      --accent: #FF6A00;
      --border: #FFE2CC;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.65;
      padding: 24px 16px 48px;
    }
    .container {
      max-width: 820px;
      margin: 0 auto;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 32px 28px;
      box-shadow: 0 8px 28px rgba(23, 32, 51, 0.05);
    }
    .brand {
      display: inline-block;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent);
      background: #FFF3EB;
      border: 1px solid #FFD6BA;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 28px;
      line-height: 1.25;
      color: var(--text);
    }
    .meta {
      font-size: 13.5px;
      color: var(--muted);
      margin-bottom: 24px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border);
    }
    h2 {
      font-size: 18px;
      margin: 24px 0 8px;
      color: var(--text);
    }
    p, li {
      font-size: 15px;
      color: #2D3748;
    }
    ul {
      padding-left: 20px;
      margin: 8px 0 14px;
    }
    li { margin-bottom: 6px; }
    .contact-box {
      margin-top: 24px;
      padding: 16px 18px;
      background: #FFF3EB;
      border: 1px solid #FFD6BA;
      border-radius: 12px;
    }
    a { color: var(--accent); text-decoration: none; font-weight: 600; }
    a:hover { text-decoration: underline; }
    @media (max-width: 600px) {
      .container { padding: 22px 18px; }
      h1 { font-size: 23px; }
    }
  </style>
</head>
<body>
  <main class="container">
    <div class="brand">Bengal Stay · Official Policy</div>
    <h1>Privacy Policy</h1>
    <div class="meta">
      <strong>Application:</strong> Bengal Stay (Android Package: <code>com.hotelhub.digha</code>)<br />
      <strong>Effective Date:</strong> December 28, 2026
    </div>

    <p>
      Bengal Stay ("we", "our", or "us") respects your privacy and is committed to protecting the personal
      information you share when using the Bengal Stay mobile application (<code>com.hotelhub.digha</code>)
      and related services.
    </p>

    <h2>1. Information We Collect</h2>
    <ul>
      <li><strong>Account &amp; Contact Information:</strong> Your full name, email address, phone number, and optional profile photo when you register or update your profile.</li>
      <li><strong>Booking &amp; Dining History:</strong> Hotel reservation details (check-in/check-out dates, room selection, guest count, optional pickup details) and food order history.</li>
      <li><strong>Payment Details:</strong> Payments are processed securely through <strong>Razorpay</strong>. Bengal Stay stores only transaction references and payment status; we do not store raw credit/debit card numbers, CVV, or UPI PINs.</li>
      <li><strong>Device &amp; Notification Tokens:</strong> When you grant notification permission, we collect your <strong>Firebase Cloud Messaging (FCM)</strong> device token and device platform metadata to deliver booking, food order, and payment updates.</li>
    </ul>

    <h2>2. How We Use Your Information</h2>
    <ul>
      <li>Create and manage your Bengal Stay customer account and authenticate your sessions.</li>
      <li>Process hotel room reservations, food orders, cancellations, and refund requests.</li>
      <li>Process online payments securely via Razorpay and verify transaction integrity.</li>
      <li>Send essential transactional push notifications (booking confirmations, check-in reminders, payment updates, and food order status) via Firebase Cloud Messaging.</li>
      <li>Provide 24/7 customer support and resolve concierge tickets.</li>
    </ul>

    <h2>3. Data Sharing &amp; Third-Party Services</h2>
    <p>We do not sell your personal information. Data is shared only as required to fulfill your requests:</p>
    <ul>
      <li><strong>Partner Hotels:</strong> Your name, contact information, and reservation/food order details are shared with the booked hotel property to fulfill your stay or meal.</li>
      <li><strong>Razorpay:</strong> Payment requests and verification metadata are processed by Razorpay under their security and privacy standards.</li>
      <li><strong>Google Firebase (FCM):</strong> Device push tokens and notification payloads are transmitted via Firebase Cloud Messaging to deliver alerts to your device.</li>
    </ul>

    <h2>4. Data Storage &amp; Security</h2>
    <p>
      Your account, booking, food order, and notification records are stored in MongoDB Atlas with
      encrypted connections (HTTPS/TLS) and authenticated, role-based access controls.
    </p>

    <h2>5. Your Rights &amp; Account Deletion</h2>
    <p>You have the right to access, update, or request deletion of your personal data:</p>
    <ul>
      <li>You can update your name, phone number, and profile photo directly in the app under <strong>Profile → Edit</strong>.</li>
      <li>You can disable push notifications at any time from your Android device settings or log out to unregister your device token.</li>
      <li>To request permanent account and data deletion, email <a href="mailto:support@hotelhub.com">support@hotelhub.com</a> from your registered email address with the subject <em>"Account Deletion Request — Bengal Stay"</em>, or submit a request via in-app <strong>Profile → 24/7 Concierge Support</strong>.</li>
    </ul>

    <div class="contact-box">
      <strong>Contact Us</strong><br />
      If you have questions about this Privacy Policy or your data, contact our support team at
      <a href="mailto:support@hotelhub.com">support@hotelhub.com</a>.
    </div>
  </main>
</body>
</html>`;

router.get(['/privacy-policy', '/api/privacy-policy'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(PRIVACY_POLICY_HTML);
});

export default router;
