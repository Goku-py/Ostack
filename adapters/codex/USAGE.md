# Codex local checks

Run from the package root with an existing Node.js 24+ installation.

    node adapters/codex/check.mjs

Bootstrap checks platform-neutral Core files and the declared Codex capability
records. On Windows it probes the installed Codex package version when its
known path is available. An unavailable version is reported as UNVERIFIED.
Capability declarations do not establish current native delegation, independent
review or host isolation. Confirm actual permissions and capabilities in the
active session before dispatch.

## Optional historical checks

These commands require the separately authorized original archive, which the
clean package excludes.

    node adapters/codex/check.mjs --history-integrity
    node adapters/codex/check.mjs --audit

The integrity check binds the recorded A and B ledger chains to pinned heads,
the supported historical policy identifier and its snapshot. It also checks
the task records against their ledger proposals. The original evaluator is
unavailable, so this check cannot reproduce its decisions.

The readiness audit checks demonstration prerequisites and requires the
historical runs to have reached READY_FOR_REVIEW. The retained A and B ledgers
end at VERIFYING, so the audit fails. Preserve that result. It cannot establish
current readiness or replace independent review.

The live engine continues to require the current policy and checker fingerprint.
No command here launches an agent session, approves work or releases a product.
