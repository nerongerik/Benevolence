import { useEffect, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { fonts } from '../constants/theme';
import { formatReminderTime, reminderMinutes, reminderWheelValue } from '../helpers/consumer.mjs';

const ITEM_HEIGHT = 42;
const REPETITIONS = 5;

export default function ReminderPicker({ language, selected, onChange, label }) {
  const listRef = useRef(null);
  const data = useMemo(
    () => Array.from({ length: reminderMinutes.length * REPETITIONS }, (_, index) => reminderWheelValue(reminderMinutes, index)),
    [],
  );
  const selectedIndex = reminderMinutes.indexOf(selected);
  const centeredIndex = Math.floor(REPETITIONS / 2) * reminderMinutes.length + selectedIndex;

  useEffect(() => {
    listRef.current?.scrollTo({ animated: false, y: (centeredIndex - 1) * ITEM_HEIGHT });
  }, [centeredIndex]);

  const selectIndex = index => {
    const value = reminderWheelValue(data, index + 1);
    if (value !== selected) {
      onChange(value);
      return;
    }
    listRef.current?.scrollTo({ animated: false, y: (centeredIndex - 1) * ITEM_HEIGHT });
  };

  const adjust = direction => onChange(reminderWheelValue(reminderMinutes, selectedIndex + direction));

  return (
    <View
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel={label}
      accessibilityRole="adjustable"
      accessibilityValue={{ text: formatReminderTime(selected, language) }}
      onAccessibilityAction={event => adjust(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.picker}
    >
      <View style={styles.viewport}>
        <ScrollView
          decelerationRate="fast"
          nestedScrollEnabled
          onMomentumScrollEnd={event => selectIndex(Math.round(event.nativeEvent.contentOffset.y / ITEM_HEIGHT))}
          ref={listRef}
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          style={styles.list}
        >
          {data.map((minutes, index) => (
            <View key={index} style={styles.item}>
              <Text style={styles.text}>{formatReminderTime(minutes, language)}</Text>
            </View>
          ))}
        </ScrollView>
        <View pointerEvents="none" style={styles.selection} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { alignItems: 'center', alignSelf: 'center', backgroundColor: 'rgba(28,24,20,0.36)', borderColor: 'rgba(255,250,240,0.24)', borderRadius: 22, borderWidth: 1, height: 148, justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 14, width: 214 },
  viewport: { height: ITEM_HEIGHT * 3, overflow: 'hidden', position: 'relative', width: '100%' },
  list: { flexGrow: 0, height: ITEM_HEIGHT * 3 },
  item: { alignItems: 'center', height: ITEM_HEIGHT, justifyContent: 'center' },
  text: { color: '#fffaf0', fontFamily: fonts.editorial, fontSize: 19, textShadowColor: 'rgba(0,0,0,0.82)', textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 4 },
  selection: { backgroundColor: 'rgba(216,174,112,0.13)', borderBottomColor: 'rgba(240,201,134,0.72)', borderBottomWidth: 1, borderTopColor: 'rgba(240,201,134,0.72)', borderTopWidth: 1, height: ITEM_HEIGHT, left: 5, position: 'absolute', right: 5, top: ITEM_HEIGHT },
});
