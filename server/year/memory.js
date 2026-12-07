let document = null;

function clone(value) {
  return value == null ? null : JSON.parse(JSON.stringify(value));
}

export function createMemoryStore() {
  return {
    kind: 'memory',
    async load() {
      return clone(document);
    },
    async save(board, baseUpdatedAt) {
      if (document && document.updatedAt !== baseUpdatedAt) {
        return { conflict: true, board: clone(document) };
      }
      document = clone(board);
      return { conflict: false, board: clone(document) };
    },
  };
}

export function resetMemoryStore() {
  document = null;
}
