import { animate, canAnimate, flyPhoto, photoFrame } from "./motion.js";
import { createPhoto, photoAlt } from "./photos.js";
import { photoHash, twoDigits } from "./gallery.js";

const sizes = "(max-width: 900px) 95vw, (min-width: 1380px) 1280px, 93vw";

export function initViewer({ dismiss, change }) {
  const dialog = document.querySelector("#photo-viewer");
  const frame = dialog.querySelector(".viewer-current");
  const stage = dialog.querySelector(".viewer-stage");
  const count = dialog.querySelector(".viewer-count");
  const title = dialog.querySelector("#viewer-title");
  const rail = dialog.querySelector(".viewer-thumbnails");
  const close = dialog.querySelector(".viewer-close");
  let project;
  let index;
  let buttons = [];
  let activeImage;
  let request = 0;
  let touch;
  let closing = false;
  let warm = new Map();
  const thumbnailLayout = new ResizeObserver(() => {
    if (dialog.open && !closing) centerThumbnail("instant");
  });
  thumbnailLayout.observe(rail);

  function nextIndex(direction) {
    return (index + direction + project.photos.length) % project.photos.length;
  }

  function warmPhoto(number) {
    if (!warm.has(number)) {
      warm.set(number, createPhoto(project.photos[number], photoAlt(project, number), { sizes, quality: "full", loading: "eager" }));
    }
    return warm.get(number);
  }

  function warmAdjacent() {
    if (!dialog.open) return;
    const next = nextIndex(1);
    const previous = nextIndex(-1);
    for (const key of warm.keys()) {
      if (key !== index && key !== next && key !== previous) warm.delete(key);
    }
    if (navigator.connection?.saveData) return;
    warmPhoto(next);
    warmPhoto(previous);
  }

  function makeThumbnails() {
    if (buttons[0]) thumbnailLayout.unobserve(buttons[0]);
    buttons = project.photos.map((id, number) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "viewer-thumb";
      button.setAttribute("aria-label", `Photo ${number + 1} of ${project.photos.length}`);
      button.append(createPhoto(id, "", { quality: "small" }));
      button.addEventListener("click", () => change(photoHash(project, number)));
      return button;
    });
    rail.replaceChildren(...buttons);
    thumbnailLayout.observe(buttons[0]);
  }

  function updateThumbs() {
    for (const [number, button] of buttons.entries()) {
      if (number === index) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    centerThumbnail(canAnimate() ? "smooth" : "instant");
  }

  function centerThumbnail(behavior) {
    const current = buttons[index].getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    rail.scrollTo({
      left: rail.scrollLeft + current.left + current.width / 2 - bounds.left - bounds.width / 2,
      behavior,
    });
  }

  function readyImage(id, from, opened) {
    const image = warmPhoto(id);
    const commit = () => {
      if (id !== index || !dialog.open || request !== sequence) return;
      const prior = activeImage;
      activeImage = image;
      stage.replaceChildren(image);
      if (prior?.naturalWidth && prior !== image && canAnimate()) {
        stage.prepend(prior);
        animate(image, [{ opacity: 0 }, { opacity: 1 }], 200, 0, () => prior.remove());
      }
      if (opened && from?.ready && image.naturalWidth) {
        const bounds = frame.getBoundingClientRect();
        const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        flyPhoto(dialog, from, {
          x: bounds.left + (bounds.width - width) / 2,
          y: bounds.top + (bounds.height - height) / 2,
          width, height,
        }, { duration: 450, photo: image });
      }
      count.textContent = `${twoDigits(index + 1)}/${twoDigits(project.photos.length)}`;
      warmAdjacent();
    };
    const sequence = ++request;
    if (image.complete && image.naturalWidth) commit();
    else {
      if (opened && from?.ready) {
        const preview = new Image();
        preview.src = from.src;
        preview.alt = image.alt;
        stage.replaceChildren(preview);
      }
      image.decode().then(commit, () => {
        if (image.naturalWidth && request === sequence) commit();
        else if (dialog.open && request === sequence) {
          if (!stage.firstChild) stage.append(image);
          count.textContent = "Photo unavailable";
        }
      });
    }
  }

  function show(item, number, source) {
    const opened = !dialog.open;
    if (project !== item || opened) {
      project = item;
      warm = new Map();
      makeThumbnails();
      title.textContent = item.title;
    }
    index = number;
    if (opened) {
      stage.replaceChildren();
      activeImage = undefined;
      count.textContent = `${twoDigits(index + 1)}/${twoDigits(project.photos.length)}`;
      dialog.showModal();
      animate(rail, [{ opacity: 0, transform: "translate3d(0,-12px,0)" }, { opacity: 1, transform: "none" }], 280);
      animate(dialog.querySelector(".viewer-controls"), [{ opacity: 0 }, { opacity: 1 }], 280, 110);
    }
    updateThumbs();
    readyImage(number, source && photoFrame(source), opened);
  }

  function hide({ motion, restoreFocus }) {
    if (!dialog.open) return;
    request++;
    warm.clear();
    touch = undefined;
    const finish = () => {
      closing = false;
      dialog.classList.remove("is-closing");
      dialog.close();
      restoreFocus?.();
    };
    if (motion) {
      closing = true;
      dialog.classList.add("is-closing");
      animate(dialog, [{ opacity: 1 }, { opacity: 0 }], 215, 0, finish);
    } else finish();
  }

  function step(direction) {
    if (project && dialog.open && !closing) change(photoHash(project, nextIndex(direction)));
  }

  close.addEventListener("click", () => { if (!closing) dismiss(); });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!closing) dismiss();
  });
  dialog.querySelector(".photo-prev").addEventListener("click", () => step(-1));
  dialog.querySelector(".photo-next").addEventListener("click", () => step(1));
  dialog.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    step(event.key === "ArrowRight" ? 1 : -1);
    if (rail.contains(document.activeElement)) buttons[index]?.focus({ preventScroll: true });
  });
  frame.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" && event.isPrimary) {
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  }, { passive: true });
  frame.addEventListener("pointercancel", () => { touch = undefined; });
  frame.addEventListener("pointerup", (event) => {
    if (event.pointerId !== touch?.id) return;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    touch = undefined;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  return { show, hide, get open() { return dialog.open; } };
}
