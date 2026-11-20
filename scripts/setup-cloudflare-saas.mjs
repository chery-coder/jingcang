const zoneId = process.env.CLOUDFLARE_ZONE_ID || 'd53d54725e828f4effd7d17d3be806e2';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) {
  console.error('Missing CLOUDFLARE_API_TOKEN environment variable');
  process.exit(1);
}
const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json'
};

const targetDomains = [
  'mobile.jingguohua.cc.cd',
  'pc.jingguohua.cc.cd',
  'jingcang-mobile.jingguohua.cc.cd',
  'jingcang-pc.jingguohua.cc.cd'
];

async function cfFetch(path, options = {}) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
        ...options,
        headers: { ...headers, ...(options.headers || {}) }
      });
      return await res.json();
    } catch (err) {
      if (i === 3) throw err;
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

async function ensureTxt(name, value) {
  const existing = await cfFetch(`/zones/${zoneId}/dns_records?type=TXT&name=${encodeURIComponent(name)}`);
  const clean = (s) => String(s || '').replace(/^"|"$/g, '');
  if (existing.result && existing.result.some(r => clean(r.content) === clean(value))) {
    console.log(`  [TXT Exists] ${name}`);
    return;
  }
  const create = await cfFetch(`/zones/${zoneId}/dns_records`, {
    method: 'POST',
    body: JSON.stringify({ type: 'TXT', name, content: value, ttl: 60 })
  });
  console.log(`  [TXT Create] ${name} -> ${create.success ? 'OK' : JSON.stringify(create.errors)}`);
}

async function main() {
  console.log('1. Checking Fallback Origin...');
  const fb = await cfFetch(`/zones/${zoneId}/custom_hostnames/fallback_origin`);
  console.log('   Fallback Origin:', fb.result?.origin, 'Status:', fb.result?.status);

  console.log('\n2. Syncing Custom Hostnames...');
  const listRes = await cfFetch(`/zones/${zoneId}/custom_hostnames`);
  const existingMap = new Map((listRes.result || []).map(x => [x.hostname, x]));

  for (const domain of targetDomains) {
    let ch = existingMap.get(domain);
    if (!ch) {
      const createRes = await cfFetch(`/zones/${zoneId}/custom_hostnames`, {
        method: 'POST',
        body: JSON.stringify({
          hostname: domain,
          ssl: {
            method: 'txt',
            type: 'dv',
            settings: { min_tls_version: '1.2' }
          }
        })
      });
      if (createRes.success) {
        ch = createRes.result;
        console.log(`+ Created Custom Hostname: ${domain}`);
      } else {
        console.error(`! Failed to create ${domain}:`, JSON.stringify(createRes.errors));
        continue;
      }
    } else {
      console.log(`= Custom Hostname exists: ${domain} (status=${ch.status}, ssl=${ch.ssl?.status})`);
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

  console.log('\n3. Waiting 10s for SSL DCV validation records to populate...');
  await new Promise(r => setTimeout(r, 10000));

  const updatedList = await cfFetch(`/zones/${zoneId}/custom_hostnames`);
  for (const ch of updatedList.result || []) {
    console.log(`\nHostname: ${ch.hostname} | Status: ${ch.status} | SSL: ${ch.ssl?.status}`);
    if (ch.ssl?.validation_records) {
      for (const rec of ch.ssl.validation_records) {
        if (rec.txt_name && rec.txt_value) {
          await ensureTxt(rec.txt_name, rec.txt_value);
        }
      }
    }
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
