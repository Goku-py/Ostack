# Reference tools by layer

The supplied design names the following repositories. Their repository identities were checked on 2 January 2027. Select tools according to the project. Ostack does not install or require them. Review each project's current documentation and license before adoption.

The supplied post credits Matt Palmer for context preparation, Lingxi Li for coordinating builders and review, and Lauren Tan for integration and learning practices. The Ostack implementation is an independent adaptation of those ideas.

| Layer | Repository | Use |
|---|---|---|
| Rules | [agentsmd/agents.md](https://github.com/agentsmd/agents.md) | Shared agent instruction format. |
| Rules | [cursor/plugins](https://github.com/cursor/plugins) | Cursor plugin collection and pstack reference. |
| Rules | [poteto/how](https://github.com/poteto/how) | Explain existing code and decisions. |
| Rules | [xai-org/plugin-marketplace](https://github.com/xai-org/plugin-marketplace) | xAI plugin discovery. |
| Orchestrate | [xai-org/grok-build](https://github.com/xai-org/grok-build) | Grok coding-agent harness. |
| Orchestrate | [poteto/noodle](https://github.com/poteto/noodle) | Skill-based agent orchestration. |
| Orchestrate | [makenotion/notion-mcp-server](https://github.com/makenotion/notion-mcp-server) | Authorized Notion integration. |
| Orchestrate | [openai/symphony](https://github.com/openai/symphony) | Issue-driven coding-agent orchestration specification. |
| Build | [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | Browser inspection and control. |
| Build | [callstackincubator/agent-skills](https://github.com/callstackincubator/agent-skills) | React Native guidance. |
| Build | [getsentry/MobileBuildMCP](https://github.com/getsentry/MobileBuildMCP) | Mobile build tooling. |
| Build | [microsoft/playwright](https://github.com/microsoft/playwright) | Browser automation and screenshots. |
| Review | [poteto/verification-skill-example](https://github.com/poteto/verification-skill-example) | Example feature verification map. |
| Review | [mobile-dev-inc/Maestro](https://github.com/mobile-dev-inc/Maestro) | Mobile UI flow tests. |
| Review | [semgrep/semgrep](https://github.com/semgrep/semgrep) | Static analysis. |
| Review | [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | Secret scanning. |
| Ship | [webpro-nl/knip](https://github.com/webpro-nl/knip) | Find unused JavaScript and TypeScript code. |
| Ship | [ai/size-limit](https://github.com/ai/size-limit) | Enforce bundle size budgets. |
| Ship | [sharkdp/hyperfine](https://github.com/sharkdp/hyperfine) | Benchmark command execution. |
| Ship | [kucherenko/jscpd](https://github.com/kucherenko/jscpd) | Detect duplicated code. |

Use existing project tools first. Mobile tools only apply to mobile projects. External integrations require their own authorization and should receive the minimum necessary access. Repository presence does not establish compatibility, safety or measured benefit.
