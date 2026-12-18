# skills

Curated skills for AI coding agents, distributed via [skills.sh](https://skills.sh).

## Conventions

- Every skill lives in `skills/<skill-name>/SKILL.md`
- Skills follow the SKILL.md format: YAML frontmatter + Markdown instructions
- Formatting: Prettier (`npm run prettier:fix`)

## SKILL.md Format

Required frontmatter fields:

- `name` — skill identifier
- `description` — when and why to use this skill; must be "pushy" with explicit trigger phrases (e.g. "Use when the user asks to...", "Make sure to use this skill whenever..."). Front-load the key use case; at most 1024 characters (enforced), ideally ≤ 950
- `argument-hint` — hint for arguments when user-invocable (write `""` if none)
- `allowed-tools` — pre-approved tools the skill needs (e.g. `"Bash(gh *) Read Edit"`)

Optional frontmatter fields:

- `user-invocable` — defaults to `true` (callable via `/skill-name`); set `false` to hide the skill from the `/` menu
- `disable-model-invocation` — set `true` for heavy skills that should run only when the user types `/skill-name` (Claude Code; other agents ignore it). Never set it on a skill another skill invokes (e.g. `branch-review`, run by `review-and-fix`; `architecture-review` / `component-review`, routed by the review skills)

## Language

- Skill instructions: English
- Trigger phrases in `description`: English + German equivalents so skills fire on either language
- Skill output to users: language of the user's request (English or German)

## See Also

- [STYLEGUIDE.md](STYLEGUIDE.md) — concrete authoring rules with examples
