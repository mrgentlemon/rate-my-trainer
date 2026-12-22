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

  // Copy text and briefly confirm on the button
  function flashButton(btn, text) {
    if (!btn.getAttribute('data-label')) btn.setAttribute('data-label', btn.innerHTML);
    btn.textContent = text;
    btn.setAttribute('data-copied', '');
    clearTimeout(btn._flash);
    btn._flash = setTimeout(function () {
      btn.innerHTML = btn.getAttribute('data-label');
      btn.removeAttribute('data-copied');
    }, 2000);
  }
  function copyText(text, btn) {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(area);
      if (ok) flashButton(btn, 'Link copied!');
      else window.prompt('Copy this link:', text);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { flashButton(btn, 'Link copied!'); }, fallback);
    } else {
      fallback();
    }
  }
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () { copyText(btn.getAttribute('data-copy'), btn); });
  });

  // Share: the phone's share sheet where available, otherwise copy the link
  document.querySelectorAll('[data-share]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var url = btn.getAttribute('data-share');
      if (navigator.share) {
        navigator.share({ title: btn.getAttribute('data-share-title') || document.title, text: btn.getAttribute('data-share-text') || '', url: url })
          .catch(function (e) { if (!e || e.name !== 'AbortError') copyText(url, btn); });
      } else {
        copyText(url, btn);
      }
    });
  });

  document.querySelectorAll('[data-print]').forEach(function (btn) {
    btn.addEventListener('click', function () { window.print(); });
  });

  // Shareable card: draw PNG versions on a canvas
  var cardDataEl = document.getElementById('card-data');
  var canvasOk = !!document.createElement('canvas').toBlob;
  if (cardDataEl && canvasOk) {
    var card = JSON.parse(cardDataEl.textContent);
    var qrRows = card.qr.split(',');
    var ACCENT = '#c6f432', BG = '#0b0d10', TEXT = '#e8eaed', MUTED = '#9aa3af', DIM = '#353b47';
    var FONT = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

    var drawQr = function (ctx, x, y, size, quiet) {
      // Whole-pixel modules keep edges crisp, so scanners read every module cleanly
      var n = qrRows.length + quiet * 2;
      var m = Math.floor(size / n);
      var off = Math.floor((size - m * n) / 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = BG;
      qrRows.forEach(function (row, r) {
        for (var c = 0; c < row.length; c++) {
          if (row.charAt(c) === '1') ctx.fillRect(x + off + (c + quiet) * m, y + off + (r + quiet) * m, m, m);
        }
      });
    };
    var roundRect = function (ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    var fitText = function (ctx, text, weight, size, maxWidth) {
      do { ctx.font = weight + ' ' + size + 'px ' + FONT; size -= 2; } while (ctx.measureText(text).width > maxWidth && size > 12);
    };
    var save = function (canvas, name) {
      canvas.toBlob(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }, 'image/png');
    };

    // 3.5 x 2 inches at 300 dpi
    var drawCard = function () {
      var W = 1050, H = 600;
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      var glow = ctx.createRadialGradient(W, 0, 0, W, 0, W * 0.75);
      glow.addColorStop(0, 'rgba(198, 244, 50, 0.16)');
      glow.addColorStop(1, 'rgba(198, 244, 50, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(0, 0, 16, H);

      var left = 72, textMax = 560;
      ctx.textBaseline = 'alphabetic';
      ctx.font = '800 30px ' + FONT;
      ctx.fillStyle = TEXT; ctx.fillText('Rate', left, 82);
      var x = left + ctx.measureText('Rate').width;
      ctx.fillStyle = ACCENT; ctx.fillText('My', x, 82);
      x += ctx.measureText('My').width;
      ctx.fillStyle = TEXT; ctx.fillText('Trainer', x, 82);

      fitText(ctx, card.name, '800', 66, textMax);
      ctx.fillStyle = TEXT; ctx.fillText(card.name, left, 186);
      fitText(ctx, card.specialty, '600', 32, textMax);
      ctx.fillStyle = ACCENT; ctx.fillText(card.specialty, left, 232);
      fitText(ctx, card.location, '400', 27, textMax);
      ctx.fillStyle = MUTED; ctx.fillText(card.location, left, 272);

      if (card.score) {
        ctx.font = '800 104px ' + FONT;
        ctx.fillStyle = ACCENT; ctx.fillText(card.score, left, 430);
        var sx = left + ctx.measureText(card.score).width + 26;
        ctx.font = '36px ' + FONT;
        var stars = '★★★★★', sw = ctx.measureText(stars).width;
        ctx.fillStyle = DIM; ctx.fillText(stars, sx, 378);
        ctx.save();
        ctx.beginPath(); ctx.rect(sx, 330, sw * card.stars, 60); ctx.clip();
        ctx.fillStyle = ACCENT; ctx.fillText(stars, sx, 378);
        ctx.restore();
        fitText(ctx, card.reviewLine, '400', 25, textMax - (sx - left));
        ctx.fillStyle = MUTED; ctx.fillText(card.reviewLine, sx, 422);
        var tx = left;
        ctx.font = '600 23px ' + FONT;
        card.tags.forEach(function (tag) {
          var w = ctx.measureText(tag).width + 36;
          if (tx + w > left + textMax) return;
          ctx.strokeStyle = 'rgba(198, 244, 50, 0.45)'; ctx.lineWidth = 2;
          roundRect(ctx, tx, 476, w, 44, 22); ctx.stroke();
          ctx.fillStyle = ACCENT; ctx.fillText(tag, tx + 18, 506);
          tx += w + 12;
        });
      } else {
        ctx.font = '700 34px ' + FONT;
        ctx.fillStyle = TEXT; ctx.fillText('New on Rate My Trainer', left, 420);
        fitText(ctx, card.reviewLine, '400', 26, textMax);
        ctx.fillStyle = MUTED; ctx.fillText(card.reviewLine, left, 462);
      }

      var qs = 300, qx = W - qs - 64, qy = 86;
      ctx.save(); roundRect(ctx, qx, qy, qs, qs, 18); ctx.clip();
      drawQr(ctx, qx, qy, qs, 2);
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.font = '600 25px ' + FONT;
      ctx.fillStyle = TEXT; ctx.fillText(card.caption, qx + qs / 2, qy + qs + 48);
      ctx.font = '400 20px ' + FONT;
      ctx.fillStyle = MUTED; ctx.fillText(card.url, qx + qs / 2, qy + qs + 80);
      return cv;
    };

    var withFonts = function (fn) {
      var ready = document.fonts && document.fonts.load
        ? Promise.all(['400', '600', '700', '800'].map(function (w) { return document.fonts.load(w + ' 40px Inter'); }))
        : Promise.resolve();
      ready.then(fn, fn);
    };

    var cardBtn = document.querySelector('[data-download-card]');
    if (cardBtn) {
      cardBtn.hidden = false;
      cardBtn.addEventListener('click', function () {
        withFonts(function () { save(drawCard(), card.file + '-card.png'); });
      });
    }
    var qrBtn = document.querySelector('[data-download-qr]');
    if (qrBtn) {
      qrBtn.hidden = false;
      qrBtn.addEventListener('click', function () {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 1200;
        drawQr(cv.getContext('2d'), 0, 0, 1200, 4);
        save(cv, card.file + '-qr.png');
      });
    }
  }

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
