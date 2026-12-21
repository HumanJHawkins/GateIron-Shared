# Reskinning

Through custom properties, never by overriding rules. The top of `assets/chrome.css` lists them:
the role tokens (`--bg`, `--text`, `--accent` and the rest), which restyle everything that uses
them, and the per-component ones (`--bar-bg`, `--gi-avatar-bg`, `--gi-footer-bg` and the rest). The
palette (`--paper-*`, `--ink-*`, `--clay-*`, `--pine-*`, `--ochre-*`) is GateIron's: a site changes a
role, not a palette value. `test/contrast.test.js` computes every pairing the stylesheets draw in
both schemes against 4.5:1 for text and 3:1 for a focus ring or a field's edge; a site that
changes a role holds its pairings to the same.

The footer's ground is dark in both schemes, and its gate is the light one.
