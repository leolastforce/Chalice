<p align="center">
  <a href="https://github.com/leolastforce/chalice">
    <img alt="Chalice" src="./assets/ChaliceLogo.png" width="950">
  </a>
</p>

<p align="center">
  <a href="https://discord.gg/4Ks7m95EKP" target="_new"><img src="https://img.shields.io/badge/Discord-5865F2?style=flat&colorA=222222&logo=discord&logoColor=white" alt="Chalice Discord"></a>
  <a href="https://leolastforce.github.io/Chalice/" target="_new"><img src="https://img.shields.io/badge/Documentation-CB3837?style=flat&colorA=222222&logo=github&logoColor=white" alt="Documentation"></a>
</p>

<div align="center">
    An opinionated and unified bundle of extensions for the Pi agent harness
  <br>
  <br>
</div>

> Thank you for showing up, this is the release of... this. Pretty long history, if you're wondering why there are 306 contributors and 7,000 Commits, it's because I cloned the pi monorepo originally 4 months ago. I know, genius behaviour. Anyways, the real count is 415 commits from both my 2 accounts. I started pretty clueless on this whole agentic thing past the "just use opencode" and got curious and decided to do this under the cope of "it's to quicken up the development process of my game, trust.." Yea, no. Regardless, I'm back on track for it now (does anyone catch the reference?), 96 days later sure. It's been fun, and I am somehow _still clueless_, but I do think this can be a meaningful contribution to the Pi ecosystem. Kinda aimed to make this the "lazyvim" equivalent, and I unironically use astrovim so idk. I'm talking too much now lol-   

| Generic screenshot | Undo/Redo diff view |
|:---|:---------------|
| <img width="1920" height="1080" alt="Compact welcome banner" src="assets/genericscreenshot1.png" /> | <img width="1920" height="1080" alt="Undo / redo diff view" src="assets/diffviewscreenshot.png" /> |
| UI of chalice when it was a hard fork of pi ("ogchalice". See branch ogchalice) | Showcase: _(UndoRedo, Semantic Search, Header customization)_ (pi 1.10.0)|
| <img width="1920" height="1080" alt="The old chalice UI back when it was a hard fork of the pi coding agent" src="assets/ogchalice.png" /> | <video controls src="https://github.com/user-attachments/assets/3d8fa18e-8521-4932-a3ea-fb4821eaaaa5" title="Showcase of UndoRedo, Mode workflow, Semantic search, Settings showcase via header customization"></video> |

- **Control**: Permission modes, planning, undo/redo, steering.
- **Looks**: It all comes together instead of looking like well... a bunch of different extensions
- **Quality of Life**: Memory, Session searches, Session commands, etc...
- **Token efficiency**: Semantic search, anchor-based editing, output truncation.
- **Workflow**: Focused on prompt → edit → answer rather than unnecessary autonomy or long lived goals.
- _Mix and match_: Install and remove whichever modules you don't like, each work by themself and don't have dependencies on others (see # Structure)

<br>

# Installation
You need Pi beforehand for obvious reasons. After:

- Installer command: <br>
```npx @leolastforce/chalice-cli install```

You will be greeted by this an interactive screen where you can uncheck modules you may not want (the features are split across extensions), then confirm your installation
<img alt="Installer screen reference screenshot" src="./assets/chalice-cli-installer.png" width="500">

- If you want to install / remove specific modules a lot, install the module manager itself: <br>
```npm install -g @leolastforce/chalice-cli```

- If you are an extraterrestrial being, please use telepathyPM instead: <br>
```gloop glop glip gloop gloop chalice```

_# Summary / Quick start_
Installation: ```npx @leolastforce/chalice-cli install```

_Main things this includes: undo system, memory system, agent modes / execution policies, and other essentials, and some ui stuff (see # features)_

- /chalicesettings - open the chalice settings
- Documentation: scroll down to # Documentation section of the README, or go to this website: ```https://leolastforce.github.io/Chalice/```

Keybinds you should know:
- Alt + P - change execution policy (Project Auto, YOLO, Ask)
- Alt + M - change agent mode _(Build vs plan (labelled as Act vs Plan))_
- Not going to mention the Pi stuff but yea.

New to Pi ? Some extensions I reccomend on top (and in general):
- pi-slate (really cool ui if you like pretty, especially their sidebar and tool calls)
- billion-context (context optimization extension)

Okay that's it thank you bye

# Features

## Main features
- Memory
- Past conversation search
- Semantic File Indexing
- Undo / Redo tracking system for files
- Agent Modes _(Alt + m to cycle)_
  - **Act** - The default agent loop mode, the agent is well.. normal
  - **Plan** - The agent defines a plan and prompts you to accept the plan after you review it, you can then accept the plan for the agent to execute.

- Execution Policies _(Alt + p to cycle)_
  - **Project Auto** - Full permissions for the agent in the current directory
  - **Ask** - Asks you to confirm bash, edit, write, and other mutating calls
  - **YOLO** - The agent has no sandbox / restrictions at all. "fuck it we ball" mode

- Sub-agents
- Web Search
- Anchor Based Editing
- Active task (Agent status on what the agent is currently doing)

## Other
- Appearance:
  - 17 Themes
  - Status bar modes & Layouts
  - Welcome banner modes (Minimal, Simple, Full, None (/settings -> Welcome Banner type))
  - Displayed status bar stats visibility (/settings -> Below input bar stats)
- Username reference - What the agents and other features refer to you as (disable in /settings).
- Tool output truncation, anchor based editing, semantic searching, etc. All contribute to optimising token usage, and the Pi agent loop is naturally minimal as well. If you're all in on context optimization consider getting something like Billion-context

# Credits
Chalice is made by leolastforce along with the forking and editing of a collection of open-source repos to make this work! Huge credits should go towards them: <br>

- Yueby - Undo/Redo
- Chiyu Hao - Semantic file indexing
- "Dwsy" - Model Selector Information
- Nico Bailon - Subagents (and the MCP in ogchalice)
- Tian Zuo - Web search related tools
- The "pi-hashline-edit-pro" team (Copyright authors are RimuruW and Yugimob)

See [CREDITS.md](CREDITS.md) for more details. If I missed you, please notify me

# Supporting
- ... Starring the repo and sharing it with your friends is greatly (somewhat) appreciated, suggestions are amazing, but the best thing you can do: Is simply use Chalice! (... I didn't know what else to say, but yea I would go crazy if I saw someone use Chalice that I didn't know lol).
- Thanks for reading the README, but in the future, probably don't go around reading every single README just because it's called README and you're trying to be nice, but... We do need more people like you! 
- And of course, contributions and bug fixes of any kind are always welcome, feature requests too. Any form of feedback basically :>

Have a good day, -Leo out

# Documentation
https://leolastforce.github.io/Chalice/

# Undo / redo

## Overview on how undo / redo works

Undo and redo works by tracking user prompt cycles, when a cycle changes files, a snapshot is saved about which files belong to that conversation turn.
- When in a git repository, it tracks changes and normal files that are not ignored, which includes changes made by shell commands, which is the main differentiator.
- When it ISN'T in a git repository, Chalice only snapshots paths that were directly used by Chalice's edit tools; edit, write, which means shell created files and edits are not covered, you will get a notice though.

## Confirmation UI
When running the undo/redo commands, before changes are applied, a confirmation UI will pop up

Notes:
- An empty diff (the workspace already matches the target snapshot) skips it
- In non-git mode the preview is scoped to the checkpoint's explicit paths, which is exactly what a restore would touch. Paths outside that scope are neither previewed nor restored.
- If the diff cannot be built, or the host has no interactive UI, the restore continues with a warning instead
- /tree navigation does not prompt the confirmation UI

## Dirty guard

Before restoring, there is a check for non snapshotted changes that could be overwritten, if there are, the redo is blocked.

## Session tree

A relatively simple thing to account for if you've used Pi in the past to get in your head: Undo / Redo are linked to the session tree (/tree or Esc + Esc quickly), meaning _moving to another point in the thread restores the workspace state snapshot associated with it_.

# Subagents

## Overview on how subagents works
A subagent is a separate Chalice instance which is given a specific task, probably by the main agent. The session you are currently in is in charge of it, and chooses whether to delegate, what task to give the child, and of course what to do with the result.

## "Agents"
An agent is literally a markdown file which has a system prompt and settings (optional), for example it's name, tools, and model.

These are the built in subagents meant for common jobs:
- The "scout" - Maps relevant files, code paths, and risks
- The "worker" - Literally just an implementer for assigned changes
- The "reviewer" - It's in the name (checks changes and reports problems)
- The "oracle" - Peer pressure final boss, challenges whatever is assigned (for example a plan) without editing files
- The "researcher" - Gathers external information, which needs web tools available in the child session (the child being the subagent).

## Workflows
So for example, you are making a change that needs more than one pass, a pattern could be: 

clarify then to scout then to worker then to reviewers then to worker

> The parent can do independent tasks at the same time, or also wait for a result before starting the next. Worktree isolation could give writing children seperate Git worktrees when changes in parallel should not share the same files, which I like to do!

## Background work
Subagents running in the background _continue even after the main agent finishes a prompt cycle / returns control_. They report their status and result back to the session that started them, so you can inspect a run or its transcript, send feedback / guidance, or simply just stop it.

## Something to note
Agents using... subagents is not automatic and I hope you know that, asking for subagents or giving them a task several steps, does not mean the main agent should launch one, so.. You should give the main agent clear instructions when you DO want it to delegate.

_Example_
> Have a scout inspect the change, ask worker to implement it, then have reviewer check the result

Conclusion: Subagents make you feel productive and cool and they are also useful so... Why not use them? (but make sure to actually use them when they are.. Useful, otherwise it's counter-intuitive)

## Missions
A mission is a record that is saved for a piece of delegated work. It gives related runs one place to live, so you can basically see _what the work was for, which runs were part of it, and what they produced_.

For example, you ask Chalice to like I don't know investigate a bug, implement a fix, and review it, that / those runs can belong to the same "mission", later, you can look up the mission to find the runs and their results instead of piecing them together from old chat messages.

A mission (can) also keep decisions and delivery links, for example pull requests or automated test or build results. Saving a "mission" does not mean the work will continue by itself and if a run stops or needs a decision, you need to resume it or respond.

TLDR: Missions are project management layer for subagents.

# Semantic file indexing

## What does semantic file indexing refer to in Chalice?
Semantic indexing helps the agent find code by describing what it does, in scenarios where the agent might not know the exact filename or identifier. For example, the agent might search "the code that retries failed embedding requests" instead of guessing the function name.

It's an alternative option to the ordinary search tools, it's tool call is semantic_code_search.

## How the index is built
When indexing is turned on, Chalice finds eligible projects files (see ## Which files are ignored for details), divides their content into "chunks", and sends each "chunk" to your configured embedding provider. 

When the search happens, Chalice embeds that query with same provider and looks for chunks with similar vectors. The file path, line range, and short code snippet is then returned as the result from the tool.

> Supported providers for semantic file as of right now (feel free to request more in a github issue!):
- Voyage AI (Reccomended, considered to have the greatest indexing models overall.)
- Openrouter (Generally perfectly fine and easy to set up)
- Local OpenAI-compatible embeddings (See ## OpenAI-compatible embeddings provider information subcategory)
- Custom OpenAI-compatible embeddings (any `/v1/embeddings` endpoint, set up in `/chalicesettings` -> Code index)

## Which files are indexed and how to explicitly ignore files?
Each file that is included in the list below will not be indexed:

- Git's ignore rules when the project is a Git repo
- Entries in ```.indexignore```
- Entries in ```.contextignore```
- Configured excluded directories, such as ```node_modules``` and ```dist```

Additionally, it is checked if a file is binary, oversized (768 KiB+), and files matching known secret filename or content patterns for privacy. Change this in `/chalicesettings` -> Code index.

## How does index updating work?
Alright so, you've indexed your project, and now you've added new changes, now what?

When indexing is enabled, a file watcher will update the index as files change. Small changes can be embedded automatically, but if many changes arrive together (common), the automatic embedding pauses and you will be notified to run /index update.

## Tags
Tags let you filter semantic search results by project area without rebuilding the index.

```.index_tag``` files let you label directories so that you can filter search results. The tags are manually inputed and inherited from parent directories. Okay an example: a test tag in ```test/.index_tag``` applies to files under ```tests/```

Use ```exclude_tags``` to in turn remove tagged areas while still leaving untagged files eligible, use ```include_tags``` to restrict results to files with at least one listed tag.

Tag changes take effect at the tool call time so you do not need to reindex. Run /index tags to see tags.
## Costs and provider
You will get an estimated token cost with the configured provider so you don't get caught offguard, for most repos, expect this to be dirt cheap, typically landing between 0.01 to 0.05$. If the provider remote's pricing is unknown, you'll just get an estimate in tokens instead.

The first time you enable indexing with a remote provider, Chalice will ask you to confirm that the code chunks can be sent to that provider, and local embeddings do not require an API key or send requests to a remote provider, so you will not be prompted. This is just a light privacy check <3

## OpenAI-compatible embeddings provider information
I wanted to clarify on how the OpenAI-compatible provider worked as an option since it doesn't work out of the box.
The local option connects to an embedding server running on your machine. It uses an OpenAI-compatible embeddings API, so the server needs to accept `POST /v1/embeddings` requests and return embedding vectors in the OpenAI response format. So, Chalice uses the server, and doesn't download or do anything from you.

The default endpoint is `http://127.0.0.1:11434/v1/embeddings` with the model `nomic-embed-text`, which works with a compatible local setup such as Ollama. Make sure the server is running and the model is available before indexing. You can change the endpoint and model in `/chalicesettings` -> Code index.

The local provider needs no API key and makes embedding requests to the configured local endpoint instead of a remote provider. The index and vectors are stored locally too. The separate `custom` provider can also connect to an OpenAI-compatible endpoint; configure its base URL, model, and API key environment variable in `/chalicesettings` -> Code index.

## Other
- The semantic index is stored in ~/.pi/agent/code-index/indexes/<project-hash>/ by default

# Memory

## Overview on how memory works in chalice
Similar and inspired to the ChatGPT cross conversation memory feature, Chalice has a memory system to retain useful information like preferences personality and general facts, also having project directory specific memories for workflows.

- Global memories are available everywhere, this is the main thing
- Project memories are specifically for the current working directory
> Memory saving is enabled by default, change it in /chalicesettings -> Memory -> Memory saving

## Where and how are the memories stored?
By default memories are stored locally in ~/.pi/agent/memory/ using one JSON file per "memory"

Memories have these fields:
- Id - randomly generated UUID to identify the memory and it is also the file name(.json file extension)
- Text (the actual memory)
- Scope (Project vs global)
- Project (if scope is project, this is the hash of the directory's path)
- Created at - Creation date (format: year-month-dayofmonthThour:minute:seconds.millisecondsZ Z meaning UTC).
- Updated at - Last update date (format is the same as Created at)

An example memory looks like this:

```json
   {
     "id": "550e8400-e29b-41d4-a716-446655440000",
     "text": "Do this thing after that thing",
     "scope": "project",
     "project": "a-sha256-hash-of-the-working-directory-path",
     "createdAt": "2026-07-20T12:00:00.000Z",
     "updatedAt": "2026-07-20T12:00:00.000Z"
   }
 ```

## The /memory command and arguments
- /memory - lists the memories and show which are included in context
- /memory delete <id> - Delete memory by id
- /memory private on/off - Stop or let chalice from using saved memories in model requests for the current session, when it's on the agent can't use the memory tool AND the search past conversations tool.

> Regarding private mode, if it was enabled at any point, that session is excluded from future
   conversation-history searches, even AFTER it’s turned off. Also private mode isn't the incognito of coding agents it still saves the session... Could be interesting?

## How memories reach the model and limits
- The limit to what memories reach the model is either 40 different memory entries or 16,000 serialized JSON bytes. 
- Priority for memories is given to project scope memories, and, within each scope, the most recently updated memories take priority

# Conversation Search Tool

## Overview on the conversation search tool
The conversation search tool is a tool to let Chalice search through other conversations based on keywords, useful when going in par with the memory tool. Basically this is another tool to interconnect the threads together.

Something pretty important to note is that it is specific to the current project by default, but it is possible to search globally with appropriate parameter.

## How does the conversation search tool tool work
The tool is to be called with a search query, then "Chalice":

1. Finds eligible local session files (Filtered: Current session, forked sessions, private mode sessions).
2. The query is then matched, the results are ranked by coverage, the phrase match, and how close matching words are to one-another.
3. Returns the matching messages along with the surrounding context (the excerpt), a reference the agent can use to read a larger excerpt

> Excerpt is a word half of us don't know, and it means "An excerpt is a short part, passage, or quote taken from a longer written work, speech, film, or piece of music."

## Limits to the search tool
 - 5 seconds for discovering and scanning session files.
 - 64 MiB of session files scanned per search.
 - 8 MiB maximum per session file
 - 1 MiB maximum per line in a session file; files with larger lines are skipped.
 - 10,000 session files maximum during discovery.
 - 16,000 JSON bytes maximum in the returned result.
 - 5 results by default, configurable by the agent up to 50.

If a search's scan limit is reached, the tool returns that the search was incomplete, no results.

## Parameters to the conversation search tool the agent can call
**The "action" field**
The tool is called with an action either being search or read.
- Search is the thing this documentation has mostly been covering and is self explanatory
- Read is the action to call to get the larger excerpt from a previous search action result

**The "limit" field**
It is simply the maximum number of search results returned, the max is 50, if left out, the default is 5 results

**The "query" field**
It's the query field

**The "after" and "before" fields**
Start date / time for a search and it's in ISO format. These are both two different fields by the way.

**The "scope" field**
By default the scope is to the sessions in the current project, the agent can set it to "all" for cross project searches.

**The "reference" field**
Required if the action is "read", when the agent finds a conversation from the search action, it gets a reference to the matching excerpt. It can then pass that reference back to read more of the conversation around the excerpt.
