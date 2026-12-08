export function fileToBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}

export async function resizeImageForUpload(
  file: File,
  maxDimension = 1000
): Promise<string> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return fileToBase64(file);
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = Math.max(bitmap.width, bitmap.height);
    if (maxSide <= maxDimension && file.size <= 350_000) {
      bitmap.close();
      return fileToBase64(file);
    }
    const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return fileToBase64(file);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.88);
  } catch {
    return fileToBase64(file);
  }
}
