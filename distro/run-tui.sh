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
	-e "$root/Chalice/HashlineEditing/index.ts" \
	-e "$root/Chalice/CodeIndex/index.ts" \
	-e "$root/Chalice/PermissionModes/src/index.ts" \
	-e "$root/Chalice/ActiveTask/index.ts" \
	-e "$root/Chalice/TestMethods/index.ts" \
	-e "$root/Chalice/HeaderFull/src/index.ts" \
	-e "$root/Chalice/WebAccess/index.ts" \
	-e "$root/Chalice/ModelSelector/model-selector-x.ts" \
	-e "$root/Chalice/UndoRedo/index.ts" \
	-e "$root/Chalice/SubAgents/index.ts" \
	-e "$root/Chalice/Memory/index.ts" \
	-e "$root/Chalice/ConversationHistory/index.ts" \
	-e "$root/Chalice/Basics/index.ts" \
	-e "$root/Chalice/Themes/index.ts" \
	-e "$root/Chalice/Settings/index.ts" \
	-e "$root/Chalice/StatusLine/index.ts" \
	"$@"
