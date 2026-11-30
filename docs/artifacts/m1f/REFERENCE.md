# M1-F disposable composition reference

This is an original mechanical acceptance study, not a finished carol. It uses 96 ticks per quarter, 3/4 (288 ticks per measure), 12 measures from tick 0 through 3456, bass-clef cello and treble-clef accompaniment. The initial musical material is defined by `createCelloStudyFixture` and `createCarolFixture`; `scripts/test-midi-m1f.mjs` changes the meter and track ends before opening the editor. The browser fixture edits lyrics and adds the three eighth notes specified below. All velocities are 85; cello uses channel 1 and accompaniment channel 2 (human numbering).

The intended cello notes, `(start, end, MIDI pitch)`, are:

```
(0,96,36) (96,288,43) (288,336,46) (336,384,45)
(384,528,48) (528,576,47) (672,864,40)
(1152,1248,38) (1248,1344,45) (1344,1536,49)
(1536,1728,36) (1536,1728,43) (1728,1824,51)
(1920,1968,60) (1968,2016,60) (2016,2064,60)
(2304,2688,33) (2496,2520,55) (2520,2544,55)
(2544,2616,54) (2616,2640,50) (2640,2736,48)
(2640,2736,49) (2640,2736,52) (2880,2976,36)
```

The accompaniment has `(0,384,67)`, `(768,1152,69)`, `(1536,1920,71)`, `(2304,2688,72)`. The explicit quarter rest entered after the added phrase advances from 2064 to 2160; the unoccupied interval continues to 2304. Both tracks end at 3456. The cello double stop is at 1536; the low cello note from 2304 to 2688 crosses a measure boundary. The cello's final sounding note ends at 2976, leaving trailing silence.

Verse 1 contains `Bright` at 0, `can-` at 96, `dles` at 288, `glow!` at 384, `gently` at 672 and `wonderfully` at 1344. Verse 2 contains `Gentle` at 0 with an extension to 96. Verse 3 contains `Third` at 0. These are test words rather than three complete carol verses. The accompaniment contains `Sing` at 0 and `peace.` at 768. Verse IDs are generated at runtime and vary between runs.

Reproduce the disposable editor and publication sequence from the repository root using `node scripts/test-midi-m1f.mjs` followed by `node scripts/test-midi-m1f-publication.mjs`; both require Chromium and permitted local loopback. They replace the generated evidence in this directory, never the user's Notebook. The second script installs the current hash-named runtime in the disposable Notebook. To view the retained Notebook, run `python3 -m http.server 8000 --directory docs/artifacts/m1f/Notebook` and open `http://localhost:8000/carols.html`. For manual listening, play each widget on speakers or headphones and compare note timing, melody and track filtering with the MIDI editor; test Stop and restart. No person has listened as part of this test.
