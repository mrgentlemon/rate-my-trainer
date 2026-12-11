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
})();
