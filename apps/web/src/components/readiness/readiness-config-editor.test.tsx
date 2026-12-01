import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_SCORING_CONFIG_V1, type ScoringConfigVersionRow } from "@campus-msot/core/scoring";

import { ReadinessConfigEditor } from "./readiness-config-editor";

vi.mock("@/lib/readiness-config-actions", () => ({
  activateScoringConfig: vi.fn(),
  duplicateScoringConfig: vi.fn(),
  previewScoringDraft: vi.fn(),
  requestFullScoringPreview: vi.fn(),
  getScoringPreviewJob: vi.fn(),
  saveScoringConfigDraft: vi.fn(),
}));

const draft: ScoringConfigVersionRow = {
  id: "00000000-0000-4000-8000-000000000002",
  version: 2,
  status: "draft",
  config: DEFAULT_SCORING_CONFIG_V1,
  note: null,
  createdBy: null,
  activatedBy: null,
  activatedAt: null,
  createdAt: new Date("2026-12-01"),
};

describe("ReadinessConfigEditor", () => {
  it("AC-RDY-04 blocks saving and activation when weights do not total 100", () => {
    render(<ReadinessConfigEditor versions={[draft]} />);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    const weight = screen.getByLabelText("academics");
    fireEvent.change(weight, { target: { value: "14" } });
    expect(screen.getByTestId("weight-total")).toHaveTextContent("99");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Activate" })).toBeDisabled();
  });
});
