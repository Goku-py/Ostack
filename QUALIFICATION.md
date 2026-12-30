# Local CI qualification preparation

Candidate SHA-256
06a385479c234232d09da0284773c35fbd6d0b42e4127047e3fa2a811d5f91b4
(33 files, sorted path/file-hash JSON pairs). Digest verified before and after.

Windows x64, Node 26.15.1: offline packaging and isolated bootstrap PASS;
CLI from outside checkout PASS; setup, idempotency, sync, rollback, init,
verify, uninstall and synthetic user configuration/MCP preservation PASS.
Installer regression tests PASS, 13/13. Native Codex 0.180.0 discovered
5/5 expected user skills. OpenCode 2.7.0 recognized four agents, returned
empty skill lists and returned 404 for local MCP connect with v1 and v2
configuration. The loopback listener received zero requests. Claude Code
was unavailable on PATH.

Linux and macOS are UNTESTED. WSL was not installed and no local Docker or
Podman runner was found. The matrix is prepared for separate authorization.
Native runtime tests are outside automated CI. V1.1 remains open pending
native platform qualification and review of OpenCode/Claude gaps.
