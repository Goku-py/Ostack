# V0.3 adapter contract

Codex envelopes have runtime `codex`, mode `native`, and one payload named
`handover`, `capability`, or `decision`. Simulated envelopes have runtime
`fixture`, mode `simulated`, and payload `record`. The normalizers return
a common value and separate provenance. Decisions use the same core transition
validator. Envelope labels describe input and cannot authenticate a session.

Capabilities carry name, available, classification, boundary, evidence and
fallback. ENFORCED requires separately tested native boundary evidence. The
simulator cannot establish enforcement or qualify another runtime. Production
identity, isolation and authorization remain outside this fixture contract.
