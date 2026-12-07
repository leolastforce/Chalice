#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
args=(
	--offline
	--no-session
	--no-context-files
	--agent-dir /tmp/opencode/chalice-tui-agent
)
# Default to the distro's own extension set. Set CHALICE_BUILTINS=1 to keep
# Pi's other built-in extensions (codemode, tool-search) stay off. Its built-in MCP
# support is loaded explicitly: --no-extensions also disables built-ins, but an
# explicit -e path still loads, so this keeps MCP and nothing else.
if [[ "${CHALICE_BUILTINS:-0}" != "1" ]]; then
	args+=(--no-extensions -e builtin:mcp)
fi
exec "$root/distro/node_modules/.bin/pi" "${args[@]}" \
	-e "$root/Chalice/HashlineEditing" \
	-e "$root/Chalice/CodeIndex" \
	-e "$root/Chalice/PermissionModes" \
	-e "$root/Chalice/ActiveTask" \
	-e "$root/Chalice/TestMethods" \
	-e "$root/Chalice/HeaderFull" \
	-e "$root/Chalice/WebAccess" \
	-e "$root/Chalice/ModelSelector" \
	-e "$root/Chalice/UndoRedo" \
	-e "$root/Chalice/SubAgents" \
	-e "$root/Chalice/Memory" \
	-e "$root/Chalice/ConversationHistory" \
	-e "$root/Chalice/OutputDigest" \
	-e "$root/Chalice/Basics" \
	-e "$root/Chalice/Themes" \
	-e "$root/Chalice/Settings" \
	-e "$root/Chalice/StatusLine" \
	"$@"
