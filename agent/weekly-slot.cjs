"use strict";

const DAY = 24 * 60 * 60 * 1000;

// Moscow is UTC+3. Use absolute UTC instants to avoid the host's locale and DST.
function weeklySlot(now) {
  const slot = new Date(now);
  slot.setUTCDate(slot.getUTCDate() - slot.getUTCDay());
  slot.setUTCHours(6, 0, 0, 0);
  if (slot > now) slot.setTime(slot.getTime() - 7 * DAY);
  return slot.toISOString();
}

function dueWeek(now, lastCompleted, { lockdown = false } = {}) {
  if (lockdown) return null;
  const slot = weeklySlot(now);
  const completed = Date.parse(lastCompleted);
  return Number.isFinite(completed) && completed >= Date.parse(slot) ? null : slot;
}

module.exports = { weeklySlot, dueWeek };
