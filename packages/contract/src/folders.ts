// The `.askstage/` folder under the session project root.

/** AskStage's folder under the session project root. */
export const ASKSTAGE_FOLDER = ".askstage";

/** The subfolders the session process creates at its first ask, when missing. */
export const ASKSTAGE_SUBFOLDERS = ["snapshots", "media"] as const;

/** The default snapshot folder, relative to the session project root. */
export const SNAPSHOT_FOLDER = ".askstage/snapshots";

/** Where the feedback dialog's session pictures are saved, relative to the session project root. */
export const MEDIA_FOLDER = ".askstage/media";

/**
 * The lines of `.askstage/.gitignore`, written only when that file is created, so a user who
 * commits snapshots keeps their own.
 */
export const ASKSTAGE_GITIGNORE = ["snapshots/", "media/"] as const;
