// Builds the text shown in the countdown pill. Kept separate so it can be tested in Node.
function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

function formatCountdown(now) {
  // 1 January: celebrate instead of counting down.
  if (now.getMonth() === 0 && now.getDate() === 1) {
    return "\uD83C\uDF89 Happy New Year " + now.getFullYear() + "!";
  }

  const target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
  let diff = Math.max(0, target.getTime() - now.getTime());

  const dayMs = 24 * 60 * 60 * 1000;
  const d = Math.floor(diff / dayMs);
  diff -= d * dayMs;
  const h = Math.floor(diff / (60 * 60 * 1000));
  diff -= h * 60 * 60 * 1000;
  const m = Math.floor(diff / (60 * 1000));
  diff -= m * 60 * 1000;
  const s = Math.floor(diff / 1000);

  let text = "New Year " + (now.getFullYear() + 1) + " in " + d + "d " + pad2(h) + "h " + pad2(m) + "m " + pad2(s) + "s";

  // 25 December gets a greeting in front.
  if (now.getMonth() === 11 && now.getDate() === 25) {
    text = "\uD83C\uDF84 Merry Christmas!  \u00B7  " + text;
  }
  return text;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { formatCountdown };
}
