import { ScrollView, StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.content}>
        <Text style={styles.brand}>KombinAI</Text>
        <Text accessibilityRole="header" style={styles.title}>
          Bugün ne giysem?
        </Text>
        <Text style={styles.description}>
          Dolabındaki parçalarla yeni kombinler keşfet.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F7F5EF',
    paddingVertical: 64,
    paddingHorizontal: 16,
  },
  content: {
    maxWidth: 440,
    alignItems: 'center',
    gap: 16,
  },
  brand: {
    color: '#344E41',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: '#20241F',
    fontSize: 38,
    fontFamily: 'serif',
    textAlign: 'center',
  },
  description: {
    maxWidth: 280,
    color: '#344E41',
    fontSize: 17,
    lineHeight: 25,
    textAlign: 'center',
  },
});
