import fs from 'node:fs/promises';
import path from 'node:path';

export function defaultYearBoardFile() {
  return path.join(process.cwd(), '.data', 'year-board.json');
}

async function readBoard(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function createFileStore(file = process.env.YEAR_BOARD_FILE || defaultYearBoardFile()) {
  return {
    kind: 'file',
    file,
    async load() {
      return readBoard(file);
    },
    async save(board, baseUpdatedAt) {
      const current = await readBoard(file);
      if (current && current.updatedAt !== baseUpdatedAt) {
        return { conflict: true, board: current };
      }
      await fs.mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(board), 'utf8');
      await fs.rename(temporary, file);
      return { conflict: false, board };
    },
  };
}
