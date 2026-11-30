# Security

This page records implemented boundaries. It does not claim universal security or production qualification.

## Browser and service boundaries

The live service binds to `127.0.0.1`. The control socket is owner-only and the service uses an owner-only state directory. HTTP requests enforce exact Host and Origin rules. Mutations require the dashboard client header. Pairing tokens are single-use or persistent-owner credentials according to the runtime mode, and the server issues HttpOnly, SameSite cookies.

SSE replays persisted events, checks cursor validity, limits streams and writable backpressure, sends heartbeats, and rechecks authorization before delivery. Revoked sessions are disconnected before later private events.

## Filesystem boundary

Approved roots are canonicalized and identity-checked. The native rooted helper uses Linux `openat2` confinement, bounded listings, bounded reads, and rejection of escapes and unsupported file types. Import and browse requests revalidate the approved root on the server. Project files are not modified by import.

## OMP and release boundary

The installer validates supported OMP versions, host platform, runtime, native helper, package identity, and bridge ownership. A generated bridge records its bound state directory. A standard package without a binding file uses the normal global state; a broken binding or missing bound installation does not fall back to another state. Release candidates use owner-controlled Ed25519 attestation and runtime syntax checks.

## Trust limits

Project files, release notes, logs, and external metadata are data, not authorization. The browser cannot submit a shell command for execution. External signed feeds, remote transport, production worker/usage adapters, and full state-data purge are not established.

## Source evidence

`starter/src/server.ts`, `starter/src/auth.ts`, `starter/src/rooted.ts`, `starter/native/rooted.c`, `starter/src/imports.ts`, `starter/src/extension.ts`, `starter/src/installation.ts`, and `docs/SECURITY-AND-OPERATIONS.md`.
