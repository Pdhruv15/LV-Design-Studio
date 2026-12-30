import { describe, expect, it } from 'vitest';
import { APP_FUNCTIONS, cellAt, cellName, colIndex, colName, evaluateSheet, formulaFunctions, SHEET_FUNCTIONS, shiftFormula, type SheetCells } from './sheetFormula';

const one = (formula: string, cells: SheetCells = {}) => evaluateSheet({ ...cells, Z99: formula }).Z99;
const v = (formula: string, cells: SheetCells = {}) => one(formula, cells).value;
const err = (formula: string, cells: SheetCells = {}) => one(formula, cells).error;

describe('sheet formulas — cell names', () => {
  it('columns and cells, both ways', () => {
    expect([colIndex('A'), colIndex('Z'), colIndex('AA'), colIndex('XFD')]).toEqual([1, 26, 27, 16384]);
    expect([colName(1), colName(26), colName(27), colName(702), colName(703)]).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']);
    expect(cellAt('$b$7')).toEqual({ col: 2, row: 7 });
    expect(cellAt('B0')).toBeUndefined();
    expect(cellAt('SUM')).toBeUndefined();
    expect(cellName(28, 3)).toBe('AB3');
  });
});

describe('sheet formulas — arithmetic', () => {
  it('order of operations, brackets, powers, percent and signs', () => {
    expect(v('=1+2*3')).toBe(7);
    expect(v('=(1+2)*3')).toBe(9);
    expect(v('=2^3^2')).toBe(64); // left to right, as in Excel
    expect(v('=-2^2')).toBe(4); // the sign first, as in Excel
    expect(v('=2^-1')).toBe(0.5);
    expect(v('=50%*200')).toBe(100);
    expect(v('=10/4')).toBe(2.5);
    expect(v('=1.5e3+.5')).toBe(1500.5);
  });

  it('shows fifteen significant digits, so 0.1 + 0.2 is 0.3', () => {
    expect(v('=0.1+0.2')).toBe(0.3);
    expect(v('=1.1*3')).toBe(3.3);
  });

  it('a load schedule line: watts × quantity ÷ 1000, then the demand', () => {
    const cells: SheetCells = { F7: 750, G7: 2, H7: '=F7*G7/1000', I7: 0.8, J7: '=H7*I7' };
    const r = evaluateSheet(cells);
    expect(r.H7.value).toBe(1.5);
    expect(r.J7.value).toBe(1.2);
  });

  it('blank cells count as zero; numbers typed as text are read as numbers; other text is #VALUE!', () => {
    expect(v('=A1+5')).toBe(5);
    expect(v('=A1+5', { A1: '12' })).toBe(17);
    expect(v('=A1&"x"')).toBe('x');
    expect(err('=A1+5', { A1: 'abc' })).toBe('#VALUE!');
  });

  it('division by zero and broken formulas', () => {
    expect(err('=1/0')).toBe('#DIV/0!');
    expect(err('=1/A1')).toBe('#DIV/0!');
    expect(err('=1+')).toBe('#ERROR!');
    expect(err('=(1+2')).toBe('#ERROR!');
    expect(err('="open')).toBe('#ERROR!');
    expect(err('=1 2')).toBe('#ERROR!');
    expect(err('=A1:A3')).toBe('#VALUE!');
    expect(err('=Sheet2')).toBe('#NAME?');
  });

  it('text: joining, quotes inside quotes, comparison without regard to case', () => {
    expect(v('="DB-"&"GF"&"-"&1')).toBe('DB-GF-1');
    expect(v('="say ""hi"""')).toBe('say "hi"');
    expect(v('="abc"="ABC"')).toBe(true);
    expect(v('=3>2')).toBe(true);
    expect(v('=3<>3')).toBe(false);
    expect(v('=2<="a"')).toBe(true); // numbers sort before text
  });
});

describe('sheet formulas — functions', () => {
  const col: SheetCells = { A1: 1.2, A2: 0.6, A3: 'note', A4: null, A5: 1.6, B1: 10, B2: 20 };

  it('SUM, AVERAGE, MIN, MAX, COUNT, COUNTA over ranges skip text and blanks', () => {
    expect(v('=SUM(A1:A5)', col)).toBe(3.4);
    expect(v('=SUM(A1:A5,B1:B2,5)', col)).toBe(38.4);
    expect(v('=AVERAGE(A1:A5)', col)).toBe(1.13333333333333);
    expect(v('=MIN(A1:A5)', col)).toBe(0.6);
    expect(v('=MAX(A1:B5)', col)).toBe(20);
    expect(v('=COUNT(A1:A5)', col)).toBe(3);
    expect(v('=COUNTA(A1:A5)', col)).toBe(4);
    expect(err('=AVERAGE(A3:A4)', col)).toBe('#DIV/0!');
    expect(v('=sum(a1:a2)', col)).toBe(1.8);
    expect(v('=SUM($A$1:$A$2)', col)).toBe(1.8);
    expect(v('=SUM(A2:A1)', col)).toBe(1.8);
  });

  it('ROUND goes half away from zero; ROUNDUP and ROUNDDOWN always one way', () => {
    expect(v('=ROUND(2.5,0)')).toBe(3);
    expect(v('=ROUND(-2.5,0)')).toBe(-3);
    expect(v('=ROUND(1.005,2)')).toBe(1.01);
    expect(v('=ROUND(1234.5,-2)')).toBe(1200);
    expect(v('=ROUNDUP(12.01,0)')).toBe(13);
    expect(v('=ROUNDUP(13,0)')).toBe(13);
    expect(v('=ROUNDUP(130/10,0)')).toBe(13);
    expect(v('=ROUNDDOWN(12.99,1)')).toBe(12.9);
    expect(v('=ROUNDUP(-1.1,0)')).toBe(-2);
    expect(err('=ROUND(1)')).toBe('#VALUE!');
  });

  it('IF works out only the branch it takes', () => {
    expect(v('=IF(A1>100,"over","ok")', { A1: 120 })).toBe('over');
    expect(v('=IF(A1>100,"over","ok")', { A1: 80 })).toBe('ok');
    expect(v('=IF(A1=0,0,10/A1)', { A1: 0 })).toBe(0);
    expect(v('=IF(FALSE,1)')).toBe(false);
    expect(err('=IF(1)')).toBe('#VALUE!');
  });

  it('AND, OR, NOT, ABS, SQRT', () => {
    expect(v('=AND(1<2,2<3)')).toBe(true);
    expect(v('=AND(1<2,2>3)')).toBe(false);
    expect(v('=OR(1>2,2>3)')).toBe(false);
    expect(v('=NOT(1>2)')).toBe(true);
    expect(v('=ABS(-4.2)')).toBe(4.2);
    expect(v('=SQRT(3)*400*100/1000')).toBe(69.2820323027551);
    expect(err('=SQRT(-1)')).toBe('#VALUE!');
  });

  it('VLOOKUP: exact, and approximate on a sorted first column (a breaker for a current)', () => {
    const t: SheetCells = { A1: 'L1', B1: 10, A2: 'P1', B2: 20, A3: 'A2', B3: 32, D1: 0, E1: 6, D2: 6, E2: 10, D3: 10, E3: 16, D4: 16, E4: 20 };
    expect(v('=VLOOKUP("p1",A1:B3,2,FALSE)', t)).toBe(20);
    expect(err('=VLOOKUP("X9",A1:B3,2,FALSE)', t)).toBe('#N/A');
    expect(v('=VLOOKUP(12.5,D1:E4,2)', t)).toBe(16);
    expect(v('=VLOOKUP(16,D1:E4,2,TRUE)', t)).toBe(20);
    expect(err('=VLOOKUP(-1,D1:E4,2)', t)).toBe('#N/A');
    expect(err('=VLOOKUP(1,D1:E4,3)', t)).toBe('#REF!');
    expect(err('=VLOOKUP(1,5,1)', t)).toBe('#VALUE!');
  });

  it('lists what it has', () => {
    // The app's electrical functions: sheetElectrical.test.ts.
    expect(SHEET_FUNCTIONS.filter((f) => !APP_FUNCTIONS.includes(f))).toEqual(['ABS', 'AND', 'AVERAGE', 'AVERAGEIF', 'CEILING', 'CONCATENATE', 'COUNT', 'COUNTA', 'COUNTIF', 'COUNTIFS', 'FALSE', 'FLOOR', 'HLOOKUP', 'IF', 'IFERROR', 'IFS', 'INDEX', 'INT', 'ISBLANK', 'ISNUMBER', 'LEFT', 'LEN', 'LOWER', 'MATCH', 'MAX', 'MEDIAN', 'MID', 'MIN', 'MOD', 'NOT', 'OR', 'PI', 'POWER', 'RIGHT', 'ROUND', 'ROUNDDOWN', 'ROUNDUP', 'SQRT', 'SUM', 'SUMIF', 'SUMIFS', 'SUMPRODUCT', 'TEXT', 'TRIM', 'TRUE', 'UPPER', 'VLOOKUP', 'XLOOKUP']);
    expect(formulaFunctions('=IF(SUM(A1:A3)>0,RANK(1,A1:A3),0)').sort()).toEqual(['IF', 'RANK', 'SUM']);
    expect(formulaFunctions('=1+')).toEqual([]);
  });
});

describe('sheet formulas — the sheet as a whole', () => {
  it('works cells out in the order they depend on each other, however they are listed', () => {
    const r = evaluateSheet({ C1: '=B1*2', B1: '=A1+1', A1: 4, D1: '=SUM(A1:C1)' });
    expect([r.B1.value, r.C1.value, r.D1.value]).toEqual([5, 10, 19]);
  });

  it('an error carries to the cells that use it; the others are unaffected', () => {
    const r = evaluateSheet({ A1: '=1/0', B1: '=A1+1', C1: '=SUM(A1:B1)', D1: 7 });
    expect([r.A1.error, r.B1.error, r.C1.error]).toEqual(['#DIV/0!', '#DIV/0!', '#DIV/0!']);
    expect(r.D1).toEqual({ value: 7 });
  });

  it('a formula that refers to itself, directly or round a loop, is #CYCLE! and does not hang', () => {
    expect(evaluateSheet({ A1: '=A1+1' }).A1.error).toBe('#CYCLE!');
    const r = evaluateSheet({ A1: '=B1', B1: '=C1', C1: '=A1', D1: '=SUM(A1:A1)', E1: 3 });
    expect([r.A1.error, r.B1.error, r.C1.error, r.D1.error]).toEqual(['#CYCLE!', '#CYCLE!', '#CYCLE!', '#CYCLE!']);
    expect(r.E1.value).toBe(3);
  });

  it('typed cells: numbers, text, blanks, and "=" alone is text', () => {
    const r = evaluateSheet({ A1: '12.5', A2: ' 7 ', A3: 'MDB-1', A4: '', A5: true, A6: '=', A7: '1e3', A8: '12a' });
    expect([r.A1.value, r.A2.value, r.A3.value, r.A4.value, r.A5.value, r.A6.value, r.A7.value, r.A8.value]).toEqual([12.5, 7, 'MDB-1', null, true, '=', 1000, '12a']);
  });

  it('cell names are read whatever their case or $ signs', () => {
    expect(evaluateSheet({ a1: 2, $B$1: '=a1*3' }).B1.value).toBe(6);
  });

  it('a function it does not have: #NAME?, or the file\'s last value, marked — never dropped', () => {
    expect(evaluateSheet({ A1: '=RANK(1,B1:B3)' }).A1).toEqual({ value: null, error: '#NAME?', unsupported: true });
    const r = evaluateSheet({ A1: '=RANK(1,B1:B3)', A2: '=A1*2' }, { A1: 42 });
    expect(r.A1).toEqual({ value: 42, unsupported: true });
    expect(r.A2.value).toBe(84);
    // A last value is not used for a formula the sheet can work out, or for one that is simply wrong.
    expect(evaluateSheet({ A1: '=1+1' }, { A1: 99 }).A1.value).toBe(2);
    expect(evaluateSheet({ A1: '=1/0' }, { A1: 99 }).A1.error).toBe('#DIV/0!');
  });

  it('a large range is worked out without trouble', () => {
    const cells: SheetCells = { B1: '=SUM(A1:A2000)' };
    for (let i = 1; i <= 2000; i++) cells[`A${i}`] = i;
    expect(evaluateSheet(cells).B1.value).toBe(2001000);
  });
});

describe('sheet formulas — fill down and paste', () => {
  it('relative references follow, $ ones stay', () => {
    expect(shiftFormula('=F7*G7/1000', 1, 0)).toBe('=F8*G8/1000');
    expect(shiftFormula('=F7*$G$7', 2, 3)).toBe('=I9*$G$7');
    expect(shiftFormula('=$F7+F$7', 1, 1)).toBe('=$F8+G$7');
    expect(shiftFormula('=SUM(A1:A9)', 0, 2)).toBe('=SUM(C1:C9)');
    expect(shiftFormula('=sum(a1:a9)', 1, 0)).toBe('=sum(A2:A10)');
  });

  it('leaves text, function names and plain cells alone', () => {
    expect(shiftFormula('=IF(A1>0,"see B2","")', 1, 0)).toBe('=IF(A2>0,"see B2","")');
    expect(shiftFormula('=LOG10(A1)', 1, 0)).toBe('=LOG10(A2)');
    expect(shiftFormula('A1 is text', 1, 0)).toBe('A1 is text');
    expect(shiftFormula('=ROUND(A1,2)', 0, 0)).toBe('=ROUND(A1,2)');
  });

  it('a reference pushed off the sheet is #REF!', () => {
    expect(shiftFormula('=A1+B2', -1, 0)).toBe('=#REF!+B1');
    expect(evaluateSheet({ C3: shiftFormula('=A1+B2', -1, 0) }).C3.error).toBe('#REF!');
  });
});

describe('sheet formulas — the functions schedules from Excel use', () => {
  // Each result here was also worked out by LibreOffice from the same workbook, and matched.
  const data: SheetCells = { A1: 'L1', A2: 'P1', A3: 'P2', A4: 'A1', A5: 'L2', B1: 1.2, B2: 1.6, B3: 1.2, B4: 5.2, B5: 0.6, C1: 'R', C2: 'Y', C3: 'B', C4: 'R', C5: 'Y', D1: 2, D2: 3, D3: 4, D4: 5, D5: 6,
    F1: 6, G1: 10, H1: 16, I1: 20, F2: 'a', G2: 'b', H2: 'c', I2: 'd', K1: 32, K2: 25, K3: 20, K4: 16, M1: ' Main  DB  1 ', M2: 'MDB-01', M4: '12' };
  it('IFERROR, rounding to a step, conditional sums and counts, INDEX and MATCH, text', () => {
    const cases: [string, unknown][] = [
      ["=IFERROR(1/0,\"none\")", "none"],
      ["=IFERROR(B1*2,0)", 2.4],
      ["=IFERROR(VLOOKUP(\"X\",A1:B5,2,FALSE),-1)", -1],
      ["=INT(7.9)", 7],
      ["=INT(-7.1)", -8],
      ["=MOD(10,3)", 1],
      ["=MOD(-1,3)", 2],
      ["=MOD(5.5,2)", 1.5],
      ["=POWER(2,10)", 1024],
      ["=ROUND(PI(),4)", 3.1416],
      ["=CEILING(12.1,5)", 15],
      ["=CEILING(10,5)", 10],
      ["=CEILING(2.31,0.1)", 2.4],
      ["=FLOOR(12.9,5)", 10],
      ["=FLOOR(0.7,0.1)", 0.7],
      ["=SUMIF(C1:C5,\"R\",B1:B5)", 6.4],
      ["=SUMIF(B1:B5,\">1.2\")", 6.8],
      ["=SUMIF(B1:B5,1.2)", 2.4],
      ["=SUMIF(A1:A5,\"L*\",B1:B5)", 1.8],
      ["=SUMIF(A1:A5,\"<>P1\",B1:B5)", 8.2],
      ["=COUNTIF(C1:C5,\"Y\")", 2],
      ["=COUNTIF(B1:B5,\">=1.2\")", 4],
      ["=COUNTIF(A1:A5,\"P?\")", 2],
      ["=COUNTIF(B1:B5,\"<>1.2\")", 3],
      ["=SUMPRODUCT(B1:B5,D1:D5)", 41.6],
      ["=INDEX(A1:D5,4,2)", 5.2],
      ["=INDEX(B1:B5,3)", 1.2],
      ["=INDEX(F1:I1,2)", 10],
      ["=MATCH(\"P2\",A1:A5,0)", 3],
      ["=MATCH(12,F1:I1,1)", 2],
      ["=MATCH(12,F1:I1)", 2],
      ["=MATCH(22,K1:K4,-1)", 2],
      ["=INDEX(F2:I2,MATCH(12,F1:I1,1))", "b"],
      ["=HLOOKUP(16,F1:I2,2,FALSE)", "c"],
      ["=HLOOKUP(18,F1:I2,2)", "c"],
      ["=CONCATENATE(\"DB-\",A1,\"-\",D1)", "DB-L1-2"],
      ["=LEN(M2)", 6],
      ["=LEFT(M2,3)", "MDB"],
      ["=LEFT(M2)", "M"],
      ["=RIGHT(M2,2)", "01"],
      ["=MID(M2,2,3)", "DB-"],
      ["=UPPER(\"mdb\")", "MDB"],
      ["=LOWER(\"MDB\")", "mdb"],
      ["=TRIM(M1)", "Main DB 1"],
      ["=ISBLANK(Z9)", true],
      ["=ISBLANK(B1)", false],
      ["=ISNUMBER(B1)", true],
      ["=ISNUMBER(A1)", false],
      ["=TRUE()", true],
      ["=IF(FALSE(),1,2)", 2],
      ["=M4+1", 13],
      ["=COUNTIF(A1:A5,\"L1\")", 1],
      ["=SUMIF(D1:D5,\"<4\")", 5],
      ["=MATCH(\"x\",A1:A5,0)", "#N/A"],
      ["=INDEX(A1:D5,9,1)", "#REF!"],
      ["=MOD(1,0)", "#DIV/0!"],
      ["=SUMIF(C1:C5,\"=R\",D1:D5)", 7],
      ["=COUNTIF(B1:B5,\"1.2\")", 2]
    ];
    for (const [f, want] of cases) {
      const r = evaluateSheet({ ...data, Z99: f }).Z99;
      expect([f, r.error ?? r.value]).toEqual([f, want]);
    }
  });

  it('a leading apostrophe keeps a cell as text, as in Excel', () => {
    const r = evaluateSheet({ A1: "'010", A2: '010', A3: '=LEN(A1)', A4: "'=not a formula" });
    expect([r.A1.value, r.A2.value, r.A3.value, r.A4.value]).toEqual(['010', 10, 3, '=not a formula']);
  });

  it('a formula it cannot read keeps the file\'s last value too (a reference to another sheet)', () => {
    expect(evaluateSheet({ A1: '=Rates!B2*2' }).A1.error).toBe('#ERROR!');
    expect(evaluateSheet({ A1: '=Rates!B2*2', A2: '=A1+1' }, { A1: 7 })).toEqual({ A1: { value: 7, unsupported: true }, A2: { value: 8 } });
    expect(evaluateSheet({ A1: '=RATE_TABLE' }, { A1: 3 }).A1).toEqual({ value: 3, unsupported: true });
  });

  it('SUMIFS, COUNTIFS and AVERAGEIF: multi-criteria sums, counts, averages and size checks', () => {
    const t: SheetCells = { A1: 'L1', A2: 'P1', A3: 'P2', A4: 'A1', A5: 'L2', B1: 1.2, B2: 1.6, B3: 1.2, B4: 5.2, B5: 'note', C1: 'R', C2: 'Y', C3: 'B', C4: 'R', C5: 'R', D1: 2, D2: 3, D3: 4, D4: 5, D5: 6 };
    expect(v('=SUMIFS(B1:B5,C1:C5,"R")', t)).toBe(6.4);
    expect(v('=SUMIFS(B1:B5,C1:C5,"R",A1:A5,"L*")', t)).toBe(1.2);
    expect(v('=SUMIFS(D1:D5,C1:C5,"R",B1:B5,">1")', t)).toBe(7);
    expect(err('=SUMIFS(B1:B5,C1:C5)', t)).toBe('#VALUE!');
    expect(err('=SUMIFS(B1:B5,C1:C5,"R",A1:A5)', t)).toBe('#VALUE!');
    expect(err('=SUMIFS(B1:B5,C1:C4,"R")', t)).toBe('#VALUE!');
    expect(err('=SUMIFS(B1:B4,A1:B2,"R")', t)).toBe('#VALUE!');

    expect(v('=COUNTIFS(C1:C5,"R")', t)).toBe(3);
    expect(v('=COUNTIFS(C1:C5,"R",A1:A5,"L*")', t)).toBe(2);
    expect(v('=COUNTIFS(B1:B5,">=1.2",D1:D5,"<=4")', t)).toBe(3);
    expect(err('=COUNTIFS()', t)).toBe('#VALUE!');
    expect(err('=COUNTIFS(C1:C5)', t)).toBe('#VALUE!');
    expect(err('=COUNTIFS(C1:C5,"R",A1:A5)', t)).toBe('#VALUE!');
    expect(err('=COUNTIFS(C1:C4,"R",A1:B2,"L*")', t)).toBe('#VALUE!');

    expect(v('=AVERAGEIF(B1:B5,">1")', t)).toBe(2.3);
    expect(v('=AVERAGEIF(C1:C5,"R",B1:B5)', t)).toBe(3.2);
    expect(err('=AVERAGEIF(C1:C5,"NONE",B1:B5)', t)).toBe('#DIV/0!');
    expect(err('=AVERAGEIF(C1:C5,"R",B1:B4)', t)).toBe('#VALUE!');
  });

  it('IFS evaluates only the branch taken; no true branch is #N/A', () => {
    expect(v('=IFS(A1>100,"high",A1>50,"mid",TRUE,"low")', { A1: 75 })).toBe('mid');
    expect(v('=IFS(A1=0,0,1/A1>0,1/A1)', { A1: 0 })).toBe(0);
    expect(v('=IFS(FALSE,1/0,TRUE,9)')).toBe(9);
    expect(err('=IFS(FALSE,1,FALSE,2)')).toBe('#N/A');
    expect(err('=IFS(TRUE,A1:A2)', { A1: 1, A2: 2 })).toBe('#VALUE!');
    expect(err('=IFS()')).toBe('#VALUE!');
    expect(err('=IFS(TRUE,1,FALSE)')).toBe('#VALUE!');
  });

  it('XLOOKUP: exact, nearest on unsorted data, wildcards, search order, ifNotFound and unsupported forms', () => {
    const t: SheetCells = {
      A1: 'L1', A2: 'P1', A3: null, A4: 'p1', A5: 10,
      B1: 100, B2: 200, B3: 300, B4: 400, B5: 500,
      C1: 20, C2: 10, C3: 20, C4: 5, C5: 30,
      D1: 'first20', D2: 'ten', D3: 'last20', D4: 'five', D5: 'thirty',
      F1: 'c', G1: 'a', H1: 'b', F2: 3, G2: 1, H2: 2
    };
    expect(v('=XLOOKUP("P1",A1:A5,B1:B5)', t)).toBe(200);
    expect(v('=XLOOKUP("P1",A1:A5,B1:B5,"none",0,-1)', t)).toBe(400);
    expect(v('=XLOOKUP(10,A1:A5,B1:B5)', t)).toBe(500);
    expect(err('=XLOOKUP("10",A1:A5,B1:B5)', t)).toBe('#N/A');
    expect(err('=XLOOKUP(Z1,A1:A5,B1:B5)', t)).toBe('#N/A');
    expect(v('=XLOOKUP("X",A1:A5,B1:B5,"missing")', t)).toBe('missing');
    expect(v('=XLOOKUP("L1",A1:A5,B1:B5,1/0)', t)).toBe(100);
    expect(v('=XLOOKUP(25,C1:C5,D1:D5,"none",-1)', t)).toBe('first20');
    expect(v('=XLOOKUP(25,C1:C5,D1:D5,"none",-1,-1)', t)).toBe('last20');
    expect(v('=XLOOKUP(15,C1:C5,D1:D5,"none",1)', t)).toBe('first20');
    expect(v('=XLOOKUP(15,C1:C5,D1:D5,"none",1,-1)', t)).toBe('last20');
    expect(v('=XLOOKUP("ab",F1:H1,F2:H2,"none",-1)', t)).toBe(1);
    expect(v('=XLOOKUP("ab",F1:H1,F2:H2,"none",1)', t)).toBe(2);
    expect(v('=XLOOKUP("p?",A1:A5,B1:B5,"none",2)', t)).toBe(200);
    expect(v('=XLOOKUP("p*",A1:A5,B1:B5,"none",2,-1)', t)).toBe(400);
    expect(err('=XLOOKUP("L1",A1:B2,B1:B2)', t)).toBe('#VALUE!');
    expect(err('=XLOOKUP("L1",A1:A5,B1:B4)', t)).toBe('#VALUE!');
    expect(err('=XLOOKUP("L1",A1:A5,F1:H1)', t)).toBe('#VALUE!');
    expect(err('=XLOOKUP("L1",A1:A5,B1:B5,"none",3)', t)).toBe('#VALUE!');
    expect(err('=XLOOKUP("L1",A1:A5,B1:B5,"none",0,0)', t)).toBe('#VALUE!');
    expect(err('=XLOOKUP("L1",A1:A5,A1:B5)', t)).toBe('#ERROR!');
    expect(err('=XLOOKUP("a",F1:H1,F1:H2)', t)).toBe('#ERROR!');
    expect(err('=XLOOKUP(10,C1:C5,D1:D5,"none",0,2)', t)).toBe('#ERROR!');
    expect(evaluateSheet({ ...t, Z9: '=XLOOKUP(10,C1:C5,D1:D5,"none",0,-2)' }, { Z9: 'cached' }).Z9).toEqual({ value: 'cached', unsupported: true });
    expect(evaluateSheet({ ...t, Z9: '=XLOOKUP("L1",A1:A5,A1:B5)' }, { Z9: 99 }).Z9).toEqual({ value: 99, unsupported: true });
  });

  it('MEDIAN: odd and even counts, skips text and blanks in ranges', () => {
    const t: SheetCells = { A1: 10, A2: 2, A3: 'x', A4: null, A5: 8, A6: 4 };
    expect(v('=MEDIAN(A1:A5)', t)).toBe(8);
    expect(v('=MEDIAN(A1:A6)', t)).toBe(6);
    expect(v('=MEDIAN(A1:A5,20)', t)).toBe(9);
    expect(err('=MEDIAN(A3:A4)', t)).toBe('#VALUE!');
    expect(err('=MEDIAN("abc")')).toBe('#VALUE!');
  });

  it('TEXT: number formats, rounding, blanks, text pass-through and unsupported formats', () => {
    expect(v('=TEXT(1234.5,"#,##0.00")')).toBe('1,234.50');
    expect(v('=TEXT(0.256,"0.0%")')).toBe('25.6%');
    expect(v('=TEXT(0.25,"0%%")')).toBe('2500%%');
    expect(v('=TEXT(7,"000")')).toBe('007');
    expect(v('=TEXT(0.5,"#.##")')).toBe('.5');
    expect(v('=TEXT(12.345,"0.0")')).toBe('12.3');
    expect(v('=TEXT(-3.2,"0.0")')).toBe('-3.2');
    expect(v('=TEXT(-0.01,"0.0")')).toBe('0.0');
    expect(v('=TEXT(63,"0 ""A""")')).toBe('63 A');
    expect(v('=TEXT(12,"+ (0.0)/""m""")')).toBe('+ (12.0)/m');
    expect(v('=TEXT(A1,"0.0")')).toBe('0.0');
    expect(v('=TEXT("hello","0.0")')).toBe('hello');
    expect(v('=TEXT("12.5","0.00")')).toBe('12.50');
    expect(err('=TEXT(1)')).toBe('#VALUE!');
    expect(err('=TEXT(A1:A2,"0.0")', { A1: 1, A2: 2 })).toBe('#VALUE!');
    for (const fmt of ['yyyy-mm-dd', '0.0;-0.0', '0.0E+00', '0.?', '@', '[Red]0.0', '#,##0,']) {
      expect(err(`=TEXT(12,"${fmt}")`)).toBe('#ERROR!');
    }
    expect(evaluateSheet({ A1: '=TEXT(45000,"yyyy-mm-dd")' }, { A1: '2023-03-15' }).A1).toEqual({ value: '2023-03-15', unsupported: true });
  });

  it('IFERROR does not hide a function, or a use of one, the app does not have', () => {
    expect(evaluateSheet({ A1: '=IFERROR(RANK(1,B1:B2),0)' }, { A1: 3 }).A1).toEqual({ value: 3, unsupported: true });
    expect(evaluateSheet({ A1: '=IFERROR(TEXT(45000,"dd/mm"),"bad")' }, { A1: '15/03' }).A1).toEqual({ value: '15/03', unsupported: true });
    expect(evaluateSheet({ A1: '=IFERROR(XLOOKUP(1,B1:B2,C1:C2),"none")' }).A1.value).toBe('none');
  });
});
