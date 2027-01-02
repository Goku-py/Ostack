import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateFactoryTeam, parseFrontmatter, effectiveEffect, ROOT } from '../../adapters/opencode/check.mjs'
import { runDispatchPlan } from '../../delegation/run-plan.mjs'

const roster = JSON.parse(readFileSync(new URL('../../factory-team/team.json', import.meta.url), 'utf8'))
const native = id => parseFrontmatter(readFileSync(new URL(`../../.opencode/agents/${id}.md`, import.meta.url), 'utf8')).attributes

test('named team is complete and delegates without fixed model or worker limits', () => {
  assert.deepEqual(validateFactoryTeam(), [])
  for (const agent of roster.filter(a => !a.worker)) {
    const config = native(agent.id)
    assert.equal(config.mode, 'all')
    assert.equal(config.model, undefined)
    assert.equal(config.maxSteps, undefined)
    assert.equal(effectiveEffect(config.permissions, 'subagent', 'factory-reviewer'), 'allow')
  }
  const manager = native('engineering-manager')
  for (const id of ['executor', 'baltata', 'craig', 'hogan', 'quill', 'lander'])
    assert.equal(effectiveEffect(manager.permissions, 'subagent', id), 'allow')
  assert.equal(effectiveEffect(native('research').permissions, 'subagent', 'executor'), 'deny')
  assert.equal(effectiveEffect(native('factory-reviewer').permissions, 'edit', 'src/file.js'), 'deny')
})

test('read-only agents can inspect git and request approval without blanket shell access', () => {
  for (const id of ['engineering-manager', 'research', 'factory-reviewer']) {
    const rules = native(id).permissions
    for (const command of ['git status --short', 'git rev-parse --show-toplevel'])
      assert.equal(effectiveEffect(rules, 'shell', command), 'allow')
    assert.equal(effectiveEffect(rules, 'shell', 'node benchmarks/verified-delivery.mjs'), 'ask')
    assert.equal(effectiveEffect(rules, 'edit', 'src/file.js'), 'deny')
  }
  assert.equal(effectiveEffect(native('factory-reviewer').permissions, 'subagent', 'executor'), 'deny')
  const reviewer = readFileSync(new URL('../../.opencode/agents/factory-reviewer.md', import.meta.url), 'utf8')
  assert.match(reviewer, /This role cannot launch subagents/)
  assert.match(reviewer, /include prompt as well as sessionID/)
})

test('omitted limits allow all independent callbacks and dependencies still gate work', async () => {
  const tasks = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, actor: `a${i}`,
    role: 'builder', specialty: 'fixture', objective: 'Test', dependsOn: [],
    writePaths: [`src/t${i}`], tools: ['edit'], criteria: ['Proof'] }))
  tasks.push({ id: 'review', actor: 'reviewer', role: 'verifier', specialty: 'review', objective: 'Review',
    dependsOn: tasks.map(t => t.id), writePaths: [], tools: ['read'], criteria: ['Proof'] })
  const approved = { director: 'director', writeRoots: ['src'], tools: ['edit', 'read'],
    roleTools: { builder: ['edit'], verifier: ['read'], gardener: ['read'] } }
  let active = 0, peak = 0
  const validated = new Set()
  const report = await runDispatchPlan({ tasks }, approved, {
    async dispatch(t) {
      assert.ok(t.dependsOn.every(id => validated.has(id)))
      peak = Math.max(peak, ++active)
      await new Promise(resolve => setImmediate(resolve))
      active--
      const revision = 'a'.repeat(64)
      return { status: 'COMPLETE', taskId: t.id, actor: t.actor, revision,
        handover: { taskId: t.id, actor: t.actor, revision, commands: ['fixture'], evidence: ['fixture'],
          dependencies: t.dependsOn, changedPaths: t.writePaths, nextAction: 'review' } }
    },
    validateResult(t) { validated.add(t.id); return { ok: true } }
  })
  assert.equal(report.status, 'COMPLETE')
  assert.equal(peak, 40)
  assert.equal(report.peakConcurrency, 40)
})
