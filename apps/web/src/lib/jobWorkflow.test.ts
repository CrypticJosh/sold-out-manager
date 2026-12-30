import { describe, expect, it } from "vitest";
import { createReviewJob, failJob, JobTransitionError, transitionJob, updateJobProgress } from "./jobWorkflow";

const draft = () => createReviewJob({ id: "job-1", manufacturer: "Kato", manufacturerId: "kato", totalProducts: 3, now: "2026-12-30T09:00:00.000Z" });

describe("recoverable job workflow", () => {
  it("creates a draft with a stable initial checkpoint", () => {
    expect(draft()).toMatchObject({ status: "DRAFT", processedProducts: 0, totalProducts: 3, currentStep: "Import products" });
  });

  it("enforces valid lifecycle transitions", () => {
    const ready = transitionJob(draft(), "READY");
    const running = transitionJob(ready, "RUNNING");
    expect(transitionJob(running, "PAUSED").status).toBe("PAUSED");
    expect(() => transitionJob(draft(), "COMPLETED")).toThrow(JobTransitionError);
  });

  it("does not allow review until all products are processed", () => {
    const running = transitionJob(transitionJob(draft(), "READY"), "RUNNING");
    expect(() => transitionJob(running, "REVIEW")).toThrow("every product");
    const progressed = updateJobProgress(running, 3, "Supplier checks complete");
    expect(transitionJob(progressed, "REVIEW").status).toBe("REVIEW");
  });

  it("prevents progress moving backwards or beyond the product total", () => {
    const running = transitionJob(transitionJob(draft(), "READY"), "RUNNING");
    const progressed = updateJobProgress(running, 2, "Checking suppliers");
    expect(() => updateJobProgress(progressed, 1, "Rewind")).toThrow("between the current progress");
    expect(() => updateJobProgress(progressed, 4, "Too far")).toThrow("between the current progress");
  });

  it("records a clear failure reason without marking it as supplier unavailability", () => {
    const failed = failJob(transitionJob(draft(), "READY"), "Browser session disconnected");
    expect(failed).toMatchObject({ status: "FAILED", lastError: "Browser session disconnected" });
  });

  it("rejects empty jobs and invalid totals", () => {
    expect(() => createReviewJob({ id: "", manufacturer: "Kato", totalProducts: 1 })).toThrow("job id");
    expect(() => createReviewJob({ id: "x", manufacturer: "Kato", totalProducts: -1 })).toThrow("non-negative");
  });
});
