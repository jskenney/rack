# Rack

A static web app for drawing and maintaining datacenter rack layouts. No build
step and no server-side code: copy this directory to any web server.

See [DESIGN.md](DESIGN.md) for the full design and build order.

## Using it

- Open the page and choose **Open JSON**, drop a layout file anywhere on the
  page, or choose **Load the example**.
- To make a layout load automatically, place it next to `index.html` as
  `site.json`.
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

Stage 1 of the build order: loading and a read-only rack view. Editing, drag
and drop, and cabling follow.
