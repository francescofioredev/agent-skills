#!/usr/bin/env python3
"""Build a new weight from a family's official masters, then check it against the parent.

  python font-weight.py instance <regular> <heavy> --t 0.28 --out NewFace-Regular.ttf --family "New Face"
  python font-weight.py instance <variable.ttf> --axis wght=560 --out NewFace-Regular.ttf --family "New Face"
  python font-weight.py coverage <new-font> <parent-font> <out-dir> [--png] [--advance-threshold 0.08]

Masters are .ttf/.otf files or .ufo sources. Interpolation is isotropic (one factor for x and y), done by
fontTools varLib; masters whose glyphs differ in structure are refused. Needs fonttools (pip install fonttools); .ufo masters
also need ufo2ft and ufoLib2, and the .woff2 needs brotli.
"""
import argparse
import html
import json
import re
import shutil
import statistics
import subprocess
import sys
from pathlib import Path

try:
    from fontTools.ttLib import TTFont
except ImportError:
    print('font-weight.py needs fontTools: run  pip install fonttools  and retry.', file=sys.stderr)
    sys.exit(2)

OFL_FILES = ('OFL.txt', 'OFL.md', 'LICENSE.txt', 'LICENSE', 'LICENCE.txt')
GROUPS = {
    'Latin capitals': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'Latin lowercase': 'abcdefghijklmnopqrstuvwxyz',
    'Figures': '0123456789',
    'Western accents': 'àáâäèéêëìíîïòóôöùúûüçñÀÁÂÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜÇÑ',
    'Quotes': '’‘“”«»\'"',
    'Signs and dashes': '€%&@/–—…·',
}
REQUIRED = ''.join(GROUPS.values())
CONTROL = GROUPS['Latin capitals'] + GROUPS['Latin lowercase'] + GROUPS['Figures'] + '&'


def die(msg, code=1):
    print(msg, file=sys.stderr)
    sys.exit(code)


def reserved_names(text):
    """Reserved Font Names declared in an OFL notice."""
    out = []
    for m in re.finditer(r'Reserved\s+Font\s+Names?', text or '', re.I):
        tail = re.split(r'\.\s|\n\s*\n', text[m.end():m.end() + 300])[0]
        quoted = re.findall(r'[“"\']([^”"\']+)[”"\']', tail)
        if not quoted:
            bare = re.match(r'\s*([A-Z][\w ]+?)\s*(?:[,.;)]|$)', tail)
            quoted = [bare.group(1)] if bare else []
        out += [q.strip() for q in quoted if q.strip()]
    return list(dict.fromkeys(out))


def licence_file(master):
    p = Path(master)
    for d in (p.parent, p.parent.parent):
        for n in OFL_FILES:
            if (d / n).is_file():
                return d / n
    return None


def weight_class(path):
    if Path(path).suffix.lower() == '.ufo':
        import ufoLib2
        return ufoLib2.Font.open(path).info.openTypeOS2WeightClass or 400
    return TTFont(path, lazy=True)['OS/2'].usWeightClass


def structure(glyphs, name):
    from fontTools.pens.recordingPen import RecordingPen
    pen = RecordingPen()
    glyphs[name].draw(pen)
    return [(op, args[0] if op == 'addComponent' else len(args)) for op, args in pen.value]


def incompatible(a, b):
    """Glyphs whose contours, points or components differ between two masters (varLib would silently skip them)."""
    names = set(a.keys())
    bad = sorted(names ^ set(b.keys()))
    bad += sorted(n for n in names & set(b.keys()) if structure(a, n) != structure(b, n))
    return bad


def build_variable(reg, heavy, keep):
    from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
    lo, hi = weight_class(reg), weight_class(heavy)
    if hi <= lo:
        lo, hi = 400, 900
    ds = DesignSpaceDocument()
    ax = AxisDescriptor()
    ax.tag, ax.name, ax.minimum, ax.default, ax.maximum = 'wght', 'Weight', lo, lo, hi
    ds.addAxis(ax)
    ufo = Path(reg).suffix.lower() == '.ufo'
    if ufo != (Path(heavy).suffix.lower() == '.ufo'):
        die('Both masters must be .ufo, or both .ttf/.otf.')
    for loc, path in ((lo, reg), (hi, heavy)):
        s = SourceDescriptor()
        s.path, s.name, s.location = str(Path(path).resolve()), Path(path).stem, {'Weight': loc}
        ds.addSource(s)
    if ufo:
        try:
            import ufo2ft
            import ufoLib2
        except ImportError:
            die('UFO masters need ufo2ft and ufoLib2: run  pip install ufo2ft ufoLib2  and retry.', 2)
        for s in ds.sources:
            s.font = ufoLib2.Font.open(s.path)
        glyphs = [s.font for s in ds.sources]
    else:
        for s in ds.sources:
            s.font = TTFont(s.path)
        glyphs = [s.font.getGlyphSet() for s in ds.sources]
    bad = incompatible(*glyphs)
    if bad and (not keep or len(bad) > 0.1 * len(glyphs[0])):
        die(f'Refused: the masters are not compatible, so they cannot be interpolated.\n'
            f'  {len(bad)} of {len(glyphs[0])} glyphs differ in contours, points or components: {" ".join(bad[:12])}\n'
            'Use two masters from the same family source (same glyphs, same point structure), such as its .ufo or '
            'variable font. --keep-incompatible accepts up to 10% of glyphs left at the regular master.')
    if bad:
        print(f'Kept at the regular master ({len(bad)}): {" ".join(bad)}')
    if ufo:
        return ufo2ft.compileVariableTTF(ds), lo, hi
    from fontTools import varLib
    return varLib.build(ds)[0], lo, hi


def rename(font, family, weight):
    name = font['name']
    italic = bool(font['OS/2'].fsSelection & 1)
    style = 'Italic' if italic else 'Regular'
    ps = re.sub(r'[^A-Za-z0-9]', '', family)[:56] + '-' + style
    version = name.getDebugName(5) or 'Version 1.000'
    name.names = [r for r in name.names if r.nameID in (0, 5, 13, 14) or r.nameID >= 256]
    full = family if style == 'Regular' else f'{family} {style}'
    for nid, s in {1: family, 2: style, 3: f'{version.split()[-1]};{ps}', 4: full, 6: ps, 16: family, 17: style}.items():
        name.setName(s, nid, 3, 1, 0x409)
    font['OS/2'].usWeightClass = weight
    font['OS/2'].fsSelection = (font['OS/2'].fsSelection & ~0b1100001) | (1 if italic else 0b1000000)
    font['head'].macStyle &= ~1
    for t in ('STAT', 'DSIG'):
        if t in font:
            del font[t]


def cmd_instance(a):
    reg = Path(a.regular)
    if not reg.exists():
        die(f'Not found: {reg}')
    if a.heavy and not Path(a.heavy).exists():
        die(f'Not found: {a.heavy}')
    from fontTools.varLib.instancer import OverlapMode, instantiateVariableFont

    single_vf = not a.heavy and reg.suffix.lower() != '.ufo' and 'fvar' in TTFont(reg, lazy=True)
    if a.heavy:
        if a.t is None or not 0 <= a.t <= 1:
            die('Pass --t between 0 (regular) and 1 (heavy).', 2)
        try:
            vf, lo, hi = build_variable(reg, a.heavy, a.keep_incompatible)
        except Exception as e:  # varLib and ufo2ft raise several error types for incompatible masters
            die(f'Refused: the masters are not compatible, so they cannot be interpolated.\n  {str(e).splitlines()[0][:300]}\n'
                'Use two masters from the same family source (same glyphs, same point structure).')
        loc = {'wght': lo + a.t * (hi - lo)}
    elif single_vf:
        vf = TTFont(reg)
        axes = {ax.axisTag: ax for ax in vf['fvar'].axes}
        loc = {}
        for item in a.axis or []:
            tag, _, val = item.partition('=')
            if tag not in axes:
                die(f'Axis {tag} is not in this font; it has {", ".join(axes)}.', 2)
            ax = axes[tag]
            v = float(val)
            if not ax.minValue <= v <= ax.maxValue:
                die(f'{tag}={v} is outside {ax.minValue}..{ax.maxValue}.', 2)
            loc[tag] = v
        if not loc:
            die('A variable font needs --axis, for example --axis wght=560.', 2)
    else:
        die('Pass two masters (regular and heavy), or one variable font with --axis.', 2)
    for tag, ax in ({x.axisTag: x for x in vf['fvar'].axes}).items():
        loc.setdefault(tag, ax.defaultValue)
    parent = vf['name'].getBestFamilyName()
    if 'GDEF' in vf and 'MarkGlyphSetsDef' not in vf['GDEF'].table.__dict__:
        vf['GDEF'].table.MarkGlyphSetsDef = None  # the instancer expects it on GDEF 1.0 tables
    inst =instantiateVariableFont(vf, loc, overlap=OverlapMode.KEEP_AND_SET_FLAGS)
    if 'CFF2' in inst:
        from fontTools.cffLib.CFF2ToCFF import convertCFF2ToCFF
        convertCFF2ToCFF(inst)

    notice = '\n'.join(filter(None, [inst['name'].getDebugName(0), inst['name'].getDebugName(13)]))
    lic = licence_file(reg)
    if lic:
        notice += '\n' + lic.read_text(errors='ignore')
    rfn = reserved_names(notice)
    family = a.family
    if rfn:
        print(f'Reserved Font Name in the parent licence: {", ".join(rfn)}. The new family must not use it.')
        if not family:
            die('Pass --family with a new name; the parent reserves its name.', 2)
    family = family or f'{parent} Custom'
    clash = [r for r in rfn if r.lower() in family.lower()]
    if clash:
        die(f'Refused: "{family}" uses the Reserved Font Name {", ".join(clash)}. Pick a name without it.')
    rename(inst, family, max(1, min(1000, round(loc.get('wght', 400)))))

    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    inst.save(out)
    print(f'Wrote {out}  family "{family}"  from {parent} at {", ".join(f"{k}={v:g}" for k, v in loc.items())}')
    leak = [r.nameID for r in inst['name'].names if r.nameID not in (0, 13, 14)
            for x in rfn if x.lower() in r.toUnicode().lower()]
    if leak:
        print(f'Warning: name IDs {sorted(set(leak))} still carry a Reserved Font Name.')
    try:
        import brotli  # noqa: F401
        inst.flavor = 'woff2'
        inst.save(out.with_suffix('.woff2'))
        print(f'Wrote {out.with_suffix(".woff2")}')
    except ImportError:
        print('No .woff2: run  pip install brotli  to get one.')
    if lic and lic.parent.resolve() != out.parent.resolve():
        shutil.copy(lic, out.parent / lic.name)
        print(f'Copied {lic.name} beside the font; ship it with every copy.')
    elif not lic:
        print('No licence file found next to the masters: check the parent licence allows derivatives, and ship it.')


def outline(gs, name):
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    rec = DecomposingRecordingPen(gs)
    gs[name].draw(rec)
    return rec.value


def contour_areas(gs, name):
    from fontTools.pens.areaPen import AreaPen
    areas, pen = [], None
    for op, args in outline(gs, name):
        if op == 'moveTo':
            pen = AreaPen()
        getattr(pen, op)(*args)
        if op in ('closePath', 'endPath'):
            areas.append(pen.value)
    return areas


def counters(gs, name):
    areas = contour_areas(gs, name)
    if not areas:
        return []
    outer = max(areas, key=abs)
    return sorted(abs(x) for x in areas if x * outer < 0)


def svg_path(gs, name):
    from fontTools.pens.svgPathPen import SVGPathPen
    pen = SVGPathPen(gs)
    gs[name].draw(pen)
    return pen.getCommands()


class Board:
    """Flow layout of glyph pairs, written as one SVG."""

    def __init__(self, width=1440, pad=32):
        self.w, self.pad, self.y, self.parts = width, pad, pad, []

    def text(self, s, size=14, weight=400, color='#1d1d1f', dy=None):
        self.y += dy if dy is not None else size + 8
        self.parts.append(f'<text x="{self.pad}" y="{self.y}" font-size="{size}" font-weight="{weight}" fill="{color}">'
                          f'{html.escape(s)}</text>')
        self.y += 6

    def pairs(self, cells, size, label):
        x, row_h = self.pad, 0
        for c in cells:
            w, h = max(c['w'] * size, len(c['tag']) * 6.2 if label else 0), c['h'] * size + (18 if label else 0)
            if x + w > self.w - self.pad and x > self.pad:
                x, self.y = self.pad, self.y + row_h + 12
                row_h = 0
            self.parts.append(c['draw'](x, self.y, size, label))
            x += w + (16 if label else 6)
            row_h = max(row_h, h)
        self.y += row_h + 24

    def svg(self):
        h = int(self.y + self.pad)
        return h, (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{h}" viewBox="0 0 {self.w} {h}" '
                   f'font-family="-apple-system, Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>'
                   + ''.join(self.parts) + '</svg>')


def cmd_coverage(a):
    new_f, par_f = TTFont(a.new), TTFont(a.parent)
    ngs, pgs = new_f.getGlyphSet(), par_f.getGlyphSet()
    ncmap, pcmap = new_f.getBestCmap(), par_f.getBestCmap()
    nhm, phm = new_f['hmtx'], par_f['hmtx']
    nupm, pupm = new_f['head'].unitsPerEm, par_f['head'].unitsPerEm
    asc = max(new_f['hhea'].ascent / nupm, par_f['hhea'].ascent / pupm)
    desc = max(-new_f['hhea'].descent / nupm, -par_f['hhea'].descent / pupm)

    pairs = [(cp, pn, ncmap.get(cp)) for cp, pn in sorted(pcmap.items())]
    encoded = set(pcmap.values())
    pairs += [(None, g, g if g in ngs else None) for g in par_f.getGlyphOrder()
              if g not in encoded and g != '.notdef']
    ratios = [nhm[nn][0] / nupm / (phm[pn][0] / pupm) for _, pn, nn in pairs if nn and phm[pn][0] and nhm[nn][0]]
    median = statistics.median(ratios) if ratios else 1.0

    flags = {}
    for cp, pn, nn in pairs:
        f = []
        if nn is None:
            f.append('missing')
        else:
            pa, na = phm[pn][0] / pupm, nhm[nn][0] / nupm
            if pa and na and abs(na / pa / median - 1) > a.advance_threshold:
                f.append(f'advance {na / pa / median - 1:+.0%}')
            pc, nc = counters(pgs, pn), counters(ngs, nn)
            if len(pc) != len(nc):
                f.append(f'counters {len(pc)}->{len(nc)}')
            elif pc and nc[0] / nupm ** 2 < 0.5 * pc[0] / pupm ** 2:
                f.append(f'counter {nc[0] / nupm ** 2 / (pc[0] / pupm ** 2):.0%} of parent')
        if f:
            flags[(cp, pn)] = f
    req_missing = [c for c in REQUIRED if ord(c) not in ncmap]

    def cell(cp, pn, nn, flag):
        pw = max(phm[pn][0] / pupm, 0.25)
        nw = max(nhm[nn][0] / nupm, 0.25) if nn else pw
        w, h = pw + nw + 0.08, asc + desc
        tag = (f'U+{cp:04X} ' if cp else '') + pn + (' · ' + ', '.join(flag) if flag else '')

        def draw(x, y, size, label):
            base = y + (18 if label else 0) + asc * size
            bg = '#fdecea' if flag else '#f5f5f7'
            out = [f'<rect x="{x}" y="{y + (18 if label else 0)}" width="{w * size:.1f}" height="{h * size:.1f}" fill="{bg}"/>']
            if label:
                out.append(f'<text x="{x}" y="{y + 12}" font-size="11" fill="{"#c0392b" if flag else "#6e6e73"}">'
                           f'{html.escape(tag)}</text>')
            s = size / pupm
            out.append(f'<path transform="translate({x:.1f} {base:.1f}) scale({s:.5f} {-s:.5f})" fill="#8e8e93" '
                       f'd="{svg_path(pgs, pn)}"/>')
            if nn:
                s = size / nupm
                out.append(f'<path transform="translate({x + (pw + 0.08) * size:.1f} {base:.1f}) scale({s:.5f} {-s:.5f})" '
                           f'fill="#1d1d1f" d="{svg_path(ngs, nn)}"/>')
            else:
                out.append(f'<rect x="{x + (pw + 0.08) * size:.1f}" y="{base - 0.7 * size:.1f}" width="{nw * size:.1f}" '
                           f'height="{0.7 * size:.1f}" fill="none" stroke="#c0392b" stroke-dasharray="4 3"/>')
            return ''.join(out)
        return {'w': w, 'h': h, 'draw': draw, 'tag': tag}

    b = Board()
    b.text(f'{Path(a.new).name} against {Path(a.parent).name}', 22, 600, dy=26)
    b.text(f'{len(pairs)} parent glyphs · {sum(1 for p in pairs if p[2] is None)} missing · {len(flags)} flagged · '
           f'median advance ratio {median:.3f} · threshold ±{a.advance_threshold:.0%} · grey = parent, black = new', 13,
           color='#6e6e73')
    if req_missing:
        b.text('Required characters missing in the new font: ' + ' '.join(req_missing), 13, 600, '#c0392b')
    flagged = [p for p in pairs if (p[0], p[1]) in flags]
    if flagged:
        b.text(f'Flagged at 128 px ({min(len(flagged), 60)} of {len(flagged)})', 16, 600)
        b.pairs([cell(*p, flags[(p[0], p[1])]) for p in flagged[:60]], 128, True)
    ctrl = [p for p in pairs if p[0] is not None and chr(p[0]) in CONTROL and (p[0], p[1]) not in flags]
    b.text('Letters and figures at 128 px', 16, 600)
    b.pairs([cell(*p, None) for p in ctrl], 128, True)
    b.text('Every glyph at 24 px (red = flagged)', 16, 600)
    b.pairs([cell(*p, flags.get((p[0], p[1]))) for p in pairs], 24, False)

    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    height, svg = b.svg()
    (out / 'coverage.svg').write_text(svg)
    (out / 'coverage.html').write_text('<!doctype html><meta charset="utf-8"><title>Coverage</title>'
                                       '<style>html,body{margin:0;background:#fff}</style>' + svg)
    report = {'new': str(a.new), 'parent': str(a.parent), 'median_advance_ratio': round(median, 4),
              'required_missing': req_missing,
              'flagged': [{'unicode': f'U+{cp:04X}' if cp else None, 'glyph': pn, 'flags': f}
                          for (cp, pn), f in flags.items()]}
    (out / 'coverage.json').write_text(json.dumps(report, indent=1, ensure_ascii=False) + '\n')
    print(json.dumps({'glyphs': len(pairs), 'missing': sum(1 for p in pairs if p[2] is None), 'flagged': len(flags),
                      'required_missing': len(req_missing)}))
    print(f'Wrote {out / "coverage.html"}')
    if a.png:
        rasterize(out / 'coverage.html', out / 'coverage.svg', out / 'coverage.png', 1440, height)


def find_chrome():
    import os
    for c in (os.environ.get('CHROME'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
              '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium',
              '/usr/bin/chromium-browser', shutil.which('google-chrome'), shutil.which('google-chrome-stable'),
              shutil.which('chromium'), shutil.which('chromium-browser')):
        if c and Path(c).exists():
            return c
    return None


def rasterize(page, svg, png, w, h):
    chrome = find_chrome()
    if chrome:
        subprocess.run([chrome, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                        f'--screenshot={png.resolve()}', f'--window-size={w},{h}', page.resolve().as_uri()],
                       check=True, capture_output=True)
    elif shutil.which('magick'):
        subprocess.run(['magick', '-density', '96', str(svg), str(png)], check=True, capture_output=True)
    else:
        die(f'No Chrome or ImageMagick found: open {page} in a browser and screenshot it.', 2)
    print(f'Wrote {png}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    i = sub.add_parser('instance', help='interpolate a new weight')
    i.add_argument('regular', help='regular master (.ttf/.otf/.ufo) or a variable font')
    i.add_argument('heavy', nargs='?', help='heavy master of the same family')
    i.add_argument('--t', type=float, help='0 = regular, 1 = heavy')
    i.add_argument('--axis', action='append', help='variable font only: tag=value, repeatable')
    i.add_argument('--out', required=True)
    i.add_argument('--family', help='new family name; required when the parent has a Reserved Font Name')
    i.add_argument('--keep-incompatible', action='store_true',
                   help='leave up to 10%% of glyphs at the regular master instead of refusing')
    c = sub.add_parser('coverage', help='compare a new font with its parent')
    c.add_argument('new')
    c.add_argument('parent')
    c.add_argument('out_dir')
    c.add_argument('--png', action='store_true')
    c.add_argument('--advance-threshold', type=float, default=0.08,
                   help='flag advances that move more than this from the median ratio (default 0.08)')
    a = ap.parse_args()
    cmd_instance(a) if a.cmd == 'instance' else cmd_coverage(a)


if __name__ == '__main__':
    main()
