---
name: natural-writing
license: MIT
description: >-
  Write and edit English and German prose so it reads like a person wrote it, not a model: scans drafts for AI tells (contrast frames, staccato, announced structure, fake reflection, crowned superlatives, buzzwords, em dashes, emoji lists) and replaces them with the plain version. Covers LinkedIn posts, business emails, Slack/Discord messages, handouts, blog posts, PR descriptions and documentation prose. Use whenever the user asks to write, draft, rewrite, polish or proofread a text for other people to read, or says "write a LinkedIn post", "draft an email", "make this sound less like AI", "deslop this", "humanize this", "remove AI phrases", "check my text for AI tells", or German "schreib einen LinkedIn-Post", "formulier die Mail", "klingt zu sehr nach KI", "mach das natürlicher", "überarbeite den Text", "prüf den Text auf KI-Floskeln", "schreib das menschlicher". DO NOT trigger for code, commit messages or translations without a writing goal.


user-invocable: true
argument-hint: "[text, file path, or writing task]"
allowed-tools: "Read Write Edit Bash(grep *)"
---

# Natural Writing

Write or edit English and German prose without the phrases and sentence shapes that mark text as machine-written.

## Scope

- In scope: any prose for human readers in English or German. LinkedIn, posts, emails, chat messages, handouts, articles, README and documentation prose, PR descriptions.
- Out of scope: code, code comments, commit messages, pure translation.
- Editing a user's text: change the tells, keep their voice, facts and structure. Edit a file only when the user names it and asks for the change; otherwise return the text in the reply.

## Examples

```bash
/natural-writing Write a LinkedIn post about our new open-source Claude Code plugin
```

```bash
/natural-writing docs/announcement.md
```

```bash
/natural-writing Schreib eine Mail an das Team, dass das Training am Sonntag ausfällt
```

## Workflow

1. Decide the language of the text (not of the request) and the channel (LinkedIn, email, chat, handout, docs). Mixed text counts as both languages.
2. Read [references/en.md](references/en.md) for English, [references/de.md](references/de.md) for German, both for mixed text.
3. Write the text, or take the user's text as it is.
4. If a shell is available, save the text to a temp file and run `grep -inEf <skill-dir>/references/patterns.txt <file>`. Read every hit; a hit inside a quote, a name or a technical term is not a tell. Then read the text once against the structural checklist below, because grep cannot see sentence shapes. Without a shell, do both checks by reading.
5. Replace each real hit with the plain version from the lists. Prefer cutting over rewording: a sentence that only announces, frames or rates something usually goes.
6. Repeat steps 4 and 5 until no real hits remain.
7. Give the final text. When you edited the user's text, add a short list of what you changed and why, in the user's language.

Exit criterion: zero unjustified grep hits and every structural check passed.

## Structural checklist

These shapes give text away in both languages. Check each one:

- [ ] No contrast frame: "not X, but Y", "not only X but also Y", "This isn't about X. It's about Y." / „nicht X, sondern Y", „nicht nur X, sondern auch Y". State Y.
- [ ] No staccato: no "No X. No Y. Just Z.", no run of four or more short sentences. Mix sentence lengths.
- [ ] No announced structure: no "three things", "let's break it down", „Drei Learnings:", „Lass uns …". Deliver the points.
- [ ] No restated question and no compliment on the question. Answer.
- [ ] No staged discovery or reflection: "what surprised me most", "I didn't plan this, but", „was mich am meisten überrascht hat". State the observation.
- [ ] No crowned superlative or absolute: "the best thing you can do", "the only thing that matters", "nobody talks about this". Give the reason if one thing comes first.
- [ ] No rating of interest: "the interesting part", „das Spannende daran". Let the content show it.
- [ ] No vague stakes: name the actual question, event or consequence.
- [ ] No colon reveal or rhetorical question as a hook: "The result? …" / „Das Ergebnis? …".
- [ ] No "**Bold term:** explanation" list items. Write a sentence or a plain bullet.
- [ ] No em dash (—). In German, a spaced en dash (–) is normal typography, but use at most one per paragraph. Never two dashed asides in one sentence.
- [ ] No `---` dividers, no emoji bullets, no decorative emojis in professional text.
- [ ] No closing one-liner that restates the thesis. The text can just end.
- [ ] Every claim has a concrete detail (number, name, example) or goes.

## Channel notes

- LinkedIn: no hook line followed by a blank line, no emoji bullets, no "lessons learned" / „Learnings", no question to the community as the last line unless the user wants comments. First person, one concrete story or fact, a link if there is one.
- Email: first sentence says what you want or what happened. No „Ich hoffe, diese Mail erreicht dich gut", no "I hope this finds you well". Close with the next step, not with „Bei Fragen stehe ich gerne zur Verfügung" unless the user's own mails do that.
- Chat (Slack, Discord, WhatsApp): short, no headings, no bullet structure for two points.
- Handouts and docs: instructions as imperatives, no motivational framing, no summary section that repeats the content.
- German: keep the user's choice of du/Sie and gender style. Keep established English technical terms (Deployment, Pull Request, Stance, Route); avoid business Denglisch (see references/de.md).

## Anti-rationalization

| Thought | Reality |
| --- | --- |
| "LinkedIn rewards this style" | The tells are why readers scroll past. Write it plain. |
| "One em dash is fine" | The user asked for text without tells. Use a comma, colon or a new sentence. |
| "The contrast frame adds punch" | It is the most recognised AI pattern. State the positive claim. |
| "The user's draft already had it" | When asked to polish, fix it and list the change. Keep their voice, not the tell. |
| "grep found nothing, so it is clean" | grep only sees words. Run the structural checklist. |
| "This replacement word is close enough" | Synonyms of a banned word keep the same move. Cut the framing. |

## Related skills

- [`/sparring`](../sparring/SKILL.md): challenge the argument of a text, not its wording.

Source: the English lists build on [claudisms](https://github.com/wespomeroyny/claudisms) (CC0 1.0). The German lists are an adaptation for this repo.
