import { createClient } from '@supabase/supabase-js';
import { attachDatabasePool } from '@vercel/functions';
import { MongoClient } from 'mongodb';
import { consumeRequestRateLimit, extractBearerToken, getClientAddress, requestBodyIsWithinLimit } from './security-policy.js';

let mongoPromise;
let authClient;

function getAuthClient() {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  if (!url || !key) return null;
  authClient ||= createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return authClient;
}

async function getEventsCollection() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');
  if (!mongoPromise) {
    const client = new MongoClient(process.env.MONGODB_URI, {
      appName: 'vibora-analytics',
      maxIdleTimeMS: 5000,
    });
    attachDatabasePool(client);
    mongoPromise = client.connect();
  }
  const client = await mongoPromise;
  return client.db(process.env.MONGODB_DATABASE || 'vibora').collection('auth_events');
}

async function authenticatedUser(req, res) {
  const client = getAuthClient();
  const token = extractBearerToken(req.headers.authorization);
  if (!client || !token) {
    res.status(401).json({ error: 'Sign in required.' });
    return null;
  }
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
    return null;
  }
  return data.user;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  if (!consumeRequestRateLimit(`analytics-ip:${getClientAddress(req.headers)}`, 120)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
  }
  if (req.method === 'POST') {
    if (!requestBodyIsWithinLimit(req.headers['content-length'], req.body, 2048)) {
      return res.status(413).json({ error: 'Request is too large or invalid.' });
    }
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      return res.status(415).json({ error: 'Send analytics as JSON.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)
      || Object.keys(req.body).some((key) => !['event', 'role'].includes(key))) {
      return res.status(400).json({ error: 'Unsupported analytics event.' });
    }
  }

  try {
    const user = await authenticatedUser(req, res);
    if (!user) return;
    if (!consumeRequestRateLimit(`analytics:${user.id}:${req.method}`, req.method === 'GET' ? 60 : 30)) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({ error: 'Too many analytics requests. Wait a minute and try again.' });
    }
    if (req.method === 'POST') {
      const { event, role } = req.body || {};
      if (!['signup_completed', 'login_completed'].includes(event)) {
        return res.status(400).json({ error: 'Unsupported analytics event.' });
      }
      if (!['client', 'freelancer'].includes(role) || user.user_metadata?.role !== role) {
        return res.status(400).json({ error: 'Invalid workspace role.' });
      }
      if (!process.env.MONGODB_URI) {
        return res.status(202).json({ recorded: false, connected: false });
      }
      try {
        const collection = await getEventsCollection();
        await collection.insertOne({ event, role, createdAt: new Date() });
        return res.status(202).json({ recorded: true });
      } catch {
        return res.status(202).json({ recorded: false, connected: false });
      }
    }

    const allowedAdminEmail = process.env.MASTER_ADMIN_EMAIL?.trim().toLowerCase();
    const isAdmin = Boolean(allowedAdminEmail)
      && user.email?.trim().toLowerCase() === allowedAdminEmail
      && user.app_metadata?.role === 'master_admin';
    if (!isAdmin) return res.status(403).json({ error: 'Master admin access required.' });
    if (!process.env.MONGODB_URI) {
      return res.status(200).json({ days: 30, metrics: [], connected: false });
    }
    const collection = await getEventsCollection();
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const metrics = await collection.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, event: '$event', role: '$role' }, total: { $sum: 1 } } },
      { $sort: { '_id.day': 1 } },
    ]).toArray();
    return res.status(200).json({ days: 30, metrics });
  } catch (error) {
    console.error('Analytics service unavailable.');
    return res.status(503).json({ error: 'Analytics is not configured or is temporarily unavailable.' });
  }
}
