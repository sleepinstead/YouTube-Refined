/** Sets how many videos fit in a row, never letting thumbnails shrink past a readable size. */
(function (global) {
  const YTC = (global.YTC = global.YTC || {});

  /** YouTube keeps earlier pages in the document, so the first grid is not always the visible one. */
  const visibleGrid = () => [...document.querySelectorAll('ytd-rich-grid-renderer > #contents')]
    .find((contents) => contents.clientWidth > 0) || null;

  /** Applies the setting. Returns what was asked for and what fits, or null when no grid is on screen. */
  function apply(wanted) {
    const grid = visibleGrid();
    const root = document.documentElement;
    const effective = YTC.effectiveColumns(wanted, grid ? grid.clientWidth : root.clientWidth);
    root.style.setProperty('--ytc-columns', String(effective));
    return grid && { wanted, effective };
  }

  const reset = () => document.documentElement.style.removeProperty('--ytc-columns');

  YTC.grid = { apply, reset, visibleGrid };
})(globalThis);
