const LONGEST_SIDE = 1280;

/** Shrinks any picture the browser can open to a small JPEG, with the rotation of phone photos applied. */
export async function toThumbnail(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || LONGEST_SIDE) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || LONGEST_SIDE) * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error())), 'image/jpeg', 0.86));
  } catch {
    throw new Error('This picture cannot be opened. Use a JPG or PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
