/* Roster helpers: teacher list, grade -> reading level, type-ahead filtering, CSV parsing. */
(function (root) {
  'use strict';

  function gradeToLevel(g) {
    g = String(g || '').trim().toUpperCase().replace(/(ST|ND|RD|TH)$/, '');
    if (g === 'K' || g === 'KG' || g === 'KINDERGARTEN' || g === '0' || g === '1') return 'k1';
    if (g === '2') return 'grade2';
    if (g === '3' || g === '4') return 'grade34';
    return null;
  }
  function gradeLabel(g) {
    g = String(g || '').trim().toUpperCase();
    return { K: 'Kindergarten', '1': '1st grade', '2': '2nd grade', '3': '3rd grade', '4': '4th grade' }[g] || g;
  }

  function teachers(roster) {
    var seen = {};
    return (roster.teachers || []).filter(function (t) { if (seen[t.name]) return false; seen[t.name] = 1; return true; });
  }

  function stripTitle(s) { return String(s).toLowerCase().replace(/^(mr|mrs|ms|miss|mx|dr|coach)\.?\s+/, ''); }

  /* Prefix match against the whole name, the name without a title, or any word in it. */
  function prefixMatch(text, query) {
    var q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!q) return true;
    var full = String(text).toLowerCase();
    if (full.indexOf(q) === 0 || stripTitle(full).indexOf(q) === 0) return true;
    var qNoSpace = q.replace(/\s/g, '');
    if (full.replace(/[^a-z0-9]/g, '').indexOf(qNoSpace) === 0) return true; // "J E" -> "je"
    return full.split(/[\s.()]+/).some(function (w) { return w && w.indexOf(qNoSpace) === 0; });
  }

  function filterTeachers(roster, query) {
    return teachers(roster).filter(function (t) { return prefixMatch(t.name, query); });
  }

  /* The roster holds first names only. The family types the last initial separately. */
  function studentLabel(s) { return s.first; }
  function displayName(first, initial) { return first + (initial ? ' ' + String(initial).charAt(0).toUpperCase() + '.' : ''); }

  /* Only students in the chosen teacher's class whose first name starts with the query.
     A first name that appears twice in a class is listed once; the last initial tells them apart. */
  function filterStudents(roster, teacherName, query) {
    var q = String(query || '').toLowerCase().replace(/[\s.]+/g, ''), seen = {};
    return (roster.students || [])
      .filter(function (s) { return s.teacher === teacherName; })
      .filter(function (s) { return !q || s.first.toLowerCase().replace(/\s/g, '').indexOf(q) === 0; })
      .filter(function (s) { var k = s.first.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; })
      .sort(function (a, b) { return a.first.localeCompare(b.first); });
  }

  /* CSV with header: teacher, grade, student_first   (any extra columns are ignored) */
  function parseCsv(text) {
    var rows = [], row = [], cell = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); });
  }

  function rosterFromCsv(text) {
    var rows = parseCsv(text);
    var head = rows.shift().map(function (h) { return h.trim().toLowerCase().replace(/\s+/g, '_'); });
    function col(names) { for (var i = 0; i < names.length; i++) { var x = head.indexOf(names[i]); if (x >= 0) return x; } return -1; }
    var ti = col(['teacher', 'teacher_name']), gi = col(['grade']), fi = col(['student_first', 'first', 'first_name']);
    if (ti < 0 || gi < 0 || fi < 0) throw new Error('CSV needs columns: teacher, grade, student_first');
    var teachersMap = {}, students = [], warnings = [];
    rows.forEach(function (r, n) {
      var t = (r[ti] || '').trim(), g = (r[gi] || '').trim().toUpperCase().replace(/(ST|ND|RD|TH)$/, ''), f = (r[fi] || '').trim();
      if (!t || !f) { warnings.push('row ' + (n + 2) + ' skipped (missing teacher or first name)'); return; }
      if (g === 'KG' || g === 'KINDERGARTEN' || g === '0') g = 'K';
      if (!gradeToLevel(g)) warnings.push('row ' + (n + 2) + ': unknown grade "' + g + '"');
      if (!teachersMap[t]) teachersMap[t] = { name: t, grade: g };
      f = f.split(/\s+/)[0]; // first names only, never a last name
      students.push({ teacher: t, first: f });
    });
    var ts = Object.keys(teachersMap).map(function (k) { return teachersMap[k]; }).sort(function (a, b) { return stripTitle(a.name).localeCompare(stripTitle(b.name)); });
    return { roster: { teachers: ts, students: students }, warnings: warnings };
  }

  function rosterToJs(roster) {
    return '/* Generated roster. Replace by converting your CSV (see README). */\nwindow.ROSTER = ' + JSON.stringify(roster, null, 1) + ';\n';
  }

  var api = { gradeToLevel: gradeToLevel, gradeLabel: gradeLabel, teachers: teachers, filterTeachers: filterTeachers,
              filterStudents: filterStudents, studentLabel: studentLabel, displayName: displayName, parseCsv: parseCsv, rosterFromCsv: rosterFromCsv, rosterToJs: rosterToJs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RosterUtil = api;
})(this);
