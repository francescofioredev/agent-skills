#!/usr/bin/env bash
# Place flat artwork (label, sign, screen) onto a surface in a photo or generated scene. Needs ImageMagick 7.
# --quad: surface corners in scene pixels, TL, TR, BR, BL. --cylinder: wrap round a bottle; 0.5-0.7 reads as a front label.
# --light: share of the scene's own light and shadow multiplied into the art (default 0.8).
set -euo pipefail

usage="Usage: $0 <scene.png> <artwork.png> <out.png> --quad x1,y1,x2,y2,x3,y3,x4,y4 [--cylinder 0..0.95] [--feather px] [--light 0..1]"
command -v magick >/dev/null || { echo "ImageMagick 7 (magick) not found; macOS: brew install imagemagick, Linux: install ImageMagick 7 (many distros ship 6, which has no magick)" >&2; exit 2; }
if [ $# -lt 5 ]; then echo "$usage" >&2; exit 2; fi

scene="$1"; art="$2"; out="$3"; shift 3
quad=""; cyl="0"; feather="1.2"; light="0.8"
while [ $# -gt 0 ]; do
  case "$1" in --quad|--cylinder|--feather|--light) [ $# -ge 2 ] || { echo "$1 needs a value" >&2; echo "$usage" >&2; exit 2; } ;; esac
  case "$1" in
    --quad) quad="${2:-}"; shift 2 ;;
    --cylinder) cyl="${2:-}"; shift 2 ;;
    --feather) feather="${2:-}"; shift 2 ;;
    --light) light="${2:-}"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; echo "$usage" >&2; exit 2 ;;
  esac
done
for f in "$scene" "$art"; do [ -f "$f" ] || { echo "Not found: $f" >&2; exit 2; }; done
IFS=, read -r x1 y1 x2 y2 x3 y3 x4 y4 extra <<<"$quad"
if [ -z "${y4:-}" ] || [ -n "${extra:-}" ]; then echo "--quad needs 8 numbers: x1,y1,x2,y2,x3,y3,x4,y4 (TL, TR, BR, BL)" >&2; exit 2; fi
awk -v c="$cyl" 'BEGIN{ exit !(c >= 0 && c <= 0.95) }' || { echo "--cylinder must be between 0 and 0.95" >&2; exit 2; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
read -r SW SH <<<"$(magick identify -format '%w %h' "$scene")" || { echo "Cannot read scene image: $scene" >&2; exit 2; }
for v in "$x1" "$y1" "$x2" "$y2" "$x3" "$y3" "$x4" "$y4"; do
  [[ "$v" =~ ^[0-9]+$ ]] || { echo "--quad values must be non-negative integers, got '$v'" >&2; exit 2; }
done
for v in "$x1" "$x2" "$x3" "$x4"; do [ "$v" -lt "$SW" ] || { echo "--quad x $v is outside the scene width $SW" >&2; exit 2; }; done
for v in "$y1" "$y2" "$y3" "$y4"; do [ "$v" -lt "$SH" ] || { echo "--quad y $v is outside the scene height $SH" >&2; exit 2; }; done
read -r bx by bw bh <<<"$(awk -v q="$x1 $y1 $x2 $y2 $x3 $y3 $x4 $y4" 'BEGIN{ n=split(q,a," "); x0=y0=1e9; X=Y=-1e9
  for (i=1;i<=n;i+=2){ if(a[i]<x0)x0=a[i]; if(a[i]>X)X=a[i]; if(a[i+1]<y0)y0=a[i+1]; if(a[i+1]>Y)Y=a[i+1] }
  printf "%d %d %d %d", x0, y0, X-x0+1, Y-y0+1 }')"

# Work at twice the target size so the perspective resample stays sharp.
magick "$art" -alpha set -resize "$((bw * 2))x$((bh * 2))" "$work/art.png"

if awk -v c="$cyl" 'BEGIN{ exit !(c > 0) }'; then
  # Inverse map of a wrap round a cylinder: output x = R*sin(arc/R), so arc = R*asin(x/R); same model as strip-wrapping a label in SVG.
  read -r AW <<<"$(magick identify -format '%w' "$work/art.png")"
  read -r R VW <<<"$(awk -v c="$cyl" -v w="$AW" 'BEGIN{ t=c*3.14159265/2; r=(w/2)/t; printf "%.4f %d", r, 2*r*sin(t) }')"
  magick "$work/art.png" -virtual-pixel transparent -channel RGBA \
    -fx "xo=i-w/2; abs(xo)>=$R*sin((w/2)/$R) ? 0 : p{$R*asin(xo/$R)+w/2, j}" +channel \
    -gravity center -crop "${VW}x+0+0" +repage "$work/art.png"
fi

read -r AW AH <<<"$(magick identify -format '%w %h' "$work/art.png")"
magick "$work/art.png" -virtual-pixel transparent -define "distort:viewport=${SW}x${SH}+0+0" \
  -distort Perspective "0,0 $x1,$y1  $AW,0 $x2,$y2  $AW,$AH $x3,$y3  0,$AH $x4,$y4" +repage \
  -channel A -blur "0x$feather" +channel "$work/warp.png"

# Light pass: column shading sampled from the surface's top and bottom margins, so print already on the surface does not leak in.
band=$(( bh / 12 > 2 ? bh / 12 : 2 ))
magick "$scene" -crop "${bw}x${band}+${bx}+${by}" +repage \( "$scene" -crop "${bw}x${band}+${bx}+$((by + bh - band))" +repage \) -append \
  -colorspace Gray -resize "${bw}x1!" -blur "0x$(( bw / 40 + 1 ))" -resize "${bw}x${bh}!" "$work/shade.png"
mean="$(magick "$work/shade.png" -format '%[fx:mean]' info:)"
read -r gain offset <<<"$(awk -v k="$light" -v m="$mean" 'BEGIN{ if (m < 0.01) m = 0.01; printf "%.5f %.5f", k/m, 1-k }')"
magick -size "${SW}x${SH}" xc:white \( "$work/shade.png" -evaluate Multiply "$gain" -evaluate Add "$offset" \) \
  -geometry "+${bx}+${by}" -composite -colorspace sRGB "$work/shade-full.png"
magick \( "$work/warp.png" -alpha off \) "$work/shade-full.png" -compose Multiply -composite \
  \( "$work/warp.png" -alpha extract \) -compose CopyOpacity -composite "$work/lit.png"

magick "$scene" "$work/lit.png" -compose Over -composite "$out"
echo "$out"
