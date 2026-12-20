"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nowIstParts = nowIstParts;
exports.isTimeInRange = isTimeInRange;
exports.istMonthBounds = istMonthBounds;
exports.istYmd = istYmd;
const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** Cafe wall-clock (Asia/Kolkata) parts for a moment in time. */
function nowIstParts(date = new Date()) {
    const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        weekday: 'short',
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return {
        ymd: `${parts.year}-${parts.month}-${parts.day}`,
        hm: `${hour}:${parts.minute}`,
        hour: Number(hour),
        weekday: WEEKDAY[parts.weekday] ?? date.getDay(),
    };
}
/** True when hm (HH:mm) is inside [start, end). Windows may wrap past midnight. */
function isTimeInRange(hm, start, end) {
    if (start === end)
        return true;
    if (start < end)
        return hm >= start && hm < end;
    return hm >= start || hm < end;
}
/** Inclusive IST calendar month bounds. month is 1–12. */
function istMonthBounds(year, month) {
    const m = String(month).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const start = new Date(`${year}-${m}-01T00:00:00+05:30`);
    const endExclusive = new Date(start.getTime() + lastDay * 24 * 60 * 60 * 1000);
    return {
        year,
        month,
        period: `${year}-${m}`,
        from: `${year}-${m}-01`,
        to: `${year}-${m}-${String(lastDay).padStart(2, '0')}`,
        start,
        endExclusive,
        lastDay,
    };
}
function istYmd(date) {
    return nowIstParts(date).ymd;
}
