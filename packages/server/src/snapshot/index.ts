// snapshot: writes each Snapshot of an ask into the session project's Snapshot folder as one JSON
// file, and each session picture the feedback dialog sends into its media folder, never outside
// the project and never over a file. It imports only ask-core and the contract;
// the entry point wires it.

export type { FolderResult, PrepareFolders } from "./files.ts";
export {
  createPictureStore,
  type PictureSaved,
  type PictureStore,
  type PictureStoreOptions,
} from "./pictures.ts";
export { createSnapshotWriter, type SnapshotWriterOptions } from "./writer.ts";
