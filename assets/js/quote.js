/*
 * quote.js — صفحة عرض السعر: quote.html?n=رقم_العرض&t=الرمز_السري
 * البيانات تأتي من النسخة الثابتة المحفوظة وقت الإصدار (لا تتغير بتحديث الأسعار).
 * فيها: طلب التعاقد، واتساب برسالة جاهزة، والطباعة أو الحفظ PDF.
 */
(function () {
  'use strict';
  var root = document.querySelector('[data-quote-root]');
  if (!root) return;
  var qs = new URLSearchParams(location.search);
  var n = qs.get('n') || '', t = qs.get('t') || '';

  function fail(msg) {
    root.querySelector('[data-loading]').hidden = true;
    var el = root.querySelector('[data-quote-error]');
    el.innerHTML = esc(msg) + ' <a href="calculator.html">احسب التكلفة من جديد</a>';
    el.hidden = false;
  }

  /**
   * متصفحات فيسبوك وإنستجرام الداخلية لا تدعم الطباعة (window.print لا يفعل شيئاً)،
   * فنفتح الصفحة في المتصفح الأساسي (أندرويد) أو نشرح الخطوة وننسخ الرابط (آيفون).
   */
  function printQuote() {
    var ua = navigator.userAgent;
    var android = /Android/i.test(ua);
    var inApp = /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly/i.test(ua) || (android && /; wv\)/.test(ua));
    if (!inApp && typeof window.print === 'function') return window.print();
    var box = root.querySelector('[data-print-help]');
    box.innerHTML = '<strong>لحفظ العرض PDF افتحه في متصفح الموبايل</strong><p>' +
      (android ? 'اضغط «فتح في Chrome»، وبعدها «طباعة / حفظ PDF».'
        : 'اضغط على قائمة النقاط (…) ثم «فتح في المتصفح»، أو انسخ الرابط وافتحه في Safari، وبعدها اضغط «طباعة / حفظ PDF».') + '</p>' +
      (android ? '<a class="btn btn-primary btn-sm" href="intent://' + esc(location.href.replace(/^https?:\/\//, '')) + '#Intent;scheme=https;package=com.android.chrome;end">فتح في Chrome</a> ' : '') +
      '<button type="button" class="btn btn-outline btn-sm" data-copy>نسخ الرابط</button>';
    box.hidden = false;
    box.querySelector('[data-copy]').addEventListener('click', function (e) {
      var btn = e.target, done = function () { btn.textContent = 'تم النسخ ✓'; };
      var manual = function () { window.prompt('انسخ الرابط:', location.href); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(done, manual);
      else manual();
    });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // الهيدر والفوتر وواتساب من بيانات الموقع
  loadSite(function () {}, function () {});

  if (!n || !t) return fail('رابط عرض السعر غير مكتمل.');
  api('quote', { n: n, t: t }).then(function (r) {
    if (!r.ok) return fail(r.error);
    render(r);
  });

  function render(r) {
    var q = r.quote, cur = q.currency, b = q.building;
    var name = r.project_name || '';
    var stageNames = q.stages.map(function (s) { return s.name; }).join('، ');
    var waText = 'مرحباً ' + name + '،\nبخصوص عرض السعر رقم ' + q.number + '\n' +
      'المنطقة: ' + q.area.name + '\n' +
      'المساحة: ' + num(b.total_built_area) + ' م²' + (b.model_name ? ' (' + b.model_name + ')' : '') + '\n' +
      'المراحل: ' + stageNames + '\n' +
      'الإجمالي: ' + formatMoney(q.total, cur);
    var wa = waLink(r.whatsapp_number, waText);
    document.title = 'عرض سعر ' + q.number + (name ? ' | ' + name : '');

    var rows = q.stages.map(function (s, i) {
      return '<tr><td>' + (i + 1) + '</td><td><strong>' + esc(s.name) + '</strong>' +
        (s.description ? '<div class="muted small">' + esc(s.description) + '</div>' : '') +
        (s.scope && s.scope.length ? '<ul class="scope">' + s.scope.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="stage-meta small"><span>أساس الحساب: ' + (s.basis === 'lump_sum' ? 'مقطوعية' : esc(s.basis_label) + ' ' + num(s.basis_qty) + ' م²') + '</span>' +
        (s.duration_days ? '<span>المدة التقديرية: ' + s.duration_days + ' يوم</span>' : '') + '</div></td>' +
        '<td class="num">' + formatMoney(s.price, cur) + '</td></tr>';
    }).join('');

    var kv = function (k, v) { return '<tr><th>' + k + '</th><td>' + v + '</td></tr>'; };
    var building =
      (b.land_area ? kv('مساحة الأرض', num(b.land_area) + ' م²') : '') +
      (b.building_length && b.building_width ? kv('أبعاد المبنى', num(b.building_length) + ' × ' + num(b.building_width) + ' م') : '') +
      kv('مساحة الدور الأرضي', num(b.ground_floor_area) + ' م²') +
      kv('الأدوار المتكررة', b.typical_floors_count + (b.typical_floors_count ? ' (إجمالي ' + num(b.typical_floors_area) + ' م²)' : '')) +
      kv('إجمالي المساحة المبنية', num(b.total_built_area) + ' م²');

    var canContract = !q.contract_requested && !q.expired && !q.cancelled;
    var html =
      (q.expired && !q.contract_requested ? '<div class="alert warn no-print">انتهت صلاحية هذا العرض في <span dir="ltr">' + esc(q.expiry) + '</span>. <a href="calculator.html">احسب من جديد</a> للحصول على عرض بالأسعار الحالية.</div>' : '') +
      (q.cancelled ? '<div class="alert warn no-print">هذا العرض ملغي.</div>' : '') +
      '<article class="quote-doc">' +
      '<header class="quote-head"><div><img src="assets/img/logo.svg" alt="" width="44" height="44"><strong>' + esc(name) + '</strong>' +
      (r.phone ? '<div class="muted small">هاتف: <span dir="ltr">' + esc(r.phone) + '</span></div>' : '') + '</div>' +
      '<div class="quote-meta"><h1>عرض سعر</h1><table>' +
      '<tr><th>رقم العرض</th><td dir="ltr">' + esc(q.number) + '</td></tr>' +
      '<tr><th>تاريخ الإصدار</th><td>' + esc(q.issued.slice(0, 10)) + '</td></tr>' +
      '<tr><th>صالح حتى</th><td>' + esc(q.expiry) + '</td></tr></table></div></header>' +
      (q.demo_mode ? '<p class="demo-stamp">عرض استرشادي — الأسعار مبدئية تحت المراجعة وغير ملزمة لحين اعتمادها</p>' : '') +
      '<section class="quote-block two-col"><div><h3>العميل</h3><p>' + esc(q.customer.name) + '<br><span dir="ltr">' + esc(q.customer.phone) + '</span></p>' +
      '<h3>المنطقة</h3><p>' + esc(q.area.name) + '</p></div>' +
      '<div><h3>' + (b.mode === 'model' ? 'النموذج: ' + esc(b.model_name) : 'بيانات المبنى') + '</h3><table class="kv">' + building + '</table></div></section>' +
      '<section class="quote-block"><h3>المراحل والأسعار</h3><table class="quote-table">' +
      '<thead><tr><th>#</th><th>المرحلة ونطاق الأعمال</th><th>السعر</th></tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr><th colspan="2">الإجمالي النهائي</th><th class="num total">' + formatMoney(q.total, cur) + '</th></tr>' +
      (q.duration_days ? '<tr><td colspan="3" class="muted small">المدة التقديرية الإجمالية: ' + q.duration_days + ' يوم تقريباً (عند التنفيذ المتتالي للمراحل).</td></tr>' : '') +
      '</tfoot></table></section>' +
      '<section class="guarantee"><strong>ضمان السعر النهائي</strong><p>' + esc(q.guarantee_text) + '</p></section>' +
      '<footer class="quote-foot muted small">العرض صالح حتى <span dir="ltr">' + esc(q.expiry) + '</span>. مرجع بيانات التسعير: v' + esc(q.pricing_version) + '.' +
      (q.customer.notes ? '<br>ملاحظات العميل: ' + esc(q.customer.notes) : '') + '</footer></article>' +
      '<div class="quote-actions no-print">' +
      (q.contract_requested ? '<div class="alert ok">تم استلام طلب التعاقد' + (q.contract_date ? ' بتاريخ <span dir="ltr">' + esc(q.contract_date) + '</span>' : '') + '. سنتواصل معك لتحديد موعد المعاينة.</div>' : '') +
      (canContract ? '<button class="btn btn-primary btn-lg" data-contract>طلب التعاقد</button>' : '') +
      (wa ? '<a class="btn btn-wa btn-lg" href="' + esc(wa) + '" target="_blank" rel="noopener">تواصل عبر واتساب</a>' : '') +
      '<button class="btn btn-outline btn-lg" data-print>طباعة / حفظ PDF</button>' +
      '<div class="alert warn" data-print-help hidden></div>' +
      '<p class="form-msg" data-msg></p>' +
      '<p class="muted small">احتفظ برابط هذه الصفحة؛ يمكنك الرجوع إليها في أي وقت خلال مدة الصلاحية.</p></div>';

    root.innerHTML = html;
    root.querySelector('[data-print]').addEventListener('click', printQuote);
    var btn = root.querySelector('[data-contract]');
    if (btn) btn.addEventListener('click', function () {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'جارٍ الإرسال…';
      var msg = root.querySelector('[data-msg]');
      api('contract', null, { n: n, t: t }).then(function (res) {
        if (res.ok) {
          btn.outerHTML = '<div class="alert ok">تم استلام طلب التعاقد. سنتواصل معك لتحديد موعد المعاينة ومراجعة المستندات.</div>';
          msg.textContent = '';
        } else {
          btn.disabled = false;
          btn.textContent = 'طلب التعاقد';
          msg.textContent = res.error;
          msg.className = 'form-msg error';
        }
      });
    });
  }
})();
