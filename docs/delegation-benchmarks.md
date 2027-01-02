# Delegation benchmarks

These checks cover the local dispatcher and browser fixtures. They do not measure model latency, token cost or native Ostack agent performance. Three Codex child sessions were used for the original visual, performance and accessibility assignments. Those sessions followed the role briefs and were not launches of registered Ostack agent IDs.

## Reproduce

Use Node with WebSocket and JSON import support and install Chrome. Set `CHROME_PATH` to the Chrome executable if it differs from the Windows default. Run `npm run benchmark:delegation` from the repository root. The scripts write results and screenshots under `benchmarks/delegation/`.

Chrome runs with a fresh profile. If your environment cannot launch sandboxed Chrome, `CHROME_NO_SANDBOX=1` opts in to disabling the browser sandbox for these local trusted fixtures only. Avoid using this option for untrusted pages.

## What is measured

- Visual checks render a local dashboard at 1280, 390 and 320 px. The browser records document widths and card rectangles and saves screenshots. This checks layout, not aesthetic quality or screenshot regressions.
- Performance runs 24 tasks through the actual dispatcher with 20 ms simulated asynchronous I/O and SHA-256 handover validation. It compares concurrency 1, 4 and 8 after one warm-up per setting and records five samples per setting. A separate synchronous PBKDF2 control demonstrates whether the event loop overlaps CPU work. Raw results include medians and observed peaks.
- Accessibility checks use Chromium's accessibility tree, DOM, Tab focus and solid-color contrast on deliberately broken and corrected fixtures. Six targeted checks do not constitute a full WCAG audit.

## Interpretation

The committed JSON files are measurements from one environment. Reruns can differ. A faster simulated I/O workload does not establish faster model completion. Native agent spawning, real project quality and cost need separate host-specific end-to-end tests with recorded sessions and comparable tasks.
