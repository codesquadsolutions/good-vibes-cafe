import { raw, Router } from 'express';
import { prisma } from '../lib/prisma';
import { requireMenuAccess } from '../middleware/auth';

export const bannerAdmin = Router();
export const bannerPublic = Router();

const validSlot = (id: string) => /^[1-5]$/.test(id);
const meta = (id: string) => 'orderBanner.' + id;
const image = (id: string) => 'orderBannerImage.' + id;

bannerPublic.get('/order-banners', async (_req, res, next) => {
  try {
    const rows = await prisma.appSetting.findMany({
      where: { key: { startsWith: 'orderBanner.' } }, orderBy: { key: 'asc' },
    });
    res.set('Cache-Control', 'no-store').json({ banners: rows.map(row => ({
      slot: row.key.slice('orderBanner.'.length), alt: row.value, version: row.updatedAt.getTime(),
    })) });
  } catch (err) { next(err); }
});

bannerPublic.get('/order-banners/:slot', async (req, res, next) => {
  try {
    const id = req.params.slot;
    if (!validSlot(id)) return res.sendStatus(404);
    const row = await prisma.appSetting.findUnique({ where: { key: image(id) } });
    if (!row || typeof row.value !== 'string') return res.sendStatus(404);
    const bytes = Buffer.from(row.value, 'base64');
    res.set('Cache-Control', 'public, max-age=300').set('X-Content-Type-Options', 'nosniff')
      .type(bytes[0] === 255 ? 'image/jpeg' : 'image/webp').send(bytes);
  } catch (err) { next(err); }
});

bannerAdmin.put('/order-banners/:slot', requireMenuAccess('happyhour'),
  raw({ type: ['image/webp', 'image/jpeg'], limit: '900kb' }), async (req, res, next) => {
    try {
      const id = String(req.params.slot);
      const alt = typeof req.query.alt === 'string' ? req.query.alt.trim() : '';
      const b = req.body;
      if (!validSlot(id) || !alt || alt.length > 160)
        return res.status(400).json({ error: 'Choose a slot and enter an offer description.' });
      if (!Buffer.isBuffer(b) || b.length < 20 ||
          !(b.readUIntBE(0, 3) === 0xffd8ff ||
            (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')))
        return res.status(400).json({ error: 'Invalid offer image.' });
      const save = (key: string, value: string) => prisma.appSetting.upsert({
        where: { key }, create: { key, value }, update: { value },
      });
      await prisma.$transaction([save(meta(id), alt), save(image(id), b.toString('base64'))]);
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

bannerAdmin.delete('/order-banners/:slot', requireMenuAccess('happyhour'), async (req, res, next) => {
  try {
    const id = String(req.params.slot);
    if (!validSlot(id)) return res.sendStatus(400);
    await prisma.appSetting.deleteMany({ where: { key: { in: [meta(id), image(id)] } } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
