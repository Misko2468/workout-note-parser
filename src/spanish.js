/**
 * Notes written in Spanish: "sentadilla 3 series de 5 con 100 kilos", "press de banca 4x8 70kg",
 * "plancha 3x45 segundos", "fondos tres series de doce". This turns the Spanish lift names and
 * gym words into the English ones the reader knows, before the note is read. Lift names come out
 * in English ("Back Squat"), so a Spanish and an English note of the same workout match.
 *
 * Only notes with a Spanish gym word in them are changed, so English notes are never touched.
 */

// Longest first, so "peso muerto rumano" wins over "peso muerto".
const NAMES = [
  ['peso muerto rumano', 'romanian deadlift'], ['peso muerto sumo', 'sumo deadlift'], ['peso muerto', 'deadlift'],
  ['sentadillas? frontal(?:es)?', 'front squat'], ['sentadillas? bulgaras?', 'bulgarian split squat'],
  ['sentadillas? goblet', 'goblet squat'], ['sentadillas?', 'squat'],
  ['press de banca inclinado', 'incline bench'], ['press inclinado', 'incline bench'],
  ['press de banca', 'bench press'], ['press banca', 'bench press'], ['press en banca', 'bench press'], ['banca', 'bench press'],
  ['press militar', 'overhead press'], ['press de hombros?', 'shoulder press'], ['press frances', 'skull crusher'],
  ['dominadas lastradas', 'weighted pull ups'], ['dominadas con peso', 'weighted pull ups'], ['dominadas', 'pull ups'],
  ['fondos lastrados', 'weighted dips'], ['fondos', 'dips'],
  ['remo con barra', 'barbell row'], ['remo con mancuernas?', 'db row'], ['remo sentado', 'seated row'], ['remo', 'row'],
  ['jalon al pecho', 'lat pulldown'], ['jalon', 'lat pulldown'],
  ['zancadas', 'lunges'], ['estocadas', 'lunges'], ['plancha', 'plank'], ['flexiones', 'push ups'],
  ['curl de biceps', 'curl'], ['curl martillo', 'hammer curl'], ['curl femoral', 'leg curl'],
  ['prensa de piernas', 'leg press'], ['prensa', 'leg press'],
  ['extensiones de cuadriceps', 'leg extension'], ['extension de cuadriceps', 'leg extension'],
  ['elevaciones laterales', 'lateral raise'], ['elevaciones de (?:gemelos|talones)', 'calf raise'], ['gemelos', 'calf raise'],
  ['encogimientos', 'shrugs'], ['paseo del granjero', 'farmers walk'], ['caminata del granjero', 'farmers walk'],
  ['colgarse', 'dead hang'], ['colgado', 'dead hang'], ['empuje de cadera', 'hip thrust'],
  ['cargada de potencia', 'power clean'], ['arrancada', 'snatch'], ['volteo de llanta', 'tire flip'],
];

const NUMBERS = {
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18,
  diecinueve: 19, veinte: 20, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100,
};

const CUES = /\b(?:series de|repeticiones|segundos|minutos|metros|cada|kilos? por|por (?:lado|mano|pierna|brazo))\b/;
const NAME_CUE = new RegExp(`\\b(?:${NAMES.map(([es]) => es).join('|')})\\b`);

/** Accents off, lower case: "Jalón" -> "jalon". */
const bare = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function spanishWords(text) {
  const plain = bare(text);
  const low = plain.toLowerCase();
  if (!CUES.test(low) && !NAME_CUE.test(low)) return text;
  let t = plain;
  for (const [es, en] of NAMES) t = t.replace(new RegExp(`\\b${es}\\b`, 'gi'), en);
  // "treinta y cinco" -> 35, then single number words.
  t = t.replace(/\b(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)\s+y\s+(uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/gi,
    (all, a, b) => String(NUMBERS[a.toLowerCase()] + NUMBERS[b.toLowerCase()]));
  t = t.replace(/\b(uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veinticinco|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento)\b/gi,
    (w) => String(NUMBERS[w.toLowerCase()]));
  return t
    // "3 series de 5" -> "3x5"
    .replace(/(\d+)\s*series?\s+de\s+(\d+)(?:\s*(?:repeticiones|reps?))?/gi, '$1x$2')
    .replace(/\bseries?\b/gi, 'sets')
    .replace(/\brepeticion(?:es)?\b/gi, 'reps')
    // "con 100 kilos" -> "@ 100 kilos"
    .replace(/\bcon\s+(?=\d)/gi, '@ ')
    .replace(/(\d)\s*segundos?\b/gi, '$1 sec')
    .replace(/(\d)\s*minutos?\b/gi, '$1 min')
    .replace(/(\d)\s*metros?\b/gi, '$1m')
    .replace(/\b(?:cada|por)\s+(?:lado|pierna|brazo|mano)\b/gi, 'each side');
}
