import { describe, expect, it } from "vitest";
import { vndInWords } from "./legal";

describe("vndInWords", () => {
  it.each([
    [0, "Không đồng"],
    [21, "Hai mươi mốt đồng"],
    [115, "Một trăm mười lăm đồng"],
    [3_200_000, "Ba triệu hai trăm nghìn đồng"],
    [2_550_000, "Hai triệu năm trăm năm mươi nghìn đồng"],
    [1_005_000, "Một triệu không trăm linh năm nghìn đồng"],
    [3_000_024, "Ba triệu không trăm hai mươi tư đồng"],
    [1_000_000_000, "Một tỷ đồng"],
    [12_345_678, "Mười hai triệu ba trăm bốn mươi lăm nghìn sáu trăm bảy mươi tám đồng"],
  ])("%d → %s", (n, words) => {
    expect(vndInWords(n)).toBe(words);
  });
});
