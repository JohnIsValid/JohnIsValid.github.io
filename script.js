const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const hero = $(".hero");
const header = $(".site-header");
const menu = $(".menu-button");
const navLinks = $$(".nav-links a");
const sections = navLinks.map((link) => $(link.hash));

const timeFormat = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Shanghai",
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "full", timeZone: "Asia/Shanghai",
});

function updateTime() {
  const display = $("#beijing-time");
  const now = new Date();
  display.textContent = timeFormat.format(now);
  display.dateTime = now.toISOString();
  display.title = dateFormat.format(now);
}
updateTime();
setInterval(updateTime, 1000);

function setMenu(open) {
  header.classList.toggle("open", open);
  menu.setAttribute("aria-expanded", open);
}

menu.addEventListener("click", (event) => {
  setMenu(!header.classList.contains("open"));
  if (event.detail === 0 && header.classList.contains("open")) navLinks[0].focus();
});
document.addEventListener("click", (event) => {
  if (!menu.contains(event.target)) setMenu(false);
});
header.addEventListener("focusout", (event) => {
  if (!header.contains(event.relatedTarget)) setMenu(false);
});

function updateNavigation() {
  const marker = header.offsetHeight + 36;
  const last = sections.length - 1;
  const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  let active = last;
  while (active > 0 && sections[active].getBoundingClientRect().top > marker) active--;

  // Short sections at the end can be in view together.
  if (atBottom) {
    const requested = navLinks.findIndex((link) => link.hash === location.hash);
    active = requested === last - 1 && sections[requested].getBoundingClientRect().top >= marker - 40
      ? requested : last;
  }
  if (!navLinks[active].hasAttribute("aria-current")) {
    navLinks.forEach((link) => link.removeAttribute("aria-current"));
    navLinks[active].setAttribute("aria-current", "location");
  }
  header.classList.toggle("solid", scrollY > 32);
  header.classList.toggle("past-hero", scrollY > hero.offsetHeight - 120);
}

window.addEventListener("scroll", updateNavigation, { passive: true });
window.addEventListener("hashchange", updateNavigation);
new ResizeObserver(updateNavigation).observe(document.body);
updateNavigation();

// Recalculate stops on demand: filters, expanded articles and zoom can change
// a section's height. Long sections get extra stops before the next heading.
function wheelStops() {
  const bar = header.getBoundingClientRect().height;
  const view = document.documentElement.clientHeight;
  const max = document.documentElement.scrollHeight - view;
  const step = Math.max(1, view - bar - 16);
  const starts = sections.map((section) =>
    Math.max(0, section.getBoundingClientRect().top + scrollY - bar)
  );
  const stops = [];
  starts.forEach((start, index) => {
    const end = index === sections.length - 1 ? max : starts[index + 1] + bar - view;
    const hash = navLinks[index].hash;
    stops.push({ top: Math.min(start, max), hash });
    // Space the extra stops evenly so the last turn isn't just a few pixels.
    const overflow = end - start;
    if (overflow < 24) return;
    const turns = Math.ceil(overflow / step);
    for (let i = 1; i <= turns; i++) {
      stops.push({ top: start + overflow * i / turns, hash });
    }
  });
  return stops;
}

let lastWheel = -Infinity;
let lastTurn = -Infinity;
window.addEventListener("wheel", (event) => {
  if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

  event.preventDefault();
  const now = performance.now();
  const momentum = now - lastWheel < 150;
  lastWheel = now;
  if (momentum || now - lastTurn < 550) return;

  const stops = wheelStops();
  const next = event.deltaY > 0
    ? stops.find((stop) => stop.top > scrollY + 2)
    : stops.reverse().find((stop) => stop.top < scrollY - 2);
  if (!next) return;

  lastTurn = now;
  setMenu(false);
  setPanel(false);
  if (location.hash !== next.hash) history.replaceState(history.state, "", next.hash);
  window.scrollTo({ top: next.top });
}, { passive: false });

// Manual world selection. Vertical touch gestures still scroll natively.
const scenes = $$(".landscape");
let currentScene = 0;
function changeScene(direction) {
  scenes[currentScene].classList.remove("active");
  currentScene = (currentScene + direction + scenes.length) % scenes.length;
  const scene = scenes[currentScene];
  scene.classList.add("active");
  $(".world-number").textContent = "WORLD " + String(currentScene + 1).padStart(2, "0");
  $(".world-name").textContent = scene.dataset.name;
}

$(".prev").addEventListener("click", () => changeScene(-1));
$(".next").addEventListener("click", () => changeScene(1));
let gesture;
hero.addEventListener("touchstart", (event) => {
  gesture = event.touches.length === 1 && !event.target.closest("a,button,input,.music-panel")
    ? event.touches[0] : null;
}, { passive: true });
hero.addEventListener("touchend", (event) => {
  if (!gesture) return;
  const finger = event.changedTouches[0];
  const dx = finger.clientX - gesture.clientX;
  const dy = finger.clientY - gesture.clientY;
  if (Math.abs(dx) > Math.max(54, 1.6 * Math.abs(dy))) changeScene(dx < 0 ? 1 : -1);
  gesture = null;
});

function setupFireflies() {
  const canvas = $(".fireflies");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scenery = $(".scenery");
  const motes = Array.from({ length: Math.min(58, Math.ceil(innerWidth / 19)) }, () => ({
    x: Math.random(), y: Math.random(), speed: 3 + Math.random() * 8,
  }));
  const sparks = [];
  let frame;
  let last = 0;
  let visible = false;

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < 32) return;
    last = now;
    const t = now / 1000;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = ["#ffda6b", "#8effdf", "#ffb4ff"][currentScene];
    for (const mote of motes) {
      const x = Math.round(width * mote.x + 11 * Math.sin(t * .4 + mote.speed));
      const y = Math.round((height * mote.y - t * mote.speed) % height + height) % height;
      const light = .5 + .5 * Math.sin(t * 1.5 + mote.x * 143);
      ctx.globalAlpha = light * (y < height / 2 || y > height * .88 ? .34 : .75);
      const size = mote.speed > 8 ? 2 : 1;
      ctx.fillRect(x, y, size, size);
      if (light > .94 && size === 2) {
        ctx.fillRect(x - 2, y, 6, 1);
        ctx.fillRect(x, y - 2, 1, 6);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      const age = (now - s.time) / 700;
      if (age > 1) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - age;
      ctx.fillRect(Math.round(s.x + s.vx * age), Math.round(s.y + s.vy * age + 40 * age * age), 2, 2);
    }
  }

  function syncAnimation() {
    cancelAnimationFrame(frame);
    if (visible && !reducedMotion.matches && !document.hidden) {
      frame = requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      scenery.style.removeProperty("--dx");
      scenery.style.removeProperty("--dy");
    }
  }

  new ResizeObserver(() => {
    canvas.width = Math.round(hero.clientWidth / 2);
    canvas.height = Math.round(hero.clientHeight / 2);
  }).observe(hero);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  }).observe(hero);
  reducedMotion.addEventListener("change", syncAnimation);
  document.addEventListener("visibilitychange", syncAnimation);

  hero.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reducedMotion.matches) return;
    scenery.style.setProperty("--dx", (0.5 - event.clientX / innerWidth) * 1.3 + "%");
    scenery.style.setProperty("--dy", (0.5 - event.clientY / innerHeight) * 1.3 + "%");
  });
  hero.addEventListener("click", (event) => {
    if (reducedMotion.matches || event.target.closest("a,button,.music-player")) return;
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < 16; i++) {
      sparks.push({
        x: (event.clientX - rect.left) / 2, y: (event.clientY - rect.top) / 2,
        vx: Math.random() * 74 - 37, vy: Math.random() * 75 - 65, time: performance.now(),
      });
    }
  });
}
setupFireflies();

// Project library
const filters = $$("[data-filter]");
const games = $$(".project-card");
filters.forEach((filter) => filter.addEventListener("click", () => {
  const category = filter.dataset.filter;
  $(".project-grid").classList.toggle("all-games", category === "all");
  filters.forEach((button) => button.setAttribute("aria-pressed", filter === button));
  games.forEach((game) => {
    game.hidden = category !== "all" && category !== game.dataset.category;
    if (!game.hidden && !reducedMotion.matches) {
      game.animate([{ opacity: .35, translate: "0 10px" }, { opacity: 1, translate: "0" }], { duration: 250 });
    }
  });
}));

$(".random-game").addEventListener("click", () => {
  const choices = games.filter((game) => !game.hidden);
  choices[Math.floor(Math.random() * choices.length)].click();
});

// Music
const player = $(".music-player");
const track = $("#track");
const details = $(".track-details");
const panel = $("#music-panel");
const progress = $(".music-progress");
const volume = $(".volume-slider");
const mute = $(".volume-toggle");
const playButtons = $$(".play-toggle");

function setPanel(open) {
  panel.hidden = !open;
  details.setAttribute("aria-expanded", open);
}

function syncAudio() {
  const silent = track.muted || track.volume === 0;
  playButtons.forEach((button) => {
    button.classList.toggle("playing", !track.paused);
    button.setAttribute("aria-label", track.paused ? "播放音乐" : "暂停音乐");
  });
  player.classList.toggle("playing", !track.paused);
  mute.classList.toggle("muted", silent);
  mute.setAttribute("aria-label", silent ? "取消静音" : "静音");
}

async function playTrack() {
  $(".music-status").textContent = "";
  try {
    await track.play();
    header.classList.add("has-music");
  } catch (error) {
    if (error.name === "AbortError") return;
    $(".music-status").textContent = "音乐加载失败，请稍后重试。";
    setPanel(true);
  }
}

track.volume = Number(volume.value) / 100;
["play", "pause", "volumechange"].forEach((event) => track.addEventListener(event, syncAudio));
playButtons.forEach((button) => button.addEventListener("click", () => {
  if (track.paused) playTrack();
  else track.pause();
}));
details.addEventListener("click", () => setPanel(panel.hidden));
document.addEventListener("click", (event) => {
  if (!player.contains(event.target)) setPanel(false);
});
player.addEventListener("focusout", (event) => {
  if (!player.contains(event.relatedTarget)) setPanel(false);
});
$(".restart-button").addEventListener("click", () => {
  track.currentTime = 0;
  playTrack();
});
volume.addEventListener("input", () => {
  track.volume = Number(volume.value) / 100;
  track.muted = false;
});
mute.addEventListener("click", () => {
  if (track.volume === 0) {
    volume.value = 55;
    track.volume = .55;
    track.muted = false;
  } else {
    track.muted = !track.muted;
  }
});
track.addEventListener("loadedmetadata", () => {
  if (!Number.isFinite(track.duration)) return;
  progress.disabled = false;
  progress.max = track.duration;
});
track.addEventListener("timeupdate", () => {
  if (!progress.matches(":active")) progress.value = track.currentTime;
});
progress.addEventListener("input", () => { track.currentTime = Number(progress.value); });

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!panel.hidden) {
      setPanel(false);
      details.focus();
    }
    if (header.classList.contains("open")) {
      setMenu(false);
      menu.focus();
    }
  }
  if (event.target.matches("input,textarea,select") || event.ctrlKey || event.metaKey || event.altKey) return;
  if (scrollY >= hero.offsetHeight / 2 || !panel.hidden || header.classList.contains("open")) return;
  if (event.key === "ArrowRight") changeScene(1);
  if (event.key === "ArrowLeft") changeScene(-1);
});

// Contact information
$$(".copy-button").forEach((button) => {
  let timeout;
  const label = button.querySelector("span");
  button.addEventListener("click", async () => {
    clearTimeout(timeout);
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      label.textContent = "已复制";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button.previousElementSibling);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      label.textContent = "请手动复制";
    }
    timeout = setTimeout(() => { label.textContent = "复制"; }, 1800);
  });
});

// Both lists use local data files so content can be updated without editing the page.
const categories = { "open-world": "大世界", level: "关卡", system: "系统", narrative: "叙事" };

function listRow({ type, title, description, url }, external) {
  const row = document.createElement("a");
  row.className = "archive-row";
  row.href = url;
  if (external) {
    row.target = "_blank";
    row.rel = "noopener noreferrer";
  }
  row.innerHTML = '<span class="row-type"></span><span class="row-copy"><strong></strong><span></span></span>' +
    '<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#arrow"/></svg>';
  row.querySelector(".row-type").textContent = type;
  row.querySelector("strong").textContent = title;
  row.querySelector(".row-copy span").textContent = description || "";
  return row;
}

async function readFile(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(path);
  return response;
}

async function articleManifest() {
  try {
    const response = await readFile("md/articles.json");
    return await response.json();
  } catch {
    const directory = await (await readFile("md/")).text();
    const doc = new DOMParser().parseFromString(directory, "text/html");
    return [...doc.querySelectorAll("a[href]")].map((a) => ({
      fileName: decodeURIComponent(a.getAttribute("href").split("/").pop()),
    }));
  }
}

async function articleSummary(file) {
  const name = encodeURIComponent(file.fileName);
  let { title, category, excerpt } = file;
  if (!title || !category || !excerpt) {
    const markdown = await (await readFile("md/" + name)).text();
    const meta = markdown.match(/^---[\s\S]*?---\s*/)?.[0] || "";
    title ||= meta.match(/^title:\s*(.+)$/im)?.[1];
    category ||= meta.match(/^category:\s*(.+)$/im)?.[1] || "level";
    const plain = markdown.slice(meta.length).replace(/^#{1,6}\s+.+$/gm, "")
      .replace(/^\s*[-*+]\s+/gm, "").replace(/\s+/g, " ").trim();
    excerpt ||= meta.match(/^excerpt:\s*(.+)$/im)?.[1] || plain.slice(0, 76) + (plain.length > 76 ? "…" : "");
  }
  return {
    type: categories[category] || category,
    title: title || file.fileName.slice(0, -3),
    description: excerpt,
    url: "article.html?file=" + name,
  };
}

async function loadArticles() {
  const list = $(".article-grid");
  const more = $(".more-articles");
  try {
    const files = (await articleManifest()).filter((file) => /^[^/\\]+\.md$/i.test(file.fileName));
    const articles = await Promise.all(files.map(articleSummary));
    if (!articles.length) {
      list.textContent = "暂时没有文章。";
      return;
    }
    const rows = articles.map((article) => listRow(article, false));
    list.replaceChildren(...rows);
    const limit = 4;
    if (rows.length > limit) {
      more.hidden = false;
      function expand(open) {
        rows.slice(limit).forEach((row) => { row.hidden = !open; });
        more.textContent = open ? "收起文章" : "查看更多文章";
        more.setAttribute("aria-expanded", open);
      }
      expand(false);
      more.addEventListener("click", () => expand(more.getAttribute("aria-expanded") !== "true"));
    }
  } catch {
    list.textContent = "暂时无法加载文章，请稍后刷新页面。";
  }
}

async function loadResources() {
  const list = $(".resource-list");
  try {
    const response = await readFile("resources.json");
    const resources = (await response.json()).filter((item) => /^https?:\/\//i.test(item.url));
    list.replaceChildren(...resources.map((item) => listRow(item, true)));
    if (!resources.length) list.textContent = "暂时没有推荐。";
  } catch {
    list.textContent = "暂时无法加载推荐，请稍后刷新页面。";
  }
}

// Lists above a deep link change its position as they load. Don't move a visitor
// who has already started scrolling or who is using browser history.
const initialSection = sections.find((section) => "#" + section.id === location.hash);
let restoreAnchor = performance.getEntriesByType("navigation")[0]?.type === "navigate";
for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
  window.addEventListener(event, () => { restoreAnchor = false; }, { once: true, passive: true });
}
Promise.all([loadArticles(), loadResources(), document.fonts.ready]).then(() => {
  if (initialSection && restoreAnchor) initialSection.scrollIntoView({ behavior: "instant" });
  document.documentElement.classList.add("ready");
  updateNavigation();
});
