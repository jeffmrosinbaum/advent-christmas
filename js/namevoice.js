/* How the child's typed name is spoken inside the pre-recorded story narration.
   Kids type their own names, so no fixed set of clips covers everyone. Order of tries:
     1. Name bank: a pre-recorded clip in the story voice (audio/names/<name>.mp3, list in audio/names/index.js,
        ~2,000 common first names). If a "sounds like" spelling is set and IS in the bank, that clip is used.
     2. APP_CONFIG.NAME_VOICE === 'kokoro': make the clip on this device with the same story voice
        (vendor/kokoro, ~115 MB one-time download, needs the app on a web address, not file://). Cached per reader.
     3. Device voice (the tablet's own speech voice) says the name or the "sounds like" spelling.
   Nothing is sent to any server: the name never leaves the device. */
(function (root) {
  'use strict';
  var BANK = null, kokoroP = null, mem = {};
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); }
  function bank() {
    if (!BANK) { BANK = {}; (root.NAME_BANK || []).forEach(function (n) { BANK[n] = 1; }); }
    return BANK;
  }
  function spokenText(name, sayAs) { return (sayAs && sayAs.trim()) || name; }

  function deviceVoice() {
    if (!(root.speechSynthesis && root.SpeechSynthesisUtterance)) return null;
    var voices = speechSynthesis.getVoices().filter(function (v) { return /^en(-|_)US/i.test(v.lang); });
    return voices.filter(function (v) { return /natural|neural|samantha|aria|jenny|ava|google us/i.test(v.name); })[0] || voices[0] || null;
  }
  /* speak text with the device voice; calls done() when finished (or right away if no voice) */
  function speakDevice(text, done) {
    if (!(root.speechSynthesis && root.SpeechSynthesisUtterance)) { if (done) done(); return; }
    var u = new SpeechSynthesisUtterance(text), v = deviceVoice();
    u.rate = 0.9; u.pitch = 1.08; if (v) u.voice = v;
    var fired = false; function fin() { if (!fired) { fired = true; if (done) done(); } }
    u.onend = fin; u.onerror = fin;
    setTimeout(fin, 4000 + text.length * 150);   // safety: some tablets never fire onend
    speechSynthesis.speak(u);
  }

  /* ---- on-device Kokoro (optional) ---- */
  function loadKokoro() {
    if (kokoroP) return kokoroP;
    if (location.protocol === 'file:') return (kokoroP = Promise.reject(new Error('needs http')));
    var base = new URL('vendor/kokoro/', location.href).href;
    kokoroP = import(base + 'kokoro.web.local.js').then(function (m) {
      m.tenv.allowRemoteModels = false; m.tenv.allowLocalModels = true; m.tenv.localModelPath = base;
      m.env.wasmPaths = base;
      return m.KokoroTTS.from_pretrained('model', { dtype: 'q8', device: 'wasm' });
    });
    kokoroP.catch(function () {});
    return kokoroP;
  }
  function trimWav(audio) {   // Float32Array -> trimmed copy
    var a = audio.audio || audio, thr = 0.008, s = 0, e = a.length - 1;
    while (s < a.length && Math.abs(a[s]) < thr) s++;
    while (e > s && Math.abs(a[e]) < thr) e--;
    return a.slice(Math.max(0, s - 240), Math.min(a.length, e + 480));
  }
  function wavDataUrl(f32, sr) {
    var n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i;
    function w(o, s) { for (i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) { var x = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    var b = new Uint8Array(buf), s = ''; for (i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return 'data:audio/wav;base64,' + btoa(s);
  }
  function kokoroClip(text) {
    var key = 'k:' + text;
    if (mem[key]) return Promise.resolve(mem[key]);
    try { var c = localStorage.getItem('cka.name.' + text); if (c) return Promise.resolve(mem[key] = c); } catch (e) {}
    return loadKokoro().then(function (tts) { return tts.generate(text, { voice: 'af_heart', speed: 0.92 }); }).then(function (a) {
      var url = wavDataUrl(trimWav(a), a.sampling_rate || 24000); mem[key] = url;
      try { localStorage.setItem('cka.name.' + text, url); } catch (e) {}
      return url;
    });
  }

  /* Resolve how to say the name. poss = true for "Maya's".
     Returns a Promise of {url: '...'} (play as audio) or {speak: 'text'} (device voice). */
  function resolve(name, sayAs, poss) {
    var cfg = root.APP_CONFIG || {}, b = bank();
    var said = spokenText(name, sayAs), suffix = poss ? '_s' : '';
    var key = slug(said);
    if (b[key] && /^[A-Za-z\u00C0-\u024F' -]+$/.test(said)) return Promise.resolve({ url: 'audio/names/' + key + suffix + '.mp3', how: 'bank' });
    var text = said + (poss ? '\u2019s' : '');
    if (cfg.NAME_VOICE === 'kokoro') {
      return kokoroClip(text).then(function (u) { return { url: u, how: 'kokoro' }; }, function () { return { speak: text, how: 'device' }; });
    }
    return Promise.resolve({ speak: text, how: 'device' });
  }
  /* Is a same-voice clip ready right now without waiting? (used to decide whether to start the model download early) */
  function warmUp(name, sayAs) {
    var cfg = root.APP_CONFIG || {};
    if (cfg.NAME_VOICE !== 'kokoro') return;
    if (bank()[slug(spokenText(name, sayAs))]) return;
    kokoroClip(spokenText(name, sayAs)).catch(function () {});
    kokoroClip(spokenText(name, sayAs) + '\u2019s').catch(function () {});
  }
  /* "Hear it" button: say just the name. */
  function preview(name, sayAs, done) {
    resolve(name, sayAs, false).then(function (r) {
      if (r.url) { var a = new Audio(r.url); a.onended = function () { if (done) done(r.how); }; a.onerror = function () { speakDevice(spokenText(name, sayAs)); if (done) done('device'); }; a.play().catch(function () { speakDevice(spokenText(name, sayAs)); }); }
      else { speakDevice(r.speak, function () { if (done) done(r.how); }); }
    });
  }
  root.NameVoice = { resolve: resolve, preview: preview, speakDevice: speakDevice, warmUp: warmUp, inBank: function (n) { return !!bank()[slug(n)]; } };
})(this);
