# Getting started

For a global OpenCode setup, follow the [guided installation](installation.md).
Run `py -3 install-ostack.py` on Windows or `python3 install-ostack.py` on
Linux and macOS from a trusted checkout. Review the global plan before
approval, then open OpenCode in an unrelated project to confirm Lead and the
other agents are available. Optional MCP configuration and authentication are
separate steps. See [MCP discovery](mcp.md) for details.

## Using the portable workflow

1. Place the authorized factory package where your coding agent can read it.
2. Open the project in your agent and paste the prompt below.
3. Choose supervised execution for plan approval or bounded automatic execution for already approved low-risk work.
4. Review the proposed scope when required. Inspect the final checks, independent findings and visual evidence before accepting the exact candidate.

    Read <factory-location>/FACTORY.md and use Ostack.
    Goal: <describe the outcome>
    Project: <local project path>
    Mode: supervised
    Constraints: <scope, stack and restrictions>
    For visual work, use authorized design references when useful and review actual renders. Discover optional MCP integrations only if relevant; use native tools first and ask before connecting anything.
    Present the candidate and evidence for my acceptance. Do not deploy.

## Example requests

    Build a responsive website for a neighborhood library. Prioritize finding opening hours and events. Use supervised mode.
    Build a local inventory application with a service API and an accessible interface. Define data invariants and test denied access.
    Add an export filter to the existing repository. Preserve the public API and cover empty results.
    Fix the reported pagination error. Reproduce it, identify the cause and add a regression check.
    Refactor the parser without changing behavior. Establish compatibility checks before editing.
    Design a premium SaaS dashboard using authorized references and existing browser tools. Show desktop, tablet and mobile behavior and independent critique; do not install MCPs.
    I am considering Figma and GitHub integrations. Inventory my existing tools first, then show optional recommendations with permissions and costs; do not connect anything without separate approval.

Prepend the universal prompt to each request. See [operator guide](operator-guide.md) for controls and recovery and [optional MCP discovery](mcp.md) when relevant. Backend-only work does not need design research.
