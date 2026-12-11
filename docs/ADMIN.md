# Administering Rack

This guide is for whoever hosts the program: installing it, publishing a
layout, and configuring it with `config.json`. For how to use the program
itself, see [DOCUMENTATION.md](DOCUMENTATION.md).

## Contents

1. [What you are hosting](#1-what-you-are-hosting)
2. [Installing](#2-installing)
3. [The files a site adds](#3-the-files-a-site-adds)
4. [Publishing a layout](#4-publishing-a-layout)
5. [Configuring with config.json](#5-configuring-with-configjson)
6. [Settings reference](#6-settings-reference)
7. [Hiding buttons](#7-hiding-buttons)
8. [Read-only pages](#8-read-only-pages)
9. [The template library](#9-the-template-library)
10. [Keeping layouts on a server](#10-keeping-layouts-on-a-server)
11. [Linking to the page from other systems](#11-linking-to-the-page-from-other-systems)
12. [Updates and the browser cache](#12-updates-and-the-browser-cache)
13. [Security notes](#13-security-notes)
14. [Troubleshooting](#14-troubleshooting)

## 1. What you are hosting

Rack is a static web site: HTML, CSS and JavaScript files with no build step
and no server-side code. Any web server that can serve files will do.

There are three pages:

| Page | Purpose |
|---|---|
| `index.html` | The layout page: rooms, racks, devices, cables |
| `template.html` | The template designer, which builds `templates.json` |
| `config.html` | The settings designer, which builds `config.json` |

Everything a user does is kept in their own browser until they save. Nothing
is written to your server unless you set up the save API (section 10).

## 2. Installing

1. Copy the repository's files to a directory on your web server. Keep the
   structure: `index.html`, `template.html`, `config.html` and `sw.js` at the
   top, with the `css/` and `js/` directories beside them.
2. Serve it over HTTPS.
3. Open the directory's address in a browser.

The `examples/`, `tests/` and `docs/` directories and the Markdown files are
not needed at run time. Leave `examples/` in place if you want the **Load
the example** button on the empty page to work.

The page must be served by a web server. Opening `index.html` from disk
(`file://`) does not work, because browsers will not load the scripts that
way.

It works from any directory and under any page name; all addresses the
program uses are relative to the page.

## 3. The files a site adds

Three optional files sit beside `index.html`. None of them is part of the
repository, and all three are listed in `.gitignore` so they are not
committed by accident.

| File | What it does | Built with |
|---|---|---|
| `site.json` | The layout everyone sees when they open the page | **Save JSON** on the layout page |
| `config.json` | Overrides the program's default settings | `config.html` |
| `templates.json` | A library of device templates offered in every layout | `template.html` |

When a file is absent the program carries on without it: no `site.json`
means an empty start page, no `config.json` means the defaults, and no
`templates.json` means no library.

Examples to copy from are in `examples/`:

| File | What it is |
|---|---|
| `site.example.json` | A made-up rack with switches and servers, cabled |
| `site.minimal.example.json` | The least a layout can contain |
| `config.example.json` | Every setting with its default value |
| `templates.example.json` | A small template library |

## 4. Publishing a layout

1. Open the page and build or open the layout.
2. Choose **Save JSON**. The browser downloads the layout as a JSON file.
3. Put that file beside `index.html` as `site.json`.

From then on everyone who opens the page starts from that layout.

Visitors can still edit what they see. Their changes stay in their own
browser and never touch your `site.json`; they can save their own copy as a
file. To prevent editing, see section 8.

What a returning visitor sees:

- **No local edits:** the published `site.json`.
- **Local edits:** their own working copy, with a banner offering to save it
  or discard it and return to the published layout.
- **Local edits and a newer `site.json`:** both are offered with their
  dates, and the visitor chooses.

To update the published layout, replace `site.json`. Each save raises the
layout's `revision` number and stamps the time, which the page uses to tell
whether the published file changed since a visitor started editing.

## 5. Configuring with config.json

`config.json` is a JSON object placed beside `index.html`. It needs to hold
only the settings you want to change; everything else keeps its default.

```json
{
  "title": "Lab racks",
  "defaultRackHeight": 48,
  "buttons": { "settings": true }
}
```

### Using the settings designer

The easiest way to build the file is `config.html`:

1. Open `config.html` in the browser. If a `config.json` is already beside
   the page, the designer starts from it.
2. Work through the sections on the left. A dot marks a section that differs
   from the defaults.
3. Watch the right-hand panel: it shows the `config.json` being built, and
   lists warnings for anything that would not work.
4. Choose **Save JSON** to download `config.json`.
5. Put the file beside `index.html`. It applies the next time the layout
   page loads.

Other things the designer does:

- **Open JSON**, or dropping a file on the page, loads an existing
  `config.json`.
- **Reset this section** and **Reset all** go back to the defaults.
- Unsaved work is kept in the browser across a reload.
- Settings the program does not recognise are kept in the file unchanged.

The layout page has a **Settings** button that opens the designer. It is
hidden by default; show it with `"buttons": { "settings": true }`.

### How the file is read

- A setting of the wrong type is ignored and reported in a message on the
  page; the default is used.
- A list in `config.json` replaces the built-in list of the same name. To
  add one cable type, give the whole list including the built-in entries.
  `examples/config.example.json` has every list to copy from.
- `buttons` and `api` are the exceptions: name only the entries you change.
- `config.json` is always read from beside the page. It cannot be loaded
  from another address.

## 6. Settings reference

### General

| Setting | Default | Meaning |
|---|---|---|
| `title` | `"Rack"` | Shown in the browser tab |
| `readOnly` | `false` | Hide editing controls and block changes (section 8) |
| `theme` | `"auto"` | `"light"`, `"dark"`, or `"auto"` to follow the browser |
| `defaultRackHeight` | `42` | Height in U of a new rack |
| `uNumbering` | `"bottom-up"` | `"bottom-up"` puts U1 at the bottom; `"top-down"` at the top |
| `startOver` | `true` | Offer the **Start over** button |
| `showSource` | `false` | Show where the layout came from (a file name, `site.json`, an address) in the top bar |
| `sidebarClosed` | `false` | Start with the left panel closed; the ☰ button opens it. A visitor's own choice, once made, is remembered in their browser and wins. Ignored when `buttons.sidebar` is `false` |
| `showNewLayoutLabel` | `false` | Show "New layout" in the top bar beside a layout started from nothing |
| `buttons` | see section 7 | Which controls the layout page shows |

### Device kinds and statuses

| Setting | Meaning |
|---|---|
| `kinds` | What a device can be. Each entry is `{ "id", "label", "color" }` |
| `statuses` | Device statuses. Each entry is `{ "id", "label", "color", "shape" }` |
| `severities` | Colours for alerts: `{ "info", "warning", "critical" }` |
| `warrantyWarnDays` | List a device under Issues this many days before its warranty ends (default 60; 0 never warns) |

Layouts record the `id` of a kind or status, not its label. Rename labels
freely, but keep ids that layouts already use.

Some kind ids have built-in behaviour and should stay in the list:

| Id | Behaviour |
|---|---|
| `switch` | Has a fixed set of ports; does not gain ports when cabled |
| `patch-panel` | Each port takes one cable on the front and one on the rear |
| `chassis` | Holds nodes in bays |
| `pdu`, `ups` | Power sources with outlets and a capacity |
| `blank`, `other` | Blanking panels, and the fallback for an unknown kind |

The status id `planned` marks a device as not yet installed; planned devices
are drawn as dashed outlines.

A status `shape` is one of `none`, `circle`, `ring`, `square`, `triangle` or
`diamond`. Shapes let people tell statuses apart without relying on colour.

### Ports

| Setting | Meaning |
|---|---|
| `connectors` | Connector names offered for network ports |
| `speeds` | Port speeds offered |
| `powerConnectors` | Connector names offered for power inlets and outlets |
| `connectorCompatibility` | Groups of connectors that may be cabled to one another |

`connectorCompatibility` is a list of groups. A cable between two connectors
that share no group is flagged as a mismatch:

```json
{ "connectorCompatibility": [["RJ45"], ["SFP", "SFP+", "SFP28"], ["QSFP+", "QSFP28", "QSFP-DD"], ["LC"], ["MPO"]] }
```

### Cables

| Setting | Meaning |
|---|---|
| `cableTypes` | Cable types offered, such as `Cat6a` or `DAC` |
| `cableColors` | Colour swatches offered for cables: colour names or any CSS colour |
| `cableKinds` | The cables offered under **Add cable** |
| `powerCableKinds` | The cables offered under **Add cable** on the Power layer |
| `measure` | Allowances for estimating cable lengths |

Each `cableKinds` entry has a `label`, and optionally:

- `speed` and `connector`: decide which free port the cable takes at each end.
  An entry with neither takes any free port.
- `type` and `color`: recorded on the cable.
- `breakout`: makes it a breakout cable. `count` is the number of legs (2 to
  16); `speed` and `connector` describe each leg.

```json
{
  "cableKinds": [
    { "label": "10Gb RJ45", "speed": "10G", "connector": "RJ45", "type": "Cat6a", "color": "green" },
    { "label": "100Gb → 4×25Gb breakout", "speed": "100G", "connector": "QSFP28", "type": "DAC",
      "breakout": { "count": 4, "speed": "25G", "connector": "SFP28" } },
    { "label": "Other cable" }
  ]
}
```

`measure` holds three distances in metres, used to estimate a cable's length
from where its two ends are:

| Key | Default | Meaning |
|---|---|---|
| `rackWidthM` | 0.6 | Width of one rack space on the floor |
| `rowPitchM` | 1.2 | Distance from one row to the next |
| `slackM` | 0.5 | Slack added to every estimate |

### Device details

| Setting | Meaning |
|---|---|
| `customFields` | Names of extra fields offered on every device, such as `"Cost centre"` |
| `links` | Links shown on a device. Each entry is `{ "label", "url" }` |

A link's `url` may use these placeholders:

| Placeholder | Filled with |
|---|---|
| `{ipmi}` | Address of the device's IPMI port (or a management port) |
| `{ip}` | The device's first recorded address |
| `{hostname}`, `{fqdn}` | Hostname, and hostname with domain |
| `{name}`, `{serial}`, `{assetTag}` | Those fields |

A link appears only on devices that record everything its address uses, and
only if the address starts with `https://`, `http://` or `ssh://`. The
default list has one entry: `{ "label": "IPMI", "url": "https://{ipmi}/" }`.

### Labels

| Setting | Meaning |
|---|---|
| `labelFields` | What a device label shows until a user ticks otherwise |
| `labelSizes` | Extra label stock, listed before the built-in sizes |

`labelFields` is a list of these ids: `name`, `hostname`, `location`, `ip`,
`ipmi`, `serial`, `assetTag`, `trackingNumber`, `model`, `mac`, `ipmiMac`,
`role`, `owner`.

Each `labelSizes` entry gives a width and height in inches or millimetres:

```json
{ "labelSizes": [{ "label": "4 × 2 in", "width": "4in", "height": "2in" }] }
```

The built-in sizes are 2.25 × 1.25 in, 3 × 1 in, 38 × 13 mm, 50 × 25 mm and
70 × 36 mm.

### History

| Setting | Default | Meaning |
|---|---|---|
| `historyLimit` | 200 | Saves kept in the layout's change history; 0 turns history off |
| `rollbackDepth` | 20 | How many of the newest saves can be restored; 0 turns restoring off |

Each restorable save stores what it replaced, so a larger `rollbackDepth`
makes the layout file bigger.

### Server

| Setting | Meaning |
|---|---|
| `api.load` | Address that returns the layout |
| `api.save` | Address the layout is sent to by POST |
| `api.template_load` | Address that returns the template library |
| `api.template_save` | Address the template library is sent to by POST |
| `api.logon` | Where to send someone who is not logged on |

All are empty by default, which means the program works with files only.
Section 10 explains what each address must do.

## 7. Hiding buttons

`buttons` in `config.json` hides controls on the layout page. Name only the
ones you want to change: `false` hides a control, `true` shows it.

```json
{ "buttons": { "save": false, "import": false, "print": false, "settings": true } }
```

Everything is shown by default except `settings`.

| Where | Name | Control |
|---|---|---|
| Top bar | `sidebar` | ☰, which shows or hides the left panel |
| | `views` | Floor / Racks / Cables / Explorer |
| | `showCables` | Show cables: All / Selected / None |
| | `frontRear` | Front / Rear |
| | `search` | The search box |
| | `filter` | The filter button beside the search box |
| | `undoRedo` | Undo and Redo |
| | `addRack` | Add rack |
| | `zoom` | Zoom in and out |
| | `open` | Open JSON (also on the empty page) |
| | `save` | Save JSON |
| Empty page | `create` | Create a rack |
| | `example` | Load the example |
| Bottom bar | `layer` | Cabling: Network / Power |
| | `planned` | Hide planned |
| | `history` | History |
| | `import` | Import |
| | `export` | Export |
| | `templates` | Templates (and the designer link in the left panel) |
| | `settings` | Settings |
| | `labels` | Labels |
| | `reports` | Reports |
| | `print` | Print |
| | `issues` | The Issues list |

**Start over** has its own setting: `"startOver": false`.

In `config.html`, the Buttons section has a tick box for each control, with
**Show all** and **Hide all**.

Hiding a button tidies the page. It does not block the action behind it:

- Keyboard shortcuts such as undo, delete, copy and paste still work.
- Dropping a file on the page still opens or imports it.
- Buttons inside the side panels and dialogs are not affected.

To stop people changing a layout, use read-only mode.

## 8. Read-only pages

There are two ways to make the page read-only:

- `"readOnly": true` in `config.json` applies to everyone.
- `?readonly=1` in the address applies to that link only, which suits
  embedding a layout in another page.

A read-only page hides the editing controls, disables dragging, and never
saves to the server. Visitors can still look around, search, export, print,
and tick racks to view together.

Read-only is enforced in the browser. It keeps honest visitors from changing
things by accident; it is not a substitute for access control on your
server. If the layout itself is sensitive, restrict who can reach the page.

## 9. The template library

A template describes a model of device: its kind, height, hardware and
ports. A library of templates saves users from building each model by hand.

To provide a library:

1. Open `template.html` and build the templates (see
   [DOCUMENTATION.md](DOCUMENTATION.md#12-the-template-designer)).
2. Choose **Save JSON** to download `templates.json`.
3. Put the file beside `index.html`.

Every layout opened on the page then offers those templates in the left
panel, marked *library*.

How the library relates to layouts:

- A library template is copied into a layout the first time it is used
  there. The layout then holds its own copy, which travels in its JSON.
- Changing the library later does not change layouts that already took a
  copy. To update those, edit the template inside the layout and use
  **Apply to devices…**.

The file's shape is `{ "schema": 1, "templates": [ ... ] }`; a bare list of
templates is also accepted. See `examples/templates.example.json`.

The library can also come from your server instead of a file (section 10).

## 10. Keeping layouts on a server

By default the program works with files. To load and save through your own
server, put the addresses in `config.json`:

```json
{
  "api": {
    "load": "/api/rack/load",
    "save": "/api/rack/save",
    "template_load": "/api/template/load",
    "template_save": "/api/template/save",
    "logon": "/login"
  }
}
```

You write the server side. The program does not log anyone on and stores no
credentials; it relies on your logon system and the browser's cookies.

### The layout addresses

When the page loads, it asks `load` for the layout:

| What `load` returns | What happens |
|---|---|
| A rack layout | It is used, and **Save** posts the layout to `save` |
| 401, 403, or valid JSON that is not a rack layout | The browser goes to `logon` |
| Unreachable, 404, or not JSON | The feature is off; the page works with files |
| A 5xx error | The feature is off for now, with a warning |

Details your server needs to honour:

- **Recognising a layout:** a reply is a rack layout if it has a `racks` or
  a `devices` list. For a new, empty layout return `{"racks": []}`. A reply
  such as `{}` or `{"error": "..."}` means "log on".
- **Saving:** `save` receives a POST with `Content-Type: application/json`
  and the whole layout as the body. Any 2xx reply counts as saved.
- **Session:** requests are sent with the browser's cookies.
- **Conflicts:** a 409 reply from `save` is reported to the user as "the
  server has a newer copy". The layout's `revision` goes up by one on each
  save, so the server can compare it.
- **Expired sessions:** a 401 or 403 from `save` tells the user they are no
  longer logged on. Their edits stay in the browser and are offered back
  after they log on.

Saving is always an explicit click on **Save**. Shift+click on **Save**
downloads a JSON file instead.

### The logon address

- The browser is sent to `logon` as written. Your logon system is
  responsible for bringing the user back to the page afterwards.
- A tab is redirected once. If it returns and `load` still gives no layout,
  it stays put and shows a message with a **Log on** button, so a
  misconfiguration cannot cause a loop.
- `logon` must be an `http(s)` address or a relative one. Anything else is
  ignored.

### Recording who saved

Each save adds an entry to the layout's `history` list. Every entry has a
`by` field, which is empty unless the user typed a name, and that name is
not verified. To record a trustworthy name, have `save` set `by` on the last
entry of `history` to the logged-on user before storing the layout.

### The template addresses

| Address | Behaviour |
|---|---|
| `template_load` | Returns `{ "templates": [...] }`. Use `{ "templates": [] }` for an empty library |
| `template_save` | Receives the same shape by POST as JSON. 2xx is saved, 401 or 403 is "log on", 409 is "newer copy" |

- On `template.html`, valid JSON that is not a template library, or a 401 or
  403, sends the browser to `logon`, once.
- On the layout page the library is only read, and the page never redirects
  for it. If the server gives no library, it falls back to `templates.json`.

### What takes priority

- A `?load=` link (section 11) overrides `api.load` for that visit.
- A read-only page never saves to the server.

## 11. Linking to the page from other systems

Other pages and scripts can control what the layout page opens through its
address. The options can be combined.

### Loading a specific layout

| Address | Loads |
|---|---|
| `?load=file.json` | That file, relative to the page's directory |
| `?load=path/to/file.json` | A file at a relative path |
| `?load=/path/to/file.json` | A file from the web root |
| `?load=path/to/directory/` | `site.json` in that directory |
| `?load=https://host/api/a/b/c` | Whatever JSON that address returns |

- A directory may be written without the trailing slash; the value is tried
  as a file first, then as a directory.
- If the address cannot be loaded, the page shows an error naming it and
  starts empty. It does not fall back to its own `site.json`.
- Each loaded address keeps its own unsaved edits in the browser.
- **Save JSON** names the download after the loaded file, or `site.json`
  when a directory or an address without a file name was loaded.
- `?load=` is not limited to the page's own host. For another host, the
  browser only lets the page read the reply if that server sends the usual
  cross-origin (CORS) permission header.

### Choosing what is shown

| Address | Effect |
|---|---|
| `?view=racks`, `cables` or `explorer` | Opens in that view |
| `?rack=R1` | Shows all racks, with R1 selected and scrolled to |
| `?rack=R1,R3` or `?racks=R1,R3` | Shows only those racks |
| `?room=Hall` | Shows every rack in that room |
| `?room=Hall&rack=R1,R2` | Shows those racks, looked up in that room |
| `?device=web-01` | Selects that device and scrolls to it |
| `?view=explorer&device=web-01` | Opens the Explorer on that device |
| `?readonly=1` | Hides the editing controls |

Names match without regard to case. A device is also found by hostname. An
unknown name shows a short warning and the rest still applies. Write a space
in a name as `%20`.

Example:

```
https://racks.example.net/?load=/layouts/hall-b.json&room=Hall%20B&rack=R1,R2&readonly=1
```

## 12. Updates and the browser cache

To update the program, replace its files on the server. Your `site.json`,
`config.json` and `templates.json` are separate files and are not affected.

`sw.js` is a small service worker that makes browsers check for newer
scripts and styles on every load, so users get the update without a hard
reload.

- It must stay beside `index.html`. A service worker only covers pages at or
  below its own directory, so it cannot live in `js/`.
- It works only over HTTPS (or on `localhost`).
- It takes effect from a browser's second visit after it is first installed.

## 13. Security notes

- **`config.json` is public.** Anyone who can open the page can read it. It
  holds addresses and choices, never a password, key or token.
- **`site.json` is public too.** It contains whatever was recorded: serial
  numbers, IP addresses, hostnames. If that is sensitive, restrict access to
  the page at the web server.
- **No credential fields.** The program has no field for IPMI or other
  passwords, on purpose. Do not put them in notes or extra fields.
- **Text is shown as text.** Names, notes, alerts and history entries are
  never rendered as HTML, so a layout file cannot inject markup.
- **Links are limited.** Device links open only `https://`, `http://` and
  `ssh://` addresses, in a new tab.
- **Hiding and read-only are not access control.** Both are enforced in the
  browser. Protect the save API and any private layouts on the server.
- **`?load=` accepts any address.** A link to your page can make it display
  a layout from elsewhere. Layouts are data, not code, but be aware of it
  when someone sends you a link.

## 14. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Blank page when opening `index.html` from disk | It must be served by a web server |
| A setting has no effect | A message on the page says which key in `config.json` was ignored and why; `config.html` shows the same warnings |
| A new list in `config.json` lost the built-in entries | Lists replace the defaults; include the built-in entries too |
| The Settings button is missing | It is hidden by default; set `"buttons": { "settings": true }` or open `config.html` directly |
| A visitor still sees an old layout after you replaced `site.json` | They have local edits; the banner offers to discard them |
| Old behaviour after updating the files | One hard reload (Ctrl+Shift+R) if `sw.js` was not yet installed in that browser |
| The page keeps asking to log on | `load` is returning JSON that has no `racks` or `devices` list |
| Load the example does nothing | The `examples/` directory was not copied to the server |
| `?load=` from another host fails | That server must send a CORS header allowing the page to read it |
