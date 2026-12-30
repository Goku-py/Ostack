# Adapter boundary

Describe each operation as a capability record using the core schema. Record availability separately from how a restriction is enforced. ENFORCED requires a tested control with an identified boundary. PROCEDURAL requires a cooperating operator. UNVERIFIED has no adequate evidence. UNSUPPORTED means unavailable here.

The Director owns dynamic assignment creation. Adapters translate approved assignments to native tasks where supported. A new specialty never expands the assigned role permissions. See [portable delegation](../delegation/README.md).

1. Discover exact session, runtime and constraints. Recheck on upgrades or permission changes.
2. Match roles to real execution contexts and required capabilities. Block missing preconditions, including missing technical isolation where mandatory.
3. Deliver only approved tasks. Return the runtime identity, authorized assignment, product revision, findings, output references and stop signals. A proposed operation carries no authority.
4. Require a separate reviewer or human, normalize findings to contract statuses, then validate against the evidence and revision.
5. On cancellation stop dispatch, request interruption from the runtime, check residual processes and report uncertainty. Never retry a denied operation through another adapter.
