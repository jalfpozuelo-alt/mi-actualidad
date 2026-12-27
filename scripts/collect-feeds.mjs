import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import Parser from 'rss-parser';

const catalog = JSON.parse(await fs.readFile('config/sources.json', 'utf8'));
const extra = JSON.parse(await fs.readFile('config/sources-extra.json', 'utf8'));
catalog.sources.push(...extra.sources);
const editorial = JSON.parse(await fs.readFile('config/editorial.json', 'utf8'));
const parseSelection = name => { try { const value = JSON.parse(process.env[name] || ''); return Array.isArray(value) && value.length ? new Set(value) : null; } catch { return null; } };
const selectedCountries = parseSelection('NEWS_COUNTRIES');
const selectedTopics = parseSelection('NEWS_TOPICS');
const selectedProfiles = parseSelection('NEWS_PROFILES');
const parser = new Parser();
const stories = [];
const deadline = Date.now() + 150_000;
const translationRequestTimeout = 2_500;
const translationTitleTimeout = 8_000;
const withTimeout = (promise, ms, label) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timeout`)), ms))]);
const fetchFeedText = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
  if (!response.ok) throw new Error(`RSS HTTP ${response.status}`);
  return response.text();
};
const spanishSources = new Set(catalog.sources.filter(source => source.language === 'es').map(source => source.id));
const normalizeCountry = (country, countryCode) => countryCode === 'JP' || country === 'JapÃ³n' || country === 'JapÃƒÂ³n' ? 'Japón' : country;
const translationEmail = process.env.MYMEMORY_EMAIL || '';
const googleTranslateKey = process.env.ENABLE_GOOGLE_TRANSLATION === 'true' ? (process.env.GOOGLE_TRANSLATE_API_KEY || '') : '';
const cachePath = 'generated/translation-cache.json';
const cacheAge = 3 * 24 * 60 * 60 * 1000;

const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const countryTerms = {
  ES: ['espana', 'espanol', 'espanola', 'madrid', 'barcelona', 'valencia', 'sevilla', 'gobierno espanol', 'elecciones generales'],
  US: ['estados unidos', 'eeuu', 'ee. uu.', 'usa', 'americano', 'estadounidense', 'washington', 'nueva york', 'new york', 'los angeles', 'california', 'texas', 'congreso estadounidense', 'casa blanca', 'white house', 'biden', 'trump'],
  GB: ['reino unido', 'gran bretana', 'britanico', 'britanica', 'londres', 'london', 'escocia', 'gales', 'irlanda del norte', 'westminster', 'downing street', 'starmer'],
  FR: ['francia', 'frances', 'francesa', 'paris', 'marsella', 'lyon', 'assemblee nationale', 'eliseo', 'macron'],
  DE: ['alemania', 'aleman', 'alemana', 'berlin', 'munich', 'baviera', 'bundestag', 'cancilleria', 'merz', 'scholz'],
  AR: ['argentina', 'argentino', 'argentina', 'buenos aires', 'cordoba', 'milei'],
  BR: ['brasil', 'brasileno', 'brasilena', 'brasilia', 'sao paulo', 'rio de janeiro', 'congreso nacional', 'lula'],
  CN: ['china', 'chino', 'china', 'pekin', 'beijing', 'shanghai', 'hong kong', 'partido comunista chino', 'xi jinping'],
  RU: ['rusia', 'ruso', 'rusa', 'moscu', 'moscow', 'san petersburgo', 'kremlin', 'putin'],
  JP: ['japon', 'japones', 'japonesa', 'tokio', 'tokyo', 'osaka', 'nhk', 'dieta japonesa'],
  IN: ['india', 'indio', 'india', 'nueva delhi', 'new delhi', 'mumbai', 'modi'],
  MX: ['mexico', 'mexicano', 'mexicana', 'ciudad de mexico', 'mexico city', 'guadalajara', 'sheinbaum'],
  TR: ['turquia', 'turco', 'turca', 'ankara', 'estambul', 'istanbul', 'erdogan'],
  ZA: ['sudafrica', 'sudafricano', 'sudafricana', 'johannesburgo', 'cape town', 'pretoria'],
  NG: ['nigeria', 'nigeriano', 'nigeriana', 'abuya', 'lagos', 'tinubu'],
  UA: ['ucrania', 'ucraniano', 'ucraniana', 'kiev', 'kyiv', 'zelenski'],
  IL: ['israel', 'jerusalen', 'tel aviv', 'tel aviv', 'netanyahu'],
  LB: ['libano', 'beirut', 'hezbola', 'hezbollah'],
  PS: ['palestina', 'gaza', 'cisjordania', 'ramala', 'hamas'],
  EU: ['union europea', 'bruselas', 'comision europea', 'parlamento europeo']
};
const countryMentioned = (title, code) => {
  const text = normalize(title);
  return (countryTerms[code] || []).some(term => text.includes(normalize(term)));
};
const countryAnchors = {
  US: ['washington', 'nueva york', 'new york', 'los angeles', 'california', 'texas', 'congreso estadounidense', 'casa blanca', 'white house', 'americano', 'estadounidense', 'biden', 'trump'],
  GB: ['londres', 'london', 'escocia', 'gales', 'irlanda del norte', 'westminster', 'downing street', 'britanico', 'britanica', 'starmer'],
  FR: ['paris', 'marsella', 'lyon', 'assemblee nationale', 'eliseo', 'frances', 'francesa', 'macron'],
  DE: ['berlin', 'munich', 'baviera', 'bundestag', 'cancilleria', 'aleman', 'alemana', 'merz', 'scholz'],
  AR: ['buenos aires', 'cordoba', 'milei'], BR: ['brasilia', 'sao paulo', 'rio de janeiro', 'lula'],
  CN: ['pekin', 'beijing', 'shanghai', 'hong kong', 'xi jinping'], RU: ['moscu', 'moscow', 'kremlin', 'putin'],
  JP: ['tokio', 'tokyo', 'osaka', 'nhk', 'dieta japonesa'], IN: ['nueva delhi', 'new delhi', 'mumbai', 'modi'],
  MX: ['ciudad de mexico', 'mexico city', 'guadalajara', 'sheinbaum'], TR: ['ankara', 'estambul', 'istanbul', 'erdogan'],
  ZA: ['johannesburgo', 'cape town', 'pretoria'], NG: ['abuya', 'lagos', 'tinubu'], UA: ['kiev', 'kyiv', 'zelenski']
};
const countryAnchorMentioned = (title, code) => (countryAnchors[code] || []).some(term => normalize(title).includes(normalize(term)));
const hasForeignCountryMention = (title, sourceCode) => Object.entries(countryTerms)
  .some(([code, terms]) => code !== sourceCode && code !== 'ES' && terms.some(term => normalize(title).includes(normalize(term))));
const isRelevantToSourceOrSpain = (title, sourceCode) => {
  if (countryMentioned(title, 'ES')) return true;
  // For foreign blocks, require an explicit local reference. This prevents a
  // French, British or German source from becoming a general foreign-news
  // feed when its headline is solely about Israel, Gaza or another country.
  if (sourceCode && sourceCode !== 'ES' && sourceCode !== 'UN') {
    if (!countryMentioned(title, sourceCode)) return false;
    // A bare mention of the source country is not enough when the headline
    // clearly names another country as the subject.
    return countryAnchorMentioned(title, sourceCode);
  }
  return !hasForeignCountryMention(title, sourceCode);
};
const containsCjk = value => Array.from(value).some(char => {
  const code = char.codePointAt(0) || 0;
  return (code >= 0x3400 && code <= 0x9fff) || (code >= 0x3040 && code <= 0x30ff);
});
const words = value => normalize(value).match(/[a-z]+/g) || [];
const foreignWords = {
  fr: new Set(['le', 'la', 'les', 'des', 'une', 'est', 'pour', 'dans', 'avec', 'que', 'sur', 'au', 'aux', 'du', 'il', 'fait', 'chez', 'francais', 'cinq', 'chauffes', 'proposent', 'mesures', 'lutter', 'contre', 'precarite', 'energetique']),
  de: new Set(['der', 'die', 'das', 'und', 'ist', 'fur', 'mit', 'von', 'den', 'dem', 'nicht', 'ein', 'eine', 'zu', 'auf', 'werden', 'wird', 'nach', 'uber', 'als']),
  en: new Set(['the', 'and', 'is', 'for', 'with', 'from', 'this', 'that', 'in'])
};
const looksUntranslated = (value, language) => {
  if (containsCjk(value)) return language === 'zh' || language === 'ja';
  const sourceWords = foreignWords[language];
  return Boolean(sourceWords && words(value).filter(word => sourceWords.has(word)).length >= 2);
};
const containsForeignTitle = value => Object.values(foreignWords).some(set => words(value).filter(word => set.has(word)).length >= 2);
const decodeHtml = value => value.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));

async function readCache() {
  try {
    const parsed = JSON.parse(await fs.readFile(cachePath, 'utf8'));
    if (parsed?.createdAt && parsed?.entries && Date.now() - Date.parse(parsed.createdAt) < cacheAge) return new Map(Object.entries(parsed.entries));
  } catch {}
  return new Map();
}
const translationCache = await readCache();
// Presupuesto amplio y controlado: el límite anterior de 40 dejaba fuera países enteros.
const maxTranslationCalls = Number(process.env.MAX_TRANSLATION_CALLS || 120);
let translationCalls = 0;
const translationStats = { googleAttempts: 0, googleSuccess: 0, googleErrors: 0, googleHttpErrors: 0, googleInvalidResponses: 0, myMemoryAttempts: 0, myMemorySuccess: 0, myMemoryErrors: 0, myMemoryHttpErrors: 0, myMemoryInvalidResponses: 0, nhkAttempts: 0, nhkSuccess: 0, nhkErrors: 0, skippedNoProvider: 0, fallbackOriginal: 0, nhkRss: null, diagnostics: [] };

async function translateTitle(title) {
  const sourceLanguage = this.language || 'en';
  if (spanishSources.has(this.id)) return title;
  const cached = translationCache.get(title);
  if (cached && !containsCjk(cached) && !looksUntranslated(cached, sourceLanguage)) return cached;
  if (cached) translationCache.delete(title);
  if (translationCalls >= maxTranslationCalls || Date.now() > deadline) return null;
  translationCalls++;
  const accept = translated => translated && !containsCjk(translated) && translated.toLowerCase() !== title.toLowerCase() && !looksUntranslated(translated, sourceLanguage);
  if (googleTranslateKey) {
    translationStats.googleAttempts++;
    try {
      const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(googleTranslateKey)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: title, source: sourceLanguage, target: 'es', format: 'text' }), signal: AbortSignal.timeout(translationRequestTimeout) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        translationStats.googleHttpErrors++;
        if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'google', kind: 'http', status: response.status, message: payload?.error?.message || 'respuesta HTTP no válida' });
      } else {
        const translated = payload?.data?.translations?.[0]?.translatedText?.trim();
        if (accept(translated)) { translationStats.googleSuccess++; translationCache.set(title, translated); return translated; }
        translationStats.googleInvalidResponses++;
        if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'google', kind: 'invalid', status: response.status, message: translated ? 'traducción rechazada por validación' : 'respuesta sin traducción' });
      }
    } catch { translationStats.googleErrors++; }
  }
  if (this.id === 'nhk-world-japan' || this.id === 'japan-times') {
    if (this.id === 'nhk-world-japan') translationStats.nhkAttempts++;
    try {
      const sourceLanguage = this.id === 'nhk-world-japan' ? 'ja' : 'en';
      const response = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLanguage}&tl=es&dt=t&q=${encodeURIComponent(title)}`, { signal: AbortSignal.timeout(translationRequestTimeout) });
      const payload = await response.json();
      const translated = decodeHtml(String(payload?.[0]?.[0]?.[0] || '').trim());
      if (accept(translated)) { if (this.id === 'nhk-world-japan') translationStats.nhkSuccess++; translationCache.set(title, translated); return translated; }
      if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'nhk-google', kind: 'invalid', message: 'traducción NHK rechazada por validación' });
    } catch { if (this.id === 'nhk-world-japan') translationStats.nhkErrors++; }
    return null;
  }
  if (!translationEmail) { translationStats.skippedNoProvider++; return null; }
  translationStats.myMemoryAttempts++;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(title)}&langpair=${sourceLanguage}|es&de=${encodeURIComponent(translationEmail)}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        translationStats.myMemoryHttpErrors++;
        if (attempt === 1) { await new Promise(resolve => setTimeout(resolve, 300)); continue; }
        if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'mymemory', kind: 'http', status: response.status, message: payload?.responseDetails || 'respuesta HTTP no válida' });
        return null;
      }
      const translated = decodeHtml(String(payload?.responseData?.translatedText || '').trim());
      if (payload?.responseStatus && String(payload.responseStatus) !== '200') {
        translationStats.myMemoryInvalidResponses++;
        if (attempt === 1) { await new Promise(resolve => setTimeout(resolve, 300)); continue; }
        if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'mymemory', kind: 'invalid', status: response.status, message: payload?.responseDetails || 'servicio sin traducción válida' });
        return null;
      }
      if (!accept(translated)) {
        translationStats.myMemoryInvalidResponses++;
        if (attempt === 1) { await new Promise(resolve => setTimeout(resolve, 300)); continue; }
        if (translationStats.diagnostics.length < 10) translationStats.diagnostics.push({ provider: 'mymemory', kind: 'invalid', status: response.status, message: translated ? 'traducción rechazada por validación' : 'respuesta sin traducción' });
        return null;
      }
      translationStats.myMemorySuccess++;
      translationCache.set(title, translated);
      return translated;
    } catch (error) {
      translationStats.myMemoryErrors++;
      if (attempt === 1) { await new Promise(resolve => setTimeout(resolve, 300)); continue; }
    }
  }
  return null;
}

const imageUrl = item => item?.enclosure?.url || item?.['media:content']?.$?.url || item?.['media:thumbnail']?.$?.url || null;
const topicKey = value => normalize(value).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(word => word.length > 3 && !['para', 'desde', 'entre', 'sobre', 'tras', 'como', 'esta', 'este', 'unos', 'unas'].includes(word)).slice(0, 8).sort().join('|');
const sourceQuality = source => /consilium|boe|who|pubmed|white house|united nations/i.test(source.name) ? 10 : /reuters|associated press|bbc|france ?24|deutsche welle|elpais|new york times|guardian/i.test(source.name) ? 8 : 4;
const impactBoost = story => /Internacional|Política|Economía|Sociedad/.test(story.section) ? 8 : /Tecnología|Medicina/.test(story.section) ? 6 : 3;
const storyTopic = story => { const text = `${story.section} ${story.title}`.toLowerCase(); if (/tecnolog|\bia\b|inteligencia artificial|software|hardware/.test(text)) return 'Tecnología'; if (/ciencia|salud|medicina|investigación|espacio/.test(text)) return 'Ciencia'; if (/clima|medio ambiente|calentamiento|energía|emisiones/.test(text)) return 'Clima'; if (/ciudad|vivienda|urban|municip|metro|alcald/.test(text)) return 'Ciudades'; if (/econom|mercado|empleo|empresa|finanz|inflación/.test(text)) return 'Economía'; if (/polít|gobierno|elección|parlamento|presidente|partido|diplomac/.test(text)) return 'Política'; return 'Sociedad'; };
const technologyWords = /\b(ai|ia|inteligencia artificial|artificial intelligence|machine learning|aprendizaje automatico|software|hardware|iphone|android|google|apple|microsoft|nvidia|tesla|chip|chips|tecnologia|technology|ciberseguridad|cybersecurity|robot|robotica|videojuego|gaming|semiconductor|dron|drone|samsung|meta|openai|anthropic|chatgpt|cloud|nube|algoritmo|algorithm|modelo de lenguaje|language model|procesador|servidor|base de datos|brecha de seguridad|malware|ransomware)\b/i;
const isTechnologyTitle = title => technologyWords.test(title);
const genericLiveTitle = /^(?:here(?:'|’)s?\s+the\s+latest|here(?:'|’)s?\s+are\s+the\s+latest|latest\s+news|live\s+updates?|live\s+blog|breaking\s+news|aquí:?\s*las?\s+noticias\s+m[aá]s\s+recientes|noticias\s+m[aá]s\s+recientes|[uú]ltimas\s+noticias|seguimiento\s+en\s+directo|en\s+directo)$/i;

const eligibleSources = catalog.sources.filter(source => editorial.enabledSources.includes(source.id) && (!selectedCountries || selectedCountries.has(source.country)) && (!selectedProfiles || selectedProfiles.has(source.editorialProfile || 'generalist')));
const sourcesByCountry = new Map();
for (const source of eligibleSources) {
  const list = sourcesByCountry.get(source.country) || [];
  list.push(source);
  sourcesByCountry.set(source.country, list);
}
// Ronda por países: cada país tiene oportunidad antes de volver a los más abundantes.
const sourceQueue = [];
let hasSources = true;
while (hasSources) {
  hasSources = false;
  for (const list of sourcesByCountry.values()) {
    const source = list.shift();
    if (source) { sourceQueue.push(source); hasSources = true; }
  }
}
for (const source of sourceQueue) {
  if (Date.now() > deadline) break;
  try {
    const feed = await withTimeout(fetchFeedText(source.url).then(xml => parser.parseString(xml)), 12_000, source.name);
    if (source.id === 'nhk-world-japan') {
      const dates = (feed.items || []).map(item => item.isoDate || item.pubDate).filter(Boolean);
      translationStats.nhkRss = { response: true, titles: feed.items?.length || 0, dates };
      console.log(`NHK RSS: disponible; ${feed.items?.length || 0} titulares; fechas: ${dates.join(', ')}`);
    }
    const perSource = source.id === 'clarin-ar' ? 5 : editorial.maxItemsPerSource;
    for (const item of (feed.items || []).slice(0, perSource)) {
      const url = item.link || item.guid;
      const originalTitle = item.title?.trim();
      const publishedAt = item.isoDate || item.pubDate || null;
      const maxAgeDays = source.sections.includes('Tecnología') ? 2 : editorial.maxAgeDays;
      if (!url || !originalTitle || !publishedAt || genericLiveTitle.test(originalTitle.trim()) || Date.now() - new Date(publishedAt).getTime() > maxAgeDays * 86400000) continue;
      const translatedTitle = spanishSources.has(source.id) ? originalTitle : await withTimeout(translateTitle.call(source, originalTitle), translationTitleTimeout, `Traducción de ${source.name}`).catch(() => null);
      if (!translatedTitle && !spanishSources.has(source.id)) {
        translationStats.fallbackOriginal++;
        continue;
      }
      const title = translatedTitle || originalTitle;
      if (!title || containsCjk(title)) continue;
      // The country-matching rule is specific to International. Technology and
      // AI sources are intentionally global: a valid technology story may
      // concern any country, while Spain remains eligible everywhere.
      const isTechnologySource = source.sections.includes('Tecnología');
      if (!isTechnologySource && !isRelevantToSourceOrSpain(title, source.countryCode)) continue;
      const section = source.sections.includes('Tecnología') && isTechnologyTitle(title) ? 'Tecnología' : source.sections[0];
      if (source.sections.includes('Tecnología') && source.sections.length === 1 && !isTechnologyTitle(title)) continue;
      const hours = Math.max(0, (Date.now() - new Date(publishedAt).getTime()) / 3_600_000);
      const importance = Math.max(1, 100 - Math.min(70, hours * 2) + impactBoost({ section }) + sourceQuality(source));
      const summary = spanishSources.has(source.id) ? (item.contentSnippet || item.summary || '').replace(/\s+/g, ' ').trim().slice(0, 600) : '';
      stories.push({ id: `${source.id}-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}`, title, summary, publishedAt, updatedAt: new Date().toISOString(), country: normalizeCountry(source.country, source.countryCode), countryCode: source.countryCode, section, category: section, importance, source: { name: source.name, url, editorialProfile: source.editorialProfile || 'generalist' }, topicKey: topicKey(title), image: imageUrl(item), isVerifiedSource: true, isEditorialSummary: false });
    }
  } catch { console.warn(`Fuente no disponible: ${source.name}`); }
}

const filteredStories = selectedTopics ? stories.filter(story => selectedTopics.has(storyTopic(story))) : stories;
const deduped = [...new Map(filteredStories.map(story => [normalize(story.title).replace(/[^a-z0-9]+/g, ' '), story])).values()];
const topicCounts = deduped.reduce((map, story) => map.set(story.topicKey, (map.get(story.topicKey) || 0) + 1), new Map());
for (const story of deduped) story.importance = Math.min(150, story.importance + Math.max(0, (topicCounts.get(story.topicKey) || 1) - 1) * 12);
const countrySectionCounts = new Map();
const countryProfileCounts = new Map();
const unique = deduped.sort((a, b) => b.importance - a.importance).filter(story => {
  const countryKey = `${story.country}:${story.section}`;
  const profileKey = `${countryKey}:${story.source.editorialProfile || 'generalist'}`;
  const countryCount = countrySectionCounts.get(countryKey) || 0;
  const profileCount = countryProfileCounts.get(profileKey) || 0;
  if (countryCount >= (editorial.maxItemsPerCountry || 6)) return false;
  if (profileCount >= (editorial.maxItemsPerProfile || 2)) return false;
  countrySectionCounts.set(countryKey, countryCount + 1);
  countryProfileCounts.set(profileKey, profileCount + 1);
  return true;
});
await fs.mkdir('generated', { recursive: true });
await fs.writeFile('generated/news-feed.json', JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), isEditoriallyValidated: false, summaryStatus: 'pending-editorial-review', stories: unique }, null, 2));
await fs.writeFile(cachePath, JSON.stringify({ createdAt: new Date().toISOString(), entries: Object.fromEntries(translationCache) }, null, 2));
await fs.writeFile('generated/translation-diagnostics.json', JSON.stringify({ generatedAt: new Date().toISOString(), stats: translationStats, publishedStories: unique.length, untranslated: unique.filter(story => story.source?.editorialProfile && /\\b(the|and|is|with|from|this|how|what|new|for)\\b/i.test(story.title)).map(story => ({ title: story.title, section: story.section, source: story.source?.name })) }, null, 2));
console.log(`Recopiladas ${unique.length} entradas con fuentes identificadas.`);
console.log(`Diagnóstico de traducción: ${JSON.stringify(translationStats)}`);

