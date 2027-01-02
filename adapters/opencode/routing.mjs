import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TEAM_IDS } from '../../factory-team/roster.mjs';

export { TEAM_IDS as AGENT_IDS };
const activeIds = Object.freeze({
  lead: 'engineering-manager', 'factory-builder': 'executor', 'factory-verifier': 'factory-reviewer',
  'factory-gardener': 'jenny', 'factory-research-engineer': 'research',
  'factory-design-engineer': 'formalizer', 'factory-systems-architect': 'researcher',
  'factory-performance-engineer': 'perf-demon'
});
export const PSTACK_WRAPPERS = Object.freeze([
  'factory-pstack-discovery', 'factory-pstack-orchestration',
  'factory-pstack-design', 'factory-pstack-architecture',
  'factory-pstack-engineering', 'factory-pstack-verification',
  'factory-pstack-performance', 'factory-pstack-learning',
]);
export const TASK_KINDS = Object.freeze([
  'quick', 'bug', 'feature', 'refactor', 'creative', 'architecture',
  'performance', 'security', 'review', 'research', 'learning', 'docs', 'help',
]);
export const ROUTE_FLAGS = Object.freeze([
  'research', 'ambiguous', 'motion', 'performanceRisk', 'architecturalRisk',
  'learning', 'repeatedFailure', 'implement', 'typescript', 'lifecycle',
  'migration', 'parallel', 'longRunning', 'unfamiliarCode', 'documentation', 'apiBoundary',
]);
const catalog = JSON.parse(readFileSync(new URL('./pstack-catalog.json', import.meta.url), 'utf8'));
const byId = new Map(catalog.skills.map(item => [item.id, item]));
const unique = items => [...new Set(items)];
const prefix = names => names.map(name => `factory-${name}`);
const coreBaseline = prefix(['understand', 'investigate', 'plan']);
const allowedKeys = new Set(['kind', 'manualSkills', ...ROUTE_FLAGS]);
const automatic = ids => {
  for (const id of ids) if (byId.get(id)?.activation !== 'conditional') throw new Error(`Invalid automatic skill: ${id}`);
  return ids;
};
const load = (core, selected) => unique([...core, ...selected.map(id => byId.get(id).wrapper)]);
function stage(id, agent, core, selected, gate) {
  const active = activeIds[agent] ?? agent;
  if (!TEAM_IDS.includes(active)) throw new Error(`Unknown agent: ${active}`);
  return { id, agent: active, skills: load(core, selected), selectedPstackSkills: unique(selected), gate };
}

/** Recommendations only: no session, shell, network, approval or write authorization. */
export function routeTask(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a structured task descriptor');
  for (const key of Object.keys(input)) if (!allowedKeys.has(key)) throw new Error(`Unknown route field: ${key}`);
  const { kind } = input;
  if (!TASK_KINDS.includes(kind)) throw new Error('Unknown task kind; classify the observable work before routing');
  for (const flag of ROUTE_FLAGS) if (flag in input && typeof input[flag] !== 'boolean') throw new Error(`${flag} must be boolean`);
  const manual = input.manualSkills ?? [];
  if (!Array.isArray(manual) || manual.some(id => typeof id !== 'string' || byId.get(id)?.activation !== 'manual')) {
    throw new Error('manualSkills must contain explicitly requested manual catalog IDs only');
  }
  const manualSkills = unique(manual);
  const creative = kind === 'creative';
  const bug = kind === 'bug';
  const substantial = !['quick', 'help'].includes(kind);
  const research = kind === 'research' || creative || input.research || input.ambiguous === true && substantial;
  const architecture = kind === 'architecture' || input.architecturalRisk || input.repeatedFailure;
  const performance = kind === 'performance' || input.performanceRisk || input.motion;
  const buildDefault = ['quick', 'bug', 'feature', 'refactor', 'creative', 'security', 'docs'].includes(kind);
  const build = input.implement ?? buildDefault;
  if (build && ['help', 'review', 'research', 'learning'].includes(kind)) throw new Error(`Use a separate approved implementation task for ${kind}`);
  const verification = build || creative || kind === 'review' || kind === 'security' || architecture || input.migration || performance;
  const learn = kind === 'learning' || input.learning;
  const lead = ['principle-laziness-protocol'];
  const engineer = [];
  const architect = [];
  const researcher = [];
  const verifier = ['principle-prove-it-works', 'principle-test-behavior-not-implementation'];
  const references = [];
  if (substantial) lead.push('poteto-mode', 'in-your-own-words', 'principle-never-block-on-the-human');
  if (input.ambiguous) lead.push('sharpen');
  if (substantial && (input.parallel || creative || architecture)) lead.push('show-me-your-work', 'principle-sequence-verifiable-units');
  if (input.parallel) lead.push('swarm', 'principle-separate-before-serializing-shared-state');
  if (input.longRunning) lead.push('figure-it-out', 'principle-guard-the-context-window');
  if (research) researcher.push('reframe');
  if (input.unfamiliarCode || kind === 'research' || architecture) researcher.push('how', 'why');
  if (bug) {
    engineer.push('tdd', 'principle-fix-root-causes');
    references.push('core/engineering/debugging.md', 'core/engineering/testing.md');
  }
  if (kind === 'feature' || kind === 'refactor' || architecture) {
    engineer.push('principle-foundational-thinking', 'principle-model-the-domain');
    references.push('core/engineering/architecture.md', 'core/engineering/testing.md');
  }
  if (kind === 'refactor') engineer.push('principle-subtract-before-you-add', 'principle-minimize-reader-load', 'no-comments');
  if (input.apiBoundary || kind === 'security') engineer.push('principle-boundary-discipline');
  if (input.typescript) engineer.push('typescript-best-practices', 'principle-type-system-discipline');
  if (input.lifecycle) engineer.push('principle-make-operations-idempotent', 'principle-build-the-lever');
  if (input.migration) architect.push('principle-outcome-oriented-execution', 'principle-migrate-callers-then-delete-legacy-apis');
  if (input.repeatedFailure) architect.push('principle-redesign-from-first-principles', 'principle-attack-the-premise', 'principle-fix-root-causes');
  if (architecture || input.migration) architect.push('architect', 'principle-foundational-thinking', 'principle-model-the-domain', 'principle-exhaust-the-design-space', 'principle-boundary-discipline', 'blast-radius', ...researcher.filter(id => ['how', 'why'].includes(id)));
  if (kind === 'security') references.push('core/engineering/security.md');
  if (kind === 'docs' || input.documentation) engineer.push('technical-writing', 'unslop');
  if (creative) {
    engineer.push('principle-experience-first');
    lead.push('principle-experience-first');
    references.push('core/creative/art-direction.md','core/creative/design-systems.md','core/creative/interaction-design.md','core/creative/responsive-design.md','core/creative/visual-review.md','core/workflows/creative-development.md');
  }
  if (input.motion) references.push('core/creative/motion-design.md');
  if (performance) references.push('core/engineering/performance.md');
  if (creative || architecture || kind === 'security' || kind === 'review' || input.repeatedFailure) verifier.push('interrogate');
  if (input.apiBoundary || kind === 'security') verifier.push('principle-boundary-discipline');
  if (performance) verifier.push('benchmark-checklist', 'principle-explain-the-number');
  if (kind === 'review') verifier.push('no-comments');
  if (kind === 'docs' || input.documentation) verifier.push('technical-writing', 'unslop');
  const stages = [stage('understand-and-route', 'lead', coreBaseline, automatic(lead), 'before-dispatch')];
  if (manualSkills.length) stages.push(stage('explicit-manual-request', 'lead', [], manualSkills, 'explicit-request-and-existing-authority'));
  if (research) stages.push(stage('research', 'factory-research-engineer', prefix(['understand','investigate']), automatic(researcher), 'approved-read-only-assignment-and-authorized-sources'));
  if (architecture || input.migration) stages.push(stage('architecture', 'factory-systems-architect', prefix(['investigate','plan']), automatic(architect), 'approved-read-only-assignment'));
  if (creative) {
    // The reference wrapper can evaluate authorized local/supplied references even when
    // external browsing is unavailable; it never grants permission to browse.
    const designCore = prefix(input.research === false ? ['design'] : ['design','design-references']);
    const design = automatic(['principle-experience-first', 'principle-exhaust-the-design-space', 'arena']);
    stages.push(stage('creative-directions', 'factory-design-engineer', designCore, design, 'approved-read-only-assignment; design reference research only when authorized'));
    stages.push(stage('concept-critique', 'factory-verifier', prefix(['critique','verify']), automatic(['interrogate','principle-experience-first','principle-exhaust-the-design-space']), 'fresh-independent-review-before-human-approval'));
    stages.push(stage('creative-approval', 'lead', prefix(['plan']), [], 'human-approved-brief-and-digest'));
  }
  if (build) stages.push(stage('build', 'factory-builder', prefix(['build']), automatic(unique([...engineer, 'principle-laziness-protocol','principle-prove-it-works'])), creative ? 'approved-creative-brief-and-dispatch-plan' : 'approved-scope-and-dispatch-plan'));
  else if (engineer.length && !creative) stages.push(stage('technical-analysis', 'lead', prefix(['investigate','plan']), automatic(engineer), 'read-only-analysis'));
  if (performance) stages.push(stage('performance', 'factory-performance-engineer', prefix(['investigate','verify']), automatic(['benchmark-checklist','principle-explain-the-number','principle-build-the-lever']), build ? 'approved-read-only-assignment-on-candidate-with-comparable-baseline' : 'approved-read-only-assignment-on-observed-workload'));
  if (verification) stages.push(stage('verification', 'factory-verifier', prefix(['verify']), automatic(verifier), build ? 'fresh-independent-review-of-exact-candidate' : 'fresh-independent-review-of-original-evidence'));
  if (learn) stages.push(stage('learning', 'factory-gardener', prefix(['garden']), automatic(['reflect','correct','principle-encode-lessons-in-structure']), 'verified-evidence-only; proposal-not-activation'));
  return {
    kind, skills: unique(stages.flatMap(item => item.skills)),
    selectedPstackSkills: unique(stages.flatMap(item => item.selectedPstackSkills)),
    specialists: unique(stages.map(item => item.agent).filter(id => ['research','formalizer','researcher','perf-demon'].includes(id))),
    references: unique(references), stages, manualSkills,
    limitations: ['Routing is a recommendation from declared task facts, not a classifier, authorization or dispatcher.', 'Load only the assigned stage skills and selected catalog items. Record fallback to the reviewed local SKILL.md when native loading is unavailable.', 'Preserve approval, capability, scope, independent review and revision gates; do not add sessions merely to satisfy a skill suggestion.'],
  };
}

/** CLI accepts only task kinds, enumerated flags and explicitly requested catalog IDs. */
export function parseRouteArgs(args) {
  if (args.length === 0) throw new Error(`Select a task kind: ${TASK_KINDS.join(', ')}`);
  const [kind, ...rest] = args;
  const input = { kind };
  const flags = new Map(ROUTE_FLAGS.map(flag => [`--${flag.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}`, flag]));
  for (const arg of rest) {
    if (arg.startsWith('--manual=')) {
      (input.manualSkills ??= []).push(arg.slice('--manual='.length));
    } else if (arg === '--no-implement' || arg === '--no-research') {
      const flag=arg.slice('--no-'.length);
      if (flag in input) throw new Error(`Duplicate flag: ${flag}`);
      input[flag] = false;
    } else if (flags.has(arg)) {
      const flag = flags.get(arg);
      if (flag in input) throw new Error(`Duplicate flag: ${arg}`);
      input[flag] = true;
    } else throw new Error(`Unknown route argument: ${arg}`);
  }
  return input;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(`${JSON.stringify(routeTask(parseRouteArgs(process.argv.slice(2))), null, 2)}\n`); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
