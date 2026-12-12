"use strict";
/* Etiquetas solo para mostrar. Los datos, el CSV y el JSON conservan los nombres y periodos oficiales del INE. */
const labels = (() => {
  const territories = {
    "Asturias, Principado de":"Principado de Asturias", "Balears, Illes":"Illes Balears",
    "Madrid, Comunidad de":"Comunidad de Madrid", "Murcia, Región de":"Región de Murcia",
    "Navarra, Comunidad Foral de":"Comunidad Foral de Navarra", "Rioja, La":"La Rioja",
    "Castilla - La Mancha":"Castilla-La Mancha"
  };
  const months = ["ene.","feb.","mar.","abr.","may.","jun.","jul.","ago.","sept.","oct.","nov.","dic."];
  const territory = name => territories[name] || name;
  function period(text, frequency) {
    let m;
    if (frequency === "trimestral" && (m = /^(\d{4})-T([1-4])$/.exec(text))) return m[2] + ".º trim. " + m[1];
    if (frequency === "mensual" && (m = /^(\d{4})-(\d{2})$/.exec(text)) && +m[2] >= 1 && +m[2] <= 12) return months[+m[2]-1] + " " + m[1];
    return text;
  }
  return {territory, period};
})();
if (typeof module !== "undefined") module.exports = labels;
