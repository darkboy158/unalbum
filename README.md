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
- saves all of them in one ZIP, or one by one.

Nothing is sent anywhere. The page works without internet, and its own security rule forbids it to contact any server.

## How to use it

1. Click **Choose your scans**, or drop the files on the page. JPEG, PNG, WebP and TIFF work, many at a time.
2. Look at the photos. If one is cut wrongly, click **Fix the edges**. Pull the corners with the mouse, a finger or the arrow keys. You can add a missed photo, remove one, turn it, cut it in two, and undo.
3. Type an album name and a year if you like. They go into the file names and into the photos themselves, so photo programs sort them by the right year.
4. Click **Save all photos**.

**Refresh faded colours** is off until you turn it on. It opens up the tones of a faded print and takes away the colour cast. Click a photo to change the strength and to compare it with the scan by sliding. It only moves tones. It never adds detail that is not in the scan.

No scan at hand? The first screen has a sample.

### As a command

```
npx github:darkboy158/unalbum scans/ --out photos/ --album "Summer at the lake" --year 1974
```

It uses the same code to find and cut the prints. It reads JPEG, PNG and TIFF, and it never replaces a file. `--list` only says what it finds, `--refresh` brings colours back, `--png` saves without loss. `--help` shows everything.

## What is kept and what is lost

- **Size**: one pixel of the scan stays one pixel of the photo. A thin edge of 0.2% is trimmed from each side to take away the last line of background. Where a shadow hides the side of a print, a line of 1 or 2 pixels can still stay. You can see one on the right side of photo 3 of the sample. Corners you place yourself are not trimmed.
- **Resolution (dpi)** is kept. A file that says 72 dpi is treated as "unknown", because that is what EXIF uses for unknown.
- **Colour profile**: an RGB profile is copied into every photo and the colours are not converted. In the page, grey and CMYK scans become sRGB, and the page says so.
- **Date**: if you give only a year, EXIF cannot store that, so it holds 1 January of that year. The XMP part holds the year alone. The date of the scan stays as the "digitized" date.
- **Lost**: colours finer than 8 bits per channel, all pages of a TIFF after the first, and other data of the scan file such as the scanner name or a location.
- JPEG is saved at quality 95 with full colour detail. Every straightened photo is calculated anew from the scan, which softens it very slightly.

## What it cannot do

- **Prints that touch or almost touch.** With a gap of about 2 pixels, several prints can come out as one photo, sometimes without a mark. Leave a finger's width between prints. **Cut in two** repairs it by hand.
- **A photo without any background** has nothing to find. It should be kept whole. In my test this was right for 138 of 156 such pictures. In the others a part of the photo was cut out.
- **Curved pages, round or torn prints.** The cut always has four straight sides. Photographed pages work when they are flat and only a little tilted.
- **Which way is up.** It never turns a photo by a quarter turn on its own.
- **Scratches, stains and blur** stay as they are.
- **Fresh photos without dark parts** can change when you refresh their colours. That is why it is off at the start.
- TIFF files with JPEG inside, CMYK or Lab are refused with a message.

## How it was tested

**All test pictures were drawn by code.** Real scans are harder: real dust, glare, bent corners, album glue and real photos. The numbers below say how well the method works on clean cases. They do not promise the same for your album.

The generated scans have white, black, coloured, cloth and album page backgrounds, prints with and without borders, shadows, dust, noise, fading, all angles, small gaps, and difficult content such as bright sky on white, night on black, and rooms with windows and frames. The true corners are known.

One set was used while the detector was written. A second set, with other seeds and materials, was kept apart and first run when the detector was finished. It was run again before release with the same code and gave the same result.

| 25 December 2026 | Working set | Held-out set |
| --- | --- | --- |
| Scans, prints | 64, 301 | 61, 333 |
| Prints cut out well (at least 90% overlap) | 298 (99.0%) | 324 (97.3%) |
| Not found | 2 | 8 |
| Cut wrongly | 1, marked | 1, marked |
| Wrong extra photos | 0 | 1, not marked |
| Good cuts marked without need | 3 | 3 |
| Corner error in pixels: middle, 95% below, worst | 0.22, 1.42, 7.7 | 0.19, 1.95, 24.7 |
| Angle error in degrees: middle, 95% below, worst | 0.004, 0.053, 0.49 | 0.005, 0.082, 0.86 |

Eight of the nine held-out failures are in one scan: eight prints lying 2 pixels apart on coloured card. The ninth is one print missed in a scan with 7 pixel gaps. The scans are 1240 x 1754 pixels, which is A4 at 150 dpi, and some page photos of 1600 x 1200.

With the working set saved as JPEG of quality 70 first, 297 of 301 were cut well, with 2 wrong extras.

**Colour repair**: 13 drawn pictures were faded by code. The mean difference to the unfaded picture fell from 27.2 to 13.3 on the scale of 0 to 255. Every one came closer.

**A large scan**: A4 at 600 dpi, 4960 x 7016 pixels, 8 prints, in Chrome on a Ryzen 9 5900X. Two runs took 2.9 and 4.8 seconds to find the prints, and 3.2 and 4.6 seconds to cut and save them as JPEG. The page never stopped reacting for more than 0.11 seconds. It used up to 540 MB of memory.

The page itself is tested in Chrome: dropping files, pulling a corner, adding and removing photos, saving the ZIP and checking the pictures in it, keyboard only, touch in a phone-sized window, less motion, and that nothing is requested from the network. Firefox and Safari were not tested. Real phones were not tested.

Run it yourself, in a copy of this repository:

```
npm ci
npm test
npm run test:page
npm run bench
npm run bench -- heldout
npm run bench -- --jpeg=70
node bench/other.ts
node bench/big.ts
```

These need Node 22.18 or later, because Node runs the TypeScript files directly. The browser tests need Chrome. Set `CHROME` to its path if it is not found. The first bench run draws all scans and takes some minutes.

## How it works

Classic image processing, no AI model. It learns the colour of the empty background from the rim of the scan, takes everything unlike it as a print, fits four straight lines to the sides, and looks for thin gaps between neighbours. Then it goes back to the full-size scan to place each side more exactly than one pixel. All of this runs in a worker, so the page stays usable.

The source is in `src/`. `npm run bundle` makes `index.html` and `dist/cli.js`, which are also in the repository so that nothing has to be built. The facts behind the file formats are in [docs/SOURCES.md](docs/SOURCES.md).

## Similar tools

[ScanSplitter](https://github.com/Madnex/ScanSplitter) is a Python program with a trained model. [Scanly](https://scanly.co/scan-photo-splitter) and [SmartPhotoCropper](https://smartphotocropper.com/app) work in the browser. If unalbum does not suit your scans, try them.

## Licence

MIT, see [LICENSE](LICENSE). The typefaces and the JPEG decoder of the command have their own licences, see [THIRD_PARTY.md](THIRD_PARTY.md).

Designed by Haji Gadirov, built with Claude Code.
