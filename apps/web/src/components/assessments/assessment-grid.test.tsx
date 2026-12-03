import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { AssessmentGrid } from "./assessment-grid";

import type { AssessmentContext, AssessmentGridRow } from "@campus-msot/core/assessments/input";

import { saveAssessmentGrid } from "@/lib/assessment-actions";

type SaveResult = Awaited<ReturnType<typeof saveAssessmentGrid>>;
interface PendingSave {
  readonly promise: Promise<SaveResult>;
  readonly resolve: (value: SaveResult) => void;
}

function pendingSave(): PendingSave {
  const control: { resolve?: (value: SaveResult) => void } = {};
  const promise = new Promise<SaveResult>((resolve) => {
    control.resolve = resolve;
  });
  if (!control.resolve) throw new Error("Pending save was not initialized");
  return { promise, resolve: control.resolve };
}

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/assessment-actions", () => ({
  saveAssessmentGrid: vi.fn(),
  configureAssessment: vi.fn(),
  uploadAssessmentImport: vi.fn(),
  confirmAssessmentImport: vi.fn(),
}));

it("blocks score edits during a pending save, then submits the next edit after refresh", async () => {
  const user = userEvent.setup();
  const pending = pendingSave();
  const save = vi
    .mocked(saveAssessmentGrid)
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({ ok: true, data: { changed: 1 } });
  const context: AssessmentContext = {
    campusId: "11111111-1111-4111-8111-111111111111",
    batchId: "22222222-2222-4222-8222-222222222222",
    assessmentTypeId: "33333333-3333-4333-8333-333333333333",
    assessedOn: "2026-12-03",
  };
  const rows: AssessmentGridRow[] = [
    {
      studentId: "44444444-4444-4444-8444-444444444444",
      rollNo: "DEMO-1",
      name: "DEMO Assessment",
      score: null,
      maximum: "50.00",
    },
  ];
  const props = { context, rows, hq: true, maximum: "50.00", campusAdminEntry: true };
  const { rerender } = render(<AssessmentGrid {...props} />);
  const input = screen.getByRole("spinbutton", { name: "Score DEMO-1" });
  await user.type(input, "25");
  await user.click(screen.getByRole("button", { name: "Save scores" }));
  try {
    expect(input).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Maximum for future entries" })).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: "Allow campus-admin assessment entry" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Assessment CSV")).toBeDisabled();
  } finally {
    await act(async () => {
      pending.resolve({ ok: true, data: { changed: 1 } });
      await pending.promise;
    });
  }
  await waitFor(() => expect(input).toBeEnabled());
  rerender(<AssessmentGrid {...props} rows={[{ ...rows[0]!, score: "25.00" }]} />);
  await user.clear(input);
  await user.type(input, "30");
  await user.click(screen.getByRole("button", { name: "Save scores" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls.map((call) => call[0])).toEqual([
    { context, rows: [{ studentId: rows[0]!.studentId, score: 25 }] },
    { context, rows: [{ studentId: rows[0]!.studentId, score: 30 }] },
  ]);
});
