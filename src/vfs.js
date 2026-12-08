// The file system `kubectl apply -f` reads from. Anything with
// readFile(path) -> string | undefined (sync or async) works; this is the
// in-memory default.

function normalize(path) {
  return String(path).replace(/^\.\//, "").replace(/\/+/g, "/").replace(/\/$/, "");
}

export function createMemoryFs(initial = {}) {
  const files = new Map();
  for (const [p, c] of Object.entries(initial)) files.set(normalize(p), String(c));
  return {
    readFile(path) {
      return files.get(normalize(path));
    },
    writeFile(path, contents) {
      files.set(normalize(path), String(contents));
    },
    removeFile(path) {
      return files.delete(normalize(path));
    },
    // Files directly or indirectly inside a directory, for `apply -f dir/`.
    listDir(path) {
      const dir = normalize(path);
      if (dir === "" || dir === ".") return [...files.keys()].sort();
      return [...files.keys()].filter((f) => f.startsWith(dir + "/")).sort();
    },
    list() {
      return [...files.keys()].sort();
    },
  };
}
