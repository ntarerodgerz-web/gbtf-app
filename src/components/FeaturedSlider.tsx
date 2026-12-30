import { useEffect, useRef, useState } from "react";
import { Animated, Image, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { API_URL } from "../lib/api";
import { useAppConfig } from "../store/appConfig";
import { colors } from "../theme";

function SlideImage({ id, width }: { id: string; width?: number }) {
  const [uri, setUri] = useState(`${API_URL}/files/${id}/thumb`);
  return (
    <Image
      source={{ uri }}
      style={[styles.image, { width: width ?? "100%" }]}
      resizeMode="cover"
      onError={() => {
        const fallback = `${API_URL}/files/${id}`;
        if (uri !== fallback) setUri(fallback);
      }}
    />
  );
}

function FadeLayer({ id, active, below }: { id: string; active: boolean; below: boolean }) {
  const opacity = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    if (active) {
      const animation = Animated.timing(opacity, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== "web" });
      animation.start();
      return () => animation.stop();
    }
    // The previous image stays underneath while the next one fades in.
    opacity.setValue(below ? 1 : 0);
  }, [active, below, opacity]);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity, zIndex: active ? 2 : below ? 1 : 0 }]}>
      <SlideImage id={id} />
    </Animated.View>
  );
}

function FadeSlider({ ids, interval }: { ids: string[]; interval: number }) {
  const [state, setState] = useState({ index: 0, previous: -1 });
  const count = ids.length;
  const index = state.index % count;

  useEffect(() => {
    const timer = setTimeout(() => setState({ index: (index + 1) % count, previous: index }), interval);
    return () => clearTimeout(timer);
  }, [index, count, interval]);

  return (
    <View style={styles.wrap}>
      <View style={styles.stage}>
        {ids.map((id, itemIndex) => (
          <FadeLayer key={id} id={id} active={itemIndex === index} below={itemIndex === state.previous && itemIndex !== index} />
        ))}
      </View>
      <View style={styles.dots}>
        {ids.map((id, itemIndex) => (
          <Pressable key={id} hitSlop={8} onPress={() => itemIndex !== index && setState({ index: itemIndex, previous: index })}>
            <View style={[styles.dot, itemIndex === index ? styles.dotOn : null]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function FeaturedSlider({ imageIds }: { imageIds?: string[] | null }) {
  const slideshow = useAppConfig((state) => state.config.slideshow);
  const ids = imageIds?.filter(Boolean) ?? [];
  const interval = Math.min(Math.max(slideshow?.seconds ?? 4, 2), 30) * 1000;
  if (!ids.length) return null;
  if (slideshow?.effect === "fade" && ids.length > 1) return <FadeSlider ids={ids} interval={interval} />;
  return <Slider ids={ids} interval={interval} />;
}

function Slider({ ids, interval }: { ids: string[]; interval: number }) {
  const windowWidth = useWindowDimensions().width;
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollView>(null);
  const slideWidth = width || Math.max(windowWidth - 64, 280);

  useEffect(() => {
    if (ids.length < 2 || !slideWidth) return;
    const timer = setInterval(() => {
      setIndex((current) => {
        const next = (current + 1) % ids.length;
        scroller.current?.scrollTo({ x: next * slideWidth, animated: true });
        return next;
      });
    }, interval);
    return () => clearInterval(timer);
  }, [ids.length, slideWidth, interval]);

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!slideWidth) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / slideWidth);
    if (next !== index) setIndex(next);
  }

  return (
    <View
      style={styles.wrap}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next && next !== width) setWidth(next);
      }}
    >
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {ids.map((id) => (
          <SlideImage key={id} id={id} width={slideWidth} />
        ))}
      </ScrollView>
      {ids.length > 1 ? (
        <View style={styles.dots}>
          {ids.map((id, itemIndex) => (
            <View key={id} style={[styles.dot, itemIndex === index ? styles.dotOn : null]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, width: "100%" },
  stage: { height: 180, width: "100%", borderRadius: 10, overflow: "hidden", backgroundColor: colors.border },
  image: { height: 180, borderRadius: 10, backgroundColor: colors.border },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.inputBorder },
  dotOn: { width: 16, backgroundColor: colors.primary },
});
