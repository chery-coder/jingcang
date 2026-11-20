const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || 'c9bd81d548281ed42de6ced9c0eaa9cd';
const zoneId = process.env.CLOUDFLARE_ZONE_ID || 'd53d54725e828f4effd7d17d3be806e2';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error('Missing CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json'
};

const workerServices = [
  { hostname: 'mail.jingguohua.cc.cd', script: 'cloud-mail' },
  { hostname: 'nexusmind.jingguohua.cc.cd', script: 'nexusmind' },
  { hostname: 'web-collection.jingguohua.cc.cd', script: 'web-collection' },
  { hostname: 'wloc.jingguohua.cc.cd', script: 'wloc' }
];

async function cf(path, options = {}) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
        ...options,
        headers: { ...headers, ...(options.headers || {}) }
      });
      return await res.json();
    } catch (e) {
      if (i === 3) throw e;
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

async function ensureTxt(name, value) {
  const existing = await cf(`/zones/${zoneId}/dns_records?type=TXT&name=${encodeURIComponent(name)}`);
  const clean = (s) => String(s || '').replace(/^"|"$/g, '');
  if (existing.result && existing.result.some(r => clean(r.content) === clean(value))) {
    return;
  }
  const res = await cf(`/zones/${zoneId}/dns_records`, {
    method: 'POST',
    body: JSON.stringify({ type: 'TXT', name, content: value, ttl: 60 })
  });
  console.log(`  [TXT] ${name} -> ${res.success ? 'OK' : JSON.stringify(res.errors)}`);
}

async function main() {
  console.log('=== Step 1: Ensure Workers Routes for all 4 services ===');
  const existingRoutes = await cf(`/zones/${zoneId}/workers/routes`);
  const routeMap = new Map((existingRoutes.result || []).map(r => [r.pattern, r]));

  for (const svc of workerServices) {
    const pattern = `${svc.hostname}/*`;
    const ex = routeMap.get(pattern);
    if (!ex) {
      const add = await cf(`/zones/${zoneId}/workers/routes`, {
        method: 'POST',
        body: JSON.stringify({ pattern, script: svc.script })
      });
      console.log(`  + Route ${pattern} -> ${svc.script}:`, add.success ? 'OK' : JSON.stringify(add.errors));
    } else {
      console.log(`  = Route ${pattern} -> ${ex.script} (exists)`);
    }
  }

  console.log('\n=== Step 2: Create Custom Hostnames & TXT Verification ===');
  const listRes = await cf(`/zones/${zoneId}/custom_hostnames`);
  const chMap = new Map((listRes.result || []).map(x => [x.hostname, x]));

  for (const svc of workerServices) {
    let ch = chMap.get(svc.hostname);
    if (!ch) {
      const createRes = await cf(`/zones/${zoneId}/custom_hostnames`, {
        method: 'POST',
        body: JSON.stringify({
          hostname: svc.hostname,
          ssl: { method: 'txt', type: 'dv', settings: { min_tls_version: '1.2' } }
        })
      });
      if (createRes.success) {
        ch = createRes.result;
        console.log(`  + Created Custom Hostname: ${svc.hostname}`);
      } else {
        console.error(`  ! Failed ${svc.hostname}:`, JSON.stringify(createRes.errors));
        continue;
      }
    } else {
      console.log(`  = Exists: ${svc.hostname} (status=${ch.status}, ssl=${ch.ssl?.status})`);
    }

    if (ch.ownership_verification?.type === 'txt') {
      await ensureTxt(ch.ownership_verification.name, ch.ownership_verification.value);
    }
    if (ch.ssl?.validation_records) {
      for (const rec of ch.ssl.validation_records) {
        if (rec.txt_name && rec.txt_value) {
          await ensureTxt(rec.txt_name, rec.txt_value);
        }
      }
    }
  }

  console.log('\n=== Step 3: Polling for DCV TXT records and Active SSL (up to 90s) ===');
  for (let round = 1; round <= 9; round++) {
    await new Promise(r => setTimeout(r, 10000));
    const latest = await cf(`/zones/${zoneId}/custom_hostnames`);
    let allActive = true;
    console.log(`\n[Round ${round}]`);
    for (const svc of workerServices) {
      const ch = (latest.result || []).find(x => x.hostname === svc.hostname);
      if (!ch) { allActive = false; continue; }
      console.log(`  ${ch.hostname.padEnd(34)} | status: ${ch.status.padEnd(8)} | ssl: ${ch.ssl?.status}`);
      if (ch.ssl?.validation_records) {
        for (const rec of ch.ssl.validation_records) {
          if (rec.txt_name && rec.txt_value) {
            await ensureTxt(rec.txt_name, rec.txt_value);
          }
        }
      }
      if (ch.status !== 'active' || ch.ssl?.status !== 'active') {
        allActive = false;
      }
    }
    if (allActive) {
      console.log('\nALL 4 WORKER DOMAINS ARE ACTIVE WITH ACTIVE SSL!');
      break;
    }
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
