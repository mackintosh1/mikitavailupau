import { series } from "./series.js";
import { compactLayout as compact, prepareEditorialImages } from "./photos.js";
import { animate, canAnimate, cancelMotion, enterHome, flyPhoto, photoFrame, reveal } from "./motion.js";
import { initGallery, seriesHash, twoDigits } from "./gallery.js";
import { initViewer } from "./viewer.js";

const screens = new Map([...document.querySelectorAll(".screen")].map((screen) => [screen.id, screen]));
const root = document.documentElement;
const home = screens.get("home");
const galleryScreen = screens.get("gallery");
const intro = document.querySelector(".intro");
const menu = document.querySelector("#site-menu");
const openMenu = document.querySelector(".menu-trigger");
const heroImages = [...home.querySelectorAll(".hero-photo")];
const gallery = initGallery(navigate);
const viewer = initViewer({ dismiss: closeViewer, change: (hash) => navigate(hash, { replace: true }) });
const bySlug = new Map(series.map((project) => [project.slug, project]));
let current;
let finishIntro;
let leaveEditorial;

prepareEditorialImages();
document.querySelector(".menu-count").textContent = `(${twoDigits(series.length)})`;
history.scrollRestoration = "manual";

function readLocation() {
  const [section, slug, photo] = location.hash.slice(1).split("/");
  if (!screens.has(section)) return { section: "home" };
  const project = section === "gallery" && bySlug.get(slug);
  if (!project) return { section };
  const index = /^\d+$/.test(photo) ? Number(photo) - 1 : -1;
  return { section, project, photo: index >= 0 && index < project.photos.length ? index : undefined };
}

function navigate(hash, { replace = false } = {}) {
  if (location.hash === hash || (!location.hash && hash === "#home")) {
    if (hash === "#home" && finishIntro) {
      finishIntro();
      finishIntro = undefined;
      cancelMotion();
    }
    closeMenu(false);
    return;
  }
  const from = replace ? history.state?.portfolioFrom : location.hash || "#home";
  history[replace ? "replaceState" : "pushState"]({ portfolioFrom: from }, "", hash);
  renderRoute();
}

function goBackTo(hash) {
  if (history.state?.portfolioFrom === hash) history.back();
  else navigate(hash, { replace: true });
}

function closeViewer() {
  if (current.project) goBackTo(seriesHash(current.project));
}

function updatePageInfo(route) {
  root.dataset.route = route.section;
  const label = route.project?.title || (route.section === "home" ? "Photography" : route.section[0].toUpperCase() + route.section.slice(1));
  document.title = `Mikita Vailupau — ${label}`;
  for (const link of document.querySelectorAll(".desktop-nav a, .menu-links a, .home-link")) {
    if (link.hash === `#${route.section}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function editorialArrival(screen) {
  const images = [...screen.querySelectorAll(".photo-mask img")];
  const arrival = new AbortController();
  const { signal } = arrival;
  const copy = screen.querySelector(".split-copy, .instagram-heading, .contact-layout");
  if (copy) animate(copy, [{ opacity: 0, transform: "translate3d(0,16px,0)" }, { opacity: 1, transform: "none" }], 400, 145);

  for (const [index, image] of images.entries()) {
    image.fetchPriority = "high";
    image.loading = "eager";
    if (!canAnimate()) continue;

    image.classList.add("motion-hidden");
    const revealImage = () => {
      if (signal.aborted) return;
      image.classList.remove("motion-hidden");
      if (!image.naturalWidth) return;
      if (index === 0) {
        animate(image, [
          { clipPath: "inset(100% 0 0)", transform: "scale(1.035)" },
          { clipPath: "inset(0)", transform: "scale(1)" },
        ], 675);
      } else {
        animate(image, [{ opacity: 0 }, { opacity: 1 }], 300);
      }
    };
    const decodeImage = () => image.decode().then(revealImage, () => {
      if (signal.aborted) return;
      // A viewport change can select a different srcset candidate during decoding.
      if (!image.complete) {
        image.addEventListener("load", decodeImage, { once: true, signal });
        image.addEventListener("error", revealImage, { once: true, signal });
      } else revealImage();
    });
    decodeImage();
  }

  return () => {
    arrival.abort();
    for (const image of images) image.classList.remove("motion-hidden");
  };
}

function revealHome(fromGallery) {
  const available = fromGallery ? gallery.visiblePhotos() : new Map();
  for (const photo of heroImages) {
    const from = available.get(photo.dataset.photo);
    if (from?.ready && from.x + from.width > 0 && from.x < innerWidth) {
      flyPhoto(home, from, photoFrame(photo), { duration: 640, photo });
    } else {
      animate(photo, [{ opacity: 0 }, { opacity: 1 }], 300, 130);
    }
  }
  for (const [index, line] of [...home.querySelectorAll(".title-line > span")].entries()) {
    reveal(line, { duration: 480, delay: [90, 135, 210][index] });
  }
}

function renderRoute({ initial = false } = {}) {
  const route = readLocation();
  const old = current;
  if (old && old.section === route.section && old.project === route.project && old.photo === route.photo) return;
  const titleIsEntering = home.classList.contains("intro-running");
  finishIntro?.();
  finishIntro = undefined;
  leaveEditorial?.();
  leaveEditorial = undefined;
  cancelMotion();
  closeMenu(false);

  const screen = screens.get(route.section);
  const switchingScreen = old?.section !== route.section;
  const heroDeparture = old?.section === "home" && screen === galleryScreen && !route.project;
  const fromViewer = viewer.open && route.photo === undefined;
  const galleryReturn = old?.project && route.section === "gallery" && !route.project;
  const hero = heroDeparture && canAnimate() ? new Map(heroImages.map((image) => [image.dataset.photo, photoFrame(image)])) : null;

  if (switchingScreen && old?.section === "gallery" && !fromViewer) gallery.remember();
  if (old?.project && old.project === route.project && old.photo === undefined && route.photo !== undefined) {
    gallery.remember();
  }


  const outgoingTitle = !titleIsEntering && hero?.size && home.querySelector(".home-title").cloneNode(true);
  if (outgoingTitle) {
    outgoingTitle.removeAttribute("id");
    outgoingTitle.setAttribute("aria-hidden", "true");
    outgoingTitle.classList.add("outgoing-title");
    galleryScreen.append(outgoingTitle);
  }
  if (switchingScreen || initial) {
    screen.hidden = false;
    if (old && screen === home) revealHome(old.section === "gallery" && !old.project);
    for (const panel of screens.values()) panel.hidden = panel !== screen;
  }

  if (screen === galleryScreen) {
    if (route.project) gallery.showProject(route.project, { motion: !initial && route.photo === undefined });
    else gallery.showOverview({ motion: Boolean(galleryReturn) });
    if (hero) gallery.enterFromHome(hero);
    else if (switchingScreen && !initial && !route.project) gallery.enterFromHome(new Map());
    if (outgoingTitle) {
      animate(outgoingTitle, [{ transform: "none", clipPath: "inset(0)" },
        { transform: "translate3d(0,-68px,0)", clipPath: "inset(100% 0 0)" }], 345, 0, () => outgoingTitle.remove());
    }
  } else if (switchingScreen && !initial && screen !== home) {
    leaveEditorial = editorialArrival(screen);
  }

  current = route;
  updatePageInfo(route);
  if (route.photo !== undefined) {
    viewer.show(route.project, route.photo, initial ? null : gallery.linkForPhoto(route.photo)?.firstElementChild);
  } else if (!initial) {
    const target = fromViewer && route.project === old.project ? gallery.linkForPhoto(old.photo)
      : galleryReturn ? gallery.linkForProject(old.project) : screen;
    const restoreFocus = () => {
      target?.focus({ preventScroll: true });
      if (fromViewer && route.project === old.project) gallery.restoreProjectScroll();
    };
    if (fromViewer) viewer.hide({ motion: route.project === old.project, restoreFocus });
    else if (old?.project && route.project && document.activeElement.closest(".gallery-controls")) return;
    else restoreFocus();
  }
}

let closingMenu = false;
function closeMenu(motion) {
  if (!menu.open || (motion && closingMenu)) return;
  const close = () => {
    closingMenu = false;
    if (menu.open) menu.close();
    openMenu.setAttribute("aria-expanded", "false");
  };
  if (motion) {
    closingMenu = true;
    animate(menu.querySelector(".menu-links"), [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: "translate3d(0,-12px,0)" },
    ], 180, 0, close);
  } else close();
}

openMenu.addEventListener("click", () => {
  if (menu.open) return;
  if (finishIntro) {
    finishIntro();
    finishIntro = undefined;
    cancelMotion();
  }
  menu.showModal();
  openMenu.setAttribute("aria-expanded", "true");
  animate(menu, [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }], 375);
});
menu.querySelector(".menu-close").addEventListener("click", () => closeMenu(true));
menu.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeMenu(true);
});
compact.addEventListener("change", () => {
  if (!compact.matches) closeMenu(false);
});
document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href^='#']");
  if (!link) return;
  event.preventDefault();
  if (link.classList.contains("project-close")) goBackTo("#gallery");
  else navigate(link.hash);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.defaultPrevented && !viewer.open && !menu.open && current?.project) {
    goBackTo("#gallery");
  }
});
window.addEventListener("popstate", () => renderRoute());
window.addEventListener("hashchange", () => renderRoute());

function playedIntro() {
  try {
    const played = sessionStorage.getItem("mv-intro-v3");
    sessionStorage.setItem("mv-intro-v3", "1");
    return Boolean(played);
  } catch {
    return false;
  }
}

renderRoute({ initial: true });

function startHomeIntro() {
  const coverImages = document.querySelectorAll(".series-image img");
  const images = [...heroImages, ...[...coverImages].slice(0, 5)];
  const firstImages = Promise.allSettled(images.map((image) => image.decode()));
  let advance;
  function holdTitle() {
    if (document.hidden) {
      document.addEventListener("visibilitychange", holdTitle, { once: true });
      return;
    }
    advance = window.setTimeout(() => {
      if (document.hidden) holdTitle();
      else navigate("#gallery");
    }, 1050);
  }
  const stopAnimation = enterHome(home, intro, firstImages, holdTitle);
  return () => {
    window.clearTimeout(advance);
    document.removeEventListener("visibilitychange", holdTitle);
    stopAnimation?.();
  };
}

if (current.section === "home" && !playedIntro()) finishIntro = startHomeIntro();
