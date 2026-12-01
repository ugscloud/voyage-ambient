export const CURRENT_LED_COUNT = 5;
export const LED_ZONES = ['front', 'rear', 'trunk'];
export const LED_TYPES = ['strip', 'spot', 'area'];

// Áreas lógicas disponíveis. O número LED 1..5 continua sendo o índice físico
// na cadeia WS2812B; esta lista define apenas onde cada pixel está instalado.
export const LED_AREAS = [
  { id: 'unassigned', label: 'Ainda não mapeado', shortLabel: 'SEM MAPA', group: 'front' },
  { id: 'driver-seat', label: 'Lado esquerdo • motorista', shortLabel: 'MOTORISTA', group: 'front' },
  { id: 'passenger-seat', label: 'Lado direito • passageiro', shortLabel: 'PASSAGEIRO', group: 'front' },
  { id: 'dashboard', label: 'Centro dianteiro • painel', shortLabel: 'PAINEL', group: 'front' },
  { id: 'center-console', label: 'Console central', shortLabel: 'CONSOLE', group: 'front' },
  { id: 'driver-footwell', label: 'Pés do motorista', shortLabel: 'PÉS MOTORISTA', group: 'front' },
  { id: 'passenger-footwell', label: 'Pés do passageiro', shortLabel: 'PÉS PASSAGEIRO', group: 'front' },
  { id: 'front-footwell', label: 'Pés dianteiros • área conjunta', shortLabel: 'PÉS FRENTE', group: 'front' },
  { id: 'front-doors', label: 'Portas dianteiras', shortLabel: 'PORTAS FRENTE', group: 'front' },
  { id: 'rear-left-seat', label: 'Banco traseiro esquerdo', shortLabel: 'TRASEIRO ESQ.', group: 'rear' },
  { id: 'rear-right-seat', label: 'Banco traseiro direito', shortLabel: 'TRASEIRO DIR.', group: 'rear' },
  { id: 'rear-left-footwell', label: 'Pés traseiros esquerdo', shortLabel: 'PÉS TRAS. ESQ.', group: 'rear' },
  { id: 'rear-right-footwell', label: 'Pés traseiros direito', shortLabel: 'PÉS TRAS. DIR.', group: 'rear' },
  { id: 'rear-footwell', label: 'Pés traseiros • área conjunta', shortLabel: 'PÉS TRASEIRA', group: 'rear' },
  { id: 'rear-doors', label: 'Portas traseiras', shortLabel: 'PORTAS TRAS.', group: 'rear' },
  { id: 'trunk', label: 'Porta-malas', shortLabel: 'PORTA-MALAS', group: 'trunk' },
];

export const LED_AREA_LABELS = Object.fromEntries(LED_AREAS.map((area) => [area.id, area.label]));
export const getLedArea = (areaId) => LED_AREAS.find((area) => area.id === areaId) || LED_AREAS[0];
export const getLedAreaLabel = (areaId) => getLedArea(areaId).label;
export const getLedAreaShortLabel = (areaId) => getLedArea(areaId).shortLabel;

// Posições sugeridas no mapa técnico. São referências visuais, não sensores físicos.
// O proprietário pode arrastar qualquer ponto depois de selecionar a área.
export const LED_AREA_POSITIONS = {
  unassigned: { x: 50, y: 50 },
  'driver-seat': { x: 28, y: 32 },
  'passenger-seat': { x: 72, y: 32 },
  dashboard: { x: 50, y: 22 },
  'center-console': { x: 50, y: 52 },
  'driver-footwell': { x: 29, y: 44 },
  'passenger-footwell': { x: 71, y: 44 },
  'front-footwell': { x: 50, y: 45 },
  'front-doors': { x: 14, y: 35 },
  'rear-left-seat': { x: 30, y: 68 },
  'rear-right-seat': { x: 70, y: 68 },
  'rear-left-footwell': { x: 30, y: 82 },
  'rear-right-footwell': { x: 70, y: 82 },
  'rear-footwell': { x: 50, y: 83 },
  'rear-doors': { x: 14, y: 72 },
  trunk: { x: 50, y: 94 },
};

export const getLedAreaPosition = (areaId) => LED_AREA_POSITIONS[areaId] || LED_AREA_POSITIONS['center-console'];

// Posição aproximada dos pontos na fotografia de cabine (prévia Ambiente).
// É independente do diagrama técnico e não substitui a posição física do pixel.
export const LED_SCENE_PREVIEW_POSITIONS = {
  'driver-seat': { x: 27, y: 57 },
  'passenger-seat': { x: 73, y: 57 },
  dashboard: { x: 50, y: 38 },
  'center-console': { x: 50, y: 65 },
  'driver-footwell': { x: 28, y: 82 },
  'passenger-footwell': { x: 72, y: 82 },
  'front-footwell': { x: 50, y: 82 },
  'front-doors': { x: 11, y: 58 },
  'rear-left-seat': { x: 34, y: 73 },
  'rear-right-seat': { x: 66, y: 73 },
  'rear-left-footwell': { x: 34, y: 88 },
  'rear-right-footwell': { x: 66, y: 88 },
  'rear-footwell': { x: 50, y: 88 },
  'rear-doors': { x: 9, y: 76 },
  trunk: { x: 50, y: 94 },
};

export const getLedScenePreviewPosition = (areaId) => LED_SCENE_PREVIEW_POSITIONS[areaId] || LED_SCENE_PREVIEW_POSITIONS['center-console'];

const DEFAULTS = [
  { name: 'LED não mapeado', area: 'unassigned', zone: 'front', x: 35, y: 38, type: 'spot', length: 16, thickness: 7, color: '#8B5CFF', opacity: 100 },
  { name: 'LED não mapeado', area: 'unassigned', zone: 'front', x: 42, y: 44, type: 'spot', length: 16, thickness: 7, color: '#8B5CFF', opacity: 100 },
  { name: 'LED não mapeado', area: 'unassigned', zone: 'front', x: 50, y: 50, type: 'spot', length: 16, thickness: 7, color: '#8B5CFF', opacity: 100 },
  { name: 'LED não mapeado', area: 'unassigned', zone: 'front', x: 58, y: 56, type: 'spot', length: 16, thickness: 7, color: '#8B5CFF', opacity: 100 },
  { name: 'LED não mapeado', area: 'unassigned', zone: 'front', x: 65, y: 62, type: 'spot', length: 16, thickness: 7, color: '#8B5CFF', opacity: 100 },
];

const clamp = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

function inferArea(entry, index) {
  if (entry?.area === 'unassigned') return 'unassigned';
  if (LED_AREAS.some((area) => area.id === entry?.area)) {
    const legacyDefaults = [
      ['Lado do motorista', 'driver-seat', 27, 34],
      ['Lado do passageiro', 'passenger-seat', 73, 34],
      ['Console central', 'center-console', 50, 53],
      ['Pés traseiros esquerdo', 'rear-left-footwell', 34, 73],
      ['Porta-malas', 'trunk', 50, 91],
    ];
    const legacy = legacyDefaults[index];
    const wasNeverConfigured = legacy && entry?.name === legacy[0] && entry?.area === legacy[1] && Number(entry?.x) === legacy[2] && Number(entry?.y) === legacy[3];
    return wasNeverConfigured ? 'unassigned' : entry.area;
  }
  if (entry?.zone === 'trunk') return 'trunk';
  if (entry?.zone === 'rear') return index === 2 ? 'rear-left-seat' : 'rear-right-seat';
  if (entry?.zone === 'front') return index === 0 ? 'driver-seat' : index === 1 ? 'passenger-seat' : 'center-console';
  return 'unassigned';
}

export function createDefaultLedMap() {
  return DEFAULTS.map((item, index) => ({ id: `led-${index + 1}`, index: index + 1, ...item }));
}

export function normalizeLedEntry(entry, index) {
  const fallback = DEFAULTS[index] || DEFAULTS[0];
  const area = inferArea(entry, index);
  const areaInfo = getLedArea(area);
  const color = typeof entry?.color === 'string' && /^#[0-9a-f]{6}$/i.test(entry.color) ? entry.color.toLowerCase() : fallback.color;
  return {
    id: `led-${index + 1}`,
    index: index + 1,
    name: area === 'unassigned' && (!entry?.name || ['Lado do motorista', 'Lado do passageiro', 'Console central', 'Pés traseiros esquerdo', 'Porta-malas'].includes(entry.name)) ? 'LED não mapeado' : String(entry?.name || areaInfo.label || fallback.name).trim().slice(0, 32) || areaInfo.label,
    area,
    areaLabel: areaInfo.label,
    shortLabel: areaInfo.shortLabel,
    zone: areaInfo.group,
    x: Math.round(clamp(entry?.x, 3, 97, fallback.x)),
    y: Math.round(clamp(entry?.y, 4, 96, fallback.y)),
    type: LED_TYPES.includes(entry?.type) ? entry.type : fallback.type,
    length: Math.round(clamp(entry?.length, 6, 70, fallback.length)),
    thickness: Math.round(clamp(entry?.thickness, 2, 24, fallback.thickness)),
    color,
    opacity: Math.round(clamp(entry?.opacity, 10, 100, fallback.opacity)),
  };
}

export function normalizeLedMap(entries) {
  const source = Array.isArray(entries) ? entries : [];
  return createDefaultLedMap().map((fallback, index) => normalizeLedEntry(source[index] || fallback, index));
}

export function makeLedTestCommand(index) {
  const led = Number(index);
  if (!Number.isInteger(led) || led < 1 || led > CURRENT_LED_COUNT) throw new RangeError(`LED deve estar entre 1 e ${CURRENT_LED_COUNT}.`);
  return `LED_TEST=${led}`;
}

export function makeLedColorCommand(index, color) {
  const led = Number(index);
  if (!Number.isInteger(led) || led < 1 || led > CURRENT_LED_COUNT) throw new RangeError(`LED deve estar entre 1 e ${CURRENT_LED_COUNT}.`);
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new TypeError('Cor LED inválida.');
  const value = color.slice(1);
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `LC=${led},${r},${g},${b}`;
}

const FEATURE_CODES = {
  LT: 'LED_TEST', T: 'LED_TEST', LED_TEST: 'LED_TEST', LEDTEST: 'LED_TEST',
  LC: 'LED_COLOR', C: 'LED_COLOR', LED_COLOR: 'LED_COLOR', LEDCOLOR: 'LED_COLOR',
  FX: 'EFFECTS', F: 'EFFECTS', EFFECTS: 'EFFECTS',
  CFG: 'PERSISTENCE', P: 'PERSISTENCE', PERSISTENCE: 'PERSISTENCE', NVS: 'PERSISTENCE',
  SC: 'LED_SCAN', S: 'LED_SCAN', LED_SCAN: 'LED_SCAN', SCANNER: 'LED_SCAN',
};

function decodeFeatureCodes(codes) {
  return [...new Set(codes.flatMap((code) => {
    const normalized = String(code || '').trim().toUpperCase();
    return FEATURE_CODES[normalized] ? [FEATURE_CODES[normalized]] : [];
  }))];
}

export function parseFirmwareInfo(message) {
  if (typeof message !== 'string') return null;
  const normalized = message.trim();
  if (/^INFO=/i.test(normalized)) {
    const [version = 'Desconhecido', count = '0', ...codes] = normalized.slice(normalized.indexOf('=') + 1).split(',');
    return { version: version.trim(), ledCount: clamp(count, 0, 64, 0), features: decodeFeatureCodes(codes) };
  }
  if (/^INFO;/i.test(normalized)) {
    const fields = Object.fromEntries(normalized.split(';').slice(1).map((part) => {
      const [key, ...value] = part.split('=');
      return [String(key || '').trim().toUpperCase(), value.join('=').trim()];
    }));
    return {
      version: fields.FW || 'Desconhecido',
      ledCount: clamp(fields.LED_COUNT, 0, 64, 0),
      features: decodeFeatureCodes((fields.CAPS || '').split(',')),
    };
  }
  return null;
}

export function makeLedScanCommand(action) {
  const normalized = String(action || '').toUpperCase();
  if (!['START', 'NEXT', 'STOP'].includes(normalized)) throw new TypeError('Ação do scanner inválida.');
  return `SCAN=${normalized}`;
}
