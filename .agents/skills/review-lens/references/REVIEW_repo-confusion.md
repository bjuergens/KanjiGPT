# Lens: Repo confusion

Artifacts and patterns in the codebase (code, docs, tests, build files — not agent instruction files) that mislead coding agents. Only flag issues with a concrete agent-confusion mechanism — no clean-code nitpicks. For each finding, name the confusion mechanism.

## Repo hygiene

- **Unignored generated or vendored files**: compiled, generated, or vendored files sitting in search paths.
- **Zombie scratch or handover files**: leftover scratch, WIP, or old handover artifacts in the repo.
- **Stale or unverified docs**: outdated, verbose, or unverified docs that contradict the code.
- **Dead code & stale markers**: large commented-out blocks or stale `TODO`/`FIXME`/`HACK` clusters.

## Pattern drift

- **Unmarked half-finished migrations**: two-pattern areas without a canonical marker telling agents which pattern to follow.
- **Mixed is-vs-should prose**: code comments or READMEs blurring *how it is* with *how new code should be written*.
- **Misleading names**: file, module, or symbol names that misrepresent what they actually do.
- **Unexplained Chesterton's fence**: unexplained workarounds or magic constants an agent would "clean up" and break.

## Tests & specs

- **Non-existent requirements**: tests, docs, or comments encoding requirements that aren't backed by the codebase.
- **Bug-preserving tests**: over-mocked or implementation-coupled tests that force agents to preserve bugs.
- **Flaky or fake-green checks**: commands exiting 0 on skipped suites, or linters/typecheckers silently excluding folders.
