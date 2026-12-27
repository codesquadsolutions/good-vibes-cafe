"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_QR_SCHEDULE = exports.QR_ORDERING_PAUSED_MESSAGE = void 0;
exports.isValidHm = isValidHm;
exports.formatHm = formatHm;
exports.isQrOrderingManuallyOn = isQrOrderingManuallyOn;
exports.setQrOrderingEnabled = setQrOrderingEnabled;
exports.getQrOrderingSchedule = getQrOrderingSchedule;
exports.setQrOrderingSchedule = setQrOrderingSchedule;
exports.qrOrderingState = qrOrderingState;
exports.isQrOrderingEnabled = isQrOrderingEnabled;
const prisma_1 = require("./prisma");
const time_1 = require("./time");
const QR_ORDERING_KEY = 'qr_ordering_enabled';
const QR_SCHEDULE_KEY = 'qr_ordering_schedule';
exports.QR_ORDERING_PAUSED_MESSAGE = 'Online ordering is paused right now. Please order at the counter or ask our staff.';
/** Auto hours (IST) used until staff change them: on, 12:00 PM – 10:00 PM. */
exports.DEFAULT_QR_SCHEDULE = { enabled: true, open: '12:00', close: '22:00' };
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
function isValidHm(value) {
    return typeof value === 'string' && HM.test(value);
}
/** "22:00" -> "10:00 PM" */
function formatHm(hm) {
    const [h, m] = hm.split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}
/** Manual master switch. Defaults to on when never saved. */
async function isQrOrderingManuallyOn() {
    const row = await prisma_1.prisma.appSetting.findUnique({ where: { key: QR_ORDERING_KEY } });
    return row?.value !== false;
}
async function setQrOrderingEnabled(enabled) {
    await prisma_1.prisma.appSetting.upsert({
        where: { key: QR_ORDERING_KEY },
        create: { key: QR_ORDERING_KEY, value: enabled },
        update: { value: enabled },
    });
    return enabled;
}
async function getQrOrderingSchedule() {
    const row = await prisma_1.prisma.appSetting.findUnique({ where: { key: QR_SCHEDULE_KEY } });
    const v = row?.value;
    if (!v || typeof v !== 'object')
        return exports.DEFAULT_QR_SCHEDULE;
    return {
        enabled: v.enabled !== false,
        open: isValidHm(v.open) ? v.open : exports.DEFAULT_QR_SCHEDULE.open,
        close: isValidHm(v.close) ? v.close : exports.DEFAULT_QR_SCHEDULE.close,
    };
}
async function setQrOrderingSchedule(schedule) {
    await prisma_1.prisma.appSetting.upsert({
        where: { key: QR_SCHEDULE_KEY },
        create: { key: QR_SCHEDULE_KEY, value: schedule },
        update: { value: schedule },
    });
    return schedule;
}
/** Orders open only while the master switch is on and (if enabled) it is inside the auto hours (IST). */
async function qrOrderingState(at = new Date()) {
    const [manual, schedule] = await Promise.all([isQrOrderingManuallyOn(), getQrOrderingSchedule()]);
    const inHours = !schedule.enabled || (0, time_1.isTimeInRange)((0, time_1.nowIstParts)(at).hm, schedule.open, schedule.close);
    const open = manual && inHours;
    const message = !manual
        ? exports.QR_ORDERING_PAUSED_MESSAGE
        : !inHours
            ? `Online ordering is open from ${formatHm(schedule.open)} to ${formatHm(schedule.close)}. Please order at the counter or come back then.`
            : '';
    return { manual, schedule, inHours, open, message };
}
/** Whether the QR order app is taking orders right now. */
async function isQrOrderingEnabled() {
    return (await qrOrderingState()).open;
}
