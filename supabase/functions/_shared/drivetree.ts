// Aus der flachen Dateiliste von Google Drive die Ordnerstruktur der App ableiten. Ohne Netz, damit sie testbar bleibt.
export const FOLDER = "application/vnd.google-apps.folder";
export const GDOC = "application/vnd.google-apps.document";
export const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const PDF = "application/pdf";

export type DriveFile = { id: string; name: string; mimeType: string; webViewLink?: string; modifiedTime?: string; parents?: string[]; appProperties?: Record<string, string> };

/** Wurzel ist der Ordner mit der Markierung tracker=root. Dateien ohne sichtbaren Ordner behalten folder "", damit die App sie über ihre id noch findet. */
export function driveTree(list: DriveFile[]) {
  const root = list.find((f) => f.mimeType === FOLDER && f.appProperties?.tracker === "root");
  const dirs = list.filter((f) => f.mimeType === FOLDER && f !== root);
  const known = new Set(dirs.map((d) => d.id));
  const inRoot = (d: DriveFile) => !!root && !!d.parents?.includes(root.id);
  return {
    root: root ? { id: root.id, name: root.name, url: root.webViewLink ?? "" } : null,
    folders: dirs.map((d) => ({ id: d.id, name: d.name, url: d.webViewLink ?? "", mine: d.name === "My documents" && inRoot(d) })),
    files: list.filter((f) => f.mimeType !== FOLDER).map((f) => ({
      id: f.id, name: f.name, url: f.webViewLink ?? "", mime: f.mimeType, modified: f.modifiedTime ?? "",
      folder: f.parents?.find((p) => known.has(p) || p === root?.id) ?? "",
    })),
  };
}
