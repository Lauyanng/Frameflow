'use strict';

const fs = require('node:fs');
const MAX_RANGE_BYTES = 128 * 1024;

function agentRangePath(projectFile) {
  return `${projectFile}.agent-range.json`;
}

function readAgentRange(projectFile) {
  let handle;
  try {
    const file = agentRangePath(fs.realpathSync(projectFile));
    if (fs.realpathSync(file) !== file) return null;
    handle = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat = fs.fstatSync(handle);
    if (!stat.isFile() || stat.size > MAX_RANGE_BYTES) return null;
    const buffer = Buffer.alloc(stat.size);
    const bytes = fs.readSync(handle, buffer, 0, buffer.length, 0);
    return JSON.parse(buffer.toString('utf8', 0, bytes));
  } catch {
    return null;
  } finally {
    if (handle !== undefined) fs.closeSync(handle);
  }
}

module.exports = { agentRangePath, readAgentRange, MAX_RANGE_BYTES };
