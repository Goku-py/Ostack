# Trusted-local architecture decision

The supported boundary is a local record checker with procedural human and host controls. Full production qualification remains incomplete.

| Entry | Boundary |
|---|---|
| tools/factory.mjs append | Validates transitions, declared assignment and live revision at relevant gates |
| validate and revision | Record shape and content fingerprint |
| history and audit | Replay supplied records and check current evidence, without rerunning tests |
| runtime/mediated.mjs | Additional opt-in plan and handover checks |
| Direct shell and editor | Outside checker enforcement |

The checker cannot authenticate actors, confine shell commands, provide race-free filesystem access or globally reserve paths. Independent host qualification is required for isolation and signed approval. Historical records are excluded from this package.
