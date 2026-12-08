import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { useColors } from "@/hooks/useColors";
import {
  useNotifications,
  type AppNotification,
  type NotificationKind,
} from "@/hooks/useNotifications";
import { useLocalization } from "@/localization";

type FeatherIcon = React.ComponentProps<typeof Feather>["name"];
type Filter = "all" | "unread";

const KIND_STYLE: Record<NotificationKind, { icon: FeatherIcon; color: string }> = {
  insight: { icon: "bar-chart-2", color: "#2E3192" },
  coach: { icon: "message-circle", color: "#92278F" },
  goal: { icon: "target", color: "#22C55E" },
  budget: { icon: "alert-triangle", color: "#F37021" },
  account: { icon: "link", color: "#0EA5E9" },
  subscription: { icon: "star", color: "#92278F" },
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { t, isRTL, language } = useLocalization();
  const textAlign = isRTL ? "right" : "left";
  const rowDirection = isRTL ? "row-reverse" : "row";
  const topPad = Platform.OS === "web" ? insets.top + 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const { items, unreadCount, markRead, markUnread, markAllRead } = useNotifications();
  const [filter, setFilter] = useState<Filter>("all");

  const sections = useMemo(() => {
    const visible = filter === "unread" ? items.filter((n) => !n.read) : items;
    const today = startOfDay(new Date());
    const groups: { key: string; title: string; data: AppNotification[] }[] = [
      { key: "today", title: t("notifications.today"), data: [] },
      { key: "yesterday", title: t("notifications.yesterday"), data: [] },
      { key: "earlier", title: t("notifications.earlier"), data: [] },
    ];
    for (const notification of visible) {
      const time = new Date(notification.createdAt).getTime();
      groups[time >= today ? 0 : time >= today - DAY ? 1 : 2].data.push(notification);
    }
    return groups.filter((group) => group.data.length > 0);
  }, [items, filter, t]);

  const relativeTime = (iso: string) => {
    const date = new Date(iso);
    const elapsed = Date.now() - date.getTime();
    if (elapsed < MINUTE) return t("notifications.justNow");
    if (elapsed < HOUR) return t("notifications.minutesAgo", { count: Math.floor(elapsed / MINUTE) });
    if (elapsed < DAY) return t("notifications.hoursAgo", { count: Math.floor(elapsed / HOUR) });
    if (elapsed < 7 * DAY) return t("notifications.daysAgo", { count: Math.floor(elapsed / DAY) });
    return date.toLocaleDateString(language === "ar" ? "ar-EG" : "en-US", {
      day: "numeric",
      month: "short",
    });
  };

  const open = (notification: AppNotification) => {
    Haptics.selectionAsync();
    if (!notification.read) markRead(notification);
    if (notification.route) router.push(notification.route as Href);
  };

  const toggleRead = (notification: AppNotification) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (notification.read) markUnread(notification);
    else markRead(notification);
  };

  const handleMarkAll = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    markAllRead();
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("notifications.all") },
    {
      key: "unread",
      label: unreadCount > 0
        ? t("notifications.unreadCount", { count: unreadCount })
        : t("notifications.unread"),
    },
  ];

  const renderItem = ({ item, index, section }: {
    item: AppNotification;
    index: number;
    section: { data: AppNotification[] };
  }) => {
    const kind = KIND_STYLE[item.kind] ?? KIND_STYLE.insight;
    const isFirst = index === 0;
    const isLast = index === section.data.length - 1;
    const title = t(item.titleKey, item.params);
    return (
      <Pressable
        testID={`notification-${item.id}`}
        style={({ pressed }) => [
          styles.row,
          {
            flexDirection: rowDirection,
            backgroundColor: item.read ? colors.card : colors.primary + "0F",
            borderColor: colors.border,
          },
          isFirst && styles.rowFirst,
          isLast && styles.rowLast,
          !isFirst && { borderTopWidth: 0 },
          pressed && { opacity: 0.7 },
        ]}
        onPress={() => open(item)}
        onLongPress={() => toggleRead(item)}
        accessibilityRole="button"
        accessibilityLabel={`${item.read ? "" : t("notifications.unreadLabel") + ", "}${title}`}
        accessibilityHint={t(item.read ? "notifications.hintMarkUnread" : "notifications.hintMarkRead")}
        accessibilityActions={[
          { name: "activate" },
          { name: "toggleRead", label: t(item.read ? "notifications.markUnread" : "notifications.markRead") },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "toggleRead") toggleRead(item);
          else open(item);
        }}
      >
        <View style={[styles.iconTile, { backgroundColor: kind.color + "1A" }]}>
          <Feather name={kind.icon} size={18} color={kind.color} />
        </View>
        <View style={styles.rowCopy}>
          <View style={[styles.titleLine, { flexDirection: rowDirection }]}>
            <Text
              style={[
                styles.rowTitle,
                {
                  color: colors.foreground,
                  textAlign,
                  fontFamily: item.read ? "Inter_500Medium" : "Inter_700Bold",
                },
              ]}
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text style={[styles.time, { color: colors.mutedForeground }]}>
              {relativeTime(item.createdAt)}
            </Text>
          </View>
          <Text
            style={[
              styles.rowBody,
              { color: item.read ? colors.mutedForeground : colors.foreground, textAlign },
            ]}
            numberOfLines={2}
          >
            {t(item.bodyKey, item.params)}
          </Text>
        </View>
        <View style={styles.dotSlot}>
          {!item.read && <View style={[styles.dot, { backgroundColor: colors.orange }]} />}
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, direction: isRTL ? "rtl" : "ltr" },
      ]}
    >
      <LinearGradient
        colors={[colors.darkBg, colors.indigo, colors.purple]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.header, { paddingTop: topPad + 12 }]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
          <Pressable
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back")}
            testID="notifications-back"
          >
            <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color="#FFFFFF" />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={[styles.headerTitle, { textAlign }]}>{t("notifications.title")}</Text>
            <Text style={[styles.headerSubtitle, { textAlign }]}>
              {unreadCount > 0
                ? t("notifications.subtitleUnread", { count: unreadCount })
                : t("notifications.subtitleAllRead")}
            </Text>
          </View>
          <Pressable
            style={[styles.markAll, unreadCount === 0 && { opacity: 0.4 }]}
            disabled={unreadCount === 0}
            onPress={handleMarkAll}
            accessibilityRole="button"
            accessibilityLabel={t("notifications.markAllRead")}
            testID="notifications-mark-all"
          >
            <Feather name="check-circle" size={15} color="#FFFFFF" />
            <Text style={styles.markAllText}>{t("notifications.markAllShort")}</Text>
          </Pressable>
        </View>

        <View style={[styles.filters, { flexDirection: rowDirection }]}>
          {filters.map((option) => {
            const active = filter === option.key;
            return (
              <Pressable
                key={option.key}
                style={[styles.filter, active && styles.filterActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setFilter(option.key);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                testID={`notifications-filter-${option.key}`}
              >
                <Text style={[styles.filterText, active && { color: colors.darkBg }]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LinearGradient>

      <SectionList
        style={styles.list}
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomPad + 28 },
          sections.length === 0 && styles.contentEmpty,
        ]}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground, textAlign }]}>
            {section.title}
          </Text>
        )}
        ListFooterComponent={
          sections.length > 0 ? (
            <Text style={[styles.footnote, { color: colors.mutedForeground }]}>
              {t("notifications.longPressHint")}
            </Text>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primary + "14" }]}>
              <Feather
                name={filter === "unread" ? "check-circle" : "bell-off"}
                size={28}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              {t(filter === "unread" ? "notifications.caughtUpTitle" : "notifications.emptyTitle")}
            </Text>
            <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>
              {t(filter === "unread" ? "notifications.caughtUpBody" : "notifications.emptyBody")}
            </Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 16, gap: 16 },
  headerRow: { alignItems: "center", gap: 12 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCopy: { flex: 1, gap: 3 },
  headerTitle: { fontSize: 20, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  headerSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.74)",
  },
  markAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  markAllText: { color: "#FFFFFF", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  filters: { gap: 8 },
  filter: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  filterActive: { backgroundColor: "#FFFFFF" },
  filterText: { color: "#FFFFFF", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  list: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8 },
  contentEmpty: { flexGrow: 1 },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 10,
  },
  row: {
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
  },
  rowFirst: { borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  rowLast: { borderBottomLeftRadius: 18, borderBottomRightRadius: 18 },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowCopy: { flex: 1, gap: 4 },
  titleLine: { alignItems: "center", gap: 8 },
  rowTitle: { flex: 1, fontSize: 14 },
  time: { fontSize: 11, fontFamily: "Inter_400Regular" },
  rowBody: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  dotSlot: { width: 8, paddingTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  footnote: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginTop: 20,
  },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 32 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  emptyBody: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular", textAlign: "center" },
});
