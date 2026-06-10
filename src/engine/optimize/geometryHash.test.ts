import { describe, it, expect } from "vitest";
import { hashGeometry } from "./geometryHash";

describe("hashGeometry", () => {
  it("is deterministic and sensitive to content", () => {
    const a = new Float32Array([1, 2, 3, 4]).buffer;
    const b = new Float32Array([1, 2, 3, 4]).buffer;
    const c = new Float32Array([1, 2, 3, 5]).buffer;
    expect(hashGeometry(a)).toBe(hashGeometry(b));
    expect(hashGeometry(a)).not.toBe(hashGeometry(c));
    expect(typeof hashGeometry(a)).toBe("number");
  });
});
