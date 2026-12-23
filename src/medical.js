// Recognition and navigation are hints only. These patterns never choose
// which content to render or suppress. No source values enter the outline.
const kmehr = { header:'Hoofding', folder:'Dossier', patient:'Patiënt', hcparty:'Zorgverlener',
  transaction:'Transactie', heading:'Rubriek' };
const cda = { recordTarget:'Patiënt', author:'Auteur', custodian:'Beheerder', participant:'Betrokkene',
  section:'Sectie', nonXMLBody:'Ingesloten document', legalAuthenticator:'Ondertekenaar' };
const hl7 = { MSH:'Bericht', PID:'Patiënt', NK1:'Contactpersoon', PV1:'Opname', ORC:'Opdracht',
  OBR:'Aanvraag', OBX:'Observatie', NTE:'Opmerking', IN1:'Verzekering', DG1:'Diagnose' };
const fhir = { Bundle:'Bundel', Patient:'Patiënt', Practitioner:'Zorgverlener', PractitionerRole:'Zorgverlener',
  Organization:'Organisatie', Encounter:'Contact', Observation:'Observatie', DiagnosticReport:'Verslag',
  RelatedPerson:'Contactpersoon', Composition:'Document', DocumentReference:'Documentverwijzing',
  MedicationRequest:'Voorschrift', Condition:'Aandoening', Binary:'Binaire inhoud' };

export function medicalInfo(text, format) {
  let profile, names, pattern;
  if (format === 'XML') {
    pattern = /<(?:[\w.-]+:)?([a-zA-Z][\w.-]*)(?=[\s/>])/g;
    const root = pattern.exec(text)?.[1];
    pattern.lastIndex = 0;
    if (root?.toLowerCase() === 'kmehrmessage') {
      profile = 'KMEHR'; names = kmehr;
    } else if (root === 'ClinicalDocument') {
      profile = 'CDA'; names = cda;
    } else if (/\bxmlns(?::[\w.-]+)?\s*=\s*['"]https?:\/\/hl7\.org\/fhir['"]/.test(text)) {
      profile = 'FHIR'; names = fhir;
    }
  } else if (format === 'HL7') {
    profile = 'HL7 v2'; names = hl7;
    pattern = /(?:^|(?<=[\r\n\v]))([A-Z][A-Z0-9]{2})(?=[^a-zA-Z0-9\s])/g;
  } else if (format === 'JSON' || format === 'JSONL') {
    pattern = /"resourceType"\s*:\s*"([A-Z]\w*)"/g;
    if (pattern.test(text)) {
      profile = 'FHIR'; names = fhir;
      pattern.lastIndex = 0;
    }
  }
  const embedded = /(?:\b(?:representation|TYPE)\s*=\s*['"](?:B64|multimedia)['"]|(?:<data\s+value=|"data"\s*:\s*")[^<]{0,5}[a-z0-9+/]{64}|[a-z0-9+/]{512})/i.test(text);
  const items = [];
  if (names) {
    for (const match of text.matchAll(pattern)) {
      const key = match[1];
      if (!Object.hasOwn(names, key)) continue;
      const title = profile === 'HL7 v2' ? key + ' · ' + names[key] : names[key];
      items.push({ title, offset:match.index });
      if (items.length >= 500) break;
    }
  }
  return { profile, items, embedded };
}
