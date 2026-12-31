import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../modules/auth/middleware';
import { dbSet, dbGet, dbGetAll, dbRemove, paths } from '../modules/database/database';
import type { Proposal } from '@domain';
import { v4 as uuidv4 } from 'uuid';

export const urlShortenerRouter = Router();
// Analytics endpoint is public (for click tracking); all others require auth

interface ShortUrl {
  shortId: string;
  userId: string;
  originalUrl: string;
  alias?: string;
  shortCode: string;
  shortUrl: string;
  qrCode?: string;
  password?: string;
  expiresAt?: string;
  totalClicks: number;
  uniqueVisitors: number;
  analytics: ClickEvent[];
  createdAt: string;
  updatedAt: string;
  proposalId?: string;
}

interface ClickEvent {
  timestamp: string;
  country: string;
  device: string;
  browser: string;
  os: string;
  referrer: string;
}

const generateShortCode = (alias?: string): string => {
  if (alias?.trim()) return alias.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
  return Math.random().toString(36).slice(2, 8);
};

const generateQrDataUrl = (url: string): string => {
  // Return a QR code URL using a public QR service
  return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`;
};

// ─── Create short URL ─────────────────────────────────────────────────────────

urlShortenerRouter.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      originalUrl, alias, password, expiresAt, proposalId,
    } = req.body as {
      originalUrl: string; alias?: string; password?: string;
      expiresAt?: string; proposalId?: string;
    };

    if (!originalUrl?.trim()) return res.status(400).json({ message: 'originalUrl is required' });

    try { new URL(originalUrl); } catch {
      return res.status(400).json({ message: 'Invalid URL format' });
    }

    const shortId   = uuidv4();
    const shortCode = proposalId ? uuidv4() : generateShortCode(alias);
    if (proposalId) {
      if (!/^[a-zA-Z0-9_-]+$/.test(proposalId) || password || expiresAt) {
        return res.status(400).json({ message: 'Proposal links require a valid ID and are public to anyone with the link.' });
      }
      const proposal = await dbGet<Proposal>(paths.proposal(req.userId!, proposalId));
      if (!proposal) return res.status(404).json({ message: 'Save the proposal before sharing.' });
      await dbSet(`shared_proposals/${proposalId}`, proposal);
    }
    // Use the web app domain for short URLs so they look like your-app.vercel.app/s/xxx
    const appUrl  = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://automatework-web.vercel.app';
    const shortUrl  = `${appUrl}/s/${shortCode}`;

    const entry: ShortUrl = {
      shortId,
      userId: req.userId!,
      originalUrl: originalUrl.trim(),
      alias: alias?.trim(),
      shortCode,
      shortUrl,
      qrCode:    generateQrDataUrl(shortUrl),
      password:  password?.trim() || undefined,
      expiresAt: expiresAt || undefined,
      totalClicks: 0,
      uniqueVisitors: 0,
      analytics: [],
      proposalId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dbSet(`user_data/${req.userId}/short_urls/${shortId}`, entry);
    // Also index by shortCode for redirect lookup
    await dbSet(`short_codes/${shortCode}`, { shortId, userId: req.userId, originalUrl: entry.originalUrl, password: entry.password, expiresAt: entry.expiresAt });

    res.status(201).json({
      shortUrl: {
        ...entry,
        password: entry.password ? '••••••••' : undefined,
        isProtected: Boolean(entry.password),
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create short URL. Please try again in a moment.' });
  }
});

// ─── List user's short URLs ───────────────────────────────────────────────────

urlShortenerRouter.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const urls = await dbGetAll<ShortUrl>(`user_data/${req.userId}/short_urls`);
    const sorted = urls
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(({ password, ...rest }) => ({
        ...rest,
        // Never return the raw password — only whether protection is enabled
        password: password ? '••••••••' : undefined,
        isProtected: Boolean(password),
      }));
    res.json({ urls: sorted });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load URLs. Please try again in a moment.' });
  }
});

// ─── Get single short URL ─────────────────────────────────────────────────────

urlShortenerRouter.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const url = await dbGet<ShortUrl>(`user_data/${req.userId}/short_urls/${id}`);
    if (!url) return res.status(404).json({ message: 'Short URL not found' });
    res.json({ shortUrl: url });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message || 'Failed to load URL' });
  }
});

// ─── Delete short URL ─────────────────────────────────────────────────────────

urlShortenerRouter.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const url = await dbGet<ShortUrl>(`user_data/${req.userId}/short_urls/${id}`);
    if (!url) return res.status(404).json({ message: 'Not found' });
    await dbRemove(`user_data/${req.userId}/short_urls/${id}`);
    await dbRemove(`short_codes/${url.shortCode}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message || 'Failed to delete' });
  }
});

// ─── Redirect handler (public) ────────────────────────────────────────────────
// Kept for backward compatibility; primary path is GET /s/:code in index.ts

urlShortenerRouter.get('/r/:code', async (req, res) => {
  // Forward to the same resolver behaviour via absolute redirect to /s/:code
  const code = Array.isArray(req.params.code) ? req.params.code[0] : req.params.code;
  const qs = req.query.p ? `?p=${encodeURIComponent(String(req.query.p))}` : '';
  return res.redirect(302, `/s/${encodeURIComponent(code)}${qs}`);
});

// ─── Analytics summary ────────────────────────────────────────────────────────

urlShortenerRouter.get('/:id/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const url = await dbGet<ShortUrl>(`user_data/${req.userId}/short_urls/${id}`);
    if (!url) return res.status(404).json({ message: 'Not found' });

    const events = url.analytics ?? [];
    const byCountry: Record<string, number> = {};
    const byDevice:  Record<string, number> = {};
    const byBrowser: Record<string, number> = {};
    const byOs:      Record<string, number> = {};
    const byDay:     Record<string, number> = {};

    events.forEach((e) => {
      byCountry[e.country]  = (byCountry[e.country]  ?? 0) + 1;
      byDevice[e.device]    = (byDevice[e.device]    ?? 0) + 1;
      byBrowser[e.browser]  = (byBrowser[e.browser]  ?? 0) + 1;
      byOs[e.os]            = (byOs[e.os]            ?? 0) + 1;
      const day = e.timestamp.slice(0, 10);
      byDay[day] = (byDay[day] ?? 0) + 1;
    });

    res.json({
      totalClicks: url.totalClicks,
      recentClicks: events.slice(-50).reverse(),
      byCountry, byDevice, byBrowser, byOs,
      clicksByDay: Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])),
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message || 'Analytics failed' });
  }
});

// ─── Bulk create ──────────────────────────────────────────────────────────────

urlShortenerRouter.post('/bulk', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { urls } = req.body as { urls: Array<{ originalUrl: string; alias?: string }> };
    if (!Array.isArray(urls) || !urls.length) return res.status(400).json({ message: 'urls array required' });

    const baseUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://automatework-web.vercel.app';
    const created: ShortUrl[] = [];

    for (const item of urls.slice(0, 50)) {
      try {
        new URL(item.originalUrl);
        const shortId   = uuidv4();
        const shortCode = generateShortCode(item.alias);
        const shortUrl  = `${baseUrl}/s/${shortCode}`;
        const entry: ShortUrl = {
          shortId, userId: req.userId!,
          originalUrl: item.originalUrl, alias: item.alias,
          shortCode, shortUrl, qrCode: generateQrDataUrl(shortUrl),
          totalClicks: 0, uniqueVisitors: 0, analytics: [],
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        };
        await dbSet(`user_data/${req.userId}/short_urls/${shortId}`, entry);
        await dbSet(`short_codes/${shortCode}`, { shortId, userId: req.userId, originalUrl: entry.originalUrl });
        created.push(entry);
      } catch { /* skip invalid */ }
    }

    res.status(201).json({ created, count: created.length });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message || 'Bulk creation failed' });
  }
});

// ─── Export ───────────────────────────────────────────────────────────────────

urlShortenerRouter.get('/export/:format', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fmt = Array.isArray(req.params.format) ? req.params.format[0] : req.params.format;
    const urls = await dbGetAll<ShortUrl>(`user_data/${req.userId}/short_urls`);

    if (fmt === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="short-urls.json"`);
      return res.send(JSON.stringify(urls, null, 2));
    }

    const headers = ['Short URL','Original URL','Alias','Clicks','Created','Expires'];
    const rows = urls.map((u) => [
      u.shortUrl, u.originalUrl, u.alias ?? '', u.totalClicks,
      u.createdAt.slice(0, 10), u.expiresAt?.slice(0, 10) ?? '',
    ].join(','));

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="short-urls.csv"`);
    res.send([headers.join(','), ...rows].join('\n'));
  } catch (error) {
    res.status(500).json({ message: (error as Error).message || 'Export failed' });
  }
});
