import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import SproutPhotoStatus from './modules/sprout-photo-status/src/SproutPhotoStatusModule';
import { PixelGarden } from './src/garden/PixelGarden';
import { checkForOtaUpdate } from './src/ota';

const APP_GROUP = 'group.com.jinjinstar.sprout';

export default function App() {
  const photoStatus = SproutPhotoStatus.getAuthorizationStatus();
  const appGroup = SproutPhotoStatus.isAppGroupAvailable(APP_GROUP);
  useEffect(() => {
    void checkForOtaUpdate();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sprout</Text>
      <Text>예시 정원이에요. 실제 사진과 연결되지 않아요.</Text>
      <PixelGarden />
      {/* M0-E coexistence diagnostics; dev builds only */}
      {__DEV__ && <Text style={styles.diag}>사진 권한: {photoStatus}</Text>}
      {__DEV__ && <Text style={styles.diag}>App Group: {appGroup ? '사용 가능' : '사용 불가'}</Text>}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f1e8', alignItems: 'center', paddingHorizontal: 24, paddingTop: 72, gap: 12 },
  title: { fontSize: 28, fontWeight: '700' },
  diag: { fontSize: 13, color: '#555' },
});
