/* Plainhand site: sections below the hero.
   Each section has one motion idea. Everything lands in its end state under reduced motion,
   and every section is complete without JavaScript. DOM is built with createElement only. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  /* reduced motion turned on part way */
  function onReduce(finish) { reduce.addEventListener('change', function () { if (reduce.matches) finish(); }); }
  var IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  function $(id) { return document.getElementById(id); }
  /* ---------- fixed bar: shown once the hero has gone; marks the section in view ---------- */
  var bar = $('bar'), stage = $('stage');
  if (bar && stage && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      var hidden = !entries[0].isIntersecting;
      bar.classList.toggle('show', hidden);
      bar.toggleAttribute('inert', !hidden);
    }, { rootMargin: '-120px 0px 0px 0px' }).observe(stage);
    bar.setAttribute('inert', '');
    var links = Array.prototype.slice.call(bar.querySelectorAll('nav a'));
    var sio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) {
          var on = a.getAttribute('href') === '#' + e.target.id;
          a.classList.toggle('on', on);
          if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    links.forEach(function (a) { var t = document.querySelector(a.getAttribute('href')); if (t) sio.observe(t); });
    sio.observe($('close')); // No section link is current on the closing page.
  }

  /* ---------- platform keys ---------- */
  if (!IS_MAC) {
    Array.prototype.forEach.call(document.querySelectorAll('.caps kbd'), function (k) {
      k.textContent = { '⌘': 'Ctrl', '⇧': 'Shift', '⌥': 'Alt' }[k.textContent] || k.textContent;
    });
  }

  /* ---------- 01: live demo ---------- */
  var demo = $('demo'), src = $('demoSrc'), out = $('demoOut');
  var btnEdit = $('demoEdit'), btnRead = $('demoRead'), count = $('demoCount');
  var download = $('demoDownload');
  var title = $('sync-title'), hint = $('demoHint'), originalHint = hint.textContent;
  // Only echo the sample. A visitor's own text stays inside the editor.
  function updatePrompt(note) {
    var sample = note.startsWith('# Field notes\n') && /^## Tomorrow\s*$/m.test(note);
    var noon = sample && out.querySelector('.edit-passage')?.textContent === 'Meet at noon.';
    var time = sample ? (noon ? 'noon.' : 'dawn?') : 'notes.';
    if (title.lastElementChild.textContent === time) return;
    title.firstElementChild.textContent = sample ? 'Meet at ' : 'Your ';
    title.lastElementChild.textContent = time;
    // Keep the instructions the same height through the sample edit. A shorter
    // success message here shifted the entire window by one line.
    hint.textContent = sample ? originalHint : 'Try your own Markdown. Download a copy before you leave this tab.';
  }
  // Bound the work on each keystroke, never the note a visitor can take away.
  var previewLimit = 24000;
  var starts = [], renderedSource;
  var ALLOWED = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, STRONG: 1, EM: 1, DEL: 1, CODE: 1, PRE: 1, UL: 1, OL: 1, LI: 1,
    BLOCKQUOTE: 1, A: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1, HR: 1, BR: 1, INPUT: 1 };
  /* Marked's HTML is parsed into an inert document, then only whitelisted nodes are rebuilt. */
  function clean(node, into) {
    Array.prototype.forEach.call(node.childNodes, function (n) {
      if (n.nodeType === 3) { into.appendChild(document.createTextNode(n.nodeValue)); return; }
      if (n.nodeType !== 1) return;
      var tag = n.tagName;
      if (!ALLOWED[tag]) { clean(n, into); return; }
      if (tag === 'INPUT' && n.getAttribute('type') !== 'checkbox') return;
      var e = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        var href = n.getAttribute('href') || '';
        if (/^(https?:|#)/i.test(href)) { e.href = href; e.rel = 'noopener noreferrer'; if (href.charAt(0) !== '#') e.target = '_blank'; }
      }
      if (tag === 'INPUT') { e.type = 'checkbox'; e.disabled = true; e.checked = n.hasAttribute('checked'); }
      if ((tag === 'TH' || tag === 'TD') && /^(left|center|right)$/.test(n.getAttribute('align') || '')) e.style.textAlign = n.getAttribute('align');
      clean(n, e);
      into.appendChild(e);
    });
  }
  function previewUnavailable() {
    starts = [];
    if (count) count.textContent = '';
    out.textContent = 'The demo can’t preview this note. Download the full file and open it in Plainhand.';
  }
  function render() {
    if (src.value === renderedSource) return;
    renderedSource = src.value;
    // Save the source exactly as typed, independently of Reader's formatting.
    if (download.href) URL.revokeObjectURL(download.href);
    var empty = !src.value.trim();
    download.hidden = empty || src.value === src.defaultValue;
    if (download.hidden) download.removeAttribute('href');
    else download.href = URL.createObjectURL(new Blob([src.value], { type: 'text/markdown;charset=utf-8' }));
    if (!window.marked || !out) return;
    if (src.value.length > previewLimit) return previewUnavailable();
    var html = '', offset = 0;
    starts = [];
    try {
      var tokens = window.marked.lexer(src.value);
      tokens.forEach(function (token) {
        if (token.type !== 'space') starts.push(offset);
        offset += token.raw.length;
      });
      // Tabs and reference definitions can change the lexer's source offsets.
      if (offset !== src.value.length) starts = [];
      html = window.marked.parser(tokens);
    } catch (e) { return previewUnavailable(); }
    var parsed = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    var frag = document.createDocumentFragment();
    clean(parsed.body, frag);
    out.replaceChildren(frag);
    // Identify the sample passage by its section, independent of the visitor's
    // edit. Keep arbitrary notes and their links intact.
    if (src.value.startsWith('# Field notes\n') && starts.length === out.children.length) {
      var tomorrow = Array.from(out.children).find(function (el) {
        return el.tagName === 'H2' && el.textContent === 'Tomorrow';
      });
      var sentence = tomorrow && tomorrow.nextElementSibling;
      if (sentence && sentence.tagName === 'P' && !sentence.querySelector('a,input')) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'edit-passage';
        button.setAttribute('aria-label', 'Edit “' + sentence.textContent + '”');
        button.append.apply(button, Array.from(sentence.childNodes));
        sentence.appendChild(button);
      }
    }
    var words = (out.textContent.match(/\S+/g) || []).length;
    if (count) count.textContent = words + (words === 1 ? ' word' : ' words');
    if (empty) out.textContent = 'Choose Edit and write a line to see it here.';
  }
  // Measure wrapped Markdown only when switching views. The mirror never
  // receives HTML or participates in editing, selection or downloads.
  function sourceBlocks() {
    var mirror = document.createElement('div');
    mirror.className = 'win-measure';
    mirror.style.width = src.clientWidth + 'px';
    var text = mirror.appendChild(document.createTextNode(src.value));
    src.parentElement.appendChild(mirror);
    var range = document.createRange(), top = mirror.getBoundingClientRect().top;
    var positions = starts.map(function (start) {
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      return range.getBoundingClientRect().top - top;
    });
    mirror.remove();
    return positions;
  }
  function blocks(view) {
    if (!starts.length || starts.length !== out.children.length) return [];
    if (view === src) return sourceBlocks();
    var top = out.getBoundingClientRect().top - out.scrollTop;
    return Array.from(out.children, function (node) { return node.getBoundingClientRect().top - top; });
  }
  function position(view) {
    var max = view.scrollHeight - view.clientHeight;
    if (!max || view.scrollTop <= 1) return { fraction: 0 };
    if (view.scrollTop >= max - 1) return { fraction: 1 };
    var middle = view.scrollTop + view.clientHeight / 2;
    var tops = blocks(view);
    if (tops.length < 2) return { fraction: view.scrollTop / max };
    var index = 0;
    while (index + 1 < tops.length && tops[index + 1] <= middle) index++;
    var end = tops[index + 1] || view.scrollHeight;
    return { index: index, within: (middle - tops[index]) / Math.max(1, end - tops[index]) };
  }
  function restore(view, anchor) {
    if ('fraction' in anchor) return (view.scrollHeight - view.clientHeight) * anchor.fraction;
    var tops = blocks(view), start = tops[anchor.index];
    var end = tops[anchor.index + 1] || view.scrollHeight;
    return start + anchor.within * (end - start) - view.clientHeight / 2;
  }
  if (demo && src && out) {
    // Changing the prompt on blur can move Reader between touch down and
    // click. Refresh it once the view is chosen or the browser restores it.
    var preview = function () { render(); updatePrompt(src.value); };
    preview();
    src.addEventListener('input', render);
    // Back can restore the textarea after initial render without firing input.
    window.addEventListener('pageshow', preview);
    var srcTop = 0, readerTop = 0, passage = null;
    var setView = function (reading) {
      if (reading === !$('demoPage').hidden) return;
      if (reading) preview();
      var unchanged = !reading && out.scrollTop === readerTop;
      var anchor = unchanged ? null : position(reading ? src : out);
      if (reading) srcTop = src.scrollTop;
      $('demoSrcPane').hidden = reading; $('demoPage').hidden = !reading;
      if (reading) {
        if (passage && starts.length && starts.length === out.children.length) {
          // Use the new caret position so that inserted paragraphs count too.
          var index = starts.findLastIndex(function (start) { return start <= src.selectionStart; });
          if (index >= 0) out.scrollTop = blocks(out)[index] - passage.offset;
          else out.scrollTop = restore(out, anchor);
        } else out.scrollTop = restore(out, anchor);
        passage = null;
        readerTop = out.scrollTop;
      } else src.scrollTop = unchanged ? srcTop : restore(src, anchor);
      btnEdit.parentElement.classList.toggle('reading', reading);
      btnEdit.classList.toggle('on', !reading); btnRead.classList.toggle('on', reading);
      btnEdit.setAttribute('aria-pressed', String(!reading)); btnRead.setAttribute('aria-pressed', String(reading));
    };
    function editPassage(target) {
      if (!starts.length || starts.length !== out.children.length || target.closest('a,input')) return;
      var block = target;
      while (block && block.parentElement !== out) block = block.parentElement;
      if (!block) return;
      var index = Array.prototype.indexOf.call(out.children, block);
      var offset = block.getBoundingClientRect().top - out.getBoundingClientRect().top;
      var start = starts[index], end = starts[index + 1];
      var raw = src.value.slice(start, end);
      // Select the marked time regardless of its wording. If the visitor
      // removed the emphasis, select the paragraph instead.
      var sample = block.querySelector('.edit-passage');
      var time = sample && /(\*\*|__)([^\n]+?)\1/.exec(raw);
      passage = { offset: offset };
      setView(false);
      src.focus({ preventScroll: true });
      var caret = start + (time ? time.index + time[1].length : 0);
      src.setSelectionRange(caret, caret + (time ? time[2].length : sample ? raw.trimEnd().length : 0));
      src.scrollTop = sourceBlocks()[index] - offset;
    }
    out.addEventListener('click', function (e) {
      if (e.target.closest('.edit-passage')) editPassage(e.target);
    });
    out.addEventListener('dblclick', function (e) {
      if (!e.target.closest('button')) editPassage(e.target);
    });
    src.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      setView(true);
      out.focus({ preventScroll: true });
    });
    btnEdit.addEventListener('click', function () { setView(false); });
    btnRead.addEventListener('click', function () { setView(true); });
  }

  /* ---------- 02: keycaps press as each row crosses the middle ---------- */
  var rows = Array.prototype.slice.call(document.querySelectorAll('.verbs li'));
  function press(li) {
    li.classList.remove('press'); void li.offsetWidth; li.classList.add('press');
    setTimeout(function () { li.classList.remove('press'); }, 180);
  }
  if (!reduce.matches && 'IntersectionObserver' in window) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting && !reduce.matches) press(e.target); });
    }, { rootMargin: '-49% 0px -49% 0px' });
    rows.forEach(function (li) { cio.observe(li); });
  }

  /* ---------- 03: re-set the page in a theme, revealed from the click point ---------- */
  var swatches = Array.prototype.slice.call(document.querySelectorAll('.sw'));
  var reset = $('themeReset');
  var point = null;
  function applyTheme(name) {
    var returnTo = reset && reset.matches(':focus-visible') && document.querySelector('.sw[aria-pressed="true"]');
    if (name) root.setAttribute('data-theme', name); else root.removeAttribute('data-theme');
    swatches.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-theme') === name)); });
    if (reset) reset.hidden = !name;
    if (returnTo) returnTo.focus();
  }
  function switchTheme(name) {
    if (reduce.matches || typeof document.startViewTransition !== 'function' || !point) { applyTheme(name); return; }
    var x = point.x, y = point.y;
    var r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    var t = document.startViewTransition(function () { applyTheme(name); });
    t.ready.then(function () {
      root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 680, easing: 'cubic-bezier(.16,1,.3,1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(function () {});
  }
  swatches.forEach(function (b) {
    b.addEventListener('pointerdown', function (e) { point = { x: e.clientX, y: e.clientY }; });
    b.addEventListener('click', function (e) {
      if (!e.detail) { var r = b.getBoundingClientRect(); point = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
      var name = b.getAttribute('data-theme');
      switchTheme(root.getAttribute('data-theme') === name ? null : name);
    });
  });
  if (reset) reset.addEventListener('click', function () {
    var r = reset.getBoundingClientRect(); point = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    switchTheme(null);
  });

  /* ---------- close: scroll sets the mark again, the night front crosses the page ---------- */
  var close = $('close'), night = $('closeNight'), stars = $('closeStars');
  if (close && night && stars) {
    var raf = 0, active = false;
    var clipFor = function (T, W, H) {
      var k = 2 * T, pts = [[0, 0], [W, 0], [W, H], [0, H]], res = [];
      /* the front rises from the bottom-right corner, like a page turning over */
      var f = function (q) { return (W - q[0]) / W + (H - q[1]) / H - k; };
      for (var i = 0; i < 4; i++) {
        var a = pts[i], b = pts[(i + 1) % 4], fa = f(a), fb = f(b);
        if (fa <= 0) res.push(a);
        if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { var u = fa / (fa - fb); res.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
      }
      if (res.length < 3) return 'polygon(0 0,0 0,0 0)';
      return 'polygon(' + res.map(function (q) { return Math.round(q[0]) + 'px ' + Math.round(q[1]) + 'px'; }).join(',') + ')';
    };
    var paint = function () {
      raf = 0;
      if (reduce.matches) { stars.style.setProperty('--e', '1'); night.style.clipPath = 'none'; return; }
      var r = close.getBoundingClientRect(), vh = innerHeight;
      var p = Math.min(1, Math.max(0, (vh * 0.6 - r.top) / (vh * 0.6 + 40)));
      var e = p * p * (3 - 2 * p);
      stars.style.setProperty('--e', e.toFixed(4));
      night.style.clipPath = p >= 1 ? 'none' : clipFor(-0.04 + e * 1.08, r.width, r.height);
    };
    var onScroll = function () { if (active && !raf) raf = requestAnimationFrame(paint); };
    if (reduce.matches) paint();
    else {
      stars.style.setProperty('--e', '0');
      onReduce(paint);
      new IntersectionObserver(function (en) { active = en[0].isIntersecting; if (active) onScroll(); }).observe(close);
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll);
    }
  }
})();
