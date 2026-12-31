import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/data-table";
import { Card, EmptyState, ErrorView, LoadingView, PageHeader } from "@/components/ui/feedback";
import { api, type Page } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { colors, font, spacing } from "@/theme/tokens";

type Notification = {
  id: number;
  type: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
  readAt: string | null;
};

export default function NotificationsScreen() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const list = useQuery({
    queryKey: ["notifications", { page, unreadOnly }],
    queryFn: () => api.get<Page<Notification> & { unreadCount: number }>("/notifications", { page, unread: unreadOnly ? "true" : undefined }),
    placeholderData: keepPreviousData,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const markRead = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read`), onSuccess: invalidate });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: invalidate });

  return (
    <View>
      <PageHeader
        title="Notifications"
        subtitle="Alerts about overdue binders, reminders and important changes."
        actions={
          <>
            <Button label={unreadOnly ? "Show all" : "Unread only"} variant="secondary" onPress={() => { setUnreadOnly((u) => !u); setPage(1); }} />
            <Button label="Mark all as read" variant="secondary" icon="check" onPress={() => markAll.mutate()} loading={markAll.isPending} disabled={!list.data?.unreadCount}
              confirm={{ title: "Mark all as read?", message: "Every notification you have will be marked as read." }} />
          </>
        }
      />
      <Card padded={false}>
        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.items.length === 0 ? (
          <EmptyState icon="bell" title={unreadOnly ? "No unread notifications" : "No notifications yet"} />
        ) : (
          <>
            {list.data.items.map((n) => (
              <Pressable
                key={n.id}
                onPress={() => {
                  if (!n.readAt) markRead.mutate(n.id);
                  if (n.entityType === "file" && n.entityId) router.push(`/files/${n.entityId}` as Href);
                }}
                style={({ pressed }) => [styles.item, !n.readAt && styles.unread, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${n.title}${n.readAt ? "" : ", unread"}`}
              >
                {!n.readAt && <View style={styles.dot} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{n.title}</Text>
                  {n.body && <Text style={styles.body}>{n.body}</Text>}
                  <Text style={styles.time}>{formatDateTime(n.createdAt)}</Text>
                </View>
              </Pressable>
            ))}
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  unread: { backgroundColor: colors.primaryTint },
  pressed: { backgroundColor: colors.surfaceAlt },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 6 },
  title: { fontSize: font.size.md, fontWeight: font.weight.semibold, color: colors.ink },
  body: { fontSize: font.size.sm, color: colors.text, marginTop: 3, lineHeight: 19 },
  time: { fontSize: font.size.xs, color: colors.muted, marginTop: 6 },
});
