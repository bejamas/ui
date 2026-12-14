---
"bejamas": patch
---

The accordion keyframes in `bejamas/tailwind.css` grow the panel's margin, vertical padding and border from zero with its height. A margin, vertical padding or border on the panel (`data-slot="accordion-content"`) no longer makes the item jump when it opens or closes. A border needs `@data-slot/accordion` 1.1.4 or later.
