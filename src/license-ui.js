(function () {
  "use strict";
  var host = window.frostyHost;
  var T = window.__TAURI__;
  var statusEl = document.getElementById("status");
  var msg = document.getElementById("msg");

  function render() {
    var s = FrostyLicense.status();
    if (s.licensed) statusEl.textContent = "Licensed" + (s.email ? " to " + s.email : "") + ". Thank you!";
    else if (s.locked) statusEl.textContent = "Your free trial has ended. Enter a license key to keep going.";
    else statusEl.textContent = "Free trial: " + s.daysLeft + " day" + (s.daysLeft === 1 ? "" : "s") + " left.";
  }

  document.getElementById("activate").onclick = function () {
    var r = FrostyLicense.activate(document.getElementById("key").value);
    if (r.ok) {
      msg.className = "ok";
      msg.textContent = "Activated. Enjoy Frosty Desk!";
      render();
    } else {
      msg.className = "bad";
      msg.textContent = "That key is not valid. Check you copied all of it.";
    }
  };
  document.getElementById("buy").onclick = function () {
    if (host && host.openBuy) host.openBuy();
    else if (T && T.core) T.core.invoke("open_buy").catch(function () {});
  };
  render();
})();
