"use strict";
(() => {
  const dialog = document.getElementById("legal");
  const opener = document.getElementById("legal-open");
  const closer = document.getElementById("legal-close");
  if (!dialog || !opener || !closer) return;
  const focusable = () => [...dialog.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(node => node.getClientRects().length);
  const open = () => {
    if (dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
    document.documentElement.classList.add("legal-open");
    closer.focus();
  };
  const close = () => {
    if (dialog.open) dialog.close();
    // El evento «close» es asíncrono: se libera el desplazamiento de inmediato.
    document.documentElement.classList.remove("legal-open");
  };
  opener.addEventListener("click", open);
  closer.addEventListener("click", close);
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("legal-open");
    opener.focus();
  });
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  dialog.addEventListener("click", event => { if (event.target === dialog) close(); });
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const nodes = focusable();
    if (!nodes.length) return;
    const first = nodes[0], last = nodes.at(-1);
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  });
})();
