import type { JobStatus, ReviewJob } from "@sold-out-manager/shared";

const TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  DRAFT: ["READY", "FAILED"],
  READY: ["RUNNING", "FAILED"],
  RUNNING: ["PAUSED", "REVIEW", "FAILED"],
  PAUSED: ["RUNNING", "FAILED"],
  REVIEW: ["COMPLETED", "FAILED"],
  COMPLETED: [],
  FAILED: []
};

export class JobTransitionError extends Error {
  constructor(from: JobStatus, to: JobStatus) {
    super(`A job cannot move from ${from} to ${to}.`);
    this.name = "JobTransitionError";
  }
}

export function createReviewJob(input: {
  id: string;
  manufacturer: string;
  manufacturerId?: string;
  totalProducts: number;
  now?: string;
}): ReviewJob {
  if (!input.id.trim()) throw new Error("A job id is required.");
  if (!input.manufacturer.trim()) throw new Error("A manufacturer is required.");
  if (!Number.isInteger(input.totalProducts) || input.totalProducts < 0) {
    throw new Error("Total products must be a non-negative whole number.");
  }
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.id,
    manufacturer: input.manufacturer,
    manufacturerId: input.manufacturerId,
    status: "DRAFT",
    createdAt: now,
    updatedAt: now,
    totalProducts: input.totalProducts,
    processedProducts: 0,
    currentStep: "Import products",
    lastError: null,
    completedAt: null
  };
}

export function transitionJob(job: ReviewJob, next: JobStatus, now = new Date().toISOString()): ReviewJob {
  if (!TRANSITIONS[job.status].includes(next)) throw new JobTransitionError(job.status, next);
  if (next === "REVIEW" && job.processedProducts !== job.totalProducts) {
    throw new Error("A job can enter review only after every product has been processed.");
  }
  return {
    ...job,
    status: next,
    updatedAt: now,
    completedAt: next === "COMPLETED" ? now : job.completedAt,
    lastError: next === "FAILED" ? (job.lastError ?? "The job failed. Check the job log.") : null
  };
}

export function updateJobProgress(
  job: ReviewJob,
  processedProducts: number,
  currentStep: string,
  now = new Date().toISOString()
): ReviewJob {
  if (job.status !== "RUNNING" && job.status !== "PAUSED") {
    throw new Error("Progress can only be updated for a running or paused job.");
  }
  if (!Number.isInteger(processedProducts) || processedProducts < job.processedProducts || processedProducts > job.totalProducts) {
    throw new Error("Processed product count must be a whole number between the current progress and total products.");
  }
  if (!currentStep.trim()) throw new Error("A checkpoint step description is required.");
  return { ...job, processedProducts, currentStep, updatedAt: now };
}

export function failJob(job: ReviewJob, reason: string, now = new Date().toISOString()): ReviewJob {
  if (!reason.trim()) throw new Error("A failure reason is required.");
  if (!TRANSITIONS[job.status].includes("FAILED")) throw new JobTransitionError(job.status, "FAILED");
  return { ...job, status: "FAILED", lastError: reason.trim(), updatedAt: now };
}
