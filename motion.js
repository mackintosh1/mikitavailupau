const preference = matchMedia("(prefers-reduced-motion: reduce)");
const easing = "cubic-bezier(.21,.7,.22,1)";
const running = new Map();
const flights = new Map();

export function canAnimate() {
  return !preference.matches && !document.hidden && "animate" in Element.prototype;
}

export function cancelMotion() {
  for (const [animation, clear] of running) {
    clear();
    animation.cancel();
  }
}

preference.addEventListener("change", () => {
  if (!canAnimate()) cancelMotion();
});

export function animate(element, frames, duration, delay = 0, done, curve = easing) {
  if (!canAnimate()) {
    done?.();
    return;
  }
  const animation = element.animate(frames, { duration, delay, easing: curve, fill: "both" });
  const clear = () => {
    if (!running.delete(animation)) return;
    done?.();
  };
  running.set(animation, clear);
  animation.addEventListener("finish", () => {
    clear();
    animation.cancel();
  }, { once: true });
  animation.addEventListener("cancel", clear, { once: true });
  return animation;
}

export function photoFrame(image) {
  const rect = image.getBoundingClientRect();
  const width = image.offsetWidth;
  const height = image.offsetHeight;
  const style = getComputedStyle(image);
  return {
    x: rect.left + (rect.width - width) / 2,
    y: rect.top + (rect.height - height) / 2,
    width,
    height,
    angle: parseFloat(style.getPropertyValue("--angle")) || 0,
    focus: style.objectPosition,
    src: image.currentSrc || image.src,
    ready: image.complete && image.naturalWidth > 0,
  };
}

function transformTo(from, to) {
  const x = to.x - from.x + (to.width - from.width) / 2;
  const y = to.y - from.y + (to.height - from.height) / 2;
  return `translate3d(${x}px,${y}px,0) rotate(${to.angle || 0}deg) scale(${to.width / from.width},${to.height / from.height})`;
}

export function flyPhoto(layer, from, to, { duration = 730, photo, via, appears = false } = {}) {
  if (!canAnimate() || !from.ready || !from.width || !to.width) return;
  if (Math.max(from.x, to.x) < -from.width || Math.min(from.x, to.x) >= innerWidth) return;

  const image = new Image();
  image.className = "flying-photo";
  image.alt = "";
  image.setAttribute("aria-hidden", "true");
  Object.assign(image.style, {
    left: `${from.x}px`, top: `${from.y}px`, width: `${from.width}px`,
    height: `${from.height}px`, objectPosition: from.focus,
  });
  image.src = from.src;
  layer.append(image);
  const frames = [{
    transform: transformTo(from, from), opacity: appears ? 0 : 1, easing: via ? easing : "linear",
  }];
  if (via) {
    const lifted = transformTo(from, via);
    frames.push({ transform: lifted, offset: .35, opacity: appears ? 0 : 1, easing });
    if (appears) frames.push({ transform: lifted, offset: .351, opacity: 1, easing });
  }
  frames.push({ transform: transformTo(from, to), opacity: 1 });
  photo?.classList.add("motion-hidden");
  if (photo) flights.set(photo, image);
  animate(image, frames, duration, 0, () => {
    image.remove();
    if (flights.get(photo) === image) {
      photo.classList.remove("motion-hidden");
      flights.delete(photo);
    }
  }, via ? "linear" : easing);
}

export function reveal(element, { duration = 560, delay = 0 } = {}) {
  return animate(element, [
    { transform: "translate3d(0,140%,0)", opacity: 0 },
    { transform: "translate3d(0,125%,0)", opacity: 1, offset: .1 },
    { transform: "translate3d(0,0,0)", opacity: 1 },
  ], duration, delay);
}

export function enterHome(home, introOverlay, imagesReady, onReady) {
  if (!canAnimate()) {
    onReady();
    return;
  }
  const lines = [...home.querySelectorAll(".title-line > span")];
  const photos = [...home.querySelectorAll(".hero-photo")].reverse();
  introOverlay.hidden = false;
  home.inert = true;
  const counter = introOverlay.firstElementChild;
  const points = [[0, 0], [240, 10], [720, 26], [1200, 44], [1650, 54], [1920, 55], [2350, 64], [2860, 80], [3340, 94], [3680, 100]];
  const start = performance.now();
  let ready = false;
  imagesReady.then(() => { ready = true; });
  let handle;
  let stopped = false;
  const clearOverlay = () => {
    cancelAnimationFrame(handle);
    introOverlay.hidden = true;
    home.inert = false;
  };
  const finish = () => {
    home.classList.remove("intro-running");
    if (!stopped && !home.hidden) onReady();
  };
  home.classList.add("intro-running");

  function tick(now) {
    if (!canAnimate()) {
      clearOverlay();
      finish();
      return;
    }
    const elapsed = Math.max(0, now - start);
    let percent = 100;
    const next = points.findIndex((point) => point[0] > elapsed);
    if (next > 0) {
      const [time, value] = points[next - 1];
      const [nextTime, nextValue] = points[next];
      percent = value + (nextValue - value) * (elapsed - time) / (nextTime - time);
    }
    if (!ready && elapsed < 4500) percent = Math.min(percent, 99);
    const label = `${Math.round(percent)}%`;
    if (counter.textContent !== label) counter.textContent = label;
    const rise = Math.min(1, elapsed / 1250);
    counter.style.setProperty("--counter-y", `${70 * (1 - rise) ** 2}px`);
    counter.style.setProperty("--counter-line", `${rise}`);
    if (elapsed < 3870 || (!ready && elapsed < 4500)) {
      handle = requestAnimationFrame(tick);
      return;
    }
    animate(counter, [{ opacity: 1 }, { opacity: 0 }], 190, 0, () => {
      clearOverlay();
      if (stopped || home.hidden) return;
      if (!canAnimate()) {
        finish();
        return;
      }
      const front = photos[0];
      animate(front, [{ clipPath: "inset(0 50%)" }, { clipPath: "inset(0)" }], 340);
      photos.slice(1).forEach((photo, index) => {
        animate(photo, [{ transform: "none", opacity: 0 }, { transform: getComputedStyle(photo).transform, opacity: 1 }],
          480, 260 + index * 85);
      });
      const title = lines.map((line, index) => reveal(line, { delay: [760, 840, 950][index] }));
      title.at(-1).finished.then(finish, finish);
      animate(home.querySelector(".home-role"), [{ opacity: 0 }, { opacity: 1 }], 330, 1090);
      animate(home.querySelector(".screen-footer"), [{ opacity: 0 }, { opacity: 1 }], 330, 1090);
    });
  }
  handle = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    clearOverlay();
    home.classList.remove("intro-running");
  };
}

