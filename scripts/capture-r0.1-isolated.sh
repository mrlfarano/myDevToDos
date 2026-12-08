#!/usr/bin/env bash
# Capture R0.1 isolated launch profile smoke (requires claude on PATH).
set -euo pipefail
PREP=$(mktemp -d)
trap 'rm -rf "$PREP"' EXIT
mkdir -p "$PREP/.claude"
printf '%s\n' '{"permissions":{"disableSkillShellExecution":true}}' > "$PREP/.claude/settings.json"
printf '{}\n' > "$PREP/.mcp.json"
OUT="${1:-docs/research/R0.1-isolated-smoke-log.txt}"
cd /tmp
CLAUDE_CONFIG_DIR="$PREP" claude -p 'Reply with exactly: smoke-isolated' \
  --verbose --output-format stream-json --max-turns 1 \
  --settings "$PREP/.claude/settings.json" \
  --disallowedTools WebFetch --disallowedTools WebSearch 2>&1 |
  rg '"type":"result"' | tail -1 > "$OLDPWD/$OUT"
echo "Wrote $OUT"