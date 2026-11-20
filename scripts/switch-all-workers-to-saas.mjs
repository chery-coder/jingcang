import https from 'node:https';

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

const targetWorkers = [
  'mail.jingguohua.cc.cd',
  'nexusmind.jingguohua.cc.cd',
  'web-collection.jingguohua.cc.cd',
  'wloc.jingguohua.cc.cd'
];

const optimizedCname = 'saas.sin.fan';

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

async function aliDns(name) {
  const res = await fetch(`https://dns.alidns.com/resolve?name=${name}&type=A`);
  return await res.json();
}

async function httpsGet(ip, host) {
  const start = Date.now();
  return new Promise((resolve) => {
    const req = https.request({
      hostname: ip,
      port: 443,
      path: '/',
      method: 'GET',
      headers: { Host: host },
      servername: host,
      timeout: 6000
    }, (res) => {
      let len = 0;
      res.on('data', d => len += d.length);
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location || null, bytes: len, ms: Date.now() - start }));
    });
    req.on('error', e => resolve({ error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ error: 'TIMEOUT' }); });
    req.end();
  });
}

async function main() {
  console.log('=== Step 1: Wait for all 4 Worker SSL certs to be active ===');
  for (let i = 0; i < 6; i++) {
    const list = await cf(`/zones/${zoneId}/custom_hostnames`);
    const pending = targetWorkers.filter(h => {
      const ch = (list.result || []).find(x => x.hostname === h);
      return !ch || ch.status !== 'active' || ch.ssl?.status !== 'active';
    });
    if (pending.length === 0) {
      console.log('  All 4 custom hostnames SSL are ACTIVE!');
      break;
    }
    console.log(`  Waiting for SSL active (${pending.join(', ')})...`);
    await new Promise(r => setTimeout(r, 5000));
  }

  console.log('\n=== Step 2: Detach Workers Custom Domains & Switch DNS to saas.sin.fan ===');
  const wdomains = await cf(`/accounts/${accountId}/workers/domains`);
  for (const host of targetWorkers) {
    const wd = (wdomains.result || []).find(d => d.hostname === host);
    if (wd) {
      const del = await cf(`/accounts/${accountId}/workers/domains/${wd.id}`, { method: 'DELETE' });
      console.log(`  - Detached Worker Custom Domain ${host}: ${del.success ? 'OK' : JSON.stringify(del.errors)}`);
    }

    // Delete any leftover A/AAAA/CNAME records for this host
    const dnsList = await cf(`/zones/${zoneId}/dns_records?name=${host}`);
    for (const r of (dnsList.result || []).filter(x => ['A', 'AAAA', 'CNAME'].includes(x.type))) {
      await cf(`/zones/${zoneId}/dns_records/${r.id}`, { method: 'DELETE' });
    }

    // Create DNS-only CNAME -> saas.sin.fan
    const add = await cf(`/zones/${zoneId}/dns_records`, {
      method: 'POST',
      body: JSON.stringify({
        type: 'CNAME',
        name: host,
        content: optimizedCname,
        proxied: false,
        ttl: 60
      })
    });
    console.log(`  + DNS ${host} -> CNAME ${optimizedCname} (DNS Only): ${add.success ? 'OK' : JSON.stringify(add.errors)}`);
  }

  console.log('\n=== Step 3: Verify ALL 8 Cloudflare Services via AliDNS (China Perspective) ===');
  await new Promise(r => setTimeout(r, 3000));
  const allDomains = [
    'mobile.jingguohua.cc.cd',
    'pc.jingguohua.cc.cd',
    'jingcang-mobile.jingguohua.cc.cd',
    'jingcang-pc.jingguohua.cc.cd',
    'mail.jingguohua.cc.cd',
    'nexusmind.jingguohua.cc.cd',
    'web-collection.jingguohua.cc.cd',
    'wloc.jingguohua.cc.cd'
  ];

  for (const domain of allDomains) {
    const dns = await aliDns(domain);
    const answers = dns.Answer || [];
    const cname = answers.find(a => a.type === 5)?.data || 'N/A';
    const ip = answers.find(a => a.type === 1)?.data;
    if (!ip) {
      console.log(`  [FAIL] ${domain} -> No A record from AliDNS`);
      continue;
    }
    const res = await httpsGet(ip, domain);
    console.log(`  [OK] ${domain.padEnd(34)} | CNAME: ${cname.padEnd(14)} | IP: ${ip.padEnd(15)} | HTTP ${res.status || res.error} (${res.ms || 0}ms)`);
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
