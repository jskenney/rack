# Rack

A static web app for drawing and maintaining datacenter rack layouts. No build
step and no server-side code: copy this directory to any web server.

Documentation:

- [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md): how to use it, for the
  engineer recording rooms, racks, devices and cabling.
- [docs/ADMIN.md](docs/ADMIN.md): hosting and configuring it, including
  every `config.json` setting.
- [DESIGN.md](DESIGN.md): the design and the data model.

## Using it

- Open the page and choose **Create a rack**, **Open JSON**, or **Load the
  example**. Dropping a layout file anywhere on the page also opens it.
- Drag devices from the left panel into a rack, between racks, or back to the
  unracked list. Click a device or a rack name to edit it.
- The ☰ button at the top left hides or shows the left panel; the browser
  remembers the choice.
- Arrow keys move the selected device one U; Shift + Left/Right moves it to
  the neighbouring rack. Ctrl+Z undoes, Ctrl+Shift+Z redoes.
- The details panel records as much or as little as you like: asset fields,
  hardware, firmware, software and ports. Ports can be typed as shorthand,
  for example `1x1G RJ45 (IPMI), 2x10G RJ45`.
- **Save as template** on a device adds its model to the left panel for reuse.
- To cable devices, pick a cable under **Add cable** on the left, then click
  one device after another: each pair of clicks makes a cable on the first
  free matching port at each end. Esc stops. The cable list is set per site
  with `cableKinds` in `config.json`.
- For one cable from a particular port, select a device, open **Connections**,
  choose the port and **Connect to…**, then click the other device.
- **Show cables** in the rack view switches between all cables, those of the
  selected or hovered device, and none.
- The **Explorer** view (or a double-click on a device) shows one device and
  everything cabled to it, port by port. Drag a cable end to another port to
  move it, or drag from one free port to another to add a cable. Patch panels
  appear as devices in their own right. Drag a device by its title to arrange
  the screen; the arrangement is saved in the layout. Click a port to
  highlight its cable and the ports it connects.
- Servers and other non-switch devices gain ports as you cable them: drop a
  cable on "+ New port" in the explorer, or just click the device while
  drawing cables.
- Select a cable to change its colour, from the site's swatches or any colour.
- Patch-panel ports take one cable on the front and one on the rear; selecting
  any cable in a run highlights the whole run end to end.
- The **Cables** view lists every cable, sortable and searchable, with a CSV
  export of the fields you tick.
- **Hardware from lshw:** save `sudo lshw -json > "$(hostname).json"` on each
  server and import the files (several at once). Each updates the device with
  that name or hostname: make, model, serial, CPUs, memory, drives and network
  ports with MAC and IP addresses. `node tools/lshw-import.mjs site.json
  reports/*.json -o site.new.json` does the same from a shell.
- **Cables from a CSV:** Import also reads a cable list. It needs `From` and
  `To` columns naming devices in the layout; `From port`, `To port`, `Label`,
  `Type`, `Colour`, `Length` and `Notes` are read when present. A row for a
  cable that is already there updates it, so the Cables export can be edited
  and imported back; a row whose label matches one existing cable but names
  other ports moves that cable. Rows that cannot be used are listed before
  anything changes.
- The **Floor** view shows each room as a grid of rack spaces. **Add room**
  makes a 10 × 4 room; change **Size** to any width and depth. Drag a rack to
  any free space and it snaps there; spaces left empty are floor to walk on.
  Hover an empty space and choose **+** to add a rack there, use **+** beside
  a row name to insert an empty row as an aisle, and click a row name or a
  rack to open it in the rack view.
- To view particular racks together, tick them in the **Floor** view (the box
  in a tile's corner, or Ctrl/Shift+click) and choose **Show chosen racks**.
  **Change…** above the racks goes back to adjust the set.
- **Front / Rear** appears once a device is half depth.
- In a device's **Ports** section, set how each block of ports sits on the
  faceplate (rows, numbering, side, order). The small picture there, the
  explorer and the rack view at 140% zoom or more all show ports in that
  layout, with IPMI and other special ports coloured.
- **Design layout…** in a device's or template's Ports section opens the
  port layout designer: drag each block of ports to where it sits on the
  device (blocks snap to a grid, one port a cell), arrange each block as a
  horizontal line, a vertical line or a square block, add, split or remove
  blocks, give a block a label such as "PCIe slot 2", and click a port to
  name it or mark it as IPMI. Arrow keys move the selected block.
- **Model layouts:** a template is the default port layout for its make and
  model. Give a device that model and it takes the layout (it asks first if
  the device already has ports; a CSV import does the same for devices
  without ports). A block added to one device, such as an add-on card, is
  that device's own and is drawn with a dashed edge: applying the template
  again updates the model's blocks and keeps the device's own blocks, its
  cables, addresses and transceivers.
- **Transceivers:** an SFP, SFP+, SFP28 or QSFP port can be marked as holding
  a transceiver, such as SFP+ to RJ45. In the device's Ports section, the
  **Modules** line sets every port of a block at once, and **Per-port
  details** has a Transceiver column for single ports. A port with a
  transceiver takes the cable the transceiver presents, so a copper cable to
  it is not a mismatch. Drawing a copper cable to a switch that has only
  empty cages left fits a transceiver in the next free one and tells you; a
  mismatched cable's details offer **Fit a transceiver** as a one-click fix.
  Ports with one are marked with a corner notch; search `has:transceiver`.
- **Import** (bottom right) opens a dialog that lists what can be brought
  in and takes one file, chosen with its button or dropped on it: a
  **templates JSON** adds its templates to this layout's, a **layout JSON**
  replaces the layout on screen, and a **CSV** adds or updates devices, or
  cables, from a spreadsheet. Each asks before changing anything, and dropping a file
  anywhere on the page does the same. A CSV may hold any of the columns
  **Export** writes for devices; only `Name` or `Serial` is required. A row updates the device with
  the same serial, else the only device with the same name, else adds one.
  Empty cells change nothing, missing racks are created, and a device that
  does not fit where the row says is kept and listed. You see a summary before
  anything changes, and one undo reverses the import.
  The import follows the columns the file has. Besides the export's own, it
  reads `IP`, `MAC`, `VLAN` (the device's first ordinary port, added if it has
  none), `IPMI IP`, `IPMI MAC` (its IPMI port, added if missing), `Ports`
  (`2 x 10G RJ45, 1 x 1G RJ45 (IPMI)`, for a device with no ports yet),
  `CPU`, `CPUs`, `Cores` (per CPU), `GHz`, `RAM` (`8 x 32GB DDR4`), `Storage`
  (`2 x 960GB SSD, 4 x 8TB HDD`), `Motherboard`, `BIOS`, `Software`,
  `Power draw (W)`, `Weight (kg)` and `Depth`. Any other column is kept as an
  extra field named after its heading; the preview lists those.
- Devices with status **Planned** are drawn as dashed outlines. **Hide
  planned** at the bottom right shows the layout as installed; **Mark as
  installed** is in the device's details.
- **Zero-U devices** (a vertical PDU, say) sit on the side of a rack and take
  no rack units: drag "Zero-U PDU" onto a rack, or set **Mounting** in a
  racked device's details. They are drawn as a strip beside the rack.
- **Power chains:** a PDU cabled to a UPS (or to another PDU) passes its load
  upstream, so the UPS shows everything it carries and is checked against its
  capacity.
- **Weight and heat:** record a device's weight and a rack's weight limit; the
  rack header shows the total, and going over the limit is listed under
  Issues. Heat is shown as BTU/h, worked out from the recorded power draw.
- **Floor details:** a rack's **Front faces** setting marks its front edge on
  the Floor view, and a row can be marked as a cold aisle, hot aisle or
  walkway (the ✎ beside its name).
- **Cable length estimates:** a cable between placed devices shows an
  estimated length (up the rack, across the rack tops along the floor grid,
  down again, plus slack), in its details and in the Cables view and CSV.
  Adjust the allowances with `measure` in `config.json`.
- **Filters:** the ⏷ button beside the search box filters by kind, status,
  rack, owner, tag, warranty or missing details. Filters are plain text in the
  search box, so they can be typed too: `status:failed`, `kind:switch`,
  `tag:prod`, `rack:R1`, `owner:"ops team"`, `warranty:expired`,
  `warranty:90` (ends within 90 days), `no:serial`, `has:alert`.
- **Select several devices:** Ctrl+click devices one at a time, Shift+click
  to take everything from the last device selected to the one clicked (same
  rack), use "Select all N matches" under the search box, or select a rack and
  press Ctrl+A. Drag any one of them and they all move together, keeping their
  spacing; the drop is refused unless every one fits. The
  details panel then sets status, kind, owner, tags and warranty date on all of
  them, or unracks, deletes, copies or prints labels for them.
- **Copy and paste:** Ctrl+C copies the selected devices and the cables
  between them; Ctrl+V pastes them beside the originals, or into the rack you
  select first. Serials, addresses, hostnames and status are not copied.
  The copy is kept in the browser, so it survives a reload and can be pasted
  into another layout opened on the same site.
- **Cut and paste:** Ctrl+X marks the selected devices (they fade), then
  select a rack and press Ctrl+V to move them there with their cables and
  every detail, at the same units where free, else the first space each fits.
  Nothing moves until you paste, and nothing moves if they do not all fit.
  **Duplicate rack** in a rack's details copies a whole rack.
- **Labels:** "Print labels" in the Cables view prints two labels per cable
  listed, one for each end. Device labels come from **Labels** at the bottom
  right (the devices shown, or matching the search), "Labels" in a rack's
  details, "Label" on a device, or "Print labels" on a multi-selection. Tick
  what each device label shows: name, hostname, rack and position, IP address,
  IPMI address, serial number, asset tag, tracking number, make and model, MAC
  addresses, role, owner. The choice is remembered in the browser;
  `labelFields` in `config.json` sets the site's default. Text only.
  Labels are laid out for a label printer: one label per page, the page
  exactly the label's size (2.25 × 1.25 in, 3 × 1 in, 38 × 13 mm, 50 × 25 mm
  or 70 × 36 mm; add your own stock with `labelSizes` in `config.json`). The
  type shrinks so every line fits. In the print window pick the label
  printer, the matching paper size, no margins and 100% scale.
- **Reports** (bottom right) lists every rack with units used and free, the
  largest free gap, power draw against the capacity of its PDUs, heat, and
  weight against its limit, then every PDU and UPS with its load and
  headroom. Each table saves as CSV, and **Print** prints the report alone.
  Figures count only what is recorded; a dash means not recorded.
- **Warranty:** a device whose warranty has ended, or ends within
  `warrantyWarnDays` (60; 0 turns it off), is listed under Issues.
- **Networking lists** — the Cables view has four tabs:
  - **Cables:** the cable schedule.
  - **Addresses:** every IP recorded on a port, grouped by network. "Add
    network" names a range (for example `10.0.20.0/24`, with an optional
    VLAN) and shows how many addresses are used and the next free one.
    Addresses written with a prefix (`10.0.0.3/24`) group themselves.
  - **VLANs:** each VLAN in use and the ports on it. A port's VLAN can be one
    number or a list such as `10,20-25` for a trunk.
  - **Path:** pick two devices to see the cables that join them, straight
    through any patch panels.
- **Bonds (link aggregation):** give the ports that are aggregated together
  the same name in the **Bond** column of a device's per-port details.
- Two ports cabled together on different VLANs, and a bond that mixes port
  speeds, are listed under Issues.
- **History** (bottom right) lists what changed, save by save: devices added,
  removed, moved and edited, cables, racks. Each save adds one entry to the
  layout JSON; edits you undo leave no trace. A device's details show the
  entries that mention it. You can give a name to record with your saves; it
  is typed, not verified. `historyLimit` in `config.json` sets how many saves
  are kept (default 200; 0 turns history off).
- **Restoring:** each of the newest saves in the History dialog has
  **Restore to before this save**. It undoes that save and every later one
  (and any unsaved changes) in one step that Undo reverses; nothing is written
  until you save, and the restore is then recorded as an entry of its own.
  `rollbackDepth` in `config.json` sets how many saves stay restorable
  (default 20; 0 turns it off).
- **Planned moves:** choose **Plan a move…** in a device's details, or hold
  Alt while dragging it, to record where it is going without moving it. The
  destination is drawn as a dashed outline, and the device shows `→ rack U`.
  **Carry out move** puts it there once the space is free; **Hide planned**
  (bottom right) shows the layout as it stands today. Search `has:move` lists
  every device with a move planned.
- **Links** on a device open in a new tab. An **IPMI** link appears once the
  device's IPMI port has an IP address. Add site-wide links with `links` in
  `config.json`, for example
  `{ "label": "Graphs", "url": "https://mon.example/host/{hostname}" }`
  (`{ipmi}`, `{ip}`, `{hostname}`, `{fqdn}`, `{name}`, `{serial}`,
  `{assetTag}`), and one-off links in a device's **Links** section.
- **Export** (bottom right) saves devices, cables, addresses, rack capacity
  or power sources as a CSV file: pick one, tick the fields you want, and
  download. The fields ticked are remembered per kind in the browser. The
  Export buttons in the Cables view and in Reports open the same picker.
- **Templates** (bottom right) opens the template designer.
- **Print** is at the bottom right; **Save as SVG** is in
  a rack's details. The **Issues** list at the bottom links to each problem.
- Press `/` to search by name, serial, IP, model, tag, status or anything else
  recorded; devices that do not match are dimmed.
- A **chassis** holds nodes in a grid of bays: drag "2U 4-node chassis" into a
  rack, or set **Node bays** on any device, then **Add node**. Each node is a
  full device with its own hardware, ports and cables, and moves with its
  chassis.
- A **breakout cable** (100Gb → 4×25Gb by default) is drawn like any other:
  pick it under **Add cable**, click the device with the 100Gb port, then
  click a device for each leg. Esc stops early. All legs share the trunk
  port, and moving that port moves every leg.
- **Cabling: Network / Power** at the bottom right switches layers. On the
  Power layer the rack view, Cables view and Explorer show power inlets,
  outlets and power cables, and **Add cable** offers power cables. Drag an
  "8-outlet PDU" into a rack; devices gain inlets as you cable them. Record a
  device's **Power draw (W)** and a PDU's **Capacity (W)** and **Feed** to get
  rack totals, PDU loads, and warnings for an overloaded PDU or a device with
  all its supplies on one feed.
- Changes are kept in your browser automatically. **Save JSON** saves the
  layout as a file. In Chrome and Edge it asks once where to save and then
  writes to that same file each time (Shift+click to choose another); a file
  dropped onto the page is saved back to. Other browsers download the file.
- To publish a layout, place the downloaded file next to `index.html` as
  `site.json`; it then loads for everyone who opens the page.
- To change defaults (title, rack height, colours, vocabulary), place a
  `config.json` next to `index.html`.

Neither file is part of this repository. Examples to copy from are in
[`examples/`](examples/):

| File | What it is |
|------|------------|
| `site.example.json` | A made-up single rack: two switches, a file server, web, virtualization, Docker and Windows servers, all cabled |
| `site.minimal.example.json` | The least a layout can contain |
| `config.example.json` | Every config key with its default value |

## Templates made easy

- **`templates.json`** beside the page is a library of templates:
  `{ "templates": [ { "name": "...", "kind": "switch", "model": "...",
  "portGroups": [...] } ] }`. See `examples/templates.example.json`. Every
  layout opened on the page offers them under **Templates**, marked
  *library*; nothing has to be built in a layout first.
- A library template is copied into a layout the first time you use it there
  (drag it into a rack, or give a device its model). From then on the layout
  holds its own copy, which travels in the layout's JSON and can be edited
  there without changing the library.
- **`template.html`** is the template designer. Start a template from the
  nearest kind (server, switch, patch panel, chassis, PDU, UPS), set its
  name, make and model, height, hardware and ports, and place the ports with
  **Design layout…**. Network ports added there start on the rear of the
  device. **Save JSON** downloads `templates.json`; **Open JSON**
  (or dropping a file) reads a templates file, or takes the templates out of
  a layout file. Unsaved work is kept in the browser.
- With `api.template_load` and `api.template_save` in `config.json`, both
  pages read the library from the server and the designer's **Save** posts
  it back (see below). Without them, `templates.json` is used.

## Settings made easy

`config.html` is a designer for `config.json`, the file that overrides this
program's defaults. Open `config.html` in the browser. The layout page has a
**Settings** button for it at the bottom right, hidden unless `config.json`
sets `"buttons": { "settings": true }`.

- Every setting is shown with its current value, in sections: general, device
  buttons, kinds, statuses, ports, cables, device details, labels, history and server
  addresses. A dot marks a section that differs from the defaults.
- The right-hand panel shows the `config.json` being built. It holds only
  what differs from the defaults, so an untouched page makes an empty file.
- It starts from the `config.json` beside the page when there is one. **Open
  JSON**, or dropping a file, loads another; keys the program does not know
  are kept.
- Warnings say what would not work: a repeated id, a removed built-in kind, a
  link or log-on address that would be ignored.
- **Save JSON** downloads `config.json`. Put it beside the page; the settings
  apply the next time the layout page loads. Unsaved work survives a reload.

Anyone who can open the page can read `config.json`: it holds addresses and
choices, never a password or token.

## Hiding buttons

`"buttons"` in `config.json` hides controls on the layout page; anything not
named keeps its default, which is shown for all but `settings`:

```json
{ "buttons": { "save": false, "import": false, "print": false, "settings": true } }
```

| Where | Names |
|---|---|
| Top bar | `sidebar`, `views`, `showCables`, `frontRear`, `search`, `filter`, `undoRedo`, `addRack`, `zoom`, `open`, `save` |
| Empty page | `create`, `example` (and `open`) |
| Bottom bar | `layer`, `planned`, `history`, `import`, `export`, `templates`, `settings`, `labels`, `reports`, `print`, `issues` |

**Start over** keeps its own setting, `"startOver": false`. The Buttons
section of `config.html` has a tick box for each.

Hiding a button tidies the page; it does not block the action. Keyboard
shortcuts and dropping a file still work. Use `"readOnly": true` to stop
changes.

## Starting over

**Start over** at the bottom right clears everything and leaves an empty
layout, for instance after trying the example. It asks first. A published
`site.json`, a `?load=` address or the server's copy is not changed, and is
shown again on reload until you save over it. `"startOver": false` in
`config.json` hides the button.

## Saving to a server

Every history entry the page writes has a `by` field (empty when no name was
typed). The save API can set `by` on the last entry of `history` to the
logged-on user before storing the layout.

To keep the layout on your own server instead of in files, name three
addresses in `config.json`:

```json
{ "api": { "load": "/api/rack/load", "save": "/api/rack/save", "logon": "/login" } }
```

- If `load` returns a rack layout, it is used and **Save** sends the layout
  to `save` by `POST` as JSON. Any 2xx reply counts as saved.
- If `load` returns 401, 403, or JSON that is not a rack layout, the browser
  goes to `logon`. This program does not log anyone on; your logon system
  does, and brings the user back.
- If `load` returns nothing usable, the page works with files as usual.
- A rack layout is recognised by a `racks` or `devices` list; an empty new
  layout is `{"racks": []}`.
- Shift+click on **Save** saves a JSON file instead.

### Templates on the server

```json
{ "api": { "load": "/api/rack/load", "save": "/api/rack/save",
           "template_load": "/api/template/load", "template_save": "/api/template/save",
           "logon": "/login" } }
```

- `template_load` returns `{ "templates": [...] }` (a bare list also works);
  `{ "templates": [] }` is an empty library.
- `template_save` receives the same shape by POST as `application/json`; any
  2xx reply counts as saved, 401/403 as "log on", 409 as "newer copy".
- On `template.html`, valid JSON that is not a template library, or a 401 or
  403, sends the browser to `logon`, once, as for layouts. The main page
  never redirects for templates: if the library cannot be read it falls back
  to `templates.json`, then to none.

## Linking to a layout

Other pages can open a specific layout through the address:

- `?load=file.json`, `?load=path/to/file.json`, `?load=/path/to/file.json`
- `?load=path/to/directory/` loads `site.json` from that directory
- `?load=https://host/api/layout` loads whatever JSON that address returns
- `?rack=R1,R3,R2` (or `?racks=`) shows just those racks in the rack view
- `?room=Hall` shows every rack in that room; `?room=Hall&rack=R1,R2` shows
  those racks of that room
- `?readonly=1` hides the editing controls
- `?view=explorer&device=web-01`, `?view=cables`, `?rack=A1`, `?device=web-01`

Each loaded address keeps its own unsaved edits in the browser.

## Updates and the browser cache

`sw.js` makes the browser check with the server for newer scripts and styles
on every load, so replacing the files on the server is enough: no hard reload.
It takes effect from the second visit after it is first installed, and only
over HTTPS (or `localhost`). Keep `sw.js` beside the page.
