# Issue #83: one marketplace to install from

AskStage is installed from one marketplace: the owner's `mrbogomips` marketplace, in the `MrBogomips/claude-plugins` repository. The docsite's install page is written from these notes.

## Install, update, remove

In Claude Code:

```text
/plugin marketplace add MrBogomips/claude-plugins
/plugin install askstage@mrbogomips
```

From a shell:

```sh
claude plugin marketplace add MrBogomips/claude-plugins
claude plugin install askstage@mrbogomips
claude plugin marketplace update mrbogomips   # then
claude plugin update askstage@mrbogomips
claude plugin uninstall askstage@mrbogomips
```

Restart Claude Code after an install or an update.

## What changed

- The plugin's release tree no longer carries a marketplace of its own: `/plugin marketplace add MrBogomips/askstage#release` and `askstage@askstage` are gone. The marketplace's AskStage entry reads the same `release` branch, so the plugin installed is the same.
- The skill keeps its name, `askstage:askstage`: it is the plugin's name, not the marketplace's.

## What can go wrong

- **An earlier install from the `askstage` marketplace.** Claude Code cannot move an installation from one marketplace to another. Remove the old one first: `claude plugin uninstall askstage@askstage`, then `claude plugin marketplace remove askstage`, then install as above. Otherwise the plugin is installed twice.
