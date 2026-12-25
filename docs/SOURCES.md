# Sources

The facts that unalbum depends on, and where they come from. Links were opened on 25 December 2026 unless a line says otherwise.

## Resolution (dpi)

- **EXIF writes 72 when the resolution is not known.** So unalbum treats 72 dpi as "unknown" and does not carry it over. Exif 2.2 (JEITA CP-3451), tag XResolution: <https://www.digicamsoft.com/exif22/exif22/html/exif22_25.htm> (a copy of the standard). The newer editions are published by CIPA as DC-008; the clause was not looked up again there.
- **JFIF keeps its own density field** (units 1 = dots per inch, 2 = dots per centimetre). ECMA TR/98: <https://ecma-international.org/publications-and-standards/technical-reports/ecma-tr-98> (found by search, the PDF itself was not opened).
- **PNG keeps pixels per metre** in the pHYs chunk; unit 1 is the metre. PNG Third Edition, 11.3.4.3: <https://www.w3.org/TR/png-3/#11pHYs>. An inch is 0.0254 m, so 300 dpi is stored as 11811 and read back as 299.9994.

## Dates and names

- **DateTimeOriginal** is when the picture was taken, **DateTimeDigitized** is when it became a digital file. The year you type goes into the first one. The scan's own date goes into the second one. Tag list of Exiv2: <https://exiv2.org/tags.html>, of ExifTool: <https://exiftool.org/TagNames/EXIF.html>.
- **EXIF needs a whole date.** A year alone is stored there as 1 January of that year, midnight.
- **XMP dates may stop after the year or the month** (`YYYY`, `YYYY-MM`). The true precision is stored there. Adobe, XMP data types: <https://developer.adobe.com/xmp/docs/xmp-namespaces/xmp-data-types/>. The formats come from <https://www.w3.org/TR/NOTE-datetime>.
- **photoshop:DateCreated** is the date the content was made, not the date of the file. Adobe: <https://developer.adobe.com/xmp/docs/xmp-namespaces/photoshop/>.

## Colour profiles

- **JPEG** holds an ICC profile in APP2 parts: the text `ICC_PROFILE`, a zero, the number of this part, the number of all parts, and at most 65519 bytes of the profile in each. As written down in libjpeg-turbo: <https://sources.debian.org/src/libjpeg-turbo/1%3A2.1.5-2/jcicc.c>.
- **PNG** holds it in the iCCP chunk, section 11.3.2.3: <https://www.w3.org/TR/png-3/#11iCCP>.
- **The browser can hand out untouched pixels.** `createImageBitmap` with `colorSpaceConversion: "none"` must decode without any colour conversion and ignore the profile. HTML Standard: <https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html>. Because a browser could still ignore this, the page tests it once with a small picture of its own and tells you when the colours were changed.

## File formats

- **JPEG writing**: ITU-T T.81, with the example tables of Annex K: <https://www.w3.org/Graphics/JPEG/itu-t81.pdf>. The text could not be searched on the day of checking. The files are therefore tested by reading them back with another decoder (`test/files.test.ts`). The quality scale is the common one of the IJG library. The fast cosine transform is the one of Arai, Agui and Nakajima (1988).
- **PNG**: Third Edition, W3C Recommendation of 24 June 2025: <https://www.w3.org/TR/png-3/>.
- **TIFF**: Revision 6.0 of 3 June 1992, with PackBits and LZW: <https://www.itu.int/itudoc/itu-t/com16/tiff-fx/docs/tiff6.pdf> (found by search). The reader is tested against files that Windows wrote.
- **ZIP**: PKWARE APPNOTE: local header 4.3.7, central directory 4.3.12, bit 11 for UTF-8 names 4.4.4, method 0 "stored" 4.4.5: <https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT>. unalbum does not write the ZIP64 extension, so one ZIP must stay under 4 GB.

## The browser

- **OffscreenCanvas in workers** is what lets the page work on large scans without freezing. "Widely available" since March 2023: <https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas>.

## Methods

These are well known methods. They are named here so that the code can be followed. No code was copied.

- Smallest rectangle around a shape: rotating calipers on the convex hull.
- Straight cut from a crooked or slightly tilted print: a homography from four corners, with Catmull-Rom interpolation.
- Fading: colour dyes fade unevenly, which lifts the dark tones and tints them. The repair sets the darkest and the lightest tone of each colour apart again. It is a tone curve and nothing more.
