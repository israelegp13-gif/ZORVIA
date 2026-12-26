# Frontend Slides — ZORVIA

Skill upstream: https://github.com/zarazhangrui/frontend-slides
Installed at: `.agents/skills/frontend-slides/`
License: MIT (see LICENSE).

## Activation
Use this skill whenever the user asks to create, convert, or improve a slide deck, pitch deck, presentation, or browser-based HTML presentation. Read `SKILL.md` first and load supporting references only when its workflow requires them.

## Project-specific guardrails
- This skill is for presentation artifacts, not the ZORVIA product UI. Do not apply its fixed 1920×1080 slide-stage rules to the SaaS application.
- Preserve ZORVIA's own brand system when the presentation is about ZORVIA: Obsidian #171321, Electric Violet #8065E8, Soft Violet #B8A8F5, Deep Purple #29243A, Cloud White #F4F2F8, Silver #9B96A8; Manrope headings and Inter interface/body.
- Keep the product's existing visual identity and accessibility standards. The upstream skill's instruction to avoid Inter as a slide font is not a mandate to change the ZORVIA app typography.
- Do not deploy to Vercel by default. ZORVIA uses GitHub + Cloudflare; ask before publishing a presentation externally.
- Keep generated decks separate from application source and never add presentation dependencies to the SaaS runtime unless explicitly required.
