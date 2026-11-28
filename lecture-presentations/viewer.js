const make = (tag, properties = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
};

export function mount(root, lecture) {
  const {slides, sections} = lecture;
  const modes = ["slide", "scroll", "pdf"];
  const prefix = `psyc210-lecture-${lecture.number}`;
  const storage = (method, key, ...args) => {
    try { return localStorage[method](`${prefix}-${key}`, ...args); } catch { return null; }
  };
  const defaultMode = () => matchMedia("(max-width: 600px), (max-height: 500px) and (pointer: coarse)").matches ? "scroll" : "slide";
  const modeFromURL = () => {
    const explicit = new URLSearchParams(location.search).get("view");
    const saved = storage("getItem", "mode");
    return modes.includes(explicit) ? explicit : modes.includes(saved) ? saved : defaultMode();
  };
  const indexFromURL = () => {
    const linked = slides.findIndex(slide => location.hash === "#" + slide.id);
    const saved = Number(storage("getItem", "progress"));
    return linked >= 0 ? linked : Number.isInteger(saved) && saved >= 0 && saved < slides.length ? saved : 0;
  };
  let mode = modeFromURL();
  let index = indexFromURL();
  let frame = 0;
  let positionedAt = null;
  let fit = true;

  const button = (label, action, caption = label) => {
    const control = make("button", {type: "button", textContent: caption, onclick: action});
    if (caption !== label) {
      control.setAttribute("aria-label", label);
      control.title = label;
    }
    return control;
  };
  const group = (className, ...children) => make("div", {className}, ...children);
  const header = group("lv-header");
  const stage = group("lv-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "region");
  stage.setAttribute("aria-label", "Slide artwork. Use Left and Right Arrow to change slides.");
  const scroll = group("lv-scroll");
  const pdf = group("lv-pdf-view");
  const articles = [];
  let opener;

  const dialog = make("dialog", {className: "lv-dialog"});
  dialog.setAttribute("aria-labelledby", "lv-dialog-title");
  const dialogTitle = make("h2", {id: "lv-dialog-title"});
  const enlarged = make("img");
  const viewport = group("lv-zoom-window", enlarged);
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", "Slide artwork. Scroll to pan at actual size.");
  const zoom = button("Actual size", () => {
    const active = dialog.dataset.zoom !== "true";
    dialog.dataset.zoom = active;
    zoom.setAttribute("aria-pressed", active);
    if (active) viewport.focus({preventScroll: true});
  });
  const close = button("Close enlargement", () => dialog.close(), "Close");
  close.autofocus = true;
  dialog.append(dialogTitle, group("lv-controls", close, zoom), viewport);
  dialog.addEventListener("close", () => opener?.focus({preventScroll: true}));

  function enlarge(trigger) {
    const slide = slides[indexForArtwork(trigger)];
    opener = trigger;
    dialogTitle.textContent = slide.title;
    enlarged.src = slide.artwork;
    enlarged.alt = slide.alt;
    dialog.dataset.zoom = "false";
    zoom.setAttribute("aria-pressed", "false");
    viewport.scrollTo(0, 0);
    dialog.showModal();
    close.focus();
  }

  const indexForArtwork = trigger => trigger.dataset.slide === undefined ? index : Number(trigger.dataset.slide);
  function artwork(slide, lazy) {
    const image = make("img", {
      alt: slide.alt, width: 1920, height: 1080, loading: lazy ? "lazy" : "eager", src: slide.artwork
    });
    if (slide.preview && slide.usePreview !== false) {
      image.sizes = !lazy && stage.clientWidth > 0 ? `${stage.clientWidth}px` : "(max-width: 760px) 100vw, 1140px";
      image.srcset = `${slide.preview} 960w, ${slide.artwork} 1920w`;
    }
    const trigger = button("", event => enlarge(event.currentTarget));
    trigger.className = "lv-art";
    trigger.dataset.slide = slide.number - 1;
    trigger.setAttribute("aria-label", `Enlarge slide ${slide.number}: ${slide.title}`);
    image.id = `lv-description-${lazy ? "scroll" : "slide"}-${slide.number}`;
    trigger.setAttribute("aria-describedby", image.id);
    trigger.title = "Enlarge artwork";
    trigger.append(image);
    return trigger;
  }

  function companion(slide) {
    const details = make("details", {className: "lv-companion"},
      make("summary", {textContent: "Slide explanation"}));
    for (const paragraph of slide.explanation.split("\n\n")) {
      details.append(make("p", {textContent: paragraph}));
    }
    for (const formula of slide.math || []) {
      const math = new DOMParser().parseFromString(formula, "application/xml").documentElement;
      if (math.namespaceURI === "http://www.w3.org/1998/Math/MathML") {
        details.append(group("lv-math", document.importNode(math, true)));
      }
    }
    return details;
  }

  const prev = button("Previous slide", () => navigate(index - 1), "←");
  const next = button("Next slide", () => navigate(index + 1), "→");
  const input = make("input", {type: "number", min: 1, max: slides.length, required: true});
  input.setAttribute("aria-label", "Slide number");
  const total = make("span", {textContent: `/ ${slides.length}`});
  const position = group("lv-sr");
  position.setAttribute("role", "status");
  const form = make("form", {className: "lv-jump"}, input, total, make("button", {type: "submit", textContent: "Go"}));
  form.onsubmit = event => { event.preventDefault(); navigate(input.valueAsNumber - 1); };
  const fullscreen = button("Enter fullscreen", async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      try { await root.requestFullscreen(); }
      catch { enlarge(fullscreen); }
    }
  }, "⛶");
  document.addEventListener("fullscreenchange", () => {
    const label = document.fullscreenElement === root ? "Exit fullscreen" : "Enter fullscreen";
    fullscreen.setAttribute("aria-label", label);
    fullscreen.title = label;
    setViewport();
  });
  const enlargeButton = button("Enlarge current slide", () => enlarge(enlargeButton), "＋");
  const fitButton = button("Fit slide to window", () => {
    fit = !fit;
    fitButton.setAttribute("aria-pressed", fit);
    root.dataset.fit = fit;
    setViewport();
  }, "Fit");
  fitButton.setAttribute("aria-pressed", "true");
  root.dataset.fit = fit;
  const slideTools = group("lv-slide-tools", fitButton, enlargeButton, fullscreen);
  const paging = group("lv-controls lv-paging", prev, form, next, slideTools);
  const currentText = group("lv-current");
  const thumbs = group("lv-thumbs");
  thumbs.setAttribute("role", "group");
  thumbs.setAttribute("aria-label", "Slide thumbnails");
  const thumbnailButtons = [];
  const single = group("lv-single", stage, currentText, thumbs);
  const section = make("select", {id: "lecture-section"});
  section.setAttribute("aria-label", "Contents");
  sections.forEach(item => section.append(make("option", {value: item.start - 1, textContent: item.title})));
  section.onchange = () => navigate(Number(section.value));
  const remember = make("input", {type: "checkbox", checked: storage("getItem", "progress") !== null});
  remember.onchange = () => remember.checked ? storage("setItem", "progress", index) : storage("removeItem", "progress");
  const modeButtons = modes.map(name => button(`${name === "pdf" ? "PDF" : name[0].toUpperCase() + name.slice(1)} View`,
    () => switchMode(name, "pushState", true), name === "pdf" ? "PDF" : name[0].toUpperCase() + name.slice(1)));
  const modeBar = group("lv-modes", ...modeButtons);
  modeBar.setAttribute("role", "group");
  modeBar.setAttribute("aria-label", "Viewing mode");

  const field = make("input", {type: "search", placeholder: "Search explanations"});
  field.setAttribute("aria-label", "Search slide explanations");
  const results = make("ul", {className: "lv-search-results", hidden: true});
  const searchStatus = make("div");
  searchStatus.setAttribute("role", "status");
  const searchToggle = button("Search and reading settings", () => {
    searchPanel.hidden = !searchPanel.hidden;
    searchToggle.setAttribute("aria-expanded", !searchPanel.hidden);
    if (!searchPanel.hidden) field.focus({preventScroll: true});
  }, "Search");
  searchToggle.setAttribute("aria-expanded", "false");
  searchToggle.setAttribute("aria-controls", "lv-search-panel");
  const searchPanel = group("lv-search-panel",
    group("lv-controls", field, make("label", {}, remember, "Remember my slide on this device")),
    searchStatus, results);
  searchPanel.id = "lv-search-panel";
  searchPanel.hidden = true;
  searchPanel.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      searchToggle.click();
      searchToggle.focus();
    }
  });
  const norm = text => text.normalize("NFKC").toLowerCase().replace(/[−–]/g, "-");
  field.oninput = () => {
    const terms = norm(field.value).trim().split(/\s+/).filter(Boolean);
    const matches = terms.length ? slides.filter(slide => {
      const corpus = norm([slide.title, slide.explanation, slide.keywords].join(" "));
      return terms.every(term => corpus.includes(term));
    }) : [];
    results.replaceChildren(...matches.map(slide => {
      const url = new URL(location.href);
      url.searchParams.set("view", "slide");
      url.hash = slide.id;
      const link = make("a", {href: url.href, textContent: `${slide.number}. ${slide.title}`});
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        index = slide.number - 1;
        switchMode("slide", "pushState");
        searchToggle.click();
        currentText.querySelector("details").open = true;
        currentText.querySelector("summary").focus();
      };
      return make("li", {}, link);
    }));
    results.hidden = !matches.length;
    searchStatus.textContent = terms.length ? `${matches.length} matching slides` : "";
  };

  const toolbar = group("lv-controls lv-toolbar", modeBar, section, searchToggle, paging);
  header.append(toolbar, searchPanel, position);
  root.replaceChildren(header, single, scroll, pdf, dialog);

  function syncURL(method) {
    if (!method) return;
    const url = new URL(location.href);
    url.searchParams.set("view", mode);
    url.hash = slides[index].id;
    if (url.href !== location.href) history[method]({lecture: lecture.number, view: mode, index}, "", url);
  }

  function syncControls(announce) {
    const slide = slides[index];
    section.value = (sections.findLast(item => item.start <= slide.number)?.start ?? 1) - 1;
    const label = `Contents: ${section.selectedOptions[0]?.textContent ?? ""}`;
    section.title = label;
    input.value = slide.number;
    prev.setAttribute("aria-disabled", index === 0);
    next.setAttribute("aria-disabled", index === slides.length - 1);
    if (announce) position.textContent = `Slide ${slide.number} of ${slides.length}. ${slide.title}`;
    if (remember.checked && mode !== "pdf") storage("setItem", "progress", index);
  }

  function drawSlide() {
    const focused = stage.contains(document.activeElement) && document.activeElement !== stage;
    stage.replaceChildren(artwork(slides[index], false));
    if (focused) stage.firstChild.focus({preventScroll: true});
    currentText.replaceChildren(companion(slides[index]));
    thumbs.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const thumbnail = thumbnailButtons[index];
    thumbnail.setAttribute("aria-current", "true");
    thumbs.scrollLeft = thumbnail.offsetLeft - thumbs.firstChild.offsetLeft - (thumbs.clientWidth - thumbnail.offsetWidth) / 2;
  }

  function jumpToArticle() {
    const top = articles[index].getBoundingClientRect().top + window.scrollY;
    const stickyOffset = header.getBoundingClientRect().height + navbarHeight();
    window.scrollTo({top: Math.max(0, top - stickyOffset - 5), behavior: "instant"});
    // The browser dispatches scroll asynchronously for this explicit jump.
    positionedAt = window.scrollY;
  }

  function navigate(target) {
    if (!Number.isInteger(target) || target < 0 || target >= slides.length) return;
    index = target;
    syncControls(true);
    if (mode === "slide") drawSlide();
    if (mode === "scroll") jumpToArticle();
    syncURL("pushState");
  }

  function navbarHeight() {
    return document.querySelector("#quarto-header")?.getBoundingClientRect().height || 0;
  }

  function followScroll() {
    if (mode !== "scroll" || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (mode !== "scroll" || dialog.open) return;
      if (positionedAt !== null && Math.abs(window.scrollY - positionedAt) <= 2) return;
      positionedAt = null;
      const scanline = Math.min(innerHeight * .65, Math.max(0, header.getBoundingClientRect().bottom) + 36);
      let current = articles.findIndex(article => article.getBoundingClientRect().bottom > scanline);
      if (current < 0) current = slides.length - 1;
      if (current === index) return;
      index = current;
      syncControls(false);
      syncURL("replaceState");
    });
  }

  function switchMode(name, historyMethod, savePreference = false, initial = false) {
    mode = name;
    if (savePreference) storage("setItem", "mode", name);
    root.dataset.mode = name;
    single.hidden = name !== "slide";
    scroll.hidden = name !== "scroll";
    pdf.hidden = name !== "pdf";
    section.hidden = paging.hidden = name === "pdf";
    slideTools.hidden = name !== "slide";
    modeButtons.forEach((control, i) => control.setAttribute("aria-pressed", modes[i] === name));
    if (name === "slide") {
      if (!thumbnailButtons.length) {
        slides.forEach(slide => {
          const control = button(`Slide ${slide.number}, ${slide.title}`, () => navigate(slide.number - 1), String(slide.number));
          const image = make("img", {src: slide.thumb, alt: "", loading: "lazy", width: 240, height: 135});
          control.prepend(image);
          thumbnailButtons.push(control);
          thumbs.append(control);
        });
      }
      setViewport();
      drawSlide();
    }
    if (name === "scroll" && !articles.length) {
      slides.forEach(slide => {
        const url = new URL(location.href);
        url.searchParams.set("view", "scroll");
        url.hash = slide.id;
        const link = make("a", {href: url.href, textContent: `${slide.number}. ${slide.title}`});
        link.onclick = event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigate(slide.number - 1);
        };
        const article = make("article", {id: slide.id, className: "lv-slide"},
          make("h2", {}, link), artwork(slide, true), companion(slide));
        articles.push(article);
        scroll.append(article);
      });
    }
    if (name === "pdf" && !pdf.hasChildNodes()) {
      if (!lecture.pdf) pdf.append(make("p", {textContent: "A PDF is unavailable for this lecture."}));
      else pdf.append(group("lv-controls",
        make("a", {href: lecture.pdf, target: "_blank", rel: "noopener", textContent: "Open PDF in browser"}),
        make("a", {href: lecture.pdf, download: "", textContent: "Download PDF"})),
      make("iframe", {src: lecture.pdf, title: `${lecture.title} PDF`, className: "lv-pdf"}));
    }
    syncControls(true);
    syncURL(historyMethod);
    if (name === "scroll" && (!initial || index > 0)) jumpToArticle();
    if (name !== "scroll" && !initial) window.scrollTo({top: 0, behavior: "instant"});
  }

  stage.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || dialog.open ||
        !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    navigate(index + (event.key === "ArrowRight" ? 1 : -1));
  });
  function setViewport() {
    root.style.setProperty("--lv-navbar", `${navbarHeight()}px`);
    root.style.setProperty("--lv-toolbar-height", `${header.offsetHeight}px`);
    if (mode === "slide") {
      const fullscreenScroll = document.fullscreenElement === root ? root.scrollTop : window.scrollY;
      const start = stage.getBoundingClientRect().top + fullscreenScroll;
      root.style.setProperty("--lv-fit-height", `${Math.max(100, innerHeight - start - 10)}px`);
      const responsiveImage = stage.querySelector("img[srcset]");
      if (responsiveImage) responsiveImage.sizes = `${stage.clientWidth}px`;
    }
  }
  new ResizeObserver(setViewport).observe(header);
  history.scrollRestoration = "manual";
  window.addEventListener("scroll", followScroll, {passive: true});
  window.addEventListener("resize", setViewport);
  window.addEventListener("popstate", () => {
    index = indexFromURL();
    switchMode(modeFromURL(), null);
  });
  setViewport();
  switchMode(mode, "replaceState", false, true);
}
