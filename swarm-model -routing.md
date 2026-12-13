## Agent routing

- Delegate only when I ask for subagents/delegate_task.
- Use T3's delegate_task for cross-provider work. Assign each worker an
  explicit model, a distinct task, and a clear stopping point.
- Prefer 6.2 Sol for implementation, Neon for independent review, and
  Qwen 4 (Local) for focused checks or test ideas. Run one Qwen worker
  at a time because it shares a single Unsloth generation slot.
- Use Gemini 4 Hydrogen for monitoring,research and exploration.
- Keep reviewers read-only. Have the lead reconcile findings and make edits.
- Report which models actually ran. If a requested model is unavailable,
  surface that before choosing a substitute.
  