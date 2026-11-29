#!/usr/bin/env bash
# setup.sh - check prerequisites and install the official HyperFrames skills.
set -uo pipefail
ok(){ echo "  [ok] $1"; }; bad(){ echo "  [!!] $1"; }
echo "Checking prerequisites..."
if command -v node >/dev/null; then
  MAJ=$(node -p "process.versions.node.split('.')[0]")
  [ "$MAJ" -ge 22 ] && ok "Node $(node -v)" || bad "Node $(node -v) found, HyperFrames needs 22+"
else bad "Node.js missing (need 22+)"; fi
command -v ffmpeg >/dev/null && ok "ffmpeg" || bad "ffmpeg missing"
command -v ffprobe >/dev/null && ok "ffprobe" || bad "ffprobe missing"
command -v python3 >/dev/null && ok "python3 (optional, for QA contact sheets)" || bad "python3 missing (optional)"
echo
read -r -p "Install the official HyperFrames skills now (npx skills add heygen-com/hyperframes)? [y/N] " A
if [[ "${A:-n}" =~ ^[Yy]$ ]]; then npx skills add heygen-com/hyperframes --full-depth --yes; fi
echo
echo "Next: cd into your project and run  opencode  then press Tab to select the 'editor' agent."
