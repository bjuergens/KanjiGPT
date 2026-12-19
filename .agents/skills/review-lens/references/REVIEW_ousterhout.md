# Lens: Ousterhout

John Ousterhout's *A Philosophy of Software Design* (2nd ed.) red flags. For each finding, name the red flag and the complexity symptom (change amplification, cognitive load, or unknown unknowns).

## Abstraction & structure

- **Shallow Module**: interface nearly as complex as its implementation.
- **Pass-Through Method / Variables**: method or parameter that only forwards data through layers without adding abstraction.
- **Overexposure**: forces callers to learn rare features to handle common cases.
- **Pull Complexity Downward missed**: module pushes avoidable complexity onto callers instead of absorbing it.
- **Conjoined Methods**: two methods so coupled you cannot understand one without reading the other.
- **Information Leakage**: the same design decision reflected in multiple modules or parallel switches.
- **Temporal Decomposition**: code split by execution order rather than by hidden information.
- **Special-General Mixture**: special-purpose logic tangled into general-purpose code.
- **Repetition**: nontrivial duplicated logic across modules or call sites.

## Naming, comments & error design

- **Name doesn't match behavior / Lying names & comments**: names or comments that contradict what the code does or hide side effects.
- **Vague Name**: imprecise identifier that conveys little about meaning or role.
- **Hard to Pick Name / Hard to Describe**: awkward names or verbose docs signaling a muddled abstraction.
- **Comment Repeats Code**: comments restating what is already obvious from the code.
- **Implementation Documentation Contaminates Interface**: interface docs leaking internal implementation details.
- **Missing interface / "why" comments**: non-obvious abstractions, invariants, or design reasons left undocumented.
- **Nonobvious Code**: behavior or intent cannot be understood cleanly from reading it.
- **Ch. 10 error-model complexity**: exceptions callers shouldn't have to handle that could be defined out of existence, masked low, or aggregated (bounded by §10.9: never hide real faults or broken invariants).
