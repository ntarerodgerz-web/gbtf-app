import { forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FieldLabel } from "./FormField";
import { ScreenScrollLock } from "./Screen";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

type Point = { x: number; y: number };

export type SignaturePadHandle = {
  strokes: () => Point[][];
  clear: () => void;
  hasInk: () => boolean;
};

function strokePath(points: Point[]) {
  if (!points.length) return "";
  if (points.length === 1) {
    const point = points[0];
    return `M ${point.x} ${point.y} l 0.1 0`;
  }
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    path += ` Q ${current.x} ${current.y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  path += ` L ${last.x} ${last.y}`;
  return path;
}

export const SignaturePad = forwardRef<
  SignaturePadHandle,
  { label: string; required?: boolean; invalid?: boolean; onInkChange?: (hasInk: boolean) => void }
>(function SignaturePad({ label, required, invalid, onInkChange }, ref) {
  const translate = useLocaleStore((state) => state.t);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const current = useRef<Point[]>([]);
  const inkChange = useRef(onInkChange);
  inkChange.current = onInkChange;
  const lockScroll = useContext(ScreenScrollLock);
  useEffect(() => () => lockScroll(false), [lockScroll]);

  function inked(next: Point[][]) {
    return next.some((stroke) => stroke.length > 1);
  }

  function publish(next: Point[][]) {
    setStrokes(next);
    inkChange.current?.(inked(next));
  }

  useImperativeHandle(ref, () => ({
    strokes: () => strokes,
    clear: () => {
      current.current = [];
      publish([]);
    },
    hasInk: () => inked(strokes),
  }));

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => lockScroll(false),
      onPanResponderTerminate: () => lockScroll(false),
      onPanResponderGrant: (event) => {
        lockScroll(true);
        current.current = [{ x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }];
        setStrokes((existing) => [...existing, current.current]);
      },
      onPanResponderMove: (event) => {
        current.current = [...current.current, { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }];
        setStrokes((existing) => [...existing.slice(0, -1), current.current]);
        if (current.current.length > 1) inkChange.current?.(true);
      },
    }),
  ).current;

  return (
    <View>
      <FieldLabel label={label} required={required} invalid={invalid} />
      <View style={[styles.pad, invalid ? styles.invalid : null]} {...responder.panHandlers}>
        <Svg width="100%" height="100%">
          {strokes.map((stroke, index) => (
            <Path
              key={index}
              d={strokePath(stroke)}
              stroke={colors.text}
              strokeWidth={2.4}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </Svg>
      </View>
      <Pressable
        onPress={() => {
          current.current = [];
          publish([]);
        }}
      >
        <Text style={styles.clear}>{translate("Clear signature")}</Text>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  pad: {
    height: 160,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
    overflow: "hidden",
  },
  invalid: { borderColor: colors.danger },
  clear: { marginTop: 8, color: colors.primary, fontWeight: "600" },
});
