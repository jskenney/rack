# Using Rack

This guide walks through using the program to record a datacenter: rooms,
racks, the equipment in them, and how it is all cabled. It is written for
the network engineer doing the work.

For installing and configuring the program, see [ADMIN.md](ADMIN.md).

## Contents

1. [The idea in one minute](#1-the-idea-in-one-minute)
2. [Getting started](#2-getting-started)
3. [The screen](#3-the-screen)
4. [Saving your work](#4-saving-your-work)
5. [Rooms and the floor plan](#5-rooms-and-the-floor-plan)
6. [Racks](#6-racks)
7. [Devices](#7-devices)
8. [Recording device details](#8-recording-device-details)
9. [Ports](#9-ports)
10. [Cabling](#10-cabling)
11. [Templates](#11-templates)
12. [The template designer](#12-the-template-designer)
13. [Chassis and nodes](#13-chassis-and-nodes)
14. [Power](#14-power)
15. [Addresses, VLANs and bonds](#15-addresses-vlans-and-bonds)
16. [Finding things](#16-finding-things)
17. [Working with several devices](#17-working-with-several-devices)
18. [Planning changes](#18-planning-changes)
19. [History and restoring](#19-history-and-restoring)
20. [Import and export](#20-import-and-export)
21. [Labels, reports and printing](#21-labels-reports-and-printing)
22. [Issues](#22-issues)
23. [Keyboard shortcuts](#23-keyboard-shortcuts)
24. [A worked example](#24-a-worked-example)

## 1. The idea in one minute

- A **layout** is one JSON file holding rooms, racks, devices and cables.
- You record **as much or as little as you like**. The smallest device is a
  name and a position; a fully described one has hardware, serials, ports,
  addresses and cables. Nothing is required.
- Your edits are kept in your browser as you work. You **save** to a file,
  or to a server if your site has set that up.
- Everything can be undone with Ctrl+Z.

## 2. Getting started

Open the page. If your site publishes a layout, it loads. Otherwise you see
an empty page with three choices:

| Button | What it does |
|---|---|
| **Create a rack** | Starts a new layout with one empty rack |
| **Open JSON** | Opens a layout file from your computer |
| **Load the example** | Loads a made-up rack to explore |

You can also drop a layout file anywhere on the page.

If you loaded the example and want a clean slate, choose **Start over** at
the bottom right.

## 3. The screen

**Top bar**, left to right:

- **☰** hides or shows the left panel.
- The **layout's name**; click it to rename the layout.
- The **view switch**: Floor, Racks, Cables, Explorer.
- **Show cables** (All / Selected / None) and **Front / Rear**, when they
  apply.
- The **search box** and the **filter** button.
- **Undo**, **Redo** and **Add rack**.
- **Zoom**.
- **Save JSON**.

**Left panel** (Racks view): the things you can add.

- **Devices:** generic servers, switches, a patch panel, a chassis, PDUs, a
  UPS and blanks.
- **Templates:** your own models and your site's library.
- **Add cable:** the cables you can draw.
- **Unracked:** devices that exist but are not in a rack.

**Middle:** the view itself.

**Right panel:** details of whatever is selected, a device, a rack or a
cable. This is where most editing happens.

**Bottom bar:** counts, the status legend, **Cabling: Network / Power**,
and the buttons Start over, History, Import, Export, Templates, Labels,
Reports and Print. The **Issues** list appears here when there is something
to check.

Your site may have hidden some of these buttons.

### The four views

| View | Shows | Use it for |
|---|---|---|
| **Floor** | Rooms as a grid of rack spaces | Laying out rooms and rows |
| **Racks** | Racks side by side with their devices | Placing and editing equipment |
| **Cables** | Tables of cables, addresses, VLANs and paths | Schedules and lookups |
| **Explorer** | One device and everything cabled to it, port by port | Detailed cabling work |

## 4. Saving your work

- **Autosave:** every change is kept in your browser straight away. Closing
  the tab or reloading does not lose it.
- **Save JSON** writes the layout to a file. In Chrome and Edge it asks once
  where to save and then writes to that same file each time; Shift+click
  picks a different file. Other browsers download the file each time.
- **On a server:** if your site stores layouts on a server, the button reads
  **Save** and sends the layout there. Shift+click still saves a file.
- A small badge at the top right of the view says whether you have unsaved
  changes.

Autosave lives in one browser on one computer. Save a file (or to the
server) to keep your work safely or share it.

If you open the page and see a banner about local changes, it means your
browser holds edits that are not in the published layout. You can save them
or discard them.

## 5. Rooms and the floor plan

Rooms are optional. With three racks you may never need one. Use them when
you want the layout to match the real floor, or to get cable length
estimates.

Switch to the **Floor** view.

### Making a room

- Choose **Add room**. You get a room 10 rack spaces wide and 4 rows deep.
- If you already have racks, choose **Lay these out in a room**: it makes a
  room and stands your racks along its first row.

### Sizing a room

A room is a grid. Each cell is one rack space.

- Set **Size** to the room's width in rack spaces and its depth in rows.
- The size is independent of how many racks you have. Any space without a
  rack is floor, so leave gaps for walkways and whole rows for aisles.
- A room cannot be made narrower than its outermost rack, and a row with
  racks in it cannot be removed.

### Placing racks

- **Drag** a rack to any free space. It snaps to the grid. The space under
  the pointer shows green when free and red when taken.
- **Add in place:** hover an empty space and click **+** to create a rack
  there.
- **Unplaced racks** sit in a strip above the rooms. Drag them into a room,
  or drag a rack back there to take it out.

### Rows and aisles

- Click **+** beside a row's name to insert an empty row after it.
- Click **×** to remove an empty row.
- Click **✎** to rename a row or mark it as a cold aisle, hot aisle or
  walkway, which tints it on the plan.

### Rack facing

A rack's **Front faces** setting (in its details) marks which edge of its
tile is the front.

### Opening racks from the floor

- Click a rack tile, or a row's name, to open it in the Racks view.
- To view particular racks together, tick the box in the corner of each
  tile (or Ctrl+click the tiles), then choose **Show N chosen racks**.
  Above the racks, **Change…** returns to adjust the set and **Show all
  racks** clears it.

## 6. Racks

### Adding and editing

- **Add rack** in the top bar adds a rack. In the Floor view, **+** on an
  empty space adds one there.
- Click a rack's **name** to select it. Its details appear on the right:

| Field | Meaning |
|---|---|
| Name | What the rack is called |
| Height | In U; 42 unless your site changed the default |
| Row | Which row of its room it stands in |
| Weight limit (kg) | Checked against the weight of its devices |
| Front faces | Which way it faces on the floor plan |
| Notes | Anything else |

Rack units are numbered with U1 at the bottom unless your site set
otherwise.

### Other rack actions

In a rack's details:

- **Duplicate rack** copies the rack with its devices at the same positions
  and the cables between them.
- **Labels** prints labels for its devices.
- **Save as SVG** saves a drawing of the rack.
- **Delete** removes the rack. Its devices are not deleted; they move to
  the Unracked list.

### What the rack header shows

Once you record them, the header totals the rack's power draw, heat and
weight.

### Front and rear

Most devices fill the rack's depth. If a device is half depth, a **Front /
Rear** switch appears in the top bar so you can see each side.

## 7. Devices

### Adding a device

In the Racks view, from the left panel:

- **Drag** an entry into a rack at the position you want. The target shows
  green where it fits and red where it does not.
- **Click** an entry to add it as an unracked device.

The generic devices are a 1U and 2U server, a 1U switch, a 24-port patch
panel, a 2U 4-node chassis, an 8-outlet PDU, a zero-U PDU, a 2U UPS, and 1U
and 2U blanks. Templates (section 11) give you your own models.

### Moving a device

- **Drag** it within a rack, to another rack, or onto the left panel to
  unrack it.
- **Arrow keys** move the selected device one U. Shift+Left and Shift+Right
  move it to the neighbouring rack.
- Or change **Rack** and **U** in its details.

### Resizing

Drag the bar along the bottom edge of a selected device, or type a
**Height**.

### Basic fields

Click a device to select it. The top of the details panel has:

| Field | Meaning |
|---|---|
| Name | Shown on the device in the rack |
| Kind | Server, switch, patch panel, and so on. Decides the colour |
| Role | A short description, such as "Database primary" |
| Status | In service, Planned, Spare, Degraded, Failed, To move, Retired |
| Alert | A short message shown on the device, with a severity |
| Rack, U, Height | Where it is and how tall |
| Depth | Full, or half depth at the front or rear |
| Mounting | In the rack, or zero-U on the left or right side |
| Notes | Free text |

Status is drawn as a small marker on the device, and an alert's text is
shown on it in colour. Use these for things like a failed disk or a pending
move.

### Zero-U devices

A vertical PDU on the side of a rack takes no rack units. Drag **Zero-U
PDU** onto a rack, or set **Mounting** on a racked device. It is drawn as a
strip beside the rack and can be cabled like any device. Move it with the
Rack and Mounting fields; it cannot be dragged.

### Copying and removing

- **Duplicate** makes a copy of the device.
- **Unrack** moves it to the Unracked list.
- **Delete** removes it and its cables.

## 8. Recording device details

Below the basic fields, the details panel has sections. Empty sections stay
collapsed to a single "Add…" line, so a device with only a name stays
simple. Fill in what is useful to you.

### Asset

Hostname, domain, manufacturer, model, serial number, asset tag, tracking
number, owner, purchase date, warranty end date, and tags.

### Hardware

- Motherboard
- CPUs: model, quantity, speed, cores
- Memory: type, quantity, size
- Storage: HDD, SSD, and NVMe in M.2, U.2 and U.3 form
- Controllers (RAID, HBA) and add-in cards (NICs, GPUs)
- Power supplies
- Firmware: BIOS, BMC and others
- Software installed
- Power draw (W) and weight (kg)

Each hardware line can be a summary, such as "8 × 32GB", or a single item
with its own serial number.

### Extra fields

Add any named field you need. Your site may offer some by default.

### Links

A device with an IP address on its IPMI port shows an **IPMI ↗** button that
opens that address in a new tab. Your site may add others, such as a
monitoring page. Add one-off links, such as a ticket, in the device's
**Links** section.

There is deliberately no field for passwords. Do not record them in notes.

## 9. Ports

Ports are optional too. You can cable two devices together before either
has a port defined, and fill the ports in later.

### Defining ports

In a device's **Ports** section, add ports in blocks. A block is a number of
ports of one kind, for example 24 × 10G RJ45.

- **Row by row:** add a block and set its count, speed, connector and role.
- **Shorthand:** type the whole device in one line:

```
48 x 10G SFP+, 4 x 100G QSFP28, 1 x 1G RJ45 (IPMI)
```

A role in brackets marks special ports: `(IPMI)`, `(mgmt)`. These are
coloured wherever ports are drawn, so you can find the IPMI port at a
glance.

### How servers gain ports

Switches and patch panels have a fixed set of ports that you define.

Servers and other devices can simply **gain ports as you cable them**: the
first cable to a server adds port 1, the next adds port 2, each taking the
speed and connector of the cable. This is the quickest way to record
servers.

### Per-port details

Open **Per-port details** to record, for each port: a name, role, IP
address, MAC address, VLAN, bond and transceiver.

### Transceivers

An SFP, SFP+, SFP28 or QSFP port can be marked as holding a transceiver,
such as an SFP+ to RJ45 module.

- The **Modules** line on a block sets every port of the block at once.
- The **Transceiver** column in Per-port details sets single ports.

A port with an RJ45 transceiver takes a copper cable without being flagged
as a mismatch. When you draw a copper cable to a switch that has only empty
cages left, a transceiver is fitted in the next free one and you are told.

### Designing the port layout

By default ports are drawn in a simple grid. To make the picture match the
real faceplate, choose **Design layout…** in the Ports section.

In the designer:

- **Drag a block** to where it sits on the device. Blocks snap to a grid,
  one port per cell. Arrow keys nudge the selected block.
- Select a block to set its **arrangement**, **numbering** (down the
  columns or across), **side** (front, rear or both) and a **label** such
  as "PCIe slot 2".
- **Arrangement** is how the block's ports sit together: a horizontal
  line, a vertical line, a square block (8 ports as 2 × 4, 24 as 4 × 6), or
  a set number of rows. A line or square stays one when you change the
  number of ports.
- **Add block** adds ports, arranged as chosen in the list beside it; **Split** divides a block in two; **Remove**
  deletes one. Ports that have a cable or recorded details cannot be
  removed.
- **Click a port** to name it or mark it as IPMI or management.
- **Tidy up** returns to automatic placement.

The layout is used everywhere ports are drawn: the picture in the details
panel, the Explorer, and the rack view at 140% zoom or more.

## 10. Cabling

There are three ways to cable. Use whichever suits the job.

### The quick way: click to click

1. In the left panel, under **Add cable**, pick the kind of cable, for
   example **10Gb RJ45**.
2. Click the device at one end.
3. Click the device at the other end. The cable is made.
4. Keep clicking pairs. The mode stays on.
5. Press **Esc** to stop (once to let go of a first click, again to leave
   the mode).

At each end the cable takes the first free port that matches its connector
and speed. A server with no free port gains one. A switch that is full, or
has no port of that kind, refuses with a reason.

IPMI and management ports are only used by a cable that matches them
exactly, so a 10Gb cable never lands on a 1Gb IPMI port.

### From a particular port

1. Select a device and open **Connections**.
2. Choose the port and **Connect to…**.
3. Click the other device, and pick its port in the dialog. You can set the
   label, type, colour and length there.

### In the Explorer

The Explorer is the best place for detailed cabling. Open it by
double-clicking a device, or choose **Explore cabling** in its Connections.

You see the device and every device cabled to it, each drawn with its
ports.

- **Add a cable:** drag from one free port to another.
- **Move a cable:** drag its end to another free port, on any device on
  screen. The target shows green when free.
- **Server ports:** drop a cable on **+ New port** to add a port.
- **Bring in another device:** use the search box at the top right, for
  example to move a cable to a switch that is not connected yet.
- **Highlight a path:** click a cabled port. Its cable, the whole run and
  every port it uses light up.
- **Arrange the screen:** drag a device by its title. The arrangement is
  saved in the layout, separately for each device you explore.
- **Dashed ports** are cabled to a device that is not on screen; click one
  to bring that device in.

### Cable details

Click a cable (or its dot in the Explorer) to edit it:

| Field | Meaning |
|---|---|
| Label | What is written on the cable |
| Label at each end | If the two ends are labelled differently |
| Type | Cat6a, DAC, OM4, and so on |
| Colour | A swatch, or any colour |
| Length | What you record |
| Notes | Free text |

A cable between racks that are placed in a room also shows an **estimated
length**, worked out from the positions of its two ends.

### Seeing cables in the rack view

**Show cables** in the top bar switches between:

- **All:** every cable is drawn.
- **Selected:** the cables of the selected or hovered device.
- **None:** no cables.

### Patch panels

A patch panel port takes two cables, one on the front and one on the rear.
Cable to it as to any device.

- Selecting any cable in a run highlights the **whole run**, end to end.
- A device's Connections show both the panel it plugs into and the far end
  of the run.
- In the Explorer a patch panel is a device in its own right, drawn with
  front and rear rows.

### Breakout cables

A breakout cable fans one port out to several, such as 100Gb to 4 × 25Gb.

1. Pick the breakout cable under **Add cable**.
2. Click the device with the 100Gb port. This is the trunk end.
3. Click a device for each leg.
4. Press Esc to stop early. Pick the breakout cable and click the trunk
   device again later to add the remaining legs.

All legs share the trunk port. Moving the trunk moves every leg.

### Connector mismatches

You can cable an RJ45 port to an SFP+ port; the program allows it but flags
it as a mismatch, in the cable's details and under Issues. If the real
answer is a transceiver, the cable's details offer **Fit a transceiver** as
a one-click fix.

### The cable schedule

The **Cables** view lists every cable. Click a column heading to sort, type
in the search box to filter, and use **Export CSV** or **Print labels**.

## 11. Templates

A template is a model of device: its kind, height, make and model, hardware
and ports. Use templates when you have several of the same thing.

### Using a template

Templates are listed in the left panel. Drag one into a rack to create a
device of that model. Templates from your site's library are marked
*library*.

### Making a template from a device

1. Set up one device the way you want it.
2. Choose **Save as template** in its details.

The template keeps the kind, height, manufacturer, model, hardware and
ports. Things that belong to one unit, such as its name, serial, addresses,
status and notes, are left out.

### A template is the default layout for its model

Give a device the same manufacturer and model as a template, and it takes
the template's ports and layout. If the device already has ports you are
asked first.

### One-off differences

A device made from a template is a full copy, so you can change it. A block
of ports added to one device, such as an add-on network card, is that
device's own and is drawn with a dashed edge.

### Changing a template later

Choose **Edit** on a template, change it, then **Apply to devices…**. Tick
the devices to update. Each keeps its name, serial, addresses, cables and
its own added blocks.

## 12. The template designer

The template designer is a separate page, `template.html`, for building a
library of templates without making devices first. Open it with
**Templates** at the bottom right of the layout page.

### Building a template

1. In the left panel, start a new template from the nearest kind: server,
   switch, patch panel, chassis, PDU or UPS.
2. In the right panel, set its name, manufacturer, model and height.
3. Fill in hardware if you want it recorded on every device of this model.
4. Add its ports, row by row or as shorthand.
5. Choose **Design layout…** to place the ports as they sit on the real
   faceplate. The middle of the page shows the result.

Network ports added on this page start on the **rear** of the device, where
they are on most equipment; change a block's **Side** for front-facing
ports. Power ports and patch panels are not affected.

A template has no individual ports to click, so to mark an IPMI port make
it a block of its own with the IPMI role. On a switch, type it in the
shorthand:

```
48 x 10G SFP+, 6 x 100G QSFP28, 1 x 1G RJ45 (IPMI)
```

### Managing templates

- **Duplicate** copies a template, a quick start for a similar model.
- **Delete** removes one.
- Undo and Redo work as on the layout page.
- Unsaved work is kept in the browser across a reload.

### Saving and opening

- **Save JSON** downloads `templates.json`. Give it to whoever runs the
  site to place beside the page; every layout then offers these templates.
  If your site keeps templates on a server, the button saves there.
- **Open JSON**, or dropping a file, reads a templates file. It can also
  take the templates out of a layout file. If templates are already on
  screen, the file's templates are added to them.

**Rack Layout** at the bottom right returns to the layout page.

### How the library reaches a layout

A library template is copied into a layout the first time you use it there.
From then on the layout has its own copy. Changing the library later does
not change layouts that already copied a template; update those with
**Apply to devices…** inside the layout.

## 13. Chassis and nodes

A multi-node chassis, such as a 2U box holding four servers, is a device
with **bays**. Each node is a full device with its own hardware, ports and
cables.

- Drag **2U 4-node chassis** into a rack, or set **Node bays** (rows and
  columns) on any device.
- Choose **Add node** to fill a bay.
- Nodes are drawn inside the chassis and move with it.
- Select, cable, explore and search nodes like any device. Exploring the
  chassis shows its nodes and all their cabling.
- Deleting a chassis leaves its nodes as unracked devices.

## 14. Power

Power is a second layer over the same racks. Switch with **Cabling: Network
/ Power** at the bottom right. On the Power layer the Racks view, Cables
view and Explorer show power inlets, outlets and power cables only.

### Recording power

1. Drag an **8-outlet PDU**, **Zero-U PDU** or **2U UPS** into a rack.
2. Switch to the Power layer.
3. Pick **Power cable** under Add cable.
4. Click a device, then the PDU. Devices gain inlets as you cable them.

Click the device first and the source second. For a PDU fed by a UPS or by
another PDU, click the downstream one first.

### Loads and capacity

- Record a device's **Power draw (W)**.
- Record a PDU's or UPS's **Capacity (W)** and its **Feed**, such as A or B.

The rack header then totals the draw, each PDU shows what it carries, and a
PDU cabled to a UPS passes its load upstream.

Under Issues you are warned about an overloaded PDU or UPS, and about a
device with all its supplies on one feed.

Heat is shown as BTU/h, worked out from the recorded power draw.

## 15. Addresses, VLANs and bonds

The program is a physical record, but it stores addresses when you provide
them. Record them in a device's **Per-port details**.

The **Cables** view has four tabs:

| Tab | Shows |
|---|---|
| **Cables** | The cable schedule |
| **Addresses** | Every IP recorded on a port, grouped by network |
| **VLANs** | Each VLAN in use and the ports on it |
| **Path** | The cables joining two devices you pick |

### Addresses

- **Add network** names a range, such as `10.0.20.0/24`, with an optional
  VLAN and notes. A named network shows how many addresses are used and the
  next free one.
- An address written with a prefix, such as `10.0.0.3/24`, groups itself by
  subnet.
- Only IPv4 is grouped and counted.
- The same address or serial number recorded twice is listed under Issues.

### VLANs

A port's VLAN can be one number, or a list for a trunk such as `10,20-25`.
Two ports cabled together with no VLAN in common are listed under Issues.

### Path

Pick two devices to see the cables that join them by the shortest route,
straight through any patch panels. It is a cabling path; it does not
consider VLANs.

### Bonds

For link aggregation, give the bonded ports the same name, such as `bond0`,
in the **Bond** column. A bond that mixes port speeds is listed under
Issues.

## 16. Finding things

### Search

Press **/** and type. Search matches anything recorded: name, hostname,
serial, IP address, model, tag, status, kind, rack. Devices that do not
match are dimmed, and Enter jumps to the first match.

### Filters

The **⏷** button beside the search box builds a filter. Filters are plain
text, so you can type them too:

| Filter | Finds |
|---|---|
| `kind:switch` | Devices of a kind |
| `status:failed` | Devices with a status |
| `rack:R1` | Devices in a rack |
| `owner:"ops team"` | Devices by owner |
| `tag:prod` | Devices with a tag |
| `warranty:expired` | Warranty has ended |
| `warranty:90` | Warranty ends within 90 days |
| `no:serial` | Devices missing a detail |
| `has:alert` | Devices with an alert |
| `has:move` | Devices with a move planned |
| `has:transceiver` | Devices with a transceiver fitted |

Combine filters and words with spaces.

## 17. Working with several devices

### Selecting

- **Ctrl+click** adds or removes one device.
- **Shift+click** selects everything from the last device selected to the
  one clicked, in the same rack.
- **Select all N matches** under the search box selects the search results.
- Select a rack and press **Ctrl+A** for everything in it.

### Acting on the selection

- **Drag** any one of them and they all move together, keeping their
  spacing. The drop is refused unless every one fits.
- The details panel sets **status, kind, owner, tags and warranty date** on
  all of them, and offers Copy, Cut, Print labels, Unrack and Delete.

### Copy, cut and paste

- **Ctrl+C** copies the selected devices and the cables between them.
  **Ctrl+V** pastes them beside the originals, or into the rack you select
  first. Serials, asset tags, hostnames, addresses and status are not
  copied.
- **Ctrl+X** marks the devices to move (they fade). Select a rack and press
  **Ctrl+V** to move them there with every detail and cable. Nothing moves
  if they do not all fit.

The copy survives a reload and can be pasted into another layout opened on
the same site.

## 18. Planning changes

### New equipment

Give a device the status **Planned**. It is drawn as a dashed outline.
**Mark as installed** in its details makes it real.

### Moving existing equipment

To record where a device is going without moving it yet:

- Choose **Plan a move…** in its details and pick the rack and U, or
- Hold **Alt** while dragging it.

The device stays where it is and shows `→ rack U` beside its name. A dashed
outline marks the destination. When the space is free, **Carry out move**
puts it there. **Cancel plan** drops the plan.

You can plan a move into a space that is still occupied, to draft a
shuffle; it is listed under Issues until the space is freed or its occupant
has a move planned too.

### Seeing today's state

**Hide planned** at the bottom right hides planned devices and planned
moves, showing the layout as it stands.

## 19. History and restoring

**History** at the bottom right lists what changed, save by save: devices
added, removed, moved and edited, cables, racks.

- Each save adds one entry. Unsaved changes are listed at the top.
- Changes you undo before saving leave no entry.
- Click a line to go to that device, rack or cable.
- A device's details show the entries that mention it.
- **Your name** in the dialog is recorded with your saves. It is typed, not
  verified, unless your site's server fills it in.

### Restoring

Each of the newest saves has **Restore to before this save**. It undoes
that save, every later one, and any unsaved changes.

- Nothing is written until you save.
- Undo reverses the restore.
- The restore is recorded as a new entry, so history is never rewritten.

## 20. Import and export

### Import

**Import** at the bottom right takes one file (or several lshw reports),
chosen or dropped on the dialog. What happens depends on the file, and every import shows a summary
before anything changes. One undo reverses a whole import.

| File | Effect |
|---|---|
| Devices CSV | Adds devices, or updates those with the same serial or name |
| Cables CSV | Adds, updates or moves cables |
| lshw reports (JSON) | Fills in the hardware of the devices they are named after; several at once |
| Templates JSON | Adds its templates to this layout |
| Layout JSON | Replaces the layout on screen |

Dropping a file anywhere on the page does the same.

### Importing devices from a spreadsheet

Save the spreadsheet as CSV with a heading row. Only `Name` or `Serial` is
required.

- A row **updates** the device with the same serial, else the only device
  with that name; otherwise it **adds** one.
- **Empty cells change nothing**, so a partial sheet is safe.
- A rack that does not exist is created. With a rack but no U, a new device
  goes in the first space it fits.
- A device that does not fit where the row says is still imported, and
  listed with the reason.

Columns it understands:

| Columns | Set |
|---|---|
| `Name`, `Kind`, `Role`, `Status`, `Alert`, `Tags`, `Notes` | Basic fields |
| `Rack`, `U`, `Height (U)`, `Depth` | Position |
| `Hostname`, `Domain`, `Manufacturer`, `Model`, `Serial`, `Asset tag`, `Tracking number`, `Owner`, purchase and warranty dates | Asset fields |
| `IP`, `MAC`, `VLAN` | The first ordinary port, added if there is none |
| `IPMI IP`, `IPMI MAC` | The IPMI port, added if missing |
| `Ports` | Shorthand such as `2 x 10G RJ45, 1 x 1G RJ45 (IPMI)`, for a device with no ports |
| `CPU`, `CPUs`, `Cores`, `GHz` | The CPU line (`Cores` is per CPU) |
| `RAM`, `Storage` | Such as `8 x 32GB DDR4` and `2 x 960GB SSD, 4 x 8TB HDD` |
| `Motherboard`, `BIOS`, `Software`, `Power draw (W)`, `Weight (kg)` | Those fields |

Any other column is kept as an extra field named after its heading.

The easiest way to get the format right is to export devices first and edit
that file.

### Importing hardware from lshw

On Ubuntu and other Linux servers, `lshw` reports what the machine is made
of. Save one report per server, named after the device's **name** or
**hostname** in the layout:

```bash
sudo lshw -json > "$(hostname).json"
```

Choose the files in **Import**, or drop them on the page; several reports
can go in together. A summary lists each device and what was read, and each
report that matched no device, before anything changes.

| Read from the report | Recorded as |
|---|---|
| System vendor, product, serial | Serial; manufacturer and model only where none is recorded; hostname if empty |
| Motherboard and BIOS | Motherboard model and serial; a `BIOS` firmware line |
| Processors | CPUs: model, quantity, cores each (GHz only when the name states it) |
| Memory modules | Memory: type, quantity, GB each, MHz |
| Disks | Storage: quantity, size, model (serial for a single drive); a RAID card's volume is one line named "RAID volume on …" |
| RAID and SAS controllers, GPUs, power supplies | Controllers, add-in cards, PSUs (with watts) |
| Physical network interfaces | Ports, with MAC, IP address and the interface name (`eno1`) |

- **Matching:** the file name without its extension (`web-01.json`,
  `web-01.example.net.json`, `lshw-web-01.txt`) is compared with each
  device's name, hostname and full host name, ignoring case; a device
  named `web-01 (apt)` is also found as `web-01`. If none matches, the host
  name inside the report is tried. A name two devices share is skipped and
  both are named in the summary.
- **Nothing else changes:** position, cables, notes, status, tags and the
  IPMI port are left alone, and a part the report does not mention keeps
  what was recorded. CPUs, memory, storage, controllers and PSUs are
  replaced as whole lists when the report has them.
- **Make and model:** what you typed stays, since a model also ties the
  device to its template; the report only fills them in when empty.
- **Ports:** an interface goes to the port that already records its MAC,
  interface name or IP address. The rest go card by card: a two-port card
  takes a block of two ports of its kind, and where one port of the block
  is cabled, the interface that has a link is given that port. A 100G card
  linked at 40G reports 40G; it still takes the 100G block you defined. A
  port is added only when nothing suits. Existing ports are never removed
  or changed in kind.
- **CPU speed:** the report holds the speed at that moment and the turbo
  limit, not the rated speed, so GHz is recorded only when the CPU's name
  states it; a speed typed for the same CPU is kept.
- **RAID:** drives behind a RAID controller are not in the report, only
  the volumes it presents.
- **What lshw cannot tell:** the BMC's address, whether an NVMe drive is
  M.2, U.2 or U.3 (the type recorded before is kept, else it is left
  empty), and often whether a SATA drive is an SSD (guessed from the model,
  else left empty). Onboard SATA controllers and built-in graphics are left
  out. Unfilled
  vendor text such as "To Be Filled By O.E.M." is ignored.
- Run `lshw` with `sudo`; without it serials and memory modules are missing.

The same conversion runs without a browser:

```bash
node tools/lshw-import.mjs site.json reports/*.json -o site.new.json
```

### Importing cables from a spreadsheet

A CSV with `From` and `To` columns is read as a cable list.

- `From` and `To` name devices already in the layout.
- `From port` and `To port` name ports on them. Write `12 (rear)` for the
  rear of a patch-panel port. An empty port means no specific port.
- `Label`, `Label at from`, `Label at to`, `Type`, `Colour`, `Length` and
  `Notes` are read when present.
- `Breakout` such as `Leg 2 of 4` makes a leg of a breakout cable.

What each row does:

- A row whose two ends match a cable already there **updates** it.
- A row whose label matches exactly one existing cable but names other
  ports **moves** that cable.
- Any other row **adds** a cable.

A cable import never creates devices or ports. Rows naming an unknown
device or port, or a port that is already in use, are skipped and listed.

### Export

**Export** at the bottom right saves a CSV file. Pick what to export, tick
the fields you want, and download.

| Export | One row per |
|---|---|
| Devices | Device, with position, identity, hardware, ports and addresses |
| Cables | Cable, with both ends, label, type, colour and length |
| Addresses | Port that records an IP address |
| Rack capacity | Rack, with space, power, heat and weight |
| Power sources | PDU and UPS, with load and headroom |

Your ticks are remembered. The Export buttons in the Cables view and in
Reports open the same picker.

Devices and cables exports can be edited and imported back.

## 21. Labels, reports and printing

### Device labels

Print device labels from:

- **Labels** at the bottom right, for the devices shown or matching the
  search.
- **Labels** in a rack's details, for that rack.
- **Label** on a device.
- **Print labels** on a multi-selection.

In the dialog, tick what each label shows: name, hostname, rack and
position, IP address, IPMI address, serial number, asset tag, tracking
number, make and model, MAC addresses, role, owner. A field a device does
not record is left off its label.

### Cable labels

**Print labels** in the Cables view prints two labels for each cable
listed, one per end.

### Printing on a label printer

Labels are laid out for a label printer: one label per page, the page
exactly the label's size. Sizes offered are 2.25 × 1.25 in, 3 × 1 in,
38 × 13 mm, 50 × 25 mm and 70 × 36 mm, plus any your site added. The type
shrinks so every line fits.

In the browser's print window choose the label printer, the matching paper
size, no margins, and 100% scale.

### Reports

**Reports** at the bottom right shows two tables:

- **Racks:** units used and free, the largest free gap, device count, power
  draw against PDU capacity, heat, and weight against the limit.
- **Power sources:** each PDU and UPS with outlets used, load, capacity and
  headroom.

80% or more is marked amber, and over 100% red. Figures count only what is
recorded; a dash means not recorded. Each table exports to CSV, and
**Print** prints the report.

### Printing a view

**Print** at the bottom right prints the current view without the controls,
or saves it as a PDF. Each rack is scaled to fit a sheet.

## 22. Issues

The **Issues** list at the bottom appears when something looks wrong. Each
entry links to the device, cable or rack. Nothing in the list stops you
working.

It reports:

- Devices that overlap or sit outside their rack
- Connector mismatches
- Duplicate serial numbers and IP addresses
- A rack over its weight limit
- An overloaded PDU or UPS, and devices with all supplies on one feed
- VLAN mismatches across a cable, and bonds that mix speeds
- Warranties that have ended or end soon
- Planned moves into a space that is still occupied

## 23. Keyboard shortcuts

| Keys | Action |
|---|---|
| `/` | Search |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z | Redo |
| Arrow Up / Down | Move the selected device one U |
| Shift+Left / Right | Move it to the neighbouring rack |
| Delete | Delete the selection |
| Ctrl+click | Add a device to the selection |
| Shift+click | Select a range in a rack |
| Ctrl+A | Select everything in the selected rack |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste |
| Alt+drag | Plan a move |
| Double-click a device | Open it in the Explorer |
| Esc | Stop drawing cables, or cancel a drag |

On a Mac, use Cmd in place of Ctrl.

## 24. A worked example

This builds a small rack from nothing: two switches, four servers, cabled,
with a model template.

**1. Start.** Open the page and choose **Create a rack**. Click the rack's
name and call it `R1`.

**2. Add the data switch.** Drag **1U switch** to U42. In its details, name
it `sw-data-01`. In **Ports**, type:

```
24 x 10G RJ45, 4 x 10G SFP+, 1 x 1G RJ45 (mgmt)
```

**3. Add the management switch.** Drag another **1U switch** to U41, name
it `sw-mgmt-01`, and give it `24 x 1G RJ45`.

**4. Add one server and make it a model.** Drag **2U server** to U20. Name
it `web-01`. Set its manufacturer and model. In **Ports**, type:

```
2 x 10G RJ45, 1 x 1G RJ45 (IPMI)
```

Choose **Design layout…**, drag the IPMI block away from the data ports to
match the back of the server, and close the designer. Then choose **Save as
template**.

**5. Add three more.** Drag the new template from the left panel into the
rack three times. Rename them `web-02` to `web-04`.

**6. Cable the data network.** Under **Add cable**, pick **10Gb RJ45**.
Click `web-01`, then `sw-data-01`. Repeat for the other three servers.
Press Esc.

**7. Cable management.** Pick **1Gb RJ45**. Click `web-01`, then
`sw-mgmt-01`. Because the cable matches the IPMI port exactly, it lands
there. Repeat for the others, and cable `sw-data-01` to `sw-mgmt-01` for
the switch's own management port. Press Esc.

**8. Check the result.** Double-click `sw-data-01` to open the Explorer and
see each server on its port. Drag a cable end to another port if one is on
the wrong port.

**9. Record addresses.** Select `web-01`, open **Per-port details**, and
give the IPMI port its IP address. An **IPMI ↗** link appears on the
device.

**10. Save.** Choose **Save JSON**.

From here, add a room in the Floor view when you have more racks, record
hardware and serials as you have time, and use **Export** and **Import** to
fill in details from a spreadsheet.
