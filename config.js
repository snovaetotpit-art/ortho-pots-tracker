// Замените URL ниже на URL вашего развёрнутого Google Apps Script Web App (.../exec)
export const DEFAULT_GAS_API_URL = 'https://script.google.com/macros/s/AKfycbwyh6BU2vtwiKHv6_7HuJcVLApanBiWhxUv2mMS85TxXlfVJNMOhgW46qmqHKdkEAYFNg/exec';

export function getGasApiUrl() {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('api');
  if (fromQuery && /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(fromQuery)) {
    return fromQuery;
  }
  return DEFAULT_GAS_API_URL;
}

export const PHASES = [
  { id: 'supine_5m', label: 'Лёжа 5м', posture: 'lying', timerSec: 300, hint: 'Спокойно лежите 5 минут до замера' },
  { id: 'stand_1m', label: 'Стоя 1м', posture: 'standing', timerSec: 60, hint: 'Встаньте и замерьте на 1-й минуте' },
  { id: 'stand_3m', label: 'Стоя 3м', posture: 'standing', timerSec: 120, hint: 'Продолжайте стоять до 3-й минуты' },
  { id: 'stand_5m', label: 'Стоя 5м', posture: 'standing', timerSec: 120, hint: 'Продолжайте стоять до 5-й минуты' },
  { id: 'stand_10m', label: 'Стоя 10м', posture: 'standing', timerSec: 300, hint: 'Опционально: замер на 10-й минуте' },
  { id: 'post_rest', label: 'Покой', posture: 'lying', timerSec: 180, hint: 'Возврат лёжа/сидя через 3–5 минут' },
];

export const POSTURES = [
  { id: 'lying', label: 'Лёжа' },
  { id: 'sitting', label: 'Сидя' },
  { id: 'standing', label: 'Стоя' },
];

export const SYMPTOMS_LIST = [
  'заложенность_ушей',
  'слабость_в_голове',
  'головокружение',
  'туннельное_зрение',
  'потливость_рук_ног',
  'холодные_стопы_кисти',
  'тремор',
  'онемение_парестезии',
  'тяжесть_в_затылке_висках',
  'сдавленность_под_ключицами',
  'учащенное_светлое_мочеиспускание',
  'астения_вязкость',
  'желание_пошевелиться_urge',
  'нет',
];

export const CONTEXT_LIST = [
  'утро_натощак',
  'после_еды',
  'после_прогулки',
  'после_поездки_скутер',
  'после_тренировки',
  'жара_духота',
  'стресс',
  'недосып',
  'полный_мочевой_пузырь',
  'покой',
];

export const TRIGGERS_24H_LIST = ['алкоголь', 'кофеин', 'никотин', 'MSG', 'нет'];

export const CLASSIFICATION_LABELS = {
  hyperadrenergic_pots_pattern: 'Гиперадренергический POTS-паттерн',
  pots_pattern_classic: 'Классический POTS-паттерн (ΔЧСС ≥ +30)',
  orthostatic_hypotension: 'Ортостатическая гипотензия (OH)',
  orthostatic_hypertension_only: 'Ортостатическая гипертензия (ΔСАД ≥ +10)',
  normal_orthostatic_response: 'Нормальная ортостатическая реакция',
  incomplete: 'Неполная проба',
};
