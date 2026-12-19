import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme/colors';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={styles.container}>
        <Text style={styles.title}>This screen is not in the kitchen.</Text>
        <Link href="/" style={styles.link}>
          Back to Home
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cream, padding: 24 },
  title: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink, textAlign: 'center' },
  link: { marginTop: 16, fontFamily: fonts.sansSemi, color: colors.terracotta, fontSize: 16 },
});
