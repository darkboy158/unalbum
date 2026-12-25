#!/usr/bin/env node
// unalbum, MIT licence. Contains the JPEG decoder of jpeg-js: Copyright 2011 notmasteryet (Apache License 2.0), Copyright (c) 2014 Eugene Ware (BSD 3-Clause). Full texts: THIRD_PARTY.md
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/jpeg-js/lib/decoder.js
var require_decoder = __commonJS({
  "node_modules/jpeg-js/lib/decoder.js"(exports, module) {
    var JpegImage = (function jpegImage() {
      "use strict";
      var dctZigZag = new Int32Array([
        0,
        1,
        8,
        16,
        9,
        2,
        3,
        10,
        17,
        24,
        32,
        25,
        18,
        11,
        4,
        5,
        12,
        19,
        26,
        33,
        40,
        48,
        41,
        34,
        27,
        20,
        13,
        6,
        7,
        14,
        21,
        28,
        35,
        42,
        49,
        56,
        57,
        50,
        43,
        36,
        29,
        22,
        15,
        23,
        30,
        37,
        44,
        51,
        58,
        59,
        52,
        45,
        38,
        31,
        39,
        46,
        53,
        60,
        61,
        54,
        47,
        55,
        62,
        63
      ]);
      var dctCos1 = 4017;
      var dctSin1 = 799;
      var dctCos3 = 3406;
      var dctSin3 = 2276;
      var dctCos6 = 1567;
      var dctSin6 = 3784;
      var dctSqrt2 = 5793;
      var dctSqrt1d2 = 2896;
      function constructor() {
      }
      function buildHuffmanTable(codeLengths, values) {
        var k = 0, code = [], i, j, length = 16;
        while (length > 0 && !codeLengths[length - 1])
          length--;
        code.push({ children: [], index: 0 });
        var p = code[0], q;
        for (i = 0; i < length; i++) {
          for (j = 0; j < codeLengths[i]; j++) {
            p = code.pop();
            p.children[p.index] = values[k];
            while (p.index > 0) {
              if (code.length === 0)
                throw new Error("Could not recreate Huffman Table");
              p = code.pop();
            }
            p.index++;
            code.push(p);
            while (code.length <= i) {
              code.push(q = { children: [], index: 0 });
              p.children[p.index] = q.children;
              p = q;
            }
            k++;
          }
          if (i + 1 < length) {
            code.push(q = { children: [], index: 0 });
            p.children[p.index] = q.children;
            p = q;
          }
        }
        return code[0].children;
      }
      function decodeScan(data, offset, frame, components, resetInterval, spectralStart, spectralEnd, successivePrev, successive, opts) {
        var precision = frame.precision;
        var samplesPerLine = frame.samplesPerLine;
        var scanLines = frame.scanLines;
        var mcusPerLine = frame.mcusPerLine;
        var progressive = frame.progressive;
        var maxH = frame.maxH, maxV = frame.maxV;
        var startOffset = offset, bitsData = 0, bitsCount = 0;
        function readBit() {
          if (bitsCount > 0) {
            bitsCount--;
            return bitsData >> bitsCount & 1;
          }
          bitsData = data[offset++];
          if (bitsData == 255) {
            var nextByte = data[offset++];
            if (nextByte) {
              throw new Error("unexpected marker: " + (bitsData << 8 | nextByte).toString(16));
            }
          }
          bitsCount = 7;
          return bitsData >>> 7;
        }
        function decodeHuffman(tree) {
          var node = tree, bit;
          while ((bit = readBit()) !== null) {
            node = node[bit];
            if (typeof node === "number")
              return node;
            if (typeof node !== "object")
              throw new Error("invalid huffman sequence");
          }
          return null;
        }
        function receive(length) {
          var n2 = 0;
          while (length > 0) {
            var bit = readBit();
            if (bit === null) return;
            n2 = n2 << 1 | bit;
            length--;
          }
          return n2;
        }
        function receiveAndExtend(length) {
          var n2 = receive(length);
          if (n2 >= 1 << length - 1)
            return n2;
          return n2 + (-1 << length) + 1;
        }
        function decodeBaseline(component2, zz) {
          var t = decodeHuffman(component2.huffmanTableDC);
          var diff = t === 0 ? 0 : receiveAndExtend(t);
          zz[0] = component2.pred += diff;
          var k2 = 1;
          while (k2 < 64) {
            var rs = decodeHuffman(component2.huffmanTableAC);
            var s = rs & 15, r = rs >> 4;
            if (s === 0) {
              if (r < 15)
                break;
              k2 += 16;
              continue;
            }
            k2 += r;
            var z = dctZigZag[k2];
            zz[z] = receiveAndExtend(s);
            k2++;
          }
        }
        function decodeDCFirst(component2, zz) {
          var t = decodeHuffman(component2.huffmanTableDC);
          var diff = t === 0 ? 0 : receiveAndExtend(t) << successive;
          zz[0] = component2.pred += diff;
        }
        function decodeDCSuccessive(component2, zz) {
          zz[0] |= readBit() << successive;
        }
        var eobrun = 0;
        function decodeACFirst(component2, zz) {
          if (eobrun > 0) {
            eobrun--;
            return;
          }
          var k2 = spectralStart, e = spectralEnd;
          while (k2 <= e) {
            var rs = decodeHuffman(component2.huffmanTableAC);
            var s = rs & 15, r = rs >> 4;
            if (s === 0) {
              if (r < 15) {
                eobrun = receive(r) + (1 << r) - 1;
                break;
              }
              k2 += 16;
              continue;
            }
            k2 += r;
            var z = dctZigZag[k2];
            zz[z] = receiveAndExtend(s) * (1 << successive);
            k2++;
          }
        }
        var successiveACState = 0, successiveACNextValue;
        function decodeACSuccessive(component2, zz) {
          var k2 = spectralStart, e = spectralEnd, r = 0;
          while (k2 <= e) {
            var z = dctZigZag[k2];
            var direction = zz[z] < 0 ? -1 : 1;
            switch (successiveACState) {
              case 0:
                var rs = decodeHuffman(component2.huffmanTableAC);
                var s = rs & 15, r = rs >> 4;
                if (s === 0) {
                  if (r < 15) {
                    eobrun = receive(r) + (1 << r);
                    successiveACState = 4;
                  } else {
                    r = 16;
                    successiveACState = 1;
                  }
                } else {
                  if (s !== 1)
                    throw new Error("invalid ACn encoding");
                  successiveACNextValue = receiveAndExtend(s);
                  successiveACState = r ? 2 : 3;
                }
                continue;
              case 1:
              // skipping r zero items
              case 2:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                else {
                  r--;
                  if (r === 0)
                    successiveACState = successiveACState == 2 ? 3 : 0;
                }
                break;
              case 3:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                else {
                  zz[z] = successiveACNextValue << successive;
                  successiveACState = 0;
                }
                break;
              case 4:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                break;
            }
            k2++;
          }
          if (successiveACState === 4) {
            eobrun--;
            if (eobrun === 0)
              successiveACState = 0;
          }
        }
        function decodeMcu(component2, decode2, mcu2, row, col) {
          var mcuRow = mcu2 / mcusPerLine | 0;
          var mcuCol = mcu2 % mcusPerLine;
          var blockRow = mcuRow * component2.v + row;
          var blockCol = mcuCol * component2.h + col;
          if (component2.blocks[blockRow] === void 0 && opts.tolerantDecoding)
            return;
          decode2(component2, component2.blocks[blockRow][blockCol]);
        }
        function decodeBlock(component2, decode2, mcu2) {
          var blockRow = mcu2 / component2.blocksPerLine | 0;
          var blockCol = mcu2 % component2.blocksPerLine;
          if (component2.blocks[blockRow] === void 0 && opts.tolerantDecoding)
            return;
          decode2(component2, component2.blocks[blockRow][blockCol]);
        }
        var componentsLength = components.length;
        var component, i, j, k, n;
        var decodeFn;
        if (progressive) {
          if (spectralStart === 0)
            decodeFn = successivePrev === 0 ? decodeDCFirst : decodeDCSuccessive;
          else
            decodeFn = successivePrev === 0 ? decodeACFirst : decodeACSuccessive;
        } else {
          decodeFn = decodeBaseline;
        }
        var mcu = 0, marker;
        var mcuExpected;
        if (componentsLength == 1) {
          mcuExpected = components[0].blocksPerLine * components[0].blocksPerColumn;
        } else {
          mcuExpected = mcusPerLine * frame.mcusPerColumn;
        }
        if (!resetInterval) resetInterval = mcuExpected;
        var h, v;
        while (mcu < mcuExpected) {
          for (i = 0; i < componentsLength; i++)
            components[i].pred = 0;
          eobrun = 0;
          if (componentsLength == 1) {
            component = components[0];
            for (n = 0; n < resetInterval; n++) {
              decodeBlock(component, decodeFn, mcu);
              mcu++;
            }
          } else {
            for (n = 0; n < resetInterval; n++) {
              for (i = 0; i < componentsLength; i++) {
                component = components[i];
                h = component.h;
                v = component.v;
                for (j = 0; j < v; j++) {
                  for (k = 0; k < h; k++) {
                    decodeMcu(component, decodeFn, mcu, j, k);
                  }
                }
              }
              mcu++;
              if (mcu === mcuExpected) break;
            }
          }
          if (mcu === mcuExpected) {
            do {
              if (data[offset] === 255) {
                if (data[offset + 1] !== 0) {
                  break;
                }
              }
              offset += 1;
            } while (offset < data.length - 2);
          }
          bitsCount = 0;
          marker = data[offset] << 8 | data[offset + 1];
          if (marker < 65280) {
            throw new Error("marker was not found");
          }
          if (marker >= 65488 && marker <= 65495) {
            offset += 2;
          } else
            break;
        }
        return offset - startOffset;
      }
      function buildComponentData(frame, component) {
        var lines = [];
        var blocksPerLine = component.blocksPerLine;
        var blocksPerColumn = component.blocksPerColumn;
        var samplesPerLine = blocksPerLine << 3;
        var R = new Int32Array(64), r = new Uint8Array(64);
        function quantizeAndInverse(zz, dataOut, dataIn) {
          var qt = component.quantizationTable;
          var v0, v1, v2, v3, v4, v5, v6, v7, t;
          var p = dataIn;
          var i2;
          for (i2 = 0; i2 < 64; i2++)
            p[i2] = zz[i2] * qt[i2];
          for (i2 = 0; i2 < 8; ++i2) {
            var row = 8 * i2;
            if (p[1 + row] == 0 && p[2 + row] == 0 && p[3 + row] == 0 && p[4 + row] == 0 && p[5 + row] == 0 && p[6 + row] == 0 && p[7 + row] == 0) {
              t = dctSqrt2 * p[0 + row] + 512 >> 10;
              p[0 + row] = t;
              p[1 + row] = t;
              p[2 + row] = t;
              p[3 + row] = t;
              p[4 + row] = t;
              p[5 + row] = t;
              p[6 + row] = t;
              p[7 + row] = t;
              continue;
            }
            v0 = dctSqrt2 * p[0 + row] + 128 >> 8;
            v1 = dctSqrt2 * p[4 + row] + 128 >> 8;
            v2 = p[2 + row];
            v3 = p[6 + row];
            v4 = dctSqrt1d2 * (p[1 + row] - p[7 + row]) + 128 >> 8;
            v7 = dctSqrt1d2 * (p[1 + row] + p[7 + row]) + 128 >> 8;
            v5 = p[3 + row] << 4;
            v6 = p[5 + row] << 4;
            t = v0 - v1 + 1 >> 1;
            v0 = v0 + v1 + 1 >> 1;
            v1 = t;
            t = v2 * dctSin6 + v3 * dctCos6 + 128 >> 8;
            v2 = v2 * dctCos6 - v3 * dctSin6 + 128 >> 8;
            v3 = t;
            t = v4 - v6 + 1 >> 1;
            v4 = v4 + v6 + 1 >> 1;
            v6 = t;
            t = v7 + v5 + 1 >> 1;
            v5 = v7 - v5 + 1 >> 1;
            v7 = t;
            t = v0 - v3 + 1 >> 1;
            v0 = v0 + v3 + 1 >> 1;
            v3 = t;
            t = v1 - v2 + 1 >> 1;
            v1 = v1 + v2 + 1 >> 1;
            v2 = t;
            t = v4 * dctSin3 + v7 * dctCos3 + 2048 >> 12;
            v4 = v4 * dctCos3 - v7 * dctSin3 + 2048 >> 12;
            v7 = t;
            t = v5 * dctSin1 + v6 * dctCos1 + 2048 >> 12;
            v5 = v5 * dctCos1 - v6 * dctSin1 + 2048 >> 12;
            v6 = t;
            p[0 + row] = v0 + v7;
            p[7 + row] = v0 - v7;
            p[1 + row] = v1 + v6;
            p[6 + row] = v1 - v6;
            p[2 + row] = v2 + v5;
            p[5 + row] = v2 - v5;
            p[3 + row] = v3 + v4;
            p[4 + row] = v3 - v4;
          }
          for (i2 = 0; i2 < 8; ++i2) {
            var col = i2;
            if (p[1 * 8 + col] == 0 && p[2 * 8 + col] == 0 && p[3 * 8 + col] == 0 && p[4 * 8 + col] == 0 && p[5 * 8 + col] == 0 && p[6 * 8 + col] == 0 && p[7 * 8 + col] == 0) {
              t = dctSqrt2 * dataIn[i2 + 0] + 8192 >> 14;
              p[0 * 8 + col] = t;
              p[1 * 8 + col] = t;
              p[2 * 8 + col] = t;
              p[3 * 8 + col] = t;
              p[4 * 8 + col] = t;
              p[5 * 8 + col] = t;
              p[6 * 8 + col] = t;
              p[7 * 8 + col] = t;
              continue;
            }
            v0 = dctSqrt2 * p[0 * 8 + col] + 2048 >> 12;
            v1 = dctSqrt2 * p[4 * 8 + col] + 2048 >> 12;
            v2 = p[2 * 8 + col];
            v3 = p[6 * 8 + col];
            v4 = dctSqrt1d2 * (p[1 * 8 + col] - p[7 * 8 + col]) + 2048 >> 12;
            v7 = dctSqrt1d2 * (p[1 * 8 + col] + p[7 * 8 + col]) + 2048 >> 12;
            v5 = p[3 * 8 + col];
            v6 = p[5 * 8 + col];
            t = v0 - v1 + 1 >> 1;
            v0 = v0 + v1 + 1 >> 1;
            v1 = t;
            t = v2 * dctSin6 + v3 * dctCos6 + 2048 >> 12;
            v2 = v2 * dctCos6 - v3 * dctSin6 + 2048 >> 12;
            v3 = t;
            t = v4 - v6 + 1 >> 1;
            v4 = v4 + v6 + 1 >> 1;
            v6 = t;
            t = v7 + v5 + 1 >> 1;
            v5 = v7 - v5 + 1 >> 1;
            v7 = t;
            t = v0 - v3 + 1 >> 1;
            v0 = v0 + v3 + 1 >> 1;
            v3 = t;
            t = v1 - v2 + 1 >> 1;
            v1 = v1 + v2 + 1 >> 1;
            v2 = t;
            t = v4 * dctSin3 + v7 * dctCos3 + 2048 >> 12;
            v4 = v4 * dctCos3 - v7 * dctSin3 + 2048 >> 12;
            v7 = t;
            t = v5 * dctSin1 + v6 * dctCos1 + 2048 >> 12;
            v5 = v5 * dctCos1 - v6 * dctSin1 + 2048 >> 12;
            v6 = t;
            p[0 * 8 + col] = v0 + v7;
            p[7 * 8 + col] = v0 - v7;
            p[1 * 8 + col] = v1 + v6;
            p[6 * 8 + col] = v1 - v6;
            p[2 * 8 + col] = v2 + v5;
            p[5 * 8 + col] = v2 - v5;
            p[3 * 8 + col] = v3 + v4;
            p[4 * 8 + col] = v3 - v4;
          }
          for (i2 = 0; i2 < 64; ++i2) {
            var sample2 = 128 + (p[i2] + 8 >> 4);
            dataOut[i2] = sample2 < 0 ? 0 : sample2 > 255 ? 255 : sample2;
          }
        }
        requestMemoryAllocation(samplesPerLine * blocksPerColumn * 8);
        var i, j;
        for (var blockRow = 0; blockRow < blocksPerColumn; blockRow++) {
          var scanLine = blockRow << 3;
          for (i = 0; i < 8; i++)
            lines.push(new Uint8Array(samplesPerLine));
          for (var blockCol = 0; blockCol < blocksPerLine; blockCol++) {
            quantizeAndInverse(component.blocks[blockRow][blockCol], r, R);
            var offset = 0, sample = blockCol << 3;
            for (j = 0; j < 8; j++) {
              var line = lines[scanLine + j];
              for (i = 0; i < 8; i++)
                line[sample + i] = r[offset++];
            }
          }
        }
        return lines;
      }
      function clampTo8bit(a) {
        return a < 0 ? 0 : a > 255 ? 255 : a;
      }
      constructor.prototype = {
        load: function load(path) {
          var xhr = new XMLHttpRequest();
          xhr.open("GET", path, true);
          xhr.responseType = "arraybuffer";
          xhr.onload = (function() {
            var data = new Uint8Array(xhr.response || xhr.mozResponseArrayBuffer);
            this.parse(data);
            if (this.onload)
              this.onload();
          }).bind(this);
          xhr.send(null);
        },
        parse: function parse(data) {
          var maxResolutionInPixels = this.opts.maxResolutionInMP * 1e3 * 1e3;
          var offset = 0, length = data.length;
          function readUint16() {
            var value = data[offset] << 8 | data[offset + 1];
            offset += 2;
            return value;
          }
          function readDataBlock() {
            var length2 = readUint16();
            var array = data.subarray(offset, offset + length2 - 2);
            offset += array.length;
            return array;
          }
          function prepareComponents(frame2) {
            var maxH2 = 1, maxV2 = 1;
            var component2, componentId2;
            for (componentId2 in frame2.components) {
              if (frame2.components.hasOwnProperty(componentId2)) {
                component2 = frame2.components[componentId2];
                if (maxH2 < component2.h) maxH2 = component2.h;
                if (maxV2 < component2.v) maxV2 = component2.v;
              }
            }
            var mcusPerLine = Math.ceil(frame2.samplesPerLine / 8 / maxH2);
            var mcusPerColumn = Math.ceil(frame2.scanLines / 8 / maxV2);
            for (componentId2 in frame2.components) {
              if (frame2.components.hasOwnProperty(componentId2)) {
                component2 = frame2.components[componentId2];
                var blocksPerLine = Math.ceil(Math.ceil(frame2.samplesPerLine / 8) * component2.h / maxH2);
                var blocksPerColumn = Math.ceil(Math.ceil(frame2.scanLines / 8) * component2.v / maxV2);
                var blocksPerLineForMcu = mcusPerLine * component2.h;
                var blocksPerColumnForMcu = mcusPerColumn * component2.v;
                var blocksToAllocate = blocksPerColumnForMcu * blocksPerLineForMcu;
                var blocks = [];
                requestMemoryAllocation(blocksToAllocate * 256);
                for (var i2 = 0; i2 < blocksPerColumnForMcu; i2++) {
                  var row = [];
                  for (var j2 = 0; j2 < blocksPerLineForMcu; j2++)
                    row.push(new Int32Array(64));
                  blocks.push(row);
                }
                component2.blocksPerLine = blocksPerLine;
                component2.blocksPerColumn = blocksPerColumn;
                component2.blocks = blocks;
              }
            }
            frame2.maxH = maxH2;
            frame2.maxV = maxV2;
            frame2.mcusPerLine = mcusPerLine;
            frame2.mcusPerColumn = mcusPerColumn;
          }
          var jfif = null;
          var adobe = null;
          var pixels = null;
          var frame, resetInterval;
          var quantizationTables = [], frames = [];
          var huffmanTablesAC = [], huffmanTablesDC = [];
          var fileMarker = readUint16();
          var malformedDataOffset = -1;
          this.comments = [];
          if (fileMarker != 65496) {
            throw new Error("SOI not found");
          }
          fileMarker = readUint16();
          while (fileMarker != 65497) {
            var i, j, l;
            switch (fileMarker) {
              case 65280:
                break;
              case 65504:
              // APP0 (Application Specific)
              case 65505:
              // APP1
              case 65506:
              // APP2
              case 65507:
              // APP3
              case 65508:
              // APP4
              case 65509:
              // APP5
              case 65510:
              // APP6
              case 65511:
              // APP7
              case 65512:
              // APP8
              case 65513:
              // APP9
              case 65514:
              // APP10
              case 65515:
              // APP11
              case 65516:
              // APP12
              case 65517:
              // APP13
              case 65518:
              // APP14
              case 65519:
              // APP15
              case 65534:
                var appData = readDataBlock();
                if (fileMarker === 65534) {
                  var comment = String.fromCharCode.apply(null, appData);
                  this.comments.push(comment);
                }
                if (fileMarker === 65504) {
                  if (appData[0] === 74 && appData[1] === 70 && appData[2] === 73 && appData[3] === 70 && appData[4] === 0) {
                    jfif = {
                      version: { major: appData[5], minor: appData[6] },
                      densityUnits: appData[7],
                      xDensity: appData[8] << 8 | appData[9],
                      yDensity: appData[10] << 8 | appData[11],
                      thumbWidth: appData[12],
                      thumbHeight: appData[13],
                      thumbData: appData.subarray(14, 14 + 3 * appData[12] * appData[13])
                    };
                  }
                }
                if (fileMarker === 65505) {
                  if (appData[0] === 69 && appData[1] === 120 && appData[2] === 105 && appData[3] === 102 && appData[4] === 0) {
                    this.exifBuffer = appData.subarray(5, appData.length);
                  }
                }
                if (fileMarker === 65518) {
                  if (appData[0] === 65 && appData[1] === 100 && appData[2] === 111 && appData[3] === 98 && appData[4] === 101 && appData[5] === 0) {
                    adobe = {
                      version: appData[6],
                      flags0: appData[7] << 8 | appData[8],
                      flags1: appData[9] << 8 | appData[10],
                      transformCode: appData[11]
                    };
                  }
                }
                break;
              case 65499:
                var quantizationTablesLength = readUint16();
                var quantizationTablesEnd = quantizationTablesLength + offset - 2;
                while (offset < quantizationTablesEnd) {
                  var quantizationTableSpec = data[offset++];
                  requestMemoryAllocation(64 * 4);
                  var tableData = new Int32Array(64);
                  if (quantizationTableSpec >> 4 === 0) {
                    for (j = 0; j < 64; j++) {
                      var z = dctZigZag[j];
                      tableData[z] = data[offset++];
                    }
                  } else if (quantizationTableSpec >> 4 === 1) {
                    for (j = 0; j < 64; j++) {
                      var z = dctZigZag[j];
                      tableData[z] = readUint16();
                    }
                  } else
                    throw new Error("DQT: invalid table spec");
                  quantizationTables[quantizationTableSpec & 15] = tableData;
                }
                break;
              case 65472:
              // SOF0 (Start of Frame, Baseline DCT)
              case 65473:
              // SOF1 (Start of Frame, Extended DCT)
              case 65474:
                readUint16();
                frame = {};
                frame.extended = fileMarker === 65473;
                frame.progressive = fileMarker === 65474;
                frame.precision = data[offset++];
                frame.scanLines = readUint16();
                frame.samplesPerLine = readUint16();
                frame.components = {};
                frame.componentsOrder = [];
                var pixelsInFrame = frame.scanLines * frame.samplesPerLine;
                if (pixelsInFrame > maxResolutionInPixels) {
                  var exceededAmount = Math.ceil((pixelsInFrame - maxResolutionInPixels) / 1e6);
                  throw new Error(`maxResolutionInMP limit exceeded by ${exceededAmount}MP`);
                }
                var componentsCount = data[offset++], componentId;
                var maxH = 0, maxV = 0;
                for (i = 0; i < componentsCount; i++) {
                  componentId = data[offset];
                  var h = data[offset + 1] >> 4;
                  var v = data[offset + 1] & 15;
                  var qId = data[offset + 2];
                  if (h <= 0 || v <= 0) {
                    throw new Error("Invalid sampling factor, expected values above 0");
                  }
                  frame.componentsOrder.push(componentId);
                  frame.components[componentId] = {
                    h,
                    v,
                    quantizationIdx: qId
                  };
                  offset += 3;
                }
                prepareComponents(frame);
                frames.push(frame);
                break;
              case 65476:
                var huffmanLength = readUint16();
                for (i = 2; i < huffmanLength; ) {
                  var huffmanTableSpec = data[offset++];
                  var codeLengths = new Uint8Array(16);
                  var codeLengthSum = 0;
                  for (j = 0; j < 16; j++, offset++) {
                    codeLengthSum += codeLengths[j] = data[offset];
                  }
                  requestMemoryAllocation(16 + codeLengthSum);
                  var huffmanValues = new Uint8Array(codeLengthSum);
                  for (j = 0; j < codeLengthSum; j++, offset++)
                    huffmanValues[j] = data[offset];
                  i += 17 + codeLengthSum;
                  (huffmanTableSpec >> 4 === 0 ? huffmanTablesDC : huffmanTablesAC)[huffmanTableSpec & 15] = buildHuffmanTable(codeLengths, huffmanValues);
                }
                break;
              case 65501:
                readUint16();
                resetInterval = readUint16();
                break;
              case 65500:
                readUint16();
                readUint16();
                break;
              case 65498:
                var scanLength = readUint16();
                var selectorsCount = data[offset++];
                var components = [], component;
                for (i = 0; i < selectorsCount; i++) {
                  component = frame.components[data[offset++]];
                  var tableSpec = data[offset++];
                  component.huffmanTableDC = huffmanTablesDC[tableSpec >> 4];
                  component.huffmanTableAC = huffmanTablesAC[tableSpec & 15];
                  components.push(component);
                }
                var spectralStart = data[offset++];
                var spectralEnd = data[offset++];
                var successiveApproximation = data[offset++];
                var processed = decodeScan(
                  data,
                  offset,
                  frame,
                  components,
                  resetInterval,
                  spectralStart,
                  spectralEnd,
                  successiveApproximation >> 4,
                  successiveApproximation & 15,
                  this.opts
                );
                offset += processed;
                break;
              case 65535:
                if (data[offset] !== 255) {
                  offset--;
                }
                break;
              default:
                if (data[offset - 3] == 255 && data[offset - 2] >= 192 && data[offset - 2] <= 254) {
                  offset -= 3;
                  break;
                } else if (fileMarker === 224 || fileMarker == 225) {
                  if (malformedDataOffset !== -1) {
                    throw new Error(`first unknown JPEG marker at offset ${malformedDataOffset.toString(16)}, second unknown JPEG marker ${fileMarker.toString(16)} at offset ${(offset - 1).toString(16)}`);
                  }
                  malformedDataOffset = offset - 1;
                  const nextOffset = readUint16();
                  if (data[offset + nextOffset - 2] === 255) {
                    offset += nextOffset - 2;
                    break;
                  }
                }
                throw new Error("unknown JPEG marker " + fileMarker.toString(16));
            }
            fileMarker = readUint16();
          }
          if (frames.length != 1)
            throw new Error("only single frame JPEGs supported");
          for (var i = 0; i < frames.length; i++) {
            var cp = frames[i].components;
            for (var j in cp) {
              cp[j].quantizationTable = quantizationTables[cp[j].quantizationIdx];
              delete cp[j].quantizationIdx;
            }
          }
          this.width = frame.samplesPerLine;
          this.height = frame.scanLines;
          this.jfif = jfif;
          this.adobe = adobe;
          this.components = [];
          for (var i = 0; i < frame.componentsOrder.length; i++) {
            var component = frame.components[frame.componentsOrder[i]];
            this.components.push({
              lines: buildComponentData(frame, component),
              scaleX: component.h / frame.maxH,
              scaleY: component.v / frame.maxV
            });
          }
        },
        getData: function getData(width, height) {
          var scaleX = this.width / width, scaleY = this.height / height;
          var component1, component2, component3, component4;
          var component1Line, component2Line, component3Line, component4Line;
          var x, y;
          var offset = 0;
          var Y, Cb, Cr, K, C, M, Ye, R, G, B;
          var colorTransform;
          var dataLength = width * height * this.components.length;
          requestMemoryAllocation(dataLength);
          var data = new Uint8Array(dataLength);
          switch (this.components.length) {
            case 1:
              component1 = this.components[0];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  Y = component1Line[0 | x * component1.scaleX * scaleX];
                  data[offset++] = Y;
                }
              }
              break;
            case 2:
              component1 = this.components[0];
              component2 = this.components[1];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  Y = component1Line[0 | x * component1.scaleX * scaleX];
                  data[offset++] = Y;
                  Y = component2Line[0 | x * component2.scaleX * scaleX];
                  data[offset++] = Y;
                }
              }
              break;
            case 3:
              colorTransform = true;
              if (this.adobe && this.adobe.transformCode)
                colorTransform = true;
              else if (typeof this.opts.colorTransform !== "undefined")
                colorTransform = !!this.opts.colorTransform;
              component1 = this.components[0];
              component2 = this.components[1];
              component3 = this.components[2];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                component3Line = component3.lines[0 | y * component3.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  if (!colorTransform) {
                    R = component1Line[0 | x * component1.scaleX * scaleX];
                    G = component2Line[0 | x * component2.scaleX * scaleX];
                    B = component3Line[0 | x * component3.scaleX * scaleX];
                  } else {
                    Y = component1Line[0 | x * component1.scaleX * scaleX];
                    Cb = component2Line[0 | x * component2.scaleX * scaleX];
                    Cr = component3Line[0 | x * component3.scaleX * scaleX];
                    R = clampTo8bit(Y + 1.402 * (Cr - 128));
                    G = clampTo8bit(Y - 0.3441363 * (Cb - 128) - 0.71413636 * (Cr - 128));
                    B = clampTo8bit(Y + 1.772 * (Cb - 128));
                  }
                  data[offset++] = R;
                  data[offset++] = G;
                  data[offset++] = B;
                }
              }
              break;
            case 4:
              if (!this.adobe)
                throw new Error("Unsupported color mode (4 components)");
              colorTransform = false;
              if (this.adobe && this.adobe.transformCode)
                colorTransform = true;
              else if (typeof this.opts.colorTransform !== "undefined")
                colorTransform = !!this.opts.colorTransform;
              component1 = this.components[0];
              component2 = this.components[1];
              component3 = this.components[2];
              component4 = this.components[3];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                component3Line = component3.lines[0 | y * component3.scaleY * scaleY];
                component4Line = component4.lines[0 | y * component4.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  if (!colorTransform) {
                    C = component1Line[0 | x * component1.scaleX * scaleX];
                    M = component2Line[0 | x * component2.scaleX * scaleX];
                    Ye = component3Line[0 | x * component3.scaleX * scaleX];
                    K = component4Line[0 | x * component4.scaleX * scaleX];
                  } else {
                    Y = component1Line[0 | x * component1.scaleX * scaleX];
                    Cb = component2Line[0 | x * component2.scaleX * scaleX];
                    Cr = component3Line[0 | x * component3.scaleX * scaleX];
                    K = component4Line[0 | x * component4.scaleX * scaleX];
                    C = 255 - clampTo8bit(Y + 1.402 * (Cr - 128));
                    M = 255 - clampTo8bit(Y - 0.3441363 * (Cb - 128) - 0.71413636 * (Cr - 128));
                    Ye = 255 - clampTo8bit(Y + 1.772 * (Cb - 128));
                  }
                  data[offset++] = 255 - C;
                  data[offset++] = 255 - M;
                  data[offset++] = 255 - Ye;
                  data[offset++] = 255 - K;
                }
              }
              break;
            default:
              throw new Error("Unsupported color mode");
          }
          return data;
        },
        copyToImageData: function copyToImageData(imageData, formatAsRGBA) {
          var width = imageData.width, height = imageData.height;
          var imageDataArray = imageData.data;
          var data = this.getData(width, height);
          var i = 0, j = 0, x, y;
          var Y, K, C, M, R, G, B;
          switch (this.components.length) {
            case 1:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  Y = data[i++];
                  imageDataArray[j++] = Y;
                  imageDataArray[j++] = Y;
                  imageDataArray[j++] = Y;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            case 3:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  R = data[i++];
                  G = data[i++];
                  B = data[i++];
                  imageDataArray[j++] = R;
                  imageDataArray[j++] = G;
                  imageDataArray[j++] = B;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            case 4:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  C = data[i++];
                  M = data[i++];
                  Y = data[i++];
                  K = data[i++];
                  R = 255 - clampTo8bit(C * (1 - K / 255) + K);
                  G = 255 - clampTo8bit(M * (1 - K / 255) + K);
                  B = 255 - clampTo8bit(Y * (1 - K / 255) + K);
                  imageDataArray[j++] = R;
                  imageDataArray[j++] = G;
                  imageDataArray[j++] = B;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            default:
              throw new Error("Unsupported color mode");
          }
        }
      };
      var totalBytesAllocated = 0;
      var maxMemoryUsageBytes = 0;
      function requestMemoryAllocation(increaseAmount = 0) {
        var totalMemoryImpactBytes = totalBytesAllocated + increaseAmount;
        if (totalMemoryImpactBytes > maxMemoryUsageBytes) {
          var exceededAmount = Math.ceil((totalMemoryImpactBytes - maxMemoryUsageBytes) / 1024 / 1024);
          throw new Error(`maxMemoryUsageInMB limit exceeded by at least ${exceededAmount}MB`);
        }
        totalBytesAllocated = totalMemoryImpactBytes;
      }
      constructor.resetMaxMemoryUsage = function(maxMemoryUsageBytes_) {
        totalBytesAllocated = 0;
        maxMemoryUsageBytes = maxMemoryUsageBytes_;
      };
      constructor.getBytesAllocated = function() {
        return totalBytesAllocated;
      };
      constructor.requestMemoryAllocation = requestMemoryAllocation;
      return constructor;
    })();
    if (typeof module !== "undefined") {
      module.exports = decode;
    } else if (typeof window !== "undefined") {
      window["jpeg-js"] = window["jpeg-js"] || {};
      window["jpeg-js"].decode = decode;
    }
    function decode(jpegData, userOpts = {}) {
      var defaultOpts = {
        // "undefined" means "Choose whether to transform colors based on the image’s color model."
        colorTransform: void 0,
        useTArray: false,
        formatAsRGBA: true,
        tolerantDecoding: true,
        maxResolutionInMP: 100,
        // Don't decode more than 100 megapixels
        maxMemoryUsageInMB: 512
        // Don't decode if memory footprint is more than 512MB
      };
      var opts = { ...defaultOpts, ...userOpts };
      var arr = new Uint8Array(jpegData);
      var decoder = new JpegImage();
      decoder.opts = opts;
      JpegImage.resetMaxMemoryUsage(opts.maxMemoryUsageInMB * 1024 * 1024);
      decoder.parse(arr);
      var channels = opts.formatAsRGBA ? 4 : 3;
      var bytesNeeded = decoder.width * decoder.height * channels;
      try {
        JpegImage.requestMemoryAllocation(bytesNeeded);
        var image = {
          width: decoder.width,
          height: decoder.height,
          exifBuffer: decoder.exifBuffer,
          data: opts.useTArray ? new Uint8Array(bytesNeeded) : Buffer.alloc(bytesNeeded)
        };
        if (decoder.comments.length > 0) {
          image["comments"] = decoder.comments;
        }
      } catch (err) {
        if (err instanceof RangeError) {
          throw new Error("Could not allocate enough memory for the image. Required: " + bytesNeeded);
        }
        if (err instanceof ReferenceError) {
          if (err.message === "Buffer is not defined") {
            throw new Error("Buffer is not globally defined in this environment. Consider setting useTArray to true");
          }
        }
        throw err;
      }
      decoder.copyToImageData(image, opts.formatAsRGBA);
      return image;
    }
  }
});

// src/cli/cli.ts
var import_decoder = __toESM(require_decoder(), 1);
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join as join2, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// src/core/geometry.ts
var dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
function clip(subject, clipper) {
  let out = subject.slice();
  for (let i = 0; i < clipper.length && out.length; i++) {
    const a = clipper[i], b = clipper[(i + 1) % clipper.length];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return out;
}
function overlap(a, b) {
  const c = clip(a, b);
  return c.length < 3 ? 0 : Math.abs(area(c));
}
function iou(a, b) {
  const o = overlap(a, b);
  return o / (Math.abs(area(a)) + Math.abs(area(b)) - o);
}
function inside(q, x, y) {
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}
function isConvex(q) {
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
  }
  return true;
}
function meet(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  return [a[0] + rx * t, a[1] + ry * t];
}
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length >= 2 && cross2(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return half(p).concat(half(p.reverse()));
}
function smallestRectAngle(h) {
  let best = Infinity, angle = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(t), s = Math.sin(t);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * c + y * s, v = -x * s + y * c;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const ar = (u1 - u0) * (v1 - v0);
    if (ar < best) {
      best = ar;
      angle = t;
    }
  }
  const q = Math.PI / 2;
  return (angle % q + q) % q;
}
function turnedRect(angle, u0, v0, u1, v1) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [u * c - v * s, u * s + v * c]);
}
function upright(q) {
  let best = 0, score = -Infinity;
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4], c = q[(k + 2) % 4], d = q[(k + 3) % 4];
    const x = b[0] - a[0] + (c[0] - d[0]), y = b[1] - a[1] + (c[1] - d[1]), t = x / Math.hypot(x, y);
    if (t > score + 1e-9) {
      score = t;
      best = k;
    }
  }
  return [q[best], q[(best + 1) % 4], q[(best + 2) % 4], q[(best + 3) % 4]];
}
function rectToQuad(w, h, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
  return [(x1 - x0 + g * x1) / w, (x3 - x0 + k * x3) / h, x0, (y1 - y0 + g * y1) / w, (y3 - y0 + k * y3) / h, y0, g / w, k / h, 1];
}
function quadSize(q) {
  return { w: Math.max(1, Math.round((dist(q[0], q[1]) + dist(q[3], q[2])) / 2)), h: Math.max(1, Math.round((dist(q[1], q[2]) + dist(q[0], q[3])) / 2)) };
}

// src/core/detect.ts
var WORK_SIZE = 1400;
function shrink(img, size = WORK_SIZE) {
  const { width: W, height: H, data, channels: ch } = img;
  const scale = Math.max(1, Math.max(W, H) / size), w = Math.max(1, Math.round(W / scale)), h = Math.max(1, Math.round(H / scale));
  const out = new Float32Array(w * h * 3), sx = W / w, sy = H / h;
  if (scale === 1) {
    for (let i = 0, k = 0; i < w * h * ch; i += ch, k += 3) {
      out[k] = data[i];
      out[k + 1] = data[i + 1];
      out[k + 2] = data[i + 2];
    }
    return { w, h, scale: 1, px: out };
  }
  const col = new Int32Array(W), part = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const a = x / sx, c = Math.min(w - 1, Math.floor(a)), end = (c + 1) * sx;
    col[x] = c * 3;
    part[x] = Math.min(1, end - x);
  }
  const row = new Float32Array(w * 3 + 3);
  const norm = 1 / (sx * sy);
  for (let y = 0; y < H; y++) {
    row.fill(0);
    let i = y * W * ch;
    for (let x = 0; x < W; x++, i += ch) {
      const c = col[x], p2 = part[x], q2 = 1 - p2;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      row[c] += r * p2;
      row[c + 1] += g * p2;
      row[c + 2] += b * p2;
      if (q2 > 0) {
        row[c + 3] += r * q2;
        row[c + 4] += g * q2;
        row[c + 5] += b * q2;
      }
    }
    const v = Math.min(h - 1, Math.floor(y / sy)), p = Math.min(1, (v + 1) * sy - y) * norm, q = norm - p;
    const o = v * w * 3;
    for (let k = 0; k < w * 3; k++) out[o + k] += row[k] * p;
    if (q > 1e-9 && v + 1 < h) for (let k = 0; k < w * 3; k++) out[o + w * 3 + k] += row[k] * q;
  }
  return { w, h, scale: (sx + sy) / 2, px: out };
}
function soften(px, w, h) {
  const a = new Float32Array(px.length), b = new Float32Array(px.length), s = w * 3;
  for (let y = 0; y < h; y++) {
    const o = y * s;
    for (let k = 0; k < s; k++) {
      const l = k >= 3 ? k - 3 : k, r = k + 3 < s ? k + 3 : k;
      a[o + k] = (px[o + l] + 2 * px[o + k] + px[o + r]) / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    const o = y * s, u = y ? o - s : o, d = y + 1 < h ? o + s : o;
    for (let k = 0; k < s; k++) b[o + k] = (a[u + k] + 2 * a[o + k] + a[d + k]) / 4;
  }
  return b;
}
function solve6(m, v) {
  const n = 6, a = m.map((r, i) => [...r, v[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-12;
    for (let k = i; k <= n; k++) a[i][k] /= d;
    for (let j = 0; j < n; j++) if (j !== i) {
      const f = a[j][i];
      for (let k = i; k <= n; k++) a[j][k] -= f * a[i][k];
    }
  }
  return a.map((r) => r[n]);
}
var quantile = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
function learnGround(work, region, rim) {
  const { w, h, soft } = work, bins = 24, step = 256 / bins, count = new Float32Array(bins * bins * bins);
  const bin = (k) => Math.min(bins - 1, Math.floor(soft[k * 3] / step)) * bins * bins + Math.min(bins - 1, Math.floor(soft[k * 3 + 1] / step)) * bins + Math.min(bins - 1, Math.floor(soft[k * 3 + 2] / step));
  for (let k = 0; k < w * h; k++) if (region[k]) count[bin(k)] += rim[k] ? 1 : 0.12;
  let top = 0, best = -1;
  for (let r = 0; r < bins; r++) for (let g = 0; g < bins; g++) for (let b = 0; b < bins; b++) {
    let s = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let l = 0; l < 2; l++) if (r + i < bins && g + j < bins && b + l < bins) s += count[((r + i) * bins + g + j) * bins + b + l];
    if (s > best) {
      best = s;
      top = (r * bins + g) * bins + b;
    }
  }
  let c = [Math.floor(top / bins / bins) + 1, Math.floor(top / bins) % bins + 1, top % bins + 1].map((v) => v * step);
  for (let i = 0; i < 8; i++) {
    let n = 1e-9, r = 0, g = 0, b = 0;
    for (let k = 0; k < w * h; k += 5) if (region[k]) {
      const p = k * 3, d = Math.max(Math.abs(soft[p] - c[0]), Math.abs(soft[p + 1] - c[1]), Math.abs(soft[p + 2] - c[2]));
      if (d < 16) {
        const u = rim[k] ? 1 : 0.12;
        n += u;
        r += soft[p] * u;
        g += soft[p + 1] * u;
        b += soft[p + 2] * u;
      }
    }
    if (n < 5) return null;
    c = [r / n, g / n, b / n];
  }
  const fit = [0, 1, 2].map((q) => [c[q], 0, 0, 0, 0, 0]);
  const at = (x, y, q) => {
    const f = fit[q], u = x / w - 0.5, v = y / h - 0.5;
    return f[0] + f[1] * u + f[2] * v + f[3] * u * u + f[4] * u * v + f[5] * v * v;
  };
  const away = (k, x, y) => {
    const p = k * 3, r = soft[p] - at(x, y, 0), g = soft[p + 1] - at(x, y, 1), b = soft[p + 2] - at(x, y, 2);
    return Math.sqrt((r * r + g * g + b * b) / 3);
  };
  let limit = 16, noise = 1, base = 4;
  for (let round = 0; round < 6; round++) {
    const terms = round < 2 ? 3 : 6;
    const m = Array.from({ length: 6 }, () => new Float64Array(6)), v = [0, 1, 2].map(() => new Float64Array(6));
    const seen = [], edge = [];
    let n = 0;
    for (let y = 1; y < h; y += 3) for (let x = y % 2 + 1; x < w; x += 3) {
      const k = y * w + x;
      if (!region[k]) continue;
      const d = away(k, x, y);
      if (d > limit) continue;
      seen.push(d);
      if (rim[k]) edge.push(d);
      const wt = (rim[k] ? 1 : 0.06) / (1 + (d / (limit / 3)) ** 2);
      n += wt;
      const u0 = x / w - 0.5, v0 = y / h - 0.5, f = [1, u0, v0, u0 * u0, u0 * v0, v0 * v0];
      for (let i = 0; i < terms; i++) {
        for (let j = 0; j < terms; j++) m[i][j] += wt * f[i] * f[j];
        for (let q = 0; q < 3; q++) v[q][i] += wt * f[i] * soft[k * 3 + q];
      }
    }
    if (seen.length < 40) return null;
    for (let i = 0; i < 6; i++) m[i][i] += i < terms ? n * 1e-4 * (i > 2 ? 10 : 1) : 1;
    for (let q = 0; q < 3; q++) fit[q] = solve6(m, v[q]);
    const sorted = Float32Array.from(edge.length > 300 ? edge : seen).sort();
    noise = Math.max(0.25, quantile(sorted, 0.4));
    limit = Math.min(60, Math.max(4, noise * 5));
    base = Math.max(2, Math.min(noise * 3.6, quantile(sorted, 0.95) * 1.1, 60));
  }
  const rough = [];
  for (let y = 3; y < h - 3; y += 4) for (let x = 3; x < w - 3; x += 4) {
    const k = y * w + x;
    if (!region[k] || !region[k + 3] || !region[k + 3 * w] || away(k, x, y) > base || away(k + 3, x + 3, y) > base || away(k + 3 * w, x, y + 3) > base) continue;
    for (const o of [3, 3 * w]) rough.push(Math.sqrt(((soft[k * 3] - soft[(k + o) * 3]) ** 2 + (soft[k * 3 + 1] - soft[(k + o) * 3 + 1]) ** 2 + (soft[k * 3 + 2] - soft[(k + o) * 3 + 2]) ** 2) / 3));
  }
  const grain = rough.length ? Math.max(0.2, quantile(Float32Array.from(rough).sort(), 0.5)) : noise;
  const far = new Float32Array(w * h), like = new Uint8Array(w * h);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
    if (!region[k]) continue;
    const p = k * 3, g0 = at(x, y, 0), g1 = at(x, y, 1), g2 = at(x, y, 2), r = soft[p], g = soft[p + 1], b = soft[p + 2];
    const d = Math.sqrt(((r - g0) ** 2 + (g - g1) ** 2 + (b - g2) ** 2) / 3);
    far[k] = d;
    if (d < base) like[k] = 2;
    else {
      const t = (r * g0 + g * g1 + b * g2) / (g0 * g0 + g1 * g1 + g2 * g2 + 1e-6);
      if (t > 0.5 && t < 1.02 && Math.sqrt(((r - t * g0) ** 2 + (g - t * g1) ** 2 + (b - t * g2) ** 2) / 3) < base + 1.5) like[k] = 1;
    }
  }
  return { far, like, gap: new Uint8Array(w * h), base, noise, grain, mean: fit.map((f) => f[0]), at };
}
function spread(mask, w, h, r, grow) {
  const half = new Uint8Array(mask.length), out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let sum = 0;
    for (let x = 0; x < Math.min(r, w); x++) sum += mask[o + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) sum += mask[o + x + r];
      if (x - r - 1 >= 0) sum -= mask[o + x - r - 1];
      half[o + x] = grow ? sum > 0 ? 1 : 0 : sum === Math.min(w, x + r + 1) - Math.max(0, x - r) ? 1 : 0;
    }
  }
  const sums = new Int32Array(w);
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0, o = y * w; x < w; x++) sums[x] += half[o + x];
  for (let y = 0; y < h; y++) {
    if (y + r < h) for (let x = 0, o2 = (y + r) * w; x < w; x++) sums[x] += half[o2 + x];
    if (y - r - 1 >= 0) for (let x = 0, o2 = (y - r - 1) * w; x < w; x++) sums[x] -= half[o2 + x];
    const all = Math.min(h, y + r + 1) - Math.max(0, y - r), o = y * w;
    if (grow) for (let x = 0; x < w; x++) out[o + x] = sums[x] > 0 ? 1 : 0;
    else for (let x = 0; x < w; x++) out[o + x] = sums[x] === all ? 1 : 0;
  }
  return out;
}
function blobs(mask, w, h, least) {
  const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length), out = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    let head = 0, tail = 0;
    stack[tail++] = s;
    seen[s] = 1;
    while (head < tail) {
      const k = stack[head++], x = k % w;
      if (x > 0 && mask[k - 1] && !seen[k - 1]) seen[stack[tail++] = k - 1] = 1;
      if (x < w - 1 && mask[k + 1] && !seen[k + 1]) seen[stack[tail++] = k + 1] = 1;
      if (k >= w && mask[k - w] && !seen[k - w]) seen[stack[tail++] = k - w] = 1;
      if (k < w * (h - 1) && mask[k + w] && !seen[k + w]) seen[stack[tail++] = k + w] = 1;
    }
    if (tail >= least) out.push(stack.slice(0, tail));
  }
  return out;
}
function boxAround(blob, w, h) {
  const lo = new Int32Array(h).fill(w), hi = new Int32Array(h).fill(-1);
  for (let i = 0; i < blob.length; i++) {
    const k = blob[i], y = k / w | 0, x = k - y * w;
    if (x < lo[y]) lo[y] = x;
    if (x > hi[y]) hi[y] = x;
  }
  const pts = [];
  for (let y = 0; y < h; y++) if (hi[y] >= 0) pts.push([lo[y], y], [lo[y], y + 1], [hi[y] + 1, y], [hi[y] + 1, y + 1]);
  const hl = hull(pts);
  if (hl.length < 3) return null;
  const angle = smallestRectAngle(hl), c = Math.cos(angle), s = Math.sin(angle);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of hl) {
    const u = x * c + y * s, v = -x * s + y * c;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const nu = Math.ceil(u1 - u0) + 1, nv = Math.ceil(v1 - v0) + 1, cu = new Float32Array(nu), cv = new Float32Array(nv);
  for (let i = 0; i < blob.length; i++) {
    const k = blob[i], y = k / w | 0, x = k - y * w;
    cu[(x + 0.5) * c + (y + 0.5) * s - u0 | 0]++;
    cv[-(x + 0.5) * s + (y + 0.5) * c - v0 | 0]++;
  }
  const ends = (a) => {
    const m = quantile(a.slice().sort(), 0.6) * 0.3;
    let i = 0, j = a.length - 1;
    while (i < j && a[i] < m) i++;
    while (j > i && a[j] < m) j--;
    return [i, j + 1];
  };
  const [a0, a1] = ends(cu), [b0, b1] = ends(cv);
  let n = 0;
  for (let i = a0; i < a1; i++) n += cu[i];
  return { angle, u0: u0 + a0, u1: u0 + a1, v0: v0 + b0, v1: v0 + b1, fill: n / ((a1 - a0) * (b1 - b0)) };
}
function atNeck(blob, w, h, least) {
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (const k of blob) {
    const y = k / w | 0, x = k - y * w;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const bw = x1 - x0 + 3, bh = y1 - y0 + 3, solid = new Uint8Array(bw * bh).fill(1), own = new Uint8Array(bw * bh);
  const local = (k) => ((k / w | 0) - y0 + 1) * bw + k % w - x0 + 1;
  for (const k of blob) own[local(k)] = 1;
  const queue = new Int32Array(bw * bh);
  let head = 0, tail = 1, body = null;
  solid[0] = 0;
  while (head < tail) {
    const k = queue[head++], x = k % bw;
    for (const n of [x > 0 ? k - 1 : -1, x < bw - 1 ? k + 1 : -1, k - bw, k + bw]) if (n >= 0 && n < solid.length && solid[n] && !own[n]) {
      solid[n] = 0;
      queue[tail++] = n;
    }
  }
  for (const r of [2, 4, 7, 11, 16, 22, 30, 40, 52, 66]) {
    const cores = blobs(spread(solid, bw, bh, r, false), bw, bh, 1).filter((c) => c.length >= Math.max(0.4 * least, least - 2 * r) ** 2 * 0.5);
    if (cores.length < 2) {
      if (cores.length === 0) break;
      if (!body && r <= least * 0.35) {
        const core = new Uint8Array(bw * bh);
        for (const k of cores[0]) core[k] = 1;
        const fat = spread(core, bw, bh, r, true);
        let all = 0, kept = 0;
        for (let k = 0; k < fat.length; k++) if (solid[k]) {
          all++;
          if (fat[k]) kept++;
        }
        if (kept < 0.92 * all) body = fat;
      }
      continue;
    }
    const part = new Uint8Array(bw * bh);
    head = tail = 0;
    cores.forEach((c, i) => {
      for (const k of c) {
        part[k] = i + 1;
        queue[tail++] = k;
      }
    });
    while (head < tail) {
      const k = queue[head++];
      for (const n of [k - 1, k + 1, k - bw, k + bw]) if (solid[n] && !part[n]) {
        part[n] = part[k];
        queue[tail++] = n;
      }
    }
    return cores.map((_, i) => blob.filter((k) => part[local(k)] === i + 1));
  }
  return body ? [blob.filter((k) => body[local(k)])] : null;
}
var GapFinder = class {
  work;
  ground;
  /** For eight directions: 1 = no gap here, 2 = the pixel differs from both of its sides in the same way. 0 = not looked at yet. */
  seen = Array(8).fill(null);
  member;
  constructor(work, ground) {
    this.work = work;
    this.ground = ground;
    this.member = new Uint8Array(work.w * work.h);
  }
  look(dir, x, y) {
    const { w, h, raw } = this.work, map = this.seen[dir] ??= new Uint8Array(w * h), k = y * w + x;
    if (map[k]) return map[k];
    const t = dir * Math.PI / 8, cx = Math.cos(t), cy = Math.sin(t), thr = Math.max(6, this.ground.grain * 4), lim = 3 * thr * thr;
    const m = k * 3;
    let v = 1;
    for (const r of [2, 3, 5]) {
      const dx = Math.round(cx * r), dy = Math.round(cy * r);
      if (x - dx < 0 || x + dx >= w || y - dy < 0 || y + dy >= h || y + dy < 0 || y - dy >= h) continue;
      const a = m + (dy * w + dx) * 3, b = m - (dy * w + dx) * 3;
      let da = 0, db = 0, ab = 0;
      for (let q = 0; q < 3; q++) {
        const p = raw[a + q] - raw[m + q], s = raw[b + q] - raw[m + q];
        da += p * p;
        db += s * s;
        ab += p * s;
      }
      if (da > lim && db > lim && ab > 0) {
        v = 2;
        break;
      }
    }
    return map[k] = v;
  }
  /**
   * Water, grass and horizons are full of thin straight lines too. A real gap is a strong line from end to end,
   * and there is nothing like it close by.
   */
  clear(near, nu, nv, j, sl, hits, pixel) {
    const { raw } = this.work, steps = new Float32Array(nu), light = (k) => (raw[k * 3] + raw[k * 3 + 1] + raw[k * 3 + 2]) / 3;
    for (let i = 0; i < nu; i++) {
      const a = light(pixel(i, -4)), b = light(pixel(i, 4));
      for (const q of [-1, 0, 1]) {
        const m = light(pixel(i, q));
        steps[i] = Math.max(steps[i], Math.min(Math.abs(m - a), Math.abs(m - b)));
      }
    }
    if (steps.sort()[nu >> 1] < Math.max(14, 5 * this.ground.grain)) return false;
    if (hits < 0.82) return false;
    if (hits >= 0.93) return true;
    let rival = 0;
    for (let d = -40; d <= 40; d++) {
      if (Math.abs(d) < 7) continue;
      let n = 0, ok = 0;
      for (let i = 0; i < nu; i++) {
        const v = j + d - sl / 2 + 0.5 + i * sl / (nu - 1) | 0;
        if (v < 0 || v >= nv || near[i * nv + v] < 0) continue;
        n++;
        if (near[i * nv + v] === 2) ok++;
      }
      if (n > nu * 0.25) rival = Math.max(rival, ok / n);
    }
    return rival < 0.55;
  }
  /** Does this single pixel look like ground, also like ground in deep shadow? Thin gaps mix a little with their sides. */
  dim(k) {
    const { raw } = this.work, { mean, noise } = this.ground, r = raw[k * 3], g = raw[k * 3 + 1], b = raw[k * 3 + 2];
    const t = Math.min(1.03, Math.max(0.15, (r * mean[0] + g * mean[1] + b * mean[2]) / (mean[0] ** 2 + mean[1] ** 2 + mean[2] ** 2 + 1e-6)));
    return Math.sqrt(((r - t * mean[0]) ** 2 + (g - t * mean[1]) ** 2 + (b - t * mean[2]) ** 2) / 3) < 7 + 2.5 * noise;
  }
  find(blob, box, least) {
    let path = [];
    const { w, h } = this.work, { like } = this.ground, member = this.member;
    for (let i = 0; i < blob.length; i++) member[blob[i]] = 1;
    let best = null, top = 0.76;
    const du = 4;
    for (const turn of [0, 1]) {
      const angle = box.angle + turn * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle);
      const [u0, u1, v0, v1] = turn ? [box.v0, box.v1, -box.u1, -box.u0] : [box.u0, box.u1, box.v0, box.v1];
      const nu = Math.floor((u1 - u0) / du), nv = Math.floor(v1 - v0), across = (Math.round(Math.atan2(c, -s) * 8 / Math.PI) % 8 + 8) % 8;
      if (nv < 2 * least || nu < 12) continue;
      const hit = new Int8Array(nu * nv).fill(-1), near = new Int8Array(nu * nv);
      for (let i = 0; i < nu; i++) {
        const u = u0 + (i + 0.5) * du;
        for (let j = 0; j < nv; j++) {
          const v = v0 + j + 0.5, x = u * c - v * s | 0, y = u * s + v * c | 0;
          if (x < 0 || y < 0 || x >= w || y >= h || !member[y * w + x]) continue;
          hit[i * nv + j] = this.look(across, x, y) === 2 ? 2 : like[y * w + x] === 2 ? 1 : 0;
        }
        for (let j = 0; j < nv; j++) {
          const o = i * nv + j;
          near[o] = Math.max(hit[o], j ? hit[o - 1] : -1, j + 1 < nv ? hit[o + 1] : -1);
        }
      }
      const slopes = Math.min(40, Math.ceil((u1 - u0) * 0.035));
      for (let sl = -slopes; sl <= slopes; sl += 2) for (let j = least; j < nv - least; j++) {
        let n = 0, ok = 0, line = 0;
        const give = (1 - top) * nu + 1, lean = sl / (nu - 1), first = j - sl / 2 + 0.5;
        for (let i = 0; i < nu; i++) {
          const v = first + i * lean | 0;
          if (v < 0 || v >= nv) continue;
          const a = near[i * nv + v];
          if (a < 0) continue;
          n++;
          if (a === 2) {
            ok++;
            line++;
          } else if (a === 1) ok += 0.8;
          if (n - ok > give) break;
        }
        if (n < nu * 0.3 || n * du < least || ok / n <= top + 4e-3 || line < n * 0.45) continue;
        const here = [];
        let shade = 0, count = 0;
        for (let i = 0; i < nu; i++) {
          const u = u0 + (i + 0.5) * du, v = v0 + j + 0.5 + (i / (nu - 1) - 0.5) * sl;
          const x = Math.min(w - 2, Math.max(1, u * c - v * s | 0)), y = Math.min(h - 2, Math.max(1, u * s + v * c | 0)), k = y * w + x;
          for (let q = -2; q <= 2; q++) here.push(Math.min(h - 1, Math.max(0, y - q * s | 0)) * w + Math.min(w - 1, Math.max(0, x + q * c | 0)));
          if (!member[k]) continue;
          count++;
          if (this.dim(k) || this.dim(k - 1) || this.dim(k + 1) || this.dim(k - w) || this.dim(k + w)) shade++;
        }
        if (shade < count * 0.6 || !this.clear(near, nu, nv, j, sl, ok / n, (i, q) => {
          const u = u0 + (i + 0.5) * du, v = v0 + j + 0.5 + (i / (nu - 1) - 0.5) * sl + q;
          return Math.min(h - 1, Math.max(0, u * s + v * c | 0)) * w + Math.min(w - 1, Math.max(0, u * c - v * s | 0));
        })) continue;
        top = ok / n;
        path = here;
        const vm = v0 + j + 0.5, t = Math.atan2(sl, (nu - 1) * du), nx = -Math.sin(angle + t), ny = Math.cos(angle + t), um = (u0 + u1) / 2;
        best = { nx, ny, at: (um * c - vm * s) * nx + (um * s + vm * c) * ny };
      }
    }
    for (const k of path) if (member[k]) {
      this.ground.gap[k] = 1;
      if (!like[k]) like[k] = 1;
    }
    for (let i = 0; i < blob.length; i++) member[blob[i]] = 0;
    return best;
  }
};
var Finder = class {
  work;
  ground;
  region;
  constructor(work, ground, region) {
    this.work = work;
    this.ground = ground;
    this.region = region;
  }
  /** Sides within this many work pixels of the edge of the scan lie on it. */
  onEdge(a, b) {
    const { w, h } = this.work, m = 2.6;
    return a[0] < m && b[0] < m || a[1] < m && b[1] < m || a[0] > w - m && b[0] > w - m || a[1] > h - m && b[1] > h - m;
  }
  /** Look at a strip along the side a-b, from `from` to `to` pixels outward, and rate every straight line in it. */
  strip(a, b, from, to, trim = 0.04) {
    const { w, h, soft } = this.work, { like, gap, grain } = this.ground;
    const L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
    const m = Math.max(16, Math.min(110, Math.round(L / 4))), pad = 6, no = to - from + 1, span = no + 2 * pad;
    const C = new Float32Array(m * span * 3), G = new Uint8Array(m * span);
    const stop = new Int32Array(m).fill(span);
    for (let i = 0; i < m; i++) {
      const t = trim * L + (1 - 2 * trim) * L * (i + 0.5) / m, bx = a[0] + ex * t, by = a[1] + ey * t;
      for (let j = 0; j < span; j++) {
        const o = from - pad + j, x = bx + nx * o - 0.5, y = by + ny * o - 0.5, c = (i * span + j) * 3;
        if (x < 0 || y < 0 || x > w - 1 || y > h - 1) {
          G[i * span + j] = 3;
          C[c] = C[c + 1] = C[c + 2] = NaN;
          continue;
        }
        const x0 = Math.min(w - 2, x | 0), y0 = Math.min(h - 2, y | 0), fx = x - x0, fy = y - y0, k = y0 * w + x0;
        for (let q = 0; q < 3; q++) {
          const p = k * 3 + q;
          C[c + q] = (soft[p] * (1 - fx) + soft[p + 3] * fx) * (1 - fy) + (soft[p + w * 3] * (1 - fx) + soft[p + w * 3 + 3] * fx) * fy;
        }
        const n = Math.round(y) * w + Math.round(x);
        G[i * span + j] = this.region[n] ? like[n] : 0;
        if (gap[n]) {
          if (stop[i] === span && j > 0) stop[i] = j;
        }
      }
    }
    const step = new Float32Array(m * no), good = new Float32Array(m * no), out = new Uint8Array(m * no);
    const jump = (i, j) => {
      const p = (i * span + j) * 3;
      let d = 0;
      for (let q = 0; q < 3; q++) {
        const v = (C[p - 3 + q] + C[p - 6 + q] - C[p + 3 + q] - C[p + 6 + q]) / 2;
        d += v * v;
      }
      return Math.sqrt(d / 3);
    };
    const all = new Float32Array(span);
    const soften2 = 1.9 * grain + 0.5;
    for (let i = 0; i < m; i++) {
      for (let j = 2; j < span - 2; j++) {
        const d = jump(i, j);
        all[j] = d === d ? d : 0;
      }
      all[0] = all[1] = all[2];
      all[span - 1] = all[span - 2] = all[span - 3];
      for (let j = 0; j < no; j++) {
        const p = j + pad, sharp = Math.max(0, all[p] - 0.5 * (all[Math.max(0, p - 4)] + all[Math.min(span - 1, p + 4)]));
        step[i * no + j] = sharp;
        good[i * no + j] = sharp / (sharp + soften2);
        let g = 0;
        for (let k = 1; k <= 5; k++) g = Math.max(g, G[i * span + p + k]);
        out[i * no + j] = p > stop[i] + 2 ? 0 : g;
        if (p > stop[i] + 2) good[i * no + j] = 0;
      }
    }
    return { m, no, from, pad, span, C, G, step, good, out, L };
  }
  lines(s, lean) {
    const { m, no, good, out, step, from } = s, best = new Float32Array(no), slope = new Int32Array(no), lm = Math.round(lean);
    const inc = lm > 24 ? 2 : 1;
    const value = new Float32Array(m * no);
    for (let k = 0; k < value.length; k++) value[k] = good[k] * (out[k] >= 2 ? 1 : out[k] === 1 ? 0.95 : 0.22) * (0.84 + 0.16 * Math.min(1, step[k] / 45));
    for (let j = 0; j < no; j++) for (let l = -lm; l <= lm; l += inc) {
      let sum = 0;
      for (let i = 0; i < m; i++) {
        const v = Math.round(j + ((i + 0.5) / m - 0.5) * l);
        if (v >= 0 && v < no) sum += value[i * no + v];
      }
      sum /= m;
      sum -= Math.abs(l) * 4e-4;
      if (sum > best[j]) {
        best[j] = sum;
        slope[j] = l;
      }
    }
    const list = [];
    for (let j = 0; j < no; j++) {
      const f = best[j];
      if (f < 0.12) continue;
      let peak = true;
      for (let k = Math.max(0, j - 2); k <= Math.min(no - 1, j + 2); k++) if (best[k] > f || best[k] === f && k < j) peak = false;
      if (!peak) continue;
      let st = 0;
      for (let i = 0; i < m; i++) {
        const v = Math.round(j + ((i + 0.5) / m - 0.5) * slope[j]);
        if (v >= 0 && v < no) st += Math.min(60, step[i * no + v]);
      }
      list.push({ at: from + j, lean: slope[j], fit: f, step: st / m });
    }
    return list;
  }
  /** Mean colour between two lines, or in a thin band beside one line. */
  tone(s, l, from, m, to) {
    const colour = [0, 0, 0], rows = [];
    let n = 0, ground = 0;
    const length = Math.round(m.at + to - (l.at + from));
    for (let r = 0; r <= length; r++) {
      let sum = 0, c = 0;
      for (let i = 0; i < s.m; i++) {
        const t = (i + 0.5) / s.m - 0.5, a = l.at + l.lean * t + from, e = m.at + m.lean * t + to, j = Math.round(a + (length ? (e - a) * r / length : 0)) - s.from + s.pad;
        if (j < 0 || j >= s.span) continue;
        const p = i * s.span + j, v = s.C[p * 3];
        if (v !== v) continue;
        n++;
        c++;
        if (s.G[p] === 1 || s.G[p] === 2) ground++;
        sum += (s.C[p * 3] + s.C[p * 3 + 1] + s.C[p * 3 + 2]) / 3;
        for (let q = 0; q < 3; q++) colour[q] += s.C[p * 3 + q];
      }
      if (c) rows.push(sum / c);
    }
    return n ? { colour: colour.map((v) => v / n), ground: ground / n, spread: rows.length > 2 ? Math.max(...rows) - Math.min(...rows) : 0 } : null;
  }
  /**
   * What lies between two parallel lines, going outward? A strip of picture, the paper border of the print,
   * or the gap to whatever comes next. A border has one even colour and is not the ground. A gap is ground, often with a shadow on it.
   */
  between(s, l, m) {
    const strip = m.at - l.at > 7 ? this.tone(s, l, 2.5, m, -3) : this.tone(s, l, 2, m, -1.5), into = this.tone(s, m, -4, m, -2), out = this.tone(s, m, 2, m, 4);
    if (!strip || !into || !out || strip.ground < 0.7) return "picture";
    const { mean, grain } = this.ground, off = (c) => Math.sqrt(((c[0] - mean[0]) ** 2 + (c[1] - mean[1]) ** 2 + (c[2] - mean[2]) ** 2) / 3);
    const light = (c) => (c[0] + c[1] + c[2]) / 3;
    if (strip.spread > Math.max(2.5, 2 * grain, 0.4 * m.step)) return "gap";
    const shadow = light(into.colour) - light(out.colour);
    return shadow > 1.2 || off(into.colour) > off(out.colour) + 0.4 ? "border" : "gap";
  }
  /** Two lines close together with darkened ground between them: the inner one is the paper, the outer one is where its shadow ends. */
  darkSeam(s, l, m) {
    if (l.fit < 0.4 || l.step < 3) return false;
    const near = m.at - l.at < 3.5, mid = this.tone(s, l, near ? 1 : 1.5, m, -1), out = this.tone(s, m, 2, m, 4);
    if (!mid || !out || mid.ground < 0.6 || out.ground < 0.6) return false;
    const light = (c) => c[0] + c[1] + c[2];
    return light(out.colour) - light(mid.colour) > 3 * Math.max(2, 2 * this.ground.grain);
  }
  /** Walk outward over the clear lines near a side, over picture and border, until a gap comes. */
  pick(s, list, start) {
    if (!list.length) return null;
    const top = Math.max(...list.map((l) => l.fit));
    if (top < 0.2) return null;
    const clear = list.filter((l) => l.fit >= Math.max(0.2, top * 0.72)).sort((p, q) => p.at - q.at);
    let cur = start ?? clear.shift();
    for (const l of clear) {
      if (l.at - cur.at < 9 && this.darkSeam(s, cur, l)) break;
      if (l.at - cur.at < 4) {
        if (l.step * l.fit > cur.step * cur.fit) cur = l;
      } else {
        const kind = this.between(s, cur, l);
        if (kind === "gap") break;
        if (kind === "border" || !start) cur = l;
      }
    }
    return cur === start ? null : cur;
  }
  refine(q, reach, leanDeg) {
    const lines = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      if (this.onEdge(a, b)) {
        lines.push([a, b]);
        continue;
      }
      const L = dist(a, b), s = this.strip(a, b, -reach, reach), l = this.pick(s, this.lines(s, L * Math.tan(leanDeg * Math.PI / 180)));
      lines.push(l ? shift(a, b, l) : [a, b]);
    }
    return cross(lines) ?? q;
  }
  /** Is the step really there along the side? Looks one pixel to either side. */
  side(a, b, trim = 0.03) {
    if (this.onEdge(a, b)) return { seen: 1, step: 20, cut: true };
    const s = this.strip(a, b, -2, 2, trim);
    let n = 0, st = 0;
    for (let i = 0; i < s.m; i++) {
      let ok = false, d = 0;
      for (let j = 0; j < s.no; j++) {
        const k = i * s.no + j;
        if (s.good[k] > 0.5 && s.out[k] >= 1) ok = true;
        d = Math.max(d, s.step[k]);
      }
      if (ok) n++;
      st += Math.min(60, d);
    }
    return { seen: n / s.m, step: st / s.m, cut: false };
  }
  /** How much of the inside is not ground. */
  filled(q) {
    const { w, h } = this.work, { far, base } = this.ground;
    let n = 0;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      const u = (i + 0.5) / 20, v = (j + 0.5) / 20;
      const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v;
      const y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
      const k = Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0));
      if (far[k] > base) n++;
    }
    return n / 400;
  }
  rate(q) {
    const sides = [0, 1, 2, 3].map((i) => this.side(q[i], q[(i + 1) % 4]));
    const seen = sides.map((s) => s.seen).sort((a, b) => a - b), fill = this.filled(q);
    const mean = (seen[0] + seen[1] + seen[2] + seen[3]) / 4;
    return { score: (0.65 * mean + 0.35 * seen[0]) * Math.min(1, fill / 0.3), sides };
  }
  /** Try to move single sides outward to a faint line: a white border on white, or a sky as bright as the lid. */
  widen(q, others) {
    let cur = q, now = this.rate(cur);
    const { w, h } = this.work;
    for (let round = 0; round < 2; round++) {
      let changed = false;
      const size = Math.min(dist(cur[0], cur[1]), dist(cur[1], cur[2]));
      const near = [0, 1, 2, 3].map((i) => this.farLine(cur[i], cur[(i + 1) % 4], 5, Math.round(Math.max(18, size * 0.16)), 0.3));
      if (near.filter((l, i) => l || this.onEdge(cur[i], cur[(i + 1) % 4])).length >= 3) {
        const next = cross([0, 1, 2, 3].map((i) => near[i] ? shift(cur[i], cur[(i + 1) % 4], near[i]) : [cur[i], cur[(i + 1) % 4]]));
        if (next && isConvex(next)) {
          const r = this.rate(next);
          if (r.score > Math.max(0.55, now.score - 0.12) && !others.some((o) => overlap(o, next) > 0.02 * Math.abs(area(o)))) {
            cur = next;
            now = r;
            changed = true;
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const a = cur[i], b = cur[(i + 1) % 4], c = cur[(i + 2) % 4], d = cur[(i + 3) % 4];
        if (this.onEdge(a, b)) continue;
        const depth = Math.round(Math.min(Math.hypot(w, h), Math.max(dist(a, d), dist(a, b) * 1.2)));
        const strip = this.strip(a, b, 6, depth, 0.02), found = this.lines(strip, Math.min(14, dist(a, b) * 0.025)).filter((l) => l.fit >= 0.36).sort((x, y) => y.fit - x.fit);
        for (const l of found.slice(0, 4)) {
          if (!this.paper(strip, l)) continue;
          const [p, r] = shift(a, b, l), na = meet(p, r, d, a), nb = meet(p, r, b, c);
          if (!na || !nb) continue;
          const s1 = this.side(na, a, 0.06), s2 = this.side(b, nb, 0.06), top = this.side(na, nb);
          if (top.seen < 0.55 || Math.min(s1.seen, s2.seen) < 0.5) continue;
          const next = cur.slice();
          next[i] = na;
          next[(i + 1) % 4] = nb;
          const fresh = this.rate(next);
          if (!isConvex(next) || fresh.score < now.score - 0.1 || fresh.score < 0.55) continue;
          const [e, g] = shift(a, b, { ...l, at: l.at + 12 }), wideA = meet(e, g, d, a), wideB = meet(e, g, b, c);
          if (!wideA || !wideB) continue;
          const guard = next.slice();
          guard[i] = wideA;
          guard[(i + 1) % 4] = wideB;
          if (others.some((o) => overlap(o, guard) > 0)) continue;
          cur = next;
          now = fresh;
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }
    return cur;
  }
  /** Is the strip from the old side out to this line paper, and not just more ground? */
  paper(s, l) {
    const start = { at: 0, lean: 0, fit: 1, step: 60 }, kind = this.between(s, start, l);
    if (kind === "gap") return false;
    if (kind === "picture") return true;
    const strip = this.tone(s, start, 3, l, -3), out = this.tone(s, l, 2, l, 4), { mean, grain } = this.ground;
    if (!strip || !out) return false;
    const diff = (p, q) => Math.sqrt(((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2) / 3);
    return diff(strip.colour, mean) > Math.max(1.5, 1.2 * grain) || l.fit > 0.6 && diff(strip.colour, out.colour) > Math.max(6, 4 * grain);
  }
  farLine(a, b, from, to, least) {
    if (this.onEdge(a, b)) return null;
    const s = this.strip(a, b, from, to, 0.02);
    return this.pick(s, this.lines(s, Math.min(14, dist(a, b) * 0.025)).filter((l) => l.fit >= least), { at: 0, lean: 0, fit: 1, step: 60 });
  }
};
function shift(a, b, l) {
  const L = dist(a, b), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, o0 = l.at - l.lean / 2, o1 = l.at + l.lean / 2;
  return [[a[0] + nx * o0, a[1] + ny * o0], [b[0] + nx * o1, b[1] + ny * o1]];
}
function cross(lines) {
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(...lines[(i + 3) % 4], ...lines[i]);
    if (!p) return null;
    out.push(p);
  }
  return out;
}
function search(work, region, rim, regionArea, tiltFree, trace, again) {
  const ground = again?.ground ?? learnGround(work, region, rim);
  if (!ground) return { found: [], pages: [], ground };
  const { w, h } = work, f = new Finder(work, ground, region), long = Math.sqrt(regionArea);
  const leastSide = long * 0.07, leastArea = regionArea * 6e-3;
  const raw = [];
  const add = (q) => {
    const s = [dist(q[0], q[1]), dist(q[1], q[2])];
    if (Math.min(...s) < leastSide || Math.max(...s) / Math.min(...s) > 4 || Math.abs(area(q)) < leastArea) return;
    if (!raw.some((r) => iou(r, q) > 0.965)) raw.push(q);
  };
  const levels = [];
  for (const m of [1, 1.8, 3.2, 6, 11, 20]) {
    const t = ground.base * m;
    if (t < 110) levels.push(t);
  }
  const gaps = new GapFinder(work, ground), joined = [];
  const known = [];
  const explain = (blob, depth) => {
    const box = boxAround(blob, w, h);
    if (!box || Math.min(box.u1 - box.u0, box.v1 - box.v0) < leastSide) return;
    const here = turnedRect(box.angle, box.u0, box.v0, box.u1, box.v1);
    if (known.some((k) => Math.abs(k.fill - box.fill) < 0.08 && iou(k.quad, here) > 0.97)) return;
    known.push({ quad: here, fill: box.fill });
    const parts = again && depth < 4 ? atNeck(blob, w, h, leastSide) : null;
    if (parts) for (const part of parts) explain(part, depth + 1);
    const gap = !parts && depth < 6 && Math.max(box.u1 - box.u0, box.v1 - box.v0) > 2 * leastSide ? gaps.find(blob, box, Math.round(leastSide)) : null;
    if (gap) {
      const side = (k) => (k % w + 0.5) * gap.nx + (Math.floor(k / w) + 0.5) * gap.ny < gap.at;
      explain(blob.filter(side), depth + 1);
      explain(blob.filter((k) => !side(k)), depth + 1);
      joined.push(here);
      if (depth > 0) return;
    }
    if (box.fill > 0.45) add(here);
  };
  for (const t of levels) {
    const mask = new Uint8Array(w * h);
    for (let k = 0; k < mask.length; k++) if (ground.far[k] > t && (!again || again.area[k])) mask[k] = 1;
    const open = spread(spread(mask, w, h, 2, false), w, h, 2, true);
    const shut = spread(spread(mask, w, h, 4, true), w, h, 4, false);
    for (const m of t === levels[0] ? [open, shut] : [mask, open, shut]) for (const b of blobs(m, w, h, leastArea * 0.4)) explain(b, 0);
  }
  trace?.("blobs", raw, `base ${ground.base.toFixed(1)} noise ${ground.noise.toFixed(2)}`);
  let list = [];
  for (const q0 of raw) {
    const size = Math.min(dist(q0[0], q0[1]), dist(q0[1], q0[2]));
    let q = f.refine(q0, Math.round(Math.max(8, Math.min(22, size * 0.07))), tiltFree);
    q = f.refine(q, 5, 1.2);
    if (!isConvex(q) || Math.min(dist(q[0], q[1]), dist(q[1], q[2])) < leastSide) continue;
    if (Math.abs(area(q)) < leastArea || Math.abs(area(q)) > regionArea * 1.02) continue;
    const r = f.rate(q);
    if (r.score < 0.4) continue;
    if (list.some((c) => iou(c.quad, q) > 0.985 && c.score >= r.score)) continue;
    list.push({ quad: q, ...r });
  }
  trace?.("rated", list.map((c) => c.quad), list.map((c) => c.score.toFixed(2)).join(" "));
  const inner = (a) => {
    const kids = [], aa = Math.abs(area(a.quad));
    for (const b of list.filter((c) => c !== a && c.score > 0.62 && Math.abs(area(c.quad)) < aa * 0.8).sort((x, y) => y.score - x.score)) {
      const ab = Math.abs(area(b.quad));
      if (overlap(a.quad, b.quad) < ab * 0.93 || kids.some((k) => overlap(k.quad, b.quad) > ab * 0.1)) continue;
      kids.push(b);
    }
    return kids;
  };
  const loose = /* @__PURE__ */ new Set();
  for (const a of list) {
    const kids = inner(a);
    if (kids.length < 2) continue;
    let rest = 0, plain = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const u = (i + 0.5) / 40, v = (j + 0.5) / 40, q = a.quad;
      const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v, y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
      if (kids.some((k) => inside(k.quad, x, y))) continue;
      rest++;
      if (ground.like[Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))]) plain++;
    }
    const covered2 = kids.reduce((s, k) => s + Math.abs(area(k.quad)), 0) / Math.abs(area(a.quad));
    const split = joined.some((q) => iou(q, a.quad) > 0.9);
    if (rest === 0 || plain / rest > 0.5 || covered2 > 0.9 || split && covered2 > 0.4) loose.add(a);
  }
  list = list.filter((c) => !loose.has(c));
  const pages = [...loose].filter((c) => c.score > 0.75 && Math.abs(area(c.quad)) > regionArea * 0.22 && !joined.some((q) => iou(q, c.quad) > 0.9)).sort((x, y) => y.score - x.score);
  const value = (c) => c.score * Math.pow(Math.abs(area(c.quad)) / regionArea, 0.12);
  list.sort((a, b) => value(b) - value(a));
  const keep = [], taken = again?.taken ?? [];
  const hidden = (c) => {
    const weak = c.sides.reduce((s, side, i) => side.seen < c.sides[s].seen ? i : s, 0), a = c.quad[weak], b = c.quad[(weak + 1) % 4], L = dist(a, b) || 1;
    if (c.sides.some((s, i) => i !== weak && s.seen < 0.85)) return false;
    let n = 0;
    for (let i = 0; i < 20; i++) {
      const t = (i + 0.5) / 20, x = a[0] + (b[0] - a[0]) * t + 4 * (b[1] - a[1]) / L, y = a[1] + (b[1] - a[1]) * t - 4 * (b[0] - a[0]) / L;
      if (x < 0 || y < 0 || x >= w || y >= h || !region[(y | 0) * w + (x | 0)] || taken.some((q) => inside(q, x, y))) n++;
    }
    return n >= 10;
  };
  for (const c of list) {
    if (c.score < (again ? 0.6 : 0.5) && !(again && c.score > 0.42 && hidden(c))) continue;
    const ac = Math.abs(area(c.quad));
    if (again?.not && iou(again.not, c.quad) > 0.75) continue;
    if (taken.some((q) => overlap(q, c.quad) > 0.08 * Math.min(ac, Math.abs(area(q))))) continue;
    if (keep.some((k) => overlap(k.quad, c.quad) > (again ? 0.14 : 0.08) * Math.min(ac, Math.abs(area(k.quad))))) continue;
    keep.push(c);
  }
  trace?.("kept", keep.map((c) => c.quad), keep.map((c) => c.score.toFixed(2)).join(" "));
  for (const c of keep) {
    const q = f.widen(c.quad, [...taken, ...keep.filter((k) => k !== c).map((k) => k.quad)]);
    if (q !== c.quad) {
      c.quad = f.refine(q, 3, 0.8);
      Object.assign(c, f.rate(c.quad));
    }
  }
  trace?.("wide", keep.map((c) => c.quad), keep.map((c) => c.score.toFixed(2)).join(" "));
  return { found: keep, pages, ground };
}
function wholeRegion(w, h) {
  const region = new Uint8Array(w * h).fill(1), rim = new Uint8Array(w * h), m = Math.max(4, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < m || y < m || x >= w - m || y >= h - m) rim[y * w + x] = 1;
  return { region, rim };
}
function quadRegion(w, h, q) {
  const region = new Uint8Array(w * h), rim = new Uint8Array(w * h), size = Math.min(dist(q[0], q[1]), dist(q[1], q[2]));
  const lines = [0, 1, 2, 3].map((i) => {
    const a = q[i], b = q[(i + 1) % 4], L = dist(a, b), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    return [nx, ny, nx * a[0] + ny * a[1]];
  });
  const inset = Math.max(4, size * 8e-3), band = Math.max(8, size * 0.035);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = Infinity;
    for (const l of lines) d = Math.min(d, l[0] * (x + 0.5) + l[1] * (y + 0.5) - l[2]);
    if (d > inset) {
      region[y * w + x] = 1;
      if (d < inset + band) rim[y * w + x] = 1;
    }
  }
  return { region, rim };
}
function covered(w, h, quads, margin) {
  const out = new Uint8Array(w * h);
  for (const q of quads) {
    const lines = [0, 1, 2, 3].map((i) => {
      const a = q[i], b = q[(i + 1) % 4], L = dist(a, b) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      return [nx, ny, nx * a[0] + ny * a[1] - margin];
    });
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys) - margin)); y < Math.min(h, Math.max(...ys) + margin); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs) - margin)); x < Math.min(w, Math.max(...xs) + margin); x++) {
      if (lines.every((l) => l[0] * (x + 0.5) + l[1] * (y + 0.5) >= l[2])) out[y * w + x] = 1;
    }
  }
  return out;
}
function withoutLid(work, ground, region) {
  const { w, h } = work, out = region.slice(), limit = Math.max(ground.base * LEFT.level, ground.base + LEFT.more);
  for (const [along, deep, at] of [[w, h, (i, d) => d * w + i], [w, h, (i, d) => (h - 1 - d) * w + i], [h, w, (i, d) => i * w + d], [h, w, (i, d) => i * w + w - 1 - d]]) {
    let lid = 0;
    for (let d = 0; d < deep * 0.15; d++) {
      let n = 0;
      for (let i = 0; i < along; i++) if (!region[at(i, d)] || ground.far[at(i, d)] > limit) n++;
      if (n > 0.93 * along) lid = d + 1;
      else if (d > lid + 3) break;
    }
    if (lid && lid < deep * 0.12) for (let d = 0; d < lid + 3; d++) for (let i = 0; i < along; i++) out[at(i, d)] = 0;
  }
  return out;
}
function joinedTo(work, ground, region, cover, from) {
  const { w, h } = work, out = from.slice(), limit = ground.base * LEFT.level, queue = [];
  for (let k = 0; k < out.length; k++) if (out[k]) queue.push(k);
  while (queue.length) {
    const k = queue.pop(), x = k % w;
    for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (n >= 0 && n < w * h && !out[n] && region[n] && !cover[n] && ground.far[n] > limit) {
      out[n] = 1;
      queue.push(n);
    }
  }
  return out;
}
function leftOver(work, ground, region, cover, regionArea) {
  const { w, h } = work, long = Math.sqrt(regionArea), mask = new Uint8Array(w * h), limit = Math.max(ground.base * LEFT.level, ground.base + LEFT.more);
  for (let k = 0; k < mask.length; k++) if (region[k] && !cover[k] && !ground.like[k] && ground.far[k] > limit) mask[k] = 1;
  const r = Math.max(2, Math.round(long * LEFT.thin)), thick = spread(spread(spread(mask, w, h, 3, true), w, h, 3 + r, false), w, h, r, true);
  const out = [];
  for (const b of blobs(thick, w, h, regionArea * LEFT.area)) {
    const box = boxAround(b, w, h);
    if (!box || Math.min(box.u1 - box.u0, box.v1 - box.v0) < long * LEFT.side) continue;
    const du = 4 + 0.03 * (box.u1 - box.u0), dv = 4 + 0.03 * (box.v1 - box.v0);
    out.push(turnedRect(box.angle, box.u0 - du, box.v0 - dv, box.u1 + du, box.v1 + dv));
  }
  return out;
}
var LEFT = { level: 1.8, more: 3, thin: 7e-3, area: 4e-3, side: 0.04 };
function underShadow(img, a, b, scale, ground, work) {
  const { width: W, height: H, data, channels: ch } = img, L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
  const step = Math.max(0.5, scale / 3), from = 6 * scale, n = Math.round(17 * scale / step), m = 48;
  const tone = new Float32Array(n), off = new Float32Array(n), num = new Float32Array(n), all = new Float32Array(n * m).fill(NaN);
  for (let k = 0; k < m; k++) {
    const t = L * (0.05 + 0.9 * (k + 0.5) / m);
    for (let j2 = 0; j2 < n; j2++) {
      const o = from - j2 * step;
      let r = 0, g = 0, bl = 0, c = 0;
      for (let q = -2; q <= 2; q++) {
        const x = Math.floor(a[0] + ex * (t + q * 1.3) + nx * o), y = Math.floor(a[1] + ey * (t + q * 1.3) + ny * o);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const p = (y * W + x) * ch;
        r += data[p];
        g += data[p + 1];
        bl += data[p + 2];
        c++;
      }
      if (c < 5) continue;
      r /= c;
      g /= c;
      bl /= c;
      const wx = (a[0] + ex * t + nx * o) * work.w / W, wy = (a[1] + ey * t + ny * o) * work.h / H, g0 = ground.at(wx, wy, 0), g1 = ground.at(wx, wy, 1), g2 = ground.at(wx, wy, 2);
      const v = (r * g0 + g * g1 + bl * g2) / (g0 * g0 + g1 * g1 + g2 * g2 + 1e-6);
      tone[j2] += v;
      all[j2 * m + k] = v;
      off[j2] += Math.min(40, Math.sqrt(((r - v * g0) ** 2 + (g - v * g1) ** 2 + (bl - v * g2) ** 2) / 3));
      num[j2]++;
    }
  }
  const lag = Math.max(1, Math.round(scale / step)), bad = Math.max(3, 3 * ground.grain + 1.5);
  let j = 0;
  while (j < n && num[j] < m * 0.5) j++;
  for (let i = 0; i < n; i++) if (num[i]) {
    tone[i] /= num[i];
    off[i] /= num[i];
  }
  const vary = (i) => {
    const v = [];
    for (let k = 1; k < m; k++) {
      const d = Math.abs(all[i * m + k] - all[i * m + k - 1]);
      if (d === d) v.push(d);
    }
    return v.length < 8 ? 0 : v.sort((p, q) => p - q)[v.length >> 1];
  };
  while (j < n && (off[j] > bad || tone[j] < 0.965)) j++;
  const calm = j < n ? vary(j) : 0;
  let low = tone[j], end = -1;
  for (; j < n; j++) {
    const drop = j >= lag ? tone[j - lag] - tone[j] : 0;
    if (off[j] > bad || tone[j] > low + 0.02 || drop > 0.2 || tone[j] < 0.25 || vary(j) > calm * 2.5 + 0.035) {
      end = j;
      break;
    }
    low = Math.min(low, tone[j]);
  }
  return end > 0 && low < 0.94 ? from - (end - 0.5) * step : null;
}
function gapAhead(a, b, ground, work, W, H, scale) {
  const L = dist(a, b), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, list = [];
  for (let k = 0; k < 40; k++) {
    const t = 0.05 + 0.9 * k / 39;
    for (let o = -3; o < 7; o += 0.5) {
      const x = Math.floor((a[0] + (b[0] - a[0]) * t + nx * o * scale) * work.w / W), y = Math.floor((a[1] + (b[1] - a[1]) * t + ny * o * scale) * work.h / H);
      if (x >= 0 && y >= 0 && x < work.w && y < work.h && ground.gap[y * work.w + x]) {
        list.push(o + 2);
        break;
      }
    }
  }
  return list.length < 20 ? null : list.sort((p, q) => p - q)[list.length >> 1] * scale;
}
function sharpen(img, q, scale, ground, work, edge) {
  const { width: W, height: H, data, channels: ch } = img, step = Math.max(0.5, scale / 3), half = Math.max(1, scale * 0.6);
  const lines = [];
  for (let i = 0; i < 4; i++) {
    let a = q[i], b = q[(i + 1) % 4];
    if (edge(a, b)) {
      lines.push([a, b]);
      continue;
    }
    let reach = Math.max(3, 2.2 * scale);
    const wall = gapAhead(a, b, ground, work, W, H, scale);
    const paper = underShadow(img, a, b, scale, ground, work);
    if (paper !== null) {
      [a, b] = shift(a, b, { at: paper, lean: 0, fit: 1, step: 0 });
      reach = Math.max(2, 1.3 * scale);
    }
    const limit = wall === null ? Infinity : wall - (paper ?? 0);
    const L = dist(a, b), ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
    const m = Math.min(260, Math.max(30, Math.round(L / Math.max(2, scale * 2)))), n = Math.round(2 * (reach + half) / step) + 1;
    const prof = new Float32Array(n * 3), ts = [], os = [], ws = [];
    const wide = Math.min(6, Math.max(1, Math.round(0.9 * L / m / 1.5))), lag = Math.max(1, Math.round(half / step));
    const jump = (j) => Math.hypot(prof[(j - lag) * 3] - prof[(j + lag) * 3], prof[(j - lag) * 3 + 1] - prof[(j + lag) * 3 + 1], prof[(j - lag) * 3 + 2] - prof[(j + lag) * 3 + 2]);
    for (let k = 0; k < m; k++) {
      const t = L * (0.03 + 0.94 * (k + 0.5) / m);
      prof.fill(0);
      let bad = false;
      for (let r2 = 0; r2 < wide && !bad; r2++) {
        const tt = t + (r2 - (wide - 1) / 2) * 1.5;
        for (let j = 0; j < n; j++) {
          const o = -reach - half + j * step, x = a[0] + ex * tt + nx * o - 0.5, y = a[1] + ey * tt + ny * o - 0.5;
          if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) {
            bad = true;
            break;
          }
          const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = (y0 * W + x0) * ch, d = W * ch;
          for (let c2 = 0; c2 < 3; c2++) prof[j * 3 + c2] += (data[p + c2] * (1 - fx) + data[p + ch + c2] * fx) * (1 - fy) + (data[p + d + c2] * (1 - fx) + data[p + d + ch + c2] * fx) * fy;
        }
      }
      if (bad) continue;
      let best = 0, at = 0;
      for (let j = lag; j < n - lag; j++) {
        const o = -reach - half + j * step, d = jump(j) * (1 - 0.35 * Math.abs(o / reach));
        if (o > limit) break;
        if (d > best) {
          best = d;
          at = j;
        }
      }
      if (best <= 0 || at <= lag || at >= n - lag - 1) continue;
      const l = jump(at - 1), c = jump(at), r = jump(at + 1), den = l - 2 * c + r;
      ts.push(t / L - 0.5);
      os.push(-reach - half + (at + (den < 0 ? 0.5 * (l - r) / den : 0)) * step);
      ws.push(Math.min(c / wide, 40));
    }
    let c0 = 0, c1 = 0;
    if (ts.length >= m * 0.3) {
      const s = os.slice().sort((x, y) => x - y);
      c0 = s[s.length >> 1];
      for (let round = 0; round < 12; round++) {
        const lim = Math.max(0.35 * scale, reach * Math.pow(0.7, round));
        let sw = 1e-9, st = 0, so = 0, stt = 0, sto = 0;
        for (let k = 0; k < ts.length; k++) {
          const e = Math.abs(os[k] - c0 - c1 * ts[k]), u = ws[k] / (1 + (e / lim) ** 4);
          sw += u;
          st += u * ts[k];
          so += u * os[k];
          stt += u * ts[k] * ts[k];
          sto += u * ts[k] * os[k];
        }
        const den = sw * stt - st * st;
        c1 = den > 1e-9 ? (sw * sto - st * so) / den : 0;
        c0 = (so - c1 * st) / sw;
      }
      if (Math.abs(c0) > reach || Math.abs(c1) > reach * 2) c0 = c1 = 0;
    }
    lines.push(shift(a, b, { at: c0, lean: c1, fit: 0, step: 0 }));
  }
  const out = cross(lines);
  return out && isConvex(out) ? out : q;
}
function detect(img, trace) {
  const { found, missed } = examine(img, trace);
  return { found, missed };
}
function examine(img, trace) {
  const small = shrink(img), work = { w: small.w, h: small.h, scale: small.scale, raw: small.px, soft: soften(small.px, small.w, small.h) };
  const { w, h } = work, whole = wholeRegion(w, h);
  const first = search(work, whole.region, whole.rim, w * h, 4, trace);
  const result = [];
  const pages = [];
  const openPage = (c) => {
    const size = Math.abs(area(c.quad));
    if (size < w * h * 0.22) return null;
    const r = quadRegion(w, h, c.quad), again = search(work, r.region, r.rim, size, 9, trace), kids = again.found.filter((k) => k.score > 0.6);
    if (!again.ground || !kids.length) return null;
    let rest = 0, plain = 0;
    for (let k = 0; k < w * h; k += 7) {
      if (!r.region[k] || kids.some((q) => inside(q.quad, k % w, Math.floor(k / w)))) continue;
      rest++;
      if (again.ground.like[k]) plain++;
    }
    const covered2 = kids.reduce((s, k) => s + Math.abs(area(k.quad)), 0) / size, share = rest ? plain / rest : 1;
    if (!(kids.length >= 2 && share > 0.72 || kids.length === 1 && covered2 < 0.42 && share > 0.9)) return null;
    for (const k of kids) result.push({ c: k, page: kids.length === 1, ground: again.ground });
    pages.push({ quad: c.quad, ...r, size, tilt: 9, ground: again.ground });
    return kids;
  };
  let loose = first.found, opened = false;
  for (const p of first.pages.slice(0, 1)) {
    const on = loose.filter((c) => overlap(c.quad, p.quad) > 0.8 * Math.abs(area(c.quad))), before = result.length, kids = openPage(p);
    if (!kids) continue;
    opened = true;
    if (kids.length >= on.length) loose = loose.filter((c) => !on.includes(c));
    else {
      result.length = before;
      pages.pop();
    }
  }
  for (const c of loose) if (openPage(c)) opened = true;
  else result.push({ c, page: false, ground: first.ground });
  const places = first.ground ? [{ quad: null, region: withoutLid(work, first.ground, whole.region), rim: whole.rim, size: w * h, tilt: 4, ground: first.ground }, ...pages] : [];
  const takenIn = (p, list) => [...list.map((r) => r.c.quad), ...pages.filter((o) => o !== p && p.quad === null).map((o) => o.quad)];
  const more = [];
  const unclear = (c) => {
    const a = dist(c.quad[0], c.quad[1]) + dist(c.quad[2], c.quad[3]), b = dist(c.quad[1], c.quad[2]) + dist(c.quad[3], c.quad[0]);
    return Math.min(...c.sides.map((s) => s.seen)) < 0.6 || Math.max(a, b) / Math.min(a, b) > 1.95;
  };
  for (const p of places) for (const r of result.filter((x) => x.ground === p.ground && unclear(x.c))) {
    const taken = takenIn(p, result.filter((x) => x !== r)), cover = covered(w, h, taken, 6), here = joinedTo(work, p.ground, p.region, cover, covered(w, h, [r.c.quad], 6)), size = Math.abs(area(r.c.quad));
    const two2 = search(work, p.region, p.rim, p.size, p.tilt, trace && ((stage, quads, note) => trace(`inside ${stage}`, quads, note)), { ground: p.ground, area: here.map((v, k) => v && p.region[k] && !cover[k] ? 1 : 0), taken, not: r.c.quad }).found;
    const better = two2.length === 1 && two2[0].score > r.c.score + 0.1 && overlap(two2[0].quad, r.c.quad) > 0.93 * size;
    if (!better && (two2.length < 2 || two2.some((c) => c.score < Math.min(0.8, r.c.score + 0.2) || c.score < r.c.score - 0.05 || unclear(c) && c.score < r.c.score + 0.2))) continue;
    if (!leftOver(work, p.ground, here, covered(w, h, two2.map((c) => c.quad), 6), p.size).length && two2.reduce((s, c) => s + Math.abs(area(c.quad)), 0) > 0.6 * size) result.splice(result.indexOf(r), 1, ...two2.map((c) => ({ ...r, c })));
  }
  for (const p of places) {
    const taken = takenIn(p, [...result, ...more]), cover = covered(w, h, taken, 6);
    if (!leftOver(work, p.ground, p.region, cover, p.size).length) continue;
    const second = search(work, p.region, p.rim, p.size, p.tilt, trace && ((stage, quads, note) => trace(`second ${stage}`, quads, note)), { ground: p.ground, area: p.region.map((v, k) => cover[k] ? 0 : v), taken });
    for (const c of second.found) more.push({ c, page: false, ground: p.ground });
  }
  const finder = first.ground ? new Finder(work, first.ground, whole.region) : null;
  if (first.ground && !opened && result.length < 4) {
    const like = first.ground.like;
    let rim = 0, calm = 0;
    for (let k = 0; k < w * h; k += 7) if (whole.rim[k]) {
      rim++;
      if (like[k]) calm++;
    }
    const plain = (list) => {
      let rest = 0, n = 0;
      for (let k = 0; k < w * h; k += 7) if (!list.some((q) => inside(q.c.quad, k % w, Math.floor(k / w)))) {
        rest++;
        if (like[k]) n++;
      }
      return n / Math.max(1, rest);
    };
    const share = plain(result), weak = (c) => c.score < 0.9 || share < 0.7 || c.quad.filter((p, i) => finder.onEdge(p, c.quad[(i + 1) % 4])).length >= 3;
    if (Math.min(w, h) > 60 && (share < 0.955 || calm < 0.55 * rim) && result.every((r) => weak(r.c))) {
      const all = [...result, ...more], clear = more.length > 0 && calm >= 0.55 * rim && more.every((r) => r.c.score > (all.length > 1 ? 0.7 : 0.85)) && plain(all) >= (all.length > 1 ? 0.97 : 0.955);
      if (!clear) return { found: [{ quad: [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]], score: 0.5, doubts: ["whole"] }], missed: [], left: () => [] };
    }
  }
  result.push(...more);
  const toScan = (q) => q.map(([x, y]) => [Math.min(img.width, Math.max(0, x * img.width / w)), Math.min(img.height, Math.max(0, y * img.height / h))]);
  const left = (cut) => {
    const small2 = cut.map((q) => q.map(([x, y]) => [x * w / img.width, y * h / img.height]));
    return places.flatMap((p) => leftOver(work, p.ground, p.region, covered(w, h, [...small2, ...p.quad ? [] : pages.map((o) => o.quad)], 6), p.size)).map((q) => upright(toScan(q)));
  };
  const found = result.map(({ c, page, ground }) => {
    const full = c.quad.map(([x, y]) => [x * img.width / w, y * img.height / h]);
    const quad = upright(sharpen(img, full, small.scale, ground, work, (a2, b2) => {
      const s = [[a2[0] * w / img.width, a2[1] * h / img.height], [b2[0] * w / img.width, b2[1] * h / img.height]];
      return finder ? finder.onEdge(...s) : false;
    }));
    for (const p of quad) {
      p[0] = Math.min(img.width, Math.max(0, p[0]));
      p[1] = Math.min(img.height, Math.max(0, p[1]));
    }
    const doubts = [], a = (dist(quad[0], quad[1]) + dist(quad[2], quad[3])) / 2, b = (dist(quad[1], quad[2]) + dist(quad[3], quad[0])) / 2;
    if (Math.min(...c.sides.map((s) => s.seen)) < 0.6) doubts.push("faint-side");
    if (Math.max(a, b) / Math.min(a, b) > 1.95) doubts.push(Math.max(a, b) / Math.min(a, b) < 3.4 ? "maybe-two" : "odd-shape");
    if (page) doubts.push("page-or-print");
    return { quad, score: c.score, doubts };
  });
  const mid = (f) => [(f.quad[0][0] + f.quad[2][0]) / 2, (f.quad[0][1] + f.quad[2][1]) / 2];
  const high = found.map((f) => dist(f.quad[1], f.quad[2])).sort((a, b) => a - b)[found.length >> 1] ?? 1;
  found.sort((a, b) => mid(a)[1] - mid(b)[1]);
  const rows = [];
  for (const f of found) {
    const r = rows[rows.length - 1];
    if (r && mid(f)[1] - mid(r[0])[1] < high * 0.5) r.push(f);
    else rows.push([f]);
  }
  return { found: rows.flatMap((r) => r.sort((a, b) => mid(a)[0] - mid(b)[0])), missed: left(found.map((f) => f.quad)), left };
}

// src/core/meta.ts
var latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
var text = (b) => String.fromCharCode(...b);
function join(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
var view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
var two = (n) => String(n).padStart(2, "0");
function parseDate(s) {
  const m = /^\s*(\d{4})(?:[-./](\d{1,2})(?:[-./](\d{1,2}))?)?\s*$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]), month = m[2] ? Number(m[2]) : void 0, day = m[3] ? Number(m[3]) : void 0;
  if (year < 1826 || year > 2100) return null;
  if (month !== void 0 && (month < 1 || month > 12)) return null;
  if (day !== void 0 && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return null;
  return { year, month, day };
}
var exifDate = (d) => `${d.year}:${two(d.month ?? 1)}:${two(d.day ?? 1)} 00:00:00`;
var xmpDate = (d) => [String(d.year), d.month && two(d.month), d.month && d.day && two(d.day)].filter(Boolean).join("-");
var profileSpace = (icc) => icc.length > 132 && text(icc.subarray(36, 40)) === "acsp" ? text(icc.subarray(16, 20)) : "";
function readExif(b) {
  const out = {};
  try {
    const v = view(b), le = b[0] === 73, u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
    let x = 0, y = 0, unit = 2, sub = 0, made = "", taken = "", digitised = "";
    const str = (o, n) => text(b.subarray(o, o + n)).replace(/\0.*$/s, "").trim();
    const walk = (at) => {
      const n = u16(at);
      for (let i = 0; i < n; i++) {
        const e = at + 2 + i * 12, tag = u16(e), count = u32(e + 4), val = e + 8;
        if (tag === 274) out.orientation = u16(val);
        else if (tag === 282) x = u32(u32(val)) / u32(u32(val) + 4);
        else if (tag === 283) y = u32(u32(val)) / u32(u32(val) + 4);
        else if (tag === 296) unit = u16(val);
        else if (tag === 306) made = str(u32(val), count);
        else if (tag === 34665) sub = u32(val);
        else if (tag === 36867) taken = str(u32(val), count);
        else if (tag === 36868) digitised = str(u32(val), count);
      }
    };
    walk(u32(4));
    if (sub) walk(sub);
    const dpi = unit === 3 ? x * 2.54 : x;
    if (unit !== 1 && Number.isFinite(dpi) && dpi > 0 && Math.abs(x - y) < 0.02 * x && Math.abs(dpi - 72) > 0.5) out.dpi = dpi;
    const when = [digitised, taken, made].find((s) => /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(s) && !s.startsWith("0000"));
    if (when) out.scanned = when;
  } catch {
  }
  return out;
}
function writeExif(p) {
  const ascii = (s) => latin(`${s}\0`), dpi = p.dpi ?? 72;
  const ratio = (n) => {
    const b2 = new Uint8Array(8), whole = Math.abs(n - Math.round(n)) < 1e-4;
    view(b2).setUint32(0, whole ? Math.round(n) : Math.round(n * 1e3));
    view(b2).setUint32(4, whole ? 1 : 1e3);
    return b2;
  };
  const sub = [[36864, 7, 4, latin("0232")]];
  if (p.date) sub.push([36867, 2, 20, ascii(exifDate(p.date))]);
  if (p.scanned) sub.push([36868, 2, 20, ascii(p.scanned)]);
  sub.push([40961, 3, 1, p.srgb ? 1 : 65535]);
  const main = [[274, 3, 1, 1], [282, 5, 1, ratio(dpi)], [283, 5, 1, ratio(dpi)], [296, 3, 1, 2], [305, 2, 8, ascii("unalbum")], [34665, 4, 1, 0]];
  const size = (list) => 2 + list.length * 12 + 4;
  const at0 = 8, at1 = at0 + size(main);
  let heap = at1 + size(sub);
  const chunks2 = [];
  const table2 = (list) => {
    const b2 = new Uint8Array(size(list)), v = view(b2);
    v.setUint16(0, list.length);
    list.forEach(([tag, type, count, value], i) => {
      const o = 2 + i * 12;
      v.setUint16(o, tag);
      v.setUint16(o + 2, type);
      v.setUint32(o + 4, count);
      if (typeof value === "number") type === 3 ? v.setUint16(o + 8, value) : v.setUint32(o + 8, value);
      else if (value.length <= 4) b2.set(value, o + 8);
      else {
        v.setUint32(o + 8, heap);
        const even = value.length % 2 ? join([value, new Uint8Array(1)]) : value;
        chunks2.push(even);
        heap += even.length;
      }
    });
    return b2;
  };
  main[main.length - 1][3] = at1;
  const a = table2(main), b = table2(sub);
  return join([latin("MM\0*"), Uint8Array.of(0, 0, 0, 8), a, b, ...chunks2]);
}
var esc = (s) => s.replace(/[\u0000-\u001f]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function writeXmp(p) {
  if (!p.date && !p.album) return "";
  const date = p.date ? `<photoshop:DateCreated>${xmpDate(p.date)}</photoshop:DateCreated>` : "";
  const album = p.album ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${esc(p.album)}</rdf:li></rdf:Alt></dc:description>` : "";
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">${date}${album}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`;
}

// src/core/jpeg.ts
var isJpeg = (b) => b[0] === 255 && b[1] === 216;
function readJpegInfo(b) {
  const out = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, parts: 3 };
  const v = view(b), icc = [];
  let jfif = null, exif = {};
  for (let p = 2; p + 4 <= b.length; ) {
    if (b[p] !== 255) break;
    const m = b[p + 1];
    if (m === 255) {
      p++;
      continue;
    }
    if (m === 218 || m === 217) break;
    const len = v.getUint16(p + 2), d = b.subarray(p + 4, p + 2 + len);
    if (m === 224 && text(d.subarray(0, 5)) === "JFIF\0" && d.length >= 12) {
      const x = d[8] << 8 | d[9], y = d[10] << 8 | d[11];
      if (d[7] && x === y && x > 1) jfif = d[7] === 2 ? x * 2.54 : x;
    } else if (m === 225 && text(d.subarray(0, 6)) === "Exif\0\0") exif = readExif(d.subarray(6));
    else if (m === 226 && text(d.subarray(0, 12)) === "ICC_PROFILE\0") icc[d[12]] = d.subarray(14);
    else if (m >= 192 && m <= 207 && m !== 196 && m !== 200 && m !== 204) {
      out.height = d[1] << 8 | d[2];
      out.width = d[3] << 8 | d[4];
      out.parts = d[5];
    }
    p += 2 + len;
  }
  const parts = icc.filter(Boolean);
  if (parts.length) out.icc = join(parts);
  out.scanned = exif.scanned ?? null;
  out.orientation = exif.orientation ?? 1;
  out.dpi = exif.dpi ?? (jfif !== null && Math.abs(jfif - 72) > 0.5 ? jfif : null);
  return out;
}
var ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
var LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
var CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)];
var DC0 = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
var DC1 = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
var hex = (s) => s.match(/../g).map((h) => parseInt(h, 16));
var AC0 = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], hex("01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa")];
var AC1 = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], hex("0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa".replace(/ /g, ""))];
function codes([counts, values]) {
  const t = new Int32Array(256);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let i = 0; i < counts[l - 1]; i++) t[values[k++]] = code++ << 5 | l;
    code <<= 1;
  }
  return t;
}
var segment = (marker, ...parts) => {
  const d = join(parts);
  return join([Uint8Array.of(255, marker, d.length + 2 >> 8, d.length + 2 & 255), d]);
};
function writeJpeg(img, quality, info, onRow) {
  const { width: w, height: h, channels: ch, data } = img;
  if (w > 65535 || h > 65535) throw new Error("A JPEG cannot be larger than 65535 pixels on a side.");
  const s = quality < 50 ? 5e3 / quality : 200 - quality * 2, scale = (t) => t.map((v) => Math.min(255, Math.max(1, Math.floor((v * s + 50) / 100))));
  const ql = scale(LUMA), qc = scale(CHROMA);
  const aan = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];
  const div = (q) => Float32Array.from(q, (v, i) => 1 / (v * aan[i >> 3] * aan[i & 7] * 8));
  const dl = div(ql), dc = div(qc), hdl = codes(DC0), hdc = codes(DC1), hal = codes(AC0), hac = codes(AC1);
  const dpi = info.dpi ? Math.round(info.dpi) : 0;
  const head = [Uint8Array.of(255, 216), segment(224, latin("JFIF\0"), Uint8Array.of(1, 1, dpi ? 1 : 0, dpi ? dpi >> 8 : 0, dpi ? dpi & 255 : 1, dpi ? dpi >> 8 : 0, dpi ? dpi & 255 : 1, 0, 0))];
  head.push(segment(225, latin("Exif\0\0"), writeExif(info)));
  const xmp = writeXmp(info);
  if (xmp) head.push(segment(225, latin("http://ns.adobe.com/xap/1.0/\0"), new TextEncoder().encode(xmp)));
  if (info.icc) {
    const n2 = Math.ceil(info.icc.length / 65519);
    for (let i = 0; i < n2; i++) head.push(segment(226, latin("ICC_PROFILE\0"), Uint8Array.of(i + 1, n2), info.icc.subarray(i * 65519, (i + 1) * 65519)));
  }
  head.push(segment(219, Uint8Array.of(0), Uint8Array.from(ZIG, (z2) => ql[z2]), Uint8Array.of(1), Uint8Array.from(ZIG, (z2) => qc[z2])));
  head.push(segment(192, Uint8Array.of(8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 17, 0, 2, 17, 1, 3, 17, 1)));
  const huff = (id, t) => Uint8Array.of(id, ...t[0], ...t[1]);
  head.push(segment(196, huff(0, DC0), huff(16, AC0), huff(1, DC1), huff(17, AC1)));
  head.push(segment(218, Uint8Array.of(3, 1, 0, 2, 17, 3, 17, 0, 63, 0)));
  let out = new Uint8Array(Math.max(4096, w * h >> 1)), n = 0, acc = 0, bits = 0;
  const put = (code, len) => {
    acc = acc << len | code;
    bits += len;
    while (bits >= 8) {
      const b = acc >>> bits - 8 & 255;
      out[n++] = b;
      if (b === 255) out[n++] = 0;
      bits -= 8;
    }
    acc &= (1 << bits) - 1;
  };
  const f = new Float32Array(64), z = new Int32Array(64);
  const line = (o, k) => {
    const a0 = f[o] + f[o + 7 * k], a7 = f[o] - f[o + 7 * k], a1 = f[o + k] + f[o + 6 * k], a6 = f[o + k] - f[o + 6 * k], a2 = f[o + 2 * k] + f[o + 5 * k], a5 = f[o + 2 * k] - f[o + 5 * k], a3 = f[o + 3 * k] + f[o + 4 * k], a4 = f[o + 3 * k] - f[o + 4 * k];
    const b0 = a0 + a3, b3 = a0 - a3, b1 = a1 + a2, b2 = a1 - a2;
    f[o] = b0 + b1;
    f[o + 4 * k] = b0 - b1;
    const z1 = (b2 + b3) * 0.707106781;
    f[o + 2 * k] = b3 + z1;
    f[o + 6 * k] = b3 - z1;
    const c0 = a4 + a5, c1 = a5 + a6, c2 = a6 + a7, z5 = (c0 - c2) * 0.382683433, z2 = 0.5411961 * c0 + z5, z4 = 1.306562965 * c2 + z5, z3 = c1 * 0.707106781;
    const z11 = a7 + z3, z13 = a7 - z3;
    f[o + 5 * k] = z13 + z2;
    f[o + 3 * k] = z13 - z2;
    f[o + k] = z11 + z4;
    f[o + 7 * k] = z11 - z4;
  };
  const block = (d, prev, dcT, acT) => {
    for (let i = 0; i < 64; i += 8) line(i, 1);
    for (let i = 0; i < 8; i++) line(i, 8);
    for (let i = 0; i < 64; i++) {
      const p = ZIG[i];
      z[i] = Math.round(f[p] * d[p]);
    }
    const diff = z[0] - prev;
    let size = 32 - Math.clz32(Math.abs(diff)), c = dcT[size];
    put(c >> 5, c & 31);
    if (size) put(diff < 0 ? diff + (1 << size) - 1 : diff, size);
    let last = 63;
    while (last > 0 && !z[last]) last--;
    for (let i = 1, run2 = 0; i <= last; i++) {
      const v = z[i];
      if (!v) {
        run2++;
        continue;
      }
      while (run2 > 15) {
        c = acT[240];
        put(c >> 5, c & 31);
        run2 -= 16;
      }
      size = 32 - Math.clz32(Math.abs(v));
      c = acT[run2 << 4 | size];
      put(c >> 5, c & 31);
      put(v < 0 ? v + (1 << size) - 1 : v, size);
      run2 = 0;
    }
    if (last < 63) put(acT[0] >> 5, acT[0] & 31);
    return z[0];
  };
  const Y = new Float32Array(64), U = new Float32Array(64), V = new Float32Array(64);
  let py = 0, pu = 0, pv = 0;
  for (let by = 0; by < h; by += 8) {
    for (let bx = 0; bx < w; bx += 8) {
      if (n + 4096 > out.length) {
        const more = new Uint8Array(out.length * 2);
        more.set(out);
        out = more;
      }
      for (let j = 0, k = 0; j < 8; j++) {
        const y = Math.min(h - 1, by + j) * w;
        for (let i = 0; i < 8; i++, k++) {
          const p = (y + Math.min(w - 1, bx + i)) * ch, r = data[p], g = data[p + 1], b = data[p + 2];
          Y[k] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          U[k] = -0.168735892 * r - 0.331264108 * g + 0.5 * b;
          V[k] = 0.5 * r - 0.418687589 * g - 0.081312411 * b;
        }
      }
      f.set(Y);
      py = block(dl, py, hdl, hal);
      f.set(U);
      pu = block(dc, pu, hdc, hac);
      f.set(V);
      pv = block(dc, pv, hdc, hac);
    }
    if (onRow && by % 64 === 0) onRow(by / h);
  }
  if (bits) put((1 << 8 - bits) - 1, 8 - bits);
  return join([...head, out.subarray(0, n), Uint8Array.of(255, 217)]);
}

// src/core/names.ts
var safe = (s) => s.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80).trim();
function photoName(date, album, scan, number, total, ext) {
  const given = [date ? xmpDate(date) : "", safe(album)].filter(Boolean).join(" "), base = given || safe(scan.replace(/\.[a-z0-9]{2,5}$/i, "")) || "photo";
  const ok = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `${base} photo` : base;
  return `${ok} ${total > 99 ? String(number).padStart(3, "0") : two(number)}.${ext}`;
}

// src/core/flate.ts
async function through(parts, stream) {
  const w = stream.writable.getWriter(), chunks2 = [];
  const feed = (async () => {
    for (const p of parts) await w.write(p);
    await w.close();
  })();
  feed.catch(() => {
  });
  const r = stream.readable.getReader();
  let n = 0;
  for (; ; ) {
    const { done, value } = await r.read();
    if (done) break;
    chunks2.push(value);
    n += value.length;
  }
  await feed;
  const out = new Uint8Array(n);
  n = 0;
  for (const c of chunks2) {
    out.set(c, n);
    n += c.length;
  }
  return out;
}
var deflate = (...parts) => through(parts, new CompressionStream("deflate"));
var inflate = (...parts) => through(parts, new DecompressionStream("deflate"));
var table = null;
function crc32(b, start = 0) {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c2 = i;
      for (let k = 0; k < 8; k++) c2 = c2 & 1 ? 3988292384 ^ c2 >>> 1 : c2 >>> 1;
      table[i] = c2;
    }
  }
  let c = ~start;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ c >>> 8;
  return ~c >>> 0;
}

// src/core/png.ts
var SIGN = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
var isPng = (b) => SIGN.every((v, i) => b[i] === v);
function* chunks(b) {
  const v = view(b);
  for (let p = 8; p + 12 <= b.length; ) {
    const n = v.getUint32(p), type = text(b.subarray(p + 4, p + 8));
    yield [type, b.subarray(p + 8, Math.min(b.length, p + 8 + n))];
    if (type === "IEND") return;
    p += 12 + n;
  }
}
async function readPngInfo(b) {
  const out = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, depth: 8 };
  for (const [type, d] of chunks(b)) {
    if (type === "IHDR") {
      out.width = view(d).getUint32(0);
      out.height = view(d).getUint32(4);
      out.depth = d[8];
    } else if (type === "pHYs" && d[8] === 1 && view(d).getUint32(0) === view(d).getUint32(4)) out.dpi = view(d).getUint32(0) * 0.0254;
    else if (type === "iCCP") {
      const z = d.indexOf(0);
      try {
        out.icc = await inflate(d.subarray(z + 2));
      } catch {
      }
    } else if (type === "eXIf") {
      const e = readExif(d);
      out.scanned = e.scanned ?? null;
      out.dpi ??= e.dpi ?? null;
    } else if (type === "IDAT") break;
  }
  return out;
}
async function readPng(b) {
  let w = 0, h = 0, depth = 8, kind = 2, lace = 0, pal = null, clear = null;
  const idat = [];
  for (const [type, d] of chunks(b)) {
    if (type === "IHDR") {
      w = view(d).getUint32(0);
      h = view(d).getUint32(4);
      [depth, kind, , , lace] = d.subarray(8);
    } else if (type === "PLTE") pal = d;
    else if (type === "tRNS") clear = d;
    else if (type === "IDAT") idat.push(d);
  }
  const per = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  if (!w || !h || !per || kind === 3 && !pal) throw new Error("This PNG file is damaged.");
  const raw = await inflate(...idat), out = new Uint8Array(w * h * 3).fill(255), bpp = Math.max(1, per * depth >> 3), max = (1 << Math.min(depth, 8)) - 1;
  let at = 0;
  const pass = (x0, y0, dx, dy) => {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy), stride = Math.ceil(pw * per * depth / 8);
    if (pw <= 0 || ph <= 0) return;
    let up = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const f = raw[at++], row = raw.subarray(at, at + stride);
      at += stride;
      if (row.length < stride) return;
      if (f === 1) for (let i = bpp; i < stride; i++) row[i] += row[i - bpp];
      else if (f === 2) for (let i = 0; i < stride; i++) row[i] += up[i];
      else if (f === 3) for (let i = 0; i < stride; i++) row[i] += (i >= bpp ? row[i - bpp] : 0) + up[i] >> 1;
      else if (f === 4) for (let i = 0; i < stride; i++) {
        const l = i >= bpp ? row[i - bpp] : 0, u = up[i], c = i >= bpp ? up[i - bpp] : 0, p = l + u - c, a1 = Math.abs(p - l), a2 = Math.abs(p - u), a3 = Math.abs(p - c);
        row[i] += a1 <= a2 && a1 <= a3 ? l : a2 <= a3 ? u : c;
      }
      up = row;
      const get = (i) => depth === 8 ? row[i] : depth === 16 ? row[i * 2] : row[i * depth >> 3] >> 8 - depth - (i * depth & 7) & max;
      const wide = (i) => depth === 16 ? row[i * 2] << 8 | row[i * 2 + 1] : get(i);
      for (let x = 0, o = ((y0 + y * dy) * w + x0) * 3; x < pw; x++, o += dx * 3) {
        let r, g, bl, a = 255;
        const i = x * per;
        if (kind === 3) {
          const k = get(i);
          r = pal[k * 3];
          g = pal[k * 3 + 1];
          bl = pal[k * 3 + 2];
          if (clear && k < clear.length) a = clear[k];
        } else if (per < 3) {
          r = g = bl = depth < 8 ? get(i) * 255 / max : get(i);
          if (per === 2) a = get(i + 1);
          else if (clear && wide(i) === (clear[0] << 8 | clear[1])) a = 0;
        } else {
          r = get(i);
          g = get(i + 1);
          bl = get(i + 2);
          if (per === 4) a = get(i + 3);
          else if (clear && [0, 1, 2].every((c) => wide(i + c) === (clear[c * 2] << 8 | clear[c * 2 + 1]))) a = 0;
        }
        const e = 255 - a;
        out[o] = (r * a + 255 * e) / 255;
        out[o + 1] = (g * a + 255 * e) / 255;
        out[o + 2] = (bl * a + 255 * e) / 255;
      }
    }
  };
  if (lace) for (const p of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(p[0], p[1], p[2], p[3]);
  else pass(0, 0, 1, 1);
  return { width: w, height: h, channels: 3, data: out };
}
async function writePng(img, info, onRow) {
  const { width: w, height: h, channels: ch, data } = img, stride = w * 3, raw = new Uint8Array((stride + 1) * h);
  const row = new Uint8Array(stride), prev = new Uint8Array(stride), tries = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)];
  for (let y = 0; y < h; y++) {
    for (let x = 0, p = y * w * ch, o = 0; x < w; x++, p += ch, o += 3) {
      row[o] = data[p];
      row[o + 1] = data[p + 1];
      row[o + 2] = data[p + 2];
    }
    const [s, u, q] = tries;
    let cs = 0, cu = 0, cq = 0;
    for (let i = 0; i < stride; i++) {
      const v = row[i], l = i > 2 ? row[i - 3] : 0, t = prev[i], c = i > 2 ? prev[i - 3] : 0;
      const p = l + t - c, a1 = Math.abs(p - l), a2 = Math.abs(p - t), a3 = Math.abs(p - c);
      const ds = s[i] = v - l, du = u[i] = v - t, dq = q[i] = v - (a1 <= a2 && a1 <= a3 ? l : a2 <= a3 ? t : c);
      cs += Math.abs(ds << 24 >> 24);
      cu += Math.abs(du << 24 >> 24);
      cq += Math.abs(dq << 24 >> 24);
    }
    const best = cq <= cs && cq <= cu ? 2 : cs <= cu ? 0 : 1;
    raw[y * (stride + 1)] = [1, 2, 4][best];
    raw.set(tries[best], y * (stride + 1) + 1);
    prev.set(row);
    if (onRow && y % 64 === 63) onRow(0.6 * (y + 1) / h);
  }
  const chunk = (type, d) => {
    const b = new Uint8Array(d.length + 12), v = view(b);
    v.setUint32(0, d.length);
    b.set(latin(type), 4);
    b.set(d, 8);
    v.setUint32(d.length + 8, crc32(b.subarray(4, d.length + 8)));
    return b;
  };
  const head = new Uint8Array(13);
  view(head).setUint32(0, w);
  view(head).setUint32(4, h);
  head.set([8, 2, 0, 0, 0], 8);
  const parts = [SIGN, chunk("IHDR", head)];
  if (info.icc) parts.push(chunk("iCCP", join([latin("profile\0\0"), await deflate(info.icc)])));
  else if (info.srgb) parts.push(chunk("sRGB", Uint8Array.of(0)));
  if (info.dpi) {
    const d = new Uint8Array(9), per = Math.round(info.dpi / 0.0254);
    view(d).setUint32(0, per);
    view(d).setUint32(4, per);
    d[8] = 1;
    parts.push(chunk("pHYs", d));
  }
  parts.push(chunk("eXIf", writeExif(info)));
  const xmp = writeXmp(info);
  if (xmp) parts.push(chunk("iTXt", join([latin("XML:com.adobe.xmp\0\0\0\0\0"), new TextEncoder().encode(xmp)])));
  parts.push(chunk("IDAT", await deflate(raw)), chunk("IEND", new Uint8Array(0)));
  return join(parts);
}

// src/core/tiff.ts
var isTiff = (b) => b[0] === 73 && b[1] === 73 && b[2] === 42 && b[3] === 0 || b[0] === 77 && b[1] === 77 && b[2] === 0 && b[3] === 42;
function packBits(src, size) {
  const out = new Uint8Array(size);
  for (let p = 0, n = 0; p < src.length && n < size; ) {
    const c = src[p++] << 24 >> 24;
    if (c >= 0) {
      out.set(src.subarray(p, p + Math.min(c + 1, size - n)), n);
      p += c + 1;
      n += c + 1;
    } else if (c > -128) {
      out.fill(src[p++], n, n + 1 - c);
      n += 1 - c;
    }
  }
  return out;
}
function lzw(src, size) {
  const out = new Uint8Array(size), from = new Int32Array(4097), len = new Int32Array(4097);
  let n = 0, next = 258, width = 9, acc = 0, bits = 0, old = -1;
  for (let p = 0; n < size; ) {
    while (bits < width) {
      if (p >= src.length) return out;
      acc = (acc << 8 | src[p++]) & 16777215;
      bits += 8;
    }
    const code = acc >> bits - width & (1 << width) - 1;
    bits -= width;
    if (code === 257) break;
    if (code === 256) {
      next = 258;
      width = 9;
      old = -1;
      continue;
    }
    const start = n;
    if (code < 256) out[n++] = code;
    else if (code < next) {
      const f = from[code], l = len[code];
      for (let i = 0; i < l && n < size; i++) out[n++] = out[f + i];
    } else {
      if (old < 0) throw new Error("This TIFF file is damaged.");
      const l = start - old;
      for (let i = 0; i < l && n < size; i++) out[n++] = out[old + i];
      if (n < size) out[n++] = out[start];
    }
    if (old >= 0 && next < 4096) {
      from[next] = old;
      len[next++] = start - old + 1;
    }
    old = start;
    width = next >= 2047 ? 12 : next >= 1023 ? 11 : next >= 511 ? 10 : 9;
  }
  return out;
}
async function readTiff(b, onPart) {
  const v = view(b), le = b[0] === 73, u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
  const tags = /* @__PURE__ */ new Map(), sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  const first = u32(4), n = u16(first);
  for (let i = 0; i < n; i++) {
    const e2 = first + 2 + i * 12, type = u16(e2 + 2), count = u32(e2 + 4);
    tags.set(u16(e2), { type, count, at: (sizes[type] ?? 1) * count <= 4 ? e2 + 8 : u32(e2 + 8) });
  }
  let pages = 1;
  for (let next = u32(first + 2 + n * 12); next && next + 2 < b.length && pages < 1e3; next = u32(next + 2 + u16(next) * 12)) pages++;
  const list = (tag, other = []) => {
    const t = tags.get(tag);
    if (!t) return other;
    return Array.from({ length: t.count }, (_, i) => t.type === 3 ? u16(t.at + i * 2) : t.type === 1 ? b[t.at + i] : u32(t.at + i * 4));
  };
  const one = (tag, other) => list(tag, [other])[0] ?? other;
  const w = one(256, 0), h = one(257, 0), depth = one(258, 1), pack = one(259, 1), kind = one(262, 1), per = one(277, 1), planar = one(284, 1), predict = one(317, 1), format = one(339, 1);
  if (!w || !h) throw new Error("This TIFF file is damaged.");
  if (pack === 6 || pack === 7) throw new Error("This TIFF file has a JPEG inside, which is not supported. Save it as JPEG or PNG and try again.");
  if (![1, 5, 8, 32773, 32946].includes(pack)) throw new Error("This TIFF file is packed in a way that is not supported. Save it as JPEG or PNG and try again.");
  if (kind > 3 || format > 1 || ![1, 4, 8, 16].includes(depth)) throw new Error("This TIFF file has a colour type that is not supported. Save it as JPEG or PNG and try again.");
  if (w * h > 4e8) throw new Error("This picture is too large.");
  const tiled = tags.has(322), pw = tiled ? one(322, w) : w, ph = tiled ? one(323, h) : Math.min(h, one(278, h));
  const at = list(tiled ? 324 : 273), bytes = list(tiled ? 325 : 279), across = Math.ceil(w / pw), down = Math.ceil(h / ph);
  const colours = kind === 3 ? list(320) : [], out = new Uint8Array(w * h * 3), planes = planar === 2 ? per : 1, inOne = planar === 2 ? 1 : per;
  const stride = Math.ceil(pw * inOne * depth / 8), max = (1 << depth) - 1;
  for (let plane = 0; plane < Math.min(planes, kind === 2 ? 3 : 1); plane++) for (let ty = 0; ty < down; ty++) for (let tx = 0; tx < across; tx++) {
    const k = plane * across * down + ty * across + tx, rows = tiled ? ph : Math.min(ph, h - ty * ph), size = stride * rows, src = b.subarray(at[k], at[k] + (bytes[k] ?? size));
    let d = pack === 5 ? lzw(src, size) : pack === 32773 ? packBits(src, size) : pack === 1 ? src : await inflate(src);
    if (d.length < size) {
      const full = new Uint8Array(size);
      full.set(d);
      d = full;
    }
    if (predict === 2) {
      if (pack === 1) d = d.slice();
      const dv = view(d);
      for (let y = 0; y < rows; y++) {
        if (depth === 8) for (let i = y * stride + inOne; i < (y + 1) * stride; i++) d[i] += d[i - inOne];
        else if (depth === 16) for (let i = y * stride + inOne * 2; i < (y + 1) * stride; i += 2) dv.setUint16(i, dv.getUint16(i, le) + dv.getUint16(i - inOne * 2, le), le);
      }
    }
    const hi = depth === 16 && le ? 1 : 0;
    for (let y = 0; y < rows && ty * ph + y < h; y++) for (let x = 0; x < pw && tx * pw + x < w; x++) {
      const o = ((ty * ph + y) * w + tx * pw + x) * 3, s = y * stride;
      const get = (c) => {
        const i = x * inOne + c;
        return depth === 8 ? d[s + i] : depth === 16 ? d[s + i * 2 + hi] : d[s + (i * depth >> 3)] >> 8 - depth - (i * depth & 7) & max;
      };
      if (kind === 2) {
        if (planes > 1) out[o + plane] = get(0);
        else {
          out[o] = get(0);
          out[o + 1] = get(1);
          out[o + 2] = get(2);
        }
      } else if (kind === 3) {
        const c = get(0), m = max + 1;
        out[o] = colours[c] >> 8;
        out[o + 1] = colours[m + c] >> 8;
        out[o + 2] = colours[2 * m + c] >> 8;
      } else {
        let g = depth < 8 ? get(0) * 255 / max : get(0);
        if (kind === 0) g = 255 - g;
        out[o] = out[o + 1] = out[o + 2] = g;
      }
    }
    onPart?.((k + 1) / (planes * across * down));
  }
  const e = readExif(b), profile = tags.get(34675);
  return { image: { width: w, height: h, channels: 3, data: out }, info: { dpi: e.dpi ?? null, scanned: e.scanned ?? null, orientation: e.orientation ?? 1, icc: profile ? b.slice(profile.at, profile.at + profile.count) : null }, pages, depth };
}

// src/core/read-info.ts
function fileKind(b) {
  if (isJpeg(b)) return "jpeg";
  if (isPng(b)) return "png";
  if (isTiff(b)) return "tiff";
  if (text(b.subarray(0, 4)) === "RIFF" && text(b.subarray(8, 12)) === "WEBP") return "webp";
  return "other";
}
function readWebpInfo(b) {
  const out = { dpi: null, icc: null, scanned: null, orientation: 1 }, v = view(b);
  for (let p = 12; p + 8 <= b.length; ) {
    const type = text(b.subarray(p, p + 4)), n = v.getUint32(p + 4, true), d = b.subarray(p + 8, p + 8 + n);
    if (type === "ICCP") out.icc = d.slice();
    if (type === "EXIF") Object.assign(out, readExif(text(d.subarray(0, 4)) === "Exif" ? d.subarray(6) : d));
    p += 8 + n + n % 2;
  }
  return out;
}
async function readInfo(b) {
  const kind = fileKind(b), none = { dpi: null, icc: null, scanned: null, orientation: 1, width: 0, height: 0, depth: 8, parts: 3 };
  if (kind === "jpeg") return { ...none, ...readJpegInfo(b), kind };
  if (kind === "png") return { ...none, ...await readPngInfo(b), kind };
  if (kind === "webp") return { ...none, ...readWebpInfo(b), kind };
  return { ...none, kind };
}

// src/core/repair.ts
var clamp = (v, a, b) => Math.min(b, Math.max(a, v));
var ramp = (v, a, b) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function paperBorder(img) {
  const { width: w, height: h, channels: ch, data } = img, most = Math.floor(Math.min(w, h) * 0.12);
  const ring = (d2) => {
    const list = [];
    const step = Math.max(1, Math.floor((w + h) / 300));
    const add = (x, y) => {
      const p = (y * w + x) * ch;
      list.push([data[p], data[p + 1], data[p + 2]]);
    };
    for (let x = d2; x < w - d2; x += step) {
      add(x, d2);
      add(x, h - 1 - d2);
    }
    for (let y = d2; y < h - d2; y += step) {
      add(d2, y);
      add(w - 1 - d2, y);
    }
    return list;
  };
  const first = ring(Math.max(1, Math.round(Math.min(w, h) * 0.012)));
  const mid = [0, 1, 2].map((c) => first.map((p) => p[c]).sort((a, b) => a - b)[first.length >> 1]);
  if ((mid[0] + mid[1] + mid[2]) / 3 < 165) return 0;
  const like = (d2) => {
    const r = ring(d2);
    return r.filter((p) => Math.abs(p[0] - mid[0]) < 14 && Math.abs(p[1] - mid[1]) < 14 && Math.abs(p[2] - mid[2]) < 16).length / r.length;
  };
  let d = Math.max(1, Math.round(Math.min(w, h) * 0.012));
  if (like(d) < 0.93) return 0;
  while (d < most && like(d) >= 0.93) d++;
  return d < most ? d + Math.max(1, Math.round(Math.min(w, h) * 6e-3)) : 0;
}
function plan(img) {
  const { width: w, height: h, channels: ch, data } = img;
  const edge = Math.max(paperBorder(img), Math.round(Math.min(w, h) * 0.02));
  const hist = [new Float64Array(256), new Float64Array(256), new Float64Array(256)], light = new Float64Array(256);
  let n = 0, spread2 = 0, cr = 0, cb = 0, crr = 0, cbb = 0, crb = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(w * h / 25e4)));
  for (let y = edge; y < h - edge; y += step) for (let x = edge; x < w - edge; x += step) {
    const p = (y * w + x) * ch, r = data[p], g = data[p + 1], b = data[p + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    hist[0][r]++;
    hist[1][g]++;
    hist[2][b]++;
    light[Math.round(l)]++;
    const u = r - l, v = b - l;
    cr += u;
    cb += v;
    crr += u * u;
    cbb += v * v;
    crb += u * v;
    n++;
  }
  const none = { kind: "tone", low: [0, 0, 0], high: [255, 255, 255], toLow: [0, 0, 0], toHigh: [255, 255, 255], richer: 0, faded: 0 };
  if (n < 64) return none;
  const at = (hs, q) => {
    let s = 0;
    for (let v = 0; v < 256; v++) {
      s += hs[v];
      if (s >= n * q) return v;
    }
    return 255;
  };
  const a = crr / n - (cr / n) ** 2, d = cbb / n - (cb / n) ** 2, c = crb / n - cr / n * (cb / n);
  spread2 = Math.sqrt(Math.max(0, a + d));
  const tinted = spread2 < 6.5 || spread2 < 11 && Math.abs(c) > 0.93 * Math.sqrt(a * d);
  const lo = at(light, 4e-3), hi = at(light, 0.996);
  if (tinted) {
    const faded2 = clamp(ramp(lo, 22, 70) + ramp(228 - hi, 0, 60), 0, 1), toLow2 = lo - (lo - 14) * 0.7 * ramp(lo, 14, 40), toHigh2 = hi + (240 - hi) * 0.45 * ramp(240 - hi, 0, 24);
    return { ...none, low: [lo, lo, lo], high: [hi, hi, hi], toLow: [toLow2, toLow2, toLow2], toHigh: [toHigh2, toHigh2, toHigh2], faded: faded2 };
  }
  const low = hist.map((q) => at(q, 4e-3)), high = hist.map((q) => at(q, 0.996));
  const lifted = ramp(lo, 16, 52), cast = ramp(Math.max(...low) - Math.min(...low), 10, 40) * ramp(Math.max(...low), 26, 60), faded = clamp(Math.max(lifted, cast * 0.9), 0, 1);
  const black = 10, toLow = low.map((v) => v - Math.max(0, v - black) * 0.92 * faded);
  const top = Math.max(...high), aim = top + Math.max(0, 246 - top) * 0.45;
  const toHigh = high.map((v) => v + (aim - v) * 0.8 * faded);
  for (let i = 0; i < 3; i++) {
    const gain = (toHigh[i] - toLow[i]) / Math.max(1, high[i] - low[i]);
    if (gain > 1.6) {
      const over = (toHigh[i] - toLow[i] - 1.6 * (high[i] - low[i])) / 2;
      toHigh[i] -= over;
      toLow[i] += over;
    }
  }
  return { kind: "colour", low, high, toLow, toHigh, richer: 0.16 * faded, faded };
}
function curves(r, strength) {
  return [0, 1, 2].map((c) => {
    const t = new Uint8ClampedArray(256), l = r.low[c], h = Math.max(l + 1, r.high[c]), l2 = l + (r.toLow[c] - l) * strength, h2 = h + (r.toHigh[c] - h) * strength;
    for (let v = 0; v < 256; v++) {
      let o;
      if (v <= l) o = l ? v / l * l2 : l2;
      else if (v >= h) o = h < 255 ? h2 + (v - h) / (255 - h) * (255 - h2) : h2;
      else o = l2 + (h2 - l2) * ((v - l) / (h - l));
      t[v] = o;
    }
    return t;
  });
}
function apply(r, strength, src, out, inCh = 3, outCh = 3) {
  const [cr, cg, cb] = curves(r, strength), s = 1 + r.richer * strength, tone = r.kind === "tone", n = Math.floor(src.length / inCh);
  for (let i = 0, p = 0, o = 0; i < n; i++, p += inCh, o += outCh) {
    let R = src[p], G = src[p + 1], B = src[p + 2];
    if (tone) {
      const l = Math.round(0.3 * R + 0.59 * G + 0.11 * B), d = cr[l] - l;
      R = Math.min(255, Math.max(0, R + d));
      G = Math.min(255, Math.max(0, G + d));
      B = Math.min(255, Math.max(0, B + d));
    } else {
      R = cr[R];
      G = cg[G];
      B = cb[B];
    }
    if (s !== 1) {
      const l = 0.3 * R + 0.59 * G + 0.11 * B;
      R = l + (R - l) * s;
      G = l + (G - l) * s;
      B = l + (B - l) * s;
      R = R < 0 ? 0 : R > 255 ? 255 : R;
      G = G < 0 ? 0 : G > 255 ? 255 : G;
      B = B < 0 ? 0 : B > 255 ? 255 : B;
    }
    out[o] = R;
    out[o + 1] = G;
    out[o + 2] = B;
    if (outCh === 4) out[o + 3] = 255;
  }
}

// src/core/warp.ts
function trimQuad(q, by) {
  const { w, h } = quadSize(q);
  if (by <= 0 || by * 4 > Math.min(w, h)) return q;
  const lines = q.map((a, i) => {
    const b = q[(i + 1) % 4], l = dist(a, b) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    return [[a[0] + nx * by, a[1] + ny * by], [b[0] + nx * by, b[1] + ny * by]];
  });
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(...lines[(i + 3) % 4], ...lines[i]);
    if (!p) return q;
    out.push(p);
  }
  return isConvex(out) && Math.abs(area(out)) > 4 ? out : q;
}
function safeTrim(q) {
  const { w, h } = quadSize(q);
  return Math.max(0.5, Math.min(w, h) * 2e-3);
}
function turnQuad(q, turns) {
  const k = ((4 - turns) % 4 + 4) % 4;
  return [q[k], q[(k + 1) % 4], q[(k + 2) % 4], q[(k + 3) % 4]];
}
function warp(img, quad, turns = 0, maxSide = Infinity, onRow) {
  const q = turnQuad(quad, turns);
  let { w, h } = quadSize(q);
  const shrink2 = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(1, Math.round(w * shrink2));
  h = Math.max(1, Math.round(h * shrink2));
  const m = rectToQuad(w, h, q), out = new Uint8ClampedArray(w * h * 3), { width: W, height: H, data, channels: ch } = img;
  const wx = new Float32Array(4), wy = new Float32Array(4);
  const weigh = (t, o) => {
    const t2 = t * t, t3 = t2 * t;
    o[0] = -0.5 * t3 + t2 - 0.5 * t;
    o[1] = 1.5 * t3 - 2.5 * t2 + 1;
    o[2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
    o[3] = 0.5 * t3 - 0.5 * t2;
  };
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k += 3) {
      const u = x + 0.5, v = y + 0.5, d = m[6] * u + m[7] * v + 1;
      const sx = (m[0] * u + m[1] * v + m[2]) / d - 0.5, sy = (m[3] * u + m[4] * v + m[5]) / d - 0.5;
      const ix = Math.floor(sx), iy = Math.floor(sy);
      weigh(sx - ix, wx);
      weigh(sy - iy, wy);
      let r = 0, g = 0, b = 0;
      if (ix >= 1 && iy >= 1 && ix < W - 2 && iy < H - 2) {
        let p = ((iy - 1) * W + ix - 1) * ch;
        const jump = (W - 4) * ch;
        for (let j = 0; j < 4; j++, p += jump) {
          const f = wy[j];
          for (let i = 0; i < 4; i++, p += ch) {
            const e = f * wx[i];
            r += e * data[p];
            g += e * data[p + 1];
            b += e * data[p + 2];
          }
        }
      } else {
        for (let j = 0; j < 4; j++) {
          const yy = Math.min(H - 1, Math.max(0, iy - 1 + j));
          for (let i = 0; i < 4; i++) {
            const p = (yy * W + Math.min(W - 1, Math.max(0, ix - 1 + i))) * ch, e = wy[j] * wx[i];
            r += e * data[p];
            g += e * data[p + 1];
            b += e * data[p + 2];
          }
        }
      }
      out[k] = r;
      out[k + 1] = g;
      out[k + 2] = b;
    }
    if (onRow && y % 64 === 63) onRow((y + 1) / h);
  }
  return { width: w, height: h, channels: 3, data: out };
}
function reduce(img, maxSide) {
  const { width: W, height: H, channels: ch, data } = img, s = Math.max(1, Math.max(W, H) / maxSide), w = Math.max(1, Math.round(W / s)), h = Math.max(1, Math.round(H / s));
  const out = new Uint8ClampedArray(w * h * 3), sum = new Float64Array(w * 3), left = new Int32Array(w + 1);
  for (let x = 0; x <= w; x++) left[x] = Math.floor(x * W / w);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h));
    sum.fill(0);
    for (let j = y0; j < y1; j++) for (let x = 0, o = 0; x < w; x++, o += 3) {
      const e = Math.max(left[x] + 1, left[x + 1]);
      for (let p = (j * W + left[x]) * ch, q = (j * W + e) * ch; p < q; p += ch) {
        sum[o] += data[p];
        sum[o + 1] += data[p + 1];
        sum[o + 2] += data[p + 2];
      }
    }
    for (let x = 0, o = 0, k = y * w * 3; x < w; x++) {
      const n = (y1 - y0) * (Math.max(left[x] + 1, left[x + 1]) - left[x]);
      for (let c = 0; c < 3; c++) out[k++] = sum[o++] / n;
    }
  }
  return { width: w, height: h, channels: 3, data: out };
}
function orient(img, o) {
  if (o < 2 || o > 8) return img;
  const { width: W, height: H, channels: ch, data } = img, side = o > 4, w = side ? H : W, h = side ? W : H, out = new Uint8ClampedArray(w * h * 3);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 3) {
    const sx = o === 2 || o === 3 ? W - 1 - x : o === 5 || o === 6 ? y : o === 7 || o === 8 ? W - 1 - y : x;
    const sy = o === 3 || o === 4 ? H - 1 - y : o === 5 || o === 8 ? x : o === 6 || o === 7 ? H - 1 - x : y;
    const p = (sy * W + sx) * ch;
    out[k] = data[p];
    out[k + 1] = data[p + 1];
    out[k + 2] = data[p + 2];
  }
  return { width: w, height: h, channels: 3, data: out };
}

// src/cli/cli.ts
var HELP = `unalbum - cuts a scan of several prints into separate, straight photos

  unalbum                               open the web page (nothing leaves this computer)
  unalbum scans/ --out photos/          cut every scan in a folder
  unalbum page1.jpg page2.tif           cut single scans, into ./photos

  --out <folder>     where the photos go (default: photos)
  --png              save PNG instead of JPEG
  --year <date>      1974, 1974-08 or 1974-08-15: used in the names and written into the photos
  --album <name>     used in the names and written into the photos
  --refresh [0-100]  bring faded colours back a little (60 when no number is given)
  --list             only say what is found, save nothing
  --help, --version

Reads JPEG, PNG and TIFF. Existing files are never replaced.
Photos it is not sure about are marked "please check": correct those in the web page.
When a larger area was neither background nor cut out, it says so.`;
var WHY = { "faint-side": "one side was hard to see", "maybe-two": "may be two photos in one", "odd-shape": "unusual shape", "page-or-print": "may be a part of the page", whole: "no background found, kept whole" };
var fail = (text2) => {
  console.error(text2);
  process.exit(2);
};
var argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i] === "--refresh" && !/^\d+$/.test(argv[i + 1] ?? "")) argv[i] = "--refresh=60";
var parsed;
try {
  parsed = parseArgs({ args: argv, allowPositionals: true, options: { out: { type: "string", default: "photos" }, png: { type: "boolean" }, year: { type: "string" }, album: { type: "string", default: "" }, refresh: { type: "string" }, list: { type: "boolean" }, help: { type: "boolean", short: "h" }, version: { type: "boolean" } } });
} catch (e) {
  fail(`${e.message}
Try: unalbum --help`);
}
var { values: opt, positionals } = parsed;
var home = fileURLToPath(new URL("..", import.meta.url));
if (opt.help) {
  console.log(HELP);
  process.exit(0);
}
if (opt.version) {
  console.log(JSON.parse(readFileSync(join2(home, "package.json"), "utf8")).version);
  process.exit(0);
}
if (!positionals.length) {
  const page = join2(home, "index.html");
  console.log(`Opening ${page}
For the command line version see: unalbum --help`);
  const [cmd, args] = process.platform === "win32" ? ["explorer.exe", [page]] : process.platform === "darwin" ? ["open", [page]] : ["xdg-open", [page]];
  spawn(cmd, args, { detached: true, stdio: "ignore" }).on("error", () => console.log("Open this file in your browser.")).unref();
} else await run();
async function read(path) {
  const bytes = new Uint8Array(readFileSync(path)), notes = [], f = await readInfo(bytes);
  let image, { dpi, icc, scanned, orientation, depth } = f;
  if (f.kind === "jpeg") {
    if (f.parts === 4) throw new Error("CMYK pictures are not supported here. Use the web page.");
    image = { width: f.width, height: f.height, channels: 3, data: (0, import_decoder.default)(bytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 8192, maxResolutionInMP: 600 }).data };
  } else if (f.kind === "png") image = await readPng(bytes);
  else if (f.kind === "tiff") {
    const t = await readTiff(bytes);
    image = t.image;
    ({ dpi, icc, scanned, orientation } = t.info);
    depth = t.depth;
    if (t.pages > 1) notes.push(`only the first of ${t.pages} pages is used`);
  } else throw new Error(f.kind === "webp" ? "WebP is read only by the web page." : "Not a JPEG, PNG or TIFF picture.");
  if (depth > 8) notes.push(`${depth} bits of colour depth become 8`);
  if (icc && profileSpace(icc) !== "RGB ") {
    notes.push("its colour profile is not for RGB and is left out");
    icc = null;
  }
  return { image: orient(image, orientation), info: { dpi, icc, srgb: false, scanned }, notes };
}
function where(img, q) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), third = (v, all, names) => names[Math.min(2, Math.floor(3 * v / all))];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], row = third((y0 + y1) / 2, img.height, ["top", "middle", "bottom"]), col = third((x0 + x1) / 2, img.width, ["left", "centre", "right"]);
  return `${row === "middle" && col === "centre" ? "middle" : `${row} ${col}`}, about ${Math.round(x1 - x0)} x ${Math.round(y1 - y0)} pixels`;
}
async function run() {
  const date = opt.year ? parseDate(opt.year) : null, album = safe(opt.album), strength = opt.refresh === void 0 ? 0 : Math.min(100, Number(opt.refresh)) / 100;
  if (opt.year && !date) fail(`"${opt.year}" is not a date I understand. Use 1974, 1974-08 or 1974-08-15.`);
  if (Number.isNaN(strength)) fail("--refresh takes a number from 0 to 100.");
  const files = positionals.flatMap((p) => {
    if (!existsSync(p)) return fail(`Not found: ${p}`);
    return statSync(p).isDirectory() ? readdirSync(p).filter((f) => /\.(jpe?g|png|tiff?)$/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((f) => join2(p, f)) : [p];
  });
  if (!files.length) fail("No JPEG, PNG or TIFF pictures there.");
  const ext = opt.png ? "png" : "jpg", given = Boolean(date || album), out = resolve(opt.out);
  let total = 0, unsure = 0, bad = 0, lost = 0;
  for (const file of files) {
    let scan;
    try {
      scan = await read(file);
    } catch (e) {
      bad++;
      console.log(`${basename(file)}: not read. ${e.message}`);
      continue;
    }
    const { found, missed } = detect(scan.image);
    console.log(`${basename(file)}: ${found.length} photo${found.length === 1 ? "" : "s"}${scan.info.dpi ? `, ${Math.round(scan.info.dpi)} dpi` : ""}${scan.notes.length ? ` (${scan.notes.join("; ")})` : ""}`);
    for (const [i, { quad, doubts }] of found.entries()) {
      total++;
      if (doubts.length) unsure++;
      const check = doubts.length ? `   please check: ${doubts.map((d) => WHY[d]).join(", ")}` : "";
      if (opt.list) {
        console.log(`  ${i + 1}  corners ${quad.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("  ")}${check}`);
        continue;
      }
      const photo = warp(scan.image, trimQuad(quad, doubts.includes("whole") ? 0 : safeTrim(quad)));
      if (strength) apply(plan(reduce(photo, 900)), strength, photo.data, photo.data);
      const info = { ...scan.info, date, album }, bytes = opt.png ? await writePng(photo, info) : writeJpeg(photo, 95, info);
      let name = photoName(date, album, basename(file), given ? total : i + 1, given ? 99 : found.length, ext);
      mkdirSync(out, { recursive: true });
      for (let k = 2; existsSync(join2(out, name)); k++) name = name.replace(/( \(\d+\))?(\.\w+)$/, ` (${k})$2`);
      writeFileSync(join2(out, name), bytes, { flag: "wx" });
      console.log(`  ${name}  ${photo.width} x ${photo.height}${check}`);
    }
    if (missed.length) {
      lost++;
      console.log(`  Something on this scan was not cut out. Please check: ${missed.map((q) => where(scan.image, q)).join("; ")}`);
    }
  }
  console.log(`
${total} photo${total === 1 ? "" : "s"} from ${files.length - bad} scan${files.length - bad === 1 ? "" : "s"}${opt.list ? "" : ` in ${out}`}${unsure ? `. Please check ${unsure}.` : "."}`);
  if (lost) console.log(`On ${lost} scan${lost === 1 ? "" : "s"} something was not cut out. Open ${lost === 1 ? "it" : "them"} in the web page and add the missing photo there: unalbum`);
  process.exitCode = bad ? 1 : 0;
}
