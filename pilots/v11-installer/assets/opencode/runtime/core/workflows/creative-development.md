# Creative development

For substantial visual or interaction work, follow [orchestration](operation.md).
Skip creative discovery for routine nonvisual work and small changes without
material design decisions. Reuse understand, investigate, plan, design and
critique. Optional [design references](../skills/design-references.md) require
authorized access and recorded provenance.

## Discovery and decision

1. Establish users, goals, journeys, existing constraints and available evidence.
   Ask only unresolved questions that materially affect product, design or
   architecture decisions. Use answers to decide the next question. Record
   assumptions and avoid asking for information already supplied.
2. Compare two or three directions for substantial work. Show differences in
   interaction, information architecture, layout or storytelling and explain
   tradeoffs against the same user goals. Color variations alone do not qualify.
3. Have the existing independent Verifier critique the proposed directions
   against the goals and constraints. Record reviewer identity, source,
   findings and blocking issues. Resolve blockers before approval. Use an
   independent human reviewer when a fresh role is unavailable.

   Record one `critique.distinctness` judgment per unordered direction pair.
   Each contains `directions` (two IDs), `dimensions` (one or more of
   `interaction`, `informationArchitecture`, `layout`, `story`), a
   `rationale` and `distinct: true` only if the reviewer finds a meaningful
   difference. Color changes alone fail. The validator checks the supplied
   judgments and pair coverage; the independent reviewer owns the semantic
   judgment. These records do not authenticate the reviewer.
4. Present the selection and rationale, design, interaction and architecture
   decisions, accessibility and responsive requirements, and observable
   acceptance criteria to the human. Record explicit approval separately
   from critique. Unresolved material decisions block implementation.

## Approved brief and execution

Use the [brief template](../../templates/creative-brief.json). Fill the content
before computing its digest with `briefDigest` in [brief.mjs](../creative/brief.mjs).
The digest uses SHA-256 over recursively key-sorted JSON, preserving array
order and excluding only the top-level `digest` and `approval` fields.
Record the human's actual approval source and digest in `approval`.
Include the exact token `creative-brief-sha256=<digest>` as a separate
whitespace-delimited part of the existing task scope. Obtain the existing
human task-contract approval for that scope. Do not infer approval from a
draft, reviewer recommendation or agent-generated record.

The [mediated entry](../../runtime/README.md) requires `context.creativeBrief`
at BUILDING for a task with the CREATIVE modifier. It checks the brief,
approval metadata and scope binding before the ledger transition. Missing,
changed or unapproved content blocks dispatch. Content changes require a new
brief approval and a newly approved task contract. The Director supplies
trusted scope and verifies the human source and reviewer independence.
Record validation cannot authenticate identities or prevent direct shell use
or bypass of the mediated entry.

The Builder implements the approved brief within the assignment. The Verifier
checks the candidate against that same brief and revision, including actual
desktop, tablet where relevant and mobile renders, primary interactions,
keyboard/focus and reduced motion. Report unavailable mandatory rendered
checks as BLOCKED or SKIPPED and require human visual review. Route defects
within the existing repair budget and review fresh renders after repairs.
Human acceptance remains separate.
