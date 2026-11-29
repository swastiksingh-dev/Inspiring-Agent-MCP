#!/usr/bin/env bash
# analyze-video.sh <video> [outdir]
# Metadata, scene-cut timestamps, contact sheet, and loudness for a reference or source video.
# Requires: ffmpeg, ffprobe. Python3 + Pillow is optional (for the sheet labels).
set -euo pipefail

IN="${1:?usage: analyze-video.sh <video> [outdir]}"
OUT="${2:-./analysis/$(basename "${IN%.*}")}"
mkdir -p "$OUT"

echo "== Metadata =="
ffprobe -v error -show_entries format=duration,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels \
  -of default=nw=1 "$IN" | tee "$OUT/metadata.txt"

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")

echo
echo "== Scene cuts (threshold 0.30) =="
ffmpeg -hide_banner -loglevel info -i "$IN" -vf "select='gt(scene,0.30)',showinfo" -vsync vfr -f null - 2>&1 \
  | grep -o 'pts_time:[0-9.]*' | sed 's/pts_time://' | tee "$OUT/scene-cuts.txt" || true
echo "(lower the threshold to 0.15 for softer cuts such as dissolves)"

echo
echo "== Contact sheet (one frame per ~3s) =="
STEP=3
ffmpeg -v error -y -i "$IN" -vf "fps=1/${STEP},scale=320:-1,tile=4x6" -frames:v 1 "$OUT/contact-sheet.png"
echo "$OUT/contact-sheet.png  <- LOOK AT THIS"

echo
echo "== Loudness =="
if ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "$IN" | grep -q audio; then
  ffmpeg -i "$IN" -af ebur128=peak=true -f null - 2>&1 | grep -A12 "Summary" | tee "$OUT/loudness.txt"
else
  echo "no audio stream"
fi

echo
echo "== Dominant colours (first frame and middle frame) =="
for T in 0.5 "$(python3 -c "print(float('$DUR')/2)")"; do
  ffmpeg -v error -y -ss "$T" -i "$IN" -frames:v 1 "$OUT/frame_${T}.png"
done
python3 - "$OUT" <<'PY' || true
import sys, glob
try:
    from PIL import Image
except ImportError:
    print("Pillow not installed; skipping palette"); sys.exit(0)
for f in sorted(glob.glob(sys.argv[1] + "/frame_*.png")):
    im = Image.open(f).convert("RGB").resize((64, 36))
    q = im.quantize(5).convert("RGB")
    cols = sorted(q.getcolors(), reverse=True)
    print(f.split("/")[-1], ["#%02x%02x%02x" % c for _, c in cols])
PY
echo
echo "Done. Outputs in $OUT"
