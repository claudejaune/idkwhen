// Retro '82 palette (from omarchy themes/retro-82/colors.toml) plus the small
// colour helpers the canvases need. The CSS mirror lives in styles.css as
// custom properties; this is the JS side so the globe and moon can be painted
// with the same values.
window.EW = window.EW || {};
EW.Theme = (function () {
  var P = {
    bg: "#05182e",
    bgDark: "#031222",
    bgDarker: "#020c17",
    bgLight: "#0a2540",
    fg: "#f6dcac",
    fgDark: "#3f8f8a",
    fgLight: "#a7c9c6",
    accent: "#faa968",
    selection: "#134e5a",
    muted: "#2a6b78",
    red: "#f85525",
    yellow: "#e97b3c",
    green: "#028391",
    cyan: "#8cbfb8",
    blue: "#3f8f8a",
    // The sun marker is a literal gold: this theme maps the palette name
    // "yellow" to an orange, and the marker is meant to read as daylight.
    gold: "#E5C736"
  };

  function hexToRgb(h) {
    h = h.replace("#", "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    function h(v) { v = Math.max(0, Math.min(255, Math.round(v))).toString(16); return v.length < 2 ? "0" + v : v; }
    return "#" + h(r) + h(g) + h(b);
  }
  // Mix a colour toward another by t (0 keeps a, 1 gives b). Used to build the
  // opaque "solid" tones the panel mixes against its background.
  function mix(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  // Foreground over background at alpha, returned opaque — so a tinted surface
  // looks identical at rest but never lets the layer behind show through.
  function solid(fg, bg, alpha) { return mix(bg, fg, alpha); }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
  }
  function lum(hex) { var c = hexToRgb(hex); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }

  return { P: P, mix: mix, solid: solid, rgba: rgba, hexToRgb: hexToRgb, rgbToHex: rgbToHex, lum: lum };
})();
