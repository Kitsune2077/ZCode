# ZCode

<div align="center">
  <img src="public/logo/icons/1024x1024.png" alt="ZCode" width="128" height="128" />
</div>
<p align="center">
  <a href="https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=47ag983c-8fcb-4d6d-814b-5395193a712c&amp;qr_code=true">Feishu community</a> ·
  <a href="https://discord.gg/z9aBcQXZQ3">Discord</a>
</p>
<p align="center">
  <a href="README.md">简体中文</a> | English
</p>

ZCode is an AI coding workspace with desktop, browser, and terminal interfaces. This repository contains the clients, backend services, shared UI, and Agent CLI and runtime source code.

## Updates

- **2026-12-07**: Updated to ZCode v4.2.0.
- 2026-12-07: Updated to ZCode v4.1.2.
- 2026-11-23: Updated to ZCode v4.0.0.
- 2026-11-12: Updated to ZCode v3.18.2.
- 2026-11-12: Updated to ZCode v3.18.1.
- 2026-11-11: Updated to ZCode v3.18.0.
- 2026-11-03: Updated to ZCode v3.17.2.
- 2026-10-30: Updated to ZCode v3.17.1.
- 2026-10-29: Updated to ZCode v3.17.0.
- 2026-10-19: Updated to ZCode v3.16.2.
- 2026-10-16: Updated to ZCode v3.16.1.
- 2026-10-16: Updated to ZCode v3.15.4.
- 2026-10-10: Updated to ZCode v3.15.1.
- 2026-9-23: Updated to ZCode v3.14.3.

## Changes from the upstream repository

This repository is forked from the official ZCode and tracks the upstream version baseline (currently v3.17.1). On top of it, the following changes are layered (everything else tracks upstream). For the merge playbook and the full customization inventory, see [docs/fork-maintenance.md](docs/fork-maintenance.md).

### NewAPI integration

- **Automatic provider provisioning**: paste a NewAPI access token on the login screen and ZCode fetches or creates the `sk-` API key, imports the model list, and lands a personal provider. See [packages/services/docs/newapi-provider-provisioning.md](packages/services/docs/newapi-provider-provisioning.md).
- **Browser sign-in (session takeover)**: sign in to NewAPI inside an in-app popup (any login method the deployment offers), and ZCode exchanges the session cookie for an access token - no manual key copying. See [packages/services/docs/newapi-browser-login.md](packages/services/docs/newapi-browser-login.md).
- **Account and usage**: the sidebar footer shows the NewAPI account identity; Settings → Usage gains a NewAPI tab. See [packages/services/docs/newapi-account-usage.md](packages/services/docs/newapi-account-usage.md).
- **Connection semantics**: at most one NewAPI connection is kept; re-login, domain changes, or account switches replace the previous provider instead of piling up `NewAPI 2` / `NewAPI 3`.
- **Adaptive login form**: platforms with browser sign-in (desktop) make account login the primary path and fold the manual access token into an advanced section; platforms without it (Web) use the manual token as the primary path.
- **Non-Zhipu UI fixes**: self-hosted NewAPI / custom-provider users are no longer bounced back to the login screen, and inapplicable Coding Plan upgrade entries are hidden.

### Desktop and distribution

- **Portable data dir next to the app**: the Windows portable ZIP keeps application data in a `.zcode` directory beside the executable by default; creating a `data` directory beside the executable moves everything into `data/.zcode` (back up just `data`). The NSIS installer keeps using the user home. Rules and acceptance scenarios: [packages/desktop/docs/portable-data-dir.md](packages/desktop/docs/portable-data-dir.md).
- **Custom update source**: Settings → General accepts a GitHub / Gitea repository; auto-update then consumes that repo's Releases (`latest.yml` / `beta.yml` plus installer assets). Release notes fall back from the update manifest → the release body → the official manifest's notes for the same version, so fork builds aligned with the upstream version number automatically surface the official changelog. See [packages/desktop/docs/auto-update.md](packages/desktop/docs/auto-update.md).
- **Auto-update switches**: the auto updater can be disabled explicitly, and doing so also skips the online forced-upgrade gate - suitable for self-hosted and private builds; the Windows portable build disables in-app updates by default.
- **PowerShell 7 integrated terminal**: Windows auto-detects pwsh (`%ProgramFiles%\PowerShell\7` or PATH); once selected, Bash-tool commands run through `pwsh -NoLogo -NoProfile -NonInteractive -Command`.
- **Lark CLI plugin bundled by default**: ships platform binaries so users need no extra Node.js install.
- **Local ZIP skill import**: Settings → Skills imports a local `.zip` skill pack into the user-level `~/.zcode/skills`; same-name skills are skipped, never overwritten.
- **GitHub Actions builds**: desktop installers are built on a CI matrix and published to Releases. See [packages/desktop/docs/ci-desktop-installers.md](packages/desktop/docs/ci-desktop-installers.md); the unit-test pipeline lives in [`.github/workflows/unit-tests.yml`](.github/workflows/unit-tests.yml).
- **Web Docker image**: a single container hosts the Web frontend and the agent backend. See [docker/web/README.md](docker/web/README.md).

### Sessions and external agent import

- **External agent session import**: Settings → Migration imports native sessions from OpenCode and DeepSeek Harness, and merges installed-ZCode desktop conversations natively (read-only source, per-session transactions). See [specs/opencode-session-import.md](specs/opencode-session-import.md) and related specs.

### Fixes and tooling

- **Composer generation-speed indicator**: the chat input toolbar keeps a persistent "how fast is the model right now" generation-speed metric (cumulative usage stays on the Usage page), reading the agent SQLite aggregates over the protocol. See [packages/ui/docs/usage-status-bar.md](packages/ui/docs/usage-status-bar.md). The portable build also keeps the usage database beside the app.
- **NewAPI connection snapshot stability**: fixed the sidebar username and "NewAPI" flickering and the usage page failing to load (unchanged credentials no longer produce a new connection object that retriggers account reads), regardless of IPv4 / intranet addresses. See [packages/services/docs/newapi-account-usage.md](packages/services/docs/newapi-account-usage.md).
- Windows dev-chain fixes: `pnpm dev:desktop` is robust against PATH env-key casing and pnpm install layouts across terminals.
- Windows compatibility fixes for the tsup `--onSuccess` hook and the zcode-agent tsx entrypoint.

### Fork maintenance

- Upstream sync: a weekly workflow merge-tests upstream (clean → PR, conflicts → issue + run summary); the `upstream-mirror` branch diffs the full customization set at any time; the Gitea mirror fast-forwards from GitHub main on Mon/Wed/Fri 12:30. See [docs/fork-maintenance.md](docs/fork-maintenance.md).


## Setup

Install Git, Node.js **24.14.0**, and pnpm **10.33.2**. [mise.toml](mise.toml) is the source of truth for tool versions. Run all development and packaging commands below from the repository root.

```bash
pnpm bootstrap
```

`pnpm bootstrap` installs workspace dependencies, prepares local desktop runtime assets, and runs `build:bootstrap`.

The Agent CLI and runtime source code lives in [apps/zcode-cli/](apps/zcode-cli/) as a regular directory included when you clone this repository. No separate checkout or Git submodule initialization is required.

Additional setup and build commands:

| Command                        | Purpose                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                 | Install dependencies                                                                                                                |
| `pnpm prepare:desktop-runtime` | Prepare desktop runtime assets, including remote assets by default                                                                  |
| `pnpm prepare:remote-assets`   | Prepare remote runtime assets separately                                                                                            |
| `pnpm bootstrap:with-remote`   | Set up dependencies and local and remote assets, then build the relevant packages sequentially; skip the desktop application bundle |
| `pnpm build`                   | Recursively run each workspace package's build script, including its asset preparation steps                                        |

The default `bootstrap` skips remote asset preparation and is suitable for local desktop development. Run the corresponding preparation command when working with remote workspaces or validating remote distribution assets.

## Development and Usage

### Desktop

```bash
pnpm dev:desktop

# Use the test environment
pnpm dev:desktop:test
```

`pnpm dev:desktop` defaults to `pnpm dev:desktop:prod` and uses production service configuration. The startup script prepares local runtime assets, builds the desktop Agent, then starts Electron and source watchers.

Set `ZCODE_DATA_BASE_DIR` to use a separate development data directory. For example, on macOS / Linux:

```bash
ZCODE_DATA_BASE_DIR="$HOME/.zcode-dev-home" pnpm dev:desktop:test
```

### Web Development

Use development mode when editing Web or backend source code:

```bash
pnpm dev:web

# Set the backend workspace (macOS / Linux)
ZCODE_SERVER_WORKSPACE=/path/to/project pnpm dev:web
```

This starts both the Web development server (default: `http://localhost:5173`) and the backend (default: `http://localhost:3030`). Open the Web development server in your browser. `/ws` and general `/api` requests are proxied to the local backend; `/api/v1/oauth/token` is proxied separately to the configured product service.

After changing Agent source code, run `pnpm --filter @zcode/cli... build` and restart the service. To validate the complete distribution, extract and run it as described under Packaging → ZCode CLI distribution below.

### ZCode CLI distribution

The command-line distribution includes the TUI, Web client, and Agent behind one `zcode` command. With no arguments it starts the TUI; a leading `--web` starts Web mode; all other arguments go to the existing Agent CLI. Both modes run locally without Electron.

```bash
# Start the terminal UI by default
zcode

# Start the Web interface
zcode --web

# Set the project and port without opening a browser automatically
zcode --web --workspace /path/to/project --port 3030 --no-open

# Show CLI or Web options
zcode --help
zcode --web --help
```

In Web mode, it uses the current directory as the workspace, listens on `127.0.0.1` without token authentication by default, selects an available port, and opens a browser. Use the URL printed in the terminal and press `Ctrl+C` to stop the service. For LAN access, use `--host 0.0.0.0`; listening on a non-local address generates an access token by default. Use the token-bearing URL printed in the terminal. Set a token with `--token`, or disable token authentication with `--no-token`.

When starting the general Web service's HTTP entry directly, configure API/WebSocket authentication with `ZCODE_SERVER_AUTH_TOKEN`. When creating the service programmatically, use the `authToken` option.

See Packaging below for build instructions. `pnpm build:zcode` only creates the distribution; it does not replace an existing `zcode` on `PATH`. If the command still points to an older installation or another checkout, check it with `command -v zcode` on macOS / Linux or `where.exe zcode` on Windows.

### CLI Source Development

See the [CLI usage guide (Chinese)](apps/zcode-cli/docs/usage/README.md) for model configuration, non-interactive runs, tools and extensions, batch evaluation, and trajectory capture.

Use the source entry when developing the TUI or Agent:

```bash
pnpm --filter @zcode/cli dev --help
pnpm --filter @zcode/cli dev

# Build the CLI and its workspace dependencies
pnpm --filter @zcode/cli... build
node apps/zcode-cli/packages/cli/dist/zcode.cjs --help
```

This entry runs the Agent CLI directly and does not handle the distribution's `--web` switch. Use `pnpm dev:web` for Web development, or the extracted `bin/zcode.mjs` shown below to test the unified command.

### UI Plugin development

See the [UI Plugin guide](UI_PLUGIN.en.md) for the Excalidraw workflow, supported APIs, plugin installation and updates, and host debugging.

**Plugin PRs in `zcode-plugins` must declare whether they affect a UI Plugin and list the plugin names in the PR template.** See the [required plugin-type declaration](UI_PLUGIN.en.md#declare-the-plugin-type-in-pull-requests).

## Configuration

The root [.env.example](.env.example) provides sample service URLs and build configuration. Copy it to `.env` as needed and place local overrides in `.env.local`. Select the Desktop development environment with `dev:desktop:test` or `dev:desktop:prod`.

| Setting                              | Purpose                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| `ZCODE_DATA_BASE_DIR`                | Base directory for application data, stored under its `.zcode/` subdirectory            |
| `ZCODE_SERVER_WORKSPACE`             | Workspace path for the Web backend                                                      |
| `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE` | Path to a local provider configuration file; uses the built-in configuration when unset |
| `ZCODE_DIST_BASE_URL`                | Download base URL used by the CLI distribution installer                                |

Runtime variables can be set explicitly in the environment of the startup command. See [config/README.md](config/README.md) for the default configuration shipped with the client.

## Packaging

See [third-party/README.md](third-party/README.md) for notice generation, distribution checks, and where the notices are included in each distribution.

### Desktop

```bash
pnpm bundle:desktop

# Set the target platform and CPU architecture
pnpm bundle:desktop -- --os win --arch x64

pnpm bundle:desktop -- --help
```

The default target is macOS arm64, and the default output directory is `packages/desktop/dist/`. `--os` accepts `mac`, `win`, or `linux`; `--arch` accepts `x64` or `arm64`. Packaging and signing require the tools and configuration for the target platform.

### ZCode CLI distribution

Run `pnpm build:zcode` to build the CLI/TUI, backend, and Web client, collect the TUI native libraries, workers, and runtime dependencies, then assemble the distribution. Running the distribution still requires Node.js; use the version specified in `mise.toml`.

Before packaging, set the download base URL with `ZCODE_DIST_BASE_URL` in `.env`, `.env.local`, or the process environment, or pass it through `--base-url`. The URL below is a placeholder; replace it with your hosting URL when publishing:

```bash
pnpm build:zcode --base-url https://downloads.example.com/zcode/

# When ZCODE_DIST_BASE_URL is already configured
pnpm build:zcode

# Repackage existing Agent, backend, and Web build outputs
pnpm build:zcode --skip-build

# Show options for the version, output directory, and more
pnpm build:zcode --help
```

The version defaults to the root `package.json` version. Output is written to `dist/zcode/`:

- `releases/<version>/zcode-<version>.tar.gz`: runtime package.
- `releases/<version>/sha256.txt`: checksum file.
- `latest.json` and `install.sh`: version index and installer.

Upload the entire directory to the configured download base URL. The installer downloads the runtime package from that URL, installs it to `~/.zcode/runtime` by default, and creates the `zcode` command in `~/.local/bin`. Override these directories with `ZCODE_DIST_HOME` and `ZCODE_DIST_BIN_DIR`, respectively.

Existing Lite users should switch to the new build command, environment variables, and installer. Installation does not remove old Lite directories or migrate/delete session data.

To test a packaged build locally, extract and run it directly without uploading or installing it:

```bash
zcode_version=$(node -p "require('./dist/zcode/latest.json').version")
mkdir -p dist/zcode/debug
tar -xzf "dist/zcode/releases/$zcode_version/zcode-$zcode_version.tar.gz" \
  -C dist/zcode/debug
# Start the TUI by default
node dist/zcode/debug/zcode/bin/zcode.mjs

# Start Web mode
node dist/zcode/debug/zcode/bin/zcode.mjs --web \
  --workspace "$PWD" --port 3030 --no-open
```

Open `http://127.0.0.1:3030` to validate the complete flow, with one backend serving the Web pages and running the Agent. The port must be available; if `pnpm dev:web` is already running, choose another `--port`.

## Repository Structure

| Directory                                            | Responsibility                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `packages/desktop`                                   | Electron Main, Host, Renderer, and desktop packaging                                    |
| `packages/web`                                       | Web client                                                                              |
| `packages/server`                                    | HTTP / WebSocket services and remote connections                                        |
| `packages/zcode-server-cli`                          | Standalone server startup and process management                                        |
| `packages/ui`                                        | Shared React components, hooks, and Zustand state                                       |
| `packages/services`                                  | Business services and persistence                                                       |
| `packages/shared`, `packages/rpc`, `packages/client` | Shared protocols and types, RPC framework, and Agent client SDK                         |
| `packages/provider`, `packages/provider-node`        | Common provider capabilities and Node implementations                                   |
| `apps/zcode-cli`                                     | Agent CLI, TUI, runtime, and tools                                                      |
| `scripts`, `config`, `third-party`                   | Build and maintenance scripts, built-in configuration, and third-party notice materials |

## Project Notice

See [NOTICE.md](NOTICE.md) for feature and promotion scope, maintenance policy, execution and data risks, licensing, and third-party copyright information.
