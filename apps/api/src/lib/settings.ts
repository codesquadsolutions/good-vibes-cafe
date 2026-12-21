import { prisma } from './prisma';

const QR_ORDERING_KEY = 'qr_ordering_enabled';

export const QR_ORDERING_PAUSED_MESSAGE =
  'Online ordering is paused right now. Please order at the counter or ask our staff.';

/** Defaults to on when the setting has never been saved. */
export async function isQrOrderingEnabled() {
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
