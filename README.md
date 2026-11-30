# Canopy

A work breakdown dashboard for Oh My Pi. One user-global installation serves every registered project.

The complete product is implemented through `docs/07-IMPLEMENTATION-PLAN.md`. **Stable local-first release.** [Phase 0](https://github.com/Geeboh/canopy/releases/tag/v0.1.0-phase.0), [phase 1](https://github.com/Geeboh/canopy/releases/tag/v0.2.0-phase.1) and stable [v0.5.17](https://github.com/Geeboh/canopy/releases/tag/v0.5.17) are published milestones. Optional external feeds, remote transport, worker/usage sources and real screen-reader qualification remain explicitly unsupported.

## Verified behavior

- The v0.5.15+ Linux installer registers one stable OMP bridge and starts one kernel-locked service, falling back to direct supervision when user-systemd is unavailable.
- If installation fails and rollback also fails, the installer preserves the original error and appends a bounded rollback diagnostic.
- Repeated installation, including repair of a disabled bridge, reuses the running service.
- A newer compiled bootstrap repairs a retained installation by staging and activating its verified release before service startup, while retaining application state and authentication.
- Both `OMP_PROFILE` and legacy `PI_PROFILE` are preserved.
- Actual OMP 19.2.1 and 19.3.0 surfaces are verified in isolated integration profiles.
- Dashboard origin and owner sessions survive service restart.
- Live mode starts without sample projects or invented work observations.
- The dashboard approves host folders, previews imports and registers projects without project-local installation.
- Linux `openat2` confines reads. Tests cover escapes, identity changes, concurrent replacements, aliases, cancellation and backpressure.
- Settings inheritance, captured reset/undo, global configuration recovery, SQLite journaling and SSE retain the original domain semantics.
- Session revocation stops established SSE streams before another private event.

Post-release roadmap: `docs/ROADMAP.md` tracks measured Savings panel and adapters RTK, Headroom, Codegraph, Caveman, Ponytail, local cache and remote cache.
## Build and verify

Source builds require Node 24+, Linux x64 and a C compiler with `openat2` headers.

```sh
cd starter
npm ci --ignore-scripts
npm run check
npm run build
npm test
npm run smoke
```

Runtime artifacts have no third-party npm dependencies. TypeScript and Playwright are pinned development dependencies. The native helper is bundled; installation does not compile project code.

Additional gates require the tools they exercise:

```sh
npm run test:integration
npm run test:e2e
```

Integration tests use actual OMP 19.3.0 and user-systemd temporary homes, profiles, repositories and uniquely named units. They send command-discovery requests, not inference prompts. Browser tests require Playwright Chromium.

## Global installation candidate

The current artifact has no external release signature. Dashboard lifecycle actions support owner-staged local Ed25519 attestation, durable restart health verification against the owner-only control socket, retained-data uninstall, rollback receipts and explicit bounded application-asset purge. External signed feeds and full state purge remain outside the candidate.

After extracting a compiled artifact, the one-time entry is:

```sh
node starter/src/cli.js install
```

It registers Canopy in the selected OMP profile and installs a user service. `/wbs` opens the shared dashboard. Headless hosts receive a short-lived, one-use owner link.
Fresh normal installation automatically selects the first current private IPv4 address in sorted order, generates a persistent self-signed HTTPS identity under the owner-only state directory, starts native LAN dashboard, and prints a one-use owner link:

```sh
node starter/src/cli.js install
```

Use `node starter/src/cli.js install --lan` as an explicit equivalent. Pin selection with `--bind-address PRIVATE_IPV4`. Existing manual certificates remain compatible with `--tls-cert ABSOLUTE_CERT --tls-key ABSOLUTE_KEY`, supplied together. Use `node starter/src/cli.js install --loopback` for explicit loopback HTTP.

The installer prints the one-use `https://` owner link, certificate SHA-256 fingerprint and certificate path. Generated certificates are self-signed. Each remote browser must explicitly trust the certificate. HTTPS encrypts traffic but does not make the certificate browser-trusted. Canopy rejects wildcard and public addresses, does not trust forwarded headers, and never enables direct LAN HTTP, mDNS, a proxy, or an SSH tunnel. If no private IPv4 address or `openssl` is available, installation fails without exposing LAN.


Normal installation prefers user-systemd. On hosts without a running user manager, including unprivileged containers, it automatically uses direct supervision. `install --direct` forces the same direct mode; `CANOPY_HOME` remains isolated-development storage, not per-project installation. Stage a verified local candidate with:

```sh
node starter/src/cli.js stage-release /absolute/path/to/compiled-release
```

The dashboard reviews and applies a candidate. Update receipts remain pending until the restarted service reports the expected installation identity, release version, configured dashboard origin and new process identity.

## State and assets

| Location | Purpose |
| --- | --- |
| `$XDG_DATA_HOME/canopy`, default `~/.local/share/canopy` | Versioned assets and stable bridge |
| `$XDG_STATE_HOME/canopy`, default `~/.local/state/canopy` | Installation identity, database, authentication and locks |
| User systemd `canopy.service` | Shared service supervision |
| `starter/dist/MANIFEST.json` | Current compiled artifact hashes |
| `reference/ORIGINAL-MANIFEST.json` | Original handoff provenance, not current verification |

`npm run dev` retains the fixture demonstration. Its separate `canopy/demo` state directory can be overridden with `CANOPY_DEMO_DATA_DIR`. Simulated work and lifecycle actions never become live observations.

## Remaining qualification

External signed feeds, long-term daemon health, full Canopy-state purge, remote transport and production worker/usage adapters still require qualification. Local Ed25519 attestation, runtime syntax checks, durable restart health verification, rollback receipts, bounded application-asset purge, active-session lifecycle deferral and metadata refresh are included.

Read [implementation status](docs/STARTER-STATUS.md), [verification](docs/VERIFICATION.md), [compatibility](docs/COMPATIBILITY.md), and the [acceptance matrix](docs/08-ACCEPTANCE-CRITERIA.md).

`docs/` contains the full product contracts. `design/canopy-concept.html` is the simulated interaction reference. `prompts/CODEX-MASTER-PROMPT.md` defines the handoff. Product rules and acceptance criteria take precedence over illustrative plates.

