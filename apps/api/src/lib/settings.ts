import { prisma } from './prisma';
import { isTimeInRange, nowIstParts } from './time';

const QR_ORDERING_KEY = 'qr_ordering_enabled';
const QR_SCHEDULE_KEY = 'qr_ordering_schedule';

export const QR_ORDERING_PAUSED_MESSAGE =
  'Online ordering is paused right now. Please order at the counter or ask our staff.';

export type QrOrderingSchedule = { enabled: boolean; open: string; close: string };

/** Auto hours (IST) used until staff change them: on, 12:00 PM – 10:00 PM. */
export const DEFAULT_QR_SCHEDULE: QrOrderingSchedule = { enabled: true, open: '12:00', close: '22:00' };

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidHm(value: unknown): value is string {
  return typeof value === 'string' && HM.test(value);
}

/** "22:00" -> "10:00 PM" */
export function formatHm(hm: string) {
  const [h, m] = hm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Manual master switch. Defaults to on when never saved. */
export async function isQrOrderingManuallyOn() {
  const row = await prisma.appSetting.findUnique({ where: { key: QR_ORDERING_KEY } });
  return row?.value !== false;
}

export async function setQrOrderingEnabled(enabled: boolean) {
  await prisma.appSetting.upsert({
    where: { key: QR_ORDERING_KEY },
    create: { key: QR_ORDERING_KEY, value: enabled },
    update: { value: enabled },
  });
  return enabled;
}

export async function getQrOrderingSchedule(): Promise<QrOrderingSchedule> {
  const row = await prisma.appSetting.findUnique({ where: { key: QR_SCHEDULE_KEY } });
  const v = row?.value as Partial<QrOrderingSchedule> | null | undefined;
  if (!v || typeof v !== 'object') return DEFAULT_QR_SCHEDULE;
  return {
    enabled: v.enabled !== false,
    open: isValidHm(v.open) ? v.open : DEFAULT_QR_SCHEDULE.open,
    close: isValidHm(v.close) ? v.close : DEFAULT_QR_SCHEDULE.close,
  };
}

export async function setQrOrderingSchedule(schedule: QrOrderingSchedule) {
  await prisma.appSetting.upsert({
    where: { key: QR_SCHEDULE_KEY },
    create: { key: QR_SCHEDULE_KEY, value: schedule },
    update: { value: schedule },
  });
  return schedule;
}

export type QrOrderingState = {
  /** Staff master switch. */
  manual: boolean;
  schedule: QrOrderingSchedule;
  /** Inside the auto hours right now (always true when the schedule is off). */
  inHours: boolean;
  /** Customers can order right now: master switch on AND inside the hours. */
  open: boolean;
  message: string;
};

/** Orders open only while the master switch is on and (if enabled) it is inside the auto hours (IST). */
export async function qrOrderingState(at = new Date()): Promise<QrOrderingState> {
  const [manual, schedule] = await Promise.all([isQrOrderingManuallyOn(), getQrOrderingSchedule()]);
  const inHours = !schedule.enabled || isTimeInRange(nowIstParts(at).hm, schedule.open, schedule.close);
  const open = manual && inHours;
  const message = !manual
    ? QR_ORDERING_PAUSED_MESSAGE
    : !inHours
      ? `Online ordering is open from ${formatHm(schedule.open)} to ${formatHm(schedule.close)}. Please order at the counter or come back then.`
      : '';
  return { manual, schedule, inHours, open, message };
}

/** Whether the QR order app is taking orders right now. */
export async function isQrOrderingEnabled() {
  return (await qrOrderingState()).open;
}
