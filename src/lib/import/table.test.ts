import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { decodeText, detectDelimiter, parseCsv, parseXlsx, toCsv } from "./table";

describe("parseCsv", () => {
  it("comillas, comas dentro de comillas, comillas escapadas y CRLF", () => {
    const text = 'Fecha,Descripción,Monto\r\n01/12/2026,"OXXO, SUC ""CENTRO""",-85.50\r\n\r\n02/12/2026,"LINEA\nDOS",100\r\n';
    expect(parseCsv(text)).toEqual([
      ["Fecha", "Descripción", "Monto"],
      ["01/12/2026", 'OXXO, SUC "CENTRO"', "-85.50"],
      ["02/12/2026", "LINEA\nDOS", "100"],
    ]);
  });

  it("detecta punto y coma y tabulador", () => {
    expect(detectDelimiter("a;b;c\n1;2,5;3")).toBe(";");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(parseCsv("a;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
  });
});

describe("decodeText", () => {
  it("UTF-8 con BOM y respaldo Windows-1252", () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x41, 0xc3, 0xb1]))).toBe("Añ");
    expect(decodeText(new Uint8Array([0x41, 0xf1, 0x6f]))).toBe("Año"); // ñ en Latin-1
  });
});

describe("parseXlsx", () => {
  it("lee la primera hoja con cadenas compartidas, texto en línea, números y celdas vacías", () => {
    const xlsx = zipSync({
      "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Movs" sheetId="1" r:id="rId7"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet3.xml"/></Relationships>'),
      "xl/sharedStrings.xml": strToU8('<sst><si><t>Fecha</t></si><si><r><t>Descrip</t></r><r><t>ción</t></r></si><si><t>OXXO &amp; CO</t></si></sst>'),
      "xl/worksheets/sheet3.xml": strToU8(
        '<worksheet><sheetData>' +
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Monto</t></is></c></row>' +
          '<row r="2"/>' +
          '<row r="3"><c r="A3" s="2"><v>46364</v></c><c r="B3" t="s"><v>2</v></c><c r="D3"><v>-85.5</v></c></row>' +
          "</sheetData></worksheet>",
      ),
    });
    expect(parseXlsx(xlsx)).toEqual([
      ["Fecha", "Descripción", "", "Monto"],
      ["46364", "OXXO & CO", "", "-85.5"],
    ]);
  });
});

describe("toCsv", () => {
  it("escapa comillas y comas, y neutraliza fórmulas sin tocar montos negativos", () => {
    expect(toCsv([["Fecha", "Descripción", "Monto"], ["2026-12-01", 'OXXO, "centro"', "-85.50"], ["2026-12-02", "=HYPERLINK(1)", -3], [null, "@x", "+52 55"]])).toBe(
      'Fecha,Descripción,Monto\r\n2026-12-01,"OXXO, ""centro""",-85.50\r\n2026-12-02,\'=HYPERLINK(1),-3\r\n,\'@x,\'+52 55\r\n',
    );
    expect(parseCsv(toCsv([["a,b", "c"]]))).toEqual([["a,b", "c"]]);
  });
});
