import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

import { build, transform } from "esbuild";
import { catalog, collect, examples } from "./catalog.mjs";

const text = (p) => readFileSync(p, "utf8").replace(/^\uFEFF/, "");
const base64 = (data) => data.toString("base64");
// The tenth byte names the system that packed it. Without it, the same source
// gives the same page everywhere.
const zip = (src) => base64(gzipSync(src, { level: 9 }).fill(255, 9, 10));
const opts = {
  bundle: true,
  write: false,
  minify: true,
  legalComments: "inline",
  format: "iife",
  target: "es2022",
  platform: "browser",
};
// The renderer, transport and controls share a lexical scope. Keep the order explicit.
const imports = `import * as T from 'three';
import {fretThumbBones,fretBones,pickBones,pickThumbBones,wristShift,solveDigit} from './src/kinematics.mjs';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {HumanStage} from './src/human/stage.js';
import {findPhrases,splitGroups,nameGroup,attacks,worth,tuningName,bendTop,bendWord} from './src/phrases.mjs';
import {Tuner,advice,changes,changeWords,inFlats,letter,noteName,spell,tunings,usual} from './src/tuning.mjs';
import {Listener,trackPitch,halve,pluck,exact} from './src/pitch.mjs';
import {setConcertA,concertPitch,concertRatio} from './src/concert.mjs';
import {grade,demoVoices} from './src/grade.mjs';
import {Ear,Follower,written} from './src/follow.mjs';
import {CLEAN,dayOf,daysInRow,level,newBook,nextUp,passed,phraseKey,played} from './src/progress.mjs';
const bank=${text("assets/bank.json")};`;
const source = JSON.parse(text("src/order.json"))
  .map((n) => text("src/" + n + ".js"))
  .join("\n;\n");
const js = (
  await build({
    ...opts,
    stdin: { contents: imports + "\n" + source, resolveDir: process.cwd() },
  })
).outputFiles[0].text;
const worker = (await build({ ...opts, entryPoints: ["src/worker.mjs"] }))
  .outputFiles[0].text;
const args = process.argv.slice(2);
const custom = args[0] === "--library";
if (args.length && !custom)
  throw Error("Use npm run library -- <file or folder> to add local scores.");
const demo = catalog([...examples, ...(custom ? collect(args.slice(1)) : [])]);
const output = custom ? "dist/My-Stage.html" : "dist/Stage-Live.html";
console.log("Library:", demo.map((s) => s.name).join(", "));
// A picture for the headstock, 210 by 124 mm, can lie next to the tabs.
const art = args
  .slice(1)
  .map((p) => join(statSync(p).isDirectory() ? p : dirname(p), "headstock.svg"))
  .find(existsSync);
if (art) console.log("Headstock:", art);
// The player model and its textures, unpacked when the 3D view starts.
const humanFiles = Object.fromEntries(
  readdirSync("assets/human").map((n) => [
    n,
    zip(readFileSync("assets/human/" + n)),
  ]),
);
const boot = `(async()=>{
 const bytes=s=>Uint8Array.fromBase64?.(s)??Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 const open=s=>new Response(new Blob([bytes(s)]).stream().pipeThrough(new DecompressionStream('gzip')))
 const unpack=s=>open(s).text()
 const humanFiles=${JSON.stringify(humanFiles)}
 for(const n in humanFiles)humanFiles[n]=open(humanFiles[n]).arrayBuffer().then(b=>new Uint8Array(b))
 window.humanFile=n=>humanFiles[n]
 ${art ? "window.headstockArt=" + JSON.stringify(text(art)).replaceAll("<", "\\x3c") : ""}
 try{
 window.decodeImporter=()=>unpack('${zip(worker)}')
 const ctx=new OfflineAudioContext(1,32000,32000)
 const sound=ctx.decodeAudioData(bytes('${base64(readFileSync("assets/instruments.ogg"))}').buffer).catch(()=>ctx.decodeAudioData(bytes('${base64(readFileSync("assets/instruments.m4a"))}').buffer))
 const [audio,code,score]=await Promise.all([sound,unpack('${zip(js)}'),unpack('${zip(JSON.stringify(demo))}')])
 window.instrumentData=audio.getChannelData(0);window.songsData=JSON.parse(score)
 const tag=document.createElement('script');tag.textContent=code;document.body.appendChild(tag)
 if(document.querySelector('main').inert)throw Error('Player failed to initialize.')
 }catch(error){document.querySelector('#curtain')?.remove();document.querySelector('#name').textContent='Ouvre dans un navigateur récent avec WebGL 2 et le son activé.';console.error(error)}
})()`;
const notices = [
  "LICENSE",
  "THIRD_PARTY.md",
  "node_modules/three/LICENSE",
  "node_modules/@coderline/alphatab/LICENSE",
  "node_modules/@coderline/alphatab/LICENSE.header",
  "node_modules/@fontsource/barlow-condensed/LICENSE",
]
  .map(text)
  .join("\n\n");
// The lettering travels inside the page, so it looks the same offline.
const fonts = [
  ["600", "normal"],
  ["700", "normal"],
  ["700", "italic"],
  ["800", "italic"],
]
  .map(
    ([weight, style]) =>
      `@font-face{font-family:"Barlow Condensed";font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${base64(
        readFileSync(
          `node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-${weight}-${style}.woff2`,
        ),
      )}) format("woff2")}`,
  )
  .join("\n");
// Barlow Condensed has neither ♭ nor ♯, so these two are ours.
const signs = `@font-face{font-family:"Stage Signs";font-weight:600 800;src:url(data:font/woff2;base64,${base64(readFileSync("assets/signs.woff2"))}) format("woff2")}`;
const css = (
  await transform(
    ["style", "small", "clean"]
      .map((n) => text("src/" + n + ".css"))
      .join("\n"),
    {
      ...{ loader: "css", minify: true },
      target: ["chrome110", "firefox115", "safari16"],
    },
  )
).code;
const html = text("src/index.html")
  .replace(
    "/*ICON*/",
    () =>
      "data:image/svg+xml;base64," +
      base64(Buffer.from(text("assets/icon/icon.svg").replace(/\n */g, " "))),
  )
  .replace("/*STYLE*/", () => fonts + signs + css)
  .replace("/*BUNDLE*/", () => boot)
  .replace(
    "</body>",
    () =>
      '<template id="licenses">' +
      notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</template></body>",
  );
mkdirSync("dist", { recursive: true });
writeFileSync(output, html);
console.log(
  "Built " +
    output +
    ", " +
    (Buffer.byteLength(html) / 1048576).toFixed(2) +
    " MiB",
);
