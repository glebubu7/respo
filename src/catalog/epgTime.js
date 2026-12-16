/**
 * Channel-specific EPG clock adjustments.
 *
 * A trailing "+N" in a channel name denotes a regional feed whose schedule
 * is N hours ahead of the unsuffixed / "+0" version. XMLTV timestamps remain
 * untouched in storage; callers apply this offset only when querying or
 * displaying a channel's schedule.
 */

/**
 * Reads a regional hour suffix from a channel name.
 *
 * Examples:
 *   "НТВ+2"    -> 120
 *   "НТВ +2"   -> 120
 *   "НТВ+0"    -> 0
 *   "НТВ"      -> 0
 *   "1+1"      -> 0 (not a regional suffix)
 *
 * Only a terminal +N marker is recognised. This avoids interpreting plus
 * signs elsewhere in channel names as a timezone marker.
 *
 * @param {string} name
 * @returns {number} offset in minutes
 */
export function channelEpgOffsetMinutes(name) {
  const text = String(name || '').trim();
  const match = /([^\\d])\\s*\\+(\\d{1,2})$/.exec(text);
  if (!match) return 0;

  const hours = Number(match[2]);
  // Real-world broadcast zones are within this range. Ignore malformed
  // suffixes rather than shifting a channel by an accidental huge amount.
  if (!Number.isFinite(hours) || hours < 0 || hours > 14) return 0;
  return hours * 60;
}

/**
 * Applies a channel's display offset to an absolute EPG timestamp.
 * Do not persist this adjusted value: keep the XMLTV instant in storage.
 *
 * @param {number} timestamp Unix milliseconds
 * @param {number} offsetMinutes
 * @returns {number}
 */
export function applyChannelEpgOffset(timestamp, offsetMinutes) {
  const time = Number(timestamp);
  const offset = Number(offsetMinutes);
  if (!Number.isFinite(time) || !Number.isFinite(offset)) return timestamp;
  return time + offset * 60000;
}
