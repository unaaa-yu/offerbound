# Lessons

Mistakes made while building Offerbound, and the rule each one taught. Read this before writing UI.

## UI copy: say less (2026-12-11)

**What happened:** The XP-to-coins dialog explained the rule to the user: "You can convert up to 39 XP, the XP above your current level, so your level never drops." The help dialog and the companion card footer did the same. una asked for all of it to go.

**Rule:** UI text states what the user can do, not why the system works that way. Use the shortest label that works, e.g. "Up to 39 XP". Explanations of rules belong in plans and docs, not on screen. Don't add help text, footnotes or info dialogs unless una asks for them.
