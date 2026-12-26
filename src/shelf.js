// Tabs you open stay in this browser, so a library is only added once. The song
// list needs a short card per song; the notes are read when a song is opened.
const shelf = (() => {
  let ready;
  const open = () =>
    (ready ??= new Promise((done, fail) => {
      const request = indexedDB.open("stage-live", 1);
      request.onupgradeneeded = () => {
        for (const name of ["cards", "songs"])
          request.result.createObjectStore(name, { keyPath: "id" });
      };
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    }));
  const run = async (access, work) => {
    const task = (await open()).transaction(["cards", "songs"], access);
    return new Promise((done, fail) => {
      const request = work(
        task.objectStore("cards"),
        task.objectStore("songs"),
      );
      task.oncomplete = () => done(request?.result);
      task.onerror = task.onabort = () => fail(task.error);
    });
  };
  return {
    card: ({ id, name, artist, album, format, dur, tracks }) => ({
      ...{ id, name, artist, album, format, dur },
      tuned: songTuning({ tracks }),
      tracks: tracks.map(([label]) => [label]),
      mine: true,
      stub: true,
    }),
    save: (score) =>
      run("readwrite", (cards, songs) => {
        cards.put(shelf.card(score));
        songs.put(score);
      }),
    cards: () => run("readonly", (cards) => cards.getAll()),
    song: (id) => run("readonly", (cards, songs) => songs.get(id)),
    remove: (id) =>
      run("readwrite", (cards, songs) => {
        cards.delete(id);
        songs.delete(id);
      }),
  };
})();
let wanted = 0,
  forgetTimer;
async function fetchSong(i, told) {
  const { id, name } = tracksBySong[i];
  try {
    const score = await shelf.song(id);
    if (!score) throw Error("missing");
    tracksBySong[i] = score;
    if (wanted === i) load(i, told);
  } catch {
    notifyImport("Impossible de relire " + name + ". Ouvre son fichier à nouveau.");
  }
}
async function restoreShelf() {
  const cards = await shelf.cards().catch(() => []);
  for (const card of cards)
    if (!tracksBySong.some((s) => s.id === card.id))
      addEntry(card, tracksBySong.push(card) - 1);
}

// The list groups songs by artist. Yours are filed alphabetically below the
// ones that came with the player.
const optionsList = [],
  artists = [];
function renumber(artist) {
  artist.songs.forEach(({ button }, n) => {
    button.firstChild.textContent = String(n + 1).padStart(2, "0");
  });
}
function addEntry(d, i) {
  const title = d.artist.toUpperCase();
  let artist = artists.find((a) => a.title === title);
  if (!artist) {
    const head = document.createElement("b"),
      group = document.createElement("optgroup");
    head.textContent = group.label = title;
    artist = { title, head, group, songs: [], mine: d.mine };
    const next = d.mine
      ? artists.findIndex((a) => a.mine && a.title > title)
      : -1;
    $("list").insertBefore(head, artists[next]?.head ?? null);
    $("songs").insertBefore(group, artists[next]?.group ?? null);
    artists.splice(next < 0 ? artists.length : next, 0, artist);
  }
  const button = document.createElement("button"),
    option = new Option(d.artist + " · " + d.name, i);
  button.innerHTML =
    "<small></small><span></span><em></em><small>" + fmt(d.dur) + "</small>";
  button.querySelector("span").textContent = d.name;
  button.querySelector("em").textContent = songTuning(d);
  button.onclick = () => {
    $("library").close();
    load(i, true);
  };
  const next = d.mine
    ? artist.songs.findIndex((s) => s.mine && s.name.localeCompare(d.name) > 0)
    : -1;
  $("list").insertBefore(
    button,
    artist.songs[next]?.button ??
      artists[artists.indexOf(artist) + 1]?.head ??
      null,
  );
  artist.group.insertBefore(option, artist.songs[next]?.option ?? null);
  artist.songs.splice(next < 0 ? artist.songs.length : next, 0, {
    ...{ name: d.name, mine: d.mine },
    ...{ button, option, i },
  });
  renumber(artist);
  optionsList[i] = button;
}
function removeEntry(i) {
  const artist = artists.find((a) => a.songs.some((s) => s.i === i)),
    [{ button, option }] = artist.songs.splice(
      artist.songs.findIndex((s) => s.i === i),
      1,
    );
  button.remove();
  option.remove();
  tracksBySong[i].gone = true;
  if (artist.songs.length) return renumber(artist);
  artist.head.remove();
  artist.group.remove();
  artists.splice(artists.indexOf(artist), 1);
}
