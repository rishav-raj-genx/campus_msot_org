import { describe, expect, it } from "vitest";

import { validateAcademicValues } from "./input";

describe("academic cell validation", () => {
  it("allows boundaries and optional blanks", () => {
    expect(
      validateAcademicValues("summary", {
        tenthPct: "100",
        twelfthPct: "0",
        cgpa: "10",
        activeBacklogs: "0",
        attendancePct: "",
      }),
    ).toEqual({});
    expect(validateAcademicValues("semester", { sgpa: "0" })).toEqual({});
    expect(
      validateAcademicValues("internal", { score: "40", maxScore: "40", heldOn: "2026-02-28" }),
    ).toEqual({});
  });
  it("rejects precision, negative, nonfinite, fractional backlogs and invalid dates", () => {
    expect(
      Object.keys(
        validateAcademicValues("summary", {
          tenthPct: "100.01",
          twelfthPct: "-1",
          cgpa: "8.123",
          activeBacklogs: "1.5",
          attendancePct: "NaN",
        }),
      ),
    ).toHaveLength(5);
    expect(
      validateAcademicValues("internal", { score: "41", maxScore: "40", heldOn: "2026-02-30" }),
    ).toHaveProperty("score");
    expect(
      validateAcademicValues("internal", { score: "0", maxScore: "0", heldOn: "2026-02-30" }),
    ).toHaveProperty("heldOn");
    expect(validateAcademicValues("semester", { sgpa: "" })).toHaveProperty("sgpa");
  });
});
