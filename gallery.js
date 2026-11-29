import { series } from "./series.js";
import { compactLayout as compact, createPhoto, photoAlt } from "./photos.js";
import { animate, canAnimate, flyPhoto, photoFrame, reveal } from "./motion.js";

export const twoDigits = (number) => String(number).padStart(2, "0");
export const seriesHash = (project) => `#gallery/${project.slug}`;
export const photoHash = (project, number) => `${seriesHash(project)}/${number + 1}`;

export function initGallery(navigate) {
  const screen = document.querySelector("#gallery");
  const track = screen.querySelector(".gallery-track");
  const heading = screen.querySelector(".gallery-heading");
  const title = heading.querySelector("h2");
  const total = heading.querySelector(".gallery-total");
  const view = screen.querySelector(".project-view");
  const projectScroll = view.querySelector(".project-scroll");
  const projectPhotos = view.querySelector(".project-photos");
  const projectCount = view.querySelector(".project-count");
  const close = screen.querySelector(".project-close");
  const previous = screen.querySelector("#gallery-prev");
  const next = screen.querySelector("#gallery-next");
  const storedScroll = new Map();
  let project;
  let galleryPosition;
  let frame = 0;

  const startsNearGallery = !location.hash || /^#(home|gallery)(\/|$)/.test(location.hash);
  const cards = series.map((item) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.className = "series-card";
    link.href = seriesHash(item);
    const media = document.createElement("span");
    media.className = "series-image";
    media.style.setProperty("--photo-focus", item.focus || "center");
    const image = createPhoto(item.cover, "", { loading: startsNearGallery ? "eager" : "lazy", priority: "low" });
    image.dataset.photo = item.cover;
    media.append(image);
    media.insertAdjacentHTML("beforeend", '<span class="gallery-plus" aria-hidden="true"><svg><use href="#icon-plus"/></svg></span>');
    const caption = document.createElement("span");
    caption.className = "series-caption";
    caption.textContent = item.title;
    const count = document.createElement("span");
    count.className = "series-count";
    count.textContent = `${twoDigits(item.photos.length)} images`;
    link.append(media, caption, count);
    li.append(link);
    return { li, link, media, image, caption, count };
  });
  track.append(...cards.map((card) => card.li));
  const byProject = (item) => cards[series.indexOf(item)];

  function offsetFor(card, center) {
    const bounds = track.getBoundingClientRect();
    const child = card.li.getBoundingClientRect();
    const edge = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    return track.scrollLeft + child.left - bounds.left - (center ? (bounds.width - child.width) / 2 : edge);
  }

  function cardStep() {
    return cards[1].li.offsetLeft - cards[0].li.offsetLeft;
  }

  function nearest(step = cardStep()) {
    return step ? Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / step))) : 0;
  }

  function syncControls() {
    if (screen.hidden) return;
    const current = project ? series.indexOf(project) : nearest();
    previous.disabled = project ? current === 0 : track.scrollLeft <= 2;
    next.disabled = project ? current === cards.length - 1
      : track.scrollWidth - track.clientWidth - track.scrollLeft <= 2;
    for (const [index, card] of cards.entries()) {
      const selected = compact.matches && !project && index === current;
      if (selected) card.link.setAttribute("aria-current", "true");
      else card.link.removeAttribute("aria-current");
    }
  }

  function scrollToCard(index, behavior = "instant") {
    const card = cards[Math.max(0, Math.min(index, cards.length - 1))];
    track.scrollTo({ left: offsetFor(card, compact.matches), behavior });
  }

  function centerProject(item) {
    const card = byProject(item);
    const countLabel = `${twoDigits(item.photos.length)} images`;
    const label = compact.matches ? `${item.title} · ${countLabel}` : countLabel;
    if (projectCount.textContent !== label) projectCount.textContent = label;
    if (compact.matches) {
      track.scrollTo({ left: offsetFor(card, true), behavior: "instant" });
      view.style.removeProperty("--project-left");
      view.classList.remove("count-before");
      return;
    }
    let rect = card.li.getBoundingClientRect();
    const edge = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    if (rect.left < edge - 1 || rect.right > screen.clientWidth + 1) {
      track.scrollTo({ left: offsetFor(card, true), behavior: "instant" });
      rect = card.li.getBoundingClientRect();
    }
    const width = rect.width;
    const x = Math.max(edge, Math.min(rect.left, screen.clientWidth - width - edge));
    view.style.setProperty("--project-left", `${x}px`);
    const available = screen.clientWidth - x - width - edge;
    const gap = screen.clientWidth * .017;
    view.classList.toggle("count-before", gap + projectCount.offsetWidth > available);
  }

  function step(direction) {
    if (project) {
      const item = series[series.indexOf(project) + direction];
      if (item) navigate(seriesHash(item), { replace: true });
      return;
    }
    const width = cards[0].li.offsetWidth;
    const increment = compact.matches ? 1 : Math.max(1, Math.floor(track.clientWidth / cardStep()));
    // The rail can stop at a fractional card when it reaches either edge.
    const last = track.scrollWidth - track.clientWidth;
    if (direction > 0 && last - track.scrollLeft < width) {
      track.scrollTo({ left: last, behavior: canAnimate() ? "smooth" : "instant" });
    } else {
      scrollToCard(nearest() + direction * increment, canAnimate() ? "smooth" : "instant");
    }
  }

  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  track.addEventListener("scroll", () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (screen.hidden) return;
      if (!project && (!galleryPosition || galleryPosition.step === cardStep())) rememberRail();
      syncControls();
    });
  }, { passive: true });
  track.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const current = cards.findIndex((card) => card.link === document.activeElement);
    const from = current >= 0 ? current : nearest();
    const to = Math.max(0, Math.min(cards.length - 1, from + (event.key === "ArrowRight" ? 1 : -1)));
    cards[to].link.focus({ preventScroll: true });
    scrollToCard(to, canAnimate() ? "smooth" : "instant");
  });

  function remember() {
    if (screen.hidden) return;
    if (project) storedScroll.set(project.slug, projectScroll.scrollTop);
    else rememberRail();
  }

  function rememberRail() {
    const step = cardStep();
    galleryPosition = { left: track.scrollLeft, width: track.clientWidth, index: nearest(step), step };
  }

  function restoreRail() {
    if (galleryPosition?.width === track.clientWidth && galleryPosition.step === cardStep()) track.scrollLeft = galleryPosition.left;
    else if (galleryPosition) scrollToCard(galleryPosition.index);
    else scrollToCard(compact.matches ? 1 : 0);
    rememberRail();
  }

  function showOverview({ motion = true } = {}) {
    const former = project;
    const selected = former && byProject(former);
    if (former) remember();
    const firstPhoto = projectPhotos.firstElementChild?.firstElementChild;
    const outward = motion && former && firstPhoto && firstPhoto.getBoundingClientRect().bottom > 0
      ? photoFrame(firstPhoto) : null;
    project = undefined;
    screen.classList.remove("is-series");
    track.inert = false;
    view.hidden = true;
    close.hidden = true;
    if (former) projectPhotos.replaceChildren();
    selected?.media.classList.remove("is-selected");
    title.textContent = "Gallery";
    title.classList.remove("is-project-title");
    total.textContent = twoDigits(cards.length);
    restoreRail();
    syncControls();

    if (motion && former) {
      if (outward) flyPhoto(screen, outward, photoFrame(selected.image), { duration: 670, photo: selected.image });
      for (const card of cards) {
        if (card === selected) continue;
        animate(card.media, [{ transform: compact.matches ? "scale(.94)" : "scale(.5)", opacity: .38 }, { transform: "scale(1)", opacity: 1 }], 550);
      }
      animateHeading(565);
      revealCaptions(100);
    }
  }

  function showProject(item, { motion = true } = {}) {
    if (project === item) {
      centerProject(item);
      return;
    }
    if (project) remember();
    if (!project) restoreRail();
    const fromOverview = !project;
    project = item;
    view.hidden = false;
    centerProject(item);
    const selected = byProject(item);
    selected.media.classList.remove("is-selected");
    // On project-to-project moves, the source is the shrunken image on the rail.
    const source = photoFrame(selected.image);
    if (!fromOverview && source.width) {
      const scale = compact.matches ? .94 : .5;
      source.x += source.width * (1 - scale) / 2;
      source.y += source.height * (1 - scale) / 2;
      source.width *= scale;
      source.height *= scale;
    }
    for (const card of cards) card.media.classList.toggle("is-selected", card === selected);
    const ordered = item.sequence || [item.cover, ...item.photos.filter((id) => id !== item.cover)];
    projectPhotos.replaceChildren(...ordered.map((id, order) => {
      const index = item.photos.indexOf(id);
      const link = document.createElement("a");
      link.className = "project-photo";
      link.href = photoHash(item, index);
      link.dataset.index = index;
      if (order === 0) link.style.setProperty("--photo-focus", item.focus || "center");
      link.append(createPhoto(id, photoAlt(item, index), { quality: "full", loading: order < 2 ? "eager" : "lazy" }));
      return link;
    }));
    title.textContent = item.title;
    title.classList.add("is-project-title");
    title.style.setProperty("--title-scale", Math.min(1, 19.5 / item.title.length));
    total.textContent = twoDigits(item.photos.length);
    close.hidden = false;
    track.inert = true;
    screen.classList.add("is-series");
    projectScroll.scrollTop = storedScroll.get(item.slug) || 0;
    syncControls();

    if (motion) {
      const first = projectPhotos.firstElementChild.firstElementChild;
      if (!projectScroll.scrollTop) {
        flyPhoto(screen, source, photoFrame(first), { duration: 715, photo: first });
      }
      if (fromOverview) {
        for (const card of cards) {
          if (card === selected) continue;
          animate(card.media, [{ transform: "scale(1)", opacity: 1 },
            { transform: compact.matches ? "scale(.94)" : "scale(.5)", opacity: compact.matches ? .55 : .38 }], 645);
        }
      }
      [...projectPhotos.children].slice(1, 3).forEach((link, index) => {
        animate(link, [{ transform: "translate3d(0,48px,0)", opacity: 0 }, { transform: "none", opacity: 1 }], 590, 130 + index * 85);
      });
      animateHeading(620, 110);
      animate(projectCount, [{ opacity: 0 }, { opacity: 1 }], 350, 270);
    }
  }

  function animateHeading(duration, delay = 0) {
    for (const item of [total, title]) {
      animate(item, [{ clipPath: "inset(0 0 100%)", transform: "translate3d(0,26px,0)" },
        { clipPath: "inset(0)", transform: "none" }], duration, delay);
    }
  }

  function revealCaptions(delay) {
    for (const card of cards.filter(({ li }) => {
      const rect = li.getBoundingClientRect();
      return rect.right > 0 && rect.left < screen.clientWidth;
    })) {
      const frames = [{ opacity: 0, transform: "translate3d(0,10px,0)" }, { opacity: 1, transform: "none" }];
      animate(card.caption, frames, 330, delay);
      animate(card.count, frames, 330, delay + 55);
    }
  }

  function visiblePhotos() {
    return new Map(cards.map(({ image }) => [image.dataset.photo, photoFrame(image)]));
  }

  function enterFromHome(photos) {
    const front = photos.get("portrait-2");
    if (front) {
      const targets = cards.map(({ image }) => photoFrame(image));
      const liftTop = targets[0].y;
      const stackOrder = ["nazare-2", "gio-11", "portrait-2"];
      const lead = stackOrder.map((id) => cards.findIndex(({ image }) => image.dataset.photo === id));
      const other = cards.map((_, index) => index).filter((index) => !lead.includes(index));
      for (const index of [...other, ...lead]) {
        const { image, media } = cards[index];
        const to = targets[index];
        const visible = to.x < innerWidth && to.x + to.width > 0;
        const known = photos.get(image.dataset.photo);
        if (!visible && !known) continue;
        const from = known || { ...front, angle: 10 + index * 2, src: to.src, ready: to.ready };
        const via = { ...from, y: liftTop, angle: 0, width: to.width, height: to.height, x: front.x };
        if (from.ready) {
          flyPhoto(screen, from, to, {
            duration: 1010 + Math.min(index, 5) * 33, via, photo: visible ? image : undefined,
            appears: !known,
          });
        } else if (visible) {
          animate(media, [{ opacity: 0 }, { opacity: 1 }], 280, 790);
        }
      }
    }
    revealCaptions(765);
    animateHeading(485, 725);
    animate(screen.querySelector(".gallery-controls"), [{ opacity: 0 }, { opacity: 1 }], 295, 800);
  }

  let resizeFrame = 0;
  const resize = () => {
    if (screen.hidden || resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (screen.hidden) return;
      if (project) centerProject(project);
      else restoreRail();
      syncControls();
    });
  };
  window.addEventListener("resize", resize);
  compact.addEventListener("change", resize);
  return {
    showOverview, showProject, enterFromHome, visiblePhotos, remember,
    restoreProjectScroll() {
      if (project) projectScroll.scrollTo({ top: storedScroll.get(project.slug) || 0, behavior: "instant" });
    },
    linkForPhoto: (index) => projectPhotos.querySelector(`[data-index="${index}"]`),
    linkForProject: (item) => byProject(item).link,
  };
}
