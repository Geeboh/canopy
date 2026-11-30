# Documentation evidence

Documenter state ties reviews and claims to an inventory snapshot and per-file SHA-256 hashes. The current maintain snapshot is `9728932a21de53f09551d7bd3351a251da537e146d22866a97075a55b3931d35`. Source changes invalidate records tied to an older snapshot.

## Evidence labels

- **Supported** means the current implementation path and bounded context establish the claim.
- **Inference** means evidence suggests a conclusion but a runtime or integration link is missing.
- **Unknown** means available evidence cannot establish the fact.
- **Conflict** means source and documentation or two reliable sources disagree.

A test source establishes intended assertions. A recorded test result establishes only the executed environment and revision. Existing human documentation preserves intent and operational knowledge but does not override current source behavior.

## Current findings

The ledger currently contains eight supported claims, 13 declared non-exhaustive symbols, 39 reviewed source files, 12 reviewed maintained pages, and no open factual unknowns. Repository-wide coverage remains incomplete.

The current source review found two documentation risks. `docs/LIFECYCLE.md` retains historical proposed-interface wording while current source implements a local lifecycle provider. Product and API contracts describe broader target scope than the qualified local-first release. The maintained overview and unknowns pages keep those boundaries explicit.

## Review limits

The current pass used source reads, tests and integration sources, release documentation, and isolated OMP evidence already recorded by the repository. It did not publish npm, contact production, run a real screen reader, or treat ignored/generated artifacts as first-party source.

## Ledger

The authoritative review, claim, symbol, mapping, and resolution records live under `.documenter/`. This page explains their interpretation; it is not a substitute for the ledger.
