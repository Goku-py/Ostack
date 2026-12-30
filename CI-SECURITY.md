# CI security review

The earlier qualification template triggered on push and pull_request, did not
declare token permissions, and used mutable action tags. The proposed root
workflow uses workflow_dispatch only, contents: read, and full commit SHA
references for checkout and setup-node. Checkout disables persisted credentials.
The runner platform provides an ephemeral read-only checkout token; no user
secrets, credentials, model keys or MCP tokens are passed to the harness.
A reviewer must approve the destination, workflow and pinned action revisions
before any remote activation. GitHub-hosted checkout and Node provisioning
necessarily use the platform network; qualification commands use offline npm
and synthetic configuration. This is not an OS network sandbox.

The matrix selects Windows, Ubuntu and macOS runners with fail-fast disabled.
Each job has a 15-minute limit. The harness redirects HOME, USERPROFILE,
APPDATA, LOCALAPPDATA, CODEX_HOME, XDG paths, npm config/cache and temporary
paths into a fresh observation. It disables npm install scripts and uses
offline mode. Synthetic MCP URLs use example.invalid and are never connected.
No artifact upload, secret injection, model execution, external MCP access,
deployment, publishing or release step is present. The workflow has not run
remotely. Native runtime tests are intentionally outside default CI.

The local OpenCode investigation used standalone processes, fresh homes and a
loopback TLS listener with an in-memory private key. Skill lists were empty;
both v1/v2 configuration documents were visible, but MCP list was empty and
connect returned HTTP 404. The listener received no requests. This does not
establish native skill discovery or MCP connectivity.
