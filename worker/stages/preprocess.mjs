let sharpMod = null;

async function getSharp() {
  if (!sharpMod) {
    const imported = await import('sharp');
    sharpMod = imported.default;
  }
  return sharpMod;
}

/**
 * 预处理图片：先按 EXIF 自动摆正，再按需顺时针旋转 90/180/270°，
 * 长边缩放到 2048 以内（不放大），输出 JPEG q85、尺寸与 Data URL。
 */
export async function normalizeImage(buffer, rotateDeg = 0) {
  const sharp = await getSharp();
  let pipeline = sharp(buffer).rotate();
  if (rotateDeg === 90 || rotateDeg === 180 || rotateDeg === 270) {
    pipeline = pipeline.rotate(rotateDeg);
  }
  const { data, info } = await pipeline
    .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  return {
    buffer: data,
    width: info.width,
    height: info.height,
    dataUrl: `data:image/jpeg;base64,${data.toString('base64')}`,
  };
}

/**
 * 按 0~1000 归一化坐标 [ymin, xmin, ymax, xmax] 外扩 padding 后裁切摆正图。
 */
export async function cropNormalizedImage(buffer, bbox, { padding = 0.02 } = {}) {
  const sharp = await getSharp();
  const meta = await sharp(buffer).metadata();
  const imgW = meta.width || 1;
  const imgH = meta.height || 1;

  const [ymin, xmin, ymax, xmax] = bbox.map((v) => Math.max(0, Math.min(1000, Number(v) || 0)));
  const padX = padding * 1000;
  const padY = padding * 1000;

  const x0 = Math.max(0, xmin - padX) / 1000;
  const y0 = Math.max(0, ymin - padY) / 1000;
  const x1 = Math.min(1000, xmax + padX) / 1000;
  const y1 = Math.min(1000, ymax + padY) / 1000;

  const left = Math.max(0, Math.min(imgW - 1, Math.floor(x0 * imgW)));
  const top = Math.max(0, Math.min(imgH - 1, Math.floor(y0 * imgH)));
  const right = Math.max(left + 1, Math.min(imgW, Math.ceil(x1 * imgW)));
  const bottom = Math.max(top + 1, Math.min(imgH, Math.ceil(y1 * imgH)));

  return sharp(buffer)
    .extract({ left, top, width: right - left, height: bottom - top })
    .jpeg({ quality: 85 })
    .toBuffer();
}
