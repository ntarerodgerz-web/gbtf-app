import { useEffect, useRef, useState } from "react";
import { Image, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { API_URL } from "../lib/api";
import { colors } from "../theme";

function SlideImage({ id, width }: { id: string; width: number }) {
  const [uri, setUri] = useState(`${API_URL}/files/${id}/thumb`);
  return (
    <Image
      source={{ uri }}
      style={[styles.image, { width }]}
      resizeMode="cover"
      onError={() => {
        const fallback = `${API_URL}/files/${id}`;
        if (uri !== fallback) setUri(fallback);
      }}
    />
  );
}

export function FeaturedSlider({ imageIds }: { imageIds?: string[] | null }) {
  const ids = imageIds?.filter(Boolean) ?? [];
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
    }, 4000);
    return () => clearInterval(timer);
  }, [ids.length, slideWidth]);

  if (!ids.length) return null;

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
  image: { height: 180, borderRadius: 12, backgroundColor: colors.border },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.primary },
});
