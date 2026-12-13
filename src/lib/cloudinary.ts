import { t } from "./i18n";
import { OfflineError, SlowNetworkError, isOffline } from "./net-errors";
const CLOUD_NAME = "dnpc9cgta";
const UPLOAD_PRESET = "expense manager";

export type UploadResult = { url: string; publicId: string };

/** Unsigned upload straight to Cloudinary. Only the returned URL is stored. */
export function uploadToCloudinary(
  file: File | Blob,
  onProgress?: (percent: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (isOffline()) {
      reject(new OfflineError());
      return;
    }
    const form = new FormData();
    if (file instanceof File) {
      form.append("file", file);
    } else {
      form.append("file", file, "image.jpg");
    }
    form.append("upload_preset", UPLOAD_PRESET);
    form.append("folder", "expense-manager");

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({ url: data.secure_url as string, publicId: data.public_id as string });
        } else {
          reject(new Error(t("Upload failed. Please try again.")));
        }
      } catch {
        reject(new Error(t("Upload failed. Please try again.")));
      }
    };

    xhr.onerror = () =>
      reject(isOffline() ? new OfflineError() : new Error(t("Network problem. Check your connection and try again.")));
    // A dropped connection can leave an upload hanging: stop after 90 s with a clear message.
    xhr.timeout = 90_000;
    xhr.ontimeout = () => reject(new SlowNetworkError());
    xhr.send(form);
  });
}

/** Mobile-friendly delivery: auto format, auto quality, capped width. */
export function optimizedImage(url: string, width = 600) {
  if (!url.includes("/upload/")) return url;
  return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width},c_limit/`);
}
