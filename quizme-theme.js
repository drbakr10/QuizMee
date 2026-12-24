(function () {
  const STORAGE_KEY = 'quizme_theme';
  const WORKER_URL_KEY = 'quizme_theme_worker_url';
  const DEFAULT_WORKER_URL = 'https://quizme-theme-worker.bakrelshaar.workers.dev';
  const VALID_THEMES = ['default', 'ramadan', 'christmas', 'eid-fitr', 'eid-adha'];
  const ICONS = {
    default: './assets/icons/icon-default.png',
    ramadan: './assets/icons/icon-ramadan.png',
    christmas: './assets/icons/icon-christmas.png',
    'eid-fitr': './assets/icons/icon-eid-fitr.png',
    'eid-adha': './assets/icons/icon-eid-adha.png'
  };

  let state = {
    theme: 'default',
    published: false,
    source: 'local',
    workerUrl: DEFAULT_WORKER_URL
  };

  const normalize = (t) => (VALID_THEMES.includes(t) ? t : 'default');

  function getWorkerUrl() {
    const el = document.getElementById('qmWorkerUrl') || document.getElementById('qmGateWorkerUrl');
    const v = el && el.value.trim();
    if (v) return v.replace(/\/+$/, '');
    try {
      const saved = (localStorage.getItem(WORKER_URL_KEY) || '').trim();
      if (saved) return saved.replace(/\/+$/, '');
    } catch {}
    return DEFAULT_WORKER_URL;
  }

  function applyTheme(theme, opts = {}) {
    const t = normalize(theme);
    state.theme = t;
    if (opts.published !== undefined) state.published = !!opts.published;
    if (opts.source) state.source = opts.source;

    document.body.className = document.body.className.replace(/\btheme-[\w-]+\b/g, '').trim();
    document.body.classList.add('theme-' + t);
    document.body.dataset.quizmeTheme = t;

    const icon = ICONS[t] || ICONS.default;
    ['qmBrandIcon', 'qmFavicon', 'qmAppleIcon'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el[el.tagName === 'IMG' ? 'src' : 'href'] = icon;
    });

    document.querySelectorAll('[data-theme-btn]').forEach((b) => {
      b.classList.toggle('active', b.dataset.themeBtn === t);
    });

    const bar = document.getElementById('qmUserThemeBar');
    if (bar) {
      bar.hidden = false;
      bar.classList.toggle('is-locked', state.published);
    }

    const st = document.getElementById('qmStatus');
    if (st) {
      st.textContent = state.published
        ? 'الثيم منشور مركزياً من الأدمن: ' + t
        : 'الثيم الحالي (محلي): ' + t;
    }

    if (!opts.skipSave) {
      try { localStorage.setItem(STORAGE_KEY, t); } catch {}
    }

    window.dispatchEvent(new CustomEvent('quizme:theme-change', {
      detail: { theme: t, published: state.published, source: state.source }
    }));
  }

  async function fetchRemoteTheme() {
    const base = getWorkerUrl();
    for (const path of ['/theme', '/api/theme']) {
      try {
        const r = await fetch(base + path, { cache: 'no-store' });
        if (!r.ok) continue;
        const d = await r.json();
        const pub = Boolean(d.published ?? d.enabled ?? false);
        if (pub) {
          applyTheme(normalize(d.theme), { published: true, source: 'worker', skipSave: true });
          return d;
        }
        applyTheme(state.theme, { published: false, source: 'local' });
        return d;
      } catch {}
    }
    return null;
  }

  async function publishRemoteTheme(action) {
    const base = getWorkerUrl();
    const keyEl = document.getElementById('qmAdminKey') || document.getElementById('qmGateSecret');
    const msgEl = document.getElementById('qmAdminMsg') || document.getElementById('qmGateMsg');
    const secret = keyEl ? keyEl.value.trim() : '';

    if (!secret) {
      if (msgEl) msgEl.textContent = 'أدخل ADMIN_SECRET أولاً.';
      return;
    }

    try { localStorage.setItem(WORKER_URL_KEY, base); } catch {}

    const payload = {
      theme: state.theme,
      published: action === 'publish'
    };

    for (const path of ['/theme', '/api/theme']) {
      try {
        const r = await fetch(base + path, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + secret,
            'X-Admin-Secret': secret
          },
          body: JSON.stringify(payload)
        });
        if (!r.ok) continue;
        applyTheme(state.theme, { published: action === 'publish', source: 'worker', skipSave: true });
        if (msgEl) {
          msgEl.textContent = action === 'publish'
            ? 'تم نشر الثيم (' + state.theme + ') للجميع عبر Worker QuizMe.'
            : 'تم إلغاء النشر المركزي وإرجاع التحكم للمستخدم.';
        }
        return;
      } catch {}
    }

    if (msgEl) msgEl.textContent = 'تعذر الاتصال بالـ Worker أو المفتاح غير صحيح.';
  }

  document.addEventListener('DOMContentLoaded', () => {
    let saved = 'default';
    try { saved = localStorage.getItem(STORAGE_KEY) || 'default'; } catch {}
    applyTheme(saved, { published: false, source: 'local', skipSave: true });

    const wInput = document.getElementById('qmWorkerUrl') || document.getElementById('qmGateWorkerUrl');
    const activeWorker = getWorkerUrl();
    if (wInput && !wInput.value) wInput.value = activeWorker;

    document.querySelectorAll('[data-theme-btn]').forEach((b) => {
      b.addEventListener('click', () => applyTheme(b.dataset.themeBtn, { published: false, source: 'local' }));
    });

    const gate = document.getElementById('qmAdminGate');
    const panel = document.getElementById('qmAdminPanel');
    document.getElementById('qmGateVerifyBtn')?.addEventListener('click', () => {
      const w = document.getElementById('qmGateWorkerUrl');
      const k = document.getElementById('qmGateSecret');
      const ak = document.getElementById('qmAdminKey');
      if (w && w.value.trim()) {
        try { localStorage.setItem(WORKER_URL_KEY, w.value.trim().replace(/\/+$/, '')); } catch {}
      }
      if (k && ak) ak.value = k.value.trim();
      if (gate) gate.hidden = true;
      if (panel) panel.hidden = false;
    });
    document.getElementById('qmGateCloseBtn')?.addEventListener('click', () => { if (gate) gate.hidden = true; });
    document.getElementById('qmAdminLockBtn')?.addEventListener('click', () => { if (panel) panel.hidden = true; });
    document.getElementById('qmPublishBtn')?.addEventListener('click', () => publishRemoteTheme('publish'));
    document.getElementById('qmDisableBtn')?.addEventListener('click', () => publishRemoteTheme('disable'));

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a' && gate) {
        gate.hidden = !gate.hidden;
      }
    });

    fetchRemoteTheme();
  });

  window.QuizMeTheme = { applyTheme, fetchRemoteTheme, publishRemoteTheme, getState: () => ({ ...state }) };
})();
