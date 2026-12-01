#!/usr/bin/env bash
# Render SVG marks into one PNG proof sheet: sizes, light/dark, one-colour, blur. Needs ImageMagick 7.
# Usage: logo-sheet.sh <out.png> <mark.svg> [more.svg ...]
set -euo pipefail

if [ $# -lt 2 ]; then echo "Usage: $0 <out.png> <mark.svg> [more.svg ...]" >&2; exit 2; fi
command -v magick >/dev/null || { echo "ImageMagick 7 (magick) not found; macOS: brew install imagemagick, Linux: install ImageMagick 7 (many distros ship 6, which has no magick)" >&2; exit 2; }

out="$1"; shift
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
LIGHT="#ffffff"; DARK="#161616"; T=150

tile() { # <src.png> <size> <bg> <label> <dest> [nearest-upscale-factor]
  local src="$1" size="$2" bg="$3" label="$4" dest="$5" up="${6:-1}"
  local img="$work/t_$RANDOM$RANDOM.png"
  magick "$src" -resize "${size}x${size}" "$img"
  if [ "$up" -gt 1 ]; then magick "$img" -filter point -resize "$((up * 100))%" "$img"; fi
  magick -size "${T}x${T}" "xc:$bg" "$img" -gravity center -composite \
    -gravity south -fill "#888888" -pointsize 11 -annotate +0+3 "$label" "$dest"
}

rows=()
i=0
for svg in "$@"; do
  i=$((i + 1)); base="$work/m$i"
  # ImageMagick cannot resolve currentColor, so render a copy with it set to black.
  sed 's/currentColor/#000000/g' "$svg" > "$base.svg"
  # Density that rasterises the longest viewBox side to about 1024px, not tens of thousands.
  dim="$(grep -o 'viewBox="[^"]*"' "$base.svg" | head -1 | awk -F'[" ]+' '{w=$4; h=$5; print (w>h?w:h)}')"
  density="$(awk -v d="${dim:-0}" 'BEGIN{ if (d<=0) print 300; else { x=96*1024/d; if (x<10) x=10; if (x>2400) x=2400; printf "%d", x } }')"
  magick -background none -density "$density" "$base.svg" -trim +repage -resize 512x512 "$base.png"
  magick "$base.png" -channel RGB -evaluate set 0 +channel "$base-black.png"
  magick "$base.png" -channel RGB -evaluate set 100% +channel "$base-white.png"
  magick "$base.png" -background "$LIGHT" -flatten -colorspace Gray -blur 0x6 "$base-blur.png"
  n=0; tiles=()
  add() { n=$((n + 1)); tile "$@" "$work/r${i}_$n.png" "${extra:-1}"; tiles+=("$work/r${i}_$n.png"); }
  extra=1 add "$base.png" 128 "$LIGHT" "128 light"
  extra=1 add "$base.png" 64 "$LIGHT" "64"
  extra=1 add "$base.png" 32 "$LIGHT" "32"
  extra=1 add "$base.png" 16 "$LIGHT" "16"
  extra=6 add "$base.png" 16 "$LIGHT" "16px x6"
  ondark="$base.png"; grep -q currentColor "$svg" && ondark="$base-white.png"
  extra=1 add "$ondark" 128 "$DARK" "128 dark"
  extra=1 add "$ondark" 32 "$DARK" "32 dark"
  extra=1 add "$base-black.png" 128 "$LIGHT" "1-colour black"
  extra=1 add "$base-white.png" 128 "$DARK" "1-colour white"
  extra=1 add "$base-blur.png" 128 "$LIGHT" "squint (blur)"
  magick "${tiles[@]}" +append "$work/row$i.png"
  magick "$work/row$i.png" -gravity northwest -background "#eeeeee" -splice 0x18 \
    -fill "#333333" -pointsize 13 -annotate +6+2 "$(basename "$svg")" "$work/row$i.png"
  rows+=("$work/row$i.png")
done

magick "${rows[@]}" -background "#eeeeee" -append "$out"
echo "$out"
