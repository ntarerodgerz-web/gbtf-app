import { useCallback, useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { rememberAnnouncement } from "../../src/components/AnnouncementPopup";
import { FeaturedSlider } from "../../src/components/FeaturedSlider";
import { YoutubePlayer } from "../../src/components/YoutubePlayer";
import { Button, Detail, Panel, StatusBadge, ui, useDirection } from "../../src/components/ReviewUi";
import { prepareShareText, shareContent } from "../../src/lib/share";
import { youtubeIdFromMedia } from "../../src/lib/youtube";
import { API_URL, api } from "../../src/lib/api";
import { useAuthStore } from "../../src/store/auth";
import { useLocaleStore, useTranslationsReady } from "../../src/store/locale";
import { colors } from "../../src/theme";

type Post = Awaited<ReturnType<typeof api.publicPost>>["post"];

const typeNames: Record<string, string> = { POST: "Post", ANNOUNCEMENT: "Announcement", NEWS: "Update", MESSAGE: "Message", ARTICLE: "Article", VIDEO: "Video", LIVESTREAM: "Livestream" };

function PostReview({ status, announcement, onDecide }: { status: string; announcement: boolean; onDecide: (decision: "APPROVED" | "REJECTED", note: string) => Promise<void> }) {
  const translate = useLocaleStore((state) => state.t);
  const direction = useDirection();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "APPROVED" | "REJECTED") {
    setBusy(true);
    setError(null);
    try {
      await onDecide(decision, decision === "REJECTED" ? note.trim() : "");
      setRejecting(false);
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Your review">
      <View style={ui.actions}>
        {rejecting ? (
          <>
            <Text style={[ui.detailLabel, direction]}>{translate("Reason for the author")}</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
              autoFocus
              accessibilityLabel={translate("Reason for the author")}
              placeholder={translate("Optional")}
              placeholderTextColor={colors.subtle}
              style={[ui.input, ui.notes, direction]}
            />
          </>
        ) : (
          <Text style={[ui.meta, direction]}>{translate(announcement ? "Approving publishes this announcement as a pop-up in the app and sends it to members by email and push notification." : "Approving publishes this post on the GBTF home page.")}</Text>
        )}
        {error ? <Text style={[ui.error, direction]}>{translate(error)}</Text> : null}
        {rejecting ? (
          <View style={ui.actionRow}>
            <View style={ui.actionCell}>
              <Button grow title="Cancel" tone="secondary" disabled={busy} onPress={() => setRejecting(false)} />
            </View>
            <View style={ui.actionCell}>
              <Button grow title={busy ? "Saving..." : "Confirm rejection"} tone="danger" disabled={busy} onPress={() => decide("REJECTED")} />
            </View>
          </View>
        ) : (
          <>
            <Button title={busy ? "Saving..." : "Approve and publish"} icon="checkmark" tone="success" disabled={busy} onPress={() => decide("APPROVED")} />
            {status === "PENDING_REVIEW" ? <Button title="Reject" tone="danger" disabled={busy} onPress={() => setRejecting(true)} /> : null}
          </>
        )}
      </View>
    </Panel>
  );
}

export default function PublicPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useAuthStore((state) => state.accessToken);
  const language = useLocaleStore((state) => state.language);
  const translate = useLocaleStore((state) => state.t);
  const rtl = useLocaleStore((state) => state.rtl);
  const direction = useDirection();
  const [original, setOriginal] = useState(false);
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);

  const refreshData = useCallback(() => {
    if (!id) return;
    return api
      .publicPost(id, language, token ?? undefined)
      .then((result) => {
        setPost(result.post);
        if (result.post.contentType === "ANNOUNCEMENT" && !result.post.review) void rememberAnnouncement(result.post.id);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "This published page is not available."));
  }, [id, language, token]);

  useTranslationsReady(refreshData);
  useEffect(prepareShareText, [translate]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  if (!post) {
    return (
      <Screen onRefresh={refreshData} title="GBTF">
        <Text>{error ? translate(error) : translate("Loading...")}</Text>
      </Screen>
    );
  }

  const title = original ? post.originalTitle : post.title;
  const body = original ? post.originalBody : post.body;
  const review = post.review;
  const video = youtubeIdFromMedia(post.mediaJson);
  const kind = review && post.contentType && typeNames[post.contentType] ? translate(typeNames[post.contentType]) : null;

  return (
    <Screen
      verbatim
      onRefresh={refreshData}
      title={title}
      subtitle={[kind, original ? post.originalCategory || post.category : post.category, post.authorName, (post.publishedAt ?? review?.submittedAt)?.slice(0, 10)].filter(Boolean).join(" · ")}
    >
      {saved ? <Text style={[ui.success, direction]}>{translate(saved)}</Text> : null}
      {conflict ? <Text style={[ui.error, direction]}>{translate(conflict)}</Text> : null}
      {review ? <StatusBadge status={review.status} /> : null}
      {review?.note ? (
        <Panel>
          <Detail label="Review notes" value={review.note} />
        </Panel>
      ) : null}
      {video ? (
        <YoutubePlayer videoId={video} />
      ) : review ? (
        review.images.length ? (
          <View style={styles.photos}>
            {review.images.map((image) => (
              <Pressable key={image.id} style={review.images.length === 1 ? styles.single : styles.thumb} onPress={() => setPhoto(`${API_URL}${image.path}`)} accessibilityRole="imagebutton" accessibilityLabel={title}>
                <Image source={{ uri: `${API_URL}${image.path}` }} style={styles.photo} resizeMode={review.images.length === 1 ? "contain" : "cover"} />
              </Pressable>
            ))}
          </View>
        ) : null
      ) : (
        <FeaturedSlider imageIds={post.featuredImages} />
      )}
      <Pressable onPress={() => setOriginal((value) => !value)}>
        <Text style={styles.link}>{original ? translate("translateMine") : translate("viewOriginal")}</Text>
      </Pressable>
      <Text style={[styles.body, rtl && styles.rtl]}>{body}</Text>
      {review ? (
        review.canReview && token ? (
          <PostReview
            status={review.status}
            announcement={post.contentType === "ANNOUNCEMENT"}
            onDecide={async (decision, note) => {
              setSaved(null);
              try {
                await api.reviewPost(token, post.id, decision, note);
              } catch (err) {
                if (err instanceof Error && err.message === "This post has already been reviewed.") {
                  setConflict(err.message);
                  await refreshData();
                  return;
                }
                throw err;
              }
              setConflict(null);
              setSaved(decision === "APPROVED" ? "The post was approved and published." : "The post was rejected.");
              await refreshData();
            }}
          />
        ) : null
      ) : (
        <Pressable onPress={() => shareContent(title, body)} accessibilityRole="button">
          <Text style={styles.link}>{translate("Share")}</Text>
        </Pressable>
      )}
      <Modal visible={Boolean(photo)} animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable style={styles.full} onPress={() => setPhoto(null)}>
          {photo ? <Image source={{ uri: photo }} style={styles.fullImage} resizeMode="contain" /> : null}
          <Text style={styles.close}>{translate("Close full screen")}</Text>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { color: colors.text, lineHeight: 22 },
  link: { color: colors.primary, fontWeight: "600" },
  rtl: { writingDirection: "rtl", textAlign: "right" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  single: { width: "100%", height: 220 },
  thumb: { width: 130, height: 130 },
  photo: { width: "100%", height: "100%", borderRadius: 10, backgroundColor: colors.border },
  full: { flex: 1, backgroundColor: "#000", justifyContent: "center", alignItems: "center" },
  fullImage: { width: "100%", height: "85%" },
  close: { color: colors.white, fontWeight: "600", padding: 16 },
});
