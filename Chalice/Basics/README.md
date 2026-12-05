> This is a chalice package, check out github.com/leolastforce/Chalice

# Basics (yes thats the extension name not an introduction.. or well it kind of is lol)

> Text past here is generated docs:

Quality-of-life commands that stock Pi 1.7 no longer ships, plus the username section in the
system prompt. Three slash commands, two settings, and the profile section in `/chalicesettings`.
Works on stock Pi and installs on its own.

## Commands

| Command | Effect |
|---|---|
| `/changename <name>` | Set the name the model addresses you by. With no argument, show the current name and whether it is sent to the model. If sending was disabled, setting a name re-enables it. |
| `/username on\|off` | Enable or disable sending the name in model requests. With no argument, show the current state. |
| `/delete` | Delete the current session file and start a new session. |

`/delete` tries the `trash` command first so the session stays recoverable, and falls back to a
plain file delete when `trash` is unavailable. If there is no session file it just starts a new
session; if Pi cancels the new session, nothing is deleted; if deletion fails, the new session
still starts and the error is reported as a warning.

## Username in the system prompt

On `before_agent_start`, when `usernameEnabled` is true and a non-empty name is set, the module
adds `Username: <name>` to `systemPromptOptions.sections.user`. Settings are read on every turn,
so toggling the name takes effect on the next request without restarting the session.

Other Chalice modules read the same value through `@leolastforce/chalice-shared`. For example,
the header screen shows `Welcome back, <name>` when this module is installed and the name is set.

## Settings

The **Profile** section of `/chalicesettings` exposes both keys when `chalice-settings` is
installed. They live under `chalice` in `~/.pi/agent/settings.json`, or in a trusted project's
`.pi/settings.json`.

| Key | Type | Default | Effect |
|---|---|---|---|
| `username` | string | unset | The name sent to the model and shown in the header. |
| `usernameEnabled` | boolean | `true` | Whether to include the name in the system prompt. |

```json
{
  "chalice": {
    "username": "Leo",
    "usernameEnabled": true
  }
}
```

The old top-level `username` and `usernameEnabled` keys are still read as a fallback. Writing a
value through `/chalicesettings` moves it into the `chalice` namespace and removes the legacy key,
so a later delete cannot resurrect it. Every write is serialized with a lock compatible with Pi's
own settings writes, then announced on `chalice:settings-changed`.

## Standalone behavior

- No other Chalice module is required. Without `chalice-settings`, the section registration is a
  no-op — use the slash commands or edit the JSON file.
- The system-prompt section is added in every Pi mode where an agent turn starts; commands are
  registered wherever Pi exposes slash commands.
- Registering the settings section is an event-bus subscription, so adding or removing other
  Chalice modules never changes how this one behaves.

## Source layout

All of it is in `index.ts`: the settings section, the three commands, the `before_agent_start`
handler, and the session-file deletion helper. There are no assets or prompts.

## Development

From the repo root:

```bash
./distro/run-tui.sh                 # launch the distro with this module
node distro/harness.mjs              # load every package alone and together
```

## License

MIT.
