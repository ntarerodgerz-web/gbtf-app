import { Platform, Share } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { api } from "./api";
import { shareFooter, withAppLink } from "./share";
import { getStoredValue, setStoredValue } from "./storage";

const FOLDER_KEY = "gbtf.downloadFolder";

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return globalThis.btoa(binary);
}

// The server decides the file name. The caller's name is only a fallback.
async function fetchFile(token: string, path: string, fallback: string) {
  const { buffer, filename } = await api.downloadFile(token, path);
  return { buffer, filename: filename || fallback };
}

export async function sharePdf(token: string, path: string, fallback: string) {
  const { buffer, filename } = await fetchFile(token, path, fallback);
  if (Platform.OS === "web") {
    webDownload(new Blob([buffer], { type: "application/pdf" }), filename);
    return filename;
  }
  const uri = await cacheFile(buffer, filename);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: filename, UTI: "com.adobe.pdf" });
  }
  return uri;
}

const fileTypes = {
  pdf: { mime: "application/pdf", uti: "com.adobe.pdf" },
  csv: { mime: "text/csv", uti: "public.comma-separated-values-text" },
};
export type ExportFormat = keyof typeof fileTypes;

function webDownload(blob: Blob, filename: string) {
  const uri = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = uri;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(uri), 30000);
}

async function cacheFile(buffer: ArrayBuffer, filename: string) {
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, toBase64(buffer), { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}

// Returns "saved" when the file was stored, or "shared" when the system sheet took over.
export async function downloadExport(token: string, path: string, fallback: string, format: ExportFormat) {
  const { mime, uti } = fileTypes[format];
  const { buffer, filename } = await fetchFile(token, path, fallback);
  if (Platform.OS === "web") {
    webDownload(new Blob([buffer], { type: mime }), filename);
    return "saved";
  }
  if (Platform.OS === "android") {
    const folders = FileSystem.StorageAccessFramework;
    const store = async (folder: string) => {
      try {
        const target = await folders.createFileAsync(folder, filename.replace(/\.[a-z]+$/, ""), mime);
        await FileSystem.writeAsStringAsync(target, toBase64(buffer), { encoding: FileSystem.EncodingType.Base64 });
        return true;
      } catch {
        return false;
      }
    };
    // The picker reopens in the folder used last time.
    const known = await getStoredValue(FOLDER_KEY).catch(() => null);
    const access = await folders.requestDirectoryPermissionsAsync(known).catch(() => null);
    if (access && !access.granted) return "cancelled";
    if (access?.granted && (await store(access.directoryUri))) {
      await setStoredValue(FOLDER_KEY, access.directoryUri).catch(() => undefined);
      return "saved";
    }
    // The share sheet below can still store the file.
  }
  await Sharing.shareAsync(await cacheFile(buffer, filename), { mimeType: mime, dialogTitle: filename, UTI: uti });
  return "shared";
}

// Browsers that cannot share files share or copy the totals as text.
export async function shareExport(token: string, path: string, fallback: string, format: ExportFormat, totals: string) {
  const summary = withAppLink(totals);
  const { mime, uti } = fileTypes[format];
  const { buffer, filename } = await fetchFile(token, path, fallback);
  if (Platform.OS !== "web") {
    const uri = await cacheFile(buffer, filename);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: filename, UTI: uti });
    else await Share.share({ message: summary });
    return "shared";
  }
  const file = new File([buffer], filename, { type: mime });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename, text: shareFooter() });
      return "shared";
    }
    if (typeof navigator.share === "function") {
      await navigator.share({ text: summary });
      return "shared";
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return "cancelled";
  }
  try {
    await navigator.clipboard.writeText(summary);
    return "copied";
  } catch {
    webDownload(file, filename);
    return "saved";
  }
}
