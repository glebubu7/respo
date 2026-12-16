/**
 * Channel-aware EPG query helpers.
 *
 * Stored XMLTV timestamps are absolute instants and are never modified.
 * Regional offsets are applied to copies returned to the UI, before the
 * current/previous/next programme is selected.
 */
import {
  applyChannelEpgOffset,
  channelEpgOffsetMinutes,
} from './epgTime.js';

/**
 * Returns a display copy of a programme with the channel's regional offset.
 * The source record is never mutated.
 * @param {Object} programme
 * @param {string} channelName
 * @returns {Object}
 */
export function programmeForChannel(programme, channelName) {
  const offsetMinutes = channelEpgOffsetMinutes(channelName);
  return {
    ...programme,
    start: applyChannelEpgOffset(programme.start, offsetMinutes),
    stop: applyChannelEpgOffset(programme.stop, offsetMinutes),
    offsetMinutes,
  };
}

/**
 * Selects the nearest previous programme, the current programme (if any),
 * and a limited number of upcoming programmes for a channel.
 *
 * `programmes` must contain records for one XMLTV channel. Filtering by
 * XMLTV channel ID is deliberately kept outside this pure helper so the
 * matching layer can later support tvg-id, names and manual mappings.
 *
 * @param {Object[]} programmes
 * @param {string} channelName
 * @param {number} [now]
 * @param {number} [futureCount]
 * @returns {{previous: Object|null, current: Object|null, next: Object[], offsetMinutes: number}}
 */
export function programmeWindow(programmes, channelName, now, futureCount) {
  const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const count = Number.isFinite(Number(futureCount))
    ? Math.max(0, Math.min(10, Math.floor(Number(futureCount))))
    : 3;
  const offsetMinutes = channelEpgOffsetMinutes(channelName);
  const sorted = (Array.isArray(programmes) ? programmes : [])
    .filter((item) => item && Number.isFinite(Number(item.start))
      && Number.isFinite(Number(item.stop)) && Number(item.stop) > Number(item.start))
    .map((item) => ({
      ...item,
      start: applyChannelEpgOffset(item.start, offsetMinutes),
      stop: applyChannelEpgOffset(item.stop, offsetMinutes),
      offsetMinutes,
    }))
    .sort((a, b) => a.start - b.start);

  let previous = null;
  let current = null;
  const next = [];

  for (const item of sorted) {
    if (item.start <= timestamp && item.stop > timestamp) {
      // If malformed/overlapping feeds contain multiple current entries,
      // prefer the one that started most recently.
      if (!current || item.start > current.start) current = item;
    } else if (item.stop <= timestamp) {
      if (!previous || item.stop > previous.stop) previous = item;
    } else if (item.start > timestamp && next.length < count) {
      next.push(item);
    }
  }

  return { previous, current, next, offsetMinutes };
}

/**
 * Returns all programmes intersecting a display-time interval.
 * Useful for the full guide grid; interval bounds use the same channel
 * offset as programmeWindow().
 *
 * @param {Object[]} programmes
 * @param {string} channelName
 * @param {number} from
 * @param {number} to
 * @returns {Object[]}
 */
export function programmesInRange(programmes, channelName, from, to) {
  const start = Number(from);
  const end = Number(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const offsetMinutes = channelEpgOffsetMinutes(channelName);
  return (Array.isArray(programmes) ? programmes : [])
    .filter((item) => item && Number.isFinite(Number(item.start))
      && Number.isFinite(Number(item.stop)) && Number(item.stop) > Number(item.start))
    .map((item) => ({
      ...item,
      start: applyChannelEpgOffset(item.start, offsetMinutes),
      stop: applyChannelEpgOffset(item.stop, offsetMinutes),
      offsetMinutes,
    }))
    .filter((item) => item.stop > start && item.start < end)
    .sort((a, b) => a.start - b.start);
}
