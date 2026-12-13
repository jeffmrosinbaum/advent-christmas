/* Read-aloud.
   Real narration (APP_CONFIG.USE_AUDIO_FILES = true): pre-recorded clips, one voice (Kokoro af_heart).
     audio/<level>/adventure<N>/manifest.js   -> window.AUDIO_MANIFEST['<level>/adventure<N>'] = { <unit id>: [items] }
     item  {f:{x|boy|girl:'file.mp3'}, lt:{x|boy|girl:[lead,tail]}}  a stretch of narration (he/she versions chosen by the child's
                                       pronouns); lead/tail = seconds of silence before/after it (trimmed from the file)
           {name:'n'|'s', c:'mc'}     the child's name / name + 's, said the way this spot in the sentence needs
                                       (c = mc/mf/ac/af/ms/as, see js/namevoice.js)
           {g: seconds}               a pause
   Name splice (Dec 2026): every name-bearing page was recorded in one go with a stand-in name and cut around it, and every
   bank name was recorded inside sentences of the same kind, so the pieces fit together. They are played back to back with
   Web Audio: scheduled on one clock, 12 ms crossfades, no gaps (HTML <audio> chaining added ~120 ms pauses at every name).
   Browsers without Web Audio (or when it can't load the files, e.g. file://) use <audio> elements one after another.
   If the first story clip can't play, the page falls back to the browser's test voice, if allowed.
   Test voice (APP_CONFIG.ALLOW_TEST_VOICE): the browser's built-in voice, labelled "test voice" in the app. */
(function (root) {
  'use strict';
  var XF = 0.012, EDGE = 0.003, UNIT_GAP = 0.7;
  var token = 0, current = null, timer = null, live = [];
  var manifests = {};   // key -> {state:'loading'|'ok'|'missing', data, waiters}
  var AC = null, bufs = {}, bufKeys = [];
  var dbg = { played: [], schedule: [], mode: '' };

  function audioCtx() {
    if (AC && AC.state === 'closed') AC = null;          // a closed context can never play again: make a fresh one
    if (AC) return AC;
    var C = root.AudioContext || root.webkitAudioContext;
    if (!C) return null;
    try { AC = new C(); } catch (e) { AC = null; }
    try { if (root.navigator && navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}   // iOS 16.4+: Web Audio is not muted by the silent switch
    return AC;
  }
  /* iOS before 16.4: Web Audio is silenced by the ringer/silent switch unless a real <audio> element is playing. A silent looping clip
     started inside a tap moves the page to the "playback" audio category (same trick as the unmute-ios-audio helpers). */
  var silentEl = null;
  var SILENT_WAV = 'data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
  function isIOS() { var u = root.navigator || {}; return /iP(hone|ad|od)/.test(u.userAgent || '') || (u.platform === 'MacIntel' && u.maxTouchPoints > 1); }
  function startSilentAudio() {
    if (silentEl || !isIOS() || (root.navigator && navigator.audioSession)) return;
    try { silentEl = new Audio(SILENT_WAV); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); var pr = silentEl.play(); if (pr && pr.catch) pr.catch(function () { silentEl = null; }); } catch (e) { silentEl = null; }
  }
  /* must run inside the tap (iOS and Android only let audio start from a user gesture). Returns the (possibly new) context.
     Any state other than 'running' needs a resume(): besides 'suspended' (Android, desktop) iOS Safari uses 'interrupted'
     after a lock screen, a call, Siri or switching apps, and a context left like that stays silent until it is resumed. */
  function unlock() {
    var ctx = audioCtx(); if (!ctx) return null;
    try {
      if (ctx.state !== 'running' && ctx.resume) { var pr = ctx.resume(); if (pr && pr.catch) pr.catch(function () {}); }
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) {}
    startSilentAudio();
    return ctx;
  }
  /* coming back to the page (unlock the phone, switch back to the tab): try to wake the context so the next tap starts at once */
  function wake() { try { if (AC && AC.state !== 'running' && AC.state !== 'closed' && AC.resume) { var pr = AC.resume(); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) {} }
  if (root.document && document.addEventListener) {
    document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
    root.addEventListener('pageshow', wake);
  }

  function stop() {
    token++;
    if (timer) { clearTimeout(timer); timer = null; }
    if (current) { try { current.pause(); } catch (e) {} current = null; }
    live.splice(0).forEach(function (n) { try { n.src.stop(0); } catch (e) {} try { n.src.disconnect(); n.g.disconnect(); } catch (e) {} });
    if (root.speechSynthesis) root.speechSynthesis.cancel();
  }

  function testVoiceAvailable() { return !!(root.speechSynthesis && root.SpeechSynthesisUtterance); }

  function speakTestVoice(text) {
    if (!testVoiceAvailable()) return false;
    var u = new SpeechSynthesisUtterance(root.NameVoice && NameVoice.speechFix ? NameVoice.speechFix(text) : text);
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

  /* Build the list of steps: {url} | {gap: seconds} | {nameKind:'n'|'s', ctx}. Returns null if a unit is missing. */
  function buildPlaylist(man, ids, name, gender) {
    var steps = [], g = gender === 'boy' ? 'boy' : 'girl', base = 'audio/' + (man.__base || ''), spliced = !!man.__splice;
    for (var u = 0; u < ids.length; u++) {
      var items = man[ids[u]];
      if (!items) return null;
      if (u > 0) steps.push({ gap: UNIT_GAP });
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.name) {
          var oldStyle = !spliced || !it.c;   // old-style item (isolated name clip, no carrier context)
          if (oldStyle) steps.push({ gap: 0.06 });
          steps.push({ nameKind: it.name, ctx: it.c || (it.name === 's' ? 'ms' : 'mc'), gd: it.gd || 0 });   // gd: per-join level trim in dB (set by the name-flow QA)
          if (oldStyle) steps.push({ gap: 0.07 });
        } else if (it.g) {
          steps.push({ gap: it.g });
        } else if (it.f) {
          var k = it.f[g] ? g : 'x', lt = (it.lt && it.lt[k]) || [0, 0];
          if (!it.f[k]) continue;
          if (lt[0] > 0) steps.push({ gap: lt[0] });
          steps.push({ url: base + it.f[k] });
          if (lt[1] > 0) steps.push({ gap: lt[1] });
        }
      }
    }
    return steps;
  }

  /* ---------- Web Audio player ---------- */
  function decode(ctx, ab) {
    return new Promise(function (res, rej) {
      var p;
      try { p = ctx.decodeAudioData(ab, res, rej); } catch (e) { rej(e); return; }
      if (p && p.then) p.then(res, rej);
    });
  }
  function fetchAB(url) {
    return new Promise(function (res, rej) {
      if (root.fetch && !/^file:/.test(location.protocol)) {
        root.fetch(url).then(function (r) { if (!r.ok && r.status !== 0) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(res, rej);
      } else {
        var x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer';
        x.onload = function () { (x.status === 200 || x.status === 0) && x.response ? res(x.response) : rej(new Error('XHR ' + x.status)); };
        x.onerror = function () { rej(new Error('XHR failed')); }; x.send();
      }
    });
  }
  /* decoded clip with the decoder's padding stripped: {buf, off, dur} */
  function loadBuf(ctx, url) {
    if (bufs[url]) return bufs[url];
    var p = fetchAB(url).then(function (ab) { return decode(ctx, ab); }).then(function (buf) {
      var d = buf.getChannelData(0), n = d.length, s = 0, e = n - 1;
      while (s < n && Math.abs(d[s]) < 1e-4) s++;
      while (e > s && Math.abs(d[e]) < 1e-4) e--;
      return { buf: buf, off: s / buf.sampleRate, dur: Math.max(0, (e + 1 - s) / buf.sampleRate) };
    });
    bufs[url] = p; bufKeys.push(url);
    p.catch(function () { delete bufs[url]; });
    while (bufKeys.length > 80) delete bufs[bufKeys.shift()];
    return p;
  }
  /* lay the clips out on a timeline: back-to-back clips overlap by XF (crossfade); gaps break the chain */
  function plan(steps) {
    var out = [], t = 0, prev = null;
    steps.forEach(function (s) {
      if (s.gap != null) { t += s.gap; prev = null; return; }
      if (!s.b || !(s.b.dur > 0)) return;
      var c = { s: s, at: t, fi: EDGE, fo: EDGE };
      if (prev) { var ov = Math.min(XF, prev.s.b.dur / 2, s.b.dur / 2); c.at = t - ov; c.fi = ov; prev.fo = ov; }
      out.push(c); t = c.at + s.b.dur; prev = c;
    });
    return { clips: out, total: t };
  }
  function schedule(ctx, p, base) {
    p.clips.forEach(function (c) {
      var src = ctx.createBufferSource(), g = ctx.createGain(), st = base + c.at, d = c.s.b.dur;
      src.buffer = c.s.b.buf; src.connect(g); g.connect(ctx.destination);
      var pk = c.s.gd ? Math.pow(10, c.s.gd / 20) : 1;   // level trim for this name (dB)
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(pk, st + c.fi);
      g.gain.setValueAtTime(pk, Math.max(st + c.fi, st + d - c.fo)); g.gain.linearRampToValueAtTime(0, st + d);
      src.start(st, c.s.b.off, d);
      live.push({ src: src, g: g });
      dbg.schedule.push({ label: c.s.label, at: +(st - dbg.t0).toFixed(4), dur: +d.toFixed(4), fi: c.fi, fo: c.fo });
    });
  }
  function playWebAudio(ctx, steps, myToken, onFail) {
    dbg.mode = 'webaudio'; dbg.schedule = [];
    var urls = steps.filter(function (s) { return s.url; });
    Promise.all(urls.map(function (s) { return loadBuf(ctx, s.url).then(function (b) { s.b = b; }, function () { s.b = null; }); })).then(function () {
      if (myToken !== token) return;
      if (!urls.length || !urls[0].b) return onFail('webaudio');
      // groups separated by names the device voice has to say
      var groups = [[]];
      steps.forEach(function (s) { if (s.speak) groups.push(s, []); else groups[groups.length - 1].push(s); });
      var gi = 0;
      function runNext() {
        if (myToken !== token) return;
        if (gi >= groups.length) { current = null; return; }
        var gr = groups[gi++];
        if (!Array.isArray(gr)) { dbg.played.push('name:device'); root.NameVoice.speakDevice(gr.speak, function () { if (myToken === token) runNext(); }); return; }
        var p = plan(gr); if (!p.clips.length && !p.total) return runNext();
        var base = ctx.currentTime + 0.06;
        if (dbg.t0 == null) dbg.t0 = base;
        schedule(ctx, p, base);
        timer = setTimeout(runNext, Math.max(0, (base + p.total - ctx.currentTime) * 1000));
      }
      dbg.t0 = null;
      if (ctx.state !== 'running' && ctx.resume) {
        // wait (up to 1.5 s) until the context really runs; iOS can take a moment after the phone was locked or the page was in the background
        var started = false, tries = 0;
        var go = function () { if (started) return; started = true; runNext(); };
        try { var pr = ctx.resume(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
        (function poll() {
          if (started || myToken !== token) return;
          if (ctx.state === 'running') return go();
          if (++tries > 15) {                       // never started: drop this context so the next tap builds a fresh one, and use the <audio> player
            started = true; try { if (AC === ctx) { AC = null; ctx.close && ctx.close(); } } catch (e) {}
            return onFail('suspended');
          }
          setTimeout(poll, 100);
        })();
      } else runNext();
    });
  }

  /* ---------- <audio> element player (fallback) ---------- */
  function playSteps(steps, myToken, onFail) {
    dbg.mode = 'htmlaudio';
    var audios = steps.map(function (s) { if (s.url) { var a = new Audio(); a.preload = 'auto'; a.src = s.url; s.audio = a; } return s; });
    var i = 0, started = false;
    function next() {
      if (myToken !== token) return;
      if (i >= audios.length) { current = null; return; }
      var s = audios[i++];
      if (s.gap) { timer = setTimeout(next, s.gap * 1000); return; }
      if (s.speak) { current = null; dbg.played.push('name:device'); root.NameVoice.speakDevice(s.speak, function () { if (myToken === token) next(); }); return; }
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
    var ctx = cfg.WEB_AUDIO === false ? null : audioCtx();
    if (ctx) ctx = unlock() || ctx;
    loadManifest(opts.level, opts.adventure, function (man) {
      if (my !== token) return;
      if (!man) return fallback();
      var steps = buildPlaylist(man, ids, opts.name, opts.gender);
      if (!steps) return fallback();
      // resolve the child's name for each way it is used (story-voice bank clip, on-device clip, or device voice)
      var kinds = {}; steps.forEach(function (st) { if (st.nameKind) kinds[st.nameKind + ':' + st.ctx] = st; });
      var NV = root.NameVoice, keys = Object.keys(kinds);
      Promise.all(keys.map(function (kk) {
        var st = kinds[kk];
        return NV ? NV.resolve(opts.name, opts.sayAs, st.nameKind === 's', st.ctx) : Promise.resolve({ speak: opts.name });
      })).then(function (rs) {
        if (my !== token) return;
        var res = {}; keys.forEach(function (kk, i) { res[kk] = rs[i]; });
        steps = steps.map(function (st) {
          if (st.url) { dbg.played.push(st.url); return { url: st.url, label: st.url.split('/').pop() }; }
          if (!st.nameKind) return st;
          var r = res[st.nameKind + ':' + st.ctx];
          if (r.url) dbg.played.push('name:' + (r.how || 'clip') + ':' + st.ctx);
          return r.url ? { url: r.url, isName: true, label: 'name:' + st.ctx, gd: st.gd } : { speak: r.speak };
        });
        dbg.played = dbg.played.slice(-200);
        function html() { if (my !== token) return; playSteps(steps, my, function () { if (my !== token) return; stop(); my = token; fallback(); }); }
        if (ctx) playWebAudio(ctx, steps, my, html); else html();
      });
    });
  }

  root.Narration = { play: play, stop: stop, testVoiceAvailable: testVoiceAvailable, debug: dbg, _plan: plan };
})(this);
