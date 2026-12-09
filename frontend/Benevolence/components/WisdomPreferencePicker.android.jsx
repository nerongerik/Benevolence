import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Language } from '../constants/languages.mjs';
import { fonts } from '../constants/theme';
import { WisdomPreference } from '../helpers/durableState.mjs';

const values = [WisdomPreference.RELIGIOUS, WisdomPreference.UNIVERSAL, WisdomPreference.EVERYDAY];

const copy = {
  [Language.ENGLISH]: {
    label: 'Your Benevolence',
    religious: 'Religious', universal: 'Universal', everyday: 'Secular',
    religiousDescription: 'In the world, not of the world! You will walk a narrow path.',
    universalDescription: 'If the salt loses taste, how shall it restore saltiness? You will grow in all wisdom.',
    everydayDescription: 'Having eyes, you do not see; having ears, you do not hear. Your science will be of this world.',
    recommended: 'RECOMMENDED',
  },
  [Language.SERBIAN]: {
    label: 'Твоје Добротољубље',
    religious: 'Религијска', universal: 'Свеопшта', everyday: 'Световна',
    religiousDescription: 'У свету, а не од света! Уским ћеш путем ходити.',
    universalDescription: 'Ако со обљутави, чиме ће се осолити? Научићеш се великој мудрости.',
    everydayDescription: 'Очи имајући не видиш; уши имајући не чујеш. Твоја ће наука бити од овога света.',
    recommended: 'ПРЕПОРУЧЕНО',
  },
};

const icons = {
  religious: require('../public/religious-preference.png'),
  universal: require('../public/universal-preference.png'),
  everyday: require('../public/secular-preference.png'),
};

export default function WisdomPreferencePicker({ language, selected, onChange, description = true, strongShadow = false }) {
  const t = copy[language];
  const [optimisticSelection, setOptimisticSelection] = useState(selected);

  useEffect(() => setOptimisticSelection(selected), [selected]);

  const select = value => {
    setOptimisticSelection(value);
    void onChange(value);
  };

  return (
    <View accessibilityLabel={t.label} accessibilityRole="radiogroup" style={styles.container}>
      <View style={styles.options}>
        {values.map(value => {
          const active = optimisticSelection === value;
          return (
            <Pressable
              accessibilityLabel={t[value]}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              key={value}
              onPress={() => select(value)}
              style={[styles.option, active && styles.optionActive]}
            >
              <Image accessible={false} source={icons[value]} style={[styles.icon, value === WisdomPreference.EVERYDAY && styles.secularIcon, !active && styles.iconInactive]} />
            </Pressable>
          );
        })}
      </View>
      {description && <View style={styles.descriptionBox} accessibilityLiveRegion="polite">
        <Text style={[styles.description, strongShadow && styles.strongShadow]}>{t[`${optimisticSelection}Description`]}</Text>
        {optimisticSelection === WisdomPreference.UNIVERSAL && <Text style={[styles.recommended, strongShadow && styles.strongShadow]}>{t.recommended}</Text>}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: 'center', maxWidth: 340, width: '100%' },
  options: { alignSelf: 'center', backgroundColor: 'rgba(28,24,20,0.48)', borderColor: 'rgba(255,250,240,0.34)', borderRadius: 30, borderWidth: 1, flexDirection: 'row', height: 60, padding: 5, width: 280 },
  option: { alignItems: 'center', borderColor: 'transparent', borderRadius: 24, borderWidth: 1, flex: 1, gap: 5, justifyContent: 'center' },
  optionActive: { backgroundColor: 'rgba(216,174,112,0.24)', borderColor: 'rgba(240,201,134,0.86)' },
  icon: { height: 27, width: 27 },
  secularIcon: { height: 32, width: 32 },
  iconInactive: { opacity: 0.5 },
  descriptionBox: { minHeight: 145, paddingTop: 17 },
  description: { color: 'rgba(255,250,240,0.9)', fontFamily: fonts.editorial, fontSize: 19, lineHeight: 29, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 4 },
  recommended: { color: 'rgba(255,250,240,0.9)', fontFamily: fonts.editorial, fontSize: 16, fontWeight: '700', lineHeight: 24, marginTop: 5, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 4 },
  strongShadow: { textShadowColor: '#000', textShadowOffset: { height: 2, width: 0 }, textShadowRadius: 6 },
});
