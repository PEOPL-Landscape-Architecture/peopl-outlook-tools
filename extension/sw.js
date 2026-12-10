/* Background service worker.
 * Opens the template tool in its own resizable, persistent window — which works
 * whether Outlook is a normal browser tab OR installed as an app/PWA window
 * (app windows don't show the toolbar popup or side panel).
 *
 * Trigger: the toolbar icon, or the Alt+Shift+E keyboard shortcut (the shortcut
 * works even inside an Outlook app window). We remember which tab was Outlook so
 * the floating window knows where to insert. */

// The bundled sample templates, so a merge into an empty store keeps them
// (templates.js assigns window.PEOPL_TEMPLATES; a worker has no window).
try { self.window = self; importScripts("templates.js"); } catch (e) {}

var BOUNDS_KEY = "peoplWindowBounds";   // last size + position of our window {left, top, width, height}
var DEFAULT_BOUNDS = { width: 780, height: 940 };
var saveTimer = null;

// The service worker sleeps after ~30 s idle and loses its variables, so our
// window is found by its page URL rather than a remembered id.
function popupUrl() { return chrome.runtime.getURL("popup.html"); }
function findOurWindow(cb) {
  chrome.windows.getAll({ populate: true, windowTypes: ["popup", "normal"] }, function (wins) {
    var hit = (wins || []).filter(function (w) {
      return (w.tabs || []).some(function (t) { return (t.url || t.pendingUrl || "").indexOf(popupUrl()) === 0; });
    })[0];
    cb(hit || null);
  });
}

// Outlook on the web or Gmail (v1.8); keep in step with resolveMailTab() in popup.js.
function isMailPage(url) {
  return /^https:\/\/(([^/]*\.)?(outlook\.(office|office365|live)\.com|outlook\.cloud\.microsoft)|mail\.google\.com)\//.test(url || "");
}

function rememberTarget(tab, done) {
  if (tab && isMailPage(tab.url)) {
    chrome.storage.session.set({ targetTabId: tab.id }, done);
    return;
  }
  chrome.tabs.query({}, function (tabs) {
    var hits = (tabs || []).filter(function (t) { return isMailPage(t.url); });
    var pick = hits.filter(function (t) { return t.active; })[0] || hits[0];
    if (pick) chrome.storage.session.set({ targetTabId: pick.id }, done);
    else if (done) done();
  });
}

function createWindow() {
  chrome.storage.local.get(BOUNDS_KEY, function (res) {
    var b = (res && res[BOUNDS_KEY]) || {};
    var opts = { url: popupUrl(), type: "popup",
                 width: b.width >= 360 ? b.width : DEFAULT_BOUNDS.width,
                 height: b.height >= 300 ? b.height : DEFAULT_BOUNDS.height };
    if (typeof b.left === "number" && typeof b.top === "number") { opts.left = b.left; opts.top = b.top; }
    chrome.windows.create(opts, function () {
      // A saved position on a monitor that's gone: fall back to the default spot.
      if (chrome.runtime.lastError && opts.left != null) {
        delete opts.left; delete opts.top;
        chrome.windows.create(opts);
      }
    });
  });
}

function openWindow() {
  findOurWindow(function (w) {
    if (w) chrome.windows.update(w.id, { focused: true, state: w.state === "minimized" ? "normal" : w.state });
    else createWindow();
  });
}

// Remember the size and position whenever our window is moved or resized
// (only in its normal state, not maximised or minimised).
function saveBounds(win) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () {
    chrome.windows.get(win.id, { populate: true }, function (w) {
      if (chrome.runtime.lastError || !w || w.state !== "normal") return;
      var ours = (w.tabs || []).some(function (t) { return (t.url || "").indexOf(popupUrl()) === 0; });
      if (!ours) return;
      var nb = { left: w.left, top: w.top, width: w.width, height: w.height };
      chrome.storage.local.get(BOUNDS_KEY, function (res) {
        var ob = res && res[BOUNDS_KEY];
        // Windows rounds a reopened window by a pixel or so; ignoring changes of
        // 2 px or less stops the saved size creeping on every open.
        if (ob && ["left", "top", "width", "height"].every(function (k) { return Math.abs((ob[k] || 0) - nb[k]) <= 2; })) return;
        var o = {}; o[BOUNDS_KEY] = nb;
        chrome.storage.local.set(o);
      });
    });
  }, 400);
}
if (chrome.windows.onBoundsChanged) chrome.windows.onBoundsChanged.addListener(saveBounds);

/* Reload-to-import (v1.7). A template list saved in this folder as
 * import-templates.json (the editor's Export shape: an array of templates, or one
 * template object) is merged into the saved templates when the extension is
 * reloaded or the browser starts. Each template in the file replaces the saved one
 * with the same id (failing that, the same name); new ones are added at the end;
 * templates not in the file are left alone. Each file is applied ONCE: the hash of
 * its text is remembered, so later edits in the editor survive further reloads.
 * The file is git-ignored: live templates hold client names and addresses, and
 * this repo is public. */
var TEMPLATES_KEY = "peoplTemplates";
var IMPORT_FILE = "import-templates.json";
var IMPORT_KEY = "peoplImportApplied";   // {hash, at, names}

function sha256(text) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (buf) {
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  });
}

function mergeTemplates(saved, incoming) {
  var out = saved.slice();
  incoming.forEach(function (t) {
    var i = out.findIndex(function (s) { return t.id && s.id === t.id; });
    if (i < 0) i = out.findIndex(function (s) { return t.name && s.name === t.name; });
    if (i >= 0) out[i] = t; else out.push(t);
  });
  return out;
}

function applyImportFile() {
  fetch(chrome.runtime.getURL(IMPORT_FILE), { cache: "no-store" })
    .then(function (r) { return r.ok ? r.text() : null; })
    .catch(function () { return null; })          // no file: nothing to do
    .then(function (text) {
      if (!text) return;
      var list;
      try { list = JSON.parse(text); } catch (e) { console.warn("import-templates.json is not valid JSON:", e.message); return; }
      if (!Array.isArray(list)) list = [list];
      list = list.filter(function (t) { return t && typeof t === "object" && (t.id || t.name) && typeof t.body === "string"; });
      if (!list.length) return;
      return sha256(text).then(function (hash) {
        chrome.storage.local.get([TEMPLATES_KEY, IMPORT_KEY], function (res) {
          if (res[IMPORT_KEY] && res[IMPORT_KEY].hash === hash) return;   // already applied
          var saved = res[TEMPLATES_KEY];
          if (!Array.isArray(saved) || !saved.length) saved = JSON.parse(JSON.stringify(self.PEOPL_TEMPLATES || []));
          var o = {};
          o[TEMPLATES_KEY] = mergeTemplates(saved, list);
          o[IMPORT_KEY] = { hash: hash, at: new Date().toISOString(), names: list.map(function (t) { return t.name || t.id; }) };
          chrome.storage.local.set(o);
        });
      });
    });
}
chrome.runtime.onInstalled.addListener(applyImportFile);   // install, and every Reload of the unpacked extension
chrome.runtime.onStartup.addListener(applyImportFile);     // browser start

chrome.action.onClicked.addListener(function (tab) { rememberTarget(tab, openWindow); });

if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener(function (cmd) {
    if (cmd !== "open_templates") return;
    chrome.windows.getLastFocused({ populate: true }, function (w) {
      var t = w && w.tabs && w.tabs.filter(function (x) { return x.active; })[0];
      rememberTarget(t, openWindow);
    });
  });
}
