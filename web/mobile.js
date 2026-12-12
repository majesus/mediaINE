"use strict";
// Navegación inferior de la versión móvil: marca el paso visible, avisa de que
// hay resultado y se oculta con el teclado en pantalla. No altera la consulta.
(() => {
  const nav = document.querySelector(".mnav");
  if (!nav) return;
  const links = [...nav.querySelectorAll("a[href^='#']")];
  const heads = links.map(a => document.getElementById(a.hash.slice(1)));
  const blocks = heads.map(h => h && h.closest("section"));
  const report = document.getElementById("report");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  const bar = document.querySelector(".masthead");
  const update = () => {
    frame = 0;
    bar?.classList.toggle("is-stuck", scrollY > 8);
    let current = 0;
    blocks.forEach((block, i) => { if (block && block.getBoundingClientRect().top < innerHeight * .42) current = i; });
    links.forEach((a, i) => i === current ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current"));
  };
  addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(update); }, {passive: true});
  addEventListener("resize", update);
  update();
  links.forEach((a, i) => a.addEventListener("click", event => {
    const head = heads[i];
    if (!head) return;
    event.preventDefault();
    if (!head.hasAttribute("tabindex")) head.setAttribute("tabindex", "-1");
    head.scrollIntoView({behavior: reduced.matches ? "auto" : "smooth", block: "start"});
    head.focus({preventScroll: true});
  }));
  if (report) {
    const mark = () => links[2]?.toggleAttribute("data-ready", !report.hidden);
    new MutationObserver(mark).observe(report, {attributes: true, attributeFilter: ["hidden"]});
    mark();
  }
  const vv = window.visualViewport;
  if (vv) vv.addEventListener("resize", () => nav.classList.toggle("is-hidden", vv.height < innerHeight * .72));
})();
