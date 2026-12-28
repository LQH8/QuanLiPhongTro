import { describe, expect, it } from "vitest";
import { judgeReading, OCR_MIN_CONFIDENCE, parseOcrReply, prefillOf } from "./reply";

describe("parseOcrReply", () => {
  it("reads the JSON object, also inside a code fence or with chatter around it", () => {
    expect(parseOcrReply('{"value": 1234.5, "confidence": 0.93, "unreadable": false, "notes": null}')).toEqual({ value: 1234.5, confidence: 0.93, unreadable: false, notes: null });
    expect(parseOcrReply('```json\n{"value": 88, "confidence": 0.9, "unreadable": false}\n```')?.value).toBe(88);
    expect(parseOcrReply('Kết quả: {"value": null, "confidence": 0, "unreadable": true, "notes": "mờ"} xong')?.unreadable).toBe(true);
  });
  it("rejects anything that is not the expected shape", () => {
    expect(parseOcrReply("không đọc được")).toBeNull();
    expect(parseOcrReply('{"value": -5, "confidence": 0.9, "unreadable": false}')).toBeNull();
    expect(parseOcrReply('{"value": 12, "confidence": 1.7, "unreadable": false}')).toBeNull();
    expect(parseOcrReply('{"value": "12", "confidence": 0.9, "unreadable": false}')).toBeNull();
  });
});

describe("judgeReading", () => {
  const ok = { value: 1250, confidence: 0.95, unreadable: false, notes: null };
  it("a confident, plausible reading is a suggestion that needs no extra warning", () => {
    expect(judgeReading(ok, 1200)).toEqual({ value: 1250, confidence: 0.95, needsReview: false, reason: null });
  });
  it("unreadable / no value → no suggestion, type it by hand", () => {
    const j = judgeReading({ value: null, confidence: 0, unreadable: true, notes: "mờ" }, 1200);
    expect(j.value).toBeNull();
    expect(j.needsReview).toBe(true);
    expect(j.reason).toMatch(/nhập tay/);
  });
  it(`confidence below ${OCR_MIN_CONFIDENCE} or a value below the old reading → review`, () => {
    expect(judgeReading({ ...ok, confidence: 0.6 }, 1200)).toMatchObject({ value: 1250, needsReview: true, reason: expect.stringMatching(/tin cậy thấp/) });
    expect(judgeReading({ ...ok, value: 1100 }, 1200)).toMatchObject({ value: 1100, needsReview: true, reason: expect.stringMatching(/nhỏ hơn chỉ số cũ/) });
  });
  it("no reply at all (provider answered nonsense) → no suggestion", () => {
    expect(judgeReading(null, 1200)).toMatchObject({ value: null, needsReview: true });
  });
});

describe("prefillOf", () => {
  it("only a suggestion that needs no review is typed in for the user", () => {
    expect(prefillOf({ value: 1287, confidence: 0.95, needsReview: false, reason: null })).toBe("1287");
    expect(prefillOf({ value: 1287, confidence: 0.35, needsReview: true, reason: "mờ" })).toBe("");
    expect(prefillOf({ value: null, confidence: 0, needsReview: true, reason: "không đọc được" })).toBe("");
  });
});
