(function () {
  'use strict';

  // Cookie notice
  var notice = document.getElementById('cookie-notice');
  if (notice) {
    var seen = false;
    try { seen = localStorage.getItem('cookieNoticeSeen') === '1'; } catch (e) {}
    if (!seen) notice.hidden = false;
    var ok = document.getElementById('cookie-ok');
    if (ok) {
      ok.addEventListener('click', function () {
        notice.hidden = true;
        try { localStorage.setItem('cookieNoticeSeen', '1'); } catch (e) {}
      });
    }
  }

  // Limit how many tags can be picked
  document.querySelectorAll('.tag-picker').forEach(function (picker) {
    var max = parseInt(picker.getAttribute('data-max'), 10) || 3;
    var boxes = picker.querySelectorAll('input[type="checkbox"]');
    function update() {
      var checked = picker.querySelectorAll('input:checked').length;
      boxes.forEach(function (b) { b.disabled = !b.checked && checked >= max; });
    }
    boxes.forEach(function (b) { b.addEventListener('change', update); });
    update();
  });

  // Character counters
  document.querySelectorAll('[data-counter]').forEach(function (field) {
    var out = document.getElementById(field.getAttribute('data-counter'));
    if (!out) return;
    function update() { out.textContent = field.value.length; }
    field.addEventListener('input', update);
    update();
  });

  // Auto-submit sort dropdowns
  document.querySelectorAll('select[data-autosubmit]').forEach(function (sel) {
    sel.addEventListener('change', function () { sel.form.submit(); });
  });

  // Confirm destructive admin actions
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault();
    });
  });

  // Training cost calculator
  var calc = document.getElementById('cost-calc');
  if (calc) {
    var money = function (n) {
      return '$' + n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    var num = function (name, min, max, fallback) {
      var v = parseFloat(calc.elements[name].value);
      if (!isFinite(v)) return fallback;
      return Math.min(max, Math.max(min, v));
    };
    var set = function (id, text) { document.getElementById(id).textContent = text; };
    var updateCalc = function () {
      var price = num('price', 0, 100000, NaN);
      var freq = num('freq', 0, 14, 0);
      var weeks = Math.round(num('weeks', 1, 520, 12));
      var people = Math.round(num('people', 1, 10, 1));
      var discount = num('discount', 0, 90, 0) / 100;
      var tax = num('tax', 0, 25, 0) / 100;
      var ready = isFinite(price) && price > 0;
      document.getElementById('calc-empty').hidden = ready;
      document.getElementById('calc-out').hidden = !ready;
      document.getElementById('calc-compare').hidden = !ready;
      if (!ready) return;

      var perSession = (price * (1 - discount) * (1 + tax)) / people;
      var costs = function (f) {
        var week = perSession * f;
        return { week: week, month: (week * 52) / 12, total: week * weeks };
      };
      var c = costs(freq);
      set('out-session', money(perSession));
      set('out-week', money(c.week));
      set('out-month', money(c.month));
      set('out-total', money(c.total));
      set('out-count', String(Math.round(freq * weeks * 10) / 10));
      set('out-year', money(c.week * 52));

      var body = document.getElementById('calc-compare-body');
      body.textContent = '';
      [0.25, 0.5, 1, 2, 3].forEach(function (f) {
        var row = document.createElement('tr');
        var label = f === 0.25 ? '0.25 (monthly)' : f === 0.5 ? '0.5 (every other week)' : String(f);
        var k = costs(f);
        [label + (f === freq ? ' (your plan)' : ''), money(k.month), money(k.total)].forEach(function (text) {
          var cell = document.createElement('td');
          cell.textContent = text;
          row.appendChild(cell);
        });
        body.appendChild(row);
      });
    };
    calc.addEventListener('input', updateCalc);
    calc.addEventListener('submit', function (e) { e.preventDefault(); });
    updateCalc();
  }
})();
