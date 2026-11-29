#!/usr/bin/env bash
# qa-frames.sh <rendered.mp4> [outdir] [times...]
# Pulls QA stills from a rendered video and builds a labelled contact sheet.
# With no times given, samples every 2 seconds plus the final frame.
# Example: qa-frames.sh out.mp4 ./qa 0.1 5.5 12 71.9
set -euo pipefail

IN="${1:?usage: qa-frames.sh <video> [outdir] [times...]}"
OUT="${2:-./qa}"
shift $(( $# >= 2 ? 2 : $# )) || true
mkdir -p "$OUT"
rm -f "$OUT"/qa_*.png

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
TIMES=("$@")
if [ ${#TIMES[@]} -eq 0 ]; then
  TIMES=($(python3 - "$DUR" <<'PY'
import sys
d=float(sys.argv[1]); t=0.1; out=[]
while t < d: out.append(f"{t:.2f}"); t+=2.0
out.append(f"{max(d-0.1,0):.2f}")
print(" ".join(out))
PY
))
fi

i=0
for T in "${TIMES[@]}"; do
  i=$((i+1))
  ffmpeg -v error -y -ss "$T" -i "$IN" -frames:v 1 "$OUT/qa_$(printf '%03d' $i)_${T}s.png"
done
echo "Wrote $i stills to $OUT"

python3 - "$OUT" <<'PY'
import sys, glob, os
try:
    from PIL import Image, ImageDraw
except ImportError:
    print("Pillow missing: view stills individually."); sys.exit(0)
files = sorted(glob.glob(os.path.join(sys.argv[1], "qa_*.png")))
if not files: sys.exit(0)
W, cols = 480, 4
thumbs = []
for f in files:
    im = Image.open(f).convert("RGB"); h = int(im.height * W / im.width)
    im = im.resize((W, h)); d = ImageDraw.Draw(im)
    label = os.path.basename(f).split("_", 2)[2].replace(".png", "")
    d.rectangle([0, 0, 90, 18], fill=(0, 0, 0)); d.text((4, 3), label, fill=(255, 255, 255))
    thumbs.append(im)
rows = (len(thumbs) + cols - 1) // cols
H = thumbs[0].height
sheet = Image.new("RGB", (W * cols, H * rows), (20, 20, 20))
for n, im in enumerate(thumbs):
    sheet.paste(im, ((n % cols) * W, (n // cols) * H))
p = os.path.join(sys.argv[1], "contact-sheet.png"); sheet.save(p); print("Contact sheet:", p)
PY
