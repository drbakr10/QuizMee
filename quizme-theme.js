(() => {
  const DEFAULT_WORKER_URL = "https://quizme-theme-worker.bakrelshaar.workers.dev";
  const STORAGE_KEYS = {
    workerUrl: "qm_theme_worker_url_v1",
    localTheme: "qm_local_theme_v1",
    adminSecret: "qm_admin_secret_v1"
  };

  const VALID_THEMES = ["default", "ramadan", "christmas", "eid-fitr", "eid-adha"];

  function normalizeTheme(val) {
    const t = String(val || "").trim().toLowerCase();
    return VALID_THEMES.includes(t) ? t : "default";
  }

  function getWorkerUrl() {
    const gateInput = document.getElementById("qmGateWorkerUrl");
    const fromInput = gateInput && gateInput.value ? gateInput.value.trim() : "";
    const fromStorage = localStorage.getItem(STORAGE_KEYS.workerUrl) || "";
    const raw = fromInput || fromStorage || DEFAULT_WORKER_URL;
    return raw.replace(/\/+$/, "");
  }

  function setWorkerUrl(url) {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (clean) localStorage.setItem(STORAGE_KEYS.workerUrl, clean);
  }

  function applyThemeClass(theme, isCentral) {
    const clean = normalizeTheme(theme);
    const body = document.body;
    if (!body) return;

    VALID_THEMES.forEach((t) => body.classList.remove("theme-" + t));
    body.classList.add("theme-" + clean);
    body.dataset.theme = clean;
    body.dataset.themeSource = isCentral ? "central" : "local";

    const label = document.getElementById("qmThemeStatus") || document.getElementById("qmStatus") || document.querySelector("[data-theme-status]");
    if (label) {
      const names = { default: "الافتراضي", ramadan: "رمضان", christmas: "الكريسماس", "eid-fitr": "عيد الفطر", "eid-adha": "عيد الأضحى" };
      label.textContent = `المظهر الحالي: ${names[clean]} · ${isCentral ? "مزامن مركزياً" : "محفوظ على جهازك"}`;
    }
    document.querySelectorAll("[data-theme-select]").forEach((button) => {
      const active = normalizeTheme(button.dataset.themeSelect) === clean;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  async function fetchCentralTheme() {
    const baseUrl = getWorkerUrl();
    const url = `${baseUrl}/theme?t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      published: Boolean(data && data.published),
      theme: normalizeTheme(data && data.theme)
    };
  }

  function setMsg(id, text, isError = false) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = isError ? "#fca5a5" : "#86efac";
  }

  function openGate() {
    const gate = document.getElementById("qmAdminGate");
    const urlInput = document.getElementById("qmGateWorkerUrl");
    if (urlInput && !urlInput.value) {
      urlInput.value = getWorkerUrl();
    }
    if (!gate) return;
    gate.hidden = false;
    gate.style.display = "block";
    gate.style.visibility = "visible";
    gate.style.opacity = "1";
  }

  function closeGate() {
    const gate = document.getElementById("qmAdminGate");
    if (!gate) return;
    gate.hidden = true;
    gate.style.display = "none";
  }

  function openPanel() {
    closeGate();
    const panel = document.getElementById("qmAdminPanel");
    if (!panel) return;
    panel.hidden = false;
    panel.style.display = "block";
  }

  function closePanel() {
    const panel = document.getElementById("qmAdminPanel");
    if (!panel) return;
    panel.hidden = true;
    panel.style.display = "none";
  }

  async function publishTheme(published) {
    const baseUrl = getWorkerUrl();
    const secretInput = document.getElementById("qmGateSecret");
    const keyInput = document.getElementById("qmAdminKey");
    const secret = (secretInput && secretInput.value.trim()) || (keyInput && keyInput.value.trim()) || sessionStorage.getItem(STORAGE_KEYS.adminSecret) || "";

    if (!secret) {
      setMsg("qmAdminMsg", "اكتب ADMIN_SECRET أولاً.", true);
      return;
    }

    const selected = normalizeTheme(document.body.dataset.theme || localStorage.getItem(STORAGE_KEYS.localTheme) || "default");
    setMsg("qmAdminMsg", "جاري الحفظ...");

    const res = await fetch(`${baseUrl}/theme`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Secret": secret
      },
      body: JSON.stringify({ theme: selected, published })
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      setMsg("qmAdminMsg", `فشل النشر (${res.status}) ${txt}`, true);
      return;
    }

    setWorkerUrl(baseUrl);
    sessionStorage.setItem(STORAGE_KEYS.adminSecret, secret);
    applyThemeClass(selected, published);
    setMsg("qmAdminMsg", published ? `تم النشر للجميع: ${selected}` : "تم إلغاء النشر المركزي.");
  }

  function bindUI() {
    // Theme picker buttons if present
    document.querySelectorAll("[data-theme-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = normalizeTheme(btn.dataset.themeSelect);
        localStorage.setItem(STORAGE_KEYS.localTheme, chosen);
        applyThemeClass(chosen, false);
      });
    });

    document.getElementById("qmGateVerifyBtn")?.addEventListener("click", async () => {
      const baseUrl = getWorkerUrl();
      const secret = document.getElementById("qmGateSecret")?.value.trim() || "";
      if (!secret) {
        setMsg("qmGateMsg", "أدخل ADMIN_SECRET.", true);
        return;
      }
      setMsg("qmGateMsg", "جاري التحقق...");
      try {
        const res = await fetch(`${baseUrl}/auth/verify`, {
          method: "POST",
          headers: { "X-Admin-Secret": secret }
        });
        if (!res.ok) {
          setMsg("qmGateMsg", `مفتاح غير صحيح (${res.status}).`, true);
          return;
        }
        setWorkerUrl(baseUrl);
        sessionStorage.setItem(STORAGE_KEYS.adminSecret, secret);
        const keyInput = document.getElementById("qmAdminKey");
        if (keyInput) keyInput.value = secret;
        setMsg("qmGateMsg", "");
        openPanel();
      } catch (err) {
        setMsg("qmGateMsg", `تعذر الاتصال بالـ Worker: ${err.message}`, true);
      }
    });

    document.getElementById("qmGateCloseBtn")?.addEventListener("click", closeGate);
    document.getElementById("qmAdminLockBtn")?.addEventListener("click", () => {
      sessionStorage.removeItem(STORAGE_KEYS.adminSecret);
      closePanel();
    });
    document.getElementById("qmPublishBtn")?.addEventListener("click", () => publishTheme(true));
    document.getElementById("qmDisableBtn")?.addEventListener("click", () => publishTheme(false));

    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        openGate();
      }
    });

    if (new URLSearchParams(location.search).get("admin") === "1") {
      openGate();
    }
  }

  async function init() {
    bindUI();
    const localTheme = normalizeTheme(localStorage.getItem(STORAGE_KEYS.localTheme) || "default");
    applyThemeClass(localTheme, false);

    try {
      const central = await fetchCentralTheme();
      if (central.published) {
        applyThemeClass(central.theme, true);
      }
    } catch {
      // Keep local fallback silently when offline or unreachable
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
