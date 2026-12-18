/* How the child's typed name is spoken inside the pre-recorded story narration.
   Kids type their own names, so no fixed set of clips covers everyone. Order of tries:
     1. Name bank (~2,000 common first names, list in audio/names/index.js): pre-recorded in the story voice, 6 clips per name,
        one for each way a name sits in a sentence (cut out of real sentences so the pitch and rhythm match the story):
          mc mid-sentence, more words follow   mf mid-sentence, ends the sentence
          ac starts a sentence, more follow    af starts and ends a sentence ("Maya!")
          ms possessive mid-sentence           as possessive at the start of a sentence
        Privacy: the clips are packed into 64 shared files (audio/names/s00.bin .. s63.bin, ~30 names each). The app downloads the
        whole file the name is in and cuts the clip out on the device, so the web server only ever sees a file number shared by ~30
        names, never the name itself. If a "sounds like" spelling is set and IS in the bank, that clip is used.
     2. APP_CONFIG.NAME_VOICE === 'kokoro': make the clip on this device with the same story voice
        (vendor/kokoro, ~115 MB one-time download, needs the app on a web address, not file://). Cached per reader.
     3. Device voice (the tablet's own speech voice) says the name or the "sounds like" spelling.
   Nothing is sent to any server: the name never leaves the device. */
(function (root) {
  'use strict';
  var BANK = null, kokoroP = null, mem = {}, shardP = {}, clipUrls = {};
  var CTXS = ['mc', 'mf', 'ac', 'af', 'ms', 'as', 'pc'];   /* the bank's own list (NAME_BANK.ctx) wins, see bankClip */
  // if a name's clip for one context is missing, the nearest kind is used instead
  var NEAR = { mc: ['mf', 'ac', 'af'], mf: ['mc', 'af', 'ac'], ac: ['af', 'mc', 'mf'], af: ['ac', 'mf', 'mc'], ms: ['as'], as: ['ms'], pc: ['mc', 'ac', 'mf', 'af'] };
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); }
  function bank() {
    if (!BANK) {
      var nb = root.NAME_BANK || [];
      BANK = { names: {}, v2: !Array.isArray(nb) && nb.v === 2 ? nb : null };
      if (BANK.v2) { Object.keys(nb.names).forEach(function (n) { BANK.names[n] = 1; }); }
      else nb.forEach(function (n) { BANK.names[n] = 1; });
    }
    return BANK;
  }
  function shardUrl(i) { return 'audio/names/s' + (i < 10 ? '0' : '') + i + '.bin'; }
  function fetchShard(i) {
    if (shardP[i]) return shardP[i];
    shardP[i] = new Promise(function (res, rej) {
      var url = shardUrl(i);
      if (root.fetch && !/^file:/.test(location.protocol)) root.fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(res, rej);
      else { var x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = function () { x.response && (x.status === 200 || x.status === 0) ? res(x.response) : rej(new Error('XHR')); }; x.onerror = rej; x.send(); }
    });
    shardP[i].catch(function () { delete shardP[i]; });
    return shardP[i];
  }
  /* Promise of a blob: URL for the bank clip of `key` (slug) in context ctx (poss handled by the caller) */
  function bankClip(key, ctx) {
    var b = bank().v2, ent = b.names[key], sh = ent[0], pos = ent[1], sizes = b.sizes[sh];
    var CL = b.ctx || CTXS, N = CL.length;   /* contexts per name, in the order the bank was packed */
    var tries = [ctx].concat(NEAR[ctx] || []), ci = -1;
    for (var t = 0; t < tries.length; t++) { var c = CL.indexOf(tries[t]); if (c >= 0 && sizes[pos * N + c] > 0) { ci = c; break; } }
    if (ci < 0) return Promise.reject(new Error('no clip'));
    var ck = key + '.' + CL[ci];
    if (clipUrls[ck]) return Promise.resolve(clipUrls[ck]);
    var off = 0; for (var k = 0; k < pos * N + ci; k++) off += sizes[k];
    return fetchShard(sh).then(function (ab) {
      var blob = new Blob([ab.slice(off, off + sizes[pos * N + ci])], { type: 'audio/mpeg' });
      return (clipUrls[ck] = URL.createObjectURL(blob));
    });
  }
  /* Text for the device voice only (the story pictures keep "Ms."): titles are said as words. */
  function speechFix(t) {
    return String(t == null ? '' : t).replace(/\bMs\./g, 'Miz').replace(/\bMrs\./g, 'Missus').replace(/\bMr\./g, 'Mister').replace(/\blives\b/g, 'livs')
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
    var u = new SpeechSynthesisUtterance(speechFix(text)), v = deviceVoice();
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

  /* Resolve how to say the name. poss = true for "Maya's"; ctx = how the name sits in the sentence (see top; default: mid-sentence).
     Returns a Promise of {url: '...'} (play as audio) or {speak: 'text'} (device voice). */
  function resolve(name, sayAs, poss, ctx) {
    var cfg = root.APP_CONFIG || {}, b = bank();
    var said = spokenText(name, sayAs), key = slug(said);
    ctx = ctx || (poss ? 'ms' : 'mf');
    if (poss && ctx[1] !== 's') ctx = ctx[0] + 's';
    if (!poss && ctx[1] === 's') ctx = ctx[0] + 'c';
    var text = said + (poss ? '\u2019s' : '');
    function notBank() {
      if (cfg.NAME_VOICE === 'kokoro') return kokoroClip(text).then(function (u) { return { url: u, how: 'kokoro' }; }, function () { return { speak: text, how: 'device' }; });
      return Promise.resolve({ speak: text, how: 'device' });
    }
    if (b.names[key] && /^[A-Za-z\u00C0-\u024F' -]+$/.test(said)) {
      if (!b.v2) return Promise.resolve({ url: 'audio/names/' + key + (poss ? '_s' : '') + '.mp3', how: 'bank' });   // old single-clip bank
      return bankClip(key, ctx).then(function (u) { return { url: u, how: 'bank' }; }, function () { return { speak: text, how: 'device' }; });
    }
    return notBank();
  }
  /* Is a same-voice clip ready right now without waiting? (used to decide whether to start the model download early) */
  function warmUp(name, sayAs) {
    var cfg = root.APP_CONFIG || {}, b = bank(), key = slug(spokenText(name, sayAs));
    if (b.names[key]) { if (b.v2) fetchShard(b.v2.names[key][0]).catch(function () {}); return; }   // start the download early
    if (cfg.NAME_VOICE !== 'kokoro') return;
    kokoroClip(spokenText(name, sayAs)).catch(function () {});
    kokoroClip(spokenText(name, sayAs) + '\u2019s').catch(function () {});
  }
  /* "Hear it" button: say just the name. */
  function preview(name, sayAs, done) {
    resolve(name, sayAs, false, 'mf').then(function (r) {
      if (r.url) { var a = new Audio(r.url); a.onended = function () { if (done) done(r.how); }; a.onerror = function () { speakDevice(spokenText(name, sayAs)); if (done) done('device'); }; a.play().catch(function () { speakDevice(spokenText(name, sayAs)); }); }
      else { speakDevice(r.speak, function () { if (done) done(r.how); }); }
    });
  }
  root.NameVoice = { speechFix: speechFix, resolve: resolve, preview: preview, speakDevice: speakDevice, warmUp: warmUp, inBank: function (n) { return !!bank().names[slug(n)]; } };
})(this);
