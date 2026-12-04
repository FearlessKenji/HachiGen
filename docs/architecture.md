# HachiGen architecture

HachiGen has three trust boundaries:

1. `main.js` is the Electron main process. It owns windows, dialogs, the clipboard, external links, update installation, menu actions, and IPC registration.
2. `preload.js` exposes the narrow `window.hachiGen` API. The renderer cannot access Node.js, the filesystem, or child processes directly.
3. `src/manager.js` coordinates bot operations. It validates every renderer request, resolves the selected local or remote installation, and calls focused backend modules.

## Electron main process

- `main.js` creates the sandboxed renderer window, denies web permissions, validates external URLs, and handles self-update staging.
- `preload.js` maps explicit UI methods to explicit IPC channels.
- `src/hachigenLogger.js` writes redacted diagnostic logs and crash records.
- `src/shell.js` is the only command runner. It resolves allow-listed executables and passes arguments without a free-form shell.

## Backend modules

- `src/manager.js` remains the application coordinator for Fleet, native Hachi, updates, PM2, database protection, and high-level workflows.
- `src/filesystem.js` provides atomic JSON writes and path/file primitives.
- `src/remote.js` owns SSH settings, key validation, POSIX quoting, and remote-log sanitization.
- `src/runtime-archive.js` owns archive parsing, project collection, payload validation, and manifest checks.
- `src/operation-lock.js` serializes asynchronous mutations while permitting nested workflows.
- `src/contracts.js` defines and validates backup, update, Fleet, and renderer event contracts.
- `src/script-assets.js` loads standalone local/remote Node scripts from `src/scripts/`.
- `src/scripts/*.js` contains executable scripts moved out of coordinator template strings.
- `src/configuration.js` owns `.env`, JSON, and nested configuration parsing.
- `src/botRegistry.js` validates bot definitions and approved Fleet capabilities.
- `database-worker.js` and `sqlite-viewer-worker.js` run SQLite work outside Electron's bundled archive.

## Renderer modules

The renderer is intentionally bundle-free. `index.html` loads scripts in dependency order:

1. `renderer/icons.js` defines shared SVG paths and action/view mappings.
2. `renderer/ui-helpers.js` provides DOM lookup, formatting, status, and icon helpers.
3. `renderer/modal-ui.js` provides shared modal construction and confirmation promises.
4. `renderer/database-actions.js`, `renderer/testing-actions.js`, `renderer/diagnostics-actions.js`, and `renderer/updates-actions.js` own those action domains.
5. `renderer/app.js` owns application state, rendering, remaining event routing, and API calls.

New renderer modules must load before `app.js` and should expose one small frozen namespace. Avoid adding inline scripts because the Content Security Policy only permits local script files.

## Safety rules

- Renderer requests remain explicit IPC operations; do not add a generic filesystem or command-execution bridge.
- Mutations resolve their target again in the backend instead of trusting renderer labels or paths.
- External bot actions require the approved capability snapshot and matching definition fingerprint.
- Database replacement requires a verified PM2 stop and a recovery point.
- Runtime archive and update failures should roll back the files or commit already changed.
- Secrets do not cross into renderer state. Copy actions decrypt only inside the main process.
- Asynchronous mutating manager methods must remain listed in `src/operation-lock.js`.
- Released Windows binaries may use optional Authenticode signing. Unsigned builds must still publish GitHub build provenance and SHA-256 checksums.

## Verification

```console
npm run check
npm run lint
npm run smoke
```

Release and pull-request CI also build the Windows application and execute its packaged renderer smoke checks.
