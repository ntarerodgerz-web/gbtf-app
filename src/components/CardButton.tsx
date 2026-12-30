import { Children, createContext, Fragment, ReactNode, useContext } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocaleStore } from "../store/locale";
import { colors, radius } from "../theme";

const Grouped = createContext(false);

// Shows several rows together in one card, separated by thin lines.
export function ListGroup({ title, children }: { title?: string; children: ReactNode }) {
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const rows = Children.toArray(children);
  if (!rows.length) return null;
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, rtl && styles.rtl]}>{translate(title)}</Text> : null}
      <Grouped.Provider value>
        <View style={styles.group}>
          {rows.map((row, index) => (
            <Fragment key={index}>
              {index ? <View style={styles.divider} /> : null}
              {row}
            </Fragment>
          ))}
        </View>
      </Grouped.Provider>
    </View>
  );
}

export function CardButton({
  title,
  subtitle,
  onPress,
  verbatim,
  icon,
  count,
  right,
  danger,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  verbatim?: boolean;
  icon?: string;
  count?: number;
  right?: ReactNode;
  danger?: boolean;
}) {
  const grouped = useContext(Grouped);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = rtl ? styles.rtl : null;
  const content = (
    <>
      {icon ? (
        <View style={[styles.icon, danger && styles.iconDanger]}>
          <Ionicons name={icon as never} size={19} color={danger ? colors.danger : colors.primary} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text style={[styles.title, danger && { color: colors.danger }, direction]}>{verbatim ? title : translate(title)}</Text>
        {subtitle ? <Text style={[styles.subtitle, direction]}>{verbatim ? subtitle : translate(subtitle)}</Text> : null}
      </View>
      {count !== undefined ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{count}</Text>
        </View>
      ) : null}
      {right ?? (onPress && !danger ? <Ionicons name={rtl ? "chevron-back" : "chevron-forward"} size={18} color={colors.subtle} /> : null)}
    </>
  );
  const style = [styles.row, !grouped && styles.card, rtl && styles.reverse];
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [...style, pressed && styles.pressed]} accessibilityRole="button">
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 13, minHeight: 52, backgroundColor: colors.card },
  reverse: { flexDirection: "row-reverse" },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  pressed: { backgroundColor: "#F0F1F4" },
  icon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  iconDanger: { backgroundColor: "#FDECEA" },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: "500", color: colors.text, lineHeight: 20 },
  subtitle: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  count: { minWidth: 26, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  countText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
});
