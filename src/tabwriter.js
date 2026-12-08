// A port of the column logic of Go's text/tabwriter, which kubectl uses for
// every table (cli-runtime printers/tabwriter.go: minwidth 6, padding 3) and
// for describe output (kubectl describe tabbedString: minwidth 0, padding 2).
// Go text/tabwriter: Copyright 2009 The Go Authors, BSD-3-Clause (see NOTICE).
// Cells are terminated by "\t"; the text after the last tab on a line is not
// part of any column. A column block is a run of consecutive lines that have
// a cell in that column, exactly as in Go.

export class TabWriter {
  constructor({ minwidth = 0, padding = 1 } = {}) {
    this.minwidth = minwidth;
    this.padding = padding;
    this.out = "";
    this.buf = "";
  }

  write(text) {
    this.buf += text;
    return this;
  }

  // Formats everything written so far, like tabwriter.Writer.Flush.
  flush() {
    if (this.buf.length > 0) {
      this.out += formatBlock(this.buf, this.minwidth, this.padding);
      this.buf = "";
    }
    return this;
  }

  toString() {
    this.flush();
    return this.out;
  }
}

function formatBlock(text, minwidth, padding) {
  const endsWithNewline = text.endsWith("\n");
  const rawLines = text.split("\n");
  if (endsWithNewline) rawLines.pop();
  const lines = rawLines.map((l) => l.split("\t"));
  const widths = [];
  let out = "";

  const cellWidth = (s) => [...s].length;

  const writeLines = (line0, line1) => {
    for (let i = line0; i < line1; i++) {
      const line = lines[i];
      for (let j = 0; j < line.length; j++) {
        const c = line[j];
        out += c;
        if (j < widths.length && j < line.length - 1) {
          out += " ".repeat(Math.max(0, widths[j] - cellWidth(c)));
        }
      }
      if (i < lines.length - 1 || endsWithNewline) out += "\n";
    }
  };

  const format = (line0, line1) => {
    const column = widths.length;
    for (let t = line0; t < line1; t++) {
      if (column >= lines[t].length - 1) continue;
      writeLines(line0, t);
      line0 = t;
      let width = minwidth;
      for (; t < line1; t++) {
        const line = lines[t];
        if (column >= line.length - 1) break;
        const w = cellWidth(line[column]) + padding;
        if (w > width) width = w;
      }
      widths.push(width);
      format(line0, t);
      widths.pop();
      line0 = t;
    }
    writeLines(line0, line1);
  };

  format(0, lines.length);
  return out;
}

// kubectl get tables: GetNewTabWriter(minwidth 6, tabwidth 4, padding 3).
export function kubectlTable(rows) {
  const w = new TabWriter({ minwidth: 6, padding: 3 });
  for (const row of rows) w.write(row.join("\t") + "\n");
  return w.toString();
}
