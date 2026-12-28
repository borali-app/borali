import { describe, expect, it } from "vitest";
import { formatLineup, normalizeLineup, parseLineup } from "./lineup";

describe("lineup", () => {
  it("reads one attraction per line, in order, with or without a time", () => {
    expect(parseLineup("20:00 Dona Joana\r\n\r\n 21h30 - Trio Potiguar\n22h DJ Sol\nEncerramento")).toEqual([
      { time: "20:00", name: "Dona Joana" },
      { time: "21:30", name: "Trio Potiguar" },
      { time: "22:00", name: "DJ Sol" },
      { time: null, name: "Encerramento" },
    ]);
  });

  it("does not take a number in the name for a time", () => {
    expect(parseLineup("3 Marias\n25:00 Nada\n5 a Seco")).toEqual([
      { time: null, name: "3 Marias" },
      { time: null, name: "25:00 Nada" },
      { time: null, name: "5 a Seco" },
    ]);
    expect(parseLineup(" \n")).toBeNull();
  });

  it("goes back to the same text", () => {
    const text = "20:00 Dona Joana\nEncerramento";
    expect(formatLineup(parseLineup(text))).toBe(text);
  });

  it("cleans what the extractor returns", () => {
    expect(normalizeLineup([{ time: "9:00", name: " A " }, { time: "à noite", name: "B" }, { time: null, name: " " }])).toEqual([
      { time: "09:00", name: "A" },
      { time: null, name: "B" },
    ]);
    expect(normalizeLineup([])).toBeNull();
  });

  it.each([
    ["20h", "20:00"],
    ["20H30", "20:30"],
    ["9h05min", "09:05"],
    ["20:00:00", "20:00"],
    ["25h", null],
    ["20", null],
    ["20h às 22h", null],
  ])("reads a time the extractor copied from the flyer: %s", (time, expected) => {
    expect(normalizeLineup([{ time, name: "A" }])).toEqual([{ time: expected, name: "A" }]);
  });
});
