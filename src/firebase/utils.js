// Utility functions & API-backed helpers (no direct client DB access)
import { apiFetch } from '../utils/apiClient';

export function emailToKey(email) {
  return String(email || '').replace(/\./g, ',');
}

export function buildDailyMap(days = 90) {
  const out = {};
  const t = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(t);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    out[key] = { impressions: 0, cpm: 0, earning: 0 };
  }
  return out;
}

export function formatMoney(num = 0) {
  const n = Number(num) || 0;
  return n.toFixed(2);
}

export function formatNumber(num = 0) {
  const n = Number(num) || 0;
  return n.toLocaleString('en-IN');
}

export function formatDateLabel(iso) {
  const [y, m, d] = iso.split('-');
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateFromTs(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export async function createUserNode(_user, name) {
  await apiFetch('/api/auth', {
    method: 'POST',
    body: { action: 'create', name },
  });
}

export async function ensureUserNode(user) {
  if (!user?.email) return 'existing';
  const res = await apiFetch('/api/auth', {
    method: 'POST',
    body: { action: 'ensure', name: user.displayName || '' },
  });
  return res.mode || 'existing';
}

export function extractCodeFromUrl(url) {
  const match = String(url || '').match(/\/s\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export async function saveWebLink(_emailKey, _email, longUrl) {
  return apiFetch('/api/links', {
    method: 'POST',
    body: { action: 'create', longUrl },
  });
}

export function generateReferralCode(email, index) {
  const hash = (email + index).split('').reduce((acc, char) => {
    return (acc << 5) - acc + char.charCodeAt(0);
  }, 0);
  return Math.abs(hash).toString(36).substring(0, 8).toUpperCase();
}

export function buildDailyMap10Days() {
  const out = {};
  const base = new Date();
  for (let i = -9; i <= 0; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    out[key] = { impressions: 0, cpm: 0, earning: 0 };
  }
  return out;
}

export async function getOrCreateReferralCode() {
  const res = await apiFetch('/api/referrals');
  return res.code || '';
}

export async function attachReferralCode(_user, refCode) {
  const code = String(refCode || '').trim().toUpperCase();
  if (!code) return false;
  const res = await apiFetch('/api/auth', {
    method: 'POST',
    body: { action: 'attachReferral', refCode: code },
  });
  return !!res.attached;
}
