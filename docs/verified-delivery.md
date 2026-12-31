# Verified delivery

This optional extension adds feature-level review records and an in-memory
integration simulation. Existing task contracts and host permissions remain
unchanged. Adoption requires the operator to invoke the checks at the intended
gate and inspect the underlying evidence.

## Feature verification

Start with the [map template](../templates/feature-verification-map.json).
Record success, error, persistence and accessibility checks for each feature.
Explain any genuinely inapplicable category. Bind the map and report to the
approved task and the observed candidate revision. See
[feature verification](feature-verification.md) for the record format.

Run the record check with independently obtained context

```sh
node tools/check-feature-verification.mjs map.json report.json trusted-context.json
```

The context must come from the approved task and independently observed
revision and reviewer. The command returns a nonzero exit code for missing,
stale or unsuccessful required results. It does not run the referenced tests
or authenticate the reviewer.

## Integration simulation

The [queue module](../core/integration/queue.mjs) evaluates proposed file
changes in memory. Each candidate supplies its base revision and per-path
preimage hashes. A caller-provided verifier checks every combined candidate
against its exact digest. Stale bases, conflicting preimages, no-op changes and
failed or stale verification are rejected. A failed candidate does not change
the accepted snapshot.

The simulation never writes files, merges Git branches or grants release
authority. The caller owns the verifier and must supply meaningful checks.
Real protected merges require independently configured repository controls.

## Check test sensitivity

```sh
node tools/check-queue-mutations.mjs
```

This command copies the queue and its tests into a temporary directory,
introduces three targeted defects and checks that assertions detect them.
It leaves the source untouched. An import or syntax error is not counted as a
detected defect.

## Run the local fixtures

```sh
npm test
node benchmarks/verified-delivery.mjs
```

The three fixtures cover functional state, interaction state and combined
integration. They measure local elapsed time for synthetic checks. They do not
measure model quality, browser rendering, agent concurrency, token cost or
production throughput. Native agent and browser benchmarks require separate
execution and evidence.

## Adoption and review

1. Select a representative task and agree on its feature map and applicability.
2. Build within the approved scope and independently observe the revision.
3. Have a fresh reviewer exercise the running product and record evidence.
4. Validate the map and inspect its evidence before acceptance.
5. For concurrent changes, test the final combined candidate against the
   current target. Configure protected branch controls separately.

Keep existing approval, revision and permission controls in place. Host
isolation, authenticated approvals and protected remote integration remain
outside this extension.
