// "Class is live: Join" banner. Reads boards/{b}.liveVr (no names, no join code on it).
export function mountBanner(host, { live, currentFile = "", onJoin }) {
  const el = document.createElement("div"); el.className = "mp-banner mp-joinbar"; el.id = "mpJoinBanner"; el.setAttribute("role", "status");
  const txt = document.createElement("span"); const btn = document.createElement("button"); btn.type = "button"; btn.className = "mp-btn mp-primary"; btn.textContent = "Join";
  el.append(txt, btn); host.append(el);
  const render = (lv) => {
    el.hidden = !lv; if (!lv) return;
    txt.textContent = "Class is live: " + (lv.title || "VR lab") + ".";
    btn.onclick = () => onJoin(lv, lv.file && currentFile && lv.file !== currentFile);
  };
  render(live);
  return { el, render, destroy() { el.remove(); } };
}
/** URL to open when joining: the live lab with the forwarded board context plus mp=<sid>. */
export function joinUrl(lv, search = location.search) {
  const q = new URLSearchParams(search); q.set("mp", lv.sid);
  if (lv.lite) q.set("mplite", "1"); else q.delete("mplite"); // Lite sessions live on the board doc: students must use the Lite transport
  return (lv.file || location.pathname.split("/").pop()) + "?" + q.toString();
}
