// The page as a web site, for a phone. From the Home Screen it opens without
// the browser around it, works offline and, over https, may hear your guitar.
// npm run site, or node site.mjs dist/My-Stage.html for a private one.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const page = process.argv[2] || "dist/Stage-Live.html",
  out = "dist/site/",
  icons = [180, 192, 512].map((n) => `icon-${n}.png`),
  icon = (n, more) => ({
    ...{ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" },
    ...more,
  }),
  manifest = JSON.stringify({
    ...{ id: "./", start_url: "./", scope: "./" },
    ...{ name: "Stage Live", short_name: "Stage Live" },
    description: "Apprends des morceaux, des riffs et des solos de guitare à partir de tes tablatures.",
    ...{ display: "standalone", orientation: "any" },
    ...{ background_color: "#e9ddcc", theme_color: "#100f0e" },
    icons: [icon(192), icon(512), icon(512, { purpose: "maskable" })],
  }),
  html = readFileSync(page, "utf8").replace(
    "</head>",
    () =>
      '<link rel="manifest" href="app.webmanifest"><link rel="apple-touch-icon" href="icon-180.png">' +
      '<script>isSecureContext&&navigator.serviceWorker?.register("sw.js").catch(()=>{})</script></head>',
  ),
  card = readFileSync("assets/og-card.png"),
  mark = createHash("sha256")
    .update(html)
    .update(manifest)
    .update(card)
    .digest("hex"),
  // Kept whole on the device. A new build replaces it the next time it opens.
  // It asks for its files by an address of its own, or a browser or a host
  // that keeps answers for a while would hand it the page of the last build.
  worker = `const kept="stage-live-${mark.slice(0, 12)}"
const keep=async(name)=>{const answer=await fetch(name+"?"+kept,{cache:"reload"});if(!answer.ok)throw Error(name+" "+answer.status);await(await caches.open(kept)).put(name,answer)}
addEventListener("install",(e)=>e.waitUntil(Promise.all(${JSON.stringify(["./", "app.webmanifest", "og-card.png", ...icons])}.map(keep)).then(()=>skipWaiting())))
addEventListener("activate",(e)=>e.waitUntil(caches.keys().then((all)=>Promise.all(all.filter((n)=>n.startsWith("stage-live-")&&n!==kept).map((n)=>caches.delete(n)))).then(()=>clients.claim())))
addEventListener("fetch",(e)=>{if(e.request.method==="GET")e.respondWith(caches.match(e.request.mode==="navigate"?"./":e.request).then((hit)=>hit||fetch(e.request)))})
`;
mkdirSync(out, { recursive: true });
writeFileSync(out + "index.html", html);
writeFileSync(out + "app.webmanifest", manifest);
writeFileSync(out + "sw.js", worker);
for (const n of icons) copyFileSync("assets/icon/" + n, out + n);
writeFileSync(out + "og-card.png", card);
console.log(`Built ${out} from ${page}. Put it on any https address.`);
