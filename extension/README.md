# PEOPL Email Templates — Chrome / Edge extension

A browser-extension version of the template tool that works **without any Outlook
or IT permissions** — it isn't an Office add-in, so tenant add-in blocks don't
apply. It inserts straight into the **Outlook on the web** or **Gmail** (v1.8) compose
box (with Copy as a fallback that works anywhere).

## Install (developer mode — one time)

1. Open **`chrome://extensions`** (Chrome) or **`edge://extensions`** (Edge).
2. Turn on **Developer mode** (toggle, top-right in Chrome / left sidebar in Edge).
3. Click **Load unpacked**.
4. Select this folder:
   `G:\GRAPHICS\Plugins\OUTLOOK PWA\peopl-outlook-tools\extension`
5. Pin it: click the puzzle-piece icon in the toolbar and pin **PEOPL Email Templates**.

It stays installed across restarts. (Developer-mode extensions show a "Disable
developer mode extensions" nudge on browser start — just dismiss it.)

Clicking the toolbar icon — or pressing **Alt+Shift+E** — opens the tool in its own
**resizable window** that floats beside Outlook and **stays open** while you work. This works
whether Outlook is a normal browser tab **or installed as an app / PWA** (app windows don't
show the toolbar popup or side panel, so a separate window is used). Snap it next to Outlook
with **Win + ←/→**; resize it to whatever's comfortable. It **reopens at the size and position
you left it** (v1.5.1; a maximised window isn't remembered, and a position on a monitor that's
gone falls back to the default spot). Clicking the icon again brings the open window forward
instead of opening a second one.

> Inside an Outlook **app window** there's no toolbar icon — use **Alt+Shift+E**, or the app
> window's **"…" → Extensions → PEOPL Email Templates**, to open the tool.

### Look (v1.6)
The window uses the **PEOPL UI theme** (moss accent, light or dark with Windows / Edge), the same look as
PEOPL's other apps. The colours come from `peopl-theme.css`, a generated copy of the central theme at
`G:\AI\PEOPL-UI-THEME` - never edit it; when the theme changes, copy the new
`generated\css\peopl-theme.css` over it, raise the version in `manifest.json` and **Reload** the extension.
`popup.css` and `editor.css` only map their own colour names onto the theme's `--peopl-*` tokens.
**Two columns (v1.10).** When the fields pane is wide enough (about 475 px), short fields sit two to a row
(To beside Internal Cc, Address beside Client name, Template beside Fill from Twenty); paragraph boxes keep the
full width. A narrower pane goes back to one column. `test\layout-harness.html` opens the real window as a plain
page (with your local templates, nothing sent) to check the layout in a browser.
The toolbar icon (v1.8) is the theme's olive envelope, drawn by `tools\make-icons.py` (olive, black and
greyscale only, per the theme's Icons rule; `test\icon-preview.png` shows it on both backgrounds).

## Use it

1. Open **Outlook on the web** or **Gmail** and start a **new email / reply**.
2. **Click into the message body** (so the cursor is there).
3. Open the tool with **Alt+Shift+E** (works inside the Outlook app window) or the toolbar icon.
4. Pick a template, set the dropdowns, fill in the fields — preview updates live.
5. **Insert into email** fills the **body** at your cursor, plus the **Subject** and any
   **To / Cc / Bcc** the template carries. The status line reports what landed.
   Each address is typed with a `;` after it, so Outlook accepts it without a click
   (v1.7.1); addresses go in one by one, about a second each. Any Outlook didn't accept is
   named in the status line, for you to pick from its list.

### Gmail — v1.8
**Insert** works the same in Gmail (`mail.google.com`, a tab or the installed Gmail app): body at
the cursor (never in a recipient box), subject, To / Cc / Bcc and attachments, in the compose window
your cursor is in. When the tool window opens it remembers the Outlook or Gmail tab you were in; with
both open, open the tool from the one you are writing in.

How it does it (found in real Gmail, 2026-12-10; the first v1.8 try did nothing there):
- Gmail blocks pages and extensions from inserting HTML ("Trusted Types"), so the body is **pasted**
  (the tool hands Gmail a paste of the formatted text); Gmail keeps the bold, lists and links.
- While the cursor is in the body, Gmail folds To / Cc / Bcc into one **Recipients** line; the tool
  clicks it open, then clicks **Cc** / **Bcc** to show those boxes.
- Typed addresses stay plain text in Gmail, so each box gets its list **pasted**, and Gmail makes one
  recipient per address.

### To / Cc / Bcc on every template — v1.8 (Internal Cc v1.9)
Every template has the same address fields:

| Field | Goes into | Behaviour |
|---|---|---|
| **Primary email (To)** `{{primary-email}}` | To | Filled from Twenty with the person's email. |
| **Secondary email (Cc)** `{{secondary-email}}` | Cc | Optional, **off** until ticked; filled from Twenty with the firm's email. |
| **Bcc email** `{{bcc-email}}` | Bcc | Optional, **on** (left empty, it adds nothing); not filled from Twenty. |
| **Internal Cc (always included)** `{{internal-cc}}` (v1.9) | Cc, first | **Always** included, no tick box: the internal people this template always copies in (e.g. `sales@…, info@…`). Not filled from Twenty. |

**Internal Cc — v1.9.** Each template has its own Internal Cc list. **Change who it copies in** for every
future email in **✎ Edit templates** → the template → the **Internal Cc** field card → **Default**; change it for
one email in the form's **Internal Cc** box (**Reset** goes back to the template's list). Leave it empty and it
adds nothing. When a template is first loaded by v1.9, any fixed addresses already in its Cc line (e.g.
`info@…`) move into its Internal Cc default, so nothing is lost. Like every field, a value you type is remembered
by field name when you switch templates, until **Reset**.

**No sign-off (v1.9).** Templates no longer carry a sign-off field: Outlook or Gmail adds your own email
signature. **+ New template** starts without one.

Type several addresses in one box separated by **commas** (or `;`); each becomes its own
recipient. A template's fixed addresses stay (e.g. Cc `info@…; {{secondary-email}}`), and a
template that already has its own field in a line (e.g. Cc `{{cc-emails}}`) keeps it. The fields are
added **once** per template (marked `recipientFields`), when it is first loaded, imported or
created with **+ New template**; remove one in **✎ Edit templates** and it stays removed.

> Subject is reliable; recipient boxes are **best-effort** on Outlook web (it's a fussy
> custom control). Glance at them after inserting — if one didn't fill, set it manually,
> or use **Copy** for the body. Everything is shown in the preview so it's easy to check.

### Fill from Twenty (CRM) — v1.4
The **Fill from Twenty** box (under Template) looks up a person or firm in the local
**Twenty CRM** (default `http://localhost:3000`) and fills the template's linked fields.
It only reads from Twenty and writes nothing back.

- **One-time setup:** click **⚙ Twenty**, paste an API key (in Twenty: **Settings → APIs &
  Webhooks → Create API key**), then **Save & test**. You should see "Connected to Twenty ✓".
  The key is kept in this browser's extension storage only, never in Export or in this repo.
- **Use:** type part of a name, then pick "Person — Firm" or "Firm (firm, no person)" from the list.
  The status line says which fields were filled and which were empty in Twenty.
- **Which fields fill:** each text or paragraph field has a **Fill from Twenty** setting in
  **✎ Edit templates**: the person's email (or the firm's email if the person has none), the firm's
  email (left blank if it is already the To address), first name, full name, job title, or firm
  name. Fields named `primary-email`, `secondary-email` and `attention` are linked by default
  (person email, firm email, first name); pick "— not linked —" to switch one off.
- An optional field keeps its include / skip tick. For example, the architect follow-up's Cc is
  filled with the firm's address but stays off until you tick it.
- If Twenty isn't running, the status line says so and the rest of the tool works as before.

### Attachments — v1.5
Files are attached by **path**, so the latest version of the file goes out each time.

- **One-time setup:** run `native-host\install.ps1` (below). It registers a small local helper
  that the extension needs to open the Windows file dialog and read the files; a browser
  extension can do neither by itself. Then reload the extension.
  The script always writes the registration from a separate normal process. When it was run
  from a terminal inside a packaged app (the Claude desktop app), Windows silently kept the
  registry entry private to that app, and Edge reported "Specified native messaging host not
  found" (2026-11-24).
- **In a template** (✎ Edit templates): the **Attachments** box under Bcc takes one file path per
  line (`{{fields}}` work too). **Browse…** opens the Windows dialog and adds the full paths.
- **Per email:** the compose form's **Attachments** box is prefilled from the template. Change
  or add paths, or use **Browse…**. Each file shows its size, or "Not found" in red.
  Switching template takes the new template's list; **Reset** goes back to it; saved forms keep it.
- **Insert** reads the files, fills the email, then hands the files to Outlook through its own
  attach input (or drops them on the message body). Check Outlook's attachment bar. If a file
  didn't attach, drag it in. **Copy** doesn't carry attachments.

```powershell
powershell -ExecutionPolicy Bypass -File "<repo>\native-host\install.ps1"
```
It registers `com.peopl.files` for Edge and Chrome under your user only (no admin), allowed for
this extension's ID only (`ejljeppjlklbgklmfbcgnjnojdefmbci`, the ID Edge gives this unpacked
folder). If you move the folder, or the ID shown at `edge://extensions` changes, re-run it with
`-ExtensionId <new id>`. Remove it with `-Uninstall`.

### Saved forms & remembered entries
- The form **remembers what you've typed** — switching templates, or editing one, keeps your
  entries (matched by field name). **Reset** clears them back to the template defaults.
- **Saved forms** (top of the window) save a template *with your filled-in values* under a name:
  fill it in → **Save as…** → name it (e.g. "Smith – fee proposal"). Pick it from the **Saved forms**
  list anytime to reload, then Insert. **Save** overwrites the loaded form in place (no rename);
  **🗑** deletes the selected one. Templates stay the blank masters.

## Creating & editing templates (no code)

In the tool window, click **✎ Edit templates** (top-right). The editor **slides out in the
same window**; click **‹ Done** to slide back to your form. Changes sync live — your compose
form updates as you edit. (Right-click the toolbar icon → **Options** still opens it in a full
tab too.) The editor:

- **+ New template** — start a fresh one (comes pre-wired with `{{client}}`; no sign-off, your email signature does that).
- **Template name / Subject / Email body** — type your email. Put a `{{field}}` wherever
  a bit should be fill-in or a dropdown, e.g. `Hi {{client}},`.
- **Recipients (To / Cc / Bcc)** — each starts with the standard field (`{{primary-email}}`,
  `{{internal-cc}}` + `{{secondary-email}}`, `{{bcc-email}}`, see v1.8 / v1.9 above). Add **fixed addresses** (e.g.
  `studio@lynxlandscaping.com`) or other `{{fields}}`. Separate several with `,` or `;`.
- **Make selected text a field** — highlight a word/phrase in the body and click this to
  turn it into a `{{field}}` (the highlighted text becomes its default value).
- **Formatting** — every text area (the **body**, each **dropdown option**, and **paragraph
  field defaults**) has its own little **B / i / • / 1. / ↗** toolbar. Select text and click,
  or type the marks directly: `**bold**`, `*italic*`, `- bullets`, `1. numbered`,
  `[text](https://…)`. The preview shows it rendered, and it inserts into Outlook as real
  bold / italics / lists / links — so a dropdown option can be a bold sentence or a numbered block.
  Pressing **Enter** in a numbered/bulleted list **auto-continues** it (Enter on an empty item ends
  the list). The main compose window's paragraph fields have the same toolbar. The **colour swatch**
  (defaults to black) colours the selected text. Inserted email text takes Outlook's own default
  colour, like typed text (so it reads correctly in dark mode; v1.5), and line spacing is
  exactly as typed — every blank line in the body is a blank line in the email (two in a row = two).
- **Fields** — each `{{field}}` gets a card. Pick its type:
  - **Text field** / **Paragraph field** → a fill-in box (with optional placeholder + default).
  - **Dropdown** → add options (a short *menu label* + the *text inserted*), and a default choice.
  - **Optional** → tick this to give the field an **include / skip checkbox** in the popup — ideal
    for paragraphs you sometimes leave out. Skipping one also tidies up the leftover blank line.
    Use *"Leave it OFF by default"* for paragraphs you only add occasionally.
- Changes **auto-save** to your browser as you type.
- **Export** downloads a JSON backup; **Import** restores it (or moves templates to another PC).
- **Reset to samples** restores the original examples.

### Reload-to-import — v1.7
A template file saved in this `extension` folder as **`import-templates.json`** (the same
shape as **Export**: a list of templates, or one template) is merged in when you click
**Reload** on the extension at `edge://extensions` (or the next time the browser starts):
- a template with the same id (or, failing that, the same name) is **replaced**; new ones are
  **added** at the end; templates not in the file are **left alone** (unlike **Import**,
  which replaces the whole list);
- each file is applied **once** — edits you make in the editor afterwards survive later
  Reloads until a different file is dropped in.

This is how Claude hands over template changes without you clicking Import. The file is
git-ignored, because live templates hold client names and addresses and this repo is public.

> Templates are stored per browser profile. To back them up to GitHub, **Export** the
> JSON and commit it (or paste it into `templates.js`), then `/backup`.

### Advanced: edit the file directly
The starter templates live in [`templates.js`](templates.js) (same shape). Editing the
file is optional now that the editor exists; if you do, click the **reload** (↻) icon on
the extension at `chrome://extensions`.

## How it works / privacy

- A toolbar **popup** (this UI) builds the email text locally in your browser.
- On **Insert**, it runs a small script in the active tab (via `activeTab` +
  `scripting`) that drops the HTML at your cursor in the compose box. It only acts
  on the tab you're looking at, only when you click the button, and sends nothing
  anywhere — all processing is local.
- Templates are saved locally in your browser (`chrome.storage`); nothing is uploaded.
- **Fill from Twenty** makes one read-only request to your own Twenty server (localhost by
  default, the only non-Outlook host permission) when you use the box; nothing else is contacted.
- **Attachments** go through the local helper `com.peopl.files` (`native-host/`): it only shows
  the Open dialog, checks the paths you list, and reads those files for this extension. It runs
  only while the extension is using it and has no network access of its own.
