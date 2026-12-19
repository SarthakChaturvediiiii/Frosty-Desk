// Offline license check. A license key is a signed message: FROSTY-<payload>.<signature>.
// Only the public key lives in the app, so keys cannot be forged without the private key.
(function () {
  "use strict";
  var PUBLIC_KEY = "V0KYxjeXm387UuqOXPOdpRYi7hRlEgSv8mMz0RtKhSY";
  var TRIAL_DAYS = 7;
  var DAY = 24 * 60 * 60 * 1000;
  var K_KEY = "frosty.license";
  var K_FIRST = "frosty.first";
  var K_SEEN = "frosty.seen";

  function get(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function set(k, v) {
    try { window.localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ }
  }
  function fromB64u(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Returns { ok, email, id } for a key string.
  function verify(key) {
    try {
      key = String(key || "").replace(/\s+/g, "");
      if (key.indexOf("FROSTY-") !== 0) return { ok: false };
      var parts = key.slice(7).split(".");
      if (parts.length !== 2) return { ok: false };
      var payload = fromB64u(parts[0]);
      var sig = fromB64u(parts[1]);
      if (!window.nacl || !nacl.sign.detached.verify(payload, sig, fromB64u(PUBLIC_KEY))) return { ok: false };
      var info = JSON.parse(new TextDecoder().decode(payload));
      return { ok: true, email: info.e || "", id: info.id || "" };
    } catch (e) {
      return { ok: false };
    }
  }

  // Current state: licensed, or trial days left, or locked (trial over).
  function status() {
    var saved = get(K_KEY);
    if (saved) {
      var v = verify(saved);
      if (v.ok) return { licensed: true, email: v.email, locked: false, daysLeft: 0 };
    }
    var now = Date.now();
    var seen = Number(get(K_SEEN)) || 0;
    if (now < seen) now = seen; // clock moved backwards: ignore it
    set(K_SEEN, String(now));
    var first = Number(get(K_FIRST)) || 0;
    if (!first) {
      first = now;
      set(K_FIRST, String(first));
    }
    var left = Math.ceil(TRIAL_DAYS - (now - first) / DAY);
    return { licensed: false, email: "", locked: left <= 0, daysLeft: Math.max(0, left) };
  }

  function activate(key) {
    var v = verify(key);
    if (!v.ok) return { ok: false };
    set(K_KEY, String(key).replace(/\s+/g, ""));
    return { ok: true, email: v.email };
  }

  window.FrostyLicense = { verify: verify, status: status, activate: activate, TRIAL_DAYS: TRIAL_DAYS };
})();
