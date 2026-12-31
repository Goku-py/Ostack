// OpenCode runtime IDs map to the unchanged portable role contract.
// These records guide dispatch and validate supplied assignment context;
// they do not authenticate an agent or provide process isolation.
export const LEAD_AGENT_ID = 'lead'
export const FINAL_VERIFIER_ID = 'factory-verifier'
export const SPECIALIST_IDS = Object.freeze([
  'factory-research-engineer',
  'factory-design-engineer',
  'factory-systems-architect',
  'factory-performance-engineer'
])
export const FACTORY_AGENT_IDS = Object.freeze([
  LEAD_AGENT_ID, 'factory-builder', FINAL_VERIFIER_ID, 'factory-gardener', ...SPECIALIST_IDS
])
export const FACTORY_AGENT_MODES = Object.freeze(Object.fromEntries(
  FACTORY_AGENT_IDS.map(id => [id, id === LEAD_AGENT_ID ? 'primary' : 'subagent'])
))
export const PORTABLE_ROLES = Object.freeze(Object.fromEntries(FACTORY_AGENT_IDS.map(id =>
  [id, id === LEAD_AGENT_ID ? 'director' : SPECIALIST_IDS.includes(id) ? 'verifier' : id.slice('factory-'.length)])))
export const specialistEvidencePattern = id => {
  if (!SPECIALIST_IDS.includes(id)) throw new Error('unknown specialist')
  return `evidence/observations/*/verifier/${id.slice('factory-'.length)}/**`
}
export const SPECIALIST_SHELL_PATTERNS = Object.freeze([
  'node --test *', 'node tools/factory.mjs revision *',
  "pwd", "Get-Location", "git status", "git status --short", "git diff --stat", "npm test", "npm.cmd test", "python -m unittest *", "python3 -m unittest *"
])

// Assignment context comes from the Lead's actual dispatch record, not a report.
export const isSpecialistAssignment = context =>
  SPECIALIST_IDS.includes(context?.nativeAgentId) && context.role === 'verifier'
export const isFinalVerifierAssignment = context =>
  context?.nativeAgentId === FINAL_VERIFIER_ID && context.role === 'verifier'
