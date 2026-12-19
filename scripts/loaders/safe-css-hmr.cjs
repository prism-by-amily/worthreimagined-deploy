// Next 16.5's bundled mini-css-extract HMR helper removes the old stylesheet
// on load/error even if React has already detached it during navigation/HMR.
// Element.remove() has the same effect and safely does nothing when detached.
// This loader is restricted to that helper in client development builds.
module.exports = function safeCssHmr(source) {
  return source.replace(/\b([A-Za-z_$][\w$]*)\.parentNode\.removeChild\(\1\)/g, "$1.remove()");
};
