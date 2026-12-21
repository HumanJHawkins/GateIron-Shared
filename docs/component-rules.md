# Rules for a shared component

Every component here meets these; the tests check escaping, the chrome's scoping, contrast and the
absence of inline script.

1. **Plain data in, escaped HTML out.** No request object. Raw HTML only through an option whose
   name ends in `Html`.
2. **Its CSS cannot restyle the page it lands in.** Every selector names the component's own
   classes, and they start with `gi-`. No element, universal or `:root` rule outside the tokens.
   `.btn`, `brand.css`'s page vocabulary and the editor's classes predate the prefix.
3. **No inline script and no inline handler.** Behaviour is an asset loaded with `defer`,
   configured by `data-` attributes.
4. **Every word a user reads is an option,** with GateIron's words as the default.
5. **Reskinned through custom properties,** listed at the top of its stylesheet with GateIron's
   values as the defaults, rather than by overriding its rules.
6. **Accessible:** every control labelled, results announced in a live region, focus visible,
   usable by keyboard alone.
7. **A server-side part only checks what the component submits.** Transport, storage, rate limits
   and authentication stay with the site.
