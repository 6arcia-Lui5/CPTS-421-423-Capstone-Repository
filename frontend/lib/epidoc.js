const schema = 'https://epidoc.stoa.org/schema/9.8/tei-epidoc.rng';
const languageCodes = new Map([
  ['ancient greek', 'grc'], ['latin', 'la'], ['hebrew', 'he'], ['english', 'en'],
]);

function languageCode(label) {
  const value = label?.trim() || '';
  if (languageCodes.has(value.toLowerCase())) return languageCodes.get(value.toLowerCase());
  if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value)) {
    try { return Intl.getCanonicalLocales(value)[0]; } catch { /* Retain the supplied label in textLang. */ }
  }
  return 'und';
}

function xml(value) {
  const text = String(value);
  if (/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text)) {
    throw new Error('A catalog field contains a character that XML cannot represent. Check for control characters before exporting.');
  }
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function element(name, text) {
  return text ? '<' + name + '>' + xml(text) + '</' + name + '>' : '';
}

function dateAttribute(name, year) {
  if (!Number.isInteger(year)) return '';
  // The catalog can contain a source year zero. XML Schema gYear omits it.
  if (year === 0) return ` ${name}-custom="0"`;
  const digits = String(Math.abs(year)).padStart(4, '0');
  return ' ' + name + '="' + (year < 0 ? '-' : '') + digits + '"';
}

// Transcribe only the saved text. In particular, a literal bracket in a source
// reading does not give us the kind, extent or responsibility of a restoration.
export function recordEpiDoc(record) {
  const entries = record.inscriptions || [];
  if (!entries.length || entries.some(entry => typeof entry.content !== 'string' || !entry.content.trim())) {
    throw new Error('Each inscription needs original text before it can be exported.');
  }
  const filename = `artifact-${xml(record.id)}`;
  const repository = element('repository', record.museumName || 'Repository not recorded');
  const inventory = element('idno', record.museumNumber);
  const items = entries.map((entry, index) => {
    const lang = entry.language ? `<textLang mainLang="${languageCode(entry.language)}">${xml(entry.language)}</textLang>` : '';
    const script = entry.script ? `<note type="script">${xml(entry.script)}</note>` : '';
    return lang || script ? `<msItem n="${index + 1}">${lang}${script}</msItem>` : '';
  }).join('');
  const bounds = dateAttribute('notBefore', record.dateStart) + dateAttribute('notAfter', record.dateEnd);
  const date = bounds || record.dateCulturePeriod ? `<origDate${bounds}>${xml(record.dateCulturePeriod || '')}</origDate>` : '';
  const origin = element('origPlace', record.productionPlace) + date;
  const find = record.findspot ? '<provenance type="found">' + xml(record.findspot) + '</provenance>' : '';
  const history = (origin ? '<origin>' + origin + '</origin>' : '') + find;
  const editions = entries.map((entry, index) => {
    const lines = entry.content.split(/\r\n?|\n/).map((line, i) => `<lb n="${i + 1}"/>${xml(line)}`).join('');
    return `<div type="textpart" n="${index + 1}" xml:id="text-${index + 1}" xml:lang="${languageCode(entry.language)}"><ab xml:space="preserve">${lines}</ab></div>`;
  });
  const translations = entries.flatMap((entry, index) => entry.translation ? [
    `<div type="textpart" n="${index + 1}" corresp="#text-${index + 1}"><p xml:space="preserve">${xml(entry.translation)}</p></div>`,
  ] : []);
  const bibliography = [];
  const edh = record.sourceProvider === 'edh' ? record.sourceProvenance : null;
  const sourceEditor = edh?.editor ? `<respStmt><resp>Editor of the Heidelberg source edition</resp>${element('name', edh.editor)}</respStmt>` : '';
  let sourceRights = '';
  if (edh) {
    const credit = xml(edh.credit || 'Epigraphic Database Heidelberg');
    const target = /^https?:\/\/[^\s]+$/i.test(edh.licenseUrl || '') ? ` target="${xml(edh.licenseUrl)}"` : '';
    const licence = edh.license ? `<licence${target}>${xml(edh.license)} applies to the Heidelberg source data.</licence>` : '';
    sourceRights = `<availability><p>This catalog edition draws on data from ${credit}.</p>${licence}</availability>`;
    if (edh.epidocUrl && /^https?:\/\/[^\s]+$/i.test(edh.epidocUrl)) {
      bibliography.push(`<bibl><ref target="${xml(edh.epidocUrl)}">Heidelberg source EpiDoc edition with scholarly line encoding</ref></bibl>`);
    }
  }
  if (record.bibliography) bibliography.push(element('bibl', record.bibliography));
  if (record.sourceUrl && /^https?:\/\/[^\s]+$/i.test(record.sourceUrl)) {
    bibliography.push('<bibl><ref target="' + xml(record.sourceUrl) + '">Source record</ref></bibl>');
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-model href="' + schema + '" schematypens="http://relaxng.org/ns/structure/1.0"?>',
    '<?xml-model href="' + schema + '" schematypens="http://purl.oclc.org/dsdl/schematron"?>',
    '<TEI xmlns="http://www.tei-c.org/ns/1.0" xml:lang="en">',
    '<teiHeader><fileDesc>',
    '<titleStmt>' + element('title', record.itemName) + sourceEditor + '</titleStmt>',
    `<publicationStmt><authority>Handheld Words</authority>${sourceRights}<idno type="filename">${filename}</idno></publicationStmt>`,
    '<sourceDesc><msDesc><msIdentifier>' + repository + inventory + '</msIdentifier>',
    ...(items ? ['<msContents>' + items + '</msContents>'] : []),
    ...(history ? ['<history>' + history + '</history>'] : []),
    '</msDesc></sourceDesc></fileDesc>',
    '<encodingDesc><p>This export reproduces the saved catalog readings, including any researcher edits. Each numbered line records a line break in the catalog text. Slashes and editorial signs remain literal.</p></encodingDesc></teiHeader>',
    '<text><body><div type="edition">',
    ...editions, '</div>',
    ...(translations.length ? ['<div type="translation" xml:lang="en">', ...translations, '</div>'] : []),
    ...(bibliography.length ? ['<div type="bibliography"><listBibl>' + bibliography.join('') + '</listBibl></div>'] : []),
    '</body></text></TEI>', '',
  ].join('\n');
}
