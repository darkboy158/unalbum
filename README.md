# unalbum

Cuts one scan of several old prints into separate, straight photos, on your own computer.

![Six crooked prints lift off a scan and line up as straight photos](docs/lift-off.jpg)

Download [`index.html`](index.html) and open it in Chrome or Edge. That one file is the whole tool. Or, with Node 20 or later:

```
npx github:darkboy158/unalbum
```

## What it does

You lay four to eight prints on the scanner and scan them together. You get one big, crooked picture. Drop it on the page and unalbum

- finds each print, cuts it out and sets it straight,
- marks the photos it is not sure about with "please check",
- tells you when something larger on the scan was not cut out,
- saves all of them in one ZIP, or one by one.

Nothing is sent anywhere. The page works without internet, and its own security rule forbids it to contact any server.

## How to use it

1. Click **Choose your scans**, or drop the files on the page. JPEG, PNG, WebP and TIFF work, many at a time.
2. Look at the photos. If one is cut wrongly, click **Fix the edges**. Pull the corners with the mouse, a finger or the arrow keys. You can add a missed photo, remove one, turn it, cut it in two, and undo. If the page says **Something on this scan was not cut out**, click **Show me**. It frames the place, and you say whether there is a photo.
3. Type an album name and a year if you like. They go into the file names and into the photos themselves, so photo programs sort them by the right year.
4. Click **Save all photos**.

**Refresh faded colours** is off until you turn it on. It opens up the tones of a faded print and takes away the colour cast. Click a photo to change the strength and to compare it with the scan by sliding. It only moves tones. It never adds detail that is not in the scan.

No scan at hand? The first screen has a sample.

### As a command

```
npx github:darkboy158/unalbum scans/ --out photos/ --album "Summer at the lake" --year 1974
```

It uses the same code to find and cut the prints. It reads JPEG, PNG and TIFF, and it never replaces a file. It also says when something was not cut out, and where. `--list` only says what it finds, `--refresh` brings colours back, `--png` saves without loss. `--help` shows everything.

## What is kept and what is lost

- **Size**: one pixel of the scan stays one pixel of the photo. A thin edge of 0.2% is trimmed from each side to take away the last line of background. Where a shadow hides the side of a print, a line of 1 or 2 pixels can still stay. You can see one on the right side of photo 3 of the sample. Corners you place yourself are not trimmed.
- **Resolution (dpi)** is kept. A file that says 72 dpi is treated as "unknown", because that is what EXIF uses for unknown.
- **Colour profile**: an RGB profile is copied into every photo and the colours are not converted. In the page, grey and CMYK scans become sRGB, and the page says so.
- **Date**: if you give only a year, EXIF cannot store that, so it holds 1 January of that year. The XMP part holds the year alone. The date of the scan stays as the "digitized" date.
- **Lost**: colours finer than 8 bits per channel, all pages of a TIFF after the first, and other data of the scan file such as the scanner name or a location.
- JPEG is saved at quality 95 with full colour detail. Every straightened photo is calculated anew from the scan, which softens it very slightly.

## What it cannot do

- **Prints that touch or almost touch.** Prints that touch at a corner or along a short stretch are usually separated. Prints that overlap, or touch along most of a side, often come out as one photo marked "please check". Prints in straight rows, with a gap of about 2 pixels or none, can come out as one photo without a mark. Leave a finger's width between prints. **Cut in two** repairs it by hand.
- **The warning about missing photos** does not see a dark photo on black or a very pale one on white, because they look like the background. Count your prints.
- **A photo without any background** has nothing to find. It should be kept whole. In my test this was right for 138 of 156 such pictures. In the others a part of the photo was cut out.
- **Curved pages, round or torn prints.** The cut always has four straight sides. Photographed pages work when they are flat and only a little tilted.
- **Which way is up.** It never turns a photo by a quarter turn on its own.
- **Scratches, stains and blur** stay as they are.
- **Fresh photos without dark parts** can change when you refresh their colours. That is why it is off at the start.
- TIFF files with JPEG inside, CMYK or Lab are refused with a message.

## How it was tested

**All test pictures were drawn by code.** Real scans are harder: real dust, glare, bent corners, album glue and real photos. The numbers below say how well the method works on clean cases. They do not promise the same for your album.

The generated scans have white, black, coloured, cloth and album page backgrounds, prints with and without borders, shadows, dust, noise, fading, all angles, small gaps, and difficult content such as bright sky on white, night on black, and rooms with windows and frames. The true corners are known.

One set was used while the detector was written. A second set, with other seeds and materials, was kept apart. It was run when the detector was finished, and once more after the part for touching prints was added. Nothing was changed after looking at it.

| 25 December 2026 | Working set | Held-out set |
| --- | --- | --- |
| Scans, prints | 64, 301 | 61, 333 |
| Prints cut out well (at least 90% overlap) | 298 (99.0%) | 325 (97.6%) |
| Not found | 2 | 7 |
| Cut wrongly | 1, marked | 1, marked |
| Wrong extra photos | 0 | 1, not marked |
| Good cuts marked without need | 3 | 4 |
| Corner error in pixels: middle, 95% below, worst | 0.22, 1.42, 7.7 | 0.19, 2.02, 24.7 |
| Angle error in degrees: middle, 95% below, worst | 0.004, 0.053, 0.49 | 0.005, 0.084, 0.86 |

All eight held-out failures are in one scan: eight prints lying 2 pixels apart on coloured card. Six of them came out together as one photo without a mark. The scans are 1240 x 1754 pixels, which is A4 at 150 dpi, and some page photos of 1600 x 1200.

With the working set saved as JPEG of quality 70 first, 297 of 301 were cut well, with 2 wrong extras.

**Prints that touch.** Two more sets have a pair of prints that touch or overlap, or a print that reaches under the edge of the lid, mostly beside other prints. "Before" is the version without the second look, commit 8e2bb9e. That version does not have these sets, so I ran the same scans through its detector by hand.

| 25 December 2026 | Working set, before | now | Held-out set, before | now |
| --- | --- | --- | --- | --- |
| Scans, prints | 30, 114 | | 30, 120 | |
| Cut out well | 90 (78.9%) | 106 (93.0%) | 83 (69.2%) | 104 (86.7%) |
| In a wrong frame, marked "please check" | 16 | 8 | 34 | 16 |
| Lost without a word | 8 | 0 | 3 | 0 |
| Good cuts marked without need | 0 | 2 | 0 | 2 |

The held-out failures are three pairs on yellow card that touch at a corner, two pairs that touch along a side, and three pairs that overlap.

**The warning "Something on this scan was not cut out"** did not appear on any of these 185 scans. In the 171 scans where every print was cut well, that is right. To see whether it would notice a loss, one well cut print after the other was taken away. The warning pointed to 291 of 298 in the working set, 319 of 325 in the held-out set, and 206 of 210 in the two sets with touching prints. Of the 17 it did not notice, 16 are night photos on black. It also appears for an oval and a torn picture, which four straight sides do not fit.

**Colour repair**: 13 drawn pictures were faded by code. The mean difference to the unfaded picture fell from 27.2 to 13.3 on the scale of 0 to 255. Every one came closer.

**A large scan**: A4 at 600 dpi, 4960 x 7016 pixels, 8 prints, in Chrome on a Ryzen 9 5900X. Two runs took 4.0 and 5.6 seconds to find the prints, and 4.1 and 5.0 seconds to cut and save them as JPEG. The page never stopped reacting for more than 0.11 seconds. It used up to 540 MB of memory.

The page itself is tested in Chrome: dropping files, pulling a corner, adding and removing photos, the warning about something that was not cut out, saving the ZIP and checking the pictures in it, keyboard only, touch in a phone-sized window, less motion, and that nothing is requested from the network. Firefox and Safari were not tested. Real phones were not tested.

Run it yourself, in a copy of this repository:

```
npm ci
npm test
npm run test:page
npm run bench
npm run bench -- heldout
npm run bench -- --jpeg=70
npm run bench -- touch
npm run bench -- touch-heldout
node bench/other.ts
node bench/big.ts
```

These need Node 22.18 or later, because Node runs the TypeScript files directly. The browser tests need Chrome. Set `CHROME` to its path if it is not found. The first bench run draws all scans and takes some minutes.

## How it works

Classic image processing, no AI model. It learns the colour of the empty background from the rim of the scan, takes everything unlike it as a print, fits four straight lines to the sides, and looks for thin gaps between neighbours. A second look goes over everything that is neither background nor covered by a photo, and separates prints at the narrow place where they touch. What still stays unexplained is shown to you. Then it goes back to the full-size scan to place each side more exactly than one pixel. All of this runs in a worker, so the page stays usable.

The source is in `src/`. `npm run bundle` makes `index.html` and `dist/cli.js`, which are also in the repository so that nothing has to be built. The facts behind the file formats are in [docs/SOURCES.md](docs/SOURCES.md).

## Similar tools

[ScanSplitter](https://github.com/Madnex/ScanSplitter) is a Python program with a trained model. [Scanly](https://scanly.co/scan-photo-splitter) and [SmartPhotoCropper](https://smartphotocropper.com/app) work in the browser. If unalbum does not suit your scans, try them.

## Licence

MIT, see [LICENSE](LICENSE). The typefaces and the JPEG decoder of the command have their own licences, see [THIRD_PARTY.md](THIRD_PARTY.md).

Designed by Haji Gadirov, built with Claude Code.
