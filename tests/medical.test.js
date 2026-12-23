import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyInput } from '../src/input.js';
import { textDocument, paginate } from '../src/text-document.js';

const messages = [
  ['KMEHR', 'XML', '<k:kmehrmessage><k:header/><k:folder><k:patient>DEMO</k:patient><k:transaction/></k:folder></k:kmehrmessage>'],
  ['CDA', 'XML', '<?xml version="1.0"?><ClinicalDocument xmlns="urn:hl7-org:v3"><recordTarget><patientRole id="DEMO"/></recordTarget><author/></ClinicalDocument>'],
  ['FHIR', 'XML', '<Patient xmlns="http://hl7.org/fhir"><name><family value="DEMO"/></name></Patient>'],
  ['FHIR', 'JSON', '{"resourceType":"Bundle","entry":[{"resource":{"resourceType":"Patient","id":"DEMO"}}]}'],
  ['HL7 v2', 'HL7', '\vMSH|^~\\&|DEMO\rPID|1\rOBX|2\x1c\r'],
];

test('medical hints and navigation contain fixed section labels only', () => {
  for (const [profile, format, text] of messages) {
    const input = identifyInput(Buffer.from(text));
    assert.equal(input.format, format);
    const doc = textDocument(text, format);
    assert.equal(doc.details.profile, profile);
    assert.ok(doc.details.outline.some(item => item.title.includes('Patiënt')));
    assert.doesNotMatch(JSON.stringify(doc.details), /DEMO/);
    assert.equal(doc.search('DEMO').length, 1);
  }
});

test('FHIR formatting respects escaped quotes, punctuation and original offsets', () => {
  const value = 'Demo "quoted" },{ \\' + 'a'.repeat(85);
  const json = JSON.stringify({resourceType:'Patient', name:[{family:value}], tags:[]});
  const lines = paginate(json, 'JSON')[0].lines.map(l => json.slice(l.start,l.end));
  assert.equal(lines.join(''), json);
  assert.ok(lines.some(l => l.includes('},{')));
  assert.equal(textDocument(json, 'JSON').search(JSON.stringify(value)).length, 1);
});

test('section offsets cross pages, bound navigation and flag possible embedded data', () => {
  const hl7 = 'MSH|^~\\&\r' + 'OBX|1|ST|DEMO\r'.repeat(520);
  const { outline } = textDocument(hl7, 'HL7').details;
  assert.equal(outline.length, 500);
  assert.equal(outline[45].page, 1);
  assert.ok(outline.every(({y}) => y > 0 && y < 1));
  assert.ok(textDocument('<ClinicalDocument><text representation="B64">ABC</text></ClinicalDocument>', 'XML').details.embedded);
  assert.ok(textDocument('{"data":"'+'x'.repeat(96)+'"}', 'JSON').details.embedded);
  assert.ok(!textDocument('<root/>', 'XML').details.embedded);
});
