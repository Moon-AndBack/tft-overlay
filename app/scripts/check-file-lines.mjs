import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_LINES = 500;
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.css']);
const SKIP_DIRS = new Set(['node_modules', 'dist']);

async function collectSourceFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      files.push(...(await collectSourceFiles(fullPath)));
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

function countLines(content) {
  if (content.length === 0) {
    return 0;
  }
  const lines = content.split(/\r\n|\n|\r/);
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.length;
}

const files = await collectSourceFiles(SRC_DIR);
if (files.length === 0) {
  console.error('check:lines FAIL — 0 个文件（src 下未找到 .ts/.tsx/.css）');
  process.exit(1);
}

const results = await Promise.all(
  files.map(async (fullPath) => {
    const content = await readFile(fullPath, 'utf8');
    return {
      relativePath: `src/${path.relative(SRC_DIR, fullPath).split(path.sep).join('/')}`,
      lines: countLines(content),
    };
  }),
);

results.sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));

const violations = results.filter((result) => result.lines > MAX_LINES);
if (violations.length > 0) {
  const output = [
    `check:lines FAIL — ${violations.length} 个文件超过 ${MAX_LINES} 行`,
    ...violations.map(
      (violation) =>
        `  ${violation.relativePath}: ${violation.lines} 行（超出 ${violation.lines - MAX_LINES}）`,
    ),
  ];
  console.error(output.join('\n'));
  process.exit(1);
}

const longest = results.reduce((max, result) => (result.lines > max.lines ? result : max));
console.log(
  `check:lines OK — ${results.length} 个文件，最大 ${longest.lines} 行（${longest.relativePath}）`,
);
