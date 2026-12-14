# Rack — Design

A static web application for drawing and maintaining datacenter rack layouts:
racks, the devices in them, the hardware inside those devices, and the cables
between them.

This document is the basis for the build. Sections marked **Stretch** are
designed for now (the data model leaves room) but built later.

## 1. Principles

1. **Static site, no build step.** The repository *is* the web site. Copy the
   files to any web server (or GitHub Pages) and it works. No Node, no bundler,
   no framework, no server-side code, no third-party runtime dependencies.
2. **One JSON file is the whole layout.** It can be downloaded, uploaded, and
   dropped onto the page. Hosting a layout means placing that file next to
   `index.html`.
3. **Everything is optional.** The smallest useful device is a name, a rack and
   a U position. A maintainer can stop there or go on to record every DIMM
   serial number. No field beyond identity and position is ever required, and
   empty fields are neither shown nor nagged about.
4. **Physical first.** The tool draws what is physically in the rack. Logical
   data (hostnames, IPs, VLANs, MACs) is stored and displayed when provided but
   never drives the layout.
5. **Never lose the user's data.** Unknown JSON fields are preserved on
   round-trip, edits are autosaved locally, and every change can be undone.

## 2. Hosting and files

### 2.1 Startup sequence

On load the page makes two requests relative to its own URL:

| File          | Purpose                                   | If missing (404)          |
|---------------|-------------------------------------------|---------------------------|
| `config.json` | Overrides built-in defaults (section 2.3) | Built-in defaults are used |
| `site.json`   | The starting layout (section 4)           | App starts empty           |

Both are optional and a 404 is silent. A file that exists but fails to parse or
validate produces a visible error with the reason; the app then starts empty
rather than half-loaded.

Neither file is committed to this repository, so a GitHub Pages deployment of
the repo starts as a blank tool that anyone can drop their own file into. Both
names are listed in `.gitignore`. Examples live in `examples/`:

- `examples/site.example.json` — sample layout (converted from the legacy data
  in section 10)
- `examples/site.minimal.example.json` — the least a layout can contain
- `examples/config.example.json` — every config key with its default

When the app starts empty it offers three actions: create a rack, open a JSON
file, or load the bundled example.

### 2.2 Saving

A static site cannot write to its own server, so there are three levels of
"save":

1. **Working copy (automatic).** Every change is written to the browser's
   `localStorage`, keyed by page URL. Closing the tab loses nothing.
2. **Save.** *Save JSON* saves the current layout as a file. To publish
   it, the maintainer replaces `site.json` on the web host.
3. **Upload.** *Open JSON*, or dragging a `.json` file anywhere onto the page,
   replaces the current layout after a confirmation that shows what will be
   replaced.

**Which copy wins at startup.** `site.json` carries a `revision` counter and a
`modified` timestamp, and the working copy records which revision it started
from.

- No working copy, or working copy has no unsaved edits → load `site.json`.
- Working copy has unsaved edits → load the working copy and show a banner:
  *"You have local changes not in the published layout — Save JSON / Discard"*.
- Working copy has unsaved edits **and** `site.json` has since moved to a newer
  revision → show both, with dates, and make the user choose. Nothing is
  merged automatically.

The header always shows whether the view matches the published file or has
unsaved local changes.

**Visitors may edit.** A hosted copy is fully editable by anyone who opens it.
Their changes live only in their own browser; they download their own JSON and
can drop it back onto the page later. The published `site.json` is never
affected. (`readOnly` in `config.json` exists for sites that want a view-only
page, and is off by default.)

**Stretch:** on browsers that support the File System Access API, *Save* can
write straight back to a local `site.json`, removing the download step for
someone running the site from their own machine.

### 2.3 `config.json`

Site-wide defaults and vocabulary. Every key is optional.

| Key                 | Default            | Meaning |
|---------------------|--------------------|---------|
| `title`             | `"Rack"`           | Page title and header text |
| `readOnly`          | `false`            | Hide all editing controls (for a published view) |
| `defaultRackHeight` | `42`               | U height of a new rack |
| `uNumbering`        | `"bottom-up"`      | Whether U1 is at the bottom or the top |
| `theme`             | `"auto"`           | `light`, `dark` or `auto` |
| `kinds`             | built-in list      | Device kinds and their colours (section 4.3) |
| `statuses`          | built-in list      | Status names and their colours (section 4.3) |
| `connectors`        | built-in list      | Port connector types and which may be cabled together |
| `speeds`            | built-in list      | Port speeds offered in pickers |
| `cableTypes`        | built-in list      | Cable media offered in pickers |
| `cableKinds`        | built-in list      | Cables offered in the *Add cable* palette (section 5.6) |
| `cableColors`       | built-in list      | Named cable colours |
| `customFields`      | `[]`               | Extra named fields to offer on devices |
| `buttons`           | all `true` but `settings` | Which controls the layout page shows (section 5.29) |

Lists in `config.json` *replace* the built-in list of the same name. A value in
`site.json` that is not in the configured list is still loaded and shown; the
lists only drive pickers and colours, never validation.

### 2.4 Running locally

Production hosting is an ordinary web server over HTTPS. HTTPS also makes the
page a secure context, which the clipboard and direct-file-save features
(section 2.2) require.

For development, browsers block `fetch` and ES modules on `file://` URLs, so
opening `index.html` by double-click will not work. Any static server does:

```bash
python3 -m http.server 8000
```

### 2.4 Opening a layout by address

So that other pages and scripts can link straight to a layout, the page's own
address can say what to load. The page file may be renamed; only the query
matters.

| Address | Loads |
|---|---|
| `?load=file.json` | `file.json` beside the page |
| `?load=path/to/file.json` | relative to the page's directory |
| `?load=/path/to/file.json` | from the web root |
| `?load=path/to/directory/` | `site.json` in that directory |
| `?load=https://host/api/a/b/c` | whatever JSON that address returns |

- The value is resolved the way a link on the page would be. Any host is
  allowed; there is deliberately no same-host restriction. (A browser will
  only let the page read another host's answer if that host permits it.)
- A value with no trailing slash that does not return JSON is tried again as
  a directory (`<value>/site.json`), so `?load=path/to/directory` works.
- With `?load=` the page's own `site.json` is not used. If the load fails, an
  error names the address and the page starts empty (or with this browser's
  unsaved edits for that same address, if there are any); it never falls back
  to a different layout.
- There is one working copy per source: the page's own `site.json`, and one
  for each loaded address. Edits to one never appear in another, and the
  local-changes banner and conflict check (section 2.2) apply per source. A
  layout that was only viewed leaves nothing in the browser's storage.
- Download is named after the loaded file (`file.json`), or `site.json` when
  the address was a directory or has no file name.
- `config.json` is always read from beside the page.

Other options, which combine with `?load=` or work without it:

| Option | Effect |
|---|---|
| `?readonly=1` | No editing controls, as with `readOnly` in `config.json` |
| `?view=racks`, `cables` or `explorer` | Opens in that view |
| `?device=<name>` | Selects that device and scrolls to it; with `view=explorer`, explores it |
| `?rack=<name>` | Selects that rack and scrolls to it |

Devices and racks are matched by name (ignoring case), then hostname, then id.

### 2.5 Loading from and saving to a server

`config.json` may name three addresses. This page never handles logging on.

```json
{ "api": { "load": "/api/rack/load", "save": "/api/rack/save", "logon": "/login" } }
```

| What `load` returns | What happens |
|---|---|
| A rack layout | It is used, and **Save** sends the layout to `save` by `POST` as JSON. |
| 401 or 403, or valid JSON that is not a rack layout | The browser goes to `logon`. The logon system brings the user back. |
| Anything else: unreachable, 404, not JSON | The feature is off; the page works with files as before. |
| A 5xx error | The feature is off for now, with a warning. |

- A reply counts as a rack layout if it is an object with a `racks` or
  `devices` list or a `schema` number, so `{"error": "..."}` does not. An
  empty new layout is `{"racks": []}`.
- A tab is sent to `logon` once. If it comes back within a minute and still
  gets no layout, it stays put and says so, with a "Log on" button, so a
  failing logon cannot loop.
- Save is explicit. Any 2xx reply means saved; the layout's `revision` is
  raised by one and `modified` set on each save. 401 or 403 means the session
  ended: the changes stay in the browser's working copy and a "Log on" button
  is offered. 409 is reported as "the server has a newer copy".
- Shift+click on Save still saves a file.
- Requests carry the browser's cookies. `config.json` must hold no secrets.
- `logon` must be an `http(s)` or relative address.
- A `?load=` link takes priority over `api.load`; `?readonly=1` never saves.

## 3. Technology

- **HTML, CSS and JavaScript ES modules**, loaded directly by the browser.
  No transpiling, so no TypeScript; types are documented with JSDoc comments.
- **SVG** for racks, devices and cables. U positions are a regular grid, cables
  are paths, and SVG prints and exports cleanly.
- **Pointer Events** for drag and drop, so mouse, touch and pen share one code
  path. (The HTML5 drag-and-drop API does not work on touch devices and gives
  poor control over snapping.)
- **No runtime dependencies.** If one ever becomes necessary it is vendored
  into `vendor/` as a plain file, never fetched from a CDN.
- **Target browsers:** current Chrome, Edge, Firefox and Safari.

### 3.1 Repository layout

```
index.html
css/
  app.css
js/
  main.js            startup: load config, load site, mount UI
  config.js          defaults, merge with config.json
  store.js           in-memory state, change events, undo/redo, autosave
  model/
    schema.js        validation, version migration
    ids.js           id generation
    ports.js         expand port groups into ports
    placement.js     U-space collision and fit checks
    trace.js         follow a cable path through patch panels
  io/
    load.js          fetch site.json / config.json, file open, drop
    export.js        JSON, CSV, SVG, print
  ui/
    racks.js         rack elevation rendering
    drag.js          drag and drop
    cables.js        cable overlay and cabling mode
    inspector.js     device / rack / cable editing panel
    inventory.js     unracked devices and template palette
    floor.js         room and row overview
    search.js
examples/
  site.example.json
  site.minimal.example.json
  config.example.json
tests/
  index.html         browser test runner
  *.test.js
DESIGN.md
README.md
```

Everything under `js/model/` is pure logic with no DOM access, so it can be
tested on its own.

## 4. Data model (`site.json`)

### 4.1 Shape

```json
{
  "schema": 1,
  "revision": 12,
  "modified": "2026-12-10T15:00:00Z",
  "name": "Ward Hall",
  "rooms":     [],
  "racks":     [],
  "templates": [],
  "devices":   [],
  "cables":    [],
  "views":     { "explorer": {} }
}
```

- Top-level collections are flat arrays; objects refer to each other by `id`.
  Flat arrays keep a move between racks to a one-field change and keep diffs of
  the file readable.
- `id` values are short random strings generated by the app. They never change
  and never carry meaning; names can be edited freely.
- `schema` is the format version. `js/model/schema.js` migrates older versions
  forward on load.
- `revision` increases by one on each download.
- Any property the app does not recognise is kept and written back unchanged.
- `views` is optional and holds presentation choices only, never facts about
  the equipment. `views.explorer[focusId][deviceId] = { "x": 520, "y": 280 }`
  records where a device was placed on the cabling explorer screen centred on
  `focusId` (section 5.6.2). Deleting a device removes its entries.

### 4.2 Rooms, rows and racks

```json
{ "id": "rm1", "name": "Server Room", "rows": [ { "id": "rw1", "name": "A" } ] }
```

```json
{ "id": "r1", "name": "R1", "height": 42, "row": "rw1", "order": 3,
  "notes": "" }
```

Only `id` and `name` are required on a rack. A rack with no `row` appears in a
default "Unassigned" group, so a three-rack site never has to define a room.
`height` defaults to `defaultRackHeight`; any height is allowed.

### 4.3 Devices

A device is anything that can be mounted in or associated with a rack.

**Minimum:**

```json
{ "id": "d1", "name": "web-01", "rack": "r1", "u": 29 }
```

**Placement fields**

| Field    | Default  | Meaning |
|----------|----------|---------|
| `rack`   | none     | Rack id. Absent means the device is unracked (section 5.4) |
| `u`      | none     | Lowest U the device occupies |
| `height` | `1`      | Height in U |
| `face`   | `"full"` | `full` (occupies front and rear), `front` or `rear` (half depth) |

**Identity fields**

| Field      | Meaning |
|------------|---------|
| `name`     | Label drawn on the device. Usually the hostname |
| `kind`     | `server`, `switch`, `patch-panel`, `blank`, `shelf`, `kvm`, `cable-manager`, `ups`, `pdu`, `storage`, `other`. Sets default colour and which editor sections are offered. Default `other` |
| `role`     | Free text: what it is for ("MySQL Server") |
| `status`   | `in-service`, `planned`, `spare`, `degraded`, `failed`, `to-move`, `retired`. Shown as a coloured marker on the device |
| `alert`    | Short text drawn prominently on the device ("2 DIMM failures") with a `severity` of `info`, `warning` or `critical` |
| `notes`    | Free multi-line text |
| `template` | Template id this device was created from (section 4.4) |
| `tags`     | List of strings, for search and filtering |

**Asset fields** (all free text or dates): `manufacturer`, `model`, `serial`,
`assetTag`, `trackingNumber`, `owner`, `purchased`, `warrantyEnds`.

**Hardware** — offered for servers, available on any kind:

```json
{
  "motherboard": { "model": "X12DPi-NT6", "serial": "" },
  "firmware": [
    { "component": "BIOS", "version": "1.4b", "date": "2025-03-02" },
    { "component": "BMC",  "version": "01.01.26" }
  ],
  "cpus":    [ { "model": "Xeon Gold 6338", "count": 2, "speedGHz": 2.0, "cores": 32 } ],
  "memory":  [ { "type": "DDR4 ECC RDIMM", "count": 16, "sizeGB": 32, "speedMHz": 3200 } ],
  "storage": [
    { "type": "nvme-u2", "count": 4, "size": "3.84TB", "model": "PM9A3" },
    { "type": "hdd", "count": 1, "size": "16TB", "serial": "ZL2ABC12", "bay": "7" }
  ],
  "controllers": [ { "type": "HBA", "model": "9500-8i", "firmware": "" } ],
  "cards":       [ { "slot": "2", "type": "NIC", "model": "ConnectX-6 Dx" } ],
  "psus":        [ { "count": 2, "watts": 1200 } ],
  "software":    [ { "name": "Ubuntu Server", "version": "24.04" } ],
  "custom":      { "Rail kit": "installed" }
}
```

- Storage `type` is one of `hdd`, `ssd`, `nvme-m2`, `nvme-u2`, `nvme-u3`.
- Every component line may be a summary (`count: 16`) or an individual item
  (`count` omitted, `serial` given). Both forms can be mixed, so a maintainer
  can start with "16 × 32GB" and later record serials for the two that were
  replaced.
- The device shows a one-line summary derived from whatever is present, for
  example *"2 × Xeon Gold 6338 (64 cores) · 512GB · 4 × 3.84TB NVMe"*.

**Logical network fields:** `hostname` (when different from `name`), `domain`,
and per-port `ip`, `mac`, `vlan` (section 4.5). Stored and shown, never
required.

**Credentials are out of scope.** There are no password fields, and the editor
says so. `site.json` is served to anyone who can reach the page.

**Text is always plain text.** Notes and alerts are never interpreted as HTML,
because layouts are routinely loaded from dropped files. Emphasis that legacy
data expressed with HTML tags is carried by `status` and `alert` instead.

### 4.4 Templates

A template is a reusable description of a model — "Example Networks DS-2410",
"Supermicro 2U twin" — holding any of the device fields except placement,
serials and names:

```json
{ "id": "t1", "name": "Switch 2x100G 8x25G", "kind": "switch", "height": 1,
  "portGroups": [ ] }
```

Creating a device from a template **copies** the template's fields into the
device and records `template` for reference. Devices are therefore complete on
their own, the file stays readable by other tools, and one unusual unit can be
edited without affecting its siblings. An *Apply template changes* action
pushes later template edits to chosen devices.

Templates are entirely optional; a device can be created blank.

### 4.5 Ports

Ports are defined in groups, the way they are described in conversation:

```json
"portGroups": [
  { "id": "g1", "count": 1,  "speed": "1G",  "connector": "RJ45",   "role": "ipmi" },
  { "id": "g2", "count": 2,  "speed": "10G", "connector": "RJ45" },
  { "id": "g3", "count": 8,  "speed": "25G", "connector": "SFP28", "prefix": "sfp28-" },
  { "id": "g4", "count": 2,  "speed": "100G","connector": "QSFP28", "face": "front" }
]
```

| Field       | Meaning |
|-------------|---------|
| `count`     | Number of ports in the group |
| `speed`     | `100M`, `1G`, `2.5G`, `10G`, `25G`, `40G`, `100G`, `400G` (configurable) |
| `connector` | `RJ45`, `SFP`, `SFP+`, `SFP28`, `QSFP+`, `QSFP28`, `QSFP-DD`, `LC`, `MPO` (configurable) |
| `role`      | `data` (default), `ipmi`, `mgmt`, `console`, `uplink` |
| `prefix`, `start` | Port naming: `prefix` + number from `start` (default `1`) |
| `face`      | `front` or `rear`; which side of the device the ports are on |
| `rows`      | How many rows the block of ports has on the faceplate (default 1) |
| `order`     | With more than one row: `down` (default; 1 above 2, 3 above 4, as on most switches) or `across` (1, 2, 3 along the top row) |

Groups sit left to right on the faceplate in the order they are listed, so
the list order, `rows`, `order` and `face` together describe where each
socket physically is. The editor has these as a second line under each group
with buttons to move a block left or right, and a small live picture of the
faceplate: cabled ports filled, ports with a role other than `data` coloured
and named in a legend (IPMI amber, management teal, console purple, uplink
pink). The same layout and colours are used by the cabling explorer and by
the rack view at high zoom, so the IPMI port can be found at a glance. A
single port's role can be overridden in the per-port details (`"role"` in
`ports`).

A port is addressed as *group id + index* (`g3:5`), so individual ports are not
stored unless they carry data. Per-port details are sparse overrides:

```json
"ports": {
  "g1:1": { "ip": "10.1.8.29", "mac": "3c:ec:ef:00:00:01" },
  "g3:5": { "name": "uplink-a", "vlan": "110,120", "transceiver": "25G SR" }
}
```

Reducing a group's `count` below a port that has a cable or overrides is
blocked with a message naming what is in the way.

The port-group editor is a small table: quantity, speed, connector, role. A
text shorthand such as `10x10G RJ45, 10x25G SFP28, 2x100G QSFP28` can be typed
or pasted to fill it.

### 4.6 Cables

```json
{ "id": "c1",
  "a": { "device": "d1", "port": "g2:1" },
  "b": { "device": "d9", "port": "g3:5" },
  "label": "A-R1-29-1", "type": "DAC", "color": "blue", "length": "2m",
  "notes": "" }
```

- Only the two `device` references are required. `port` is optional at each
  end, so a maintainer can record "this server goes to that switch" before any
  ports are defined, and fill in ports later.
- `label`, `type` (`Cat6`, `Cat6a`, `DAC`, `AOC`, `OM4`, `OS2`, …), `color`,
  `length` and `notes` are optional. A cable may also carry a separate
  `labelA` / `labelB` when the two ends are labelled differently.
- A port holds at most one cable. Deleting a device deletes its cables after a
  confirmation that lists them.
- **Compatibility is a warning, not a rule.** Cabling `RJ45` to `SFP28` shows a
  warning that can be dismissed; the connector compatibility table is in
  config. Reality contains media converters.
- **Stretch — breakout cables:** one `QSFP28` end fanning out to four `SFP28`
  ends, modelled as `b` being a list of endpoints.

### 4.7 Patch panels

A patch panel is a device of kind `patch-panel` whose ports are
**pass-through**: each port has a front and a rear side, and each side may hold
one cable.

```json
"a": { "device": "pp1", "port": "g1:12", "side": "rear" }
```

*Trace* on any port or cable follows the path through any number of panels and
shows the whole run — server → panel → panel → switch — highlighting every
segment. The connection table lists the far end of the trace as well as the
immediate neighbour.

### 4.8 Items the model leaves room for

- **Zero-U PDUs:** a `mount: "side"` placement for vertical PDUs that take no
  rack units. Until then a PDU is racked like any other device, or left
  unracked.
- **Chained power:** a UPS feeding PDUs, with load passed upstream.
- **Rack weight and heat totals** from optional per-device `weightKg`.
- **Planned changes:** `status: "planned"` and `"to-move"` cover the simple
  cases now; a full draft-versus-live overlay is later.

### 4.9 Multi-node chassis

A chassis is a racked device with a grid of bays, `bays: {rows, cols}`. Each
node is a device in its own right, with its own name, hardware, ports and
cables, that records `chassis` (the chassis id) and `bay` (1-based, counted
along the rows) instead of a rack and U position.

```json
{ "id": "d40", "name": "blade-chassis-01", "kind": "chassis", "rack": "r1", "u": 5, "height": 3,
  "bays": { "rows": 2, "cols": 4 } },
{ "id": "d41", "name": "blade-01", "kind": "server", "chassis": "d40", "bay": 1 }
```

- Nodes are drawn inside the chassis, move with it, and are selected, cabled,
  explored, searched and exported like any other device.
- Deleting a chassis leaves its nodes as unracked devices. The bay grid cannot
  be shrunk below a bay that is in use.
- Two nodes in one bay, a bay outside the grid, or a missing chassis are
  reported as issues.

### 4.10 Breakout cables

A breakout cable has one plug at one end (the trunk) and several at the other
(the legs), for example 100G QSFP28 to 4 × 25G SFP28. Each leg is an ordinary
cable record carrying `breakout: {id, lane, of}`. Every leg's `a` end is the
shared trunk port; its `b` end is where that leg goes.

```json
{ "id": "c7", "a": { "device": "d2", "port": "q:1" }, "b": { "device": "d9", "port": "p:1" },
  "breakout": { "id": "bo1", "lane": 1, "of": 4 } }
```

- Legs of one breakout may share the trunk port; nothing else may use it.
- Moving the trunk end moves every leg. A leg end moves by itself.
- The connector mismatch warning does not apply.
- Breakouts are offered in the cable palette by a `cableKinds` entry with
  `breakout: {count, speed, connector}` describing the legs.

### 4.11 Power

Power reuses the network building blocks.

- A port group with `role: "power"` is a set of inlets (on a device) or
  outlets (on a PDU). Power ports are numbered apart from network ports.
- A cable with `power: true` is a power cable. A cable plugged into a power
  port is always one.
- A device may record `powerW`, what it draws. A PDU (`kind: "pdu"`) may
  record `capacityW` and `feed` (free text such as "A").
- Derived, never stored: a PDU's load (the draw of everything plugged into
  it, a device on several PDUs being shared equally between its cables) and a
  rack's total draw.
- Reported as issues: a PDU loaded beyond its capacity, and a device whose
  power cables are all on the same feed.

The network and power layers are two views of the one layout. Each shows only
its own ports and cables in the rack view, the cable schedule and the
explorer; the explorer on the power layer is the power explorer. Explorer
arrangements are saved per layer (`views.explorer`, `views.power`).

## 5. User interface

### 5.1 Layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ Title    [search]          Racks | Floor     Undo Redo  Open Download │
├──────────┬───────────────────────────────────────────────┬────────────┤
│ Inventory│                                               │ Inspector  │
│          │   Rack R1        Rack R2        Rack R3       │            │
│ Unracked │   ┌────────┐     ┌────────┐     ┌────────┐    │ (selected  │
│ Templates│   │        │     │        │     │        │    │  rack,     │
│          │   │        │     │        │     │        │    │  device or │
│          │   └────────┘     └────────┘     └────────┘    │  cable)    │
└──────────┴───────────────────────────────────────────────┴────────────┘
```

Both side panels collapse. With `readOnly` set, editing controls and the
template palette are hidden and the inspector becomes a details view.

### 5.2 Rack view

- Racks are drawn side by side as elevations with numbered U positions,
  scrolling horizontally. A control picks which racks are shown (all, a row, or
  a hand-picked set) and a zoom control scales them.
- Each device is a block spanning its U height, coloured by kind, showing its
  name, a secondary line (role or hardware summary, configurable), a status
  marker, and its alert text if any.
- A **Front / Rear** toggle switches the face. It appears only once a device
  is half depth, since until then both sides are the same. Full-depth devices appear on
  both; half-depth devices only on their own face, with the opposite face
  showing the space as free.
- At high zoom, devices draw their individual ports, coloured by connector
  type and filled when cabled.
- Empty U positions are visibly empty and are drop targets.

### 5.3 Drag and drop

- Drag a device to another U in the same rack, to another rack, or to the
  unracked list. Drag a template from the palette into a rack to create a
  device. Blanks drag like any other device.
- While dragging, the target position is highlighted green when the device
  fits and red when it does not. A device fits when every U it needs exists in
  the rack and is free on the faces it occupies.
- Dropping on an invalid position returns the device to where it came from.
  Devices are never pushed aside or swapped automatically.
- Cables stay attached when a device moves.
- Dragging the bottom edge of a device changes its height, subject to the same
  fit check.
- Keyboard equivalent: select a device, arrow keys move it one U, with
  `Shift` + arrow moving to the neighbouring rack.
- Every move is one undo step.

### 5.4 Inventory panel

- **Unracked:** devices with no rack — spares, items in transit, failed
  hardware pulled for repair. Dragging out of a rack to here keeps the device
  and its details. Deleting is a separate, explicit action.
- **Templates:** the palette of reusable models, plus built-in generic entries
  (1U server, 2U server, 1U switch, 1U blank, 2U blank, 24-port patch panel).

### 5.5 Inspector

Selecting a rack, device or cable opens it in the inspector. For a device the
sections are: Identity, Placement, Asset, Hardware, Ports, Connections, Notes.

- Sections with no data are collapsed to a single *Add…* line, so a minimal
  device looks minimal.
- Repeating items (CPUs, memory, drives, firmware, software) are small tables
  with add and remove.
- *Save as template* turns the current device into a template.
- *Duplicate* copies a device, without serial numbers or cables, into the
  unracked list.

### 5.6 Cabling

- **Creating, the quick way:** the left panel has an *Add cable* palette —
  1Gb RJ45, 10Gb RJ45, 10Gb SFP+, 25Gb SFP28, 100Gb QSFP28 and a generic
  cable by default, set per site with `cableKinds` in `config.json`. Picking
  one turns on cabling: click a device, click another, and a cable is made;
  keep clicking pairs until Esc or *Done*. At each end the first free port of
  the cable's connector and speed is used (then the same connector at another
  speed, then a connector that mates with it; management ports such as IPMI
  are only used on an exact match). A device with no ports defined
  is cabled device-to-device; a device whose ports are all the wrong kind or
  full is refused with the reason. The cable takes its type and colour from
  the palette entry, and the port can be changed afterwards on the cable.
- **Creating, from a chosen port:** choose *Connect to…* on a device, then
  click the target device. A picker lists free ports and marks incompatible
  ones, and takes the label, type, colour and length.
- **Display:** cables are not all drawn at once — across several racks that is
  unreadable. Selecting or hovering a device draws its cables and dims
  everything else; selecting a cable highlights both ends. A *Show all cables*
  toggle exists for small sites. Cables are drawn in their assigned colour,
  with the label at the midpoint when zoomed in.
- **Connections table:** per device, one row per port: port name, cable label,
  far device and port, traced far end, cable type and length.
- **Cable schedule:** a site-wide table of every cable, sortable and
  filterable, exportable as CSV for labelling and purchasing.

### 5.6.1 Cable visibility

A three-way control in the rack view sets which cables are drawn:

- **All** — every cable in the layout.
- **Selected** (default) — cables of the selected or hovered device, or the
  run of the selected cable.
- **None** — no cables, including on hover.

### 5.6.2 Cabling explorer

A view for working on the connections of one device at port level. It sits
beside *Racks* and *Cables*, and is also opened by *Explore cabling* on a
device.

- **What is shown:** the chosen device and every device cabled to it, each
  drawn large with its individual ports, grouped as its port groups define and
  labelled with port names. Cables are drawn port to port. A device cabled
  without a port has a single device-level attachment point.
- **Patch panels** are devices in their own right; nothing is looked through.
  Exploring a switch shows the switch and the panel it is cabled to. Exploring
  a panel shows the panel, with front and rear sides, and everything cabled to
  either side.
- **Moving a cable:** drag either end of a cable to any free port on any
  device on screen. Occupied ports refuse the drop; a connector mismatch
  warns but is allowed. Each move is one undo step.
- **Adding and removing:** drag from a free port to another free port to add
  a cable; select a cable to edit or delete it.
- **Bringing devices in:** a search box adds any other device to the screen,
  so a cable can be moved to a device not yet connected. Added devices stay
  until removed or the explorer is pointed at a different device. A port
  cabled to a device that is not on screen is drawn dashed; clicking it
  brings that device on.
- **Ports that appear as you cable:** a device that is not a switch or patch
  panel does not need its ports defined first. Its card ends in a "+ New
  port" target: dropping a cable there adds a port (1, then 2, and so on)
  with the speed and connector of the port at the other end. The same
  happens when drawing cables click-to-click (section 5.6): a server with no
  free port gains one of the cable's kind. Switches and patch panels keep a
  fixed, defined set of ports and refuse a cable when they are full. A
  message says which port was added, and undo removes the cable and the port
  together.
- **Changing focus:** clicking another device's name makes it the centre.
- **Layout:** devices are placed automatically, the chosen device at the top
  left and the others in rows beneath it. Any device can be dragged by its
  title to wherever suits (an upstream switch above, servers below). The
  arrangement is saved in the layout per focus device (`views.explorer`,
  section 4.1), is one undo step per move, and can be reset. Devices that
  appear later are placed below everything already arranged. The saved
  arrangement is what a printed explorer page will use.
- **Routing:** a cable leaves a port through its top or bottom edge, whichever
  faces the other end, and curves vertically, so cables cross rows of ports
  instead of running along them and neighbouring cables stay side by side.
- **Highlighting:** clicking a cabled port or a cable end selects that cable:
  its whole run (through patch panels) and every port it uses are lit and the
  other cables fade. Clicking empty space clears it.
- **Colour:** a selected cable's colour is chosen from swatches of the site's
  `cableColors`, or any other colour with a colour picker.

The explorer is written against "connectors on devices and links between
them", filtered by kind, not against network ports specifically, so the
**power explorer** (outlets, inlets and power cables; section 4.8) reuses it.

Drawing individual ports is built for the explorer and reused by the rack
view at high zoom (section 5.2).

**Keeping cables off ports.** A cable leaves the edge of its port that faces
the other end. When other ports of the same device lie straight ahead (the
lower row of a two-row block, or a block further down), the cable steps
sideways into the gap between two columns of ports, towards the other end,
and runs along that gap until it is past them, then curves away. Ports of
other devices on the screen are not avoided; arranging the cards does that.

### 5.7 Floor view

For sites larger than fit on screen as elevations.

- Rooms contain rows; rows contain racks in order. Each rack is drawn as a
  compact tile showing its name, how full it is, and a count of devices with
  an alert, coloured by the most serious one.
- Clicking a row opens that row in the rack view; clicking a rack opens it
  alone. A line above the racks says what is shown, with "Show all racks".
  Selecting or searching for something outside that row or rack shows
  everything again.
- A room is a grid of rack spaces: `cols` spaces across, and one line per
  entry in `rows`. A rack stands in one space of its row (`rack.row`,
  `rack.col`, 1-based). A space with no rack is floor to walk on, and so is a
  row with no racks, so the room's size is independent of how many rows and
  racks it holds.
- Racks are dragged from space to space and snap to the grid; the space under
  the pointer shows green if free and red if taken, and a taken space refuses
  the drop. Dragging a rack to "Not in a room" unassigns it. "+" in an empty
  space adds a rack there.
- A room's size is edited as two numbers. It cannot be made narrower than its
  outermost rack, and a row is only removed when it has no racks. An empty
  row can be inserted after any row, for an aisle.
- A rack with no `col` (older files, or a row chosen in the rack's details)
  takes the first free space of its row. A room with no `cols` is drawn wide
  enough for its racks. The rack view orders each row by space.
- Rooms and rows are renamed and deleted here; deleting one keeps its racks,
  which become unassigned.
- Racks can be ticked (a box in the tile's corner, or Ctrl/Shift+click) and
  opened together in the rack view as a chosen set; `?racks=a,b` does the
  same from a link. The set is not saved in the layout.
- The view is always available: with no rooms it lists the racks as
  unassigned and offers "Add room". (This replaces the earlier idea of
  hiding the view until rooms exist, which left no way to create the first.)
- In the rack view, each row is its own line of racks under a
  "Room · Row" heading once any room exists.

### 5.8 Search and filtering

One search box matches across name, hostname, role, serial, asset tag, tracking
number, model, IP, MAC, cable label, tags and notes. Results list the device
with its rack and U; choosing one scrolls to it and selects it. Filters dim
devices by kind, status or tag.

### 5.9 Undo, validation and feedback

- Undo and redo cover every change, for the length of the session.
- Problems are reported in a single *Issues* list rather than blocking edits:
  overlapping devices, devices outside their rack's height, cables to missing
  devices or ports, connector mismatches, duplicate serial numbers or IPs.
  Loaded files with such problems still load.

### 5.10 Export and print

- **JSON** — the full layout (section 2.2).
- **CSV** — device inventory ("Export" in the status bar, section 5.26); cable schedule
  (in the Cables view).
- **Print** — "Print" in the status bar prints the current view without the
  controls, in light colours whatever the theme. Racks are scaled so a rack
  fits on one sheet of A4 or Letter and never splits across pages; several
  fit side by side. Cable lines are left out of printed racks. The explorer
  prints its saved arrangement.
- **SVG** — "Save as SVG" in a rack's details saves that rack as a
  standalone picture.

### 5.11 Importing devices from CSV

"Import CSV" (or a `.csv` dropped on the page) reads the columns the device
export writes: Name, Kind, Role, Status, Alert, Rack, U, Height (U), Chassis,
Bay, Hostname, Domain, Manufacturer, Model, Serial, Asset tag, Tracking no.,
Owner, Purchased, Warranty ends, Tags, Notes. Headings match ignoring case and
punctuation; other columns are ignored; comma, semicolon or tab separated.

- A row updates the device with the same serial number, else the only device
  with the same name, else adds a device. Only Name or Serial is required.
- An empty cell never erases a recorded value.
- A rack that is named but missing is created. With a rack and no U, a new
  device takes the first place it fits. A device that cannot go where the row
  says is still imported (new ones as unracked) and the reason is listed.
- The import is tried on a copy first; the dialog shows the counts and notes
  before anything changes. Applying it is one undo step.
- The import follows the columns present. Beyond the export's columns:
  `IP`, `MAC`, `VLAN` set the first port that is not IPMI, management,
  console or power (a one-port group is added when there is none);
  `IPMI IP`, `IPMI MAC` set the IPMI port, else a management port, else add
  `1 × 1G RJ45 (IPMI)`; `IP addresses` reads the export's
  `port: address; …` by port name; `Ports` takes the port shorthand, only on
  a device with no network ports; `CPU`, `CPUs`, `Cores`, `GHz` fill the first
  CPU line; `RAM` and `Storage` replace those lists from `N x size type`;
  `Motherboard`, `BIOS`, `BMC firmware`, `Software`, `Power draw (W)`,
  `Weight (kg)`, `Depth`.
- A column that is not recognised becomes an entry of the device's `custom`
  fields under its heading, and the preview names those columns. The export's
  `Hardware` summary column is skipped.

### 5.12 Planned devices

A device with status `planned` is drawn as a dashed outline; "Hide planned"
shows the layout as installed (a view setting, not saved). "Mark as installed"
sets it in service. Planned devices occupy their rack space like any other.
A separate draft of moves to existing devices is not modelled.

### 5.13 Staying up to date

`sw.js`, a service worker, re-requests same-origin scripts and styles with
revalidation and marks them "check again next time", so an updated site is
picked up on the next load without versioned file names or a build step.

### 5.14 Change history

While a layout is edited the app remembers the first value of every room,
rack, template, device and cable touched since the last save (kept with the
working copy, so it survives a reload). On save, those are compared with the
layout as it is, and the real differences are written in words as one entry:

```json
"history": [{ "at": "2026-12-10T21:45:43Z", "revision": 2, "by": "Kim",
  "changes": [{ "text": "web-1: moved from rack A1 U5 to rack B1 U9", "ids": ["d1"] }] }]
```

- An edit that was undone, or something added and removed again, records nothing.
- `ids` lets a device, rack or cable show its own history, and lets a line in
  the History dialog jump to the item.
- `by` is always present, empty when no name was typed. The page does not
  verify it; the server behind `api.save` knows who is logged on and sets it
  on the newest entry.
- At most `historyLimit` entries are kept (oldest dropped), 100 lines each.
- Explorer arrangements are not recorded.

### 5.15 Links out

`config.links` is a list of `{label, url}` patterns. `{ipmi}` is the address
of the device's IPMI (else management) port, `{ip}` its first address, plus
`{hostname}`, `{fqdn}`, `{name}`, `{serial}`, `{assetTag}`. A pattern is shown
on a device only when the device records every value it uses. A device may
also carry its own `links`. Only `https:`, `http:` and `ssh:` addresses are
offered; links open in a new tab with `noopener noreferrer`. The default is
one pattern, IPMI at `https://{ipmi}/`.

### 5.16 Physical details

- **Zero-U mounting** — a device with a `rack`, a `mount` of `left` or
  `right` and no `u` is fixed to the side of the rack. It takes no units, is
  drawn as a full-height strip beside the frame, and can be cabled like any
  device. It is moved from its details, not by dragging.
- **Power chains** — `ups` and `pdu` devices are power sources. A cable
  between two sources passes load upstream: a UPS feeds a PDU; between two of
  the same kind, the one the cable was drawn to feeds the one it was drawn
  from. A source's load includes what the sources below it carry.
- **Weight and heat** — `device.weightKg`, `rack.maxWeightKg`. A rack's
  total covers chassis nodes and zero-U devices; exceeding the limit is an
  issue. Heat is derived, 3.412 BTU/h per watt of recorded draw.
- **Floor** — `rack.facing` (`up`, `down`, `left`, `right` on the plan) marks
  the front edge of the rack's tile; `row.aisle` (`cold`, `hot`, `walkway`)
  tints a row. Walls and doors are not modelled.
- **Cable length estimate** — for a cable whose ends are both in racks: in one
  rack, the vertical distance plus one rack width; between racks of one room,
  up to the top of each rack, across by floor grid (`measure.rackWidthM` per
  space, `measure.rowPitchM` per row), plus one rack width; then
  `measure.slackM`, rounded up to half a metre. Not given when a rack is not
  placed in a room or the racks are in different rooms. It does not replace
  the recorded `length`.

### 5.17 Day-to-day conveniences

- **Filters** — `key:value` terms in the search box, combined with plain
  words: `kind`, `status`, `owner`, `tag`, `rack`, `model`, `make`, `role`,
  `warranty` (`expired`, `soon`, a number of days, `ok`, `none`), `has` and
  `no` (`serial`, `ip`, `alert`, `ports`, `cables`, `warranty`, `owner`,
  `model`, `tag`, `power`, `weight`, `hostname`). A dialog composes them.
- **Multi-selection** — `multi` in the view state (not saved): two or more
  device ids. The details panel becomes a bulk form. Devices are still
  dragged one at a time.
- **Copy and paste** — the copy holds the devices, the nodes of any chassis
  among them, and the cables between them; it lives for the page visit.
  Pasting strips one-per-unit fields as Duplicate does, and places each device
  in the first space it fits (the selected rack, else its original rack).
  Breakout groupings are not copied. Duplicate rack keeps exact positions.
- **Labels** — a print-only sheet of fixed-size text labels; cable labels come
  in pairs, each naming its own end first. No barcodes.
- **Warranty notices** — issues for warranties ended or ending within
  `warrantyWarnDays`; retired devices are skipped.

### 5.18 Networking beyond cables

All of this is derived from what ports record (`ip`, `vlan`, and `lag`, the
bond's name) plus an optional `networks: [{id, name, cidr, vlan, notes}]`.

- **Addresses** — IPv4 addresses on ports are grouped under the named network
  whose range contains them, else under the subnet their own prefix implies,
  else "No network recorded". A named network of up to 4096 addresses reports
  how many are used and the next free one, leaving out the network and
  broadcast addresses. Other address forms (IPv6) are listed, not grouped.
- **VLANs** — a port's `vlan` is read as a set of numbers ("10", "10,20-25").
  The VLAN tab lists each number with its ports and the name of any network
  on that VLAN. A cable whose two ports both record VLANs with none in common
  is an issue.
- **Bonds** — ports of one device sharing a `lag` name form a bond. A bond of
  mixed speeds is an issue; a bond of one port is a notice.
- **Path** — a breadth-first search over network cables gives the shortest
  route between two devices. A patch panel is not a junction: a route enters
  at one side of a port and leaves by the other side of the same port.

### 5.19 Planned moves

A device may carry `planned: { "rack": "<rack id>", "u": 12 }`: where it is
going. Its `rack` and `u` still say where it is.

- Set by **Plan a move…** (rack and U; empty U means the first free space) or
  by Alt+drag in the rack view. Not offered for chassis nodes or zero-U devices.
- A plan only has to lie inside the destination rack. It may point at a space
  that is in use, because the occupant is often moving too (a swap, a shuffle
  down the rack).
- Drawn as a dashed outline at the destination, over whatever is there; the
  device at its current place shows `→ rack U`. "Hide planned" hides both.
- **Carry out move** places the device and removes the plan. It is refused
  while anything stands in the space.
- Issues: a destination rack that is gone, a destination outside the rack, a
  space held by a device with no move planned, two plans for one space.
- Removing a rack drops the plans into it. Plans are not copied by duplicate,
  copy/paste or templates.
- History words: "move to rack B U5 planned", "planned move … cancelled"; a
  move carried out reads as an ordinary move.

### 5.20 Rolling back

Each history entry of the newest `rollbackDepth` saves (default 20) also holds
`before`: for every item the save really changed, its value before, or `null`
if the save added it.

```json
"before": { "devices": { "d1": { "id": "d1", "name": "web-1", "rack": "r1", "u": 5 }, "d9": null },
            "cables": { "c4": null }, "name": "Old name" }
```

- Applying an entry's `before` to the layout gives the layout as it stood
  before that save. **Restore to before this save** applies the unsaved
  changes' reversal, then each entry's from the newest back to the chosen one.
- It is offered only while that entry and every later one still hold `before`.
  Older entries keep their words and lose `before`, which bounds the file size.
- The restore is one change in the editor: Undo reverses it, nothing is saved
  until the user saves, and the save records it as a new entry (so a restore
  can itself be rolled back). The history list is never rewritten.
- The result is checked like an opened file; if it is not a valid layout the
  restore is refused and nothing changes.
- Items put back are appended to their lists, so list order in the JSON may
  differ from the original. Explorer arrangements are not restored.

### 5.21 Group moves, and cut and paste

- **Range:** Shift+click adds every racked device between the last one
  selected and the one clicked, when both are in the same rack; otherwise it
  adds the one device. Ctrl+click toggles one.
- **Group drag:** dragging a device that is part of a multi-selection moves
  the whole selection by the same number of units. Those in the dragged
  device's rack go to the rack it is dropped in; selected devices in other
  racks shift within their own. Members may pass through each other's old
  places; the drop is refused if any would leave its rack or land on a device
  outside the group. One undo step. Alt still plans a move for the one device.
- **Clipboard:** copy and cut are stored under `rack:clipboard` in the
  browser's local storage as well as in memory, so a paste works after a
  reload and in another layout or tab on the same site. What is read back is
  checked for shape before use.
- **Cut:** marks the devices; nothing changes until paste. Pasting with a
  rack selected moves the devices themselves (same ids, cables, every field),
  at their own units where free, else first fit; if one has no room, nothing
  moves. The clipboard is then emptied.
- **Cut into another layout:** the devices are not in that layout, so they
  are added complete (serials and addresses kept) and the clipboard emptied.
  The layout they came from is not changed.

### 5.26 Import and Export dialogs

**Import.** One status-bar button opens a dialog that names the four kinds
of file and takes one, chosen or dropped on the dialog. A file dropped
anywhere else on the page goes the same way. The file decides what happens:

- `.csv` whose columns include From and To (and no Name or Serial): cables
  are added, updated or moved (section 5.27), after a preview.
- any other `.csv`: devices are added or updated (section 5.11), after a
  preview.
- JSON with `racks` or `devices`: a layout; it replaces the one on screen,
  after asking when there are unsaved changes.
- other JSON with a `templates` list (or a bare list): its templates are
  added to the layout's `templates`, replacing any with the same id, after a
  confirmation that lists them. One undo step.

**Export.** One button opens a dialog listing what can be saved as CSV
(devices, cables, addresses, rack capacity, power sources), each with a line
saying what a row is. The fields of the chosen kind are tick boxes; the file
holds only the ticked columns, in their usual order. Ticks are remembered per
kind under `rack:ui:exportFields`. The Export buttons in the Cables view
(cables, addresses) and the Reports dialog (racks, power sources) open the
same dialog for that one kind, without the list of kinds, and share its
remembered ticks. The Cables view exports the layer shown, network or power.

**Templates** in the status bar opens `template.html`.

### 5.29 Hiding buttons

`config.buttons` maps a name to `true` or `false`. `mergeConfig` lays the
given entries over the defaults, so a file names only what it changes;
unknown names and non-boolean values are reported and ignored. At start-up
`applyButtons` adds the class `switched-off` (`display: none !important`) to
each control whose entry is `false`, so the page's own show-and-hide logic
never brings it back.

Names: `sidebar`, `views`, `showCables`, `frontRear`, `search`, `filter`,
`undoRedo`, `addRack`, `zoom`, `open` (top bar and empty page), `save`,
`create`, `example`, `layer`, `planned`, `history`, `import`, `export`,
`templates` (also the designer link in the left panel), `settings`, `labels`,
`reports`, `print`, `issues`. All default to shown except `settings`.
`startOver` stays a top-level setting.

This is presentation only: shortcuts, drag and drop, and buttons inside
panels and dialogs are unaffected. `readOnly` is what stops editing. The
settings designer writes only the entries that differ from the defaults.

### 5.28 Settings designer (`config.html`)

A third page, beside `index.html` and `template.html`, that builds
`config.json` (section 2.3). It has no server save: the file is downloaded
and placed beside the page by whoever runs the site.

- **State.** The page holds every setting, `mergeConfig(file)`. What it
  writes is `settingsFile(values)`: the keys whose value differs from
  `DEFAULTS`, in the defaults' order, then any unknown keys unchanged.
  Reading that file back gives the same settings.
- **Start.** Unsaved work in `localStorage` (`rack:config:work`) if any, else
  the `config.json` beside the page, else the defaults. Opening or dropping a
  file replaces what is on screen (asking first when there are unsaved
  changes); a layout or templates file is refused. What `mergeConfig` reports
  about the file is shown.
- **Form.** Sections on the left, the current section's form in the middle,
  the resulting JSON and warnings on the right. Lists of words are typed with
  commas; lists of objects (kinds, statuses, cable kinds, links, label sizes)
  are tables with add, remove and reorder. A new kind or status takes its id
  from its name. Each section can be reset to the defaults, as can everything.
- **Warnings** (`settingsWarnings`): what loading would report, plus repeated
  or empty ids, built-in kinds no longer listed, a missing `planned` status,
  a log-on address that is not http(s) or relative, a link that is not
  https, http or ssh, a label size without units, and negative counts.
- The page never asks for or stores a credential, and says so beside the
  server addresses.

The layout page's status bar has a **Settings** button that opens it,
hidden by default (`buttons.settings`).

### 5.30 Importing hardware from lshw

`js/model/lshw.js` reads `lshw -json` reports. A report is matched to one
device by its file name (else the host name inside it) against the device's
name, hostname or full host name, and fills in identity, board, BIOS, CPUs,
memory, drives, controllers, GPUs, power supplies and physical network
interfaces (MAC, IP, interface name). It never creates or moves devices,
never removes ports, and leaves alone whatever a report does not mention.
Make and model are only filled in when empty. An interface is given the
port that records its MAC, name or IP; the rest are placed card by card onto
blocks of the same size and kind (a cage port may be rated faster than the
link the card reports), with linked interfaces on cabled ports, else onto
single ports that suit, else new ports. The Import dialog and a drop on
the page take several reports at once and show a per-device summary first;
`tools/lshw-import.mjs` runs the same code under Node. A made-up report is
in `examples/lshw/web-01.json`.

### 5.27 Importing cables from CSV

The columns are the ones the Cables export writes. Only `From` and `To` are
required; `From port`, `To port`, `Label`, `Label at from`, `Label at to`,
`Type`, `Colour`, `Length`, `Breakout` and `Notes` are read when present.
`Full run` and `Estimated length (m)` are worked out, so they are ignored.

- **Devices** are found by name, else hostname, ignoring case. A name that
  matches no device, or more than one, skips the row. Devices are never
  created by a cable import.
- **Ports** are found by their name on the device. `12 (rear)` is the rear of
  a patch-panel port. An empty port cell means no specific port. A named port
  the device does not have skips the row; ports are never added. Where a
  network port and a power inlet share a name, the pair of one kind is used.
- **A row whose two ends are a cable already there** (either way round)
  updates that cable's details. Empty cells change nothing, so an export
  imports back as updates only.
- **A row whose label belongs to exactly one cable and one row** but whose
  ends differ moves that cable to the row's ends, if they are free.
- **Any other row adds a cable.** A port that already holds a cable skips the
  row. `Leg 2 of 4` in `Breakout` makes the cable a leg of the breakout at its
  `From` port.
- `Type` is free text; `Colour` must be one of `cableColors` or `#rrggbb`.

A trial run on a copy produces the preview: counts added, updated and moved,
and a note per row that could not be used. One undo reverses the import.

#### Block arrangement

A block's shape is its `rows` (1 to 64). The designer and the Ports section
offer it as an arrangement: horizontal line (`rows` absent), vertical line
(`rows` = `count`), square block (`rows` = the largest divisor of `count` not
above its square root, or the whole part of the root for a prime above 3),
or 2, 3 or 4 rows. Changing `count` re-applies a vertical line or square
block. **Add block** takes the arrangement for the new block.

On `template.html`, a block of network ports that is added (from the form,
the designer or a starter) gets `face: "rear"` unless it names a side; power
blocks and patch panels do not. The layout page adds blocks without a side,
as before.

### 5.25 Template library, template designer and starting over

**Library.** `templates.json` beside the page, or the reply of
`api.template_load`, is `{ "schema": 1, "templates": [...] }` (a bare list
is accepted). Entries are the same objects as a layout's `templates`. An
entry without an `id` gets `lib-<name as a slug>`, so the same file gives
the same ids on every load.

- The palette lists the layout's own templates, then the library templates
  the layout has no copy of (same id), marked "library".
- Making a device from a library template, or giving a device a model that
  only the library has, copies that template into the layout first, in the
  same undo step. The layout's copy then wins over the library's: layouts
  stay complete on their own (section 4.4) and a library change never alters
  a saved layout by itself.
- `templates.json` is in `.gitignore`, like `site.json` and `config.json`;
  the repository ships `examples/templates.example.json`.

**Designer (`template.html`).** A second page using the same store, template
form and port layout designer on a layout that holds only templates: list
and starters on the left, a large faceplate in the middle, the form on the
right. Unsaved work is kept under `rack:templates:work`. Opening a file with
templates on screen adds its templates; the same id replaces. Save downloads
`templates.json`, or POSTs to `api.template_save` when the library came from
`api.template_load` (Shift+click still downloads).

**Server.** `api.template_load` / `api.template_save` follow section 2.5 on
the designer page, including the single logon redirect. The main page only
reads the library and never redirects for it.

**Start over.** A footer button replaces the layout with an empty one and
drops the browser's working copy, after a confirmation. It does not touch a
published file or the server. `startOver: false` hides it; read-only pages
never show it.

### 5.24 Port layout designer and model layouts

**Positions.** A port group may carry `x` and `y`: the column and row of its
top left port on the faceplate, counted in ports from the top left corner,
and `label` ("PCIe slot 2"). Front and rear are separate grids; a group with
no `face` is on both.

- A group without a position follows the placed ones, left to right with a
  one-cell gap, so layouts from before this feature draw as they did.
- Placing one block pins every other block where it is drawn, so only the
  moved block moves. Blocks may not overlap; "Tidy up" forgets all positions.
- `layoutBlocks(device, face)` is the one source for the inspector picture,
  the designer, the rack view (which draws the layout as designed when it
  fits the device's height, and otherwise folds it as before) and the
  Explorer, which draws every block at its designed place, one socket a
  cell, with the block's label above it. A card is as wide as its layout; a
  patch panel's layout is drawn twice, front and rear; a block on both sides
  of any other device is drawn once, with the front.

**Designer.** A dialog on a device or a template: one canvas, or Front and
Rear once any block is on one side only.

- Drag a block to a cell (green when free, red when another block is there);
  arrow keys move the selected block.
- The selected block's label, port count, speed, connector, role, rows,
  numbering, side, name prefix and first number are edited beside it. A block
  that grows onto a neighbour moves to the first free place.
- "Split after port N" makes two blocks; cables, addresses, transceivers and
  port names follow their ports. Removing a block, or ports from it, is
  refused while a port being removed has a cable or details.
- On a device, clicking a port sets its name and role. A template has no
  single ports: its IPMI port is a one-port block with that role.
- Every action is one undo step; the dialog has its own Undo button.

**Model layouts.** A template is the default for its `manufacturer` and
`model` (compared ignoring case; a template that names no manufacturer
matches any).

- A device block came from the model when the template has a block with the
  same id (devices made from a template, and templates saved from a device,
  share ids). Any other block is the device's own.
- Editing a device's make or model to one with a template: with no ports,
  the device takes the template's blocks and is linked to it; with ports, the
  user is asked, and blocks with a cable or port details are kept as the
  device's own. CSV import adopts the layout for devices without ports.
- Applying a template (the tick list), or "Update from model" in the
  designer, merges port blocks instead of replacing them: the model's blocks
  are added or updated, the device's own blocks stay, and a block is not
  shrunk below a port in use. An own block the new layout covers loses its
  position and is drawn after the others.
- No library of real models is shipped; a model is designed once and travels
  in the layout JSON.

### 5.23 Transceivers

A port in a cage (a connector matching SFP, XFP, CFP or GBIC, so SFP+, SFP28
and the QSFP family too) may hold a transceiver: the per-port override
`"ports": { "<group>:<n>": { "xcvr": "RJ45" } }` names the connector the
transceiver presents.

- `expandPorts` gives such a port `connector` = the transceiver's connector,
  `cage` = the group's connector, and `xcvr`. Everything that matches
  connectors (mismatch warnings, the port a drawn cable picks, the port
  pickers) therefore sees what actually plugs in. `xcvr` on a port that is
  not a cage is ignored.
- Choices are the site's `connectors` that are not cages (RJ45, LC, MPO).
- Set per port, or for a whole group ("Modules"); a mixed group shows how
  many are fitted.
- Drawing a cable: when no port of the right kind is free and the device does
  not gain ports by itself (a switch), the first free empty cage is used and
  the transceiver recorded with the cable, in one undo step, with a message.
  Devices that gain ports (servers) still gain a port as before.
- A mismatched cable with an empty cage at one end and a non-cage connector
  at the other offers to fit that transceiver.
- The transceiver's own speed, model and serial are not recorded.

### 5.22 Label fields and reports

**Device labels.** The label dialog lists the fields a label can show (name,
hostname, rack and position, IP, IPMI, serial, asset tag, tracking number,
make and model, MAC, IPMI MAC, role, owner) with a tick box each.

- Fields print in that fixed order; the first one a device has is the heading.
  A field the device does not record is left out, and a value already printed
  (a hostname equal to the name) is not repeated.
- "IP address" is the first port with an address that is not IPMI, management,
  console or power; "IPMI address" is the IPMI port, else a management port.
- The choice is kept in the browser (`rack:ui:labelFields`); `labelFields` in
  `config.json` is the default before the user has chosen.
- Entry points: one device, a multi-selection, a rack, or the devices in view
  (search matches, else the racks shown). Blanks are skipped.

**Label stock.** Labels are made for a label printer (thermal or similar),
not for sheets.

- Sizes: 2.25 × 1.25 in, 3 × 1 in, 38 × 13 mm, 50 × 25 mm, 70 × 36 mm, plus
  `labelSizes` from `config.json` (`{label, width, height}` in `in` or `mm`),
  listed first. The size last used is kept in the browser.
- Printing sets `@page` to the label's size with no margin and puts each
  label on its own page, so the printer feeds one label per page.
- The type size is chosen per label, from 14pt down to 5pt, so that all its
  lines fit the height and the longest fits the width; a line too long even
  at 5pt is cut with an ellipsis.
- Cable labels use the same stock and dialog.

**Reports.** A dialog with two tables, each exportable as CSV, printed alone.

- *Racks:* units, used, free, largest free gap, devices, power draw, power
  capacity, headroom, heat, weight, weight limit, headroom, and a totals row.
  Power capacity is the sum of `capacityW` of the rack's power sources that
  are not fed by another source in the same rack. Draw is the recorded
  `powerW` of everything in the rack; the report says how many devices have
  none recorded.
- *Power sources:* per PDU and UPS, outlets used, load (passed upstream as in
  5.16), capacity, headroom, and how many connected devices record no draw.
- 80% or more is marked amber, over 100% red. Unknown values show a dash.
- Planned devices count as present. Dual feeds are not halved: with A and B
  PDUs a rack's capacity is their sum, so read the per-source table for N+1.

## 6. Scale

The target is hundreds of racks and thousands of devices in one file, while
staying pleasant at three racks.

- Above 16 racks, the rack view draws a rack's contents only when it comes
  near the visible area. Cables to racks not yet drawn are positioned from
  the rack's frame, and everything is drawn before printing.
- Ports are drawn on devices from 140% zoom; cable labels from 100%.
- Lookups (device by id, cables by device, occupancy by rack) are indexed in
  memory and rebuilt incrementally.
- Autosave is debounced. If the layout outgrows `localStorage`, the working
  copy moves to IndexedDB.

## 7. Accessibility and input

- All actions are reachable by keyboard; drag and drop has the keyboard
  equivalent in section 5.3.
- Status is never conveyed by colour alone — markers also differ in shape and
  carry text in the inspector.
- Works with touch for viewing and basic moves; dense editing assumes a
  desktop-sized screen.

## 8. Testing

- `js/model/` is covered by unit tests that run in the browser from
  `tests/index.html`, with no tooling to install.
- Covered: port expansion, placement and collision, cable tracing through
  patch panels, schema validation and migration, and round-trip preservation
  of unknown fields.
- The example files in `examples/` are loaded by the tests so they cannot
  drift from the schema.

## 9. Build order

1. **Skeleton and loading.** Page shell, config defaults and `config.json`,
   `site.json` loading, schema validation, read-only rack rendering of the
   example file.
2. **Editing racks and devices.** Create and edit racks and devices, drag and
   drop, unracked list, undo and redo, autosave, download, upload and drop.
3. **Device detail.** Inspector sections for asset and hardware fields,
   templates, port groups, search.
4. **Cabling.** Cables, cabling mode, connections table, patch panels and
   trace, cable schedule, compatibility warnings.
5. **Cabling explorer.** Cable visibility control (all, selected, hidden),
   individually drawn ports, and the cabling explorer.
6. **Scale and output.** Rooms and rows, floor view, front and rear faces,
   lazy drawing, print, SVG and CSV export, clickable issues list, and the
   port layout editor with ports drawn in the rack view at high zoom.
7. **Chassis, breakouts, power and file save.** Multi-node chassis
   (section 4.9), breakout cables (4.10), power with the power explorer
   (4.11), and saving straight to a chosen file where the browser allows it,
   with download as the fallback.

Each stage leaves a usable tool.

## 10. Sample data

`examples/site.example.json` is a made-up layout, not anyone's real
equipment: one 42U rack in a small room, with a data switch and a management
switch, a file server, three web servers, three virtualization hosts, three
Docker hosts and a Windows server. Every server has an IPMI port cabled to
the management switch and a 10G port cabled to the data switch; names,
addresses, serials and models are invented, with addresses in two named
networks. Two devices carry an alert, so statuses are shown.

It is there to show a filled-in layout: designed port layouts, cables,
addresses and hardware. `examples/site.minimal.example.json` shows the other
end of the range, a device with nothing but a name and a position.

Text-based layouts of the form `RACK/UNITS  name  notes` convert by hand:
the units give `u` and `height`, the name gives `name`, and the notes give
`role`, with any highlighted remark becoming a `status` and an `alert`.
Importing such a format is not an application feature; CSV import (section
5.11) is the supported route.

## 11. Decisions

1. **U numbering** — U1 is at the bottom (`uNumbering: "bottom-up"` default).
2. **Connector defaults for the sample data** — 10G is RJ45 unless noted as
   SFP, 25G is SFP28, 100G is QSFP28.
3. **Hosted copies are editable** — `readOnly` defaults to `false`; visitors
   work on their own copy and download it (section 2.2).
4. **Hosting** — real web servers over HTTPS.
