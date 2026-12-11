// Builds thumbs/<app>.jpg for every app listed in index.html (data-file="...").
// Runs automatically in GitHub Actions on every push — no manual work needed.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');

const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const files = [...html.matchAll(/data-file="([^"]+)"/g)].map(m => m[1]);
const slug = f => f.toLowerCase().replace(/\.html$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// tiny static server so apps behave exactly like on the real site (modules, fetch, etc.)
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port + '/';
  fs.mkdirSync(path.join(root, 'thumbs'), { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 853 }, deviceScaleFactor: 0.75 }); // 960px wide output
  const page = await ctx.newPage();
  let failed = 0;
  for (const f of files) {
    const out = path.join(root, 'thumbs', slug(f) + '.jpg');
    try {
      await page.goto(base + encodeURI(f), { waitUntil: 'load', timeout: 20000 });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1200);                        // let intro animations settle
      await page.screenshot({ path: out, type: 'jpeg', quality: 72 });
      console.log('ok   ' + path.relative(root, out));
    } catch (e) { failed++; console.log('FAIL ' + f + ' — ' + e.message); }
  }
  await browser.close(); server.close();
  if (failed === files.length) process.exit(1);
})();
