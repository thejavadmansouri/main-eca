const fs = require('fs');
const path = require('path');

function walk(dir) {
  let res = [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) res.push(...walk(p));
    else if (f.name.endsWith('.controller.ts')) res.push(p);
  }
  return res;
}

async function run() {
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  const token = loginData.access_token;
  if (!token) {
    console.error('Login failed');
    process.exit(1);
  }

  const controllers = walk('apps/api/src');
  const endpoints = [];

  for (const file of controllers) {
    const text = fs.readFileSync(file, 'utf8');
    const cMatch = text.match(/@Controller\(['"](.*?)['"]\)/);
    const baseRoute = cMatch ? cMatch[1] : '';

    // Match @Get('...') or @Get()
    const getRegex = /@Get\((?:['"](.*?)['"])?\)/g;
    let match;
    while ((match = getRegex.exec(text)) !== null) {
      let sub = match[1] || '';
      // ignore parameterized paths like :id
      if (sub.includes(':')) continue;
      let fullPath = '/' + [baseRoute, sub].filter(Boolean).join('/').replace(/\/+/g, '/');
      if (fullPath.length > 1 && fullPath.endsWith('/')) fullPath = fullPath.slice(0, -1);
      endpoints.push({ fullPath, file: path.basename(file) });
    }
  }

  // Deduplicate
  const uniqueEndpoints = [];
  const seen = new Set();
  for (const ep of endpoints) {
    if (!seen.has(ep.fullPath)) {
      seen.add(ep.fullPath);
      uniqueEndpoints.push(ep);
    }
  }

  console.log(`Discovered ${uniqueEndpoints.length} static GET endpoints to audit:\n`);

  const results = [];
  for (const ep of uniqueEndpoints) {
    try {
      const res = await fetch('http://localhost:3000' + ep.fullPath, {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const status = res.status;
      let body = await res.text();
      let ok = status >= 200 && status < 300;
      results.push({
        path: ep.fullPath,
        controller: ep.file,
        status,
        ok,
        snippet: body.slice(0, 150)
      });
      if (!ok) {
        console.log(`❌ [${status}] ${ep.fullPath} (${ep.file}) -> ${body.slice(0, 120)}`);
      } else {
        console.log(`✅ [${status}] ${ep.fullPath}`);
      }
    } catch (err) {
      results.push({
        path: ep.fullPath,
        controller: ep.file,
        status: 'NET_ERR',
        ok: false,
        snippet: err.message
      });
      console.log(`💥 [NET_ERR] ${ep.fullPath} -> ${err.message}`);
    }
  }

  const failures = results.filter(r => !r.ok);
  console.log(`\n=== API GET AUDIT COMPLETE ===`);
  console.log(`Passed: ${results.length - failures.length} / ${results.length}`);
  console.log(`Failed: ${failures.length}`);
}

run().catch(console.error);
