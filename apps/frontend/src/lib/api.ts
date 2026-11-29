const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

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

export async function fetchAuthUrl(): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/google/url`);
  if (!response.ok) {
    throw new Error("Failed to fetch auth URL");
  }
  const data = (await response.json()) as { url: string; code_verifier: string };
  sessionStorage.setItem("oauth_code_verifier", data.code_verifier);
  return data.url;
}

export async function exchangeCode(code: string): Promise<{ access_token: string; email: string }> {
  const code_verifier = sessionStorage.getItem("oauth_code_verifier") ?? "";
  sessionStorage.removeItem("oauth_code_verifier");
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/google/callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier }),
  });
  if (!response.ok) {
    throw new Error("Failed to exchange auth code");
  }
  return response.json() as Promise<{ access_token: string; email: string }>;
}
