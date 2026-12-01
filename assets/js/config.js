/* =========================================================
   config.js — central frontend configuration (NO event content here)
   Event-specific content (name, dates, fee…) always comes from the API.
   ========================================================= */
window.HX = window.HX || {};
HX.pages = HX.pages || {};
HX.cfg = {
  /* Local API server. Start it with `npm start`; it connects to MongoDB.
     Static hosting can set window.KQUEST_API_BASE_URL before this script,
     or provide <meta name="kquest-api-base" content="https://api.example.com/api/v1">. */
  apiBaseUrl: window.KQUEST_API_BASE_URL ||
    (document.querySelector('meta[name="kquest-api-base"]') || {}).content ||
    '/api/v1',

  /* Mock data is enabled only by an explicit localhost development choice.
     Set window.KQUEST_USE_MOCK=false before config.js to force real API calls.
     Production hosts always fail closed even if this value is left true. */
  useMock: (['localhost', '127.0.0.1'].includes(window.location.hostname) &&
    window.KQUEST_USE_MOCK !== false),

  timezone: 'Asia/Kolkata',
  locale: 'en-IN',

  uploads: {
    maxBytes: 5 * 1024 * 1024,
    accept: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    acceptAttr: '.pdf,.jpg,.jpeg,.png,.webp'
  },
  otp: { length: 6, resendSeconds: 30 },

  yearOptions: ['1st year', '2nd year', '3rd year', '4th year', '5th year / PG']
};
