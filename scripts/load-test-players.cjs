#!/usr/bin/env node
// Seed and clean up a separate test organization from an API container; run HTTP load elsewhere.
const mode = process.argv[2];
const runId = process.argv[3];
const playerCount = Number(process.argv[4] || 500);
const apiUrl = process.env.API_URL;
const heartbeatSeconds = Number(process.env.HEARTBEAT_SECONDS || 60);
const syncSeconds = Number(process.env.SYNC_SECONDS || 600);
const popSeconds = Number(process.env.POP_SECONDS || 300);
const durationSeconds = Number(process.env.DURATION_SECONDS || 1800);
const slug = `orion-loadtest-${runId}`;
const token = (i) => `orion-loadtest-${runId}-${i}`;

if (!['seed', 'run', 'cleanup'].includes(mode) || !/^[a-z0-9-]{4,32}$/.test(runId || '')) {
  console.error('Usage: node scripts/load-test-players.cjs <seed|run|cleanup> <run-id> [players]');
  process.exit(2);
}
if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > 3000) throw new Error('players must be 1-3000');

async function withDatabase(fn) {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  try { await fn(db); } finally { await db.$disconnect(); }
}

async function seed(db) {
  if (await db.organization.findUnique({ where: { slug } })) throw new Error(`Test organization ${slug} already exists`);
  const org = await db.organization.create({ data: { name: `Load test ${runId}`, slug, status: 'ACTIVE' } });
  try {
    for (let start = 0; start < playerCount; start += 100) {
      await db.device.createMany({ data: Array.from({ length: Math.min(100, playerCount - start) }, (_, offset) => {
        const i = start + offset;
        return { organizationId: org.id, name: `Load test ${i}`, hardwareId: `loadtest-${runId}-${i}`,
          deviceToken: token(i), isPaired: true, status: 'OFFLINE' };
      }) });
    }
    console.log(JSON.stringify({ mode: 'seed', runId, organizationId: org.id, players: playerCount }));
  } catch (error) {
    await db.organization.delete({ where: { id: org.id } });
    throw error;
  }
}

async function cleanup(db) {
  const org = await db.organization.findUnique({ where: { slug } });
  if (!org) return console.log(JSON.stringify({ mode: 'cleanup', runId, alreadyRemoved: true }));
  await db.proofOfPlayHourlyAggregate.deleteMany({ where: { organizationId: org.id } });
  await db.organization.delete({ where: { id: org.id } });
  console.log(JSON.stringify({ mode: 'cleanup', runId, organizationId: org.id }));
}

async function run() {
  if (!apiUrl || !apiUrl.startsWith('https://')) throw new Error('API_URL must be an HTTPS URL');
  const stats = { requests: 0, errors: 0, statusCodes: {}, latencyMs: [], samples: [] };
  const pending = new Set();
  const timers = [];
  function request(i, path, method = 'GET', body) {
    const started = performance.now();
    const promise = fetch(new URL(path, apiUrl), {
      method,
      headers: { Authorization: `Bearer ${token(i)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    }).then(async response => {
      stats.requests++;
      stats.statusCodes[response.status] = (stats.statusCodes[response.status] || 0) + 1;
      stats.latencyMs.push(performance.now() - started);
      if (!response.ok) { stats.errors++; if (stats.samples.length < 5) stats.samples.push(`${path}: ${response.status} ${await response.text()}`.slice(0, 300)); }
    }).catch(error => { stats.requests++; stats.errors++; if (stats.samples.length < 5) stats.samples.push(`${path}: ${String(error)}`); });
    pending.add(promise);
    promise.finally(() => pending.delete(promise));
  }
  for (let i = 0; i < playerCount; i++) {
    const jitter = Math.floor(i * heartbeatSeconds * 1000 / playerCount);
    timers.push(setTimeout(() => {
      request(i, '/api/player/heartbeat', 'POST', { cpu: 20, ram: 35, temp: 35 });
      timers.push(setInterval(() => request(i, '/api/player/heartbeat', 'POST', { cpu: 20, ram: 35, temp: 35 }), heartbeatSeconds * 1000));
    }, jitter));
    timers.push(setTimeout(() => {
      request(i, '/api/player/sync');
      timers.push(setInterval(() => request(i, '/api/player/sync'), syncSeconds * 1000));
    }, jitter));
    timers.push(setTimeout(() => {
      const pop = () => request(i, '/api/player/pop-logs', 'POST', { logs: [{ assetName: 'loadtest',
        status: 'VERIFIED', startTime: new Date().toISOString(), durationSeconds: 5 }] });
      pop();
      timers.push(setInterval(pop, popSeconds * 1000));
    }, jitter));
  }
  await new Promise(resolve => setTimeout(resolve, durationSeconds * 1000));
  for (const timer of timers) { clearTimeout(timer); clearInterval(timer); }
  await Promise.allSettled([...pending]);
  const sorted = stats.latencyMs.sort((a, b) => a - b);
  const pct = n => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * n))]) : null;
  console.log(JSON.stringify({ mode: 'run', runId, players: playerCount, durationSeconds, requests: stats.requests,
    errors: stats.errors, errorRate: stats.requests ? stats.errors / stats.requests : null,
    p50Ms: pct(0.5), p95Ms: pct(0.95), p99Ms: pct(0.99), statusCodes: stats.statusCodes, samples: stats.samples }));
  if (stats.errors / Math.max(1, stats.requests) >= 0.01 || pct(0.95) > 1000) process.exitCode = 1;
}

if (mode === 'seed') withDatabase(seed).catch(e => { console.error(e); process.exitCode = 1; });
else if (mode === 'cleanup') withDatabase(cleanup).catch(e => { console.error(e); process.exitCode = 1; });
else run().catch(e => { console.error(e); process.exitCode = 1; });
