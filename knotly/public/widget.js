/* Knotly Website Assistant loader. Vendors paste:
 *   <script src="https://knotly.net/widget.js" data-knotly-key="vw_…" async></script>
 * It adds a chat button (in a Shadow DOM, so the site's CSS can't touch it) and, when opened, an
 * iframe to Knotly's /embed page. Knotly only lets that page be framed by the vendor's domains. */
(function () {
  var script = document.currentScript || document.querySelector("script[data-knotly-key]");
  if (!script || window.__knotlyWidget) return;
  window.__knotlyWidget = true;
  var key = script.getAttribute("data-knotly-key") || "";
  if (!/^vw_[A-Za-z0-9]{24}$/.test(key)) return;
  // knotly.net redirects to www.knotly.net, and browsers refuse a cross-site fetch that redirects
  // (and the iframe's postMessage would come from www). Talk to the canonical host directly.
  var base = new URL(script.src).origin.replace(/^https:\/\/knotly\.net$/, "https://www.knotly.net");

  fetch(base + "/api/widget/" + key)
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) { if (cfg && cfg.ok) mount(cfg); })
    .catch(function () {});

  function mount(cfg) {
    var side = cfg.position === "left" ? "left" : "right";
    var color = /^#[0-9A-Fa-f]{6}$/.test(cfg.color) ? cfg.color : "#5037C3";
    var host = document.createElement("div");
    host.setAttribute("data-knotly-widget", "");
    document.body.appendChild(host);
    var root = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;

    var style = document.createElement("style");
    style.textContent =
      ":host{all:initial}" +
      ".btn{position:fixed;bottom:20px;" + side + ":20px;z-index:2147483646;display:flex;align-items:center;gap:8px;" +
      "padding:12px 16px;border:0;border-radius:999px;background:" + color + ";color:#fff;" +
      "font:600 14px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.2);cursor:pointer}" +
      ".btn:focus-visible{outline:3px solid #000;outline-offset:2px}" +
      ".frame{position:fixed;bottom:84px;" + side + ":20px;z-index:2147483647;width:384px;height:560px;max-height:calc(100vh - 104px);" +
      "border:0;border-radius:16px;background:#fff;box-shadow:0 12px 48px rgba(0,0,0,.25);display:none}" +
      "@media (max-width:480px){.frame{inset:0;width:100%;height:100%;max-height:none;border-radius:0}}";
    root.appendChild(style);

    var btn = document.createElement("button");
    btn.className = "btn";
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.textContent = "💬 " + String(cfg.label || "Chat with us").slice(0, 60);
    root.appendChild(btn);

    var frame = null;
    function open() {
      if (!frame) {
        frame = document.createElement("iframe");
        frame.className = "frame";
        frame.title = String(cfg.label || "Chat");
        frame.allow = "clipboard-write";
        frame.src = base + "/embed/" + key + "?host=" + encodeURIComponent(location.hostname);
        root.appendChild(frame);
      }
      frame.style.display = "block";
      btn.setAttribute("aria-expanded", "true");
      if (window.matchMedia("(max-width:480px)").matches) btn.style.display = "none";
    }
    function close() {
      if (frame) frame.style.display = "none";
      btn.style.display = "";
      btn.setAttribute("aria-expanded", "false");
      btn.focus();
    }
    btn.addEventListener("click", function () {
      frame && frame.style.display === "block" ? close() : open();
    });
    window.addEventListener("message", function (e) {
      if (e.origin === base && e.data && e.data.type === "knotly:close") close();
    });
  }
})();
