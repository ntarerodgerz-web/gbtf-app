import * as ImagePicker from "expo-image-picker";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocaleStore } from "../store/locale";
import { colors } from "../theme";

export type PickedPhoto = {
  uri: string;
  name: string;
  type: string;
};

export function PhotoField({
  label,
  photo,
  onChange,
}: {
  label: string;
  photo: PickedPhoto | null;
  onChange: (photo: PickedPhoto | null) => void;
}) {
  const translate = useLocaleStore((state) => state.t);
  async function pick() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    onChange({
      uri: asset.uri,
      name: asset.fileName ?? "photo.jpg",
      type: asset.mimeType ?? "image/jpeg",
    });
  }

  return (
    <View>
      <Text style={styles.label}>{translate(label)}</Text>
      {photo ? <Image source={{ uri: photo.uri }} style={styles.preview} /> : null}
      <Pressable onPress={pick} style={styles.button}>
        <Text style={styles.buttonText}>{photo ? translate("Replace photo") : translate("Choose a file")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: 6, color: colors.text, fontWeight: "600" },
  preview: { width: 96, height: 96, borderRadius: 12, marginBottom: 8 },
  button: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: colors.white,
  },
  buttonText: { color: colors.primary, fontWeight: "700" },
});
