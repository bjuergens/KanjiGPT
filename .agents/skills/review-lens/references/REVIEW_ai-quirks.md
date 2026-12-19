# Lens: AI quirks

Red flags for common AI-coding failure modes: silent error suppression, defensive self-healing, bypassed helpers, off-pattern shortcuts, hollow tests, and unbacked specs or rationalizations.

## Fail-fast & strictness

- **Swallowed or downgraded errors**: empty `catch`/`except`, broad catches hiding unexpected failures, error checks removed or downgraded to logs/warnings.
- **Self-healing / silent fallbacks**: inventing fallback values, silent retries, or coercing missing or invalid required state instead of failing loud.
- **Unjustified silent defaults or relaxed constraints**: new default values, optional/nullable relaxations, or loosened validation that hide caller bugs or missing required data.
- **Skipped or weakened failures**: skipped/disabled tests or ignored pre-existing failures.

## Shortcuts & reinvention

- **Bypassed existing helper**: new code reimplementing logic when the codebase already has a helper or utility for it.
- **Magic constants**: unnamed literals encoding non-obvious domain or protocol assumptions.
- **Unjustified dependency**: adding a third-party package where stdlib or an existing repo dependency suffices.
- **Clever or off-pattern shortcut**: non-obvious workaround or pragmatic hack that deviates from established repo conventions or silently skirts a real constraint.

## Tests, comments & unbacked specs

- **Trivial tests & filler comments**: tautological tests (mirroring implementation, asserting stubbed mocks/constants, or passing even if behavior breaks) and ceremonial/narrator comments that add noise instead of signal.
- **Bug-encoding tests**: tests that pin questionable, broken, or fallback output as expected behavior.
- **Unbacked requirement claims**: tests or comments asserting specific policies, edge cases, or constraints with no visible backing in types, callers, or surrounding code — red flags for invented requirements.
- **Rationalizing comments**: comments explaining away weirdness, hacks, or workarounds instead of citing a concrete external constraint or issue.
