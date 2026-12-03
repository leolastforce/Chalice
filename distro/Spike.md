trying to migrate chalice to be on stock Pi 1.7 / be a distro (so making chalice run as external extensions) kinda like lazyvim

## Run

```bash
cd distro
npm install --ignore-scripts
node harness.mjs
./run-tui.sh                # Chalice extensions only
CHALICE_BUILTINS=1 ./run-tui.sh   # plus Pi built-ins (MCP, codemode, tool-search)
```

## Right now
The 13 "extensions" work on pi 1.7 after a few adjustments from the SettingsManager method to the new pi one the "getSettings". 

- `getUsername()`
- `getHeaderBannerMode()`
- `getChaliceMemorySaving()`
- `getChaliceConversationSearch()`

## Remaining stuff from our friend deepseek's analysis over here

### Remaining gaps

1. **UI features still live in fork core.** Footer/status bar layouts, input
   indicator, onboarding, `/settings` additions, working indicator, `/delete`,
   and thinking-level cycling are not extensions yet. Pi 1.7 exposes
   `setFooter`, `setHeader`, `setEditorComponent`, `setWidget`,
   `setWorkingIndicator`, and `ctx.ui.custom`, so this is a port, not a blocker.
2. **Branding and config directory.** `piConfig` is read only from the running Pi
   package. A distro that depends on Pi cannot set `chalice`/`.chalice` without an
   upstream hook or an unsupported `PI_PACKAGE_DIR` overlay.
3. **Hashline ripgrep fallback.** `HashlineEditing` resolves
   `@earendil-works/pi-coding-agent/package.json`, which Pi's `exports` map
   blocks. This only runs when `rg` is absent from `PATH` and the agent bin
   directory.
4. **Hardcoded Pi branding in text.** SubAgents descriptions mention
   `~/.pi/agent`; paths in code mostly use `getAgentDir()`. Cosmetic, but needs a
   pass before release.
5. **Provider patches are not covered.** The `packages/ai` reasoning/encrypted
   content fixes need an authenticated run or upstream verification. They cannot
   ship as an extension.
6. **Dependency ownership.** The vendored extensions currently resolve their
   runtime dependencies from the Chalice workspace. The distro package must
   declare and install them itself.
7. **MCP decision.** Chalice's adapter and Pi's built-in MCP coexist without a
   reported conflict, but only one should own `/mcp` in the distributed config.

## rn next
rework the chalice extensions to use the new UI (setfooter and setheadaer) since they had to be custom back in 0.85.1 and getEditorComponent apparently