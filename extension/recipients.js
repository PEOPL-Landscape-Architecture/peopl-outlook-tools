/* Standard recipient fields (v1.8) — shared by the popup, the editor and store.js.
 *
 * Every template gets the same three address fields the architect follow-up has:
 *   To  {{primary-email}}    required; filled from Twenty with the person's email
 *   Cc  {{secondary-email}}  optional, OFF until ticked; filled from Twenty with the firm's email
 *   Bcc {{bcc-email}}        optional, ON (an empty box adds nothing); never filled from Twenty
 * Several addresses go in one box separated by commas (or ;). Insert splits them
 * (popup.js recipients()) and types each into Outlook as its own recipient.
 *
 * ensure(t) adds a field to a recipient line only when that line has no {{field}}
 * yet, so a template's own field (e.g. {{cc-emails}}) is kept; fixed addresses
 * stay in front of the new field ("info@…; {{secondary-email}}"). It runs ONCE
 * per template (the recipientFields mark), so a field you later remove in the
 * editor stays removed. */
(function () {
  "use strict";

  var MARK = "recipientFields";
  var FIELDS = [
    { line: "to", id: "primary-email",
      slot: { label: "Primary email (To)", type: "text",
              placeholder: "e.g. sarah@practice.com.au (several: separate with commas)" } },
    { line: "cc", id: "secondary-email",
      slot: { label: "Secondary email (Cc)", type: "text", optional: true, omitByDefault: true,
              placeholder: "e.g. info@practice.com.au (several: separate with commas)" } },
    { line: "bcc", id: "bcc-email",
      slot: { label: "Bcc email", type: "text", optional: true,
              placeholder: "e.g. someone@example.com (several: separate with commas)" } }
  ];
  var HAS_TOKEN = /\{\{\s*[\w.\-]+\s*\}\}/;

  // Returns true when t was changed.
  function ensure(t) {
    if (!t || typeof t !== "object" || t[MARK]) return false;
    t.slots = t.slots || {};
    FIELDS.forEach(function (f) {
      var line = String(t[f.line] || "").trim().replace(/[;,\s]+$/, "");
      if (HAS_TOKEN.test(line)) return;                     // the template already has its own field here
      t[f.line] = (line ? line + "; " : "") + "{{" + f.id + "}}";
      if (!t.slots[f.id]) t.slots[f.id] = JSON.parse(JSON.stringify(f.slot));
    });
    t[MARK] = 1;
    return true;
  }

  function ensureAll(list) {
    var changed = false;
    (list || []).forEach(function (t) { if (ensure(t)) changed = true; });
    return changed;
  }

  window.PEOPL_RECIPIENTS = { MARK: MARK, FIELDS: FIELDS, ensure: ensure, ensureAll: ensureAll };
})();
