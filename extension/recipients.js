/* Standard recipient fields — shared by the popup, the editor and store.js.
 *
 * Every template gets the same four address fields:
 *   To  {{primary-email}}    required; filled from Twenty with the person's email
 *   Cc  {{internal-cc}}      (v1.9) ALWAYS included, no tick box; the internal people
 *                            this template always copies in (e.g. sales@…, info@…).
 *                            Its addresses are the field's default, changed per template
 *                            in ✎ Edit templates, or per email in the form.
 *   Cc  {{secondary-email}}  optional, OFF until ticked; filled from Twenty with the firm's email
 *   Bcc {{bcc-email}}        optional, ON (an empty box adds nothing); never filled from Twenty
 * Several addresses go in one box separated by commas (or ;). Insert splits them
 * (popup.js recipients()) and types each into Outlook as its own recipient.
 *
 * ensure(t) brings a template up to VERSION, one step per version, and runs each
 * step ONCE per template (the recipientFields mark holds the version reached), so
 * a field you later remove in the editor stays removed.
 *   Step 1 (v1.8) adds a field to a recipient line only when that line has no
 *     {{field}} yet, so a template's own field (e.g. {{cc-emails}}) is kept; fixed
 *     addresses stay in front of it ("info@…; {{secondary-email}}").
 *   Step 2 (v1.9) puts {{internal-cc}} first in the Cc line and moves the line's
 *     fixed addresses into that field's default, so they can be changed in the
 *     editor like any other field ("info@…; {{secondary-email}}" becomes
 *     "{{internal-cc}}; {{secondary-email}}" with Internal Cc = "info@…"). */
(function () {
  "use strict";

  var MARK = "recipientFields";
  var VERSION = 2;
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
  var INTERNAL = {
    line: "cc", id: "internal-cc",
    slot: { label: "Internal Cc (always included)", type: "text",
            placeholder: "e.g. sales@lynxlandscaping.com.au, info@lynxlandscaping.com.au" }
  };
  var HAS_TOKEN = /\{\{\s*[\w.\-]+\s*\}\}/;

  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function parts(line) {
    return String(line || "").split(/[;,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function step1(t) {
    FIELDS.forEach(function (f) {
      var line = String(t[f.line] || "").trim().replace(/[;,\s]+$/, "");
      if (HAS_TOKEN.test(line)) return;                     // the template already has its own field here
      t[f.line] = (line ? line + "; " : "") + "{{" + f.id + "}}";
      if (!t.slots[f.id]) t.slots[f.id] = copy(f.slot);
    });
  }

  function step2(t) {
    var f = INTERNAL, token = "{{" + f.id + "}}";
    var p = parts(t[f.line]);
    if (p.some(function (s) { return s.replace(/\s+/g, "") === token; })) return;   // already there
    // anything holding a {{field}} (also "{{name}}@x.com") stays in the line; only plain addresses move
    var fixed = p.filter(function (s) { return !HAS_TOKEN.test(s); });
    var kept = p.filter(function (s) { return HAS_TOKEN.test(s); });
    t[f.line] = [token].concat(kept).join("; ");
    if (!t.slots[f.id]) t.slots[f.id] = copy(f.slot);
    var slot = t.slots[f.id];
    if (fixed.length) slot.default = [slot.default].concat(fixed).filter(Boolean).join(", ");
  }

  // Returns true when t was changed.
  function ensure(t) {
    if (!t || typeof t !== "object") return false;
    var have = Number(t[MARK]) || 0;                        // old templates carry true or 1
    if (have >= VERSION) return false;
    t.slots = t.slots || {};
    if (have < 1) step1(t);
    if (have < 2) step2(t);
    t[MARK] = VERSION;
    return true;
  }

  function ensureAll(list) {
    var changed = false;
    (list || []).forEach(function (t) { if (ensure(t)) changed = true; });
    return changed;
  }

  window.PEOPL_RECIPIENTS = { MARK: MARK, VERSION: VERSION, FIELDS: FIELDS.concat([INTERNAL]),
                              ensure: ensure, ensureAll: ensureAll };
})();
