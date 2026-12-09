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

- The plugin's release tree carries no marketplace of its own. The marketplace's AskStage entry reads the `release` branch of the AskStage repository, which holds the built plugin, one commit per version.
- The skill keeps its name, `askstage:askstage`: it is the plugin's name, not the marketplace's.

## What can go wrong

- **The plugin is not found.** `/plugin install askstage@mrbogomips` says the plugin is not found when the `mrbogomips` marketplace was not added on this machine, or was added before it listed AskStage and has not been updated since. Add it, or update it (`claude plugin marketplace update mrbogomips`), then install again. The marketplace has listed AskStage since version 1.0.0; its entry reads the `release` branch.
- **The install cannot clone the repository.** The marketplace's entry reads the AskStage repository on GitHub, which is public: the install needs no GitHub account or access of its own, only a connection to GitHub. A clone that fails is usually a network or proxy problem between the machine and GitHub.
