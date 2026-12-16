export type WorkerTaskStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "WAITING_FOR_INFORMATION"
  | "BLOCKED"
  | "SUBMITTED_FOR_REVIEW"
  | "REVISION_REQUIRED"
  | "COMPLETED";

export type WorkerTaskPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export interface WorkerTask {
  id: string;
  project_id: string;
  project_title: string;
  title: string;
  description: string;
  required_deliverable: string;
  status: WorkerTaskStatus;
  priority: WorkerTaskPriority;
  deadline: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  updated_at: string;
}
