# HachiGen

HachiGen is the desktop manager for [Hachi](https://github.com/FearlessKenji/Hachi). It installs, configures, validates, updates, starts, stops, and inspects a selected Hachi bot folder.

HachiGen is split from the Hachi bot repository so manager updates can ship independently from bot releases.

## Install

Download the latest installer from [HachiGen Releases](https://github.com/FearlessKenji/HachiGen/releases):

```text
HachiGen-Setup-X.X.X.exe
```

It is a standard Windows install wizard. It installs per user by default under AppData, lets you choose another install folder, and offers the desktop shortcut option.

The installer creates an app folder that includes `HachiGen.exe` and `Uninstall HachiGen.exe`.
Generated installers are not committed to the repository. Run the release build described below to create one locally.

## What It Manages

- Multiple local or SSH servers and bot deployments through the Fleet workspace
- Native Hachi deployments plus validated external bot definitions for optional bots
- Bot-owned Discord credentials with no secondary HachiGen vault; external credential writes require an explicitly reviewed encrypted-storage adapter
- Scoped PM2 runtime controls, Git updates, Discord command deployment, health checks, and redacted logs
- Fleet-wide database security audits, encrypted backups/restores, retention, and adapter-driven encryption with rollback
- Local and remote Hachi install paths
- `.env` and `config/config.json` setup
- Encrypted secret and database key preparation
- Hachi Git updates and recoverable update stashes
- Slash-command deployment
- PM2 start, stop, restart, status, and logs
- Database backups, restore, schema review, sanitation, migration, and encryption lifecycle
- HachiGen self-updates from `hachigen-vX.X.X` releases

Hachi remains the only bot type bundled with HachiGen. See [Bot profiles](docs/bot-definitions.md) to add another optional bot.

External deployments are linked to their repositories by the definition's expected Git URL, branch, ecosystem file, paths, and command adapters. HachiGen verifies that identity before registering a deployment and runs only capabilities approved when the definition was installed.

The application and module boundaries are documented in [Architecture](docs/architecture.md).

## Development

HachiGen expects a sibling Hachi checkout during local development:

```text
GitHub/
  Hachi/
  HachiGen/
```

For development, use npm 10.9.2 with Node.js 22.x (22.13.0 or later in that series) or Node.js 24 or newer.

Run from this repository:

```console
npm ci
npm run check
npm run lint
npm run smoke
npm start
```

Build the Windows release artifacts:

```console
npm run dist
```

The release build creates:

- `HachiGen-Setup-X.X.X.exe` in the repository root for the assisted Windows installer.
- `dist/HachiGen.exe` for the portable executable and HachiGen self-updates.
- `dist/HachiGen-Setup-X.X.X.exe` as Electron Builder's installer output copy.
- `dist/SHA256SUMS.txt` in GitHub releases so downloads can be checked against published SHA-256 hashes.

For one-off builds, use `npm run dist:installer` or `npm run dist:portable`.

Windows Authenticode signing is optional. If a certificate is available later, configure `HACHIGEN_WIN_CSC_LINK` and `HACHIGEN_WIN_CSC_KEY_PASSWORD`; they are passed to electron-builder as `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD`. Unsigned releases remain supported and include GitHub build-provenance attestations plus published SHA-256 checksums.

## Release Track

HachiGen releases use `hachigen-vX.X.X` tags from this repository's `package.json`. Hachi bot releases use `hachi-vX.X.X` tags in the Hachi repository.

Release history is in [CHANGELOG.md](CHANGELOG.md). User-facing notes are in [docs/patch-notes.md](docs/patch-notes.md).
