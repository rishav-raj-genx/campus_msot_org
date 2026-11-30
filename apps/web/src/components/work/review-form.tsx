"use client";

import { useActionState } from "react";

import type { QueueControl } from "@campus-msot/core/verification";

import { Input, Select, Textarea } from "@/components/ui/fields";
import { FormStatusMessage, SubmitButton } from "@/components/ui/form";
import { Tooltip } from "@/components/ui/tooltip";
import { initialFormState } from "@/lib/form-state";
import { reviewQueueFormAction } from "@/lib/verification-actions";

export function ReviewForm({
  id,
  version,
  kind,
  zone,
  controls,
  rubric,
}: {
  id: string;
  version: number;
  kind: string;
  zone: "admin" | "hq";
  controls: readonly QueueControl[];
  rubric: string;
}) {
  const [state, action] = useActionState(reviewQueueFormAction, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="zone" value={zone} />
      <FormStatusMessage state={state} />
      {controls.map((control) =>
        control.type === "checkbox" ? (
          <label key={control.name} className="flex items-center gap-2">
            <input type="checkbox" name={control.name} />
            {control.label}
          </label>
        ) : control.type === "rating" ? (
          <div key={control.name} className="space-y-2">
            <Input name={control.name} label={control.label} type="number" min={1} max={5} />
            <Tooltip content={rubric}>
              <button type="button" className="text-sm underline">
                Rating rubric
              </button>
            </Tooltip>
            <details>
              <summary className="cursor-pointer text-sm">Read rubric</summary>
              <p className="whitespace-pre-wrap text-sm">{rubric}</p>
            </details>
          </div>
        ) : (
          <Select
            key={control.name}
            name={control.name}
            label={control.label}
            defaultValue={control.initial}
            options={(control.options ?? []).map((value) => ({ value, label: value }))}
          />
        ),
      )}
      <Textarea
        defaultValue={state.status === "error" ? state.values.studentReason : ""}
        name="studentReason"
        label="Student-visible reason"
        hint="Required when rejecting."
        maxLength={4000}
      />
      <Textarea
        defaultValue={state.status === "error" ? state.values.privateNote : ""}
        name="privateNote"
        label="Private note"
        hint="Visible only to campus administrators and HQ."
        maxLength={4000}
      />
      <div className="flex flex-wrap gap-3">
        <SubmitButton name="decision" value="verified">
          Verify
        </SubmitButton>
        <SubmitButton name="decision" value="rejected" variant="secondary">
          Reject
        </SubmitButton>
      </div>
    </form>
  );
}
