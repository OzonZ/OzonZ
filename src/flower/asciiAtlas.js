import { TOKENS } from './constants';

export function buildAsciiTables() {
  const charSet = new Set([' ']);
  for (const group of TOKENS) {
    for (const token of group) {
      for (const ch of token) {
        charSet.add(ch);
      }
    }
  }
  const chars = Array.from(charSet).sort();
  // Ensure space is index 0
  const spaceIdx = chars.indexOf(' ');
  if (spaceIdx > 0) {
    chars.splice(spaceIdx, 1);
    chars.unshift(' ');
  }

  // Encode token lookup table into 16 x (TOKENS.length * 3) Uint8Array
  // col 0 = token length, col 1..15 = char index
  const rows = TOKENS.length * 3;
  const cols = 16;
  const tableData = new Uint8Array(rows * cols);
  for (let m = 0; m < TOKENS.length; m++) {
    for (let tier = 0; tier < 3; tier++) {
      const row = m * 3 + tier;
      const text = TOKENS[m][tier];
      tableData[row * cols + 0] = text.length;
      for (let i = 0; i < text.length && i < cols - 1; i++) {
        tableData[row * cols + 1 + i] = chars.indexOf(text[i]);
      }
    }
  }

  return { chars, tableData, tableWidth: cols, tableHeight: rows };
}

export function renderGlyphAtlasCanvas(chars, glyphW = 36, glyphH = 54) {
  const canvas = document.createElement('canvas');
  canvas.width = chars.length * glyphW;
  canvas.height = glyphH;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = Math.round(glyphH * 0.78);
  ctx.font = `700 ${fontSize}px "JetBrains Mono", Consolas, "Courier New", monospace`;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') continue;
    ctx.fillText(ch, i * glyphW + glyphW * 0.5, glyphH * 0.52);
  }
  return canvas;
}
