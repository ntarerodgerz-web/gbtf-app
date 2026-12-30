import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { api } from "./api";

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return globalThis.btoa(binary);
}

export async function savePdf(token: string, path: string, filename: string) {
  const buffer = await api.downloadPdf(token, path);
  if (Platform.OS === "web") {
    const blob = new Blob([buffer], { type: "application/pdf" });
    const uri = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = uri;
    link.download = filename;
    link.click();
    return uri;
  }
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, toBase64(buffer), { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}

export async function sharePdf(token: string, path: string, filename: string) {
  const uri = await savePdf(token, path, filename);
  if (Platform.OS !== "web" && (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: filename, UTI: "com.adobe.pdf" });
  }
  return uri;
}
