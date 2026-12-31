import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assetsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/opencode');

export const OPENCODE_AGENT_IDS = Object.freeze([
  'lead',
  'factory-builder',
  'factory-verifier',
  'factory-gardener',
  'factory-research-engineer',
  'factory-design-engineer',
  'factory-systems-architect',
  'factory-performance-engineer',
]);

export const OPENCODE_CORE_SKILLS = Object.freeze([
  'understand',
  'investigate',
  'plan',
  'build',
  'verify',
  'design',
  'critique',
  'design-references',
  'garden',
]);

export const OPENCODE_PSTACK_SKILLS = Object.freeze([
  'pstack-discovery',
  'pstack-orchestration',
  'pstack-design',
  'pstack-architecture',
  'pstack-engineering',
  'pstack-verification',
  'pstack-performance',
  'pstack-learning',
]);

export const OPENCODE_ALL_SKILLS = Object.freeze([
  ...OPENCODE_CORE_SKILLS,
  ...OPENCODE_PSTACK_SKILLS,
]);

const SPECIALIST_IDS = new Set([
  'factory-research-engineer',
  'factory-design-engineer',
  'factory-systems-architect',
  'factory-performance-engineer',
]);

export const toPosix = p => String(p).replace(/\\/g, '/');

function splitFrontmatter(source) {
  const normalized = source.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error('Expected YAML frontmatter in OpenCode asset');
  return { frontmatter: match[1].replaceAll('Software Factory','Ostack'), body: match[2].replaceAll('Software Factory','Ostack') };
}

export function buildRuntimePreamble(runtimeRoot) {
  const rt = toPosix(runtimeRoot);
  return [
    '> **Shared Ostack runtime (read-only):** `' + rt + '`',
    '> Use native read/glob/grep for runtime documentation. Avoid PowerShell Get-Content and shell-based file reads. Request access only to the installed runtime if the host requires it.',
    '> **Active project workspace:** current working directory. Keep each project\'s implementation, approved scope, and `evidence/observations/<run>/...` separate; never write project code or evidence into `' + rt + '`.',
    '> - Revision check: `node "' + rt + '/tools/factory.mjs" revision <relative-product-path>` (forward slashes, relative to the active project root).',
    '> - Record validators: `node "' + rt + '/opencode/validate-advisory.mjs"` and `node "' + rt + '/opencode/validate-plan.mjs"` (run with shell workdir set to `<project>/evidence/observations/<run>/director`).',
    '> - `adapters/opencode/check.mjs` validates a Ostack repository checkout only, not unrelated projects.',
  ].join('\n');
}

const RUNTIME_REF_PATTERN = new RegExp([
  'node\\s+\\.\\.\\/\\.\\.\\/\\.\\.\\/\\.\\.\\/adapters\\/opencode\\/validate-advisory\\.mjs',
  'node\\s+\\.\\.\\/\\.\\.\\/\\.\\.\\/\\.\\.\\/delegation\\/validate-plan\\.mjs',
  'node\\s+adapters\\/opencode\\/routing\\.mjs',
  'node\\s+tools\\/factory\\.mjs\\s+revision',
  '(?<![A-Za-z0-9_/:.-])(?:FACTORY\\.md|MCP\\.md|tools\\/factory\\.mjs|(?:core|docs|delegation)\\/(?!\\*\\*)[A-Za-z0-9_./-]*|adapters\\/opencode\\/(?!\\*\\*|check\\.mjs\\b)[A-Za-z0-9_./-]*)',
].join('|'), 'g');

export function rewriteRuntimeRefs(body, runtimeRoot) {
  const rt = toPosix(runtimeRoot);
  return body.replace(RUNTIME_REF_PATTERN, match => {
    if (/^node\s+\.\.\/\.\.\/\.\.\/\.\.\/adapters\/opencode\/validate-advisory\.mjs$/.test(match))
      return 'node "' + rt + '/opencode/validate-advisory.mjs"';
    if (/^node\s+\.\.\/\.\.\/\.\.\/\.\.\/delegation\/validate-plan\.mjs$/.test(match))
      return 'node "' + rt + '/opencode/validate-plan.mjs"';
    if (/^node\s+adapters\/opencode\/routing\.mjs$/.test(match))
      return 'node "' + rt + '/adapters/opencode/routing.mjs"';
    if (/^node\s+tools\/factory\.mjs\s+revision$/.test(match))
      return 'node "' + rt + '/tools/factory.mjs" revision';
    const trailing = match.match(/^(.*?)([.-]+)$/);
    if (trailing) return rt + '/' + trailing[1] + trailing[2];
    return rt + '/' + match;
  });
}

function permEntry(action, resource, effect) {
  return '  - action: ' + action + '\n    resource: ' + JSON.stringify(resource) + '\n    effect: ' + effect;
}

export function adaptAgentFrontmatter(id, frontmatter, runtimeRoot, configDir) {
  const rt = toPosix(runtimeRoot);
  const cfg = toPosix(configDir);
  let out = frontmatter.replace(/\r\n/g, '\n');
  // Restrict the external-directory exception to this installed runtime.
  const readRuntime = [
    permEntry('read', rt + '/**', 'allow'),
    permEntry('external_directory', rt + '/**', 'allow'),
  ].join('\n');
  const permissionsEnd = 'permissions:\n';
  out = out.replace(permissionsEnd, permissionsEnd + readRuntime + '\n');


  if (id === 'lead') {
    const extras = [
      permEntry('shell', 'node "' + rt + '/adapters/opencode/routing.mjs" *', 'allow'),
      permEntry('shell', 'node "' + rt + '/tools/factory.mjs" revision *', 'allow'),
      permEntry('shell', 'node "' + rt + '/opencode/validate-advisory.mjs"', 'allow'),
      permEntry('shell', 'node "' + rt + '/opencode/validate-plan.mjs"', 'allow'),
    ].join('\n');
    const anchor = '  - action: webfetch\n';
    const idx = out.indexOf(anchor);
    if (idx === -1) throw new Error('Expected shell allowlist boundary in lead frontmatter');
    out = out.slice(0, idx) + extras + '\n' + out.slice(idx);
  } else if (id === 'factory-verifier' || SPECIALIST_IDS.has(id)) {
    const extra = permEntry('shell', 'node "' + rt + '/tools/factory.mjs" revision *', 'allow');
    const anchor = '  - action: webfetch\n';
    const idx = out.indexOf(anchor);
    if (idx === -1) throw new Error('Expected shell allowlist boundary in ' + id + ' frontmatter');
    out = out.slice(0, idx) + extra + '\n' + out.slice(idx);
  } else if (id === 'factory-builder') {
    const extras = [
      permEntry('edit', rt + '/**', 'deny'),
      permEntry('edit', cfg + '/**', 'deny'),
    ].join('\n');
    const anchor = '  - action: edit\n    resource: "evidence/observations/*/builder/**"';
    const idx = out.indexOf(anchor);
    if (idx === -1) throw new Error('Expected builder evidence allow rule in factory-builder frontmatter');
    out = out.slice(0, idx) + extras + '\n' + out.slice(idx);
  }
  return out;
}

function renderMarkdown(source, { runtimeDir, agentId, configDir }) {
  const { frontmatter, body } = splitFrontmatter(source);
  const adaptedFm = agentId
    ? adaptAgentFrontmatter(agentId, frontmatter, runtimeDir, configDir)
    : frontmatter;
  const rewrittenBody = rewriteRuntimeRefs(body.replace(/^\n+/, ''), runtimeDir);
  return '---\n' + adaptedFm + '\n---\n\n' + buildRuntimePreamble(runtimeDir) + '\n\n' + rewrittenBody;
}

function listFilesSorted(baseDir, currentDir = baseDir, acc = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) listFilesSorted(baseDir, full, acc);
    else if (entry.isFile()) acc.push(path.relative(baseDir, full));
  }
  return acc;
}

export function openCodeAssets({ configDir, runtimeDir, project = false, profile = 'core', profiles = {} }) {
  const out = [];

  for (const id of OPENCODE_AGENT_IDS) {
    const raw = fs.readFileSync(path.join(assetsRoot, 'agents', id + '.md'), 'utf8');
    out.push({
      path: path.join(configDir, 'agents', id + '.md'),
      content: renderMarkdown(raw, { runtimeDir, agentId: id, configDir }),
    });
  }

  const skillNames = project
    ? [...new Set([...(profiles[profile] || []), ...OPENCODE_PSTACK_SKILLS])]
    : [...OPENCODE_ALL_SKILLS];

  for (const skill of skillNames) {
    const id = 'factory-' + skill;
    const raw = fs.readFileSync(path.join(assetsRoot, 'skills', id, 'SKILL.md'), 'utf8');
    out.push({
      path: path.join(configDir, 'skills', id, 'SKILL.md'),
      content: renderMarkdown(raw, { runtimeDir }),
    });
  }

  const commandRaw = fs.readFileSync(path.join(assetsRoot, 'commands', 'factory.md'), 'utf8');
  out.push({
    path: path.join(configDir, 'commands', 'factory.md'),
    content: renderMarkdown(commandRaw, { runtimeDir }),
  });

  const runtimeSourceDir = path.join(assetsRoot, 'runtime');
  for (const rel of listFilesSorted(runtimeSourceDir)) {
    out.push({
      path: path.join(runtimeDir, rel),
      content: fs.readFileSync(path.join(runtimeSourceDir, rel), 'utf8'),
    });
  }

  return out;
}
