import {
  AlphaType,
  Canvas,
  ColorType,
  FilterMode,
  Image,
  MipmapMode,
  Skia,
} from '@shopify/react-native-skia';
import { useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';

import { SPROUT_ROWS, fitIntegerScale, rowsToScene } from './pixelScene';

const scene = rowsToScene(SPROUT_ROWS);
const NEAREST = { filter: FilterMode.Nearest, mipmap: MipmapMode.None };

export function PixelGarden() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const image = useMemo(
    () =>
      Skia.Image.MakeImage(
        {
          width: scene.width,
          height: scene.height,
          colorType: ColorType.RGBA_8888,
          alphaType: AlphaType.Unpremul,
        },
        Skia.Data.fromBytes(scene.rgba),
        scene.width * 4,
      ),
    [],
  );
  const ratio = PixelRatio.get();
  const fit = fitIntegerScale(
    Math.floor(size.width * ratio),
    Math.floor(size.height * ratio),
    scene.width,
    scene.height,
  );

  return (
    <View
      style={styles.frame}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
      accessible
      accessibilityRole="image"
      accessibilityLabel="예시 정원: 화분에 심은 새싹"
    >
      {image && fit && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Image
            image={image}
            x={fit.x / ratio}
            y={fit.y / ratio}
            width={fit.width / ratio}
            height={fit.height / ratio}
            sampling={NEAREST}
          />
        </Canvas>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1 },
});
