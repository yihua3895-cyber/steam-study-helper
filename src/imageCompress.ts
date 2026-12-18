const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;
const SKIP_BELOW_BYTES = 500 * 1024;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法读取图片'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * 上传前压缩大图（如手机直出试卷照片）：
 * 限制最长边 1600px 并转为 JPEG，既减少超过 5MB 被拒的情况，也降低视觉模型识别耗时。
 */
export async function compressImage(file: File): Promise<File> {
  try {
    const img = await loadImage(file);
    const { naturalWidth: w, naturalHeight: h } = img;
    const needsResize = w > MAX_DIMENSION || h > MAX_DIMENSION;
    if (!needsResize && file.size <= SKIP_BELOW_BYTES) return file;

    const scale = needsResize ? MAX_DIMENSION / Math.max(w, h) : 1;
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // 铺白底，防止透明 PNG 转 JPEG 后背景变黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, JPEG_QUALITY);
    if (!blob) return file;
    if (!needsResize && blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  }
}
