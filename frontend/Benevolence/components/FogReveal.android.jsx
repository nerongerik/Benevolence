import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  cancelAnimation,
  Easing,
  runOnJS,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

const DEFAULT_FOG_COLOR = [0.91, 0.93, 0.96];
const LOOP_SECONDS = 60;

const effect = Skia.RuntimeEffect.Make(`
uniform float2 uResolution;
uniform float uTime;
uniform float uDissolve;
uniform float3 uFogColor;

float hash(float2 p) {
  float3 p3 = fract(float3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + float2(1.0, 0.0)), u.x),
    mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(float2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    value += amplitude * noise(p);
    p = float2(1.6 * p.x + 1.2 * p.y, -1.2 * p.x + 1.6 * p.y) + float2(37.0, 17.0);
    amplitude *= 0.5;
  }
  return value;
}

half4 main(float2 fragCoord) {
  float2 uv = fragCoord / max(uResolution, float2(1.0));
  float2 centered = uv - 0.5;
  centered.x *= uResolution.x / max(uResolution.y, 1.0);

  float phase = uTime * 0.104719755;
  float2 loop = float2(cos(phase), sin(phase));
  float2 p = centered * 3.4 + loop * 0.22;

  float2 q = float2(
    fbm(p + loop * 0.31),
    fbm(p + float2(5.2, 1.3) - loop * 0.27)
  );
  float2 r = float2(
    fbm(p + 3.7 * q + float2(1.7, 9.2) + loop * 0.45),
    fbm(p + 3.7 * q + float2(8.3, 2.8) - loop * 0.39)
  );
  float density = clamp(fbm(p + 4.2 * r), 0.0, 1.0);

  float centerBias = 1.0 - smoothstep(0.0, 0.72, length(uv - 0.5));
  float threshold = mix(-0.25, 1.35, uDissolve) + centerBias * 0.12 * uDissolve;
  half alpha = half(smoothstep(threshold - 0.35, threshold + 0.15, density));
  half3 shade = half3(uFogColor) * half(0.42 + 0.38 * density);
  return half4(shade * alpha, alpha);
}
`);

export default function FogReveal({
  children,
  duration = 2860,
  fogColor = DEFAULT_FOG_COLOR,
  onRevealComplete,
  visible,
}) {
  const { height, width } = useWindowDimensions();
  const [renderCanvas, setRenderCanvas] = useState(visible);
  const previousVisible = useRef(visible);
  const reduceMotion = useReducedMotion();
  const time = useSharedValue(0);
  const dissolve = useSharedValue(visible ? 0 : 1);
  const uniforms = useDerivedValue(() => ({
    uDissolve: dissolve.value,
    uFogColor: fogColor,
    uResolution: [width, height],
    uTime: time.value,
  }));

  const finishReveal = useCallback(() => {
    setRenderCanvas(false);
    onRevealComplete?.();
  }, [onRevealComplete]);

  useEffect(() => {
    if (visible) {
      setRenderCanvas(true);
      previousVisible.current = true;
      cancelAnimation(dissolve);
      dissolve.value = 0;
      cancelAnimation(time);
      time.value = reduceMotion
        ? 0
        : withRepeat(withTiming(LOOP_SECONDS, { duration: LOOP_SECONDS * 1000, easing: Easing.linear }), -1, false);
      return undefined;
    }
    if (!previousVisible.current) return undefined;
    previousVisible.current = false;
    dissolve.value = withTiming(1, {
      duration: reduceMotion ? Math.min(duration, 140) : duration,
      easing: Easing.inOut(Easing.cubic),
    }, finished => {
      if (finished) {
        cancelAnimation(time);
        runOnJS(finishReveal)();
      }
    });
    return undefined;
  }, [dissolve, duration, finishReveal, reduceMotion, time, visible]);

  useEffect(() => () => {
    cancelAnimation(dissolve);
    cancelAnimation(time);
  }, [dissolve, time]);

  return (
    <View
      collapsable={false}
      pointerEvents="none"
      style={[styles.container, { height, width }]}
    >
      {renderCanvas && effect && <Canvas
        android={{ surfaceType: 'TextureView' }}
        pointerEvents="none"
        style={{ height, width }}
      >
        <Fill blendMode="clear" color="transparent" />
        <Fill><Shader source={effect} uniforms={uniforms} /></Fill>
      </Canvas>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { left: 0, overflow: 'hidden', position: 'absolute', top: 0, zIndex: 20 },
});
