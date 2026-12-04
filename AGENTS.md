# Graphify Usage Policy

Graphify is the primary codebase exploration and relationship-analysis tool.

## Mandatory usage

Before performing codebase investigation, debugging, feature implementation, refactoring, or security audits:

1. Check whether `graphify-out/graph.json` exists.
2. If it exists, query Graphify before broad filesystem searches or reading large numbers of source files.
3. Use Graphify to identify relevant files, symbols, dependencies, callers, and execution paths.
4. Follow graph relationships to understand how the affected components interact.
5. Read the actual source files to verify graph findings before making changes.

## When to use Graphify

- Bug investigation: trace the affected function and its callers.
- Feature implementation: identify existing interfaces and related implementations.
- Refactoring: investigate dependencies and potential impact.
- Security audits: trace untrusted input through the application.
- Testing: identify relevant tests and affected components.
- Code review: investigate changes and their downstream impact.

## Rules

- Do not skip Graphify simply because the task appears simple.
- Do not assume graph results are always correct; verify against source code.
- Prefer scoped Graphify queries over indiscriminate grep or reading entire directories.
- If the graph is missing or outdated, report this and update it when appropriate.
- Never claim to have queried Graphify if you did not.
- If Graphify is unavailable, continue with conventional tools and explicitly mention the limitation.

## Before finishing

For substantial changes, use Graphify to inspect the affected dependency graph and identify potential regressions.

Graphify supplements source-code inspection; it does not replace tests, debugging, or verification.
