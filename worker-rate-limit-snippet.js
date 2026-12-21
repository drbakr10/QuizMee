/**
 * QuizMe — Cloudflare Worker Rate Limit Snippet
 * ضع هذا الجزء في بداية دالة fetch(request, env) داخل كلا الـ Workers:
 * 1. quizme-groq-proxy.bakrelshaar.workers.dev
 * 2. icy-wood-6e59.bakrelshaar.workers.dev
 *
 * ملاحظة مهمة:
 * الـ Map تحفظ الطلبات داخل الـ isolate الواحد فقط وقد تُصفَّر عند إعادة تشغيل الـ Worker.
 * للحصول على حماية أقوى ضد السبام، فعّل أيضاً Rate Limiting Rule من لوحة Cloudflare:
 * Security -> WAF -> Rate limiting rules
 */

const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MIN = 8; // أعلى قليلاً من حد الواجهة (6/دقيقة) لاستيعاب OCR
const ipHits = new Map();

function checkWorkerRateLimit(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);

  if (hits.length >= MAX_REQUESTS_PER_MIN) {
    const retryAfter = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - hits[0])) / 1000));
    return { allowed: false, retryAfter };
  }

  hits.push(now);
  ipHits.set(ip, hits);

  // تنظيف دوري بسيط لمنع تضخّم الذاكرة
  if (ipHits.size > 500) {
    for (const [k, arr] of ipHits.entries()) {
      const fresh = arr.filter((t) => now - t < RATE_WINDOW_MS);
      if (!fresh.length) ipHits.delete(k);
      else ipHits.set(k, fresh);
    }
  }

  return { allowed: true, retryAfter: 0 };
}

// مثال الاستخدام داخل export default { async fetch(request, env) { ... } }:
/*
if (request.method === 'POST') {
  const rl = checkWorkerRateLimit(request);
  if (!rl.allowed) {
    return new Response(JSON.stringify({
      error: 'rate_limited',
      retryAfter: rl.retryAfter,
      message: `وصلت للحد المسموح مؤقتاً — استنى ${rl.retryAfter} ثانية قبل ما تبعت طلب جديد.`
    }), {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Retry-After': String(rl.retryAfter),
        ...corsHeaders
      }
    });
  }
}
*/
