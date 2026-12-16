import { describe, expect, it } from "vitest";

import type { PdfTextRun } from "../text/textRuns";
import { readLayoutBlocks } from "./layoutBlocks";

function run(
  text: string,
  left: number,
  baseline: number,
  width = 125,
): PdfTextRun {
  return {
    content: [{ text, link: null }],
    left,
    right: left + width,
    baseline,
    size: 12,
    rtl: false,
    hasEol: true,
    markedIds: [],
    artifact: false,
  };
}

describe("untagged PDF layout", () => {
  it("finishes a column across a blank gap before reading the next column", () => {
    const runs = [
      run("Right column starts here.", 315, 35),
      run("Left column starts here.", 60, 40),
      ...[56, 72, 88].flatMap((baseline, index) => [
        run(`Right column line ${index + 1}.`, 315, baseline),
        run(`Left column line ${index + 1}.`, 60, baseline),
      ]),
      run("Left column final paragraph.", 60, 155),
    ];
    const text = readLayoutBlocks(runs)
      .flatMap((block) =>
        block.type === "paragraph"
          ? block.content.flatMap((part) => ("text" in part ? [part.text] : []))
          : [],
      )
      .join(" ");

    expect(text).toMatch(
      /Left column line 3\. Left column final paragraph\. Right column starts here\./,
    );
  });

  it("retains the cell relationships of an aligned numeric table", () => {
    const rows = [
      ["Team", "Target", "Actual"],
      ["North", "10", "12"],
      ["South", "15", "13"],
    ];
    const runs = rows.flatMap((row, index) =>
      row.map((text, column) =>
        run(text, 60 + column * 100, 40 + index * 20, text.length * 6),
      ),
    );

    const [table] = readLayoutBlocks(runs);
    expect(table?.type).toBe("table");
    if (table?.type !== "table") throw new Error("Expected an inferred table");
    const cellTexts = table.rows.map((row) =>
      row.map((cell) =>
        cell.content
          .flatMap((part) => ("text" in part ? [part.text] : []))
          .join(""),
      ),
    );
    expect(cellTexts).toEqual(rows);
    expect(table.rows[0]?.map((cell) => cell.header)).toEqual([
      "column",
      "column",
      "column",
    ]);
  });
});
