const assert = require("assert");
const { formatCountdown } = require("../src/countdown.js");

// 19 Dec 2026, 21:30:00 local time -> New Year 2027 is 12d 02h 30m 00s away.
assert.strictEqual(
  formatCountdown(new Date(2026, 11, 19, 21, 30, 0)),
  "New Year 2027 in 12d 02h 30m 00s"
);

// One second before midnight.
assert.strictEqual(
  formatCountdown(new Date(2026, 11, 31, 23, 59, 59)),
  "New Year 2027 in 0d 00h 00m 01s"
);

// 1 January shows the greeting.
assert.ok(formatCountdown(new Date(2027, 0, 1, 0, 0, 1)).includes("Happy New Year 2027"));

// 25 December gets the Christmas greeting plus the countdown.
const xmas = formatCountdown(new Date(2026, 11, 25, 10, 0, 0));
assert.ok(xmas.includes("Merry Christmas"));
assert.ok(xmas.includes("New Year 2027 in 6d"));

// Early January (after the 1st) counts down to next year.
assert.strictEqual(
  formatCountdown(new Date(2027, 0, 2, 0, 0, 0)).startsWith("New Year 2028 in 364d"),
  true
);

console.log("countdown tests passed");
