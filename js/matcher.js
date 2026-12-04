/* Turns a child's typed or spoken answer into path A, B or C.
   Local keyword matching for now. AI matching can plug in later via Matcher.setAiMatcher(fn). */
(function (root) {
  'use strict';
  var STOP = ['the','a','an','to','and','i','would','will','we','my','me','him','her','it','is','go','be','do','let','lets','so','then','just','want','try','with','of','for','on','in','at','he','she','they','them','his','its','im','you','your','gonna','going'];

  var NEG = ['dont', 'not', 'never', 'no', 'cant', 'wont', 'didnt'];

  function norm(s) {
    return String(s || '').toLowerCase().replace(/[\u2018\u2019']/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function words(s) { return norm(s).split(' ').filter(function (w) { return w && STOP.indexOf(w) < 0; }); }
  function stem(w) { return w.replace(/(ing|ed|es|s)$/, ''); }

  /* Score how well `answer` fits each path. Exact phrase hits count a lot; shared keywords count a little. */
  function scorePaths(answer, junction) {
    var a = ' ' + norm(answer) + ' ';
    var aw = words(answer).map(stem);
    var scores = {};
    ['A', 'B', 'C'].forEach(function (k) {
      var p = junction.paths[k]; if (!p) return;
      var phrases = [p.label].concat(p.examples || []);
      var s = 0;
      phrases.forEach(function (ph) {
        var n = norm(ph); if (!n) return;
        var at = a.indexOf(' ' + n + ' ');
        if (at >= 0) {
          var before = a.slice(0, at).trim().split(' ').pop();
          var negated = NEG.indexOf(before) >= 0 && !/^(dont|not|never|no)\b/.test(n);
          if (!negated) s += 3 + 2 * n.split(' ').length;
        }
        var pw = words(ph).map(stem);
        pw.forEach(function (w) { if (w.length > 1 && aw.indexOf(w) >= 0) s += 1; });
      });
      scores[k] = s;
    });
    return scores;
  }

  function localMatch(answer, junction) {
    var t = norm(answer);
    if (/^(a|b|c|path a|path b|path c)$/.test(t)) return { path: t.slice(-1).toUpperCase(), confidence: 1, method: 'letter' };
    var exact = ['A', 'B', 'C'].filter(function (k) {
      var p = junction.paths[k]; return p && [p.label].concat(p.examples || []).some(function (ph) { return norm(ph) === t; });
    });
    if (exact.length === 1) return { path: exact[0], confidence: 1, method: 'exact' };
    var scores = scorePaths(answer, junction);
    var best = null, bestScore = 0, tie = false;
    Object.keys(scores).forEach(function (k) {
      if (scores[k] > bestScore) { best = k; bestScore = scores[k]; tie = false; }
      else if (scores[k] === bestScore && bestScore > 0) tie = true;
    });
    if (!best || bestScore < 1 || tie) return { path: null, confidence: 0, method: 'keywords', scores: scores };
    return { path: best, confidence: Math.min(1, bestScore / 6), method: 'keywords', scores: scores };
  }

  var aiMatcher = null; // async function (answer, junction) -> {path:'A'|'B'|'C'|null}

  /* Main entry. Tries AI matcher if one is plugged in, otherwise keywords. Returns a Promise. */
  function match(answer, junction) {
    var local = localMatch(answer, junction);
    if (!aiMatcher || local.confidence >= 0.8) return Promise.resolve(local);
    return Promise.resolve().then(function () { return aiMatcher(answer, junction); })
      .then(function (r) { return (r && r.path) ? { path: r.path, confidence: r.confidence || 0.7, method: 'ai' } : local; })
      .catch(function () { return local; });
  }

  var api = { norm: norm, scorePaths: scorePaths, localMatch: localMatch, match: match,
              setAiMatcher: function (fn) { aiMatcher = fn; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Matcher = api;
})(this);
