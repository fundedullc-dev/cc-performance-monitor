import fs from 'node:fs';
import path from 'node:path';

/**
 * Appends a single JSON object as a line to a JSONL file.
 * Creates the file (and parent directories) if they do not exist.
 *
 * @param {string} filePath - Absolute path to the .jsonl file
 * @param {object} obj - Object to serialize and append
 */
export function appendLine(filePath, obj) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.appendFileSync(filePath, JSON.stringify(obj) + '\n', 'utf-8');
}

/**
 * Reads parsed JSON objects from a JSONL file starting at a byte offset.
 * Useful for tailing a file without re-reading previously consumed data.
 *
 * @param {string} filePath - Absolute path to the .jsonl file
 * @param {number} [byteOffset=0] - Byte position to start reading from
 * @returns {{ lines: object[], newOffset: number }}
 *   lines — array of parsed JSON objects
 *   newOffset — byte position after the last complete line read
 */
export function readLines(filePath, byteOffset = 0) {
  if (!fs.existsSync(filePath)) {
    return { lines: [], newOffset: byteOffset };
  }

  const stat = fs.statSync(filePath);
  if (stat.size <= byteOffset) {
    return { lines: [], newOffset: byteOffset };
  }

  const buf = Buffer.alloc(stat.size - byteOffset);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, buf, 0, buf.length, byteOffset);
  } finally {
    fs.closeSync(fd);
  }

  const text = buf.toString('utf-8');
  const rawLines = text.split('\n');
  const lines = [];
  let consumed = 0;

  for (const raw of rawLines) {
    // Account for the newline delimiter (except possibly the last segment)
    const lineBytes = Buffer.byteLength(raw, 'utf-8') + 1; // +1 for '\n'

    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      consumed += lineBytes;
      continue;
    }

    try {
      lines.push(JSON.parse(trimmed));
      consumed += lineBytes;
    } catch {
      // Incomplete line at end of file — stop here, do not advance offset
      break;
    }
  }

  return { lines, newOffset: byteOffset + consumed };
}

/**
 * Rotates a JSONL file if it exceeds the maximum byte size.
 * The current file is renamed to `.1.jsonl` (overwriting any previous backup)
 * and a fresh empty file is created in its place.
 *
 * @param {string} filePath - Absolute path to the .jsonl file
 * @param {number} [maxBytes=52428800] - Size threshold in bytes (default 50 MB)
 * @returns {boolean} True if rotation occurred, false otherwise
 */
export function rotateIfNeeded(filePath, maxBytes = 50 * 1024 * 1024) {
  if (!fs.existsSync(filePath)) {
    return false;
  }

  const stat = fs.statSync(filePath);
  if (stat.size <= maxBytes) {
    return false;
  }

  // Build backup path: foo.jsonl -> foo.1.jsonl
  const ext = path.extname(filePath);
  const base = filePath.slice(0, -ext.length);
  const backupPath = `${base}.1${ext}`;

  // Rename current to backup (overwrites existing backup)
  fs.renameSync(filePath, backupPath);

  // Create a fresh empty file
  fs.writeFileSync(filePath, '', 'utf-8');

  return true;
}
