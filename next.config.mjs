// المتصفح ما يتصل إلا بالموقع نفسه وبتخزين Supabase، وما يشغّل سكربت من أي مكان ثاني
const db = process.env.SUPABASE_URL ?? 'https://kolvgnjtcaqullcconef.supabase.co';
const csp = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", `img-src 'self' blob: data: ${db}`, `connect-src 'self' blob: data: ${db}`,
  "font-src 'self' data:", "worker-src 'self' blob:", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');

export default {
  poweredByHeader: false,
  // رقم النسخة ينكتب وقت البناء، والمتصفح يعرف منه إذا نزلت نسخة أحدث
  env: { BUILD: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_TAG ?? 'local' },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'Permissions-Policy', value: 'microphone=(), geolocation=(), payment=(), usb=()' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    }];
  },
};
