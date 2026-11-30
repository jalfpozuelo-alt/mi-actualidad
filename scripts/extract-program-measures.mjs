import fs from 'node:fs/promises';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) throw new Error('Uso: node scripts/extract-program-measures.mjs <origen> <destino>');

const raw = await fs.readFile(inputPath, 'utf8');
const markers = [...raw.matchAll(/^MEDIDA (\d{3}) \| Página (\d+)\s*$/gm)];
if (markers.length !== 249) throw new Error(`Se esperaban 249 medidas y se encontraron ${markers.length}.`);

const normalise = value => value.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim();
const contextAt = index => {
  const prefix = raw.slice(0, index);
  const blocks = [...prefix.matchAll(/^BLOQUE (\d+) — (.+)$/gm)];
  const sections = [...prefix.matchAll(/^APARTADO ([\d.]+) — (.+)$/gm)];
  const block = blocks.at(-1);
  const section = sections.at(-1);
  return {
    block: block ? {number: Number(block[1]), title: normalise(block[2])} : {number: 1, title: 'REPARAR EL ESTADO'},
    section: section ? {number: section[1], title: normalise(section[2])} : null,
  };
};
const titleFrom = text => {
  const heading = text.match(/^([A-ZÁÉÍÓÚÜÑ0-9¿¡,.;:()'’“”«»—\-\s]{12,}?)\.\s/);
  return heading ? normalise(heading[1]) : normalise(text.split(/(?<=[.!?])\s/)[0]);
};

const measures = markers.map((marker, position) => {
  const start = marker.index + marker[0].length;
  const end = markers[position + 1]?.index ?? raw.length;
  const text = normalise(raw.slice(start, end).replace(/^(?:BLOQUE|APARTADO)\b[\s\S]*$/gm, '').trim());
  const reserved = /permanezca atento a la campaña para conocer esta nueva medida/i.test(text);
  const context = contextAt(marker.index);
  return {
    id: `pp-${marker[1]}`,
    number: Number(marker[1]),
    page: Number(marker[2]),
    block: context.block,
    section: context.section,
    title: reserved ? 'Medida reservada para la campaña' : marker[1] === '001' ? 'REPARAR EL ESTADO' : titleFrom(text),
    text,
    reserved,
    status: 'pendiente',
  };
});

const numbers = measures.map(measure => measure.number);
if (new Set(numbers).size !== 249 || numbers.some((number, index) => number !== index + 1)) throw new Error('La numeración no es consecutiva o contiene duplicados.');

const reservedCount = measures.filter(measure => measure.reserved).length;
const payload = {
  schemaVersion: 2,
  party: 'Partido Popular',
  program: 'Programa electoral PP 2026 — Reconstrucción Nacional',
  source: {
    document: 'PROGRAMA-ELECTORAL-PP-2026-RECONSTRUCCION-NACIONAL.pdf',
    pages: '12–57',
    sourceUrl: 'https://www.pp.es/wp-content/uploads/2026/11/PROGRAMA-ELECTORAL-PP-2026-RECONSTRUCCION-NACIONAL.pdf',
  },
  statusVocabulary: ['pendiente', 'cumplida', 'incumplida'],
  importChecks: {
    measureCount: measures.length,
    consecutiveNumbers: true,
    duplicateNumbers: false,
    reservedEntriesFound: reservedCount,
    note: 'El encabezado del texto fuente declara 7 medidas reservadas; el contenido contiene 8 entradas con el aviso de campaña.',
  },
  measures,
};

await fs.mkdir(new URL('../public/data/', import.meta.url), {recursive: true});
await fs.writeFile(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(JSON.stringify({measures: measures.length, reserved: reservedCount, outputPath}));
