# Codex local checks

From the package root with Node.js 24+

    node adapters/codex/check.mjs

Bootstrap checks neutral Core files and declared capability records. On Windows it probes the installed Codex package version when its known path is available. An unavailable version is reported as UNVERIFIED. Capability declarations do not establish current native delegation, independent review or host isolation.

Historical archive audits are excluded. No command launches an agent session, approves work or releases a product.
