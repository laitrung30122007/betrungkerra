export const DAYS_PER_YEAR = 365;

export const SEASONS = {
  spring: {
    id: 'spring',
    label: 'Xuân',
    icon: '🌱',
    regrowMult: 1.35,
    hungerMult: 0.95,
    tint: 'rgba(116, 224, 130, 0.05)',
  },
  summer: {
    id: 'summer',
    label: 'Hạ',
    icon: '☀',
    regrowMult: 1.1,
    hungerMult: 1.0,
    tint: 'rgba(255, 214, 102, 0.06)',
  },
  autumn: {
    id: 'autumn',
    label: 'Thu',
    icon: '🍂',
    regrowMult: 0.7,
    hungerMult: 1.05,
    tint: 'rgba(230, 146, 72, 0.11)',
  },
  winter: {
    id: 'winter',
    label: 'Đông',
    icon: '❄',
    regrowMult: 0.18,
    hungerMult: 1.22,
    tint: 'rgba(155, 205, 245, 0.20)',
  },
};

export const WEATHERS = {
  clear: {
    id: 'clear',
    label: 'Nắng đẹp',
    icon: '☀',
    regrowMult: 1.0,
    speedMult: 1.0,
  },
  rain: {
    id: 'rain',
    label: 'Mưa rào',
    icon: '🌧',
    regrowMult: 1.45,
    speedMult: 0.92,
  },
  storm: {
    id: 'storm',
    label: 'Bão gió',
    icon: '⛈',
    regrowMult: 1.15,
    speedMult: 0.82,
  },
  snow: {
    id: 'snow',
    label: 'Tuyết rơi',
    icon: '🌨',
    regrowMult: 0.08,
    speedMult: 0.84,
  },
  fog: {
    id: 'fog',
    label: 'Sương mù',
    icon: '🌫',
    regrowMult: 0.95,
    speedMult: 0.94,
  },
};

const WEATHER_WEIGHTS = {
  spring: [['clear', 0.45], ['rain', 0.35], ['fog', 0.15], ['storm', 0.05]],
  summer: [['clear', 0.65], ['rain', 0.2], ['storm', 0.1], ['fog', 0.05]],
  autumn: [['clear', 0.4], ['fog', 0.25], ['rain', 0.25], ['storm', 0.1]],
  winter: [['snow', 0.45], ['clear', 0.25], ['fog', 0.2], ['storm', 0.1]],
};

export function getSeasonForDay(day) {
  const d = Math.max(1, Math.min(DAYS_PER_YEAR, Number(day) || 1));
  if (d <= 91) return 'spring';
  if (d <= 182) return 'summer';
  if (d <= 273) return 'autumn';
  return 'winter';
}

export function getSeasonInfo(season) {
  return SEASONS[season] || SEASONS.spring;
}

export function getWeatherInfo(weather) {
  return WEATHERS[weather] || WEATHERS.clear;
}

export function pickWeatherForSeason(season, rng) {
  const table = WEATHER_WEIGHTS[season] || WEATHER_WEIGHTS.spring;
  let roll = rng();
  for (const [id, weight] of table) {
    roll -= weight;
    if (roll <= 0) return id;
  }
  return table[0][0];
}

export function getClimateModifiers(season, weather) {
  const s = getSeasonInfo(season);
  const w = getWeatherInfo(weather);
  return {
    regrowMult: s.regrowMult * w.regrowMult,
    hungerMult: s.hungerMult,
    speedMult: w.speedMult,
  };
}
