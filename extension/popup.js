/* PEOPL Email Templates — popup (the single app window: compose form + Saved
 * Forms, with the editor as a slide-out panel).
 *
 * - Loads templates from storage (PEOPL_STORE); editor lives in an iframe panel.
 * - The form REMEMBERS what you typed: edits persist across template changes /
 *   re-renders (kept in formValues / formIncluded, keyed by field id).
 * - Saved Forms = a template + your entered values, saved under a name. */
(function () {
  "use strict";

  var FORMS_KEY = "peoplForms";
  var els = {};
  var TEMPLATES = [];
  var FORMS = [];
  var current = null;
  var currentFormId = null;   // the saved form currently loaded (for plain "Save")

  // effective values used for preview/insert (recomputed each render)
  var values = {};
  var included = {};
  // user overrides that PERSIST across re-renders and template switches
  var formValues = {};
  var formIncluded = {};

  var tokenOrder = [];
  var TOKEN = /\{\{\s*([\w.\-]+)\s*\}\}/g;

  var HEIGHTS_KEY = "peoplFieldHeights";
  var fieldHeights = {};                 // slot id -> remembered textarea height (px)
  var hSaveTimer = null;
  var hObserver = (typeof ResizeObserver !== "undefined") ? new ResizeObserver(onFieldResize) : null;

  document.addEventListener("DOMContentLoaded", function () {
    cacheEls();
    wireEvents();
    loadFieldHeights(function () {
      PEOPL_STORE.load(function (list) {
        TEMPLATES = list || [];
        buildTemplateList();
        if (current) renderTemplate(current);
      });
    });
    refreshForms();
    setupComposeSplitter();
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== "local") return;
        if (changes[PEOPL_STORE.KEY]) reloadTemplates();   // live sync from the editor panel
        if (changes[FORMS_KEY]) refreshForms(true);
      });
    }
  });

  // ---- setup --------------------------------------------------------------
  function cacheEls() {
    ["app", "tpl", "forms", "form-save", "form-saveas", "form-del", "slots", "pv-meta", "pv-body",
     "btn-insert", "btn-copy", "btn-reset", "btn-edit", "editor-panel", "editor-frame",
     "editor-close", "status", "crm-q", "crm-list", "crm-clear", "crm-gear", "crm-settings",
     "crm-url", "crm-key", "crm-save", "att", "att-browse", "att-list"]
      .forEach(function (id) { els[camel(id)] = document.getElementById(id); });
  }

  function buildTemplateList(preserveId) {
    els.tpl.innerHTML = "";
    TEMPLATES.forEach(function (t, i) {
      var o = document.createElement("option");
      o.value = String(i);
      o.textContent = t.name || t.id || ("Template " + (i + 1));
      els.tpl.appendChild(o);
    });
    var idx = 0;
    if (preserveId) { for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === preserveId) { idx = i; break; } }
    current = TEMPLATES[idx] || null;
    els.tpl.selectedIndex = TEMPLATES.length ? idx : -1;
    if (!TEMPLATES.length) setStatus("No templates yet — click ✎ Edit templates to add one.", "err");
  }

  function reloadTemplates() {
    var keep = current && current.id;
    PEOPL_STORE.load(function (list) {
      TEMPLATES = list || [];
      buildTemplateList(keep);
      if (current) renderTemplate(current);   // re-render keeps formValues
    });
  }

  function wireEvents() {
    els.tpl.addEventListener("change", function () {
      current = TEMPLATES[Number(els.tpl.value)] || null;
      els.forms.value = ""; currentFormId = null;
      delete formValues[ATT];                 // attachments belong to a template: take the new one's
      if (current) renderTemplate(current);   // retains formValues across the switch
    });
    wireAttachments();
    els.btnInsert.addEventListener("click", onInsert);
    els.btnCopy.addEventListener("click", onCopy);
    els.btnReset.addEventListener("click", onReset);
    els.btnEdit.addEventListener("click", openEditor);
    els.editorClose.addEventListener("click", closeEditor);
    els.forms.addEventListener("change", onPickForm);
    els.formSave.addEventListener("click", onSave);
    els.formSaveas.addEventListener("click", onSaveAs);
    els.formDel.addEventListener("click", onDeleteForm);
    wireTwenty();
  }

  // ---- Attachments (file paths; see files.js + native-host/) --------------
  // The template's "attachments" text (paths, {{fields}} allowed) prefills the
  // box; edits are kept in formValues[ATT] (and in saved forms) until Reset or
  // a template switch.
  var ATT = "__attachments";
  var attTimer = null, attSeq = 0;

  function wireAttachments() {
    if (!els.att) return;
    els.att.addEventListener("input", function () {
      values[ATT] = els.att.value; formValues[ATT] = els.att.value;
      scheduleAttCheck(); updatePreview();
    });
    els.attBrowse.addEventListener("click", function () {
      var first = PEOPL_FILES.parse(els.att.value)[0] || "";
      setStatus("Choose files in the Windows dialog…", "");
      PEOPL_FILES.pick(first, function (err, paths) {
        if (err) { setStatus(err, "err"); return; }
        if (!paths.length) { setStatus("", ""); return; }
        var have = PEOPL_FILES.parse(els.att.value);
        paths.forEach(function (p) { if (have.indexOf(p) < 0) have.push(p); });
        els.att.value = have.join("\n");
        values[ATT] = els.att.value; formValues[ATT] = els.att.value;
        setStatus("Added " + paths.length + " file" + (paths.length === 1 ? "" : "s") + ".", "ok");
        checkAttachments(); updatePreview();
      });
    });
  }
  function renderAttachments(t) {
    if (!els.att) return;
    var txt = Object.prototype.hasOwnProperty.call(formValues, ATT) ? formValues[ATT] : resolve(t.attachments || "");
    els.att.value = txt; values[ATT] = txt;
    checkAttachments();
  }
  function attachmentPaths() { return PEOPL_FILES.parse(values[ATT]); }
  function scheduleAttCheck() { clearTimeout(attTimer); attTimer = setTimeout(checkAttachments, 500); }
  function checkAttachments() {
    var paths = attachmentPaths(), seq = ++attSeq;
    if (!paths.length) { els.attList.innerHTML = ""; return; }
    PEOPL_FILES.stat(paths, function (err, files) {
      if (seq !== attSeq) return;
      if (err) { els.attList.innerHTML = '<div class="bad">' + esc(err) + "</div>"; return; }
      els.attList.innerHTML = files.map(function (f) {
        return f.exists
          ? '<div class="ok">' + esc(f.name) + " <span class=\"muted\">(" + kb(f.size) + ")</span></div>"
          : '<div class="bad">Not found: ' + esc(f.path) + "</div>";
      }).join("");
    });
  }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

  // ---- Fill from Twenty (read-only lookup, see twenty.js) -----------------
  var crmEntries = null, crmLoadedAt = 0, crmLoading = false;

  function wireTwenty() {
    if (!window.PEOPL_TWENTY || !els.crmQ) return;
    els.crmQ.addEventListener("focus", function () { ensureContacts(false); });
    els.crmQ.addEventListener("input", function () {
      var v = els.crmQ.value;
      var hit = (crmEntries || []).filter(function (e) { return e.label === v; })[0];
      if (hit) applyEntry(hit);
    });
    els.crmClear.addEventListener("click", function () { els.crmQ.value = ""; els.crmQ.focus(); });
    els.crmGear.addEventListener("click", function () {
      var open = els.crmSettings.hidden;
      els.crmSettings.hidden = !open;
      if (open) PEOPL_TWENTY.loadSettings(function (s) { els.crmUrl.value = s.url; els.crmKey.value = s.key; });
    });
    els.crmSave.addEventListener("click", function () {
      PEOPL_TWENTY.saveSettings({ url: els.crmUrl.value, key: els.crmKey.value }, function () {
        crmEntries = null;
        ensureContacts(true, function (ok) { if (ok) els.crmSettings.hidden = true; });
      });
    });
  }

  function ensureContacts(announce, cb) {
    cb = cb || function () {};
    if (crmLoading) return cb(false);
    if (crmEntries && Date.now() - crmLoadedAt < 60000) { if (announce) announceContacts(); return cb(true); }
    crmLoading = true;
    PEOPL_TWENTY.loadSettings(function (s) {
      PEOPL_TWENTY.fetchContacts(s, function (err, list) {
        crmLoading = false;
        if (err) { setStatus(err, "err"); return cb(false); }
        crmEntries = list; crmLoadedAt = Date.now();
        els.crmList.innerHTML = "";
        list.forEach(function (e) {
          var o = document.createElement("option"); o.value = e.label; els.crmList.appendChild(o);
        });
        if (announce) announceContacts();
        cb(true);
      });
    });
  }
  function announceContacts() {
    var people = crmEntries.filter(function (e) { return e.kind === "person"; }).length;
    setStatus("Connected to Twenty ✓ (" + people + " people, " + (crmEntries.length - people) + " firms)", "ok");
  }

  // Put the picked contact's values into every linked field of the current template.
  function applyEntry(entry) {
    if (!current) return;
    var filled = [], blank = [], linked = 0;
    tokenOrder.forEach(function (id) {
      var slot = (current.slots && current.slots[id]) || {};
      if (slot.options) return;                       // dropdowns are never filled from the CRM
      var role = PEOPL_TWENTY.roleFor(id, slot);
      if (!role) return;
      var v = PEOPL_TWENTY.valueFor(role, entry);
      if (v == null) return;
      linked++;
      formValues[id] = v;
      if (v) filled.push(slot.label || prettify(id));
      else if (!slot.optional) blank.push(slot.label || prettify(id));   // an empty optional field (e.g. Cc) is fine
    });
    if (!linked) {
      setStatus("This template has no fields linked to Twenty — link them in ✎ Edit templates (Fill from Twenty).", "err");
      return;
    }
    els.forms.value = ""; currentFormId = null;
    renderTemplate(current);
    var msg = "Filled from Twenty: " + (filled.join(", ") || "nothing");
    if (blank.length) msg += " · empty in Twenty: " + blank.join(", ");
    setStatus(msg, blank.length ? "err" : "ok");
  }

  // ---- editor slide-out panel --------------------------------------------
  function openEditor() {
    var f = els.editorFrame;
    if (!f.getAttribute("src")) f.setAttribute("src", "editor.html");
    els.editorPanel.classList.add("open");
  }
  function closeEditor() { els.editorPanel.classList.remove("open"); }

  // ---- token helpers ------------------------------------------------------
  function tokensIn(str) {
    var ids = [], m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(str || "")) !== null) ids.push(m[1]);
    return ids;
  }
  function slotKind(slot) {
    if (slot && slot.options) return "select";
    if (slot && slot.type === "textarea") return "textarea";
    return "text";
  }
  function normOptions(slot) {
    return (slot.options || []).map(function (o) {
      if (o && typeof o === "object") {
        var lab = (o.label != null && o.label !== "") ? o.label : o.text;
        return { label: lab, text: o.text != null ? o.text : "" };
      }
      return { label: String(o), text: String(o) };
    });
  }
  function defaultIndex(slot, opts) {
    if (slot.default == null) return 0;
    for (var i = 0; i < opts.length; i++) if (opts[i].label === slot.default || opts[i].text === slot.default) return i;
    return 0;
  }
  function indexByText(opts, text) {
    for (var i = 0; i < opts.length; i++) if (opts[i].text === text) return i;
    return -1;
  }

  // ---- render -------------------------------------------------------------
  function renderTemplate(t) {
    values = {};
    included = {};
    tokenOrder = [];
    if (hObserver) hObserver.disconnect();
    var seen = {};
    [t.to, t.cc, t.bcc, t.subject, t.body].forEach(function (s) {
      tokensIn(s).forEach(function (id) { if (!seen[id]) { seen[id] = true; tokenOrder.push(id); } });
    });

    els.slots.innerHTML = "";
    tokenOrder.forEach(function (id) {
      var slot = (t.slots && t.slots[id]) || { label: prettify(id), type: "text" };
      var kind = slotKind(slot);
      var optional = !!slot.optional;
      var hasOverride = Object.prototype.hasOwnProperty.call(formValues, id);
      included[id] = Object.prototype.hasOwnProperty.call(formIncluded, id)
        ? formIncluded[id] : (optional ? !slot.omitByDefault : true);

      var wrap = document.createElement("div");
      wrap.className = "slot";

      var head = document.createElement("label");
      head.className = "slot-head";
      var chk = null;
      if (optional) {
        chk = document.createElement("input");
        chk.type = "checkbox"; chk.id = "chk-" + id; chk.checked = included[id];
        head.appendChild(chk);
        head.setAttribute("for", "chk-" + id);
      } else {
        head.setAttribute("for", "f-" + id);
      }
      var span = document.createElement("span");
      span.textContent = slot.label || prettify(id);
      head.appendChild(span);
      wrap.appendChild(head);

      var ctrl;
      if (kind === "select") {
        ctrl = document.createElement("select");
        var opts = normOptions(slot);
        opts.forEach(function (op, i) {
          var o = document.createElement("option");
          o.value = String(i); o.textContent = op.label;
          ctrl.appendChild(o);
        });
        var idx = defaultIndex(slot, opts);
        if (hasOverride) { var k = indexByText(opts, formValues[id]); if (k >= 0) idx = k; }
        ctrl.value = String(idx);
        values[id] = opts.length ? opts[idx].text : "";
        ctrl.addEventListener("change", function () {
          var v = opts[Number(ctrl.value)].text;
          values[id] = v; formValues[id] = v;
          updatePreview();
        });
      } else {
        var eff = hasOverride ? formValues[id] : (slot.default != null ? slot.default : "");
        // A single-line <input> silently drops line breaks, which would flatten a
        // numbered/bulleted list. If the value spans lines, use a textarea so the
        // formatting survives into the preview/email.
        var multiline = (kind === "textarea") || /\r|\n/.test(eff);
        ctrl = document.createElement(multiline ? "textarea" : "input");
        if (!multiline) ctrl.type = "text";
        ctrl.value = eff;
        if (slot.placeholder) ctrl.placeholder = slot.placeholder;
        values[id] = eff;
        ctrl.addEventListener("input", function () {
          values[id] = ctrl.value; formValues[id] = ctrl.value;
          updatePreview();
        });
      }
      ctrl.id = "f-" + id;
      if (ctrl.tagName === "TEXTAREA") wrap.classList.add("slot-wide");   // paragraphs take the full row (v1.10)
      if (optional && !included[id]) ctrl.disabled = true;
      if (ctrl.tagName === "TEXTAREA" && window.PEOPL_TT) wrap.appendChild(PEOPL_TT.bar(ctrl));
      wrap.appendChild(ctrl);
      if (ctrl.tagName === "TEXTAREA") {
        ctrl.dataset.fid = id;
        if (fieldHeights[id]) ctrl.style.height = fieldHeights[id] + "px";
        if (hObserver) hObserver.observe(ctrl);
      }

      if (optional && chk) {
        chk.addEventListener("change", function () {
          included[id] = chk.checked; formIncluded[id] = chk.checked;
          ctrl.disabled = !chk.checked;
          updatePreview();
        });
      }

      els.slots.appendChild(wrap);
    });

    renderAttachments(t);
    updatePreview();
  }

  // ---- resolve + cleanup + preview ---------------------------------------
  // omit: what an omitted/empty field becomes ("" by default; the body passes
  // PEOPL_MD.OMIT so cleanBody can drop the line it leaves behind).
  function resolve(str, omit) {
    omit = omit || "";
    return (str || "").replace(TOKEN, function (whole, id) {
      if (included[id] === false) return omit;
      if (values[id] == null) return whole;
      return values[id] === "" ? omit : values[id];
    });
  }
  function cleanSubject(text) { return String(text).replace(/\s{2,}/g, " ").trim(); }
  function recipients(str) {
    if (!str) return "";
    return resolve(str).split(/[;,]+/).map(function (s) { return s.trim(); }).filter(Boolean).join("; ");
  }
  function resolvedBody() { return PEOPL_MD.cleanBody(resolve(current.body, PEOPL_MD.OMIT)); }
  function resolvedSubject() { return current.subject ? cleanSubject(resolve(current.subject)) : ""; }

  function updatePreview() {
    if (!current) return;
    var meta = [];
    var to = recipients(current.to); if (to) meta.push(["To", to]);
    var cc = recipients(current.cc); if (cc) meta.push(["Cc", cc]);
    var bcc = recipients(current.bcc); if (bcc) meta.push(["Bcc", bcc]);
    var subj = resolvedSubject(); if (subj) meta.push(["Subject", subj]);
    var att = attachmentPaths().map(PEOPL_FILES.baseName); if (att.length) meta.push(["Attach", att.join("; ")]);
    els.pvMeta.innerHTML = meta.map(function (m) {
      return '<div class="pv-line"><span class="k">' + m[0] + ':</span> ' + esc(m[1]) + "</div>";
    }).join("");
    els.pvBody.innerHTML = PEOPL_MD.toHtml(resolvedBody());
  }

  // ---- Saved Forms --------------------------------------------------------
  function loadForms(cb) {
    if (typeof chrome === "undefined" || !chrome.storage) { cb([]); return; }
    chrome.storage.local.get(FORMS_KEY, function (res) { cb((res && res[FORMS_KEY]) || []); });
  }
  function saveForms(arr, cb) {
    if (typeof chrome === "undefined" || !chrome.storage) { if (cb) cb(); return; }
    var o = {}; o[FORMS_KEY] = arr;
    chrome.storage.local.set(o, cb || function () {});
  }
  function refreshForms(keepSelection) {
    var sel = keepSelection ? els.forms.value : null;
    loadForms(function (arr) {
      FORMS = arr;
      els.forms.innerHTML = '<option value="">— none —</option>';
      FORMS.forEach(function (f) {
        var o = document.createElement("option");
        o.value = f.id; o.textContent = f.name;
        els.forms.appendChild(o);
      });
      if (sel) els.forms.value = sel;
    });
  }
  // Plain Save: overwrite the loaded form in place, no prompt.
  function onSave() {
    if (!current) return;
    var f = null;
    for (var i = 0; i < FORMS.length; i++) { if (FORMS[i].id === currentFormId) { f = FORMS[i]; break; } }
    if (!f) { onSaveAs(); return; }   // nothing loaded -> behave like Save as
    f.templateId = current.id;
    f.values = shallow(values);
    f.included = shallow(included);
    f.ts = Date.now();
    saveForms(FORMS, function () { refreshForms(true); els.forms.value = f.id; setStatus('Saved "' + f.name + '" ✓', "ok"); });
  }

  // Save as: prompt for a name; overwrite if the name already exists.
  function onSaveAs() {
    if (!current) return;
    var hint = values.client || values.project || "draft";
    var name = window.prompt("Save as:", (current.name || "Form") + " — " + hint);
    if (name == null) return;
    name = name.trim();
    if (!name) return;
    var existing = null;
    for (var i = 0; i < FORMS.length; i++) {
      if ((FORMS[i].name || "").trim().toLowerCase() === name.toLowerCase()) { existing = FORMS[i]; break; }
    }
    if (existing && !window.confirm('A saved form named "' + existing.name + '" already exists.\n\nOverwrite it?')) return;

    var target = existing || { id: "form-" + Date.now().toString(36) };
    target.name = name;
    target.templateId = current.id;
    target.values = shallow(values);
    target.included = shallow(included);
    target.ts = Date.now();
    if (!existing) FORMS.push(target);
    currentFormId = target.id;

    saveForms(FORMS, function () {
      refreshForms(true);
      els.forms.value = target.id;
      setStatus(existing ? 'Updated "' + name + '" ✓' : 'Saved "' + name + '" ✓', "ok");
    });
  }
  function onPickForm() {
    var id = els.forms.value; if (!id) return;
    var form = FORMS.filter(function (f) { return f.id === id; })[0]; if (!form) return;
    var t = TEMPLATES.filter(function (x) { return x.id === form.templateId; })[0];
    if (!t) { setStatus("That form's template was deleted.", "err"); return; }
    current = t;
    buildTemplateList(t.id);
    formValues = shallow(form.values || {});
    formIncluded = shallow(form.included || {});
    renderTemplate(current);
    els.forms.value = id;
    currentFormId = id;
    setStatus('Loaded form "' + form.name + '"', "ok");
  }
  function onDeleteForm() {
    var id = els.forms.value;
    if (!id) { setStatus("Pick a saved form to delete.", "err"); return; }
    var form = FORMS.filter(function (f) { return f.id === id; })[0]; if (!form) return;
    if (!window.confirm('Delete saved form "' + form.name + '"?')) return;
    FORMS = FORMS.filter(function (f) { return f.id !== id; });
    if (id === currentFormId) currentFormId = null;
    saveForms(FORMS, function () { refreshForms(); setStatus("Form deleted.", "ok"); });
  }
  function onReset() {
    formValues = {}; formIncluded = {};
    els.forms.value = ""; currentFormId = null;
    if (els.crmQ) els.crmQ.value = "";
    if (current) renderTemplate(current);
    setStatus("Form cleared.", "");
  }

  // ---- fill the compose window (Outlook on the web or Gmail, v1.8) --------
  function onInsert() {
    if (!current) return;
    var payload = {
      bodyHtml: PEOPL_MD.toEmailHtml(resolvedBody()),
      bodyText: PEOPL_MD.strip(resolvedBody()),          // the plain-text half of a paste (Gmail)
      subject: resolvedSubject(),
      to: recipients(current.to), cc: recipients(current.cc), bcc: recipients(current.bcc)
    };
    if (typeof chrome === "undefined" || !chrome.scripting || !chrome.tabs) {
      setStatus("Insert works inside the browser extension — use Copy here.", "err");
      return;
    }
    var paths = attachmentPaths();
    resolveMailTab(function (tabId) {
      if (tabId == null) { setStatus("Open Outlook or Gmail in a window first, then click Insert.", "err"); return; }
      if (!paths.length) { fill(tabId, null); return; }
      setStatus("Reading " + paths.length + " attachment" + (paths.length === 1 ? "" : "s") + "…", "");
      PEOPL_FILES.readAll(paths, function (err, files) {
        if (err) { setStatus(err + " Nothing was inserted.", "err"); return; }
        fill(tabId, files);
      });
    });

    function fill(tabId, files) {
      chrome.scripting.executeScript(
        { target: { tabId: tabId }, func: pageFill, args: [payload] },
        function (results) {
          if (chrome.runtime.lastError) { setStatus("Couldn't reach the mail window — use Copy, then paste.", "err"); return; }
          var r = (results && results[0] && results[0].result) || {};
          var msg = summarize(payload, r);
          if (!files || !files.length) { setStatus(msg, r.body ? "ok" : "err"); return; }
          chrome.scripting.executeScript(
            { target: { tabId: tabId }, func: pageAttach, args: [files] },
            function (res2) {
              var a = (!chrome.runtime.lastError && res2 && res2[0] && res2[0].result) || {};
              var names = files.map(function (f) { return f.name; }).join(", ");
              if (a.ok) setStatus(msg + " Attached: " + names + " ✓ (check the attachment bar).", "ok");
              else setStatus(msg + " Couldn't attach " + names + (a.error ? " (" + a.error + ")" : "") +
                             " — drag the files in, or use the mail page's own Attach.", "err");
            }
          );
        }
      );
    }
  }

  // Runs IN the mail page. Rebuilds the files and hands them to Outlook / Gmail the
  // way a user would: first through the page's own file input (what Outlook's
  // "Attach > Browse this computer" and Gmail's paper clip use), else by dropping
  // them on the message body. Both show the files in their attachment bar.
  function pageAttach(files) {
    try {
      var dt = new DataTransfer();
      files.forEach(function (f) {
        var bin = atob(f.b64), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        dt.items.add(new File([bytes], f.name, { type: f.type, lastModified: Date.now() }));
      });
      function visible(el) { return el && el.offsetParent !== null; }
      var body = null;
      var eds = document.querySelectorAll('[contenteditable="true"][aria-label*="essage body" i],[contenteditable="true"][role="textbox"],div[contenteditable="true"]');
      for (var j = 0; j < eds.length; j++) { if (visible(eds[j]) && eds[j].offsetHeight > 60) { body = eds[j]; break; } }

      // 1) The page's attach input (not image-only ones used for inline pictures).
      var inputs = Array.prototype.slice.call(document.querySelectorAll('input[type="file"]')).filter(function (inp) {
        var acc = (inp.getAttribute("accept") || "").toLowerCase();
        return !acc || acc === "*" || acc.indexOf("*/*") >= 0;
      });
      if (inputs.length) {
        var inp = inputs.filter(function (x) { return x.multiple; })[0] || inputs[0];
        inp.files = dt.files;
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, via: "input" };
      }
      // 2) Drop on the message body.
      if (!body) return { ok: false, error: "no message body found" };
      var rect = body.getBoundingClientRect();
      var x = rect.left + Math.min(40, rect.width / 2), y = rect.top + Math.min(40, rect.height / 2);
      ["dragenter", "dragover", "drop"].forEach(function (type) {
        var ev = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt });
        body.dispatchEvent(ev);
      });
      return { ok: true, via: "drop" };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }

  // Outlook on the web or Gmail; keep in step with isMailPage() in sw.js.
  function resolveMailTab(cb) {
    function ok(url) {
      return /^https:\/\/(([^/]*\.)?(outlook\.(office|office365|live)\.com|outlook\.cloud\.microsoft)|mail\.google\.com)\//.test(url || "");
    }
    function fallback() {
      chrome.tabs.query({}, function (tabs) {
        var hits = (tabs || []).filter(function (t) { return ok(t.url); });
        var pick = hits.filter(function (t) { return t.active; })[0] || hits[0];
        cb(pick ? pick.id : null);
      });
    }
    if (chrome.storage && chrome.storage.session) {
      chrome.storage.session.get("targetTabId", function (res) {
        var id = res && res.targetTabId;
        if (id == null) return fallback();
        chrome.tabs.get(id, function (tab) {
          if (!chrome.runtime.lastError && tab && ok(tab.url)) cb(tab.id); else fallback();
        });
      });
    } else { fallback(); }
  }

  function summarize(payload, r) {
    var done = [], missed = [];
    if (payload.bodyHtml) (r.body ? done : missed).push("body");
    if (payload.subject) (r.subject ? done : missed).push("subject");
    if (payload.to) (r.to ? done : missed).push("To");
    if (payload.cc) (r.cc ? done : missed).push("Cc");
    if (payload.bcc) (r.bcc ? done : missed).push("Bcc");
    var check = r.unresolved && r.unresolved.length
      ? " " + (r.site || "The mail page") + " didn't accept " + r.unresolved.join(", ") + " — pick " + (r.unresolved.length === 1 ? "it" : "them") + " from its list."
      : "";
    if (!missed.length) return "Filled ✓ (" + done.join(", ") + ")" + check;
    if (!done.length) return "Couldn't fill the compose window — use Copy, then paste.";
    return "Filled " + done.join(", ") + "; couldn't set " + missed.join(", ") + " — set those manually." + check;
  }

  function pageFill(payload) {
    var report = { body: false, subject: false, to: false, cc: false, bcc: false };
    var GMAIL = location.hostname === "mail.google.com";
    report.site = GMAIL ? "Gmail" : "Outlook";
    // Where subject and recipient boxes are looked for. In Gmail it becomes the
    // compose window holding the body (several can be open); Outlook: the page.
    var scope = document;
    function visible(el) { return el && el.offsetParent !== null; }
    function findOne(selectors) {
      for (var i = 0; i < selectors.length; i++) {
        var list = scope.querySelectorAll(selectors[i]);
        for (var j = 0; j < list.length; j++) if (visible(list[j])) return list[j];
      }
      return null;
    }
    function setNativeValue(el, val) {
      var proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      var desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, val); else el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function pressEnter(el) {
      ["keydown", "keypress", "keyup"].forEach(function (type) {
        el.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
      });
    }
    function isEditable(el) {
      return !!(el && (el.isContentEditable ||
        (el.getAttribute && (el.getAttribute("contenteditable") === "true" || el.getAttribute("contenteditable") === ""))));
    }
    function isRecipWell(el) {
      for (var n = el; n && n !== document.body; n = n.parentElement) {
        var l = n.getAttribute && n.getAttribute("aria-label");
        if (l && /^(to|cc|bcc)( recipients)?$/i.test(l.trim())) return true;   // Gmail: "To recipients"
      }
      return false;
    }
    // A paste the page handles itself (Gmail, v1.8). Gmail enforces Trusted Types:
    // execCommand("insertHTML") and createContextualFragment with a plain string
    // throw "This document requires 'TrustedHTML' assignment", and a typed "," or
    // a synthetic Enter / blur leaves addresses as plain text in a recipient box.
    // A paste event carrying the text is taken in by Gmail's own paste handling:
    // formatted body text, and one recipient chip per address (checked in real
    // Gmail, 2026-12-10). True when the page took it (it cancels the event).
    function pasteInto(el, html, text) {
      var dt = new DataTransfer();
      if (html) dt.setData("text/html", html);
      dt.setData("text/plain", text || "");
      return !el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }
    // Gmail: the compose window = the nearest ancestor of the body with a To box.
    function gmailCompose(body) {
      for (var n = body; n && n !== document.body; n = n.parentElement)
        if (n.querySelector('input[aria-label="To recipients" i]')) return n;
      return null;
    }

    if (payload.bodyHtml) {
      var sel = window.getSelection();
      var editable = document.activeElement;
      if (!isEditable(editable) && sel && sel.rangeCount) {
        var node = sel.anchorNode;
        while (node && node.nodeType === 3) node = node.parentNode;
        while (node && !isEditable(node)) node = node.parentElement;
        if (node) editable = node;
      }
      // Never the To / Cc / Bcc box: a new message starts with the cursor in To,
      // and the body used to land there (found in real Outlook, 2026-12-02).
      if (!isEditable(editable) || isRecipWell(editable)) {
        editable = findOne(['[contenteditable="true"][aria-label*="essage body" i]']);
        if (!editable) {
          var cands = Array.prototype.slice.call(document.querySelectorAll('[contenteditable="true"],[contenteditable=""],[role="textbox"]'))
            .filter(function (e) { return e.offsetParent !== null && !isRecipWell(e); });
          cands.sort(function (a, b) { return (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight); });
          editable = cands[0];
        }
      }
      if (isEditable(editable)) {
        editable.focus();
        try {
          var s = window.getSelection();
          if (!(s && s.rangeCount && editable.contains(s.anchorNode))) {
            var range = document.createRange(); range.selectNodeContents(editable); range.collapse(false);
            s.removeAllRanges(); s.addRange(range);
          }
          var okIns = false;
          try { okIns = document.execCommand("insertHTML", false, payload.bodyHtml); } catch (e) { okIns = false; }
          if (!okIns) okIns = pasteInto(editable, payload.bodyHtml, payload.bodyText);
          if (!okIns) {                                    // last resort, where Trusted Types don't block it
            try { var r2 = s.getRangeAt(0); r2.insertNode(r2.createContextualFragment(payload.bodyHtml)); okIns = true; } catch (e) {}
          }
          report.body = okIns;
        } catch (e) { report.body = false; }
      }
      if (GMAIL && isEditable(editable)) scope = gmailCompose(editable) || document;
    }

    if (payload.subject) {
      var subj = findOne(['input[name="subjectbox"]', 'input[aria-label="Add a subject"]', 'input[aria-label*="subject" i]',
                          'input[placeholder*="subject" i]', 'input[id*="Subject" i]']);
      if (subj) { setNativeValue(subj, payload.subject); report.subject = true; }
    }

    /* Recipients (v1.7.1). Each address is TYPED (execCommand insertText fires
     * the same beforeinput/input events as real typing), then ";" is typed as a
     * separate step, which makes Outlook turn it into a recipient straight away,
     * without picking it from the suggestion list. Verified in real Outlook
     * (outlook.cloud.microsoft, 2026-12-02): "addr;" typed in one go stays plain
     * text, and a synthetic ";" keydown is ignored; a lone ";" insert works, for
     * bare addresses and "Name <addr>" alike. Addresses go in one at a time, waiting for each
     * to resolve; one still sitting as plain text after a moment gets Enter (by
     * then the suggestions have loaded), then one more wait. The field is looked
     * up again every time because Outlook re-renders it after each recipient.
     * The old way set the value and pressed Enter at once: the suggestions
     * weren't loaded yet, so each address waited for a click, and with several
     * addresses each one overwrote the one before.
     * Gmail (v1.8) works differently, see fillGmail(). */
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function recipField(kind) {
      var L = { to: "To", cc: "Cc", bcc: "Bcc" }[kind];
      var exact = findOne(['input[aria-label="' + L + '"]', 'div[role="textbox"][aria-label="' + L + '"]',
                           '[contenteditable="true"][aria-label="' + L + '"]',
                           'input[aria-label="' + L + ' recipients" i]']);   // Gmail: "To recipients", "CC recipients"
      if (exact) return exact;
      // Looser label match, as a whole word: "Cc" must not pick up "Bcc".
      var word = new RegExp("(^|[^a-z])" + L + "([^a-z]|$)", "i");
      var list = scope.querySelectorAll('input[aria-label],div[role="textbox"][aria-label],[contenteditable="true"][aria-label]');
      for (var i = 0; i < list.length; i++) if (visible(list[i]) && word.test(list[i].getAttribute("aria-label"))) return list[i];
      return null;
    }
    // A hidden Cc / Bcc box: click the link or button that shows it (Gmail's
    // "Add Cc recipients", Outlook's "Cc"), then wait for the box to appear.
    async function reveal(kind) {
      var L = { cc: "Cc", bcc: "Bcc" }[kind];
      if (!L) return null;
      var byLabel = new RegExp("^(add|show) " + L + "\\b", "i");
      var list = scope.querySelectorAll('[role="link"],[role="button"],button,span[aria-label]');
      var hit = null;
      for (var i = 0; i < list.length && !hit; i++) {
        var el = list[i];
        if (!visible(el)) continue;
        if (byLabel.test((el.getAttribute("aria-label") || "").trim()) || el.textContent.trim() === L) hit = el;
      }
      if (!hit) return null;
      hit.click();
      for (var t = 0; t < 15; t++) { await sleep(100); var f = recipField(kind); if (f) return f; }
      return null;
    }
    function isText(f) { return f.tagName === "INPUT" || f.tagName === "TEXTAREA"; }
    // Free text still typed in the field: recipient pills already made don't count.
    function pending(f) {
      if (!f) return "";
      if (isText(f)) return f.value.replace(/\u200b/g, "").trim();
      var c = f.cloneNode(true);
      c.querySelectorAll('[contenteditable="false"],[role="button"],[role="listitem"],[role="option"],button')
        .forEach(function (n) { n.remove(); });
      return c.textContent.replace(/\u200b/g, "").trim();
    }
    function stillTyped(f, addr) { var p = pending(f); return !!p && p.indexOf(addr) >= 0; }
    function typeInto(f, text) {
      f.focus();
      if (!isText(f)) {
        var r = document.createRange(); r.selectNodeContents(f); r.collapse(false);
        var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      }
      var ok = false;
      try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
      if (ok) return;
      if (isText(f)) setNativeValue(f, f.value + text);
      else { f.textContent += text; f.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    async function fillRecip(kind, value) {
      var res = { found: false, left: [] };
      if (!value) return res;
      var addrs = value.split(/[;,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      for (var i = 0; i < addrs.length; i++) {
        var f = recipField(kind) || (i === 0 ? await reveal(kind) : null);
        if (!f) return res;
        res.found = true;
        typeInto(f, addrs[i]);
        await sleep(150);
        f = recipField(kind) || f;
        typeInto(f, ";");                                 // on its own: Outlook acts on a lone ";" only
        var done = false;
        for (var t = 0; t < 30 && !done; t++) {          // up to ~3 s
          await sleep(100);
          f = recipField(kind);
          done = !stillTyped(f, addrs[i]);
          if (!done && t === 9 && f) pressEnter(f);       // after ~1 s: take the suggestion
        }
        if (!done) {                                     // leave it, but don't let the next address run into it
          res.left.push(addrs[i]);
          if (f) typeInto(f, " ");
        }
      }
      return res;
    }

    /* Gmail (v1.8, checked in real Gmail 2026-12-10). While the cursor is in the
     * body, Gmail folds To / Cc / Bcc into one "Recipients" line and the boxes are
     * hidden: unfoldGmail() clicks that line. Cc and Bcc then still need their
     * "Add Cc / Bcc recipients" link (reveal()). Typed addresses stay plain text
     * there whatever follows them, so the whole list is PASTED into each box
     * (pasteInto) and Gmail makes one recipient per address. */
    async function unfoldGmail() {
      var to = scope.querySelector('input[aria-label="To recipients" i]');
      if (!to || visible(to)) return;
      var anc = to;
      while (anc && !visible(anc)) anc = anc.parentElement;
      var line = anc && Array.prototype.slice.call(anc.querySelectorAll("[tabindex]"))
        .filter(function (e) { return visible(e) && !e.contains(to); })[0];
      if (!line) return;
      line.click(); line.focus();
      for (var t = 0; t < 15 && !visible(to); t++) await sleep(100);
    }
    async function fillGmail(kind, value) {
      var res = { found: false, left: [] };
      if (!value) return res;
      var f = recipField(kind) || await reveal(kind);
      if (!f) return res;
      res.found = true;
      f.focus();
      pasteInto(f, "", value.split(/[;,]+/).map(function (s) { return s.trim(); }).filter(Boolean).join(", "));
      await sleep(800);
      var left = pending(recipField(kind) || f);
      if (left) res.left.push(left);
      return res;
    }

    return (async function () {
      if (GMAIL && (payload.to || payload.cc || payload.bcc)) await unfoldGmail();
      for (var k of ["to", "cc", "bcc"]) {
        var r = await (GMAIL ? fillGmail : fillRecip)(k, payload[k]);
        report[k] = r.found;
        if (r.left.length) report.unresolved = (report.unresolved || []).concat(r.left);
      }
      return report;
    })();
  }

  // ---- copy ---------------------------------------------------------------
  function onCopy() {
    if (!current) return;
    var md = resolvedBody();
    var html = PEOPL_MD.toEmailHtml(md);
    var plain = PEOPL_MD.strip(md);
    if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== "undefined") {
      try {
        var item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" })
        });
        navigator.clipboard.write([item]).then(
          function () {
            setStatus("Copied with formatting ✓ — paste into your email." +
              (attachmentPaths().length ? " Attachments aren't copied: use Insert, or attach them in Outlook." : ""), "ok");
          },
          plainCopy
        );
        return;
      } catch (e) { /* fall back */ }
    }
    plainCopy();
    function plainCopy() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(plain).then(
          function () { setStatus("Copied ✓ — paste into your email.", "ok"); },
          function () { setStatus("Copy failed — select the preview text and copy manually.", "err"); }
        );
      } else { setStatus("Clipboard not available.", "err"); }
    }
  }

  // ---- remember expanded paragraph-field heights -------------------------
  function loadFieldHeights(cb) {
    if (typeof chrome === "undefined" || !chrome.storage) { fieldHeights = {}; cb(); return; }
    chrome.storage.local.get(HEIGHTS_KEY, function (res) { fieldHeights = (res && res[HEIGHTS_KEY]) || {}; cb(); });
  }
  function onFieldResize(entries) {
    var changed = false;
    entries.forEach(function (e) {
      var id = e.target.dataset && e.target.dataset.fid;
      if (!id) return;
      var h = Math.round(e.target.offsetHeight);
      if (h > 0 && fieldHeights[id] !== h) { fieldHeights[id] = h; changed = true; }
    });
    if (changed) scheduleHeightsSave();
  }
  function scheduleHeightsSave() {
    if (typeof chrome === "undefined" || !chrome.storage) return;
    if (hSaveTimer) clearTimeout(hSaveTimer);
    hSaveTimer = setTimeout(function () {
      var o = {}; o[HEIGHTS_KEY] = fieldHeights;
      try { chrome.storage.local.set(o); } catch (e) {}
    }, 400);
  }

  // ---- resizable preview pane (compose) ----------------------------------
  function setupComposeSplitter() {
    var sp = document.getElementById("cmp-splitter");
    var cols = document.querySelector(".cols");
    if (!sp || !cols) return;
    var GUT = 6, MINFIELDS = 220;
    function clampPw(pw) {
      var w = cols.getBoundingClientRect().width;
      var maxPw = w - GUT - MINFIELDS;
      return Math.max(220, Math.min(pw, Math.max(260, maxPw)));
    }
    function setPw(pw) { cols.style.setProperty("--pw", clampPw(pw) + "px"); }
    function curPw() { return parseInt(getComputedStyle(cols).getPropertyValue("--pw"), 10); }
    var dragging = false;
    function onMove(e) { if (dragging) setPw(cols.getBoundingClientRect().right - e.clientX); }
    function onUp() {
      if (!dragging) return;
      dragging = false; sp.classList.remove("dragging"); document.body.style.cursor = "";
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      var w = curPw();
      if (w && typeof chrome !== "undefined" && chrome.storage) chrome.storage.local.set({ peoplComposePreviewW: w });
    }
    sp.addEventListener("pointerdown", function (e) {
      dragging = true; sp.classList.add("dragging"); document.body.style.cursor = "col-resize"; e.preventDefault();
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
    });
    window.addEventListener("resize", function () { var c = curPw(); if (c) setPw(c); });
    function applyInitial(w) { requestAnimationFrame(function () { setPw(w || 320); }); }
    if (typeof chrome !== "undefined" && chrome.storage) {
      chrome.storage.local.get("peoplComposePreviewW", function (res) { applyInitial(res && res.peoplComposePreviewW); });
    } else { applyInitial(320); }
  }

  // ---- utilities ----------------------------------------------------------
  function shallow(o) { var r = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }
  function esc(text) { return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function prettify(id) { return id.replace(/[-_]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function camel(id) { return id.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); }); }
  function setStatus(msg, kind) {
    if (!els.status) return;
    els.status.textContent = msg || "";
    els.status.className = "status" + (kind ? " " + kind : "");
  }
})();
