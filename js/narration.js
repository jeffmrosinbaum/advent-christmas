/* Read-aloud.
   Real narration (APP_CONFIG.USE_AUDIO_FILES = true): pre-recorded "spliced" clips, one voice (Kokoro af_heart).
     audio/<level>/adventure<N>/manifest.js   -> window.AUDIO_MANIFEST['<level>/adventure<N>'] = { <unit id>: [items] }
     item  {f:{x|boy|girl: 'file.mp3'}}  a stretch of narration (he/she versions chosen by the child's pronouns)
           {name:'n'} / {name:'s'}       the child's name / name + 's  -> see js/namevoice.js (bank clip, on-device clip, or device voice)
   A page is played as a playlist: clip, name, clip, name, ... with short gaps. If the first story clip can't
   play, the whole page falls back to the browser's test voice, if allowed.
   Test voice (APP_CONFIG.ALLOW_TEST_VOICE): the browser's built-in voice, labelled "test voice" in the app. */
(function (root) {
  'use strict';
  var token = 0, current = null, timer = null;
  var manifests = {};   // key -> {state:'loading'|'ok'|'missing', data, waiters}

  function stop() {
    token++;
    if (timer) { clearTimeout(timer); timer = null; }
    if (current) { try { current.pause(); } catch (e) {} current = null; }
    if (root.speechSynthesis) root.speechSynthesis.cancel();
  }

  function testVoiceAvailable() { return !!(root.speechSynthesis && root.SpeechSynthesisUtterance); }

  function speakTestVoice(text) {
    if (!testVoiceAvailable()) return false;
    var u = new SpeechSynthesisUtterance(text);
    u.rate = 0.9; u.pitch = 1.05;
    var voices = speechSynthesis.getVoices().filter(function (v) { return /^en(-|_)US/i.test(v.lang); });
    var nice = voices.filter(function (v) { return /natural|neural|samantha|aria|jenny|google us/i.test(v.name); })[0] || voices[0];
    if (nice) u.voice = nice;
    speechSynthesis.speak(u);
    return true;
  }

  function loadManifest(level, adventure, cb) {
    var key = level + '/adventure' + adventure, m = manifests[key];
    if (m && m.state !== 'loading') return cb(m.state === 'ok' ? m.data : null);
    if (m) { m.waiters.push(cb); return; }
    m = manifests[key] = { state: 'loading', waiters: [cb] };
    var s = document.createElement('script');
    s.src = 'audio/' + key + '/manifest.js';
    function done(ok) {
      m.state = ok && root.AUDIO_MANIFEST && root.AUDIO_MANIFEST[key] ? 'ok' : 'missing';
      m.data = m.state === 'ok' ? root.AUDIO_MANIFEST[key] : null;
      m.waiters.splice(0).forEach(function (w) { w(m.data); });
    }
    s.onload = function () { done(true); }; s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }

  function slug(name) { return String(name || '').toLowerCase().replace(/[^a-z]/g, ''); }

  /* Build the list of steps: {url} or {gap: seconds}. Returns null if a unit is missing from the manifest. */
  function buildPlaylist(man, ids, name, gender) {
    var steps = [], g = gender === 'boy' ? 'boy' : 'girl', base = 'audio/' + (man.__base || '');
    for (var u = 0; u < ids.length; u++) {
      var items = man[ids[u]];
      if (!items) return null;
      if (u > 0) steps.push({ gap: 0.7 });
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.name) {
          steps.push({ gap: 0.06 });
          steps.push({ nameKind: it.name });
          steps.push({ gap: 0.07 });
        } else if (it.f) {
          steps.push({ url: base + (it.f[g] || it.f.x) });
        }
      }
    }
    return steps;
  }

  function playSteps(steps, myToken, onFail) {
    var audios = steps.map(function (s) { if (s.url) { var a = new Audio(); a.preload = 'auto'; a.src = s.url; s.audio = a; } return s; });
    var i = 0, started = false;
    function next() {
      if (myToken !== token) return;
      if (i >= audios.length) { current = null; return; }
      var s = audios[i++];
      if (s.gap) { timer = setTimeout(next, s.gap * 1000); return; }
      if (s.speak) { current = null; root.NameVoice.speakDevice(s.speak, function () { if (myToken === token) next(); }); return; }
      current = s.audio;
      s.audio.onended = next;
      s.audio.onerror = function () { if (myToken !== token) return; if (!started) onFail(); else next(); };
      var pr = s.audio.play();
      if (pr && pr.then) pr.then(function () { started = true; }, function () { if (myToken === token && !started) onFail(); });
      else started = true;
    }
    next();
  }

  /* opts: {level, adventure, pageId, ids:[unit ids], text, name, sayAs, gender}
     text is already personalized (used only for the test voice); sayAs replaces the name for the test voice only. */
  function play(opts) {
    stop();
    var my = token, cfg = root.APP_CONFIG || {};
    var spoken = opts.text;
    if (opts.sayAs && opts.name) spoken = spoken.split(opts.name).join(opts.sayAs);
    function fallback() { if (my === token && cfg.ALLOW_TEST_VOICE) speakTestVoice(spoken); }
    if (!cfg.USE_AUDIO_FILES) return fallback();
    var ids = opts.ids && opts.ids.length ? opts.ids : (opts.pageId ? [opts.pageId] : []);
    if (!ids.length) return fallback();
    loadManifest(opts.level, opts.adventure, function (man) {
      if (my !== token) return;
      if (!man) return fallback();
      var steps = buildPlaylist(man, ids, opts.name, opts.gender);
      if (!steps) return fallback();
      // resolve the child's name (story-voice bank clip, on-device clip, or device voice) before starting
      var kinds = {}; steps.forEach(function (st) { if (st.nameKind) kinds[st.nameKind] = 1; });
      var NV = root.NameVoice, keys = Object.keys(kinds);
      Promise.all(keys.map(function (kk) { return NV ? NV.resolve(opts.name, opts.sayAs, kk === 's') : Promise.resolve({ speak: opts.name }); })).then(function (rs) {
        if (my !== token) return;
        var res = {}; keys.forEach(function (kk, i) { res[kk] = rs[i]; });
        steps = steps.map(function (st) {
          if (!st.nameKind) return st;
          var r = res[st.nameKind];
          return r.url ? { url: r.url, isName: true } : { speak: r.speak };
        });
        playSteps(steps, my, function () { if (my !== token) return; stop(); token++; my = token; fallback(); });
      });
    });
  }

  root.Narration = { play: play, stop: stop, testVoiceAvailable: testVoiceAvailable };
})(this);
