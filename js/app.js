/* Christmas Kindness Adventure: main app (plain JS, no build step, works from file://). */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG || {};
  var ROSTER = window.ROSTER || { teachers: [], students: [] };
  var STORIES = window.STORIES || {};
  var S = window.StoryLib, R = window.RosterUtil, M = window.Matcher;
  var KEY = 'cka.v1';
  var params = new URLSearchParams(location.search);
  var PREVIEW = params.get('preview') === '1';
  var FAKE_TODAY = params.get('today'); // testing only, e.g. ?today=2026-12-23
  var app = document.getElementById('app');

  var ORN_COLORS = ['#d64545', '#8a4fc7', '#e0a526', '#3a6fc4'];
  var VALUE_ICONS = { love: '💗', compassion: '💗', steadfast: '🪨', fearless: '🦁', strength: '💪' };

  /* ---------- storage ---------- */
  function loadState() {
    var st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    st = st || {};
    st.profiles = st.profiles || [];
    st.deviceId = st.deviceId || ('dev-' + Math.random().toString(36).slice(2, 10));
    return st;
  }
  var state = loadState();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  save();

  function profile(id) { return state.profiles.filter(function (p) { return p.id === id; })[0]; }
  function activeProfile() { return profile(state.activeId); }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function smart(s) { return String(s).replace(/(^|[\s(\[—-])"/g, '$1\u201C').replace(/"/g, '\u201D').replace(/(^|[\s(\[—-])'/g, '$1\u2018').replace(/'/g, '\u2019'); }
  function h(html, immersive) {
    document.body.classList.toggle('immersive', !!immersive);
    app.innerHTML = html; app.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }

  function todayChicago() {
    if (FAKE_TODAY && /^\d{4}-\d{2}-\d{2}$/.test(FAKE_TODAY)) return FAKE_TODAY;
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: CFG.TIME_ZONE || 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
    return o.year + '-' + o.month + '-' + o.day;
  }
  function dateUnlocked(n) { return PREVIEW || todayChicago() >= CFG.UNLOCK_DATES[n - 1]; }
  function prettyDate(iso) { var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }); }

  function adventureOf(p) { var lv = STORIES[p.level]; return lv && lv.adventures.filter(function (a) { return a.number === p.adventure; })[0]; }
  function dayProg(p, n) { p.days = p.days || {}; return (p.days[n] = p.days[n] || { choices: {}, answers: {}, pos: 0, done: false }); }
  function studentName(p) { return p.first + (p.lastInitial ? ' ' + p.lastInitial + '.' : ''); }
  function valueIcon(v) { v = v.toLowerCase(); for (var k in VALUE_ICONS) if (v.indexOf(k) >= 0) return VALUE_ICONS[k]; return '⭐'; }
  function shortValue(v) { return v.replace(/\s*\(.*\)\s*/, '').trim(); }

  /* ---------- sync ---------- */
  Sync.init({ endpoint: CFG.SHEET_ENDPOINT || '' });
  function track(p, type, extra) {
    var adv = adventureOf(p);
    Sync.track(Object.assign({
      type: type, deviceId: state.deviceId, profileId: p.id,
      teacher: p.teacher, student: studentName(p), verified: !!p.verified, grade: p.grade, level: p.level,
      adventure: adv ? (p.adventure + ': ' + adv.title) : 'coming soon',
      preview: PREVIEW
    }, extra || {}));
    updateSyncBadge();
  }
  function updateSyncBadge() {
    var b = $('#syncBadge'); if (!b) return;
    if (!Sync.enabled()) { b.textContent = ''; b.title = 'Offline mode: progress stays on this device'; return; }
    var n = Sync.pending();
    b.textContent = n ? '☁︎ ' + n : '☁︎ ✓';
    b.title = n ? n + ' update(s) waiting to send' : 'Progress sent';
  }
  setInterval(updateSyncBadge, 5000);

  /* ---------- combobox (type-ahead that must be picked from the list) ---------- */
  function combobox(opts) {
    // opts: {input, list, source(query)->[{label, value}], onPick(item), onClear()}
    var input = opts.input, list = opts.list, items = [], active = -1;
    function render() {
      items = opts.source(input.value).slice(0, 50);
      var foot = opts.footer ? '<li class="footer" data-foot="1">' + esc(opts.footer.label) + '</li>' : '';
      if (!items.length) { list.innerHTML = '<li class="none">No matches</li>' + foot; }
      else list.innerHTML = items.map(function (it, i) {
        return '<li role="option" id="' + list.id + '-o' + i + '" data-i="' + i + '" class="' + (i === active ? 'active' : '') + '">' + esc(it.label) + '</li>';
      }).join('') + foot;
      list.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    function pick(i) {
      var it = items[i]; if (!it) return;
      input.value = it.label; list.hidden = true; input.setAttribute('aria-expanded', 'false');
      opts.onPick(it);
    }
    input.addEventListener('input', function () { active = -1; opts.onClear(); render(); });
    input.addEventListener('focus', render);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { active = Math.min(active + 1, items.length - 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); render(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (active < 0 && items.length === 1) active = 0; pick(active); e.preventDefault(); }
      else if (e.key === 'Escape') { list.hidden = true; }
    });
    list.addEventListener('mousedown', function (e) {
      if (e.target.closest('[data-foot]')) { e.preventDefault(); list.hidden = true; opts.footer.onClick(); return; }
      var li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
    input.addEventListener('blur', function () { setTimeout(function () { list.hidden = true; }, 150); });
  }

  /* ================= SCREENS ================= */

  /* ----- Who's reading? ----- */
  function showWho() {
    Narration.stop();
    if (!state.profiles.length) return showAdd();
    h('<section class="card center">' +
      '<h1>Who\u2019s reading?</h1>' +
      '<div class="readers">' + state.profiles.map(function (p) {
        var done = [1, 2, 3, 4].filter(function (n) { return p.days && p.days[n] && p.days[n].done; }).length;
        return '<button class="reader" data-id="' + p.id + '"><span class="avatar">' + esc(p.first.charAt(0).toUpperCase()) + '</span>' +
          '<span class="rname">' + esc(studentName(p)) + '</span><span class="rmeta">' + esc(p.teacher) + '</span>' +
          '<span class="rorn">' + [0, 1, 2, 3].map(function (i) { return '<i style="background:' + (i < done ? ORN_COLORS[i] : '#e6e1d6') + '"></i>'; }).join('') + '</span></button>';
      }).join('') + '</div>' +
      '<button class="btn" id="addReader">+ Add a reader</button>' +
      '<details class="manage"><summary>Grown-ups: manage readers</summary>' +
      state.profiles.map(function (p) { return '<div class="mrow">' + esc(studentName(p)) + ' <button class="linkbtn" data-say="' + p.id + '">🔊 How the name sounds' + (p.sayAs ? ' (' + esc(p.sayAs) + ')' : '') + '</button> <button class="linkbtn danger" data-del="' + p.id + '">Remove from this device</button></div>'; }).join('') +
      '</details></section>');
    $all('.reader').forEach(function (b) { b.onclick = function () { openProfile(b.dataset.id); }; });
    $('#addReader').onclick = showAdd;
    $all('[data-say]').forEach(function (b) { b.onclick = function () { showSayAs(b.dataset.say, showWho); }; });
    $all('[data-del]').forEach(function (b) {
      b.onclick = function () {
        var p = profile(b.dataset.del);
        if (confirm('Remove ' + studentName(p) + ' and their progress from this device?')) {
          state.profiles = state.profiles.filter(function (x) { return x !== p; }); save(); showWho();
        }
      };
    });
  }

  function openProfile(id) {
    state.activeId = id; save();
    var p = activeProfile();
    p.sessions = (p.sessions || 0) + 1; save();
    track(p, 'session_start', { session: p.sessions });
    showDays();
  }

  /* ----- Add a reader (sign-in): grade + teacher dropdowns, first name, one-letter last initial, optional "sounds like" ----- */
  var GRADES = [['K', 'Kindergarten'], ['1', '1st grade'], ['2', '2nd grade'], ['3', '3rd grade'], ['4', '4th grade']];
  var TEACHERS = window.TEACHERS || {};
  function cleanFirst(v) {
    v = String(v || '').replace(/[^A-Za-z\u00C0-\u024F' -]/g, '').replace(/\s+/g, ' ').replace(/^[\s'-]+/, '').slice(0, 20);
    return v.charAt(0).toUpperCase() + v.slice(1);
  }
  function sayAsBox(id, value) {
    return '<div class="sayrow2"><input id="' + id + '" maxlength="30" autocomplete="off" placeholder="e.g. Jay-LEE or see-oh-MAR-uh" value="' + esc(value || '') + '">' +
      '<button class="btn small ghost" type="button" id="' + id + 'Hear">🔊 Hear it</button></div>' +
      '<p class="hint">Optional. Type how the name sounds, then tap Hear it. Leave empty if it sounds right.</p>';
  }
  function showAdd() {
    var gender = null;
    var gradeOpts = '<option value="">Pick a grade</option>' + GRADES.map(function (g) { return '<option value="' + g[0] + '">' + g[1] + '</option>'; }).join('');
    h('<section class="card">' +
      '<h1>Let\u2019s get started!</h1>' +
      '<p class="hint">A grown-up can help with this part.</p>' +
      '<label class="step" for="gradeSel"><span class="num">1</span> What grade are you in?</label>' +
      '<select id="gradeSel" class="sel">' + gradeOpts + '</select>' +
      '<label class="step" for="teacherSel"><span class="num">2</span> Who is your teacher?</label>' +
      '<select id="teacherSel" class="sel" disabled><option value="">Pick your grade first</option></select>' +
      '<div id="nameStep" class="disabled">' +
      '<label class="step" for="freeFirst"><span class="num">3</span> What is your first name?</label>' +
      '<input id="freeFirst" maxlength="20" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="First name" disabled>' +
      '<label class="step" for="initialIn" id="initialLbl"><span class="num">4</span> First letter of your last name</label>' +
      '<input id="initialIn" class="initial" maxlength="1" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="?" aria-describedby="initialHint" disabled>' +
      '<p class="hint" id="initialHint">Just one letter. Example: Jeff R. types R</p>' +
      '</div>' +
      '<div id="kindStep" class="disabled"><div class="step"><span class="num">5</span> In the story, should we call you\u2026</div>' +
      '<div class="pick2"><button class="choice" data-g="boy" disabled>he / him (boy)</button><button class="choice" data-g="girl" disabled>she / her (girl)</button></div>' +
      '<div class="step"><span class="num">6</span> How does your name sound? <small>(optional)</small></div>' +
      sayAsBox('sayAs', '') + '</div>' +
      '<p id="addErr" class="err" role="alert"></p>' +
      '<div class="row"><button class="btn ghost" id="cancelAdd" type="button">Back</button><button class="btn big" id="goBtn" disabled>Start my adventure ➜</button></div>' +
      '</section>');
    var gSel = $('#gradeSel'), tSel = $('#teacherSel');
    function refresh() {
      var hasTeacher = !!(gSel.value && tSel.value);
      $('#nameStep').classList.toggle('disabled', !hasTeacher);
      $('#freeFirst').disabled = !hasTeacher;
      var hasFirst = hasTeacher && cleanFirst($('#freeFirst').value).trim().length > 0;
      $('#initialIn').disabled = !hasFirst;
      var hasName = hasFirst && /^[A-Z]$/.test($('#initialIn').value);
      $('#kindStep').classList.toggle('disabled', !hasName);
      $all('[data-g]').forEach(function (b) { b.disabled = !hasName; b.classList.toggle('sel', b.dataset.g === gender); });
      $('#goBtn').disabled = !(hasName && gender);
      $('#addErr').textContent = '';
    }
    gSel.onchange = function () {
      var list = TEACHERS[gSel.value] || [];
      tSel.innerHTML = gSel.value ? '<option value="">Pick your teacher</option>' + list.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') +
        '<option value="__other">My teacher isn\u2019t listed</option>' : '<option value="">Pick your grade first</option>';
      tSel.disabled = !gSel.value; refresh(); if (gSel.value) tSel.focus();
    };
    tSel.onchange = function () { refresh(); if (tSel.value) $('#freeFirst').focus(); };
    $('#freeFirst').oninput = function () { var c = this.selectionStart, v = cleanFirst(this.value); if (v !== this.value) { this.value = v; try { this.setSelectionRange(c, c); } catch (e) {} } refresh(); };
    $('#initialIn').oninput = function () { this.value = this.value.replace(/[^A-Za-z]/g, '').slice(-1).toUpperCase(); refresh(); };
    $all('[data-g]').forEach(function (b) { b.onclick = function () { gender = b.dataset.g; refresh(); }; });
    $('#sayAsHear').onclick = function () { var f = cleanFirst($('#freeFirst').value).trim(); if (f) NameVoice.preview(f, $('#sayAs').value.trim()); };
    $('#cancelAdd').onclick = function () { state.profiles.length ? showWho() : showAdd(); };
    $('#goBtn').onclick = function () {
      var grade = gSel.value, teacher = tSel.value;
      if (!grade || !teacher) { $('#addErr').textContent = 'Please pick your grade and teacher.'; return; }
      var initial = $('#initialIn').value.trim().toUpperCase();
      if (!/^[A-Z]$/.test(initial)) { $('#addErr').textContent = 'Please type the first letter of your last name.'; return; }
      var first = cleanFirst($('#freeFirst').value).trim();
      if (!first) { $('#addErr').textContent = 'Please type a first name.'; return; }
      var teacherName = teacher === '__other' ? 'Other (' + R.gradeLabel(grade) + ')' : teacher;
      var dup = state.profiles.filter(function (p) { return p.first.toLowerCase() === first.toLowerCase() && p.lastInitial === initial && p.teacher === teacherName; })[0];
      if (dup) { openProfile(dup.id); return; }
      if (R.gradeToLevel(grade) === 'k1' && freeYoungerPlotForK1(state.profiles)) save();
      var pick = pickStory(grade, state.profiles);   // story level may differ from the grade (sibling safeguard)
      var onList = R.filterStudents(ROSTER, teacherName, first).some(function (s) { return s.first.toLowerCase() === first.toLowerCase(); });
      var p = {
        id: 'p' + Date.now().toString(36), teacher: teacherName, grade: grade, level: pick.level,
        first: first, lastInitial: initial, verified: onList, gender: gender, sayAs: $('#sayAs').value.trim().slice(0, 30),
        adventure: pick.adventure, created: new Date().toISOString(), days: {}, sessions: 0
      };
      state.profiles.push(p); save();
      track(p, 'profile_created', { sayAs: p.sayAs ? 'yes' : '' });
      NameVoice.warmUp(p.first, p.sayAs);
      openProfile(p.id);
    };
    refresh(); gSel.focus();
  }

  /* ----- Change how the name sounds (any time, from "Who's reading?" or the story home screen) ----- */
  function showSayAs(id, back) {
    var p = profile(id); if (!p) return showWho();
    h('<section class="card">' +
      '<h1>How does ' + esc(p.first) + '\u2019s name sound?</h1>' +
      '<p class="hint">If the story voice says the name wrong, type it the way it sounds (for example <b>Jay-LEE</b> or <b>see-oh-MAR-uh</b>) and tap Hear it. Saved on this device only.</p>' +
      '<div class="step">Name: <b>' + esc(studentName(p)) + '</b></div>' +
      sayAsBox('sayAsEdit', p.sayAs) +
      '<div class="row"><button class="btn ghost" id="sayBack" type="button">Cancel</button>' +
      '<button class="btn ghost" id="sayClear" type="button">Use the normal spelling</button>' +
      '<button class="btn big" id="saySave" type="button">Save</button></div></section>');
    $('#sayAsEditHear').onclick = function () { NameVoice.preview(p.first, $('#sayAsEdit').value.trim()); };
    $('#sayClear').onclick = function () { $('#sayAsEdit').value = ''; NameVoice.preview(p.first, ''); };
    $('#sayBack').onclick = back;
    $('#saySave').onclick = function () {
      var v = $('#sayAsEdit').value.trim().slice(0, 30);
      if (v !== (p.sayAs || '')) { p.sayAs = v; save(); track(p, 'sayas_changed', { sayAs: v ? 'yes' : '' }); NameVoice.warmUp(p.first, p.sayAs); }
      back();
    };
    $('#sayAsEdit').focus();
  }

  /* ----- Siblings on one device get different story PLOTS -----
     Plot ids: k1 Adv N and grade2 Adv N are the same plot at different reading levels -> 'kp'+N.
     grade34 Adv N -> 'up'+N.
     Each profile stores its STORY level in p.level (what art/audio/stories use) and its real grade in p.grade. */
  function plotId(level, adventure) {
    if (level === 'k1' || level === 'grade2') return 'kp' + adventure;
    if (level === 'grade34') return 'up' + adventure;
    return level + ':' + adventure;
  }
  function readyPool(level) {
    var lv = STORIES[level]; if (!lv || !lv.adventures.length) return [];
    var ready = (CFG.READY_ADVENTURES || {})[level];
    var pool = lv.adventures.filter(function (a) { return !ready || ready.indexOf(a.number) >= 0; }).map(function (a) { return a.number; });
    if (!pool.length) pool = lv.adventures.map(function (a) { return a.number; });
    return pool.sort(function (a, b) { return a - b; });
  }
  // A saved profile's story level: p.level if present (older saves always have it), else from the grade.
  function storyLevel(p) { return p.level || R.gradeToLevel(p.grade); }
  function plotCounts(profiles) {
    var counts = {};
    profiles.forEach(function (p) {
      if (p.adventure == null) return;
      var id = plotId(storyLevel(p), p.adventure); counts[id] = (counts[id] || 0) + 1;
    });
    return counts;
  }
  function pickFrom(cands, level, counts, random) {
    // cands: adventure numbers at level. Least-used plot wins; ties -> lowest number, or random for the first reader on the device.
    var use = function (n) { return counts[plotId(level, n)] || 0; };
    var min = Math.min.apply(null, cands.map(use));
    var opts = cands.filter(function (n) { return use(n) === min; });
    return { level: level, adventure: random ? opts[Math.floor(Math.random() * opts.length)] : opts[0] };
  }
  // Returns {level: story level, adventure: N} for a new reader of grade, given the profiles already on this device.
  function pickStory(grade, profiles) {
    profiles = profiles || [];
    var own = R.gradeToLevel(grade), counts = plotCounts(profiles), first = !profiles.length;
    var free = function (level) { return readyPool(level).filter(function (n) { return !counts[plotId(level, n)]; }); };
    var ownFree = own ? free(own) : [];
    if (ownFree.length) return pickFrom(ownFree, own, counts, first);
    if (own === 'grade2') {                       // younger plots taken -> 2nd grader moves up to a 3rd-4th story
      var up = free('grade34'); if (up.length) return pickFrom(up, 'grade34', counts, false);
    } else if (own === 'grade34') {               // 3rd-4th plots taken by siblings -> an unused 2nd grade plot
      var down = free('grade2'); if (down.length) return pickFrom(down, 'grade2', counts, false);
    }
    // Nothing unused (K-1 never moves up): repeat the least-used plot at the child's own level.
    var pool = own ? readyPool(own) : [];
    if (!pool.length) return { level: own, adventure: 1 };
    return pickFrom(pool, own, counts, first);
  }

  function hasStarted(p) {
    for (var k in (p.days || {})) { var d = p.days[k]; if (d && (d.done || d.started || d.pos > 0 || (d.choices && Object.keys(d.choices).length))) return true; }
    return false;
  }
  /* Order problem: a 2nd grader added BEFORE a younger sibling may hold the last younger plot
     (e.g. 2nd, then K, then 1st). If a new K-1 reader finds no free younger plot, move one older
     sibling who is reading a younger plot and has NOT started any day up to a free 3rd-4th plot. */
  function freeYoungerPlotForK1(profiles) {
    var counts = plotCounts(profiles);
    if (readyPool('k1').some(function (n) { return !counts[plotId('k1', n)]; })) return null;
    var upFree = readyPool('grade34').filter(function (n) { return !counts[plotId('grade34', n)]; });
    if (!upFree.length) return null;
    var mover = profiles.filter(function (p) {
      var g = R.gradeToLevel(p.grade);
      return (g === 'grade2' || g === 'grade34') && (storyLevel(p) === 'k1' || storyLevel(p) === 'grade2') && !hasStarted(p);
    })[0];
    if (!mover) return null;
    mover.level = 'grade34'; mover.adventure = upFree[0];
    return mover;
  }

  /* ----- Coming soon (3rd-4th) ----- */
  function showComingSoon(p) {
    h('<section class="card center"><h1>Hi, ' + esc(p.first) + '! 🎄</h1>' +
      '<div class="soon">The 3rd and 4th grade adventures are still being written.<br>Check back soon!</div>' +
      '<p class="hint">' + esc(p.teacher) + ' \u00B7 ' + esc(R.gradeLabel(p.grade)) + '</p>' +
      '<button class="btn" id="backWho">Back</button></section>');
    $('#backWho').onclick = showWho;
  }

  /* ----- Tree ----- */
  function treeSvg(p) {
    var spots = [[100, 95], [72, 140], [128, 150], [95, 190]];
    var done = [1, 2, 3, 4].map(function (n) { return !!(p.days && p.days[n] && p.days[n].done); });
    var all = done.every(Boolean);
    return '<svg class="tree" viewBox="0 0 200 250" role="img" aria-label="Christmas tree with ' + done.filter(Boolean).length + ' of 4 ornaments">' +
      '<rect x="88" y="215" width="24" height="28" rx="3" fill="#8a5a2b"/>' +
      '<polygon points="100,30 150,110 125,110 170,175 140,175 185,220 15,220 60,175 30,175 75,110 50,110" fill="#2f7d4a"/>' +
      '<polygon points="100,22 106,38 123,38 109,48 114,64 100,54 86,64 91,48 77,38 94,38" fill="' + (all ? '#f5c518' : '#cfc9bb') + '" class="' + (all ? 'glow' : '') + '"/>' +
      spots.map(function (s, i) {
        return done[i] ? '<g class="orn"><circle cx="' + s[0] + '" cy="' + s[1] + '" r="15" fill="' + ORN_COLORS[i] + '" stroke="#fff" stroke-width="2"/><circle cx="' + (s[0] - 4) + '" cy="' + (s[1] - 4) + '" r="3" fill="#fff" opacity=".7"/><text x="' + s[0] + '" y="' + (s[1] + 5) + '" text-anchor="middle" font-size="12" fill="#fff" font-weight="bold">' + (i + 1) + '</text></g>'
          : '<circle cx="' + s[0] + '" cy="' + s[1] + '" r="12" fill="none" stroke="#ffffff" stroke-dasharray="3 3" opacity=".7"/>';
      }).join('') + '</svg>';
  }

  /* ----- Day cards ----- */
  function showDays() {
    Narration.stop();
    var p = activeProfile(); if (!p) return showWho();
    if (!adventureOf(p)) return showComingSoon(p);
    var adv = adventureOf(p);
    var cards = adv.days.map(function (d) {
      var dp = dayProg(p, d.n), open = dateUnlocked(d.n);
      var prevDone = d.n === 1 || !CFG.REQUIRE_PREVIOUS_DAY || (p.days[d.n - 1] && p.days[d.n - 1].done);
      var status, cls, btn;
      if (dp.done) { status = '✔ Finished'; cls = 'done'; btn = 'Read again'; }
      else if (!open) { status = '🔒 Opens ' + prettyDate(CFG.UNLOCK_DATES[d.n - 1]); cls = 'locked'; btn = ''; }
      else if (!prevDone) { status = 'Finish Day ' + (d.n - 1) + ' first'; cls = 'locked'; btn = ''; }
      else { status = dp.pos > 0 ? 'Keep reading' : 'Ready!'; cls = 'open'; btn = dp.pos > 0 ? 'Keep reading ➜' : 'Start ➜'; }
      return '<div class="daycard ' + cls + '" style="--c:' + ORN_COLORS[d.n - 1] + '"><div class="dnum">Day ' + d.n + '</div>' +
        '<div class="dtitle">' + (open || dp.done ? esc(smart(d.title)) : 'A surprise!') + '</div>' +
        '<div class="dstatus">' + status + '</div>' +
        (btn ? '<button class="btn small" data-day="' + d.n + '">' + btn + '</button>' : '') + '</div>';
    }).join('');
    var allDone = [1, 2, 3, 4].every(function (n) { return p.days[n] && p.days[n].done; });
    h('<section class="card">' +
      '<div class="dayshead"><div><h1>' + esc(smart(adv.title)) + '</h1><p class="hint">Reader: <b>' + esc(studentName(p)) + '</b> \u00B7 ' + esc(p.teacher) + (p.verified ? '' : ' \u00B7 <span class="unv">name not on list yet</span>') + '</p></div>' +
      treeSvg(p) + '</div>' +
      '<div class="days">' + cards + '</div>' +
      (allDone ? '<div class="row"><button class="btn big gold" id="certBtn">🎓 Print my certificate</button></div>' : '') +
      '<div class="row"><button class="btn ghost" id="sayBtn" type="button">🔊 How my name sounds</button><button class="btn ghost" id="switchBtn">Switch reader</button></div></section>');
    $all('[data-day]').forEach(function (b) { b.onclick = function () { startDay(+b.dataset.day); }; });
    $('#switchBtn').onclick = showWho;
    $('#sayBtn').onclick = function () { showSayAs(p.id, showDays); };
    if (allDone) $('#certBtn').onclick = showCertificate;
  }

  /* ----- Reader ----- */
  var run = null; // {n, replay, choices, answers, pos, lastPart}

  function startDay(n) {
    var p = activeProfile(), dp = dayProg(p, n);
    if (dp.done) {
      p.replays = (p.replays || 0) + 1; save();
      run = { n: n, replay: true, choices: {}, answers: {}, pos: 0, lastPart: -1 };
      track(p, 'replay_start', { day: n, replayCount: p.replays });
    } else {
      if (!dp.started) { dp.started = new Date().toISOString(); save(); track(p, 'day_start', { day: n }); }
      run = { n: n, replay: false, choices: dp.choices, answers: dp.answers, pos: dp.pos || 0, lastPart: -1 };
    }
    renderScreen();
  }

  function screensFor(p) {
    var adv = adventureOf(p), d = adv.days[run.n - 1];
    var earlier = {};
    for (var k = 1; k < run.n; k++) if (p.days[k]) earlier[k] = p.days[k].choices;
    return S.dayScreens(d, run.choices, earlier);
  }

  function savePos() {
    var p = activeProfile();
    if (!run.replay) { dayProg(p, run.n).pos = run.pos; save(); }
  }

  function personal(t) { var p = activeProfile(); return smart(S.personalize(t, p.first, p.gender)); }

  /* ---------- full-screen picture-book stage ---------- */
  var HUES = [350, 265, 40, 215];
  var isPortrait = function () { return window.matchMedia && window.matchMedia('(orientation: portrait)').matches; };

  function readBtn(text, pid, ids) {
    if (!(CFG.USE_AUDIO_FILES || (CFG.ALLOW_TEST_VOICE && Narration.testVoiceAvailable()))) return '';
    return '<button class="hudbtn readaloud" data-read="' + esc(text) + '" data-pid="' + esc(pid) + '" data-ids="' + esc((ids || [pid]).join('|')) + '" type="button" aria-label="Read to me">🔊<span class="rl"> Read to me' +
      (CFG.USE_AUDIO_FILES ? '' : ' <small>(test voice)</small>') + '</span></button>';
  }
  function wireRead() {
    var p = activeProfile();
    $all('[data-read]').forEach(function (b) {
      b.onclick = function () { Narration.play({ level: p.level, adventure: p.adventure, pageId: b.dataset.pid, ids: b.dataset.ids ? b.dataset.ids.split('|') : null, text: b.dataset.read, name: p.first, sayAs: p.sayAs, gender: p.gender }); };
    });
  }

  /* Artwork lookup. Files go in art/<level>/adventure<N>/<page id>.jpg (see README "Artwork").
     Tries the exact page, then (for junctions) the page before it, then the part, then the day. No separate phone versions: pictures keep characters in the middle so a portrait crop works. */
  function artCandidates(p, ids) {
    var base = 'art/' + p.level + '/adventure' + p.adventure + '/', ext = '.' + (CFG.ART_EXT || 'jpg'), out = [];
    ids.filter(Boolean).forEach(function (id) {
      out.push(base + id + ext);
    });
    return out;
  }
  function artIdsFor(dayN, scr) {
    var ids = [scr.pid];
    if (scr.artFallback) ids.push(scr.artFallback);
    if (scr.part) ids.push(dayN + '.' + scr.part);
    ids.push('day' + dayN);
    return ids;
  }
  function loadArt(list) {
    var img = $('.art-img'); if (!img) return;
    var i = 0;
    img.onload = function () { img.hidden = false; var st = $('.stage'); if (st) st.classList.add('has-art'); };
    img.onerror = function () { i++; if (i < list.length) img.src = list[i]; };
    if (list.length) img.src = list[0];
  }

  function placeholderArt(d, label, pid) {
    return '<div class="art-ph">' +
      '<svg class="ph-hills" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
      '<circle cx="1240" cy="190" r="70" fill="#fffbe8" opacity=".75"/>' +
      '<path d="M0 620 Q 300 470 620 600 T 1200 560 T 1600 600 V900 H0Z" fill="#ffffff" opacity=".55"/>' +
      '<path d="M0 720 Q 420 600 820 700 T 1600 690 V900 H0Z" fill="#ffffff" opacity=".85"/>' +
      '<g fill="hsl(150 35% 32%)" opacity=".55"><polygon points="210,640 260,520 310,640"/><polygon points="240,560 260,480 280,560"/>' +
      '<polygon points="1330,650 1385,515 1440,650"/><polygon points="1440,665 1480,570 1520,665"/></g></svg>' +
      '<div class="ph-flakes"></div>' +
      '<div class="ph-label">' + esc(label || '') + '</div>' +
      '<div class="ph-note">picture coming soon' + (PREVIEW && pid ? ' \u00B7 art file: ' + esc(pid) + '.' + (CFG.ART_EXT || 'jpg') : '') + '</div></div>';
  }

  function stageHtml(o) {
    // o: {d, scr, label, panel, readText, progress, extraClass}
    var p = activeProfile();
    return '<section class="stage ' + (p.level === 'k1' ? 'lv-k1' : 'lv-2') + ' ' + (o.extraClass || '') + '" style="--h:' + HUES[o.d.n - 1] + '">' +
      '<div class="art">' + placeholderArt(o.d, o.label, o.scr.pid) + '<img class="art-img" alt="" hidden></div>' +
      '<div class="scrim" aria-hidden="true"></div>' +
      '<div class="hud"><button class="hudbtn" id="toDays" type="button">⬅ <span class="hl">Days</span></button>' +
      '<div class="hud-title">Day ' + o.d.n + (run.replay ? ' \u00B7 reading again' : '') + (PREVIEW ? ' \u00B7 <span class="pv">preview</span>' : '') + '</div>' +
      (o.readText ? readBtn(o.readText, o.scr.pid, o.readIds) : '<span></span>') + '</div>' +
      '<div class="sprog" aria-hidden="true"><div style="width:' + o.progress + '%"></div></div>' +
      '<div class="panel" id="panel">' + o.panel + '</div></section>';
  }

  /* Shrink the text until the panel fits; if it still doesn't fit at the smallest size, let the panel grow, then scroll. */
  function fitPanel() {
    var panel = $('#panel'), t = panel && $('.fit', panel); if (!panel) return;
    var stage = $('.stage');
    stage.classList.remove('tall');
    var big = parseFloat(getComputedStyle(stage).getPropertyValue('--fmax')) || 34;
    var small = parseFloat(getComputedStyle(stage).getPropertyValue('--fmin')) || 18;
    function tryFit() {
      if (!t) return panel.scrollHeight <= panel.clientHeight + 1;
      for (var f = big; f >= small; f -= 1) { t.style.fontSize = f + 'px'; if (panel.scrollHeight <= panel.clientHeight + 1) return true; }
      return false;
    }
    if (!tryFit()) { stage.classList.add('tall'); tryFit(); }
  }
  var fitTimer;
  window.addEventListener('resize', function () {
    if (!document.body.classList.contains('immersive')) return;
    clearTimeout(fitTimer); fitTimer = setTimeout(fitPanel, 120);
  });
  if (window.matchMedia) {
    var mq = window.matchMedia('(orientation: portrait)');
    var onOrient = function () { if (document.body.classList.contains('immersive') && run && $('.stage') && !$('.stage').classList.contains('cert')) renderScreen(); };
    if (mq.addEventListener) mq.addEventListener('change', onOrient); else if (mq.addListener) mq.addListener(onOrient);
  }

  function progressPct(screens, pos) {
    var total = screens.length + (screens[screens.length - 1].type === 'end' ? 0 : 6);
    return Math.min(100, Math.round(100 * (pos + 1) / Math.max(total, 1)));
  }

  function renderScreen() {
    Narration.stop();
    var p = activeProfile(), adv = adventureOf(p), d = adv.days[run.n - 1];
    var screens = screensFor(p);
    if (run.pos >= screens.length) run.pos = screens.length - 1;
    var scr = screens[run.pos];
    if (scr.part !== run.lastPart && scr.type !== 'end') {
      run.lastPart = scr.part;
      if (scr.part > 0) track(p, 'part', { day: run.n, part: scr.part, replay: run.replay });
    }
    savePos();
    var pct = progressPct(screens, run.pos);

    if (scr.type === 'page' || scr.type === 'recap') {
      var text = personal(scr.text);
      var first = run.pos === 0;
      h(stageHtml({ d: d, scr: scr, progress: pct, readText: text, readIds: scr.audioIds,
        label: scr.type === 'recap' ? smart(d.title) : smart(scr.partTitle),
        panel: (first ? '<div class="dtitle-x">' + esc(smart(d.title)) + '</div>' : '') +
          (scr.type === 'recap' ? '<div class="recap-l">Remember yesterday?</div>' : '') +
          '<div class="ptext fit">' + esc(text) + '</div>' +
          '<div class="pnav"><button class="navbtn back" id="prevBtn" type="button" aria-label="Back"' + (run.pos === 0 ? ' disabled' : '') + '>⬅</button>' +
          '<button class="navbtn next" id="nextBtn" type="button">Next ➜</button></div>' }), true);
      $('#nextBtn').onclick = function () { run.pos++; renderScreen(); };
      $('#prevBtn').onclick = function () { if (run.pos > 0) { run.pos--; renderScreen(); } };
      $('#nextBtn').focus({ preventScroll: true });
    } else if (scr.type === 'junction') {
      renderJunction(p, d, scr, pct);
    } else {
      renderEnd(p, adv, d, scr, pct);
    }
    $('#toDays').onclick = showDays;
    wireRead();
    loadArt(artCandidates(p, scr.type === 'end' ? [scr.pid, 'day' + d.n] : artIdsFor(d.n, scr)));
    fitPanel();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPanel);
  }

  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function renderJunction(p, d, scr, pct) {
    var j = scr.junction, chosen = run.choices[j.n];
    var prompt = personal(j.prompt);
    var panel = '<div class="jstar">⭐ You decide! ⭐</div><div class="jprompt fit">' + esc(prompt) + '</div>' +
      '<div class="paths">' + ['A', 'B', 'C'].map(function (k) {
        return '<button class="path p' + k + (chosen === k ? ' sel' : '') + '" data-path="' + k + '"' + (chosen ? ' disabled' : '') + '>' + esc(personal(j.paths[k].label)) + '</button>';
      }).join('') + '</div>' +
      (chosen ? '<div class="ack">' + esc(personal(j.paths[chosen].ack)) + '</div>' +
        '<div class="pnav"><button class="navbtn back" id="prevBtn" type="button" aria-label="Back">⬅</button><button class="navbtn next" id="nextBtn" type="button">Next ➜</button></div>' :
        '<div class="sayit"><div class="or">or tell us your own idea:</div><div class="sayrow"><input id="answerIn" maxlength="120" placeholder="Type what you would do\u2026" autocomplete="off">' +
        (Recognition ? '<button class="mic" id="micBtn" type="button" aria-label="Say it">🎤</button>' : '') +
        '<button class="navbtn go" id="answerGo" type="button">Go</button></div><div id="matchMsg" class="matchmsg" role="status"></div></div>' +
        '<div class="pnav"><button class="navbtn back" id="prevBtn" type="button" aria-label="Back">⬅</button><span></span></div>');
    h(stageHtml({ d: d, scr: scr, progress: pct, readText: chosen ? personal(j.paths[chosen].ack) : prompt,
      readIds: chosen ? [scr.pid + '.ack.' + chosen] : [scr.pid], label: smart(scr.partTitle), panel: panel, extraClass: 'is-junction' }), true);
    $('#prevBtn').onclick = function () { if (run.pos > 0) { run.pos--; renderScreen(); } };
    if (chosen) { $('#nextBtn').onclick = function () { run.pos++; renderScreen(); }; return; }

    function choose(k, answerText, method) {
      run.choices[j.n] = k;
      run.answers[j.n] = { text: answerText || '', method: method };
      if (!run.replay) save();
      track(p, 'choice', { day: run.n, part: j.after, junction: j.n, choice: k, choiceLabel: j.paths[k].label, answerText: answerText || '', method: method, replay: run.replay });
      renderScreen();
    }
    $all('[data-path]').forEach(function (b) { b.onclick = function () { choose(b.dataset.path, '', 'tap'); }; });

    function submit(text, how) {
      text = (text || '').trim(); if (!text) return;
      var msg = $('#matchMsg');
      msg.textContent = 'Thinking\u2026';
      M.match(text, j).then(function (r) {
        if (!r.path) { msg.innerHTML = esc(personal(j.redirect || 'Hmm, I\u2019m not sure. Can you tap one of the choices?')); fitPanel();
          if (CFG.USE_AUDIO_FILES && j.redirect) Narration.play({ level: p.level, adventure: p.adventure, pageId: scr.pid + '.redirect', ids: [scr.pid + '.redirect'], text: personal(j.redirect), name: p.first, sayAs: p.sayAs, gender: p.gender });
          return; }
        msg.innerHTML = 'It sounds like: <b>' + esc(personal(j.paths[r.path].label)) + '</b><br><button class="navbtn go" id="yesBtn" type="button">Yes!</button> <button class="navbtn ghost" id="noBtn" type="button">No, let me pick</button>';
        $('#yesBtn').onclick = function () { choose(r.path, text, how + ':' + r.method); };
        $('#noBtn').onclick = function () { msg.textContent = 'OK! Tap the one you want, or try saying it another way.'; };
        var panel = $('#panel'); panel.scrollTop = panel.scrollHeight;
      });
    }
    $('#answerGo').onclick = function () { submit($('#answerIn').value, 'typed'); };
    $('#answerIn').onkeydown = function (e) { if (e.key === 'Enter') submit(this.value, 'typed'); };
    if (Recognition && $('#micBtn')) {
      $('#micBtn').onclick = function () {
        var rec = new Recognition(), btn = this;
        rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
        btn.classList.add('listening'); $('#matchMsg').textContent = 'Listening\u2026';
        rec.onresult = function (e) { var t = e.results[0][0].transcript; $('#answerIn').value = t; submit(t, 'spoken'); };
        rec.onerror = function () { $('#matchMsg').textContent = 'I couldn\u2019t hear that. Try again, or type it.'; };
        rec.onend = function () { btn.classList.remove('listening'); };
        try { rec.start(); } catch (e) { btn.classList.remove('listening'); }
      };
    }
  }

  function renderEnd(p, adv, d, scr, pct) {
    var dp = dayProg(p, d.n);
    var first = !run.replay && !dp.done;
    if (first) {
      dp.done = true; dp.completedAt = new Date().toISOString(); save();
      var finished = [1, 2, 3, 4].every(function (n) { return p.days[n] && p.days[n].done; });
      track(p, 'day_complete', { day: d.n, part: 4, completedDay: d.n, finished: finished });
    } else if (run.replay && !run.loggedEnd) {
      run.loggedEnd = true; track(p, 'replay_complete', { day: d.n, part: 4 });
    }
    var last = d.n === 4;
    var panel = '<div class="endday"><h2>' + (last ? 'Merry Christmas, ' : 'Great reading, ') + esc(p.first) + '!</h2>' +
      '<div class="ornwin" style="--c:' + ORN_COLORS[d.n - 1] + '"><span>' + d.n + '</span></div>' +
      '<p>You earned <b>ornament ' + d.n + '</b> for your tree: <b>' + valueIcon(d.value) + ' ' + esc(shortValue(d.value)) + '</b></p>' +
      '<div class="kind"><div class="kl">Today\u2019s kindness challenge</div><div class="kt">' + esc(personal(d.challenge)) + '</div></div>' +
      '<div class="famq"><b>Family question:</b> ' + esc(personal(d.question)) + '</div>' +
      (last ? '' : '<p class="opens">Day ' + (d.n + 1) + ' opens ' + prettyDate(CFG.UNLOCK_DATES[d.n]) + '.</p>') +
      '<div class="pnav center">' + (last ? '<button class="navbtn gold" id="certBtn" type="button">🎓 My certificate</button>' : '') + '<button class="navbtn next" id="treeBtn" type="button">See my tree 🎄</button></div></div>';
    h(stageHtml({ d: d, scr: scr, progress: 100, readText: personal(d.challenge) + ' ' + personal(d.question), readIds: scr.audioIds, label: '', panel: panel, extraClass: 'is-end' }), true);
    $('#treeBtn').onclick = showDays;
    if (last) $('#certBtn').onclick = showCertificate;
  }

  /* ----- Certificate ----- */
  function showCertificate() {
    var p = activeProfile(), adv = adventureOf(p);
    h('<section class="cert-wrap"><div class="certificate">' +
      '<div class="cborder"><div class="ctop">🎄 Certificate of Kindness 🎄</div>' +
      '<div class="cpres">This certifies that</div><div class="cname">' + esc(studentName(p)) + '</div>' +
      '<div class="cpres">finished the Christmas Kindness Adventure</div><div class="ctitle">\u201C' + esc(smart(adv.title)) + '\u201D</div>' +
      '<div class="cvals">' + adv.days.map(function (d, i) { return '<span style="--c:' + ORN_COLORS[i] + '">' + valueIcon(d.value) + ' ' + esc(shortValue(d.value)) + '</span>'; }).join('') + '</div>' +
      '<div class="cfoot"><div><div class="sig">' + esc(CFG.SIGNATURE || 'Mr. Jeff, STEM Lab') + '</div><div class="sigl">signed</div></div>' +
      '<div><div class="sig">December 25, ' + CFG.UNLOCK_DATES[3].slice(0, 4) + '</div><div class="sigl">date</div></div></div></div></div>' +
      '<div class="row noprint"><button class="btn ghost" id="backBtn">⬅ Back</button><button class="btn big" id="printBtn">🖨 Print</button></div></section>');
    $('#backBtn').onclick = showDays;
    $('#printBtn').onclick = function () { window.print(); };
    track(p, 'certificate_view', { day: 4 });
  }

  /* ---------- snow + boot ---------- */
  (function snow() {
    var s = document.getElementById('snow'), html = '';
    for (var i = 0; i < 28; i++) html += '<i style="left:' + Math.random() * 100 + '%;animation-delay:' + (-Math.random() * 12) + 's;animation-duration:' + (8 + Math.random() * 8) + 's;opacity:' + (0.4 + Math.random() * 0.5) + '"></i>';
    s.innerHTML = html;
  })();
  if (PREVIEW) document.getElementById('previewBanner').hidden = false;
  document.getElementById('homeBtn').onclick = showWho;
  updateSyncBadge();

  // Test hooks (used by automated tests)
  window.__CKA = { state: function () { return state; }, todayChicago: todayChicago, pickStory: pickStory, plotId: plotId };

  showWho();
})();
