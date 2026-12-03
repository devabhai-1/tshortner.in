#!/usr/bin/env node
/**
 * Cloudflare R2 (S3 API) — no-dependency CLI + library.
 * Reads secrets from ./r2.env (gitignored). AWS Signature V4 via node:crypto.
 *
 * Usage:
 *   node scripts/r2-aws.js list [prefix]
 *   node scripts/r2-aws.js upload <file> [key]
 *   node scripts/r2-aws.js get <key> [outFile]
 *   node scripts/r2-aws.js delete <key>
 *   node scripts/r2-aws.js presign <key> [ttlSeconds]
 *   node scripts/r2-aws.js publish-reward <file>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i <= 0) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

function loadConfig() {
  const cfg = Object.assign({}, parseEnvFile(path.join(process.cwd(), 'r2.env')));
  // allow process.env overrides
  for (const k of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_ENDPOINT']) {
    if (process.env[k]) cfg[k] = process.env[k];
  }
  const endpoint = (cfg.R2_ENDPOINT || '').replace(/\/+$/, '');
  if (!cfg.R2_ACCOUNT_ID || !cfg.R2_ACCESS_KEY_ID || !cfg.R2_SECRET_ACCESS_KEY || !cfg.R2_BUCKET || !endpoint) {
    throw new Error('Missing R2 config in r2.env (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT)');
  }
  cfg.region = 'auto'; // R2 accepts "auto"; keep region param for signing correctness
  cfg.bucket = cfg.R2_BUCKET;
  cfg.accountId = cfg.R2_ACCOUNT_ID;
  cfg.publicBase = (cfg.R2_PUBLIC_BASE || `${endpoint}/${cfg.bucket}`).replace(/\/+$/, '');
  return cfg;
}

const sha256hex = (data) => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key, data, enc = 'hex') => crypto.createHmac('sha256', key).update(data).digest(enc);
// AWS SigV4 key-derivation — chain raw bytes use karti hai, sirf final sig hex
const deriveSigningKey = (secret, date, region, service) => {
  let k = crypto.createHmac('sha256', secret).update(date).digest();
  k = crypto.createHmac('sha256', k).update(region).digest();
  k = crypto.createHmac('sha256', k).update(service).digest();
  return crypto.createHmac('sha256', k).update('aws4_request').digest();
};

function canonicalQuery(params) {
  const keys = Object.keys(params).sort();
  if (!keys.length) return '';
  const enc = (s) => encodeURIComponent(s).replace(/!/g, '%21').replace(/'/g, "%27").replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\*/g, '%2A');
  return keys.map((k) => `${enc(k)}=${enc(params[k])}`).join('&');
}

function sign({ cfg, method, key, query = {}, headers = {}, sha256Hash, ttlSeconds }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'); // YYYYMMDDTHHMMSSZ
  const date = amzDate.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;

  // canonical URI — R2 S3 = path-style, bucket name URI me hoti hai
  let canonicalURI = key
    ? `/${cfg.bucket}/${key.split('/').map((p) => encodeURIComponent(p).replace(/\(/g, '%28').replace(/\)/g, '%29')).join('/')}`
    : `/${cfg.bucket}/`; // S3 ListObjectsV2 quirk: root path trailing-slash

  // presigned?
  if (ttlSeconds) {
    const expires = String(Math.floor(ttlSeconds));
    const q = Object.assign({}, query, {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${cfg.R2_ACCESS_KEY_ID}/${scope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': expires,
      'X-Amz-SignedHeaders': 'host',
    });
    const canonQs = canonicalQuery(q);
    const canonicalRequest = `${method}\n${canonicalURI}\n${canonQs}\nhost:${cfg.accountId}.r2.cloudflarestorage.com\n\nhost\nUNSIGNED-PAYLOAD`;
    const sts = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256hex(canonicalRequest)}`;
    const signingKey = deriveSigningKey(cfg.R2_SECRET_ACCESS_KEY, date, 'auto', 's3');
    const sig = hmac(signingKey, sts);
    return { q, sig, expires };
  }

  // standard signed request — headers ko lowercase-normalize karke sign karo
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const finalSha = sha256Hash || sha256hex('UNSIGNED-PAYLOAD');
  const signHeaders = { host };
  for (const [k, v] of Object.entries(headers)) {
    const lk = String(k).toLowerCase();
    if (lk === 'host') continue;
    signHeaders[lk] = String(v).trim();
  }
  signHeaders['x-amz-date'] = amzDate;
  signHeaders['x-amz-content-sha256'] = finalSha;
  const signedHeaderKeys = Object.keys(signHeaders).sort();
  const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${signHeaders[k]}\n`).join('');
  const signedHeadersList = signedHeaderKeys.join(';');
  const canonQs = canonicalQuery(query);
  const canonicalRequest = [method, canonicalURI, canonQs, canonicalHeaders, signedHeadersList, finalSha].join('\n');
  const sts = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256hex(canonicalRequest)}`;
  const signingKey = deriveSigningKey(cfg.R2_SECRET_ACCESS_KEY, date, 'auto', 's3');
  const sig = hmac(signingKey, sts);
  // `host` request headers me explicitly mat bhejo (URL me implicit hai)
  const sendHeaders = {};
  for (const [k, v] of Object.entries(signHeaders)) {
    if (k === 'host') continue;
    sendHeaders[k === 'content-type' ? 'Content-Type' : k === 'cache-control' ? 'Cache-Control' : k] = v;
  }
  sendHeaders.Authorization = `AWS4-HMAC-SHA256 Credential=${cfg.R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signedHeadersList}, Signature=${sig}`;
  return { headers: sendHeaders };
}

function buildPublicUrl(cfg, key) {
  return `${cfg.publicBase}/${key.split('/').map((p) => encodeURIComponent(p)).join('/')}`;
}

function buildPresignedUrl(cfg, key, ttl = 3600) {
  const { q, sig, expires } = sign({ cfg, method: 'GET', key, ttlSeconds: ttl });
  const url = `${cfg.publicBase}/${key.split('/').map((p) => encodeURIComponent(p)).join('/')}`;
  const qs = Object.entries(q).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${url}?${qs}&X-Amz-Signature=${sig}`;
}

async function s3List(cfg, prefix = '') {
  // S3 quirk: bucket-root listing ka URL + canonical URI `/bucket/` (trailing slash)
  const listQuery = { 'list-type': '2' };
  if (prefix) listQuery.prefix = prefix;
  // GET = no body → x-amz-content-sha256 = empty-string hash
  const { headers } = sign({ cfg, method: 'GET', key: '', query: listQuery, headers: {}, sha256Hash: sha256hex('') });
  const qs = Object.entries(listQuery).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const res = await fetch(`${cfg.publicBase}/?${qs}`, { headers });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`LIST ${res.status}: ${t.slice(0, 200)}`);
  }
  const text = await res.text();
  return [...text.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
}

async function s3Request(cfg, method, key, opts = {}) {
  const body = opts.body;
  const headers = { 'Content-Type': opts.contentType || 'application/octet-stream' };
  if (opts.cacheControl) headers['Cache-Control'] = opts.cacheControl;
  // R2 actual payload SHA maangta hai (UNSIGNED-PAYLOAD sirf streaming ke liye AWS)
  const sha = body ? sha256hex(body) : sha256hex('');
  const { headers: signedHeaders } = sign({ cfg, method, key, headers, sha256Hash: sha });
  const url = key
    ? `${cfg.publicBase}/${key.split('/').map((p) => encodeURIComponent(p)).join('/')}`
    : cfg.publicBase;
  const res = await fetch(url, {
    method,
    headers: signedHeaders,
    body: method === 'PUT' ? body : undefined,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`${method} ${res.status} ${key}: ${t.slice(0, 200)}`);
  }
  return res;
}

// ---------- CLI ----------
import { fileURLToPath } from 'node:url';
const isMain = process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
const [,, cmd, ...args] = process.argv;
(async () => {
  const cfg = loadConfig();
  switch (cmd) {
    case 'list': {
      const keys = await s3List(cfg, args[0] || '');
      console.log(keys.length ? keys.join('\n') : '(empty)');
      break;
    }
    case 'upload': {
      const file = args[0];
      if (!file) throw new Error('usage: upload <file> [key]');
      const key = args[1] || `reward-ad/${path.basename(file)}`;
      const buf = fs.readFileSync(file);
      const ext = path.extname(file).toLowerCase();
      const ct =
        ext === '.png' ? 'image/png'
        : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
        : ext === '.webp' ? 'image/webp'
        : ext === '.mp4' ? 'video/mp4'
        : ext === '.webm' ? 'video/webm'
        : ext === '.html' ? 'text/html'
        : 'application/octet-stream';
      await s3Request(cfg, 'PUT', key, { body: buf, contentType: ct, cacheControl: 'public, max-age=31536000, immutable' });
      console.log('uploaded:', buildPublicUrl(cfg, key));
      break;
    }
    case 'get': {
      const key = args[0];
      if (!key) throw new Error('usage: get <key> [outFile]');
      const res = await s3Request(cfg, 'GET', key, {});
      const buf = Buffer.from(await res.arrayBuffer());
      if (args[1]) fs.writeFileSync(args[1], buf);
      else process.stdout.write(buf);
      console.error('ok', key, buf.length, 'bytes');
      break;
    }
    case 'delete': {
      const key = args[0];
      if (!key) throw new Error('usage: delete <key>');
      await s3Request(cfg, 'DELETE', key, {});
      console.log('deleted:', key);
      break;
    }
    case 'presign': {
      const key = args[0];
      const ttl = parseInt(args[1] || '3600', 10);
      if (!key) throw new Error('usage: presign <key> [ttlSeconds]');
      console.log(buildPresignedUrl(cfg, key, ttl));
      break;
    }
    case 'publish-reward': {
      const file = args[0];
      if (!file) throw new Error('usage: publish-reward <file>');
      const ext = path.extname(file).toLowerCase();
      const kind =
        ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' ? 'image'
        : ext === '.mp4' || ext === '.webm' ? 'video'
        : ext === '.html' ? 'iframe'
        : 'image';
      const key = `reward-ad/reward${ext}`;
      const buf = fs.readFileSync(file);
      await s3Request(cfg, 'PUT', key, {
        body: buf,
        contentType: kind === 'image' ? `image/${ext.slice(1) === 'jpg' ? 'jpeg' : ext.slice(1)}` : kind === 'video' ? `video/${ext.slice(1)}` : 'text/html',
        cacheControl: 'public, max-age=31536000, immutable',
      });
      const publicUrl = buildPublicUrl(cfg, key);
      const manifest = {
        src: publicUrl,
        kind,
        waitSeconds: 7,
        label: 'Reward Ad',
        updatedAt: new Date().toISOString(),
      };
      const publicDir = path.resolve(process.cwd(), 'public');
      fs.mkdirSync(publicDir, { recursive: true });
      fs.writeFileSync(path.join(publicDir, 'reward-ad.json'), JSON.stringify(manifest, null, 2));
      console.log('published reward ad:');
      console.log(JSON.stringify(manifest, null, 2));
      break;
    }
    default:
      console.log('commands: list | upload | get | delete | presign | publish-reward');
      process.exit(cmd ? 1 : 0);
  }
})().catch((e) => {
  console.error('r2-aws error:', e.message || e);
  process.exit(1);
});
}

export { loadConfig, s3Request, s3List, buildPresignedUrl, buildPublicUrl, sign, sha256hex };
