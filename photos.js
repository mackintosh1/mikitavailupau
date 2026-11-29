import { largeWidths } from "./photo-sizes.js";

const narrow = "(max-width: 600px)";
const compact = "(max-width: 900px)";
const short = "(max-width: 1200px) and (max-height: 520px) and (orientation: landscape)";
const path = (id, variant) => `assets/photos/${id}-${variant}.webp`;

export const compactLayout = matchMedia(`${compact}, ${short}`);
const coverSizes = `${short} min(34vw, 35svh), ${narrow} min(74vw, 40svh), ${compact} min(56vw, 42svh), min(21.46vw, 34.34svh)`;

export function setPhotoSource(image, id, sizes, quality = "standard") {
  image.sizes = sizes;
  const sources = [`${path(id, 480)} 480w`];
  if (quality !== "small") {
    sources.push(`${path(id, 960)} 960w`, `${path(id, 1400)} 1400w`);
  }
  if (quality === "full" && largeWidths[id]) {
    sources.push(`${path(id, "large")} ${largeWidths[id]}w`);
  }
  image.srcset = sources.join(", ");
  image.src = path(id, 480);
}

export function createPhoto(id, alt, { sizes = coverSizes, quality, loading = "lazy", priority = "auto" } = {}) {
  const image = new Image();
  image.alt = alt;
  image.loading = loading;
  image.fetchPriority = priority;
  image.decoding = "async";
  image.draggable = false;
  setPhotoSource(image, id, sizes, quality);
  return image;
}

export function photoAlt(project, index) {
  return project.alts?.[project.photos[index]] ?? `${project.title} — photograph ${index + 1}`;
}

export function prepareEditorialImages() {
  const sizes = {
    "surf-3": `${compact} 100vw, (min-aspect-ratio: 4/3) 113vh, 50vw`,
    "surf-21": `${compact} 100vw, (min-aspect-ratio: 4/3) 113vh, 42vw`,
    "gio-2": `${short} 100vw, ${compact} 100vw, 45vw`,
    "gio-11": `${short} min(42vw, 31svh), ${compact} min(42vw, 31svh), min(12vw, 20svh)`,
  };
  const images = [];
  for (const [id, imageSizes] of Object.entries(sizes)) {
    const image = document.querySelector(`[data-responsive="${id}"]`);
    if (!image) continue;
    setPhotoSource(image, id, imageSizes, id === "gio-11" ? "standard" : "full");
    images.push(image);
  }

  if (navigator.connection?.saveData) return;

  async function preloadHiddenImages() {
    for (const image of images) {
      if (image.loading !== "lazy" || !image.closest(".screen[hidden]")) continue;
      image.fetchPriority = "low";
      image.loading = "eager";
      await image.decode().catch(() => {});
    }
  }

  function schedulePreload() {
    if ("requestIdleCallback" in window) window.requestIdleCallback(preloadHiddenImages, { timeout: 1000 });
    else window.setTimeout(preloadHiddenImages, 250);
  }

  if (document.readyState === "complete") schedulePreload();
  else window.addEventListener("load", schedulePreload, { once: true });
}
