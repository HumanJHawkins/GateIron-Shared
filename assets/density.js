// THE DENSITY: Cozy, Medium or Compact, the person's GateIron preference, one for touch screens and one for a mouse
// (ui.densityTouch, ui.densityMouse). Loaded in <head> without defer, so the first paint is at the right density.
// <html data-gi-density-touch="cozy" data-gi-density-mouse="compact"> is the person's, written by the server; signed
// out there is none, and each class takes its default (touch Cozy, mouse Compact). This puts the one that applies on
// <html data-gi-density>, and the pointer class on data-gi-pointer, and follows the device as its pointer changes.
//   GateIronDensity.get()             the density shown;  pointer() 'touch' or 'mouse'
//   GateIronDensity.set(value, cls)   a change of the person's value for a class (this one by default)
//   GateIronDensity.use({ touch, mouse })   the person's values, for a page drawn before they were known
// The layout for the density goes on <html data-gi-layout>: cards (Cozy), rows (Medium) or tight (Compact).
// THE LAB (docs/density.md, The Density Lab): GateIronDensity.lab('lab1'..'lab7') shows that step in this browser alone, in
// place of the person's density, until lab(null); it is kept in localStorage under gi-density-lab.
(function () {
  'use strict';
  var LEVELS = ['cozy', 'medium', 'compact'];
  var LAB = ['lab1', 'lab2', 'lab3', 'lab4', 'lab5', 'lab6', 'lab7'];
  var LAYOUT = { cozy: 'cards', medium: 'rows', compact: 'tight', lab1: 'tight', lab2: 'tight', lab3: 'rows', lab4: 'cards', lab5: 'cards', lab6: 'cards', lab7: 'cards' };
  var LAB_KEY = 'gi-density-lab';
  var DEFAULT = { touch: 'cozy', mouse: 'compact' };
  var KEY = { touch: 'ui.densityTouch', mouse: 'ui.densityMouse' };
  var root = document.documentElement;
  var mm = window.matchMedia ? function (q) { return window.matchMedia(q); } : function () { return { matches: false }; };
  // A mouse: the primary pointer is fine and hovers, and no pointer is coarse (chrome.css's Compact query).
  var fine = mm('(pointer: fine) and (hover: hover)');
  var coarse = mm('(any-pointer: coarse)');

  function pointer() { return fine.matches && !coarse.matches ? 'mouse' : 'touch'; }
  function valueFor(cls) {
    var v = root.getAttribute('data-gi-density-' + cls);
    return LEVELS.indexOf(v) >= 0 ? v : DEFAULT[cls];
  }
  function get() { return valueFor(pointer()); }
  function labStep() {
    try { var v = window.localStorage.getItem(LAB_KEY); return LAB.indexOf(v) >= 0 ? v : null; } catch (e) { return null; }
  }

  function paint() {
    var cls = pointer();
    var shown = labStep() || valueFor(cls);
    root.setAttribute('data-gi-density', shown);
    root.setAttribute('data-gi-layout', LAYOUT[shown]);
    root.setAttribute('data-gi-pointer', cls);
  }
  [fine, coarse].forEach(function (q) {
    if (q.addEventListener) { q.addEventListener('change', paint); } else if (q.addListener) { q.addListener(paint); }
  });
  paint();

  function set(value, cls) {
    if (LEVELS.indexOf(value) < 0) { return; }
    root.setAttribute('data-gi-density-' + (cls === 'touch' || cls === 'mouse' ? cls : pointer()), value);
    paint();
  }
  function use(values) {
    var v = values || {};
    ['touch', 'mouse'].forEach(function (cls) { if (LEVELS.indexOf(v[cls]) >= 0) { root.setAttribute('data-gi-density-' + cls, v[cls]); } });
    paint();
  }

  function lab(step) {
    if (step === undefined) { return labStep(); }
    try {
      if (LAB.indexOf(step) >= 0) { window.localStorage.setItem(LAB_KEY, step); } else { window.localStorage.removeItem(LAB_KEY); }
    } catch (e) { /* storage refused: nothing to show */ }
    paint();
    return labStep();
  }

  window.GateIronDensity = { LEVELS: LEVELS, LAB: LAB, KEY: KEY, get: get, pointer: pointer, set: set, use: use, lab: lab, refresh: paint };
})();
