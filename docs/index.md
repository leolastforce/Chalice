# Welcome to the chalice documentation website!

# Installation
You need Pi beforehand for obvious reasons. After:

- Install all chalice modules: <br>
```npx @leolastforce/chalice-cli install```

> If you want to install / remove specific modules

- Install the manager: <br>
```npm install -g @leolastforce/chalice-cli```

- If you are an extraterrestrial being, please use telepathyPM instead: <br>
```gloop glop glip gloop gloop chalice```

# Features

## Main features
- Memory
- Past conversation search
- Semantic File Indexing
- Undo / Redo tracking system for files
- Permission Modes:
  - **Build** - Full permissions for the agent in the current directory
  - **Plan** - The agent defines a plan and prompts you to accept the plan after you review it, you can then accept the plan for the agent to execute.
  - **Ask** - Asks you to confirm bash, edit, write, and other mutating
  - **YOLO** - The agent has no sandbox / restrictions at all. "fuck it we ball" mode
- Sub-agents
- Web Search
- Anchor Based Editing
- Active task (Agent status on what the agent is currently doing)

## Other
- Appearance & Appearance Customisation:
  - Themes
  - Status bar modes & Layouts
  - Status bar Position & optional line border setting
  - Welcome banner modes (Minimal, Full, none (/settings -> Welcome Banner type))
  - Displayed status bar stats visibility (/settings -> Below input bar stats)
  - Input indicator
  - Bar animation when agent is running
- Username reference - What the agents and other features refer to you as (disable in /settings).
- Tool output truncation, anchor based editing, semantic searching, etc. All contribute to optimising token usage - alongside the Pi agent loop.