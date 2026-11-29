#!/usr/bin/env bash
# install.sh [--global | <project-dir>]
#   <project-dir>  copy the kit into an existing project (default: current directory)
#   --global       install agent + skills for every project, kit files in ~/.config/opencode/editor-kit
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ "${1:-}" = "--global" ]; then
  CFG="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
  mkdir -p "$CFG/agents" "$CFG/skills" "$CFG/editor-kit"
  cp "$HERE/.opencode/agents/editor.md" "$CFG/agents/editor.md"
  cp -R "$HERE/.opencode/skills/." "$CFG/skills/"
  cp -R "$HERE/scripts" "$HERE/templates" "$HERE/reference" "$CFG/editor-kit/"
  echo "Installed globally to $CFG (kit files in $CFG/editor-kit)."
else
  DEST="${1:-$PWD}"
  mkdir -p "$DEST/.opencode"
  cp -R "$HERE/.opencode/." "$DEST/.opencode/"
  cp -R "$HERE/scripts" "$HERE/templates" "$HERE/reference" "$DEST/"
  [ -f "$DEST/AGENTS.md" ] || cp "$HERE/AGENTS.md" "$DEST/AGENTS.md"
  echo "Installed into $DEST"
fi
echo "Next: bash scripts/setup.sh  (checks Node 22+, FFmpeg, and installs the official HyperFrames skills)"
echo "Then run: opencode   and press Tab to pick the 'editor' agent."
