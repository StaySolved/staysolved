// client/src/utils/csv.test.js
import { readCsv, rowsByColumn, toCsv } from './csv';

describe('toCsv', () => {
  test('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['Problem', 'Count'], ['Jam, left side', 3], ['Says "stuck"', 1], ['two\nlines', 2]]))
      .toBe('Problem,Count\r\n"Jam, left side",3\r\n"Says ""stuck""",1\r\n"two\nlines",2');
  });

  test('never lets a cell run as a formula', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']])).toBe('"\'=HYPERLINK(""x"")",\'+1,\'-2,\'@SUM(A1)');
  });

  test('empty cells stay empty', () => {
    expect(toCsv([[null, undefined, 0, '']])).toBe(',,0,');
  });
});

describe('reading a CSV file', () => {
  it('reads headings and rows, and leaves out lines with nothing in them', () => {
    const file = readCsv('Name,Type,Under\r\nStaySolved Cookie Co.,Plant,\r\n\r\n Bakery ,Area,StaySolved Cookie Co.\r\n,,\r\n');
    expect(file.headings).toEqual(['name', 'type', 'under']);
    expect(file.rows).toEqual([
      { line: 2, cells: { name: 'StaySolved Cookie Co.', type: 'Plant', under: '' } },
      { line: 4, cells: { name: 'Bakery', type: 'Area', under: 'StaySolved Cookie Co.' } }
    ]);
  });

  it('reads quotes: a comma, a doubled quote and a line break inside a cell', () => {
    const file = readCsv('name,description\n"Oven 1, north","The ""old"" one\nby the door"\n');
    expect(file.rows[0].cells).toEqual({ name: 'Oven 1, north', description: 'The "old" one\nby the door' });
  });

  it('reads semicolons and tabs, as a spreadsheet set to another language saves them', () => {
    expect(readCsv('Nombre;Tipo\nHorno 1;Línea\n').rows[0].cells).toEqual({ nombre: 'Horno 1', tipo: 'Línea' });
    expect(readCsv('name\ttype\nOven 1\tLine\n').rows[0].cells).toEqual({ name: 'Oven 1', type: 'Line' });
    // A comma inside quotes on the first line does not make it a comma file
    expect(readCsv('"name, full";type;under\nOven;Line;\n').headings).toEqual(['name, full', 'type', 'under']);
  });

  it('reads a file with a byte-order mark, a last line with no line break and old Mac line ends', () => {
    expect(readCsv('﻿name,type\nOven 1,Line').rows).toEqual([{ line: 2, cells: { name: 'Oven 1', type: 'Line' } }]);
    expect(readCsv('name\rOven 1\rOven 2').rows.map(r => r.cells.name)).toEqual(['Oven 1', 'Oven 2']);
  });

  it('reads back what this file\'s own writer wrote', () => {
    const rows = [['name', 'notes'], ['-20 freezer', 'a, b'], ['=SUM(A1)', 'says "hi"']];
    expect(readCsv(`﻿${toCsv(rows)}`).rows.map(r => [r.cells.name, r.cells.notes])).toEqual(rows.slice(1));
  });

  it('is empty for an empty file', () => {
    expect(readCsv('')).toEqual({ headings: [], rows: [] });
    expect(readCsv('\n\n')).toEqual({ headings: [], rows: [] });
  });
});

describe('the rows by the columns a page asks for', () => {
  const columns = [
    { key: 'name', label: 'Nombre', required: true },
    { key: 'type', label: 'Tipo', required: true },
    { key: 'under', label: 'Debajo de' }
  ];

  it('finds a column by its heading in the person\'s language or by its key, whatever the capitals', () => {
    const { rows, missing, unknown } = rowsByColumn(readCsv('NOMBRE,type,Debajo  de,Color\nHorno 1,Línea,Panadería,rojo\n'), columns);
    expect(rows).toEqual([{ line: 2, name: 'Horno 1', type: 'Línea', under: 'Panadería' }]);
    expect(missing).toEqual([]);
    expect(unknown).toEqual(['color']);
  });

  it('says which needed columns the file lacks', () => {
    const { rows, missing } = rowsByColumn(readCsv('Nombre\nHorno 1\n'), columns);
    expect(missing).toEqual(['Tipo']);
    expect(rows).toEqual([{ line: 2, name: 'Horno 1' }]);
  });
});
