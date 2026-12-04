/* Progress sync for the Google Sheet.
   Events are queued in localStorage and sent in batches to APP_CONFIG.SHEET_ENDPOINT.
   If the device is offline or the send fails, they stay queued and are retried later.
   With no endpoint set, nothing leaves the device. */
(function (root) {
  'use strict';
  var KEY = 'cka.syncQueue', MAX = 1000, BATCH = 40;
  var endpoint = '', busy = false, timer = null, backoff = 5000;
  var fetchFn = (typeof fetch !== 'undefined') ? fetch.bind(root) : null;

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function save(q) { try { localStorage.setItem(KEY, JSON.stringify(q.slice(-MAX))); } catch (e) {} }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function track(evt) {
    var e = Object.assign({ eventId: uid(), timestamp: new Date().toISOString() }, evt);
    var q = load(); q.push(e); save(q);
    flush();
    return e;
  }

  function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); }

  function flush() {
    if (!endpoint || busy || !fetchFn) return Promise.resolve(false);
    var q = load(); if (!q.length) return Promise.resolve(true);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { schedule(backoff); return Promise.resolve(false); }
    busy = true;
    var batch = q.slice(0, BATCH);
    // text/plain + no-cors = a "simple" request, which Google Apps Script accepts without CORS setup.
    return fetchFn(endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                               body: JSON.stringify({ events: batch }) })
      .then(function () {
        var ids = {}; batch.forEach(function (e) { ids[e.eventId] = 1; });
        save(load().filter(function (e) { return !ids[e.eventId]; }));
        backoff = 5000; busy = false;
        if (load().length) schedule(500);
        return true;
      })
      .catch(function () {
        busy = false; backoff = Math.min(backoff * 2, 5 * 60 * 1000); schedule(backoff);
        return false;
      });
  }

  function init(opts) {
    endpoint = (opts && opts.endpoint) || '';
    if (opts && opts.fetch) fetchFn = opts.fetch;
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', function () { backoff = 5000; flush(); });
      setInterval(flush, 60000);
    }
    flush();
  }

  var api = { init: init, track: track, flush: flush, pending: function () { return load().length; }, enabled: function () { return !!endpoint; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sync = api;
})(this);
