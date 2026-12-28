/*
 * حاسبة التكلفة — واجهة فقط.
 * المتصفح لا يحسب ولا يرسل أي سعر: يرسل الاختيارات فقط، وخادم Apps Script يحسب
 * من أحدث بيانات Google Sheet ويرجع أسعار المراحل.
 */
(function () {
  'use strict';

  var root = document.querySelector('[data-calculator]');
  if (!root) return;

  var currency = '';
  var cat = null;              // بيانات الموقع من الشيت (المناطق والمراحل والنماذج — بدون أسعار)
  var step = 1;
  var state = { area: null, stages: [], mode: 'model', model: null, floors: null };
  var requestId = null;        // معرّف ثابت لمحاولة الإصدار الحالية (منع التكرار)
  var busy = false;

  var $ = function (sel, el) { return (el || root).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var num = function (n) { return (Math.round(n * 100) / 100).toLocaleString('en-US'); };

  var BASIS_FIELDS = {
    land_area: ['land_area'],
    footprint_area: ['ground_floor_area'],
    ground_floor_area: ['ground_floor_area'],
    typical_floors_area: ['ground_floor_area', 'typical_floors_count'],
    total_built_area: ['ground_floor_area']
  };
  var FIELD_LABELS = {
    land_area: 'مساحة الأرض',
    ground_floor_area: 'مساحة الدور الأرضي (أو الطول والعرض)',
    typical_floors_count: 'عدد الأدوار المتكررة'
  };

  function newRequestId() {
    var a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  // ---------- تحميل البيانات ----------
  // تظهر فوراً من النسخة المحفوظة، وتتحدث لو الشيت اتغير طالما العميل لم يبدأ الاختيار
  loadSite(function (d) {
    if (cat && (state.area || state.stages.length || state.model)) return;
    $('[data-loading]').hidden = true;
    cat = d;
    cat.maxFloors = d.settings.max_floors || 15;
    currency = d.settings.currency || '';
    renderAreas();
    renderStages();
    renderModels();
    switchMode(cat.models.length ? 'model' : 'custom');
    // اختيار مسبق من الرابط ?stage=FOUND
    var pre = new URLSearchParams(location.search).get('stage');
    if (pre) toggleStage(pre, true);
    go(1, true);
  }, function (msg) {
    $('[data-loading]').hidden = true;
    showGlobalError(msg);
  });

  function showGlobalError(msg) {
    var el = $('[data-global-error]');
    el.textContent = msg;
    el.hidden = !msg;
    if (msg) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ---------- الخطوة 1 ----------
  function renderAreas() {
    var box = $('[data-areas]');
    if (!cat.areas.length) {
      box.innerHTML = '<p class="empty">لا توجد مناطق متاحة حالياً. تواصل معنا.</p>';
      return;
    }
    box.innerHTML = cat.areas.map(function (a) {
      return '<button type="button" class="option" data-area="' + esc(a.code) + '">' + esc(a.name) + '</button>';
    }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('[data-area]');
      if (!b) return;
      state.area = b.getAttribute('data-area');
      $$('[data-area]').forEach(function (x) { x.classList.toggle('selected', x === b); });
      setError('area_code', '');
      invalidate();
    };
  }

  // ---------- الخطوة 2 ----------
  function renderStages() {
    $('[data-stages]').innerHTML = cat.stages.map(function (s) {
      var scope = s.scope.length ? '<ul class="scope">' + s.scope.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '';
      return '<label class="stage-option" data-stage-row="' + esc(s.code) + '">' +
        '<input type="checkbox" value="' + esc(s.code) + '" data-stage>' +
        '<span class="stage-text"><strong>' + esc(s.name) + '</strong><small>' + esc(s.description) + '</small>' +
        (scope ? '<details><summary>نطاق الأعمال</summary>' + scope + '</details>' : '') + '</span></label>';
    }).join('');
    $('[data-stages]').onchange = function () {
      state.stages = $$('[data-stage]:checked').map(function (x) { return x.value; });
      $$('[data-stage-row]').forEach(function (row) { row.classList.toggle('selected', row.querySelector('input').checked); });
      setError('stages', '');
      invalidate();
    };
  }

  function toggleStage(code, on) {
    var cb = $('[data-stage][value="' + code + '"]');
    if (cb) { cb.checked = on; cb.dispatchEvent(new Event('change', { bubbles: true })); }
  }

  // ---------- الخطوة 3 ----------
  function renderModels() {
    var box = $('[data-models]');
    if (!cat.models.length) {
      box.innerHTML = '<p class="empty">لا توجد نماذج جاهزة حالياً — استخدم «مبنى مخصص».</p>';
      return;
    }
    box.innerHTML = cat.models.map(function (m) {
      return '<button type="button" class="model-card" data-model="' + esc(m.code) + '">' +
        (m.image ? '<img src="' + esc(m.image) + '" alt="" loading="lazy">' : '') +
        '<strong>' + esc(m.name) + '</strong>' +
        '<span class="model-specs">' +
        (m.land_area ? '<span>الأرض ' + num(m.land_area) + ' م²</span>' : '') +
        (m.length && m.width ? '<span>' + num(m.length) + '×' + num(m.width) + ' م</span>' : '') +
        '<span>الأرضي ' + num(m.ground_floor_area) + ' م²</span>' +
        (m.typical_floor_area ? '<span>الدور المتكرر ' + num(m.typical_floor_area) + ' م²</span>' : '') + '</span>' +
        (m.description ? '<small>' + esc(m.description) + '</small>' : '') + '</button>';
    }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('[data-model]');
      if (!b) return;
      state.model = b.getAttribute('data-model');
      $$('[data-model]').forEach(function (x) { x.classList.toggle('selected', x === b); });
      setError('model_code', '');
      renderModelFloors();
      invalidate();
    };
    $('[data-floor-options]').onclick = function (e) {
      var b = e.target.closest('[data-floors]');
      if (!b) return;
      state.floors = +b.getAttribute('data-floors');
      setError('typical_floors_count', '');
      renderModelFloors();
      invalidate();
    };
  }

  // عدد الأدوار المتكررة مع النموذج الجاهز (الحد الأقصى من الشيت: model_max_floors)
  var FLOOR_WORDS = ['أرضي فقط', 'دور واحد', 'دورين'];
  function floorsLabel(n) { return FLOOR_WORDS[n] || (n <= 10 ? n + ' أدوار' : n + ' دور'); }
  function selectedModel() { return cat.models.filter(function (m) { return m.code === state.model; })[0]; }
  function renderModelFloors() {
    var m = selectedModel();
    $('[data-model-floors]').hidden = !m;
    if (!m) return;
    var limit = cat.settings.model_max_floors;
    var max = Math.max(limit === undefined ? 3 : limit, m.typical_floors_count);
    if (state.floors === null || state.floors > max) state.floors = m.typical_floors_count;
    var html = '';
    for (var i = 0; i <= max; i++) {
      html += '<button type="button" class="option' + (i === state.floors ? ' selected' : '') + '" aria-pressed="' + (i === state.floors) + '" data-floors="' + i + '">' + floorsLabel(i) + '</button>';
    }
    $('[data-floor-options]').innerHTML = html;
    var per = m.typical_floor_area || m.ground_floor_area;
    $('[data-floors-summary]').textContent = 'إجمالي المساحة المبنية: ' + num(m.ground_floor_area + per * state.floors) + ' م²';
  }

  $$('[data-mode]').forEach(function (t) {
    t.addEventListener('click', function () { switchMode(t.getAttribute('data-mode')); });
  });
  function switchMode(mode) {
    state.mode = mode;
    $$('[data-mode]').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-mode') === mode); });
    $$('[data-mode-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-mode-panel') !== mode; });
    invalidate();
  }

  // حقول الأدوار المتكررة بمساحات مختلفة
  var countInput = $('[name="typical_floors_count"]');
  var diffCb = $('[data-diff-floors]');
  function renderFloorInputs() {
    var n = Math.max(0, Math.min(parseInt(countInput.value, 10) || 0, cat ? cat.maxFloors : 15));
    $('[data-floor-areas]').hidden = n === 0;
    var box = $('[data-floor-inputs]');
    box.hidden = !diffCb.checked || n === 0;
    var html = '';
    for (var i = 0; i < n; i++) {
      var prev = box.querySelector('[data-floor="' + i + '"]');
      html += '<label>الدور المتكرر ' + (i + 1) + ' (م²)<input type="number" min="1" step="0.01" inputmode="decimal" data-floor="' + i + '" value="' + (prev ? esc(prev.value) : '') + '"><small class="field-error" data-error="typical_floor_areas.' + i + '"></small></label>';
    }
    box.innerHTML = html;
  }
  countInput.addEventListener('input', renderFloorInputs);
  diffCb.addEventListener('change', renderFloorInputs);
  $$('[data-mode-panel="custom"] input').forEach(function (i) { i.addEventListener('input', invalidate); });
  $('[data-floor-inputs]').addEventListener('input', invalidate);

  /** الحقول المطلوبة حسب المراحل المختارة. */
  function requiredFields() {
    var req = {};
    cat.stages.forEach(function (s) {
      if (state.stages.indexOf(s.code) !== -1) (BASIS_FIELDS[s.basis] || []).forEach(function (f) { req[f] = true; });
    });
    return req;
  }
  function updateCustomHint() {
    var req = requiredFields();
    $$('[data-field]').forEach(function (l) { l.classList.toggle('required', !!req[l.getAttribute('data-field')]); });
    var names = Object.keys(req).map(function (k) { return FIELD_LABELS[k]; });
    $('[data-custom-hint]').textContent = names.length
      ? 'مطلوب للمراحل المختارة: ' + names.join('، ') + '. باقي الحقول اختيارية.'
      : 'المراحل المختارة لا تحتاج مساحات (سعر مقطوع).';
  }

  function building() {
    if (state.mode === 'model') return { mode: 'model', model_code: state.model, typical_floors_count: state.floors };
    var v = function (n) { return $('[name="' + n + '"]').value.trim(); };
    var b = {
      mode: 'custom',
      land_area: v('land_area'),
      building_length: v('building_length'),
      building_width: v('building_width'),
      ground_floor_area: v('ground_floor_area'),
      typical_floors_count: v('typical_floors_count') || '0'
    };
    if (diffCb.checked) b.typical_floor_areas = $$('[data-floor]').map(function (i) { return i.value.trim(); });
    return b;
  }

  // ---------- التنقل والتحقق ----------
  function validate(s) {
    if (s === 1 && !state.area) { setError('area_code', 'اختر منطقة المشروع'); return false; }
    if (s === 2 && !state.stages.length) { setError('stages', 'اختر مرحلة واحدة على الأقل'); return false; }
    if (s === 3) {
      if (state.mode === 'model' && !state.model) { setError('model_code', 'اختر نموذجاً'); return false; }
      if (state.mode === 'model' && state.floors === 0 && requiredFields().typical_floors_count) {
        setError('typical_floors_count', 'اخترت مرحلة الأدوار المتكررة — حدد دور أو أكثر');
        return false;
      }
      if (state.mode === 'custom') {
        var req = requiredFields(), b = building(), ok = true;
        var hasGround = b.ground_floor_area || (b.building_length && b.building_width);
        if (req.ground_floor_area && !hasGround) { setError('ground_floor_area', 'أدخل مساحة الدور الأرضي أو الطول والعرض'); ok = false; }
        if (req.land_area && !b.land_area) { setError('land_area', 'أدخل مساحة الأرض'); ok = false; }
        if (req.typical_floors_count && !(parseInt(b.typical_floors_count, 10) > 0)) { setError('typical_floors_count', 'أدخل عدد الأدوار المتكررة (1 أو أكثر)'); ok = false; }
        return ok;
      }
    }
    return true;
  }

  function go(n, noScroll) {
    step = n;
    $$('[data-step]').forEach(function (el) { el.hidden = +el.getAttribute('data-step') !== n; });
    $$('[data-step-tab]').forEach(function (el) {
      var i = +el.getAttribute('data-step-tab');
      el.classList.toggle('active', i === n);
      el.classList.toggle('done', i < n);
    });
    if (n === 3) { updateCustomHint(); renderFloorInputs(); }
    showGlobalError('');
    if (!noScroll) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  root.addEventListener('click', function (e) {
    if (e.target.closest('[data-next]')) { e.preventDefault(); if (validate(step)) go(step + 1); }
    if (e.target.closest('[data-prev]')) { e.preventDefault(); go(step - 1); }
    var tab = e.target.closest('[data-step-tab]');
    if (tab) {
      var t = +tab.getAttribute('data-step-tab');
      if (t < step) go(t);
    }
    if (e.target.closest('[data-calc]')) { e.preventDefault(); if (validate(3)) calculate(); }
  });

  function setError(field, msg) {
    $$('[data-error="' + field + '"]').forEach(function (el) { el.textContent = msg; });
  }
  function clearErrors() { $$('[data-error]').forEach(function (el) { el.textContent = ''; }); }

  /** أي تعديل في الاختيارات = محاولة إصدار جديدة. */
  function invalidate() { requestId = null; }

  function selection() {
    return { area_code: state.area, stages: state.stages, building: building() };
  }

  /** عرض الأخطاء القادمة من الخادم على الحقول ونقل المستخدم للخطوة المناسبة. */
  function applyServerErrors(data) {
    var f = data.fields || {};
    Object.keys(f).forEach(function (k) { setError(k, f[k]); });
    if (f.area_code) return go(1);
    if (f.stages) return go(2);
    var buildingFields = ['model_code', 'building', 'land_area', 'building_length', 'building_width', 'ground_floor_area', 'typical_floors_count'];
    if (Object.keys(f).some(function (k) { return buildingFields.indexOf(k) !== -1 || k.indexOf('typical_floor_areas') === 0; })) {
      go(3);
      Object.keys(f).forEach(function (k) { setError(k, f[k]); });
      return;
    }
    showGlobalError(data.error);
  }

  // ---------- الحساب ----------
  function calculate() {
    if (busy) return;
    busy = true;
    clearErrors();
    var btn = $('[data-calc]');
    btn.disabled = true;
    btn.textContent = 'جارٍ الحساب…';
    api('estimate', null, selection()).then(function (r) {
      busy = false;
      btn.disabled = false;
      btn.textContent = 'احسب السعر';
      if (!r.ok) return applyServerErrors(r);
      renderResult(r.result);
      go(4);
    });
  }

  function renderResult(res) {
    var rows = res.stages.map(function (s, i) {
      return '<tr><td>' + (i + 1) + '</td><td><strong>' + esc(s.name) + '</strong>' +
        '<div class="muted small">' + (s.basis_qty && s.basis_label.indexOf('مقطوعية') === -1 ? esc(s.basis_label) + ': ' + num(s.basis_qty) + ' م²' : 'مقطوعية') +
        (s.duration_days ? ' — المدة التقديرية ' + s.duration_days + ' يوم' : '') + '</div></td>' +
        '<td class="num">' + formatMoney(s.price, res.currency) + '</td></tr>';
    }).join('');
    $('[data-result]').innerHTML =
      '<div class="result card">' +
      '<h2>تكلفة مشروعك</h2>' +
      '<p class="muted">المنطقة: ' + esc(res.area.name) + ' — إجمالي المساحة المبنية: ' + num(res.building.total_built_area) + ' م²' +
      (res.building.model_name ? ' — ' + esc(res.building.model_name) : '') +
      ' — ' + (res.building.typical_floors_count ? 'أرضي + ' + floorsLabel(res.building.typical_floors_count) : 'أرضي فقط') + '</p>' +
      '<table class="quote-table"><thead><tr><th>#</th><th>المرحلة</th><th>السعر</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr><th colspan="2">الإجمالي النهائي</th><th class="num total">' + formatMoney(res.total, res.currency) + '</th></tr></tfoot></table>' +
      (res.duration_days ? '<p class="muted small">المدة التقديرية الإجمالية: ' + res.duration_days + ' يوم تقريباً.</p>' : '') +
      '<p class="guarantee small">السعر نهائي لنطاق الأعمال والمواصفات المحددة بدون أي رسوم إضافية غير معلنة. صالح لمدة ' + res.validity_days + ' يوماً من تاريخ إصدار العرض.</p>' +
      '</div>';
  }

  // ---------- إصدار العرض ----------
  var form = $('[data-issue-form]');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;               // منع الضغط المتكرر
    clearErrors();
    var fd = new FormData(form);
    if (!fd.get('consent')) { setError('consent', 'يجب الموافقة لإصدار العرض'); return; }
    if (!requestId) requestId = newRequestId();
    busy = true;
    var btn = $('[data-issue]');
    btn.disabled = true;
    btn.textContent = 'جارٍ إصدار العرض…';
    var payload = selection();
    payload.request_id = requestId;
    payload.name = fd.get('name');
    payload.phone = fd.get('phone');
    payload.notes = fd.get('notes');
    payload.website = fd.get('website');
    payload.consent = true;
    payload.src = window.trafficSource ? window.trafficSource() : '';
    api('issue', null, payload).then(function (r) {
      if (r.ok) {
        btn.textContent = 'تم — جارٍ فتح عرض السعر…';
        location.href = 'quote.html?n=' + encodeURIComponent(r.number) + '&t=' + encodeURIComponent(r.token);
        return;
      }
      busy = false;
      btn.disabled = false;
      btn.textContent = 'إصدار عرض السعر';
      if (r.network) return showGlobalError(r.error); // نفس requestId عند إعادة المحاولة = لا تكرار
      applyServerErrors(r);
    });
  });
})();
