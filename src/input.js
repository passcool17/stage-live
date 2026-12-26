// Your guitar coming in: which input and channel, how loud it is, and hearing
// it through the amp. Takes, drills, the tuner and playing along read `ears`.
const ears = {
    on: false,
    ring: new Float32Array(32768), // the last stretch of sound
    heard: null, // the last reading, see listen()
    name: "", // of the input in use
    lane: 0, // its channel
    only: -1, // the channel chosen by hand
    power: [0, 0],
    peak: 0, // 0 to 1, falling slowly
    top: 0, // the loudest for a while
  },
  hearers = []; // called with every new block: (seconds, samples)
// Names of things you plug a guitar into, and of things that hear the room
const PLUGS =
    /scarlett|focusrite|clarett|vocaster|irig|apogee|\bjam\b|duet|\bvolt\b|apollo|universal audio|audient|\bevo\b|motu|\bm[246]\b|behringer|\bumc|u-?phoria|\bzoom\b|\bboss\b|katana|helix|hx |pod go|line 6|steinberg|\bur\d|presonus|audiobox|quantum|tascam|\bus-\d|\bssl|solid state|roland|rubix|mixer|minifuse|audiofuse|komplete|m-audio|m-track|\bair 192|\besi\b|\brme\b|babyface|cortex|neural|fractal|axe-?fx|kemper|headrush|mooer|\bnux\b|fender|mustang|link i\/o|spark|yamaha|\bthr|blackstar|\bvox\b|rocksmith|guitar|interface|line in|usb audio|codec/i,
  ROOM =
    /built-?in|internal|macbook|imac|iphone|ipad|airpods|headset|webcam|camera|display|\bmic(rophone)?\b/i;
// A cable from the guitar hears nothing of what the speakers play.
const direct = () =>
  ears.on &&
  (keep("cable." + ears.name) ?? (PLUGS.test(ears.name) ? "on" : "off")) ===
    "on";

const tapCode = `registerProcessor("tap",class extends AudioWorkletProcessor{
constructor(){super();this.b=[];this.n=0}
process([x]){if(!x.length)return true
if(this.b.length!==x.length){this.b=x.map(()=>new Float32Array(512));this.n=0}
x.forEach((c,i)=>this.b[i].set(c,this.n));this.n+=x[0].length
if(this.n>=512){this.port.postMessage([currentTime+(x[0].length-512)/sampleRate,this.b.map(c=>c.slice())]);this.n=0}
return true}})`;
const askFor = (id) =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      ...(id ? { deviceId: { exact: id } } : {}),
      ...{ echoCancellation: false, noiseSuppression: false },
      ...{ autoGainControl: false, channelCount: { ideal: 2 } },
    },
  });
// The inputs of this device. Their names are only known once one was allowed.
async function listInputs() {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput" && d.deviceId && d.label,
    ),
    real = all.filter((d) => !/^(default|communications)$/.test(d.deviceId));
  return real.length ? real : all;
}
const plainName = (label) =>
  label
    .replace(/^default\s*-\s*/i, "")
    .replace(/\s*\([\da-f]{4}:[\da-f]{4}\)$/i, "");
async function openMic(id = null) {
  if (ears.on) return true;
  audio();
  session("play-and-record");
  const safari = /^((?!chrom|edg|android).)*safari/i.test(navigator.userAgent);
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error("none");
    ears.stream = await askFor(id);
    if (!id) {
      // Rather the one you chose last time, or whatever a guitar plugs into
      const now = plainName(ears.stream.getAudioTracks()[0].label),
        list = await listInputs().catch(() => []),
        is = (d, name) => plainName(d.label) === name,
        better =
          list.find((d) => is(d, keep("input"))) ||
          (!PLUGS.test(now) &&
            list.find((d) => PLUGS.test(d.label) && !ROOM.test(d.label)));
      if (better && !is(better, now)) {
        const other = await askFor(better.deviceId).catch(() => null);
        if (other) {
          ears.stream.getTracks().forEach((t) => t.stop());
          ears.stream = other;
        }
      }
    }
  } catch (e) {
    session("playback");
    const disk = safari && location.protocol === "file:";
    notifyImport(
      disk
        ? "Safari ne laisse pas une page ouverte depuis ton disque entendre ta guitare. Ouvre ce même fichier dans Edge ou Chrome."
        : e.name === "NotFoundError"
          ? "Aucune entrée trouvée. Branche ton interface audio ou un micro."
          : e.name === "NotReadableError"
            ? "Une autre appli utilise cette entrée. Ferme-la, puis réessaie."
            : "L’entrée est bloquée. Autorise le micro pour cette page dans ton navigateur, puis réessaie. Les interfaces audio comptent aussi comme un micro.",
      true,
      tuning() ? null : ["Montre-moi une prise démo", () => demoTake()],
    );
    return false;
  }
  const track = ears.stream.getAudioTracks()[0];
  ears.name = plainName(track.label) || "Micro";
  ears.id = track.getSettings?.().deviceId;
  ears.power = [0, 0];
  ears.lane = 0;
  ears.only = +(keep("lane." + ears.name) ?? -1);
  ears.peak = ears.top = 0;
  ears.source = ac.createMediaStreamSource(ears.stream);
  try {
    // Pages opened from disk may load this from a data address, not from a blob.
    await ac.audioWorklet.addModule(
      "data:text/javascript;base64," + btoa(tapCode),
    );
    ears.node = new AudioWorkletNode(ac, "tap", { numberOfOutputs: 1 });
    ears.node.port.onmessage = (e) => hearBlock(...e.data);
  } catch {
    ears.node = ac.createScriptProcessor(1024, 2, 1);
    ears.node.onaudioprocess = ({ inputBuffer: b }) =>
      hearBlock(
        ac.currentTime - 1024 / ac.sampleRate,
        Array.from({ length: b.numberOfChannels }, (_, i) =>
          b.getChannelData(i).slice(),
        ),
      );
  }
  const mute = gain(0);
  ears.source.connect(ears.node).connect(mute).connect(ac.destination);
  track.onended = () => {
    closeMic();
    notifyImport("L’entrée a été débranchée.");
  };
  ears.on = true;
  press("mic", true);
  if (keep("monitor") === "on" && direct()) plugIn();
  showInput();
  dirty = true;
  return true;
}
function closeMic() {
  if (!ears.on) return;
  dropTake();
  setLive("off");
  unplug();
  ears.on = false;
  ears.heard = null;
  ears.source.disconnect();
  ears.node.disconnect();
  ears.stream.getTracks().forEach((t) => {
    t.onended = null;
    t.stop();
  });
  session("playback");
  press("mic", false);
  showInput();
  dirty = true;
}
function hearBlock(time, lanes) {
  if (!ears.on) return;
  // On its own, the ear follows the louder channel: that is where the cable is.
  lanes.forEach((data, i) => {
    let power = 0;
    for (let j = 0; j < data.length; j += 2) power += data[j] ** 2;
    ears.power[i] = mix(ears.power[i] ?? 0, (2 * power) / data.length, 0.02);
  });
  const { ring, power, only } = ears,
    other = 1 - ears.lane;
  if (only >= 0) setLane(Math.min(only, lanes.length - 1));
  else if (
    lanes[other] &&
    power[other] > 1e-6 &&
    power[other] > 5 * power[1 - other]
  )
    setLane(other);
  const data = lanes[ears.lane] || lanes[0];
  ring.copyWithin(0, data.length);
  ring.set(data, ring.length - data.length);
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  ears.peak = Math.max(peak, ears.peak * 0.93);
  ears.top = Math.max(peak, ears.top * 0.9985);
  ears.time = time + data.length / ac.sampleRate;
  ears.fresh = true;
  if (taping && !taping.pcm) taping.blocks.push([time, data]);
  for (const f of hearers) f(time, data);
}
function setLane(i) {
  if (i === ears.lane) return;
  ears.lane = i;
  if (ears.dry) wireLane();
}
// The lowest note there is to hear now
const lowestNote = () =>
  tuning() ? tuneFloor() : k < 2 ? Math.min(...part[2]) - 2 : 40;
const spanFor = (low) => clamp(2.7 / low, 0.036, 0.085);
// The pitch right now, looked for at most once per frame
function listen() {
  if (!ears.on) return null;
  if (!ears.fresh) return ears.heard;
  ears.fresh = false;
  const rate = ac.sampleRate,
    lowest = freq(lowestNote()),
    span = spanFor(lowest),
    n = Math.min(ears.ring.length, Math.ceil(span * rate * 1.5) & ~3),
    x = halve(ears.ring.subarray(ears.ring.length - n)),
    y = halve(x);
  if (ears.lowest !== lowest || ears.rate !== rate) {
    ears.lowest = lowest;
    ears.rate = rate;
    ears.ear = new Listener(rate, { low: lowest, high: 1500, span });
  }
  const [midi, clear] = ears.ear.hear(x, y, n / 2);
  let power = 0;
  for (const v of x) power += v * v;
  return (ears.heard = {
    ...{ midi: clear > 0.8 ? midi : NaN, clear },
    level: 10 * Math.log10(power / x.length + 1e-12),
    time: ears.time - n / 2 / rate,
  });
}
// How late your notes arrive, in seconds: learned from your takes and from the
// timing test, for each input on its own.
const lateness = () =>
  +(keep("delay." + ears.name) || keep("delay")) ||
  (ac.outputLatency || 0.012) + 0.012;
const learnLateness = (seconds) =>
  keep("delay." + ears.name, clamp(seconds, 0, 0.4).toFixed(3));
// The band may keep playing while you record when it cannot be heard back.
const bandMayPlay = () => isOn("phones") || direct();

/* Hear yourself through the amp */
function wireLane() {
  ears.split.disconnect();
  ears.split.connect(ears.dry, ears.lane);
}
function plugIn() {
  unplug();
  if (!ears.on || k > 1) return;
  ears.split = ac.createChannelSplitter(2);
  ears.dry = gain(+(keep("monitorLevel") || 60) / 12);
  ears.source.connect(ears.split);
  wireLane();
  const label = part[0];
  ears.sounds = [si, fi, Object.values(links).join(), standby].join();
  ears.amp = chain(
    ...[fi, k === 0 && /clean|acoustic/i.test(label)],
    k === 0 && /solo|lead guitar|final lead/i.test(label),
    master,
  );
  if (standby) ears.dry.connect(ears.amp.input);
}
function unplug() {
  if (!ears.amp) return;
  ears.split.disconnect();
  ears.dry.disconnect();
  ears.amp.bus.disconnect();
  for (const o of ears.amp.mod) o.stop();
  ears.amp = ears.dry = null;
}

/* The box behind the microphone key */
const inputBox = $("inputBox");
$("mic").onclick = async () => {
  showInput();
  inputBox.showModal();
  if (!ears.on && (await openMic())) return;
  if (!ears.on) inputBox.close();
};
$("inputOff").onclick = () => {
  if (ears.on) {
    closeMic();
    inputBox.close();
  } else openMic().then((on) => on || inputBox.close());
};
async function changeInput(id) {
  const name = plainName(
    (await listInputs()).find((d) => d.deviceId === id)?.label || "",
  );
  if (name) keep("input", name);
  const was = live.mode;
  closeMic();
  if (await openMic(id)) setLive(was);
}
$("inputDevice").onchange = (e) => changeInput(e.target.value);
async function showInput() {
  const on = ears.on,
    pick = $("inputDevice");
  $("inputOff").textContent = on ? "Désactiver" : "Activer";
  $("inputOff").classList.toggle("hot", !on);
  $("inputMore").hidden = !on;
  for (const b of $("inputKind").children)
    press(b, (b.dataset.kind === "cable") === direct());
  for (const b of $("inputLane").children)
    press(b, +b.dataset.lane === ears.only);
  press("monitor", !!ears.amp);
  $("monitorLevel").value = +(keep("monitorLevel") || 60);
  $("monitorNote").textContent = direct()
    ? "Si ça semble en retard, écoute plutôt par ton interface."
    : "Seulement avec un casque : près des haut-parleurs, un micro siffle.";
  if (!on) return;
  const list = await listInputs().catch(() => []),
    now =
      list.find((d) => d.deviceId === ears.id) ??
      list.find((d) => plainName(d.label) === ears.name);
  if (!now) list.unshift({ label: ears.name, deviceId: ears.id });
  pick.replaceChildren(
    ...list.map((d) => new Option(plainName(d.label), d.deviceId)),
  );
  pick.value = now?.deviceId ?? ears.id;
}
for (const b of $("inputKind").children)
  b.onclick = () => {
    keep("cable." + ears.name, b.dataset.kind === "cable" ? "on" : "off");
    showInput();
  };
for (const b of $("inputLane").children)
  b.onclick = () => {
    ears.only = +b.dataset.lane;
    keep("lane." + ears.name, ears.only);
    showInput();
  };
$("monitor").onclick = () => {
  if (ears.amp) unplug();
  else plugIn();
  keep("monitor", ears.amp ? "on" : "off");
  showInput();
};
$("monitorLevel").oninput = (e) => {
  keep("monitorLevel", e.target.value);
  ears.dry?.gain.setTargetAtTime(e.target.value / 12, ac.currentTime, 0.02);
};
navigator.mediaDevices?.addEventListener?.("devicechange", () => {
  if (inputBox.open) showInput();
});
// Once per picture while the box is open
function inputFrame() {
  // Another part or another switch in Studio means another sound.
  if (
    ears.amp &&
    ears.sounds !== [si, fi, Object.values(links).join(), standby].join()
  )
    plugIn();
  if (!inputBox.open || !ears.on) return;
  const now = decibels(ears.peak),
    top = decibels(ears.top),
    heard = listen(),
    cents = heard?.midi === heard?.midi && heard ? heard.midi : NaN;
  $("inputLevel").style.setProperty(
    "--p",
    clamp(((now + 60) / 60) * 100, 0, 100) + "%",
  );
  $("inputLevel").dataset.state = top > -1 ? "hot" : top > -30 ? "good" : "low";
  $("inputSays").textContent =
    top > -1
      ? "Trop fort : baisse un peu le gain de ton interface."
      : top < -58
        ? "Rien pour l’instant. Joue une corde, et vérifie le câble et le volume de ta guitare."
        : top < -30
          ? "Faible, mais correct. Monte le gain si des notes sont manquées."
          : "Bon niveau.";
  const near = Math.round(cents);
  $("inputNote").textContent =
    cents === cents
      ? pitch(near) +
        (Math.abs(cents - near) < 0.04
          ? ""
          : (cents < near ? " −" : " +") +
            Math.round(Math.abs(cents - near) * 100))
      : "";
}
