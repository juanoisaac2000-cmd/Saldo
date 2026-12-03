// OOXML workbook with uncompressed ZIP entries. All files are built locally.
(() => {
  'use strict';
  const encoder = new TextEncoder();
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkgRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const xml = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const crcTable = Uint32Array.from({length: 256}, (_, value) => {
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });
  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ -1) >>> 0;
  }
  function zip(files) {
    const contents = [], directory = [];
    let offset = 0, directoryLength = 0;
    for (const [path, source] of files) {
      const name = encoder.encode(path), data = encoder.encode(declaration + source);
      const crc = crc32(data);
      const entry = new Uint8Array(30), central = new Uint8Array(46);
      const local = new DataView(entry.buffer), index = new DataView(central.buffer);
      local.setUint32(0, 0x04034b50, true);
      index.setUint32(0, 0x02014b50, true);
      index.setUint16(4, 20, true);
      for (const [view, start] of [[local, 4], [index, 6]]) {
        view.setUint16(start, 20, true);
        view.setUint16(start + 2, 0x800, true);
        view.setUint16(start + 8, 33, true); // DOS date: 1980-01-01.
        view.setUint32(start + 10, crc, true);
        view.setUint32(start + 14, data.length, true);
        view.setUint32(start + 18, data.length, true);
        view.setUint16(start + 22, name.length, true);
      }
      index.setUint32(42, offset, true);
      contents.push(entry, name, data);
      directory.push(central, name);
      offset += entry.length + name.length + data.length;
      directoryLength += central.length + name.length;
    }
    const end = new Uint8Array(22), trailer = new DataView(end.buffer);
    trailer.setUint32(0, 0x06054b50, true);
    trailer.setUint16(8, files.length, true);
    trailer.setUint16(10, files.length, true);
    trailer.setUint32(12, directoryLength, true);
    trailer.setUint32(16, offset, true);
    return new Blob([...contents, ...directory, end], {type: mime});
  }
  function column(index) {
    let name = '';
    do {
      name = String.fromCharCode(65 + index % 26) + name;
      index = Math.floor(index / 26) - 1;
    } while (index >= 0);
    return name;
  }
  function cell(value, reference, heading) {
    if (value == null) return '';
    if (value instanceof Date) {
      if (!Number.isFinite(value.valueOf())) throw new Error('Fecha inválida en ' + reference);
      const day = Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
      return '<c r="' + reference + '" s="2"><v>' + (day / 86400000 + 25569) + '</v></c>';
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error('Importe inválido en ' + reference);
      return '<c r="' + reference + '"><v>' + value + '</v></c>';
    }
    // Inline strings preserve user input as text even when it starts with "=".
    return '<c r="' + reference + '" t="inlineStr"' + (heading ? ' s="1"' : '') +
      '><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
  }
  function sheetXml(rows) {
    const widths = [];
    const body = rows.map((row, i) => {
      const cells = row.map((value, j) => {
        const length = value instanceof Date ? 10 : String(value ?? '').length;
        widths[j] = Math.max(widths[j] || 12, Math.min(52, length + 4));
        return cell(value, column(j) + (i + 1), i === 0);
      }).join('');
      return '<row r="' + (i + 1) + '"' + (i === 0 ? ' ht="24" customHeight="1"' : '') + '>' + cells + '</row>';
    }).join('');
    const range = 'A1:' + column(Math.max(0, widths.length - 1)) + Math.max(rows.length, 1);
    const cols = widths.map((width, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) +
      '" width="' + width + '" customWidth="1"/>').join('');
    return '<worksheet xmlns="' + spreadsheet + '"><dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="16"/>' + (cols ? '<cols>' + cols + '</cols>' : '') +
      '<sheetData>' + body + '</sheetData><autoFilter ref="' + range + '"/></worksheet>';
  }
  const styles = '<styleSheet xmlns="' + spreadsheet + '">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF233D3B"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  window.makeXlsx = function makeXlsx(sheets) {
    const files = [], names = [], rels = [], overrides = [];
    function relationship(id, type, target) {
      return '<Relationship Id="rId' + id + '" Type="' + relationships + '/' + type + '" Target="' + target + '"/>';
    }
    function override(path, type) {
      return '<Override PartName="/' + path + '" ContentType="' + mime + '.' + type + '+xml"/>';
    }
    sheets.forEach(({name, rows}, i) => {
      const id = i + 1, path = 'worksheets/sheet' + id + '.xml';
      names.push('<sheet name="' + xml(name) + '" sheetId="' + id + '" r:id="rId' + id + '"/>');
      rels.push(relationship(id, 'worksheet', path));
      overrides.push(override('xl/' + path, 'worksheet'));
      files.push(['xl/' + path, sheetXml(rows)]);
    });
    rels.push(relationship(sheets.length + 1, 'styles', 'styles.xml'));
    files.push(['xl/styles.xml', styles],
      ['xl/workbook.xml', '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + relationships + '"><sheets>' + names.join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="' + pkgRelationships + '">' + rels.join('') + '</Relationships>'],
      ['_rels/.rels', '<Relationships xmlns="' + pkgRelationships + '">' + relationship(1, 'officeDocument', 'xl/workbook.xml') + '</Relationships>'],
      ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        override('xl/workbook.xml', 'main') + override('xl/styles.xml', 'styles') + overrides.join('') + '</Types>']);
    return zip(files);
  };
})();
