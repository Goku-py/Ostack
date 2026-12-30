import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { briefDigest, validateCreativeBrief } from '../../core/creative/brief.mjs'
import { appendMediated, checkMediation } from '../../runtime/mediated.mjs'
import { digest, revision } from '../../tools/engine.mjs'

function fixture() {
  const brief = {
    author: 'director', audience: 'Library visitors', goals: ['Find suitable events'],
    constraints: ['Static sample data'], unresolved: [],
    directions: [
      { id: 'A', interaction: 'Choose a date', informationArchitecture: 'By week',
        layout: 'Calendar grid', story: 'Plan a visit' },
      { id: 'B', interaction: 'Choose an interest', informationArchitecture: 'By audience',
        layout: 'Curated lists', story: 'Explore activities' }
    ],
    selected: 'A', selectionRationale: 'Dates are the primary task',
    decisions: {
      design: { choice: 'Readable type', rationale: 'Scan events' },
      interaction: { choice: 'Date filter', rationale: 'Plan visits' },
      architecture: { choice: 'Static data', rationale: 'No live service in scope' }
    },
    critique: {
      reviewer: 'reviewer', source: 'review-record', findings: ['Date navigation is clear'], blocking: [],
      distinctness: [{ directions: ['A', 'B'], dimensions: ['interaction'],
        rationale: 'Date selection and interest selection support different journeys', distinct: true }]
    },
    acceptance: ['Keyboard users can find events by date']
  }
  brief.digest = briefDigest(brief)
  brief.approval = { actor: 'human', source: 'approval-record', digest: brief.digest }
  return { brief, context: { approver: 'human', scope: 'Pilot creative-brief-sha256=' + brief.digest } }
}

test('digest is deterministic, ignores only top-level approval metadata and binds content', () => {
  const { brief } = fixture()
  assert.equal(briefDigest(brief), brief.digest)
  assert.equal(briefDigest(Object.fromEntries(Object.entries(brief).reverse())), brief.digest)
  const copy = structuredClone(brief)
  copy.approval.source = 'another source'
  copy.digest = 'ignored'
  assert.equal(briefDigest(copy), brief.digest)
  copy.decisions.architecture.choice = 'Live service'
  assert.notEqual(briefDigest(copy), brief.digest)
})

test('approved brief validates and rejects changed or unapproved content', () => {
  const { brief, context } = fixture()
  assert.equal(validateCreativeBrief(brief, context).ok, true)
  const changed = structuredClone(brief)
  changed.goals.push('Reserve events')
  assert.equal(validateCreativeBrief(changed, context).ok, false)
  changed.digest = briefDigest(changed)
  changed.approval.digest = changed.digest
  assert.equal(validateCreativeBrief(changed, context).ok, false)
  assert.equal(validateCreativeBrief(brief, { ...context, approver: 'director' }).ok, false)
  assert.equal(validateCreativeBrief(brief, { ...context, scope: 'Pilot' }).ok, false)
})

test('material questions, distinct directions, decisions and independent critique gate approval', () => {
  for (const mutate of [
    b => b.unresolved.push('Is reservation required?'),
    b => { b.directions[1] = { ...b.directions[0], id: 'B', color: 'blue' } },
    b => { b.directions.pop() },
    b => { b.selected = 'missing' },
    b => { b.decisions.architecture.choice = '' },
    b => { b.critique.reviewer = b.author },
    b => b.critique.blocking.push('Missing accessible labels'),
    b => { b.critique.source = '' }
  ]) {
    const { brief, context } = fixture()
    mutate(brief)
    brief.digest = briefDigest(brief)
    brief.approval.digest = brief.digest
    context.scope = 'Pilot creative-brief-sha256=' + brief.digest
    assert.equal(validateCreativeBrief(brief, context).ok, false)
  }
})

test('color-only variants need affirmative independent judgments on meaningful dimensions', () => {
  for (const judgment of [undefined, [], [{
    directions: ['A', 'B'], dimensions: ['layout'], rationale: 'Only the color changes', distinct: false
  }], [{
    directions: ['A', 'B'], dimensions: ['color'], rationale: 'Blue versus red', distinct: true
  }]]) {
    const { brief, context } = fixture()
    brief.directions[0].layout = 'Blue calendar grid'
    brief.directions[1] = { ...brief.directions[0], id: 'B', layout: 'Red calendar grid' }
    if (judgment === undefined) delete brief.critique.distinctness
    else brief.critique.distinctness = judgment
    brief.digest = briefDigest(brief)
    brief.approval.digest = brief.digest
    context.scope = 'creative-brief-sha256=' + brief.digest
    assert.equal(validateCreativeBrief(brief, context).ok, false)
  }
})

test('three directions require each unique independently reviewed pair', () => {
  const { brief, context } = fixture()
  brief.directions.push({ id: 'C', interaction: 'Search by keyword', informationArchitecture: 'By topic',
    layout: 'Search results', story: 'Find a known event' })
  const judge = (a, b) => ({ directions: [a, b], dimensions: ['interaction'],
    rationale: 'Different navigation journeys', distinct: true })
  brief.critique.distinctness = [judge('A', 'B'), judge('A', 'C'), judge('B', 'C')]
  const bind = () => {
    brief.digest = briefDigest(brief)
    brief.approval.digest = brief.digest
    context.scope = 'creative-brief-sha256=' + brief.digest
  }
  bind()
  assert.equal(validateCreativeBrief(brief, context).ok, true)
  brief.critique.distinctness[2] = judge('B', 'A')
  bind()
  assert.equal(validateCreativeBrief(brief, context).ok, false)
  brief.critique.distinctness[2] = judge('B', 'missing')
  bind()
  assert.equal(validateCreativeBrief(brief, context).ok, false)
  brief.critique.distinctness[2] = { ...judge('B', 'C'), rationale: '' }
  bind()
  assert.equal(validateCreativeBrief(brief, context).ok, false)
})

test('mediated BUILDING checks approved creative content and leaves noncreative tasks unchanged', () => {
  const { brief, context } = fixture()
  const paths = ['pilots/library']
  const plan = { tasks: [{ id: 'pilot', dependsOn: [], paths }], completed: [] }
  const prior = { task: { id: 'pilot', owner: 'builder', paths, modifiers: ['CREATIVE'], ...context } }
  const event = { type: 'BUILDING', actor: 'builder', paths }
  assert.doesNotThrow(() => checkMediation(event, { plan, taskId: 'pilot', creativeBrief: brief }, prior))
  assert.throws(() => checkMediation(event, { plan, taskId: 'pilot' }, prior), /brief required/)
  const changed = structuredClone(brief)
  changed.selected = 'B'
  assert.throws(() => checkMediation(event, { plan, taskId: 'pilot', creativeBrief: changed }, prior), /approval/)
  const noncreative = { task: { ...prior.task, modifiers: [] } }
  assert.doesNotThrow(() => checkMediation(event, { plan, taskId: 'pilot' }, noncreative))
})

test('unfilled template cannot authorize a creative dispatch', () => {
  const template = JSON.parse(readFileSync(new URL('../../templates/creative-brief.json', import.meta.url), 'utf8'))
  assert.equal(validateCreativeBrief(template, { approver: 'human', scope: '' }).ok, false)
})

test('approved ledger rejects changed creative content before recording BUILDING', () => {
  const home = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'factory-creative-'))
  try {
    process.chdir(root)
    mkdirSync('pilots/library', { recursive: true })
    mkdirSync('evidence/run', { recursive: true })
    writeFileSync('pilots/library/app.txt', 'fixture')
    const { brief, context } = fixture()
    const task = {
      id: 'library', objective: 'Plan event discovery', restatement: 'Find events',
      baseline: revision('pilots/library'), risk: 'R1', profile: 'QUICK', modifiers: ['CREATIVE'],
      scope: context.scope, nonGoals: ['Live data'], owner: 'builder', paths: ['pilots/library'],
      tools: ['node', 'edit'], criteria: ['Find events'], checks: ['visual', 'responsive'],
      approver: 'human', budget: { seconds: 600, tokens: null, retries: 0, spend: 0 },
      stop: ['Unapproved brief'], rollback: 'Discard fixture'
    }
    const ledger = 'evidence/run/events.jsonl'
    const plan = { tasks: [{ id: task.id, dependsOn: [], paths: task.paths }], completed: [] }
    const mediation = { plan, taskId: task.id, creativeBrief: brief }
    const send = (event, ctx) => appendMediated(ledger, event, 'pilots/library', ctx)
    send({ type: 'PROPOSED', task })
    send({ type: 'APPROVED', actor: 'human', contract: digest(task), source: 'synthetic human approval' })
    const build = { type: 'BUILDING', actor: 'builder', paths: task.paths, tools: task.tools }
    const before = readFileSync(ledger, 'utf8')
    const changed = structuredClone(brief)
    changed.decisions.design.choice = 'Different layout'
    assert.throws(() => send(build, { ...mediation, creativeBrief: changed }), /approval/)
    assert.equal(readFileSync(ledger, 'utf8'), before)
    send(build, mediation)
    assert.notEqual(readFileSync(ledger, 'utf8'), before)
  } finally {
    process.chdir(home)
    rmSync(root, { recursive: true, force: true })
  }
})
