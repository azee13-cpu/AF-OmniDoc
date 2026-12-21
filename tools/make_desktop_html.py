"""Turns the single-file browser build into the desktop app's page.
Usage: python3 tools/make_desktop_html.py AF-OmniDoc.html app/index.html"""
import sys, re
src, dst = sys.argv[1], sys.argv[2]
html = open(src, encoding='utf-8').read()
# Tauri talks to its own Rust side over ipc: / http://ipc.localhost. Nothing else is allowed out.
html, n = re.subn(r"connect-src [^;\"]*", "connect-src blob: data: ipc: http://ipc.localhost", html, count=1)
assert n == 1, 'CSP connect-src not found'
shim = r'''<script>
"use strict";
/* Desktop app: browsers save downloads by themselves; the app window doesn't, so send the bytes to Rust,
   which writes them to the Downloads folder (same name, "(1)" added if it already exists). */
if (window.__TAURI_INTERNALS__) {
  download = async function (blob, name) {
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const saved = await window.__TAURI_INTERNALS__.invoke('save_file', bytes, { headers: { 'x-file-name': encodeURIComponent(name) } });
      toast('Saved to Downloads: ' + saved);
    } catch (e) { toast('Could not save ' + name + ': ' + e, true); }
  };
  document.querySelector('.badge').textContent = '● Offline desktop app · nothing leaves this computer';
}
</script>
'''
i = html.rindex('</body>')
html = html[:i] + shim + html[i:]
open(dst, 'w', encoding='utf-8').write(html)
print('wrote', dst, len(html) // 1024, 'KB')
