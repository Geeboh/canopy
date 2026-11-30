# Packaging reference

## Package metadata

| Field | Current value | Source |
| --- | --- | --- |
| Name | `@geeboh/canopy` | `starter/package.json` |
| Version | `0.5.13` | `starter/package.json` |
| OMP extension | `./dist/starter/src/extension.js` in the source package; `./starter/src/extension.js` in `dist/package.json` | `starter/package.json`, `starter/scripts/build.mjs` |
| Binary | `canopy` | `starter/package.json` |
| Node engine | `>=24.0.0` | `starter/package.json` |
| Runtime dependencies | None in the built package | `starter/scripts/build.mjs`, package files |

The v0.5.13 package is not published to npm. OMP package-manager commands are the standard future extension lifecycle, but they do not provide Canopy's service transaction. The dashboard owns service update, rollback, uninstall, and purge.

## CLI

| Action | Arguments | Behavior |
| --- | --- | --- |
| `install` | Optional `--direct`, `--loopback`, or `--lan --bind-address PRIVATE_IPV4 --tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY` | Install or reuse one global service; default loopback HTTP, explicit LAN uses HTTPS. |
| `open` | None | Ensure the service and print or open a one-use owner link. |
| `status` | None | Ensure the service and print status JSON. |
| `stage-release` | Absolute compiled release path | Stage and attest a local release candidate. |
| `install-locked` | `systemd` or `direct` | Internal locked installer entrypoint. |

Unknown actions and invalid arguments exit with an error. GUI link opening uses `xdg-open` with a bounded timeout; headless hosts receive stdout.

## Environment and paths

`CANOPY_HOME` selects an isolated state, asset, and unit tree. `CANOPY_STATE_DIR` overrides only state. Otherwise XDG directories or the user's home defaults apply. The installation captures selected OMP and XDG environment keys for the service.

## Source evidence

`starter/package.json`, `starter/scripts/build.mjs`, `starter/src/cli.ts`, `starter/src/extension.ts`, and `starter/src/installation-paths.ts`.
