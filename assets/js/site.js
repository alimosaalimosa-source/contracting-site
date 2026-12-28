/*
 * site.js — مشترك لكل الصفحات:
 *  - api(): الاتصال بخادم Apps Script (GET للقراءة، POST نصي للإرسال بدون طلب CORS مسبق)
 *  - loadSite(): بيانات الموقع من الشيت مع نسخة محفوظة في المتصفح للعرض الفوري
 *    (تظهر آخر نسخة فوراً ثم تتحدث تلقائياً لو الشيت اتغير)
 *  - تعبئة الهيدر والفوتر وواتساب وشريط DEMO، وعرض محتوى الصفحات العامة.
 */
(function () {
  'use strict';

  var cfg = window.APP_CONFIG || {};
  var CACHE_KEY = 'cp_site_v1';

  var esc = window.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  window.num = function (n) { return (Math.round(Number(n) * 100) / 100).toLocaleString('en-US'); };
  window.formatMoney = function (n, cur) { return Math.round(Number(n)).toLocaleString('en-US') + (cur ? ' ' + cur : ''); };

  /** رابط واتساب برسالة جاهزة. الرقم المصري 01xxxxxxxxx يتحول لصيغة دولية. */
  window.waLink = function (number, text) {
    var d = String(number || '').replace(/\D+/g, '');
    if (!d) return '';
    if (/^01\d{9}$/.test(d)) d = '2' + d;
    else if (d.indexOf('00') === 0) d = d.slice(2);
    return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
  };

  /** طلب للخادم. يرجع دائماً كائن {ok, ...} حتى عند انقطاع الإنترنت. */
  window.api = function (action, params, body) {
    if (!cfg.apiUrl) {
      return Promise.resolve({ ok: false, network: true, error: 'الموقع غير مربوط بالخادم بعد (apiUrl فارغ في deploy.json).' });
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : null;
    var opts = { method: 'GET', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined };
    var url = cfg.apiUrl + (cfg.apiUrl.indexOf('?') === -1 ? '?' : '&') + 'action=' + encodeURIComponent(action);
    if (body) {
      url = cfg.apiUrl;
      opts.method = 'POST';
      opts.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      opts.body = JSON.stringify(Object.assign({ action: action }, body));
    } else {
      Object.keys(params || {}).forEach(function (k) { url += '&' + k + '=' + encodeURIComponent(params[k]); });
    }
    return fetch(url, opts).then(function (res) {
      return res.json();
    }).then(function (d) {
      if (timer) clearTimeout(timer);
      return d && typeof d === 'object' ? d : { ok: false, error: 'استجابة غير متوقعة من الخادم.' };
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, network: true, error: 'تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.' };
    });
  };

  // ---------------------------------------------------------------- بيانات الموقع

  var siteData = null;
  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeCache(d) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch (e) { /* وضع التصفح الخاص */ }
  }

  /**
   * cb(data, fromCache) تُستدعى فوراً بالنسخة المحفوظة (إن وجدت)،
   * ثم مرة ثانية بالنسخة الجديدة لو اختلفت. onFail لو مفيش بيانات خالص.
   */
  window.loadSite = function (cb, onFail) {
    var cached = readCache();
    if (cached && cached.ok) { siteData = cached; applyLayout(cached); cb(cached, true); }
    api('site').then(function (d) {
      if (d.ok) {
        writeCache(d);
        document.querySelector('[data-offline-bar]').hidden = true;
        if (!cached || cached.version !== d.version) { siteData = d; applyLayout(d); cb(d, false); }
      } else if (cached && cached.ok) {
        if (d.network) document.querySelector('[data-offline-bar]').hidden = false;
      } else if (onFail) {
        onFail(d.error || 'تعذر تحميل البيانات.');
      }
    });
  };
  window.getSiteData = function () { return siteData; };

  function setText(sel, text) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) { el.textContent = text; });
  }

  function applyLayout(d) {
    var s = d.settings;
    ['project_name', 'tagline', 'hero_title', 'hero_subtitle'].forEach(function (k) {
      if (s[k]) setText('[data-s="' + k + '"]', s[k]);
    });
    var base = document.title.split(' | ')[0];
    if (s.project_name) document.title = base + ' | ' + s.project_name;
    document.querySelector('[data-demo-bar]').hidden = !s.demo_mode;
    setText('[data-year]', new Date().getFullYear());

    var hello = 'مرحباً ' + (s.project_name || '') + '، ';
    var wa = window.waLink(s.whatsapp_number, hello + 'أريد الاستفسار عن خدماتكم.');
    var fl = document.querySelector('[data-wa-float]');
    if (wa) { fl.href = wa; fl.hidden = false; } else fl.hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('[data-wa-link]'), function (a) {
      var link = window.waLink(s.whatsapp_number, hello + a.getAttribute('data-wa-link'));
      a.hidden = !link;
      if (link) a.href = link;
    });

    var fc = document.querySelector('[data-footer-contact]');
    if (fc) {
      fc.innerHTML = '<strong>تواصل</strong>' +
        (s.phone ? '<p><a href="tel:' + esc(s.phone) + '" dir="ltr">' + esc(s.phone) + '</a></p>' : '') +
        (wa ? '<p><a href="' + esc(wa) + '" target="_blank" rel="noopener">واتساب</a></p>' : '') +
        (s.email ? '<p><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></p>' : '');
    }
    var so = document.querySelector('[data-footer-social]');
    if (so) {
      so.innerHTML = (safeUrl(s.facebook_url) ? '<p><a href="' + esc(s.facebook_url) + '" target="_blank" rel="noopener">فيسبوك</a></p>' : '') +
        (safeUrl(s.instagram_url) ? '<p><a href="' + esc(s.instagram_url) + '" target="_blank" rel="noopener">إنستجرام</a></p>' : '');
    }
    var hero = document.querySelector('[data-hero]');
    if (hero && safeUrl(s.hero_image_url)) {
      hero.classList.add('has-image');
      hero.style.setProperty('--hero', 'url("' + s.hero_image_url.replace(/["\\]/g, '') + '")');
    }
  }
  function safeUrl(u) { return /^https:\/\//.test(String(u || '')); }

  // ---------------------------------------------------------------- محتوى الصفحات العامة

  function offerCard(o, cur) {
    return '<article class="card offer-card">' +
      (o.image ? '<img src="' + esc(o.image) + '" alt="' + esc(o.title) + '" loading="lazy">' : '') +
      '<div class="card-body"><h3>' + esc(o.title) + '</h3><p>' + esc(o.description).replace(/\n/g, '<br>') + '</p>' +
      (o.end_date ? '<p class="muted">ساري حتى ' + esc(o.end_date) + '</p>' : '') +
      '<a class="btn btn-primary btn-sm" href="calculator.html">احسب التكلفة</a></div></article>';
  }
  function photoCard(p) {
    return '<figure class="photo" data-cat="' + esc(p.category) + '"><img src="' + esc(p.image) + '" alt="' + esc(p.title) + '" loading="lazy">' +
      '<figcaption><strong>' + esc(p.title) + '</strong>' + (p.category ? '<span class="tag">' + esc(p.category) + '</span>' : '') +
      (p.description ? '<small>' + esc(p.description) + '</small>' : '') + '</figcaption></figure>';
  }
  function block(name, show) {
    var el = document.querySelector('[data-block="' + name + '"]');
    if (el) el.hidden = !show;
  }
  function fill(sel, html) {
    var el = document.querySelector(sel);
    if (el) el.innerHTML = html;
    return el;
  }

  function renderPage(d) {
    var s = d.settings;
    // الخدمات (الرئيسية)
    fill('[data-home-services]', d.stages.map(function (st, i) {
      return '<article class="card service-card"><span class="step-num">' + (i + 1) + '</span><h3>' + esc(st.name) + '</h3><p>' + esc(st.description) + '</p>' +
        '<a class="btn btn-outline btn-sm" href="calculator.html?stage=' + encodeURIComponent(st.code) + '">احسب تكلفتها</a></article>';
    }).join('') || '<p class="empty">سيتم إضافة الخدمات قريباً.</p>');
    // تفاصيل الخدمات
    fill('[data-services-detail]', d.stages.map(function (st, i) {
      return '<article class="card service-detail" id="' + esc(st.code) + '"><div class="service-head"><span class="step-num">' + (i + 1) + '</span><h2>' + esc(st.name) + '</h2></div>' +
        '<p>' + esc(st.description) + '</p>' +
        (st.scope.length ? '<h4>نطاق الأعمال المشمول في السعر</h4><ul class="checklist">' + st.scope.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="muted">أساس التسعير: ' + esc(st.basis_label) + (st.unit ? ' — ' + esc(st.unit) : '') + '</p>' +
        '<a class="btn btn-primary btn-sm" href="calculator.html?stage=' + encodeURIComponent(st.code) + '">احسب تكلفة هذه المرحلة</a></article>';
    }).join('') || '<p class="empty">سيتم إضافة الخدمات قريباً.</p>');
    // المميزات وخطوات التعاقد
    block('features', s.features.length);
    fill('[data-features]', s.features.map(function (f) { return '<div class="feature">✔ ' + esc(f) + '</div>'; }).join(''));
    block('steps', s.contract_steps.length);
    fill('[data-steps]', s.contract_steps.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join(''));
    // العروض
    var oEl = document.querySelector('[data-offers]');
    if (oEl) {
      var lim = oEl.getAttribute('data-offers') === 'all' ? 999 : Number(oEl.getAttribute('data-offers'));
      var offers = d.offers.slice(0, lim);
      block('offers', offers.length);
      oEl.innerHTML = offers.map(function (o) { return offerCard(o, s.currency); }).join('') || '<p class="empty">لا توجد عروض حالياً. تابعنا قريباً.</p>';
    }
    // الصور
    var pEl = document.querySelector('[data-photos]');
    if (pEl) {
      var plim = pEl.getAttribute('data-photos') === 'all' ? 999 : Number(pEl.getAttribute('data-photos'));
      var photos = d.photos.slice(0, plim);
      block('photos', photos.length);
      pEl.innerHTML = photos.map(photoCard).join('') || '<p class="empty">سيتم إضافة صور المشروعات قريباً.</p>';
      var cats = [];
      d.photos.forEach(function (p) { if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category); });
      var filters = document.querySelector('[data-filters]');
      if (filters) {
        filters.hidden = cats.length < 2;
        filters.innerHTML = '<button class="chip active" data-filter="">الكل</button>' +
          cats.map(function (c) { return '<button class="chip" data-filter="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
      }
    }
    // التواصل
    var hello = 'مرحباً ' + (s.project_name || '') + '، أريد الاستفسار عن خدماتكم.';
    fill('[data-contact-list]',
      (s.whatsapp_number ? '<li><strong>واتساب:</strong> <a href="' + esc(window.waLink(s.whatsapp_number, hello)) + '" target="_blank" rel="noopener" dir="ltr">' + esc(s.whatsapp_number) + '</a></li>' : '') +
      (s.phone ? '<li><strong>هاتف:</strong> <a href="tel:' + esc(s.phone) + '" dir="ltr">' + esc(s.phone) + '</a></li>' : '') +
      (s.email ? '<li><strong>البريد:</strong> <a href="mailto:' + esc(s.email) + '">' + esc(s.email) + '</a></li>' : '') +
      (s.address ? '<li><strong>العنوان:</strong> ' + esc(s.address) + '</li>' : '') +
      (s.working_hours ? '<li><strong>مواعيد العمل:</strong> ' + esc(s.working_hours) + '</li>' : ''));
    block('areas', d.areas.length);
    setText('[data-areas-text]', d.areas.map(function (a) { return a.name; }).join('، '));
  }

  function renderFail(msg) {
    Array.prototype.forEach.call(document.querySelectorAll('.empty'), function (el) {
      if (el.textContent.indexOf('جارٍ التحميل') !== -1) el.textContent = msg;
    });
  }

  // ---------------------------------------------------------------- تفاعلات عامة

  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.querySelector('[data-nav]');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-filter]');
    if (!btn) return;
    var box = btn.closest('[data-filters]');
    box.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', c === btn); });
    var c = btn.getAttribute('data-filter');
    document.querySelectorAll('[data-gallery] [data-cat]').forEach(function (el) {
      el.hidden = c !== '' && el.getAttribute('data-cat') !== c;
    });
  });

  var cform = document.querySelector('[data-contact-form]');
  if (cform) {
    cform.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = cform.querySelector('button[type="submit"]');
      var msg = cform.querySelector('[data-msg]');
      if (btn.disabled) return;
      btn.disabled = true;
      msg.textContent = 'جارٍ الإرسال…';
      msg.className = 'form-msg';
      var fd = new FormData(cform);
      api('contact', null, { name: fd.get('name'), phone: fd.get('phone'), notes: fd.get('notes'), website: fd.get('website'), src: window.trafficSource() }).then(function (r) {
        if (r.ok) {
          cform.reset();
          msg.textContent = 'تم استلام طلبك، سنتواصل معك قريباً.';
          msg.className = 'form-msg ok';
        } else {
          var f = r.fields || {};
          msg.textContent = f.phone || f.name || r.error;
          msg.className = 'form-msg error';
        }
        btn.disabled = false;
      });
    });
  }

  // ---------------------------------------------------------------- إحصائيات الزيارات
  /*
   * كل صفحة تتفتح تبعت للخادم: الصفحة + المصدر + نوع الجهاز + رقم زائر عشوائي (مش بيانات شخصية).
   * المصدر = ?src=… في اللينك (زي fb_group)، ويفضل محفوظ طول الزيارة لو العميل نقل بين الصفحات.
   * لإيقاف تسجيل زياراتك إنت: افتح الموقع مرة بـ ?notrack=1 (وللرجوع ?notrack=0).
   */
  window.trafficSource = function () {
    try { return sessionStorage.getItem('asas_src') || ''; } catch (e) { return ''; }
  };
  (function track() {
    try {
      var qs = location.search;
      if (/[?&]notrack=1/.test(qs)) localStorage.setItem('asas_notrack', '1');
      if (/[?&]notrack=0/.test(qs)) localStorage.removeItem('asas_notrack');
      if (localStorage.getItem('asas_notrack') || navigator.webdriver || !cfg.apiUrl || !window.fetch) return;

      var vid = localStorage.getItem('asas_vid');
      var isNew = !vid;
      if (!vid) {
        vid = '';
        var bytes = window.crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(12)) : null;
        for (var i = 0; i < 12; i++) vid += ('0' + (bytes ? bytes[i] : Math.floor(Math.random() * 256)).toString(16)).slice(-2);
        localStorage.setItem('asas_vid', vid);
      }

      var ref = '';
      try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) { ref = ''; }
      if (ref === location.hostname) ref = '';
      var m = qs.match(/[?&]src=([^&#]*)/);
      var src = m ? decodeURIComponent(m[1]) : '';
      if (!src && ref) src = /facebook|fb\.com/.test(ref) ? 'facebook' : /google/.test(ref) ? 'google' : /whatsapp|wa\.me/.test(ref) ? 'whatsapp' : ref;
      if (src) sessionStorage.setItem('asas_src', src);
      else src = sessionStorage.getItem('asas_src') || '';

      var pageName = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '') || 'index';
      fetch(cfg.apiUrl, {
        method: 'POST', mode: 'no-cors', keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'hit', v: vid, p: pageName, s: src, r: ref, m: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 1 : 0, n: isNew ? 1 : 0 })
      }).catch(function () { /* الزيارة مش أهم من الصفحة */ });
    } catch (e) { /* متصفح قديم أو تصفح خاص */ }
  })();

  // الصفحات التي لها سكربت خاص (الحاسبة، عرض السعر) تستدعي loadSite بنفسها
  var page = document.body.getAttribute('data-page');
  if (page !== 'calculator' && page !== 'quote') loadSite(renderPage, renderFail);
})();
