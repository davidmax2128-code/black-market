export const MAX_PROJECT_DELIVERABLE_SIZE_BYTES = 100 * 1024 * 1024;
export const MAX_COMPLETION_DELIVERABLES = 10;

const allowedContentTypes = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-msdownload",
  "application/vnd.microsoft.portable-executable",
  "application/x-executable",
  "text/html",
  "text/css",
  "text/javascript",
  "application/javascript",
  "text/x-python",
  "application/x-python-code",
  "text/x-c",
  "text/x-c++",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
]);

const allowedExtensions = new Set([
  "pdf", "zip", "exe", "html", "htm", "css", "js", "mjs", "py",
  "c", "h", "cpp", "hpp", "doc", "docx", "xls", "xlsx", "ppt",
  "pptx", "jpg", "jpeg", "png", "webp", "mp4", "webm",
]);

export function safeProjectDeliverableName(fileName: string): string {
  const cleaned = fileName
    .normalize("NFKC")
    .replace(/[^\w.-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return cleaned || "deliverable";
}

export function validateProjectDeliverable(file: File): string | null {
  if (file.size === 0 || file.size > MAX_PROJECT_DELIVERABLE_SIZE_BYTES) {
    return "Each file must be between 1 byte and 100 MB.";
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!allowedContentTypes.has(file.type) || !allowedExtensions.has(extension)) {
    return "This file type is not allowed for project deliverables.";
  }
  return null;
}
