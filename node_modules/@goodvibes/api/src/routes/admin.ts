import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { BookingStatus, BookingType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { adminAuthMiddleware, AuthedRequest, signAdminToken } from '../middleware/auth';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const updateBookingSchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  spaceId: z.string().uuid().nullable().optional(),
  adminNotes: z.string().max(500).nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timeSlot: z.string().min(4).max(16).optional(),
  guestCount: z.coerce.number().int().min(1).max(80).optional(),
});

const createBlockedSlotSchema = z.object({
  spaceId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().min(4).max(16).nullable().optional(),
  reason: z.string().trim().max(200).optional().default('Private booking'),
});

const offerSchema = z.object({
  code: z.string().trim().min(3).max(24).transform((v) => v.toUpperCase()),
  title: z.string().trim().min(4).max(140),
  description: z.string().trim().min(4).max(300),
  validUntil: z.string().trim().max(32).nullable().optional(),
  active: z.boolean().optional().default(true),
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const admin = await prisma.adminUser.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (!admin) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signAdminToken({
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    });

    res.json({
      token,
      admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
    });
  } catch (err) {
    next(err);
  }
});

router.use(adminAuthMiddleware);

router.get('/me', (req: AuthedRequest, res) => {
  res.json({ admin: req.admin });
});

router.get('/stats', async (_req, res, next) => {
  try {
    const today = new Date().toISOString().slice(0, 10);

    const [
      totalBookings,
      pendingCount,
      todayCount,
      celebrationEventCount,
      byTypeRaw,
      byUtmRaw,
      offers,
    ] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: 'PENDING' } }),
      prisma.booking.count({
        where: { date: today, status: { not: 'CANCELLED' } },
      }),
      prisma.booking.count({
        where: {
          type: { in: ['CELEBRATION', 'MEETING', 'EVENT'] },
          status: { not: 'CANCELLED' },
        },
      }),
      prisma.booking.groupBy({
        by: ['type'],
        _count: { _all: true },
      }),
      prisma.booking.groupBy({
        by: ['utmSource'],
        _count: { _all: true },
      }),
      prisma.offer.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);

    const totalRedemptions = offers.reduce((sum, o) => sum + o.redemptionCount, 0);

    res.json({
      today,
      totalBookings,
      pendingCount,
      todayCount,
      celebrationEventCount,
      totalRedemptions,
      byType: byTypeRaw.map((row) => ({ type: row.type, count: row._count._all })),
      byUtm: byUtmRaw.map((row) => ({
        source: row.utmSource || 'direct',
        count: row._count._all,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const type = req.query.type ? String(req.query.type) : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;
    const search = req.query.search ? String(req.query.search).trim() : undefined;

    const where: Record<string, unknown> = {};
    if (status && status !== 'ALL' && status in BookingStatus) {
      where.status = status as BookingStatus;
    }
    if (type && type !== 'ALL' && type in BookingType) {
      where.type = type as BookingType;
    }
    if (date) {
      where.date = date;
    }
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { customerName: { contains: search, mode: 'insensitive' } },
        { customerPhone: { contains: search, mode: 'insensitive' } },
      ];
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        space: { select: { id: true, slug: true, name: true } },
      },
      orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }, { createdAt: 'desc' }],
    });

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.patch('/bookings/:id', async (req, res, next) => {
  try {
    const data = updateBookingSchema.parse(req.body);
    const booking = await prisma.booking.update({
      where: { id: req.params.id },
      data,
      include: {
        space: { select: { id: true, slug: true, name: true } },
      },
    });
    res.json({ booking });
  } catch (err) {
    next(err);
  }
});

router.delete('/bookings/:id', async (req, res, next) => {
  try {
    await prisma.booking.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/spaces', async (_req, res, next) => {
  try {
    const spaces = await prisma.space.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        blockedSlots: {
          orderBy: { date: 'asc' },
        },
      },
    });
    res.json({ spaces });
  } catch (err) {
    next(err);
  }
});

router.get('/blocked-slots', async (_req, res, next) => {
  try {
    const blockedSlots = await prisma.blockedSlot.findMany({
      include: { space: { select: { id: true, slug: true, name: true } } },
      orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }],
    });
    res.json({ blockedSlots });
  } catch (err) {
    next(err);
  }
});

router.post('/blocked-slots', async (req, res, next) => {
  try {
    const data = createBlockedSlotSchema.parse(req.body);
    const blockedSlot = await prisma.blockedSlot.create({
      data: {
        spaceId: data.spaceId,
        date: data.date,
        timeSlot: data.timeSlot || null,
        reason: data.reason || 'Private booking',
      },
      include: { space: { select: { id: true, slug: true, name: true } } },
    });
    res.status(201).json({ blockedSlot });
  } catch (err) {
    next(err);
  }
});

router.delete('/blocked-slots/:id', async (req, res, next) => {
  try {
    await prisma.blockedSlot.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/offers', async (_req, res, next) => {
  try {
    const offers = await prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ offers });
  } catch (err) {
    next(err);
  }
});

router.post('/offers', async (req, res, next) => {
  try {
    const data = offerSchema.parse(req.body);
    if (data.active) {
      await prisma.offer.updateMany({ data: { active: false } });
    }
    const offer = await prisma.offer.create({ data });
    res.status(201).json({ offer });
  } catch (err) {
    next(err);
  }
});

router.patch('/offers/:id', async (req, res, next) => {
  try {
    const data = offerSchema.partial().parse(req.body);
    if (data.active) {
      await prisma.offer.updateMany({
        where: { id: { not: req.params.id } },
        data: { active: false },
      });
    }
    const offer = await prisma.offer.update({
      where: { id: req.params.id },
      data,
    });
    res.json({ offer });
  } catch (err) {
    next(err);
  }
});

router.post('/offers/:id/redeem', async (req, res, next) => {
  try {
    const offer = await prisma.offer.update({
      where: { id: req.params.id },
      data: { redemptionCount: { increment: 1 } },
    });
    res.json({ offer });
  } catch (err) {
    next(err);
  }
});

export default router;
