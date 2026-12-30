import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

// Storage for larger, non-secret data such as translations.
function filePath(key: string) {
  return { FileSystem, path: `${FileSystem.documentDirectory}gbtf-${key.replace(/[^\w.-]/g, "_")}.json` };
}

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    let raw: string | null;
    if (Platform.OS === "web") raw = globalThis.localStorage?.getItem(`gbtf.cache.${key}`) ?? null;
    else {
      const { FileSystem, path } = await filePath(key);
      raw = await FileSystem.readAsStringAsync(path);
    }
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeCache(key: string, value: unknown) {
  try {
    const raw = JSON.stringify(value);
    if (Platform.OS === "web") globalThis.localStorage?.setItem(`gbtf.cache.${key}`, raw);
    else {
      const { FileSystem, path } = await filePath(key);
      await FileSystem.writeAsStringAsync(path, raw);
    }
  } catch {
    // The cache is optional.
  }
}
