# AGENTS.md

## Project Philosophy

Billu is a delightful desktop companion.

The goal is **not** to create another utility app.

The goal is to create something that feels alive.

Every implementation decision should prioritize:

- Smoothness
- Responsiveness
- Polish
- Simplicity
- Delight

---

## Animation Rules

The supplied `billu_sprite_pack` is the single source of truth.

Never generate replacement artwork.

Never replace animations.

Never distort Billu's proportions.

Only use animation transforms when creating derived effects.

---

## Code Quality

Always:

- use TypeScript
- write reusable components
- avoid duplicated logic
- separate UI from animation logic
- keep files under ~300 lines when possible

---

## Performance

CPU usage should remain minimal while idle.

Sprite rendering should never block the UI.

Preload sprite sheets.

Avoid unnecessary re-renders.

---

## User Experience

Billu should never become annoying.

Animations should be playful but subtle.

The pet should feel alive rather than constantly demanding attention.

---

## Future Proofing

Design every module so additional pets, animation packs, reminders, and AI integrations can be added later without major refactoring.
