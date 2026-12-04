/* Story text parser + helpers. Works in the browser (window.StoryLib) and in Node (module.exports).
   Mirrors the plain-text format used for the story PDFs (see stories/src/*.txt). */
(function (root) {
  'use strict';

  function split(s) { return s.split('|').map(function (x) { return x.trim(); }); }

  function parse(text, sourceName) {
    var adv = { days: [] }, day = null, part = null, sect = null, junc = null;
    var lines = text.replace(/\r\n?/g, '\n').split('\n');
    lines.forEach(function (raw, i) {
      var line = raw.replace(/\s+$/, '');
      if (!line.trim() || line.charAt(0) === '#') return;
      var m;
      if ((m = line.match(/^(TITLE|PREMISE|FRIEND|GIFT):\s*(.*)$/))) { adv[m[1].toLowerCase()] = m[2].trim(); return; }
      if (line.indexOf('===') === 0) {
        var f = split(line.slice(3));
        day = { n: parseInt(f[0].split(/\s+/).pop(), 10), date: f[1], title: f[2], value: f[3], helpers: f[4] || '',
                callbacks: [], parts: [], junctions: [], question: '', challenge: '' };
        adv.days.push(day); return;
      }
      if (line.indexOf('CB ') === 0) {
        var c = split(line.slice(3));
        var src = c[0].match(/Day\s*(\d+).*Junction\s*(\d+)/i);
        day.callbacks.push({ source: c[0], day: src ? +src[1] : null, junction: src ? +src[2] : null, lines: { A: c[1], B: c[2], C: c[3] } });
        return;
      }
      if (line.indexOf('---') === 0) {
        var p = split(line.slice(3));
        part = { n: parseInt(p[0].split(/\s+/).pop(), 10), title: p[1], pages: [] }; sect = null;
        day.parts.push(part); return;
      }
      if (line.indexOf('???') === 0) {
        var q = split(line.slice(3));
        junc = { n: parseInt(q[0].split(/\s+/).pop(), 10), after: part.n, label: q[0], values: q[1], prompt: q[2], paths: {}, redirect: '' };
        day.junctions.push(junc); return;
      }
      if ((m = line.trim().match(/^\[([ABCS])\]$/))) {
        sect = m[1];
        if (!part.variants) { part.variants = {}; part.shared = []; delete part.pages; }
        return;
      }
      if (line.indexOf('p:') === 0) {
        var pg = { text: line.slice(2).trim() };
        if (sect === null) part.pages.push(pg);
        else if (sect === 'S') part.shared.push(pg);
        else (part.variants[sect] = part.variants[sect] || []).push(pg);
        return;
      }
      if (/^[ABC]:/.test(line)) {
        var a = split(line.slice(2));
        junc.paths[line.charAt(0)] = { label: a[0], ack: a[1] || '', examples: a[2] ? a[2].split(';').map(function (e) { return e.trim(); }).filter(Boolean) : [] };
        return;
      }
      if (line.indexOf('R:') === 0) { junc.redirect = line.slice(2).trim(); return; }
      if (line.indexOf('Q:') === 0) { day.question = line.slice(2).trim(); return; }
      if (line.indexOf('K:') === 0) { day.challenge = line.slice(2).trim(); return; }
      throw new Error((sourceName || 'story') + ':' + (i + 1) + ': cannot parse line: ' + line);
    });
    return adv;
  }

  function validate(adv) {
    var problems = [];
    var allowed = ['{NAME}', '{he/she}', '{him/her}', '{his/her}', '{He/She}', '{His/Her}'];
    if (adv.days.length !== 4) problems.push('expected 4 days, got ' + adv.days.length);
    adv.days.forEach(function (d) {
      if (d.parts.length !== 4) problems.push('day ' + d.n + ': expected 4 parts');
      if (d.junctions.length !== 2) problems.push('day ' + d.n + ': expected 2 junctions');
      d.junctions.forEach(function (j) {
        ['A', 'B', 'C'].forEach(function (k) { if (!j.paths[k]) problems.push('day ' + d.n + ' ' + j.label + ': missing path ' + k); });
      });
      d.parts.forEach(function (p) {
        if (p.variants) ['A', 'B', 'C'].forEach(function (k) { if (!p.variants[k]) problems.push('day ' + d.n + ' part ' + p.n + ': missing variant ' + k); });
      });
      JSON.stringify(d).replace(/\{[^}"]*\}/g, function (ph) { if (allowed.indexOf(ph) < 0) problems.push('day ' + d.n + ': bad placeholder ' + ph); });
    });
    return problems;
  }

  var PRONOUNS = {
    boy:  { '{he/she}': 'he',  '{him/her}': 'him', '{his/her}': 'his', '{He/She}': 'He',  '{His/Her}': 'His' },
    girl: { '{he/she}': 'she', '{him/her}': 'her', '{his/her}': 'her', '{He/She}': 'She', '{His/Her}': 'Her' }
  };

  function personalize(text, name, gender) {
    var map = PRONOUNS[gender === 'boy' ? 'boy' : 'girl'];
    return String(text || '')
      .replace(/\{NAME\}/g, name)
      .replace(/\{(he\/she|him\/her|his\/her|He\/She|His\/Her)\}/g, function (ph) { return map[ph]; });
  }

  /* Build the ordered list of screens for one day, given the choices made so far.
     choices: { 1: 'A', 2: 'B' } for this day's junctions.
     earlier: choices from earlier days keyed by day number, e.g. { 1: {1:'A', 2:'C'} } (for the "remember yesterday" callbacks). */
  function dayScreens(day, choices, earlier) {
    var screens = [];
    choices = choices || {};
    if (day.callbacks.length && earlier) {
      var cbIds = [];
      var cbLines = day.callbacks.map(function (cb, ci) {
        var dc = earlier[cb.day] || {};
        if (dc[cb.junction]) { cbIds.push(day.n + '.cb.' + ci + '.' + dc[cb.junction]); return cb.lines[dc[cb.junction]]; }
        return null;
      }).filter(Boolean);
      if (cbLines.length) screens.push({ type: 'recap', part: 0, id: day.n + '.0', pid: day.n + '.recap', text: cbLines.join(' '), audioIds: cbIds });
    }
    var jByAfter = {};
    day.junctions.forEach(function (j) { jByAfter[j.after] = j; });
    var lastJunction = null;
    for (var pi = 0; pi < day.parts.length; pi++) {
      var p = day.parts[pi];
      /* pid = the page id printed in the story PDFs (e.g. 1.1.2, 1.2.A, 1.2.S1). Artwork and narration files use it. */
      var pages;
      if (p.pages) pages = p.pages.map(function (pg, i) { return { text: pg.text, pid: day.n + '.' + p.n + '.' + (i + 1) }; });
      else {
        var pick = lastJunction ? choices[lastJunction.n] : null;
        if (!pick) return screens; // waiting on a choice
        var v = p.variants[pick] || [];
        pages = v.map(function (pg, i) { return { text: pg.text, pid: day.n + '.' + p.n + '.' + pick + (v.length > 1 ? (i + 1) : '') }; })
          .concat(p.shared.map(function (pg, i) { return { text: pg.text, pid: day.n + '.' + p.n + '.S' + (i + 1) }; }));
      }
      pages.forEach(function (pg, i) {
        screens.push({ type: 'page', part: p.n, partTitle: p.title, id: day.n + '.' + p.n + '.' + (i + 1), pid: pg.pid, text: pg.text });
      });
      var j = jByAfter[p.n];
      if (j) {
        screens.push({ type: 'junction', part: p.n, partTitle: p.title, junction: j, id: day.n + '.J' + j.n, pid: day.n + '.J' + j.n,
                       artFallback: pages.length ? pages[pages.length - 1].pid : null });
        lastJunction = j;
        if (!choices[j.n]) return screens;
      }
    }
    screens.push({ type: 'end', part: 4, id: day.n + '.end', pid: day.n + '.end', audioIds: [day.n + '.end.challenge', day.n + '.end.question'] });
    return screens;
  }

  var api = { parse: parse, validate: validate, personalize: personalize, dayScreens: dayScreens, PRONOUNS: PRONOUNS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StoryLib = api;
})(this);
