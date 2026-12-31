/* ==========================================================================
   가격레이더 — 공통 스크립트 (모든 페이지에서 사용)
   - 라이트/다크 테마 토글 (localStorage 저장)
   - 모바일 메뉴, 푸터 연도·이메일·대가성 문구, GA4, canonical 동기화
   - 토스트 / 클립보드 복사 유틸
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.PRICE_RADAR_CONFIG || {};
  var root = document.documentElement;
  var THEME_KEY = CFG.THEME_STORAGE_KEY || 'priceRadar.theme';

  /* ---------- toast & clipboard ---------- */
  var toastEl = null;
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.getElementById('toast');
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.id = 'toast';
        toastEl.className = 'toast';
        toastEl.setAttribute('role', 'status');
        toastEl.setAttribute('aria-live', 'polite');
        document.body.appendChild(toastEl);
      }
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      var copied = document.execCommand('copy');
      document.body.removeChild(ta);
      return copied;
    } catch (e) { return false; }
  }

  /* ---------- theme ---------- */
  function currentTheme() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    var btn = document.getElementById('themeToggle');
    if (btn) {
      var isDark = theme === 'dark';
      btn.setAttribute('aria-label', isDark ? '라이트 모드로 전환' : '다크 모드로 전환');
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.title = isDark ? '라이트 모드' : '다크 모드';
    }
    var meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a1211' : '#0e9f6e');
  }
  applyTheme(currentTheme());

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('#themeToggle') : null;
    if (!btn) return;
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* storage blocked */ }
  });

  /* ---------- mobile nav ---------- */
  var navToggle = document.getElementById('navToggle');
  var nav = document.getElementById('mainNav');
  if (navToggle && nav) {
    var closeNav = function () {
      nav.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
    };
    navToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = nav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) closeNav(); });
    document.addEventListener('click', function (e) {
      if (!nav.contains(e.target) && !navToggle.contains(e.target)) closeNav();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNav(); });
  }

  /* ---------- canonical / og:url (SITE_URL 기준으로 맞춤) ---------- */
  (function () {
    var base = (CFG.SITE_URL || '').replace(/\/+$/, '');
    if (!base) return;
    var file = location.pathname.split('/').pop() || 'index.html';
    var url = base + '/' + (file === 'index.html' ? '' : file);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', url);
    var og = document.querySelector('meta[property="og:url"]');
    if (og) og.setAttribute('content', url);
  })();

  /* ---------- footer / contact bits ---------- */
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* 푸터 데이터 기준 시각 — data/deals.json 의 meta.updatedAt 을 KST로 표시 (실패 시 정적 문구 유지) */
  (function () {
    var els = document.querySelectorAll('[data-updated-at]');
    if (!els.length || !window.fetch) return;
    fetch(CFG.DATA_PATH || 'data/deals.json', { cache: 'no-cache' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var meta = data && data.meta;
        var d = meta && meta.updatedAt ? new Date(meta.updatedAt) : null;
        if (!d || isNaN(d.getTime())) return;
        var k = new Date(d.getTime() + 9 * 3600 * 1000);
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        var text = '데이터 기준: ' + k.getUTCFullYear() + '.' + p(k.getUTCMonth() + 1) + '.' + p(k.getUTCDate()) + ' ' + p(k.getUTCHours()) + ':' + p(k.getUTCMinutes()) + ' 업데이트';
        Array.prototype.forEach.call(els, function (el) { el.textContent = text; });
      })
      .catch(function () { /* 정적 문구 유지 */ });
  })();

  Array.prototype.forEach.call(document.querySelectorAll('[data-disclosure]'), function (el) {
    if (CFG.COUPANG_DISCLOSURE_TEXT) el.textContent = CFG.COUPANG_DISCLOSURE_TEXT;
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-contact-email]'), function (el) {
    if (!CFG.CONTACT_EMAIL) return;
    el.textContent = CFG.CONTACT_EMAIL;
    if (el.tagName === 'A') el.setAttribute('href', 'mailto:' + CFG.CONTACT_EMAIL);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-copy-email]'), function (btn) {
    btn.addEventListener('click', function () {
      copyText(CFG.CONTACT_EMAIL || '').then(function () { toast('이메일 주소가 복사되었습니다'); });
    });
  });

  /* ---------- GA4 ---------- */
  if (CFG.GA4_MEASUREMENT_ID) {
    var gs = document.createElement('script');
    gs.async = true;
    gs.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(CFG.GA4_MEASUREMENT_ID);
    document.head.appendChild(gs);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', CFG.GA4_MEASUREMENT_ID, { anonymize_ip: true });
  }

  /* ---------- AdSense 로더 (클라이언트 ID가 있을 때만) ---------- */
  function ensureAdsense() {
    if (!CFG.ADSENSE_CLIENT_ID) return false;
    if (window.__prAdsenseLoaded) return true;
    window.__prAdsenseLoaded = true;
    if (!document.querySelector('meta[name="google-adsense-account"]')) {
      var m = document.createElement('meta');
      m.name = 'google-adsense-account';
      m.content = CFG.ADSENSE_CLIENT_ID;
      document.head.appendChild(m);
    }
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CFG.ADSENSE_CLIENT_ID);
    document.head.appendChild(s);
    return true;
  }

  window.PR = {
    CFG: CFG,
    toast: toast,
    copyText: copyText,
    ensureAdsense: ensureAdsense
  };
})();
