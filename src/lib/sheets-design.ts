import type ExcelJS from "exceljs";

// Día es el formato base. Noche se superpone con reglas nativas de Sheets:
// el selector funciona también en el teléfono, sin instalar otro onEdit.
const palette = {
  ink: ["111418", "F2F2F3"],
  sub: ["566174", "B4B6BC"],
  faint: ["727E90", "A1A4AC"],
  line: ["E2E7EF", "303236"],
  edge: ["BFCBDD", "454950"],
  canvas: ["F4F5F7", "101011"],
  white: ["FFFFFF", "181819"],
  card: ["F8FAFD", "202022"],
  field: ["FCFDFF", "282A2E"],
  head: ["292929", "292929"],
  blue: ["1463D6", "63A7FF"],
  pay: ["EFF5FE", "171F2A"],
  hint: ["344D72", "BDD6FA"],
  fog: ["B4C1D1", "B4C1D1"],
  fogText: ["101419", "101419"],
  redFill: ["FDECEC", "3D2023"],
  redInk: ["BD2428", "FF6865"],
  amberFill: ["FFF3AB", "352B15"],
  amberInk: ["805D02", "F0B231"],
  greenFill: ["E1F5EC", "153329"],
  greenInk: ["116843", "63D7A2"],
};

export const C = Object.fromEntries(Object.entries(palette).map(([k, [day]]) => [k, "FF" + day])) as Record<keyof typeof palette, string>;
const dark = new Map(Object.values(palette).map(([day, night]) => ["FF" + day, "FF" + night]));

export function surface(ws: ExcelJS.Worksheet, ref: string, color: string) {
  const [a, b = a] = ref.split(":").map(addr => ws.getCell(addr));
  const fill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
  for (let row = Number(a.row); row <= Number(b.row); row++) {
    for (let col = Number(a.col); col <= Number(b.col); col++) ws.getCell(row, col).fill = fill;
  }
}

export function expressions(ws: ExcelJS.Worksheet) {
  return (ws as ExcelJS.Worksheet & { conditionalFormattings: ExcelJS.ConditionalFormattingOptions[] }).conditionalFormattings;
}

function colors(fill: string, ink: string, font?: Partial<ExcelJS.Font>): Partial<ExcelJS.Style> {
  return {
    fill: { type: "pattern", pattern: "solid", bgColor: { argb: dark.get(fill) ?? fill } },
    font: { ...font, color: { argb: dark.get(ink) ?? ink } },
  };
}

/** Agrupa superficies contiguas para no enviar una regla por celda a Google. */
export function finishDesign(ws: ExcelJS.Worksheet, width: number, height: number, selector: string) {
  const night = selector + '="Noche"';
  const groups = new Map<string, string[]>();
  const styleAt = (r: number, c: number) => {
    const cell = ws.getCell(r, c);
    const fill = cell.fill;
    return [fill?.type === "pattern" ? fill.fgColor?.argb ?? C.white : C.white, cell.font?.color?.argb ?? C.ink];
  };
  // Un estado tiene prioridad sobre el fondo de su bloque (avisos, atraso, pagos, etc.).
  let priority = 1;
  for (const cf of expressions(ws)) {
    const base = ws.getCell(cf.ref.split(/[ :]/)[0]);
    const [fill, ink] = styleAt(Number(base.row), Number(base.col));
    cf.rules = cf.rules.flatMap<ExcelJS.ConditionalFormattingRule>(rule => {
      if (rule.type !== "expression") return [rule];
      const bg = rule.style?.fill;
      const font = rule.style?.font;
      const style = colors(bg?.type === "pattern" ? bg.bgColor?.argb ?? fill : fill, font?.color?.argb ?? ink, font);
      return [
        { ...rule, priority: priority++, formulae: [`AND(${night},${rule.formulae?.[0]})`], style },
        { ...rule, priority: priority++ },
      ];
    });
  }
  for (let row = 1; row <= height; row++) {
    let start = 1;
    while (start <= width) {
      const key = styleAt(row, start).join(":");
      let end = start;
      while (end < width && styleAt(row, end + 1).join(":") === key) end++;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ws.getCell(row, start).address + ":" + ws.getCell(row, end).address);
      start = end + 1;
    }
  }
  for (const [key, ranges] of groups) {
    const [bg, ink] = key.split(":");
    if (bg === C.fog) continue;
    ws.addConditionalFormatting({ ref: ranges.join(" "), rules: [
      { type: "expression", priority: priority++, formulae: [night], style: colors(bg, ink) },
    ] });
  }
}
