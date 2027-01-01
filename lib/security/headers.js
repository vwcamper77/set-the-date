const FIREBASE_CONNECT = [
  'https://*.googleapis.com',
  'https://*.firebaseio.com',
  'https://*.firebaseapp.com',
  'https://*.firebasestorage.app',
  'wss://*.firebaseio.com',
  'https://firestore.googleapis.com',
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
  'https://firebaseinstallations.googleapis.com',
];

const ANALYTICS_CONNECT = [
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://www.googletagmanager.com',
  'https://*.googletagmanager.com',
  'https://connect.facebook.net',
  'https://www.facebook.com',
  'https://vitals.vercel-insights.com',
  'https://va.vercel-scripts.com',
  'https://*.vercel-insights.com',
];

const APP_CONNECT = [
  'https://ipapi.co',
  'https://api.mapbox.com',
  'https://*.mapbox.com',
  'https://events.mapbox.com',
];

const cspDirectives = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://va.vercel-scripts.com https://*.vercel-insights.com https://js.stripe.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://api.mapbox.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' ${[...FIREBASE_CONNECT, ...ANALYTICS_CONNECT, ...APP_CONNECT].join(' ')}`,
  "frame-src 'self' https://www.google.com https://maps.google.com https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
  "worker-src 'self' blob:",
  "media-src 'self' blob: data:",
  'upgrade-insecure-requests',
];

const CONTENT_SECURITY_POLICY = cspDirectives.join('; ');

const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  },
  // Report-Only while we confirm every third-party host used in production.
  { key: 'Content-Security-Policy-Report-Only', value: CONTENT_SECURITY_POLICY },
];

module.exports = { CONTENT_SECURITY_POLICY, SECURITY_HEADERS };
