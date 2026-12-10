# Rack

A static web app for drawing and maintaining datacenter rack layouts. No build
step and no server-side code: copy this directory to any web server.

See [DESIGN.md](DESIGN.md) for the full design and build order.

## Using it

- Open the page and choose **Create a rack**, **Open JSON**, or **Load the
  example**. Dropping a layout file anywhere on the page also opens it.
- Drag devices from the left panel into a rack, between racks, or back to the
  unracked list. Click a device or a rack name to edit it.
- Arrow keys move the selected device one U; Shift + Left/Right moves it to
  the neighbouring rack. Ctrl+Z undoes, Ctrl+Shift+Z redoes.
- Changes are kept in your browser automatically. **Download JSON** saves the
  layout as a file.
- To publish a layout, place the downloaded file next to `index.html` as
  `site.json`; it then loads for everyone who opens the page.
- To change defaults (title, rack height, colours, vocabulary), place a
  `config.json` next to `index.html`.

Neither file is part of this repository. Examples to copy from are in
[`examples/`](examples/):

| File | What it is |
|------|------------|
| `site.example.json` | A three-rack sample layout |
| `site.minimal.example.json` | The least a layout can contain |
| `config.example.json` | Every config key with its default value |

## Running locally

Browsers will not load the app from a `file://` URL. Serve the directory:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`. Tests run in the browser at
`http://localhost:8000/tests/`.

## Status

Stages 1 and 2 of the build order: loading, rack view, editing racks and
devices, drag and drop, undo, autosave and download. Hardware detail editing,
templates, and cabling follow.
