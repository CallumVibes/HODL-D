"""Catch escapes that render as literal text, and unbalanced markup."""
import re, sys, os, hashlib
# the file the app actually ships, found from this script rather than from
# wherever it happens to be run
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
INDEX = os.path.join(ROOT, 'index.html')
h = open(INDEX, encoding='utf-8').read()
spans = [(m.start(), m.end()) for m in re.finditer(r'<script>.*?</script>', h, re.S)]
in_script = lambda i: any(a <= i < b for a, b in spans)
bad = [(h[:m.start()].count('\n')+1, m.group())
       for m in re.finditer(r'\\u[0-9a-fA-F]{4}', h) if not in_script(m.start())]
css = h[h.index('<style>'):h.index('</style>')]
cssbad = [l.strip() for l in css.split('\n') if re.search(r'content\s*:[^;}]*\\u', l)]
ok = True
if bad:
    print('  FAIL  %d escape(s) left in markup: %s' % (len(bad), bad[:4])); ok = False
if cssbad:
    print('  FAIL  CSS content: uses a JS-style escape: %s' % cssbad); ok = False
# The design scale is only a scale while every rule uses it. These catch a
# stray 13.5px or a sixth corner radius on the way in, not six months later.
scale = css[css.index('--t1:'):css.index('--r:')]
body = css.replace(scale, '')
strays = {
    'font-size':     [v for v in re.findall(r'font-size:\s*([0-9.]+px)', body)],
    'letter-spacing':[v for v in re.findall(r'letter-spacing:\s*([-0-9.]+em)', body)],
    'border-radius': [v for v in re.findall(r'border-radius:\s*([0-9.]+px)', body)
                      if v != '1px'],
}
for prop, found in strays.items():
    if found:
        print('  FAIL  %s off the scale: %s' % (prop, sorted(set(found)))); ok = False

# Vertical rhythm lives in the components; a handful of inline styles are
# genuinely dynamic (bar widths, chart heights) and those are the only ones.
markup = h[h.index('</style>'):]
inline = re.findall(r'style="([^"]*)"', markup)
static = [v for v in inline if "'+" not in v and not re.match(
    r'^(width:0|flex:2|flex:0 0 auto;min-width:0)$', v)]
if static:
    print('  FAIL  %d static inline style(s): %s' % (len(static), static[:4])); ok = False

for tag in ['div', 'section', 'button', 'span', 'p', 'label']:
    o = len(re.findall(r'<%s[\s>]' % tag, h)); c = len(re.findall(r'</%s>' % tag, h))
    if o != c:
        print('  FAIL  <%s> %d open, %d close' % (tag, o, c)); ok = False
# A changed index.html behind an unchanged cache name is a release that
# reaches nobody: every installed app keeps serving the file it precached.
# So the name carries index.html's hash, and this fails until it matches.
stamp = hashlib.sha256(open(INDEX, 'rb').read()).hexdigest()[:8]
sw = open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()
name = re.search(r"SHELL_VERSION = '([^']+)'", sw)
if not name:
    print('  FAIL  sw.js: no SHELL_VERSION'); ok = False
elif not name.group(1).endswith('-' + stamp):
    base = re.sub(r'-[0-9a-f]{8}$', '', name.group(1))
    bump = re.sub(r'v(\d+)', lambda m: 'v%d' % (int(m.group(1)) + 1), base)
    print('  FAIL  sw.js: index.html changed but the cache name did not \u2014')
    print('        every installed app would keep serving the old file.')
    print("        set SHELL_VERSION = '%s-%s'" % (bump, stamp)); ok = False
else:
    print('  ok    cache name carries this index.html (%s)' % stamp)

print('  ok    markup clean' if ok else '')
sys.exit(0 if ok else 1)
