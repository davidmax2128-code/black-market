import { zipSync } from "fflate";
import { MAX_PROJECT_DELIVERABLE_SIZE_BYTES } from "@/lib/projects/deliverable-files";

function safeArchivePath(file: File): string {
  const rawPath = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
  if (rawPath.startsWith("/") || /^[a-zA-Z]:/.test(rawPath)) {
    throw new Error("The selected folder contains an invalid file path.");
  }

  const segments = rawPath
    .split("/")
    .filter((segment) => segment && segment !== ".")
    .map((segment) =>
      segment
        .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
        .replace(/[. ]+$/g, "")
    );
  if (!segments.length || segments.some((segment) => !segment || segment === "..")) {
    throw new Error("The selected folder contains an invalid file path.");
  }
  return segments.join("/");
}

function safeArchiveName(folderName: string): string {
  const cleaned = folderName
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "")
    .slice(0, 100);
  return `${cleaned || "deliverables"}.zip`;
}

export async function archiveFolderAsZip(files: File[]): Promise<File> {
  if (!files.length) {
    throw new Error("Choose a folder containing files to upload.");
  }

  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (totalBytes > MAX_PROJECT_DELIVERABLE_SIZE_BYTES) {
    throw new Error("The selected folder must be 100 MB or smaller.");
  }

  const entries: Record<string, Uint8Array> = Object.create(null);
  for (const file of files) {
    const path = safeArchivePath(file);
    if (Object.hasOwn(entries, path)) {
      throw new Error("The selected folder contains duplicate file paths.");
    }
    entries[path] = new Uint8Array(await file.arrayBuffer());
  }

  const archive = zipSync(entries, { level: 0 });
  if (archive.byteLength > MAX_PROJECT_DELIVERABLE_SIZE_BYTES) {
    throw new Error("The ZIP folder archive must be 100 MB or smaller.");
  }

  const folderName = safeArchivePath(files[0]).split("/")[0];
  return new File([archive], safeArchiveName(folderName), {
    type: "application/zip",
    lastModified: Date.now(),
  });
}
