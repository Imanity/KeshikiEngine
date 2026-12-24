const BLOCK = 2880;
const CARD = 80;

/** 读取单精度浮点的 FITS 图像；行的顺序与文件一致，无效像素为 NaN */
export function decodeFits(file: Buffer) {
  const header = new Map<string, string>();
  let position = 0;
  for (let key = ''; key !== 'END'; position += CARD) {
    const card = file.toString('latin1', position, position + CARD);
    key = card.slice(0, 8).trim();
    if (card[8] === '=') header.set(key, card.slice(10).split('/')[0].trim());
  }
  if (header.get('BITPIX') !== '-32') throw new Error(`不支持 BITPIX ${header.get('BITPIX')}`);
  const [scale, zero] = [Number(header.get('BSCALE') ?? 1), Number(header.get('BZERO') ?? 0)];
  const start = Math.ceil(position / BLOCK) * BLOCK;
  const pixels = new Float32Array(Number(header.get('NAXIS1')) * Number(header.get('NAXIS2')));
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = file.readFloatBE(start + i * 4) * scale + zero;
  return pixels;
}
