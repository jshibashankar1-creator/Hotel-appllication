import Razorpay from 'razorpay';

function sanitizeEnvValue(raw) {
  if (raw === undefined || raw === null) return '';
  let val = String(raw).trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

export function getRazorpayCredentials() {
  const keyId = sanitizeEnvValue(process.env.RAZORPAY_KEY_ID);
  const keySecret = sanitizeEnvValue(process.env.RAZORPAY_KEY_SECRET);

  if (!keyId || !keySecret) {
    const missing = [];
    if (!keyId) missing.push('RAZORPAY_KEY_ID');
    if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
    const err = new Error(
      `Razorpay credentials missing in server environment: ${missing.join(', ')}.`
    );
    err.code = 'RAZORPAY_MISSING_CONFIG';
    err.statusCode = 500;
    throw err;
  }

  return { keyId, keySecret };
}

export function getRazorpayInstance() {
  const { keyId, keySecret } = getRazorpayCredentials();
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

export function formatRazorpayError(err, context = 'Razorpay') {
  const rawKeyId = sanitizeEnvValue(process.env.RAZORPAY_KEY_ID);
  const hasSecret = Boolean(sanitizeEnvValue(process.env.RAZORPAY_KEY_SECRET));
  const keyMode = rawKeyId.startsWith('rzp_test_')
    ? 'test'
    : rawKeyId.startsWith('rzp_live_')
    ? 'live'
    : 'unknown/invalid';

  const statusCode = err?.statusCode || 500;
  const errorCode = err?.error?.code || err?.code || 'PAYMENT_ORDER_ERROR';
  const description = err?.error?.description || err?.message || 'Failed to create Razorpay payment order.';

  console.error(`${context} error:`, {
    statusCode,
    code: errorCode,
    description,
    diagnostics: {
      keyIdPresent: Boolean(rawKeyId),
      keyIdPrefix: rawKeyId ? rawKeyId.slice(0, 9) : null,
      keyMode,
      keySecretPresent: hasSecret,
    },
  });

  const userMessage =
    statusCode === 401
      ? 'Razorpay authentication failed. The server-side API Key ID and Secret do not match or are expired in Razorpay Dashboard.'
      : description;

  return {
    statusCode,
    errorCode,
    message: userMessage,
  };
}
