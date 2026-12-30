import { useEffect, useState } from "react";
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { create } from "zustand";
import { useAppConfig } from "../store/appConfig";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";
import { CardButton } from "./CardButton";
import { Button, useDirection } from "./ReviewUi";

const SNOOZE_KEY = "gbtf.installPrompt";
const DAY = 24 * 60 * 60 * 1000;

type Browser = "safari" | "chrome" | "other" | "inApp";

// Apple only lets people add a web app to the Home Screen themselves, so the prompt explains the steps.
function findBrowser(): Browser | null {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || typeof window === "undefined") return null;
  const agent = navigator.userAgent;
  const apple = /iPhone|iPod/.test(agent);
  if (!apple) return null;
  const installed = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches;
  if (installed || window.self !== window.top) return null;
  if (/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Twitter|musical_ly|Bytedance|Snapchat|Line\/|Telegram|WhatsApp|GSA\//i.test(agent)) return "inApp";
  if (/CriOS/.test(agent)) return "chrome";
  if (/FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|YaBrowser/.test(agent)) return "other";
  return /Safari\//.test(agent) ? "safari" : "inApp";
}

const browser = findBrowser();

function snoozed() {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function snooze(days: number) {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * DAY));
  } catch {
    // Private browsing may refuse storage. The prompt then returns on the next visit.
  }
}

type Stage = "closed" | "offer" | "steps";
const useInstall = create<{ stage: Stage }>(() => ({ stage: browser && !snoozed() ? "offer" : "closed" }));
const setStage = (stage: Stage) => useInstall.setState({ stage });

// Lets other pop-ups wait their turn.
export function useInstallPromptOpen() {
  return useInstall((state) => state.stage !== "closed");
}

export function InstallAppButton() {
  if (!browser) return null;
  return <CardButton icon="download-outline" title="Install the app" subtitle="Add it to your Home Screen." onPress={() => setStage("steps")} />;
}

const shareStep: Record<Exclude<Browser, "inApp">, string> = {
  safari: "Tap the Share button in Safari. If you don't see it, tap the ••• button first.",
  chrome: "Tap the Share button in the address bar.",
  other: "Open your browser menu and tap Share.",
};

export function InstallPrompt({ allowed }: { allowed: boolean }) {
  const stage = useInstall((state) => state.stage);
  const name = useAppConfig((state) => state.config.links?.name || state.config.theme?.appName || "GBTF App");
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!browser) return;
    const timer = setTimeout(() => setReady(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  if (!browser || stage === "closed" || (stage === "offer" && (!allowed || !ready))) return null;

  const close = (days: number) => {
    snooze(days);
    setCopied(false);
    setStage("closed");
  };
  const dismiss = () => close(stage === "steps" ? 30 : 7);
  const flip = rtl ? styles.reverse : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch {
      window.prompt(translate("Copy link"), window.location.origin);
    }
  };

  const steps: [string, string][] =
    browser === "inApp"
      ? []
      : [
          ["share-outline", shareStep[browser]],
          ["add-circle-outline", "Choose Add to Home Screen. You may need to scroll down or tap View More."],
          ["checkmark-circle-outline", "Tap Add. The app icon will appear on your Home Screen."],
        ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessible={false} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <View style={[styles.head, flip]}>
              <Image source={require("../../assets/icon.png")} style={styles.icon} />
              <View style={styles.headText}>
                <Text style={[styles.name, direction]}>{name}</Text>
                <Text style={[styles.title, direction]} accessibilityRole="header">
                  {translate(stage === "offer" ? "Get the app on your iPhone" : "Add the app to your Home Screen")}
                </Text>
              </View>
            </View>

            {stage === "offer" ? (
              <>
                <Text style={[styles.body, direction]}>{translate("Install the free web version on your Home Screen and open it like any other app.")}</Text>
                <Button title="Install the app" icon="download-outline" onPress={() => setStage("steps")} />
                <Pressable onPress={dismiss} accessibilityRole="button" style={styles.later}>
                  <Text style={styles.laterText}>{translate("Not now")}</Text>
                </Pressable>
              </>
            ) : browser === "inApp" ? (
              <>
                <Text style={[styles.body, direction]}>{translate("This page is open inside another app. Open it in Safari to add it to your Home Screen.")}</Text>
                <Button title={copied ? "Link copied" : "Copy link"} icon={copied ? "checkmark" : "copy-outline"} onPress={copy} />
                <Pressable onPress={dismiss} accessibilityRole="button" style={styles.later}>
                  <Text style={styles.laterText}>{translate("Close")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                {steps.map(([icon, text], index) => (
                  <View key={icon} style={[styles.step, flip]}>
                    <View style={styles.stepIcon}>
                      <Ionicons name={icon as never} size={22} color={colors.primary} />
                    </View>
                    <Text style={[styles.stepText, direction]}>{`${index + 1}. ${translate(text)}`}</Text>
                  </View>
                ))}
                <Button title="Done" onPress={dismiss} />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(20, 8, 36, 0.6)", justifyContent: "flex-end", alignItems: "center" },
  sheet: { width: "100%", maxWidth: 480, maxHeight: "90%", backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  content: { padding: 20, paddingBottom: 16, gap: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  reverse: { flexDirection: "row-reverse" },
  icon: { width: 60, height: 60 },
  headText: { flex: 1, gap: 2 },
  name: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  title: { color: colors.text, fontSize: 19, lineHeight: 25, fontWeight: "700" },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepIcon: { width: 42, height: 42, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  stepText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  later: { alignItems: "center", paddingVertical: 6 },
  laterText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
});
