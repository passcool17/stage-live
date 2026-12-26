# Stage Live


French edition of this fork: [passcool17.github.io/stage-live](https://passcool17.github.io/stage-live/). The player interface is in French. The tuning button in the top bar shows the active reference pitch beside the tuning. The reference pitch defaults to A = 432 Hz and can be switched to 440 Hz with the 432 Hz / 440 Hz toggle in the tuner or in the tuning list; the choice is kept in the browser. Song playback, the tuner tone and pitch detection follow that reference. Recorded takes are played back as recorded, without a pitch shift. Three public-domain pieces are included as text tablature: Jeux interdits (Romance anonyme), Bourrée en mi mineur (J. S. Bach, BWV 996) and Greensleeves (Traditional), transcribed from Mutopia Project editions (Bourrée and Greensleeves marked public domain there; the Spanish Romance edition is CC BY-SA 2.5, by jeff covey). Ten more pieces were added as text tablature: two original exercises (Blues 12 mesures en Mi, with a 12-bar riff and a pentatonic solo, and Étude rock en power chords, with palm-muted power chords), House of the Rising Sun, Malagueña, Scarborough Fair and Amazing Grace (Traditional), Lágrima (Francisco Tárrega), Canon en ré (Johann Pachelbel), Prélude en do (J. S. Bach, BWV 846) and Ode à la joie (Ludwig van Beethoven). Lágrima and the Prélude follow the Mutopia Project guitar-duo editions (public domain), with both guitar parts joined on one guitar; the Canon adds the ground bass to the Mutopia melody; Amazing Grace follows the Mutopia hymn tune in 3/4. All are in standard tuning. Sixteen more text tabs bring the library to 33 songs, in four packs. Rock & métal: Riffs Drop D (original exercise, in Drop D tuning), Palm-mute gallop, Gamme pentatonique rock and Étude shred alterné (original exercises). Classique guitare vol. 2: Asturias (Isaac Albéniz), the prelude with its repeated B pedal, Capricho Árabe (Francisco Tárrega), Étude en si mineur (Fernando Sor, Op. 35 No. 22) and Sonate au clair de lune (Ludwig van Beethoven, first movement, in Francisco Tárrega's guitar arrangement). Sor and the Moonlight arrangement follow Mutopia Project editions; the Moonlight arrangement is written for a sixth string tuned to D, so its low D notes are moved up an octave to stay in standard tuning, and its triplets are written as eighth notes in 12/8. Capricho Árabe follows the pitches of the Mutopia edition, with grace notes left out and low D notes moved up an octave. Fingerstyle & acoustique: Travis picking, Arpèges mineurs, Blues acoustique and Valse acoustique (original studies). Celtique & trad: Whiskey in the Jar, Danny Boy (Londonderry Air), Drunken Sailor and Foggy Dew (Traditional), arranged for one guitar with alternating bass from tune settings published on thesession.org; the melodies of Whiskey in the Jar, Danny Boy and Foggy Dew are placed one octave lower. Apart from Riffs Drop D, all are in standard tuning.


Open a Guitar Pro file or paste a text tab and learn it phrase by phrase. See where every finger sits, how far a bend is pushed and which way the pick moves. Plug your guitar in, and the tab waits until you have played the right note, follows you through the song or coaches you up to speed.

**[Open the app](https://chriskearney.github.io/stage-live/)** · [Agent guide](AGENTS.md) · [Original project](https://github.com/Cube3868/stage-live) · [47-song web player](https://cubesverse.com/stage/)

This is a fork of [Cube3868/stage-live](https://github.com/Cube3868/stage-live). It adds the realistic player, the five views, the tuner, practice with your own guitar and the layouts for phones and foldables.

![The Player view: a 3D guitarist beside a close-up of a string bend, with the neck map and the tab](docs/player.png)

## Play a song

1. Open **[the app](https://chriskearney.github.io/stage-live/)** in a modern browser with WebGL 2. There is nothing to install and no account, and after the first visit it works offline. The tests run in Chrome or Edge, and those for small screens in WebKit too. To have it all in one file, [build it from source](#build-from-source).
2. Press the orange play key. The note button at the top opens your songs: **Open tabs** there, or drop Guitar Pro files anywhere on the page, one or a whole collection at a time. They stay in that browser until you press **Remove**.
3. Choose an instrument in the menu beside the title. **Solo** isolates it. **Mixer** adjusts every part.
4. Pick a phrase in the orange window, press **Loop** and turn the **Speed** knob down.

## Five views

| View | What it is for |
| --- | --- |
| **Practice** | The neck with a numbered dot for every finger, over the tab and its pitch line. Orange dots sound now, brown ones stay down with the rest of the chord, and hollow ones come next. |
| **Training** | One bend or vibrato from the song at a time, against a pitch dial. Also the tuner. |
| **Player** | A 3D guitarist beside a close-up of the fretting hand, with more cameras, the neck map, the drum kit and the whole band. |
| **Studio** | The amp: gain, tone, room and effects. |
| **Takes** | What you recorded, played against the guide. |

The page looks like a machine of metal, valves and tape. The half circle at the top (`D`) turns it into a flat, dark page that fills the window.

![The Practice view: the neck with finger numbers, the tab, and a take drawn over the guide](docs/practice.png)

## Learn a riff

1. Pick a part, then a phrase. Every part is cut into phrases of one to four bars, named after what is played. The keys beside the window step from one to the next. Drag along the ruler of the tab to loop anything else, or press `[` and `]` at the first and last bar.
2. Turn the speed down as far as 20%. **Tools** has **Speed up each pass**, which starts at 60% and gains 5% every time round, a **Count-in**, a **Click** and the riffs that come back in the song.
3. Read **Now** and **Next** for the finger, string, fret, pick direction and technique. The arrow keys step one note at a time.
4. In **Player**, press **Focus hand** (`F`) at any time. It clears whatever you have dragged or zoomed and picks the angle that shows the current move best. **Bend**, **Fast run** and **Chord** hold one angle. The **Neck map** (`N`) shows the same fingers on an upright neck: orange is sounding, brown stays down, teal rings come next, and a dashed ring marks how far a bend must go. Click the map for the whole neck.
5. **Split** shows the player and the hand together. **Player's eyes** is the view you have of your own hands, **Behind neck** shows the thumb, and **See-through** shows the strings under the fingers.
6. To play along with a real recording, open **Tools**, switch Simulation to **Local recording** and choose your audio file. When a bar begins, enter its number and press **Starts now**. Two or more points follow a band whose tempo drifts.

## Tune for the song

The fork beside the part names the tuning it needs, such as **Drop D** or **Half step down**, and turns orange when your guitar was last tuned another way. Press it, or `T`, and the tuner opens for exactly that tuning. Pluck a string: it finds out which one, shows how far off it is and lights up the peg to turn, with an arrow for the way. Moving from one song to the next, it says what changes, such as "String 6 down a whole step, E to D". Tap a string to hold on to it and to hear how it should sound. There is a list of other tunings for electric, acoustic and bass, and a choice of concert pitch.

## Play it yourself

Press the microphone key with your guitar in an audio interface. With a cable nothing else is heard, so the band can keep playing. A microphone works too, best with headphones on. Then choose above the tab:

- **Wait for me** (`W`) holds the tab at every note until you have played it. If it was another one, it says which fret, which string or how far the bend was off, and marks on the neck where you were.
- **Play along** (`A`) leaves your part to you and colors every note: green when it was right, yellow when it was early or late, red when it was missed.
- **Coach** (`C`) loops one phrase after the other. It gets faster each time you play it right and slower when it does not work yet, so you never have to put the pick down.

What you can already play is kept as a line under the seek bar and as lamps in the list of phrases. **Timing** behind the microphone key measures the delay of your interface. Single notes are told most surely. In a chord, strings that only double another one cannot be told apart.

## Record a take

Press **Record** with a guitar at the microphone or in an audio interface. You are counted in, the phrase plays once, and your pitch is drawn over the guide. Section scores then show where the marks went and what to change, such as "Raise the bend by 28 cents, about 1.3 mm further". **Practice** beside a section loops just that spot, slower. If your guitar is not tuned like the song, you are told so and still get a fair score. No guitar at hand? **Play a demo take** in Takes shows how it works.

Only the click is heard while you record, so the band does not end up in your take. Wearing headphones, switch on **Headphones** in Tools to keep it. Single notes are measured most exactly and chords are only checked for the right notes, so treat a score as an estimate. Takes stay in your browser and are never uploaded. Safari gives files opened from disk no microphone. Use Chrome or Edge to record.

Text tabs understand `h p b r / \ ~ x t <12>` and `PM`. Text has no exact rhythm, so spacing sets the timing unless a row of `w h q e s t` letters sits above the strings. Fingering is an estimate, as is the pick direction when the chart gives none.

## On a phone or a foldable

Phones, foldables and tablets get a layout of their own: everything on one page that never scrolls, with keys large enough for a thumb. One finger turns the guitarist, two zoom and move the picture, and two taps put it back. On the tab, two fingers stretch it and one pulls it along.

A foldable such as the iPhone Duo can stand half folded on a table, or open like a book. The neck and the tab, in large letters, are then on the half you look at, and the keys on the one you press. Browsers that report the hinge switch by themselves. In Safari 27.1 that takes two feature flags, Device Posture API and Viewport Segments API. Otherwise choose **Half folded** behind the three dots and drag the line onto the fold.

![Stage Live on an iPhone Duo: closed, half folded on a table, and open](docs/phone.png)

Open [the app](https://chriskearney.github.io/stage-live/) in Safari and choose **Share**, then **Add to Home Screen**: it opens on the whole screen, works without a network and may use the microphone, which a file cannot in Safari. `npm run site` builds the same site in `dist/site` for any other https address. A push to `main` tests it and publishes it on GitHub Pages.

## Give it to your agent

Copy this prompt into a coding agent with access to your computer. You can also open **Use with AI** in the player to copy it.

```text
Set up Stage Live from https://github.com/chriskearney/stage-live. Read AGENTS.md, run the tests, and open the offline player with all four starter songs. Ask me which Guitar Pro files to add. Keep my files and personalized build local.
```

## Four songs to start with

| Original song | Try this |
| --- | --- |
| [Glass Circuit](examples/Glass%20Circuit.gp5) | Follow the lead through hammer-ons, slides, bends and a pinch harmonic. |
| [Low Orbit](examples/Low%20Orbit.gp5) | Solo the seven-string guitar, then bring in the five-string bass. |
| [Copper Rain](examples/Copper%20Rain.gp5) | Hear the acoustic strings ring over one another in 6/8. Listen for the piano halfway through. |
| [Fault Lines](examples/Fault%20Lines.gp5) | Switch to the overhead kit and count the changing accents in 7/8. |

These are original arrangements by Cube3868. The [Cubesverse edition](https://cubesverse.com/stage/) has a separate 47-song library. Its third-party charts are excluded from this repository and the offline release.

![The drum kit with a lane for every drum and stick letters](docs/drums.png)

## Import and privacy

The picker accepts `.gp3`, `.gp4`, `.gp5`, `.gpx` and `.gp`. The offline player reads scores on your device. Browser storage keeps the tabs you open, your takes, mix levels, amp settings and note adjustments when available. The original files stay unchanged.

**Local recording** plays an audio file alongside a loaded chart. Adjust the offset if needed. An MP3 alone cannot produce fingering, tabs or instrument stems. Solo and track volumes apply to simulated playback.

Stage uses sampled and synthesized instruments. Fingering, harmonic overtones and drum sticking are estimates. It works best with six- or seven-string guitars, four- or five-string basses and standard drum mapping. Other instruments may use keyboard sounds or be skipped. Unusual tunings, ties, repeats and some effects can differ from the score. Import limits include 8 MiB per file, 32 playable parts and 150,000 note events.

## Build from source

Use Node.js 22 or 24 with npm in a clone of this repository.

```sh
npm ci
npm test
npm run build
```

Open `dist/Stage-Live.html`. To test in Chrome with networking disabled, run `npm run test:browser`, `test:human`, `test:audio`, `test:takes`, `test:live` and `test:small` after building, and `test:site` after `npm run site`.

To make a private edition that always opens with your own tabs alongside the four starter songs, supply one or more files or folders. The builder scans only the top level of each folder.

```sh
npm run inspect -- "/path/to/my tabs"
npm run library -- "/path/to/my tabs"
```

Open **dist/My-Stage.html**. A picture named `headstock.svg`, 210 by 124 units, beside your tabs becomes the lettering on the headstock. The personal file contains the selected scores. Keep it private unless you have permission to share them. A normal build always uses the four bundled originals.

## Contributing

See [AGENTS.md](AGENTS.md) for the source layout and verification steps. For bug reports, include the browser, file format, part, bar number and what you expected to see or hear. Attach only scores you can share.

The original code and example scores are [MIT licensed](LICENSE). The samples and bundled libraries retain their [own licenses and credits](THIRD_PARTY.md).
