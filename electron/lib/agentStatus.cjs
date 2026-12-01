'use strict';

const MAX_STATUS_BYTES = 4096;
const STATUS_TTL_MS = 5 * 60 * 1000;

function statusPath(projectFile) {
  return `${projectFile}.agent-status.json`;
}

function statusPayload(message) {
  if (typeof message !== 'string') throw new Error('Agent status message must be text');
  const text = message.replace(/\s+/g, ' ').trim();
  if (text.length > 120) throw new Error('Agent status message must be 120 characters or fewer');
  return { message: text, expiresAt: text ? Date.now() + STATUS_TTL_MS : 0 };
}

function activeMessage(payload, now = Date.now()) {
  if (typeof payload?.message !== 'string' || !Number.isSafeInteger(payload.expiresAt)
      || payload.expiresAt <= now || payload.expiresAt > now + STATUS_TTL_MS) return '';
  return payload.message.replace(/\s+/g, ' ').trim().slice(0, 120);
}

module.exports = { MAX_STATUS_BYTES, statusPath, statusPayload, activeMessage };
