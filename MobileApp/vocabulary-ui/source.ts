import { Alert, Linking } from "react-native";
import { sourceAddress } from "../vocabulary";
import type { Occurrence } from "../vocabulary";

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${minutes}:${String(secs).padStart(2, "0")}`;
}

function sourceUrl(item: Occurrence) {
  const url = sourceAddress(item.url);
  if (!url) return "";
  if (/(^|\.)youtube\.com$/i.test(url.hostname) || url.hostname.toLowerCase() === "youtu.be") {
    url.searchParams.set("t", `${Math.max(0, Math.floor(item.videoTimeSeconds))}s`);
  }
  return url.href;
}

export async function openSource(item: Occurrence) {
  if (!item.url.trim()) return;
  try {
    await Linking.openURL(sourceUrl(item));
  } catch {
    Alert.alert("Could not open link", "This source link could not be opened on your device.");
  }
}
