QuizMe Worker Theme Sync Files (v2)
====================================
Upload these files into your QuizMe repository (keeping your existing assets/icons/* PNG files):
- quizme-theme.js
- themes/seasonal.css
- sw.js
- worker/theme-routes.js (add routes /theme and /api/theme to your Cloudflare Worker with KV binding THEME_KV and secret ADMIN_SECRET)
