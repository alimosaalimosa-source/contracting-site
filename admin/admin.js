/*
 * admin.js — لوحة التحكم. تقرأ من الشيت وتكتب فيه عن طريق الخادم (backend/Admin.js).
 * التعديلات تتجمع في الذاكرة ثم تُحفظ مرة واحدة، والخادم هو الذي يفحص ويقرر.
 */
(function () {
  'use strict';
  var API = (window.APP_CONFIG || {}).apiUrl, TK = 'asas_admin';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) { return Number(n).toLocaleString('en-US'); };

  // f: كل الحقول في نافذة التعديل [عمود، اسم، نوع، ملاحظة]. inline: الظاهر في القائمة.
  var ON = ['active', 'مفعّل', 'b'], SORT = ['sort_order', 'ترتيب الظهور', 'n'], NOTES = ['notes', 'ملاحظات', 'x'];
  var IMG = ['image_url', 'رابط الصورة', 'i', 'أو الصق رابط يبدأ بـ https'];
  var T = {
    Materials: { title: 'الخامات', name: 'material_name', one: 'خامة', inline: ['unit_price', 'active'],
      hint: 'السعر للوحدة، من غير هامش الربح. أي تعديل بيغيّر أسعار كل المراحل اللي بتستخدم الخامة.',
      f: [['material_name', 'اسم الخامة', 't'], ['unit', 'الوحدة', 't'], ['unit_price', 'سعر الوحدة', 'n'], ['supplier', 'المورد', 't'], ON, NOTES], req: ['material_name', 'unit', 'unit_price'] },
    Services: { title: 'الخدمات', name: 'service_name', one: 'خدمة', inline: ['unit_price', 'active'],
      hint: 'المصنعيات والمعدات. السعر للوحدة، من غير هامش الربح.',
      f: [['service_name', 'اسم الخدمة', 't'], ['unit', 'الوحدة', 't'], ['unit_price', 'سعر الوحدة', 'n'], ON, NOTES], req: ['service_name', 'unit', 'unit_price'] },
    Consumption: { title: 'معدلات الاستهلاك', one: 'معدل', inline: ['rate', 'waste_pct', 'active'],
      hint: 'كام وحدة من كل خامة أو خدمة بتتستهلك في المرحلة.',
      f: [['stage_code', 'المرحلة', 'stage'], ['item_code', 'الخامة أو الخدمة', 'item'], ['rate', 'المعدل', 'n'], ['unit', 'وحدة المعدل', 't', 'مثال: طن/م²'],
        ['calc_method', 'طريقة الحساب', 'method'], ['waste_pct', 'هالك %', 'n'], ['area_factor', 'معامل المساحة', 'n', 'اتركه 1 لو مش محتاجه'],
        ['model_code', 'خاص بنموذج', 'model'], ['area_code', 'خاص بمنطقة', 'area'], ['min_basis', 'من مساحة', 'n', 'اختياري'], ['max_basis', 'إلى مساحة', 'n', 'اختياري'], ON, NOTES],
      req: ['stage_code', 'item_code', 'rate'] },
    Stages: { title: 'المراحل', name: 'stage_name', one: 'مرحلة', inline: ['sort_order', 'duration_days_fixed', 'duration_days_per_100', 'active'],
      hint: 'إيقاف المرحلة بيخفيها من الحاسبة. لإضافة مرحلة: احفظها موقوفة، ضيف معدلاتها، وبعدها فعّلها.',
      f: [['stage_name', 'اسم المرحلة', 't'], ['calc_basis', 'أساس الحساب', 'basis', 'المعدلات بتتضرب في القيمة دي، فتغييره بيغيّر السعر'], ['unit', 'وحدة القياس', 't'], ['duration_days_fixed', 'مدة ثابتة (يوم)', 'n'],
        ['duration_days_per_100', 'أيام لكل 100 وحدة', 'n'], SORT, ['description', 'وصف الأعمال', 'x'], ['scope', 'نطاق الأعمال المشمول', 'l', 'كل بند في سطر. بيظهر للعميل في عرض السعر'], ON], req: ['stage_name', 'calc_basis'] },
    Areas: { title: 'المناطق', name: 'area_name', one: 'منطقة', inline: ['transport_pct', 'extra_cost_per_stage', 'active'],
      hint: 'إيقاف المنطقة بيخفيها من الموقع. المنطقة الجديدة بتاخد معاملات = 1.',
      f: [['area_name', 'اسم المنطقة', 't'], ['transport_pct', 'نقل وتشغيل %', 'n'], ['extra_cost_per_stage', 'مصاريف إضافية لكل مرحلة', 'n'], SORT, ON, NOTES], req: ['area_name'] },
    Factors: { title: 'معاملات المناطق', one: '', noAdd: true, hint: 'سعر المرحلة × المعامل = السعر اللي العميل يشوفه. 1 يعني من غير تغيير.' },
    Models: { title: 'النماذج', name: 'model_name', one: 'نموذج', inline: ['land_area', 'ground_floor_area', 'typical_floor_area', 'active'],
      f: [['model_name', 'اسم النموذج', 't'], ['land_area', 'مساحة الأرض م²', 'n'], ['building_length', 'طول المبنى م', 'n'], ['building_width', 'عرض المبنى م', 'n'],
        ['ground_floor_area', 'مساحة الدور الأرضي م²', 'n'], ['typical_floor_area', 'مساحة الدور المتكرر م²', 'n'], ['typical_floors_count', 'عدد الأدوار المبدئي', 'n', 'العميل يقدر يغيّره'], SORT, IMG, ['description', 'الوصف', 'x'], ON],
      req: ['model_name', 'ground_floor_area'] },
    Offers: { title: 'العروض', name: 'title', one: 'عرض', inline: ['start_date', 'end_date', 'active'],
      hint: 'العرض بيظهر في الموقع بين التاريخين لو مفعّل. العرض إعلان بس، والسعر بيتحسب من الخامات والمعدلات.',
      f: [['title', 'عنوان العرض', 't'], ['description', 'الوصف', 'x'], ['start_date', 'من تاريخ', 'd'], ['end_date', 'إلى تاريخ', 'd'], IMG, SORT, ON], req: ['title'] },
    Photos: { title: 'معرض الصور', name: 'title', one: 'صورة', inline: ['category', 'sort_order', 'active'],
      hint: 'بتظهر في صفحة «أعمالنا» والرئيسية. الأفضل صور حقيقية من شغلكم.',
      f: [IMG, ['title', 'عنوان الصورة', 't'], ['category', 'التصنيف', 't', 'مثال: أساسات'], ['description', 'الوصف', 'x'], SORT, ON], req: ['image_url', 'title'] },
    Settings: { title: 'الإعدادات', one: '', noAdd: true, inline: ['value'], req: [] }
  };
  // الإعدادات: [المجموعة، الاسم، النوع، شرح]. الحدود يفحصها الخادم.
  var SETS = {
    profit_margin_pct: ['التسعير', 'هامش الربح %', 'n', 'بيتضاف على تكلفة كل مرحلة. العميل مش بيشوفه'],
    round_to: ['التسعير', 'تقريب السعر لأعلى لأقرب', 'n', 'مثال: 100 أو 1000'],
    quote_validity_days: ['التسعير', 'صلاحية عرض السعر بالأيام', 'n', ''],
    currency: ['التسعير', 'العملة', 't', ''],
    demo_mode: ['التسعير', 'إظهار شريط «أسعار مبدئية تحت المراجعة»', 'b', 'اقفله بعد ما تعتمد الأسعار، لأن العروض بعدها هتظهر كأسعار نهائية'],
    whatsapp_number: ['التواصل', 'رقم واتساب', 't', ''],
    phone: ['التواصل', 'رقم الهاتف', 't', ''],
    email: ['التواصل', 'البريد الظاهر في الموقع', 't', 'اختياري'],
    address: ['التواصل', 'العنوان', 't', ''],
    working_hours: ['التواصل', 'مواعيد العمل', 't', ''],
    facebook_url: ['التواصل', 'رابط صفحة فيسبوك', 't', 'اختياري'],
    instagram_url: ['التواصل', 'رابط إنستجرام', 't', 'اختياري'],
    notify_email: ['التواصل', 'بريد التنبيهات', 't', 'بيوصله إيميل مع كل عرض سعر أو طلب تعاقد. مش بيظهر في الموقع'],
    project_name: ['نصوص الموقع', 'اسم المنصة', 't', ''],
    tagline: ['نصوص الموقع', 'الشعار تحت الاسم', 't', ''],
    hero_title: ['نصوص الموقع', 'عنوان الصفحة الرئيسية', 't', ''],
    hero_subtitle: ['نصوص الموقع', 'النص تحت العنوان', 'x', ''],
    hero_image_url: ['نصوص الموقع', 'صورة خلفية الصفحة الرئيسية', 'i', ''],
    features: ['نصوص الموقع', 'مميزات التعامل معنا', 'l', 'كل ميزة في سطر'],
    contract_steps: ['نصوص الموقع', 'خطوات التعاقد', 'l', 'كل خطوة في سطر'],
    guarantee_text: ['نصوص الموقع', 'نص ضمان السعر النهائي', 'x', 'بيظهر في كل عرض سعر جديد'],
    model_max_floors: ['حدود الحاسبة', 'أقصى أدوار متكررة مع النماذج', 'n', ''],
    max_floors: ['حدود الحاسبة', 'أقصى أدوار متكررة للمبنى المخصص', 'n', ''],
    max_area_m2: ['حدود الحاسبة', 'أقصى مساحة م²', 'n', ''],
    max_quotes_per_phone_day: ['حدود الحاسبة', 'أقصى عروض لنفس الرقم في اليوم', 'n', 'حماية من الإساءة'],
    site_url: ['حدود الحاسبة', 'رابط الموقع في إيميلات التنبيه', 't', 'اختياري']
  };
  var DEFAULTS = { active: 'TRUE', area_factor: '1', waste_pct: '0', calc_method: 'per_basis', transport_pct: '0', extra_cost_per_stage: '0', duration_days_fixed: '0', duration_days_per_100: '0' };

  var D = null, tab = 'Materials', edits = {}, adds = [], dels = {}, newId = 0, lastBody = '', lastRid = '';
  var token = localStorage.getItem(TK) || sessionStorage.getItem(TK) || '';

  // ---------- الاتصال ----------
  function post(body) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 90000);
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, type: 'network', error: 'تعذر الاتصال. راجع الإنترنت وحاول تاني.' }; })
      .then(function (r) { clearTimeout(t); return r; });
  }
  function busy(text) { $('busy').textContent = text || ''; $('busy').hidden = !text; }
  function showLogin(msg) {
    token = ''; localStorage.removeItem(TK); sessionStorage.removeItem(TK);
    $('app').hidden = true; $('login').hidden = false; $('login-msg').textContent = msg || ''; $('pw').value = ''; $('pw').focus();
  }
  function load(text) {
    busy(text || 'جارٍ التحميل…');
    return post({ action: 'adminLoad', token: token }).then(function (r) {
      busy();
      if (r.type === 'auth') { showLogin(r.error); return false; }
      if (!r.ok) {
        if (!D) { $('login').hidden = false; $('login-msg').textContent = r.error; } else info('تعذر التحديث', r.error);
        return false;
      }
      D = r; prune();
      $('login').hidden = true; $('app').hidden = false; $('sheet-link').href = r.sheet_url;
      render();
      return true;
    });
  }
  /** بعد التحديث: احذف التعديلات التي أصبحت مطابقة للشيت أو صفها اختفى. */
  function prune() {
    Object.keys(edits).forEach(function (k) { var e = edits[k], r = rowOf(e.tab, e.key); if (!r || r[e.col] === e.value) delete edits[k]; });
    Object.keys(dels).forEach(function (k) { if (!rowOf(dels[k].tab, dels[k].key)) delete dels[k]; });
  }

  // ---------- البيانات ----------
  function rowOf(t, key) { return D.tabs[t].filter(function (r) { return r._key === key; })[0]; }
  function eid(t, key, col) { return t + '|' + key + '|' + col; }
  function val(t, row, col) { var e = edits[eid(t, row._key, col)]; return e ? e.value : (row[col] || ''); }
  function normNum(s) {
    var x = String(s).trim().replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/٫/g, '.').replace(/[٬,\s]/g, '');
    return x !== '' && isFinite(x) ? String(Number(x)) : String(s).trim();
  }
  function lines(s) { return String(s || '').split(/\r?\n|\|/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function setVal(t, row, col, type, v) {
    v = type === 'n' ? normNum(v) : type === 'l' ? lines(v).join('|') : String(v).trim();
    if (row._new) { row[col] = v; return; }
    var id = eid(t, row._key, col), was = row[col] || '';
    if (v === (type === 'l' ? lines(was).join('|') : was)) delete edits[id]; else edits[id] = { tab: t, key: row._key, col: col, value: v };
  }
  function rows(t) { return D.tabs[t].concat(adds.filter(function (a) { return a.tab === t; }).map(function (a) { return a.row; })); }
  function nameOf(t, code) { var r = code && rowOf(t, code); return r ? val(t, r, T[t].name) : (code || ''); }
  function stageName(c) { var s = D.stages.filter(function (x) { return x.code === c; })[0]; return s ? s.name : c; }
  function itemTab(type) { return type === 'service' ? 'Services' : 'Materials'; }
  function title(t, r) {
    if (t === 'Factors') return stageName(r._key);
    if (t === 'Settings') return SETS[r._key][1];
    if (t === 'Consumption') return nameOf(itemTab(val(t, r, 'item_type')), val(t, r, 'item_code'));
    return val(t, r, T[t].name);
  }
  function sub(t, r) {
    if (t === 'Consumption') {
      var m = val(t, r, 'model_code'), a = val(t, r, 'area_code'), lo = val(t, r, 'min_basis'), hi = val(t, r, 'max_basis');
      return [val(t, r, 'item_type') === 'service' ? 'خدمة' : 'خامة', D.methods[val(t, r, 'calc_method')], m && 'خاص بـ' + nameOf('Models', m), a && 'خاص بـ' + nameOf('Areas', a),
        (lo || hi) && 'مساحة ' + (lo ? 'من ' + lo : '') + (hi ? ' حتى ' + hi : '')].filter(Boolean).join(' · ');
    }
    if (t === 'Models') return val(t, r, 'description');
    if (t === 'Materials' || t === 'Services') return r._new ? '' : r._key + (r.last_updated ? ' · آخر تحديث \u2066' + r.last_updated + '\u2069' : '');
    if (t === 'Settings') return SETS[r._key][3];
    if (t === 'Stages') return [r._new ? '' : r._key, D.bases[val(t, r, 'calc_basis')]].filter(Boolean).join(' · ');
    return r._new ? '' : r._key;
  }
  function unit(t, r, col) {
    if (col === 'unit_price') return D.currency + ' / ' + val(t, r, 'unit');
    if (col === 'rate') return val(t, r, 'unit');
    if (col === 'waste_pct' || col === 'transport_pct') return '%';
    if (/_area$/.test(col)) return 'م²';
    if (col === 'extra_cost_per_stage') return D.currency;
    return '';
  }
  function fields(t, row) {
    if (t === 'Settings') { var s = SETS[row._key]; return [s[2] === 'i' ? ['value', 'رابط الصورة', 'i', IMG[3]] : ['value', s[1], s[2], s[3]]]; }
    if (t !== 'Factors') return T[t].f;
    return D.tabs.Areas.filter(function (a) { return a._key in (D.tabs.Factors[0] || {}); }).map(function (a) { return [a._key, val('Areas', a, 'area_name'), 'n']; });
  }

  // ---------- العرض ----------
  function input(type, value, attrs) {
    if (type === 'b') return '<input type="checkbox"' + (value === 'TRUE' ? ' checked' : '') + attrs + '>';
    if (type === 'd') return '<input type="date" value="' + esc(value) + '"' + attrs + '>';
    if (type === 'x' || type === 'l') return '<textarea rows="' + (type === 'l' ? Math.max(3, lines(value).length) : 3) + '"' + attrs + '>' + esc(type === 'l' ? lines(value).join('\n') : value) + '</textarea>';
    if (type === 'n') return '<input type="text" inputmode="decimal" autocomplete="off" class="num" value="' + esc(value) + '"' + attrs + '>';
    return '<input type="text" value="' + esc(value) + '"' + attrs + '>';
  }
  function img(u) {
    u = String(u || '');
    var m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/);
    if (m) return 'https://lh3.googleusercontent.com/d/' + m[1];
    return /^https:\/\//.test(u) ? u : /^assets\//.test(u) ? '../' + u : '';
  }
  function showVal(type, v) { return type === 'b' ? (v === 'TRUE' ? 'مفعّل' : 'موقوف') : v === '' ? 'فارغ' : type === 'l' ? lines(v).join('، ') : type === 'n' ? money(v) : v; }
  function rowHtml(t, r, cols) {
    var gone = dels[t + '|' + r._key], hasImg = t === 'Models' || t === 'Offers' || t === 'Photos' || (t === 'Settings' && SETS[r._key][2] === 'i'), plain = t === 'Factors' || t === 'Settings';
    var pic = t === 'Settings' ? 'value' : 'image_url';
    if (t === 'Settings') cols = fields(t, r);
    var cls = [r._new ? 'new' : '', gone ? 'gone' : '', !plain && val(t, r, 'active') === 'FALSE' ? 'off' : ''].join(' ').trim();
    return '<tr class="' + cls + '" data-key="' + esc(r._key) + '">' +
      '<td class="name"><div class="cell">' + (hasImg ? (img(val(t, r, pic)) ? '<img class="thumb" loading="lazy" alt="" src="' + esc(img(val(t, r, pic))) + '">' : '<span class="thumb"></span>') : '') +
      '<div><b>' + esc(title(t, r)) + '</b><small>' + esc([gone ? 'هيتحذف عند الحفظ' : r._new ? 'جديد' : '', sub(t, r)].filter(Boolean).join(' · ')) + '</small></div></div></td>' +
      cols.map(function (f) {
        var v = val(t, r, f[0]), ch = !r._new && edits[eid(t, r._key, f[0])], u = unit(t, r, f[0]);
        if (f[2] === 'i') return '<td class="act"><button type="button" class="btn" data-open>تغيير الصورة</button>' + (ch ? '<span class="was">صورة جديدة لم تُحفظ</span>' : '') + '</td>';
        return '<td data-l="' + esc(t === 'Settings' ? '' : f[1]) + '"><div class="cell">' + input(f[2], v, ' data-col="' + esc(f[0]) + '" data-type="' + f[2] + '" aria-label="' + esc(f[1] + ' ' + title(t, r)) + '"' + (gone ? ' disabled' : '')).replace('class="num"', 'class="num' + (ch ? ' changed' : '') + '"') +
          (u ? '<span class="u">' + esc(u) + '</span>' : '') + '</div>' + (ch ? '<span class="was">كان: ' + '<bdi>' + esc(showVal(f[2], r[f[0]] || '')) + '</bdi>' + '</span>' : '') + '</td>';
      }).join('') +
      (plain ? '' : '<td class="act"><button type="button" class="btn" data-open>' + (gone ? 'إلغاء الحذف' : 'تفاصيل') + '</button></td>') + '</tr>';
  }
  function tableHtml(t, list, cols) {
    return '<table><thead><tr><th>' + (t === 'Factors' ? 'المرحلة' : 'الاسم') + '</th>' + cols.map(function (f) { return '<th>' + esc(f[1]) + '</th>'; }).join('') + (t === 'Factors' || t === 'Settings' ? '' : '<th></th>') +
      '</tr></thead><tbody>' + list.map(function (r) { return rowHtml(t, r, cols); }).join('') + '</tbody></table>';
  }
  function render() {
    var c = T[tab];
    $('tabs').innerHTML = Object.keys(T).map(function (t) {
      var n = countOf(t);
      return '<button type="button" role="tab" data-tab="' + t + '" aria-selected="' + (t === tab) + '">' + T[t].title + (n ? '<span class="n">' + n + '</span>' : '') + '</button>';
    }).join('');
    $('warn').hidden = !D.warnings.length;
    $('warn').textContent = D.warnings.length ? 'تنبيهات في بيانات الشيت:\n' + D.warnings.slice(0, 6).join('\n') : '';
    $('add').hidden = !!c.noAdd; $('add').textContent = '+ إضافة ' + c.one;
    $('tab-hint').textContent = c.hint || '';
    var sf = $('stage-filter'), was = sf.value;
    sf.hidden = tab !== 'Consumption';
    sf.innerHTML = '<option value="">كل المراحل</option>' + D.stages.map(function (s) { return '<option value="' + esc(s.code) + '">' + esc(s.name) + '</option>'; }).join('');
    sf.value = was;
    var q = $('q').value.trim().toLowerCase();
    var list = rows(tab).filter(function (r) { return !q || (title(tab, r) + ' ' + sub(tab, r) + ' ' + r._key).toLowerCase().indexOf(q) !== -1; });
    var cols = tab === 'Factors' ? fields(tab) : tab === 'Settings' ? [['value', 'القيمة']] : c.inline.map(function (k) { return c.f.filter(function (f) { return f[0] === k; })[0]; });
    var html;
    if (tab === 'Consumption') {
      html = D.stages.filter(function (s) { return !sf.value || s.code === sf.value; }).map(function (s) {
        var l = list.filter(function (r) { return val(tab, r, 'stage_code') === s.code; });
        return l.length ? '<h2 class="group">' + esc(s.name) + ' <small class="was">أساس الحساب: ' + esc(s.basis_label) + '</small></h2>' + tableHtml(tab, l, cols) : '';
      }).join('');
    } else if (tab === 'Settings') {
      var groups = [];
      Object.keys(SETS).forEach(function (k) { if (groups.indexOf(SETS[k][0]) === -1) groups.push(SETS[k][0]); });
      html = groups.map(function (g) {
        var l = Object.keys(SETS).filter(function (k) { return SETS[k][0] === g; }).map(function (k) { return list.filter(function (r) { return r._key === k; })[0]; }).filter(Boolean);
        return l.length ? '<h2 class="group">' + g + '</h2><div class="set">' + tableHtml(tab, l, cols) + '</div>' : '';
      }).join('');
    } else html = list.length ? tableHtml(tab, list, cols) : '';
    $('list').innerHTML = html || '<p class="empty">' + (q ? 'مفيش نتائج للبحث.' : 'مفيش بيانات هنا لسه.') + '</p>';
    bar();
  }
  function countOf(t) {
    var gone = function (e) { return dels[e.tab + '|' + e.key]; };
    return Object.keys(edits).filter(function (k) { return edits[k].tab === t && !gone(edits[k]); }).length + adds.filter(function (a) { return a.tab === t; }).length +
      Object.keys(dels).filter(function (k) { return dels[k].tab === t; }).length;
  }
  function total() { return Object.keys(T).reduce(function (s, t) { return s + countOf(t); }, 0); }
  function bar() { var n = total(); $('savebar').hidden = !n; $('save-count').textContent = 'تعديلات لم تُحفظ: ' + n; }

  // ---------- النوافذ ----------
  var dlg = $('dlg');
  function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  /** رسائل الخادم فيها أكواد؛ نعرض الأسماء بدلها. */
  function human(x) {
    x = x.replace(/ \((material|service)\)/g, '');
    return x.replace(/[A-Z][A-Z0-9_]+/g, function (c) {
      var s = stageName(c); if (s !== c) return '«' + s + '»';
      for (var i = 0, t = ['Materials', 'Services', 'Models', 'Areas']; i < t.length; i++) if (rowOf(t[i], c)) return '«' + nameOf(t[i], c) + '»';
      return c;
    });
  }
  function info(head, text) { open('<h2>' + esc(head) + '</h2><p style="white-space:pre-line">' + esc(text) + '</p><div class="dlg-btns"><button class="btn main" data-close>تمام</button></div>'); }

  function select(list, value, empty) {
    if (value && !list.some(function (o) { return o[0] === value; })) list = list.concat([[value, value]]);
    return (empty != null ? '<option value="">' + esc(empty) + '</option>' : '') + list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  function editor(t, row, isNew) {
    var opt = function (x) { return D.tabs[x].map(function (r) { return [r._key, title(x, r)]; }); };
    var g = function (c) { return isNew ? (row[c] || '') : val(t, row, c); };
    var F = fields(t, row), html = F.map(function (f) {
      var a = ' name="' + f[0] + '"', v = g(f[0]), ctl;
      if (f[2] === 'b') return '<label class="check"><input type="checkbox"' + a + (v === 'TRUE' ? ' checked' : '') + '> ' + f[1] + '</label>';
      if (f[2] === 'stage') ctl = '<select' + a + '>' + select(D.stages.map(function (s) { return [s.code, s.name]; }), v, v ? null : 'اختر المرحلة') + '</select>';
      else if (f[2] === 'item') {
        var cur = v ? g('item_type') + ':' + v : '';
        var grp = function (label, type, x) { return '<optgroup label="' + label + '">' + D.tabs[x].map(function (r) { var k = type + ':' + r._key; return '<option value="' + esc(k) + '"' + (k === cur ? ' selected' : '') + '>' + esc(title(x, r)) + '</option>'; }).join('') + '</optgroup>'; };
        ctl = '<select' + a + '>' + (v ? '' : '<option value="">اختر</option>') + grp('خامات', 'material', 'Materials') + grp('خدمات', 'service', 'Services') + '</select>';
      } else if (f[2] === 'method') ctl = '<select' + a + '>' + select(Object.keys(D.methods).map(function (k) { return [k, D.methods[k]]; }), v) + '</select>';
      else if (f[2] === 'basis') ctl = '<select' + a + '>' + select(Object.keys(D.bases).map(function (k) { return [k, D.bases[k]]; }), v, v ? null : 'اختر') + '</select>';
      else if (f[2] === 'model') ctl = '<select' + a + '>' + select(opt('Models'), v, 'كل النماذج') + '</select>';
      else if (f[2] === 'area') ctl = '<select' + a + '>' + select(opt('Areas'), v, 'كل المناطق') + '</select>';
      else if (f[2] === 'i') return '<div class="wide pic"><span class="thumb"></span><div><label class="btn"><input type="file" accept="image/*" id="file" hidden>اختار صورة من الجهاز</label><p class="msg" id="up-msg" role="status"></p>' +
        '<label>' + f[1] + (T[t].req.indexOf(f[0]) !== -1 ? ' *' : '') + input('t', v, a + ' dir="ltr"') + '<small>' + f[3] + '</small></label></div></div>';
      else ctl = input(f[2], v, a);
      return '<label' + (f[2] === 'x' || f[2] === 'l' || f[2] === 'item' ? ' class="wide"' : '') + '>' + f[1] + (T[t].req.indexOf(f[0]) !== -1 ? ' *' : '') + ctl + (f[3] ? '<small>' + f[3] + '</small>' : '') + '</label>';
    }).join('');
    var canDel = !isNew && ['Areas', 'Stages', 'Settings'].indexOf(t) === -1;
    open('<h2>' + (isNew ? 'إضافة ' + T[t].one : 'تعديل: ' + esc(title(t, row))) + '</h2><form method="dialog" id="ed"><div class="form">' + html + '</div><p class="msg" id="ed-msg" role="alert"></p>' +
      '<div class="dlg-btns"><button class="btn main">تمام</button><button type="button" class="btn" data-close>إلغاء</button>' + (canDel ? '<button type="button" class="btn risk" data-del>حذف</button>' : '') + '</div></form>');
    var form = $('ed');
    if ($('file')) picker(form);
    form.onsubmit = function (e) {
      e.preventDefault();
      if (form.dataset.up) { $('ed-msg').textContent = 'استنى لما الصورة تترفع.'; return; }
      var out = {}, bad = '';
      F.forEach(function (f) {
        var el = form.elements[f[0]], v = f[2] === 'b' ? (el.checked ? 'TRUE' : 'FALSE') : el.value.trim();
        if (!v && T[t].req.indexOf(f[0]) !== -1) bad = bad || 'اكتب ' + f[1] + '.';
        if (f[2] === 'n' && v && !(Number(normNum(v)) >= 0)) bad = bad || f[1] + ': اكتب رقم صحيح.';
        if (f[2] === 'item' && v) { out.item_type = v.split(':')[0]; v = v.slice(v.indexOf(':') + 1); }
        out[f[0]] = v;
      });
      if (bad) { $('ed-msg').textContent = bad; return; }
      if (t === 'Consumption' && !out.unit) { var it = rowOf(itemTab(out.item_type), out.item_code); out.unit = it ? val(itemTab(out.item_type), it, 'unit') : ''; }
      Object.keys(out).forEach(function (c) { var f = F.filter(function (x) { return x[0] === c; })[0]; setVal(t, row, c, f ? f[2] : 't', out[c]); });
      if (isNew && adds.every(function (a) { return a.row !== row; })) adds.push({ tab: t, row: row });
      dlg.close(); render();
    };
    var del = dlg.querySelector('[data-del]');
    if (del) del.onclick = function () {
      if (row._new) adds = adds.filter(function (a) { return a.row !== row; }); else dels[t + '|' + row._key] = { tab: t, key: row._key };
      dlg.close(); render();
    };
  }

  // ---------- الصور ----------
  /** تصغير الصورة (أقصى ضلع 1600) وتحويلها JPEG قبل الرفع. */
  function shrink(file) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(u); no(); };
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'), x = c.getContext('2d');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.84));
      };
      im.src = u;
    });
  }
  function picker(form) {
    var url = dlg.querySelector('.pic input[type=text]'), box = dlg.querySelector('.pic .thumb'), msg = $('up-msg'), file = $('file');
    var show = function (src) { box.innerHTML = src ? '<img alt="" src="' + esc(src) + '">' : ''; };
    show(img(url.value));
    url.oninput = function () { show(img(url.value)); };
    file.onchange = function () {
      var f = file.files[0]; file.value = '';
      if (!f) return;
      form.dataset.up = '1'; msg.className = 'hint'; msg.textContent = 'جارٍ رفع الصورة…';
      var done = function (err, link) {
        delete form.dataset.up;
        msg.className = err ? 'msg' : 'hint'; msg.textContent = err || 'الصورة اترفعت. اضغط «تمام» وبعدها «حفظ».';
        if (link) url.value = link; else show(img(url.value));
      };
      shrink(f).then(function (data) {
        show(data);
        return post({ action: 'adminUpload', token: token, data: data }).then(function (r) { done(r.ok ? '' : r.error, r.url); });
      }, function () { done('المتصفح مش قادر يفتح الملف ده. جرّب صورة JPG أو PNG.'); });
    };
  }

  // ---------- الحفظ ----------
  function payload() {
    return {
      set: Object.keys(edits).map(function (k) { return edits[k]; }).filter(function (e) { return !dels[e.tab + '|' + e.key]; })
        .map(function (e) { return { tab: e.tab, key: e.key, col: e.col, old: rowOf(e.tab, e.key)[e.col] || '', value: e.value }; }),
      add: adds.map(function (a) { var v = {}; Object.keys(a.row).forEach(function (k) { if (k[0] !== '_') v[k] = a.row[k]; }); return { tab: a.tab, values: v }; }),
      del: Object.keys(dels).map(function (k) { return dels[k]; })
    };
  }
  function save(force) {
    var p = payload(), body = JSON.stringify(p);
    // نفس التعديلات = نفس رقم الطلب، فإعادة المحاولة بعد انقطاع لا تكرر الإضافة
    if (body !== lastBody) { lastBody = body; lastRid = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
    p.action = 'adminSave'; p.token = token; p.rid = lastRid; p.force = force === true;
    $('save').disabled = true; busy('جارٍ الحفظ في الشيت…');
    post(p).then(function (r) {
      $('save').disabled = false; busy();
      if (r.ok) {
        edits = {}; adds = []; dels = {}; lastBody = '';
        load('تم الحفظ، جارٍ التحديث…').then(function () { saved(r); });
      } else if (r.type === 'confirm') {
        open('<h2>' + esc(r.error) + '</h2><p>العميل مش هيقدر ياخد سعر للحالات دي لحد ما تتصلح:</p><ul>' + r.problems.map(function (x) { return '<li>' + esc(human(x)) + '</li>'; }).join('') + '</ul>' +
          '<div class="dlg-btns"><button class="btn main" data-close>رجوع للتعديل</button><button class="btn risk" id="force">احفظ برضه</button></div>');
        $('force').onclick = function () { dlg.close(); save(true); };
      } else if (r.type === 'auth') showLogin(r.error + ' التعديلات لسه موجودة، ادخل واحفظها.');
      else if (r.type === 'conflict') load().then(function () { info('القيم اتغيرت في الشيت', r.error + '\n\nاللوحة اتحدثت. راجع «كان» جنب كل تعديل وبعدها احفظ.'); });
      else info('لم يتم الحفظ', r.error + (r.type === 'network' ? '\nاضغط حفظ تاني، ومش هيتكرر لو كان وصل.' : ''));
    });
  }
  function saved(r) {
    var im = r.impact || [];
    open('<h2>تم الحفظ والموقع اتحدث</h2>' + (im.length ? '<p>أسعار العميل اللي اتغيرت:</p><table class="impact"><thead><tr><th>المرحلة</th><th>النموذج</th><th>المنطقة</th><th>قبل</th><th>بعد</th></tr></thead><tbody>' +
      im.slice(0, 40).map(function (x) { return '<tr><td>' + esc(x.stage) + '</td><td>' + esc(x.model) + '</td><td>' + esc(x.areas) + '</td><td>' + money(x.before) + '</td><td><b>' + money(x.after) + '</b></td></tr>'; }).join('') + '</tbody></table>' + (im.length > 40 ? '<p class="hint">و' + (im.length - 40) + ' سطر كمان.</p>' : '')
      : '<p>أسعار النماذج الحالية ما اتغيرتش.</p>') + '<p class="hint">عروض الأسعار اللي صدرت قبل كده محتفظة بأسعارها.</p><div class="dlg-btns"><button class="btn main" data-close>تمام</button></div>');
  }

  // ---------- الأحداث ----------
  $('login-form').onsubmit = function (e) {
    e.preventDefault();
    var b = e.target.querySelector('button'), keep = $('remember').checked;
    b.disabled = true; $('login-msg').textContent = ''; busy('جارٍ الدخول…');
    post({ action: 'adminLogin', password: $('pw').value, remember: keep }).then(function (r) {
      b.disabled = false; busy();
      if (!r.ok) { $('login-msg').textContent = r.error; return; }
      token = r.token; (keep ? localStorage : sessionStorage).setItem(TK, token); $('pw').value = '';
      load();
    });
  };
  $('tabs').onclick = function (e) { var b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; $('q').value = ''; render(); $('tabs').querySelector('[aria-selected=true]').scrollIntoView({ block: 'nearest', inline: 'center' }); } };
  $('q').oninput = render;
  $('stage-filter').onchange = render;
  $('list').addEventListener('change', function (e) {
    var col = e.target.dataset.col; if (!col) return;
    var key = e.target.closest('tr').dataset.key, r = rows(tab).filter(function (x) { return x._key === key; })[0];
    setVal(tab, r, col, e.target.dataset.type, e.target.type === 'checkbox' ? (e.target.checked ? 'TRUE' : 'FALSE') : e.target.value);
    // استبدال الصف بعد انتقال التركيز حتى لا يضيع مكان المستخدم عند Tab
    setTimeout(function () {
      var a = document.activeElement, at = a && a.dataset && a.dataset.col && a.closest('tr') ? [a.closest('tr').dataset.key, a.dataset.col] : null;
      render();
      if (at) { var el = document.querySelector('tr[data-key="' + CSS.escape(at[0]) + '"] [data-col="' + CSS.escape(at[1]) + '"]'); if (el) { el.focus(); if (el.select && el.type === 'text') el.select(); } }
    }, 0);
  });
  $('list').addEventListener('click', function (e) {
    if (!e.target.closest('[data-open]')) return;
    var key = e.target.closest('tr').dataset.key, id = tab + '|' + key;
    if (dels[id]) { delete dels[id]; render(); return; }
    editor(tab, rows(tab).filter(function (x) { return x._key === key; })[0]);
  });
  $('add').onclick = function () {
    var r = { _key: 'new' + (++newId), _new: true };
    T[tab].f.forEach(function (f) { if (DEFAULTS[f[0]]) r[f[0]] = DEFAULTS[f[0]]; });
    if (tab === 'Consumption') r.stage_code = $('stage-filter').value;
    if (tab === 'Stages') r.active = 'FALSE';
    if (T[tab].f.indexOf(SORT) !== -1) r.sort_order = String(rows(tab).length + 1);
    editor(tab, r, true);
  };
  dlg.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) dlg.close(); });
  $('save').onclick = function () { save(); };
  $('undo').onclick = function () {
    open('<h2>التراجع عن ' + total() + ' تعديل؟</h2><p>التعديلات اللي لسه ما اتحفظتش هتتلغي.</p><div class="dlg-btns"><button class="btn main" data-close>رجوع</button><button class="btn risk" id="yes">تراجع عن الكل</button></div>');
    $('yes').onclick = function () { edits = {}; adds = []; dels = {}; dlg.close(); render(); };
  };
  $('reload').onclick = function () { load(); };
  $('logout').onclick = function () { edits = {}; adds = []; dels = {}; D = null; showLogin(); };
  window.addEventListener('beforeunload', function (e) { if (D && total()) e.preventDefault(); });

  if (token) load(); else showLogin();
})();
