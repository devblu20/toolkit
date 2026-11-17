# New tool template

During the front-end phase, add one JSON manifest to `apps/web/sample-data/manifests/`. Its slug creates a server-rendered tool page and its metadata supplies the directory card. Use `packages/shared/manifest.schema.json` as the field contract.

When the Python API is built, a tool folder will contain `manifest.yaml`, `handler.py`, optional `ui/`, `seo.md`, and tests. The handler contract will be `run(inputs, options, ctx) -> Result`. Keep billing, storage keys, and direct model calls out of handlers.

The PDF family is an exception in presentation only: seven job manifests share one PDF workbench and one switcher. Each job has its own URL.
