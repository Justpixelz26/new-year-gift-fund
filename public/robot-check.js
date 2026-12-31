const out = document.getElementById("out"), say = (t) => { out.textContent = t; };
fetch("/api/state").then((r) => r.json()).then((s) => {
  const k = document.createElement("script"); k.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  k.onload = () => { say("Widget loaded on " + location.host); window.turnstile.render("#box", { sitekey: s.turnstileSiteKey, theme: "dark", callback: () => say("PASSED on " + location.host), "error-callback": (c) => { say("ERROR " + c + " on " + location.host); return true; } }); };
  k.onerror = () => say("Cloudflare script blocked"); document.head.append(k);
});
