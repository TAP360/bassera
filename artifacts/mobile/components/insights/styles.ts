import { StyleSheet } from 'react-native';

/** Styles shared by the Insights tab components. */
export const insightsStyles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', marginBottom: 4 },
  cardSub: { fontSize: 12, fontFamily: 'Inter_400Regular', marginBottom: 8 },
  cardLoader: { marginVertical: 16 },
  smallBtn: {
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  smallBtnText: { fontSize: 12, fontFamily: 'Inter_500Medium' },
});
