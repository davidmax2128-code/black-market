import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { validateProjectDeliverable } from "@/lib/projects/deliverable-files";
import { archiveFolderAsZip } from "@/lib/projects/folder-archive";

describe("archiveFolderAsZip", () => {
  it("preserves the selected folder and nested file paths in the ZIP", async () => {
    const files = [
      new File(["hello"], "index.html", { type: "text/html" }),
      new File(["body"], "style.css", { type: "text/css" }),
    ];
    Object.defineProperty(files[0], "webkitRelativePath", {
      value: "Moodtune/index.html",
    });
    Object.defineProperty(files[1], "webkitRelativePath", {
      value: "Moodtune/assets/style.css",
    });

    const archive = await archiveFolderAsZip(files);
    const entries = unzipSync(new Uint8Array(await archive.arrayBuffer()));

    expect(archive.name).toBe("Moodtune.zip");
    expect(validateProjectDeliverable(archive)).toBeNull();
    expect(Object.keys(entries).sort()).toEqual([
      "Moodtune/assets/style.css",
      "Moodtune/index.html",
    ]);
    expect(new TextDecoder().decode(entries["Moodtune/index.html"])).toBe("hello");
  });

  it("rejects folder selections larger than the upload limit", async () => {
    const oversizedFile = new File(["small"], "large.bin");
    Object.defineProperty(oversizedFile, "size", {
      value: 100 * 1024 * 1024 + 1,
    });

    await expect(archiveFolderAsZip([oversizedFile])).rejects.toThrow(
      "The selected folder must be 100 MB or smaller."
    );
  });

  it("rejects archive paths that attempt to traverse outside the folder", async () => {
    const file = new File(["secret"], "secret.txt");
    Object.defineProperty(file, "webkitRelativePath", {
      value: "Moodtune/../secret.txt",
    });

    await expect(archiveFolderAsZip([file])).rejects.toThrow(
      "The selected folder contains an invalid file path."
    );
  });
});
