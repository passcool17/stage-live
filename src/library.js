const picker = $("scoreFile");
const openButton = $("openScore");
let importing = false;
let dismiss;
function notifyImport(message, stay = false, action = null) {
  clearTimeout(dismiss);
  const box = $("notice"),
    button = (text, act) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = () => {
        box.hidden = true;
        act?.();
      };
      box.append(b);
    };
  const words = document.createElement("span");
  words.textContent = message;
  box.replaceChildren(words);
  if (action) button(...action);
  if (action || stay) button("Fermer");
  box.hidden = false;
  $("face").scrollTop = 0;
  if (!stay) dismiss = setTimeout(() => (box.hidden = true), 6500);
}
const readable = /\.(gp[345x]?|txt|tab)$/i;
async function fingerprint(file, data) {
  if (!crypto.subtle)
    return file.name + "-" + file.size + "-" + file.lastModified;
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
async function readScoreFile(file, scriptURL) {
  let worker, timer;
  try {
    const data = await file.arrayBuffer();
    return await new Promise((resolve, reject) => {
      worker = new Worker(scriptURL);
      timer = setTimeout(
        () =>
          reject(
            Error("Cette tablature a mis trop de temps à se lire. Essaie un arrangement plus petit."),
          ),
        20000,
      );
      worker.onerror = () =>
        reject(Error("La lecture de la tablature s’est arrêtée. Essaie un autre fichier."));
      worker.onmessage = ({ data }) =>
        data.error ? reject(Error(data.error)) : resolve(data.score);
      worker.postMessage({ bytes: new Uint8Array(data), name: file.name }, [
        data,
      ]);
    });
  } finally {
    clearTimeout(timer);
    worker?.terminate();
  }
}
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
async function openFiles(list) {
  if (!list.length || importing) return;
  const files = [...list].filter((f) => readable.test(f.name)),
    many = files.length > 1;
  if (!files.length)
    return notifyImport(
      "Choisis des fichiers Guitar Pro (.gp3–.gp5, .gpx, .gp) ou des tablatures texte (.txt, .tab).",
    );
  importing = true;
  openButton.disabled = true;
  pause();
  let scriptURL,
    index = -1,
    added = 0,
    known = 0,
    stored = true;
  const failed = [];
  for (const [n, file] of files.entries())
    try {
      notifyImport(
        many
          ? "Lecture " + (n + 1) + " sur " + files.length + " · " + file.name
          : "Lecture de " + file.name + "…",
      );
      if (!file.size || file.size > 8388608)
        throw Error("Choisis une tablature non vide de 8 Mio au plus.");
      const id = await fingerprint(file, await file.arrayBuffer());
      index = tracksBySong.findIndex((s) => s.id === id && !s.gone);
      if (index >= 0) {
        known++;
        continue;
      }
      scriptURL ??= URL.createObjectURL(
        new Blob([await window.decodeImporter()], { type: "text/javascript" }),
      );
      const score = await readScoreFile(file, scriptURL);
      score.id = id;
      score.mine = true;
      const kept = await shelf.save(score).then(
        () => true,
        () => false,
      );
      stored &&= kept;
      // In a big batch only the card stays in memory until the song is opened.
      const entry = many && kept ? shelf.card(score) : score;
      index = tracksBySong.push(entry) - 1;
      addEntry(entry, index);
      added++;
    } catch (err) {
      failed.push([file.name, err.message]);
    }
  if (scriptURL) URL.revokeObjectURL(scriptURL);
  picker.value = "";
  openButton.disabled = false;
  importing = false;
  if (added) navigator.storage?.persist?.().catch(() => {});
  if (added || known) {
    $("filterSongs").value = "";
    $("filterSongs").dispatchEvent(new Event("input"));
  }
  const visit = stored
    ? ""
    : " Ce navigateur n’a pas voulu les garder, alors ils restent jusqu’à ce que tu fermes la page.";
  if (many) {
    if (!$("library").open) openSongs();
    notifyImport(
      (added ? (added > 1 ? added + " morceaux ajoutés" : added + " morceau ajouté") + ". " : "") +
        (known ? (known > 1 ? known + " morceaux déjà présents. " : known + " morceau déjà présent. ") : "") +
        (failed.length
          ? "Impossible de lire " + failed.map(([name]) => name).join(", ") + "."
          : "Choisis-en un dans la liste.") +
        visit,
      failed.length > 0,
    );
    return;
  }
  if (failed.length) return notifyImport("Import échoué. " + failed[0][1]);
  setBand(false);
  load(index);
  $("library").close();
  const news = tuneNews();
  notifyImport(
    tracksBySong[index].name +
      " · " +
      (tracksBySong[index].tracks.length > 1 ? tracksBySong[index].tracks.length + " parties" : "1 partie") +
      ". " +
      (tracksBySong[index].warnings?.join(" · ") || "Appuie sur Lecture pour commencer.") +
      visit +
      (news ? " " + news : ""),
    false,
    news ? ["Accorder", openTuner] : null,
  );
}
openButton.onclick = () => picker.click();
picker.onchange = () => openFiles(picker.files);
window.addEventListener("dragover", (event) => {
  if (event.dataTransfer.types.includes("Files")) event.preventDefault();
});
window.addEventListener("drop", (event) => {
  event.preventDefault();
  openFiles(event.dataTransfer.files);
});
restoreShelf();

// Removing takes a second click, since the file has to be found again to undo it.
function forgetReset() {
  clearTimeout(forgetTimer);
  $("forget").hidden = !song?.mine;
  $("forget").textContent = "Retirer";
}
$("forget").onclick = async () => {
  if ($("forget").textContent === "Retirer") {
    $("forget").textContent = "Clique encore pour retirer";
    forgetTimer = setTimeout(forgetReset, 4000);
    return;
  }
  const { id, name } = song;
  try {
    await shelf.remove(id);
  } catch {}
  removeEntry(si);
  $("library").close();
  load(0);
  notifyImport(name + " retiré. Ton fichier n’est pas modifié.");
};

$("agent").onclick = () => {
  pause();
  $("library").close();
  $("copyPrompt").textContent = "Copier la consigne";
  $("handoff").showModal();
};
$("copyPrompt").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("prompt").value);
    $("copyPrompt").textContent = "Copié";
  } catch {
    $("prompt").select();
    $("copyPrompt").textContent = "Sélectionné · copie le texte";
  }
};
