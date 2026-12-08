import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";

import { useColors } from "@/hooks/useColors";
import { useLocalization } from "@/localization";

const HELP_WEBSITE = "https://mindwealthai.com/help";
const SUPPORT_EMAIL = "support@mindwealthai.com";
const SUPPORT_WHATSAPP = "+20 100 123 4567";

type FeatherIcon = React.ComponentProps<typeof Feather>["name"];

const TUTORIALS: { id: string; icon: FeatherIcon; route: Href }[] = [
  { id: "linkAccount", icon: "link", route: "/linked-accounts" },
  { id: "coach", icon: "message-circle", route: "/coach" },
  { id: "goals", icon: "target", route: "/goals" },
  { id: "insights", icon: "bar-chart-2", route: "/insights" },
  { id: "payments", icon: "credit-card", route: "/payment-methods" },
];

export default function HelpCenterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { t, isRTL } = useLocalization();
  const textAlign = isRTL ? "right" : "left";
  const topPad = Platform.OS === "web" ? insets.top + 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const [expanded, setExpanded] = useState<string | null>(null);

  const openUrl = async (url: string, fallback: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await Linking.openURL(url);
    } catch {
      if (Platform.OS === "web")
        window.alert(t("help.openFailed", { value: fallback }));
      else
        Alert.alert(t("help.title"), t("help.openFailed", { value: fallback }));
    }
  };

  const openWebsite = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await WebBrowser.openBrowserAsync(HELP_WEBSITE);
    } catch {
      await openUrl(HELP_WEBSITE, HELP_WEBSITE);
    }
  };

  const contacts: {
    icon: FeatherIcon;
    label: string;
    value: string;
    onPress: () => void;
  }[] = [
    {
      icon: "mail",
      label: t("help.email"),
      value: SUPPORT_EMAIL,
      onPress: () => void openUrl(`mailto:${SUPPORT_EMAIL}`, SUPPORT_EMAIL),
    },
    {
      icon: "phone",
      label: t("help.whatsapp"),
      value: SUPPORT_WHATSAPP,
      onPress: () =>
        void openUrl(
          `https://wa.me/${SUPPORT_WHATSAPP.replace(/\D/g, "")}`,
          SUPPORT_WHATSAPP,
        ),
    },
  ];

  const rowDirection = isRTL ? "row-reverse" : "row";
  const chevron: FeatherIcon = isRTL ? "chevron-left" : "chevron-right";

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: colors.background,
          direction: isRTL ? "rtl" : "ltr",
        },
      ]}
    >
      <LinearGradient
        colors={[colors.darkBg, colors.indigo, colors.purple]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.header,
          { paddingTop: topPad + 12, flexDirection: rowDirection },
        ]}
      >
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          testID="help-center-back"
        >
          <Feather
            name={isRTL ? "arrow-right" : "arrow-left"}
            size={21}
            color="#FFFFFF"
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.headerTitle, { textAlign }]}>
            {t("help.title")}
          </Text>
          <Text style={[styles.headerSubtitle, { textAlign }]}>
            {t("help.subtitle")}
          </Text>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomPad + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.group}>
          <Text
            style={[
              styles.groupTitle,
              { color: colors.mutedForeground, textAlign },
            ]}
          >
            {t("help.tutorials")}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {TUTORIALS.map((tutorial, index) => {
              const open = expanded === tutorial.id;
              return (
                <View
                  key={tutorial.id}
                  style={
                    index > 0 && {
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                    }
                  }
                >
                  <Pressable
                    style={[styles.row, { flexDirection: rowDirection }]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setExpanded(open ? null : tutorial.id);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    testID={`help-tutorial-${tutorial.id}`}
                  >
                    <View
                      style={[
                        styles.rowIcon,
                        { backgroundColor: colors.primary + "18" },
                      ]}
                    >
                      <Feather
                        name={tutorial.icon}
                        size={17}
                        color={colors.primary}
                      />
                    </View>
                    <View style={styles.rowCopy}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: colors.foreground, textAlign },
                        ]}
                      >
                        {t(`help.tutorial.${tutorial.id}.title`)}
                      </Text>
                      <Text
                        style={[
                          styles.rowMeta,
                          { color: colors.mutedForeground, textAlign },
                        ]}
                      >
                        {t(`help.tutorial.${tutorial.id}.summary`)}
                      </Text>
                    </View>
                    <Feather
                      name={open ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                  {open && (
                    <View style={styles.tutorialBody}>
                      <Text
                        style={[
                          styles.steps,
                          { color: colors.foreground, textAlign },
                        ]}
                      >
                        {t(`help.tutorial.${tutorial.id}.steps`)}
                      </Text>
                      <Pressable
                        style={[
                          styles.openButton,
                          {
                            backgroundColor: colors.primary,
                            flexDirection: rowDirection,
                          },
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(
                            Haptics.ImpactFeedbackStyle.Light,
                          );
                          router.push(tutorial.route);
                        }}
                        accessibilityRole="button"
                        testID={`help-tutorial-open-${tutorial.id}`}
                      >
                        <Text style={styles.openButtonText}>
                          {t("help.tryIt")}
                        </Text>
                        <Feather
                          name={isRTL ? "arrow-left" : "arrow-right"}
                          size={15}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.group}>
          <Text
            style={[
              styles.groupTitle,
              { color: colors.mutedForeground, textAlign },
            ]}
          >
            {t("help.links")}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Pressable
              style={[styles.row, { flexDirection: rowDirection }]}
              onPress={() => void openWebsite()}
              accessibilityRole="link"
              testID="help-website"
            >
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Feather name="book-open" size={17} color={colors.primary} />
              </View>
              <View style={styles.rowCopy}>
                <Text
                  style={[
                    styles.rowTitle,
                    { color: colors.foreground, textAlign },
                  ]}
                >
                  {t("help.website")}
                </Text>
                <Text
                  style={[
                    styles.rowMeta,
                    {
                      color: colors.mutedForeground,
                      textAlign: "left",
                      writingDirection: "ltr",
                    },
                  ]}
                >
                  {HELP_WEBSITE.replace("https://", "")}
                </Text>
              </View>
              <Feather
                name="external-link"
                size={17}
                color={colors.mutedForeground}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.group}>
          <Text
            style={[
              styles.groupTitle,
              { color: colors.mutedForeground, textAlign },
            ]}
          >
            {t("help.contact")}
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {contacts.map((contact, index) => (
              <Pressable
                key={contact.icon}
                style={[
                  styles.row,
                  { flexDirection: rowDirection },
                  index > 0 && {
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                  },
                ]}
                onPress={contact.onPress}
                accessibilityRole="link"
                testID={`help-contact-${contact.icon}`}
              >
                <View
                  style={[
                    styles.rowIcon,
                    { backgroundColor: colors.primary + "18" },
                  ]}
                >
                  <Feather
                    name={contact.icon}
                    size={17}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.rowCopy}>
                  <Text
                    style={[
                      styles.rowTitle,
                      { color: colors.foreground, textAlign },
                    ]}
                  >
                    {contact.label}
                  </Text>
                  <Text
                    style={[
                      styles.rowMeta,
                      {
                        color: colors.mutedForeground,
                        textAlign,
                        writingDirection: "ltr",
                      },
                    ]}
                  >
                    {contact.value}
                  </Text>
                </View>
                <Feather
                  name={chevron}
                  size={18}
                  color={colors.mutedForeground}
                />
              </Pressable>
            ))}
          </View>
          <Text
            style={[styles.note, { color: colors.mutedForeground, textAlign }]}
          >
            {t("help.responseTime")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCopy: { flex: 1, gap: 3 },
  headerTitle: {
    fontSize: 20,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  headerSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.74)",
  },
  scroll: { flex: 1 },
  content: { padding: 20, gap: 22 },
  group: { gap: 10 },
  groupTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  card: { borderRadius: 18, borderWidth: 1, overflow: "hidden" },
  row: {
    minHeight: 68,
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowCopy: { flex: 1, gap: 4 },
  rowTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  rowMeta: { fontSize: 12, lineHeight: 17, fontFamily: "Inter_400Regular" },
  tutorialBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 12 },
  steps: { fontSize: 13, lineHeight: 21, fontFamily: "Inter_400Regular" },
  openButton: {
    alignSelf: "flex-start",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  openButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  note: { fontSize: 12, fontFamily: "Inter_400Regular", paddingHorizontal: 4 },
});
