/* Stand-in for the extension APIs, so popup.html can be opened as a plain page (test/layout-harness.html).
 * Storage starts from sessionStorage "fakeSeed" (the harness puts the templates there); writes stay in memory.
 * Insert, attachments and tabs do nothing here. */
(function () {
  "use strict";
  var store = {};
  try { var seed = JSON.parse(sessionStorage.getItem("fakeSeed") || "null"); if (seed) store.peoplTemplates = seed; } catch (e) {}
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function area(data) {
    return {
      get: function (keys, cb) {
        var o = {};
        if (keys == null) Object.keys(data).forEach(function (k) { o[k] = clone(data[k]); });
        else [].concat(typeof keys === "object" && !Array.isArray(keys) ? Object.keys(keys) : keys)
          .forEach(function (k) { if (k in data) o[k] = clone(data[k]); });
        if (cb) setTimeout(function () { cb(o); }, 0);
        return Promise.resolve(o);
      },
      set: function (o, cb) { Object.keys(o).forEach(function (k) { data[k] = clone(o[k]); }); if (cb) setTimeout(cb, 0); return Promise.resolve(); },
      remove: function (k, cb) { [].concat(k).forEach(function (x) { delete data[x]; }); if (cb) setTimeout(cb, 0); return Promise.resolve(); }
    };
  }
  var noop = function () {};
  window.chrome = {
    storage: { local: area(store), session: area({}), onChanged: { addListener: noop } },
    runtime: { lastError: null, connectNative: function () { return { onMessage: { addListener: noop }, onDisconnect: { addListener: noop }, postMessage: noop, disconnect: noop }; },
               getURL: function (p) { return "/extension/" + p; } },
    tabs: { query: function (q, cb) { cb && cb([]); }, get: function (id, cb) { cb && cb(null); } },
    scripting: { executeScript: function (o, cb) { cb && cb([]); } }
  };
})();
