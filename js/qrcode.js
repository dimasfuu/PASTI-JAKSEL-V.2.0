(function (global) {
  "use strict";

  // ISO/IEC 18004 QR Code Generator (Byte Mode, Error Correction Level M, Versions 1..10)
  // Zero external dependencies; renders crisp SVG with quiet zone for thermal printing & mobile scanning.

  var EXP_TABLE = new Array(256);
  var LOG_TABLE = new Array(256);
  (function initGalois() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP_TABLE[i] = x;
      LOG_TABLE[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      EXP_TABLE[j] = EXP_TABLE[j - 255];
    }
    LOG_TABLE[0] = 0;
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP_TABLE[(LOG_TABLE[a] + LOG_TABLE[b]) % 255];
  }

  function rsGeneratorPoly(deg) {
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = EXP_TABLE[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeECC(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Array(data.length + ecCount).fill(0);
    for (var i = 0; i < data.length; i++) res[i] = data[i];
    for (var j = 0; j < data.length; j++) {
      var coef = res[j];
      if (coef !== 0) {
        for (var k = 0; k < gen.length; k++) {
          res[j + k] ^= gfMul(gen[k], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version 1..10 ECC Level M tables:
  // [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, remainderBits, alignmentCenters]
  var VERSION_TABLE_M = {
    1:  { total: 26,  ec: 10, g1b: 1, g1d: 16, g2b: 0, g2d: 0,  rem: 0, align: [] },
    2:  { total: 44,  ec: 16, g1b: 1, g1d: 28, g2b: 0, g2d: 0,  rem: 7, align: [6, 18] },
    3:  { total: 70,  ec: 26, g1b: 1, g1d: 44, g2b: 0, g2d: 0,  rem: 7, align: [6, 22] },
    4:  { total: 100, ec: 18, g1b: 2, g1d: 32, g2b: 0, g2d: 0,  rem: 7, align: [6, 26] },
    5:  { total: 134, ec: 24, g1b: 2, g1d: 43, g2b: 0, g2d: 0,  rem: 7, align: [6, 30] },
    6:  { total: 172, ec: 16, g1b: 4, g1d: 27, g2b: 0, g2d: 0,  rem: 7, align: [6, 34] },
    7:  { total: 196, ec: 18, g1b: 4, g1d: 31, g2b: 0, g2d: 0,  rem: 0, align: [6, 22, 38] },
    8:  { total: 242, ec: 22, g1b: 2, g1d: 38, g2b: 2, g2d: 39, rem: 0, align: [6, 24, 42] },
    9:  { total: 292, ec: 22, g1b: 3, g1d: 36, g2b: 2, g2d: 37, rem: 0, align: [6, 26, 46] },
    10: { total: 346, ec: 26, g1b: 4, g1d: 43, g2b: 1, g2d: 44, rem: 0, align: [6, 28, 50] }
  };

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    var utf8 = unescape(encodeURIComponent(str));
    var arr = [];
    for (var i = 0; i < utf8.length; i++) arr.push(utf8.charCodeAt(i));
    return arr;
  }

  function pickVersion(byteLen) {
    for (var v = 1; v <= 10; v++) {
      var spec = VERSION_TABLE_M[v];
      var dataCodewords = spec.g1b * spec.g1d + spec.g2b * spec.g2d;
      var ccBits = v <= 9 ? 8 : 16;
      var headerBits = 4 + ccBits;
      var maxBytes = Math.floor((dataCodewords * 8 - headerBits) / 8);
      if (byteLen <= maxBytes) return v;
    }
    throw new Error("Teks terlalu panjang untuk QR Code (maks 213 byte).");
  }

  function buildDataCodewords(bytes, version) {
    var spec = VERSION_TABLE_M[version];
    var totalDataBytes = spec.g1b * spec.g1d + spec.g2b * spec.g2d;
    var ccBits = version <= 9 ? 8 : 16;
    var bits = [];

    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode 0100 = Byte mode
    pushBits(4, 4);
    pushBits(bytes.length, ccBits);
    for (var i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }

    var capacityBits = totalDataBytes * 8;
    var termLen = Math.min(4, capacityBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    var padBytes = [0xec, 0x11];
    var padIdx = 0;
    while (bits.length < capacityBits) {
      pushBits(padBytes[padIdx % 2], 8);
      padIdx++;
    }

    var codewords = [];
    for (var b = 0; b < bits.length; b += 8) {
      var byteVal = 0;
      for (var k = 0; k < 8; k++) {
        byteVal = (byteVal << 1) | bits[b + k];
      }
      codewords.push(byteVal);
    }
    return codewords;
  }

  function interleaveBlocks(dataCodewords, version) {
    var spec = VERSION_TABLE_M[version];
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;

    for (var i = 0; i < spec.g1b; i++) {
      var blk1 = dataCodewords.slice(offset, offset + spec.g1d);
      offset += spec.g1d;
      dataBlocks.push(blk1);
      ecBlocks.push(rsComputeECC(blk1, spec.ec));
    }
    for (var j = 0; j < spec.g2b; j++) {
      var blk2 = dataCodewords.slice(offset, offset + spec.g2d);
      offset += spec.g2d;
      dataBlocks.push(blk2);
      ecBlocks.push(rsComputeECC(blk2, spec.ec));
    }

    var result = [];
    var maxDataLen = Math.max(spec.g1d, spec.g2d);
    for (var c = 0; c < maxDataLen; c++) {
      for (var b = 0; b < dataBlocks.length; b++) {
        if (c < dataBlocks[b].length) result.push(dataBlocks[b][c]);
      }
    }
    for (var e = 0; e < spec.ec; e++) {
      for (var b2 = 0; b2 < ecBlocks.length; b2++) {
        result.push(ecBlocks[b2][e]);
      }
    }

    var allBits = [];
    for (var idx = 0; idx < result.length; idx++) {
      for (var bit = 7; bit >= 0; bit--) {
        allBits.push((result[idx] >>> bit) & 1);
      }
    }
    for (var r = 0; r < spec.rem; r++) allBits.push(0);
    return allBits;
  }

  function createMatrix(size) {
    var m = new Array(size);
    var isFunc = new Array(size);
    for (var r = 0; r < size; r++) {
      m[r] = new Array(size).fill(false);
      isFunc[r] = new Array(size).fill(false);
    }
    return { m: m, isFunc: isFunc, size: size };
  }

  function setFunc(grid, r, c, dark) {
    grid.m[r][c] = Boolean(dark);
    grid.isFunc[r][c] = true;
  }

  function drawFinderPattern(grid, top, left) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = top + dr;
        var c = left + dc;
        if (r < 0 || r >= grid.size || c < 0 || c >= grid.size) continue;
        var inSep = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        var inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        var inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(grid, r, c, !inSep && (inOuter || inInner));
      }
    }
  }

  function drawAlignmentPattern(grid, cr, cc) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        var r = cr + dr;
        var c = cc + dc;
        if (grid.isFunc[r][c]) return;
      }
    }
    for (var dr2 = -2; dr2 <= 2; dr2++) {
      for (var dc2 = -2; dc2 <= 2; dc2++) {
        var dark = Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1;
        setFunc(grid, cr + dr2, cc + dc2, dark);
      }
    }
  }

  function bchFormatBits(maskIdx) {
    // ECC M = 00 -> 5-bit data = (0 << 3) | maskIdx
    var data = maskIdx & 7;
    var rem = data << 10;
    var gen = 0x537;
    for (var i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) {
        rem ^= gen << i;
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersionBits(version) {
    var rem = version << 12;
    var gen = 0x1f25;
    for (var i = 5; i >= 0; i--) {
      if ((rem >>> (i + 12)) & 1) {
        rem ^= gen << i;
      }
    }
    return (version << 12) | rem;
  }

  function placeStaticPatterns(grid, version) {
    var size = grid.size;
    drawFinderPattern(grid, 0, 0);
    drawFinderPattern(grid, 0, size - 7);
    drawFinderPattern(grid, size - 7, 0);

    // Alignment patterns (must be placed before timing patterns for V7+ row/col 6 overlap)
    var centers = VERSION_TABLE_M[version].align;
    for (var a = 0; a < centers.length; a++) {
      for (var b = 0; b < centers.length; b++) {
        drawAlignmentPattern(grid, centers[a], centers[b]);
      }
    }

    // Timing patterns
    for (var i = 8; i < size - 8; i++) {
      var dark = i % 2 === 0;
      if (!grid.isFunc[6][i]) setFunc(grid, 6, i, dark);
      if (!grid.isFunc[i][6]) setFunc(grid, i, 6, dark);
    }

    // Dark module
    setFunc(grid, 4 * version + 9, 8, true);

    // Reserve format info cells
    for (var k = 0; k <= 8; k++) {
      if (k !== 6) {
        setFunc(grid, 8, k, false);
        setFunc(grid, k, 8, false);
      }
    }
    for (var k2 = 0; k2 < 8; k2++) {
      setFunc(grid, 8, size - 1 - k2, false);
    }
    for (var k3 = 0; k3 < 7; k3++) {
      setFunc(grid, size - 1 - k3, 8, false);
    }

    // Version info for >= 7
    if (version >= 7) {
      var vBits = bchVersionBits(version);
      for (var idx = 0; idx < 18; idx++) {
        var bit = Boolean((vBits >>> idx) & 1);
        var row = Math.floor(idx / 3);
        var col = size - 11 + (idx % 3);
        setFunc(grid, row, col, bit);
        setFunc(grid, col, row, bit);
      }
    }
  }

  function placeDataBits(grid, bits) {
    var size = grid.size;
    var bitIdx = 0;
    var upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var step = 0; step < size; step++) {
        var r = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = right - dx;
          if (!grid.isFunc[r][c]) {
            var bit = bitIdx < bits.length ? Boolean(bits[bitIdx]) : false;
            grid.m[r][c] = bit;
            bitIdx++;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(maskIdx, r, c) {
    switch (maskIdx) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function writeFormatBits(grid, maskIdx) {
    var size = grid.size;
    var fmt = bchFormatBits(maskIdx);
    // Top-left copy: MSB (bit 14) at (8,0) -> LSB (bit 0) at (0,8)
    for (var i = 0; i <= 5; i++) {
      grid.m[8][i] = Boolean((fmt >>> (14 - i)) & 1);
    }
    grid.m[8][7] = Boolean((fmt >>> 8) & 1);
    grid.m[8][8] = Boolean((fmt >>> 7) & 1);
    grid.m[7][8] = Boolean((fmt >>> 6) & 1);
    for (var j = 0; j <= 5; j++) {
      grid.m[5 - j][8] = Boolean((fmt >>> (5 - j)) & 1);
    }

    // Second copy: MSB (bit 14..8) at (size-1..size-7, 8), LSB (bit 7..0) at (8, size-8..size-1)
    for (var k = 0; k <= 6; k++) {
      grid.m[size - 1 - k][8] = Boolean((fmt >>> (14 - k)) & 1);
    }
    for (var n = 0; n <= 7; n++) {
      grid.m[8][size - 8 + n] = Boolean((fmt >>> (7 - n)) & 1);
    }
  }

  function cloneAndApplyMask(baseGrid, maskIdx) {
    var size = baseGrid.size;
    var grid = createMatrix(size);
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        grid.isFunc[r][c] = baseGrid.isFunc[r][c];
        if (baseGrid.isFunc[r][c]) {
          grid.m[r][c] = baseGrid.m[r][c];
        } else {
          grid.m[r][c] = maskCondition(maskIdx, r, c) ? !baseGrid.m[r][c] : baseGrid.m[r][c];
        }
      }
    }
    writeFormatBits(grid, maskIdx);
    return grid;
  }

  function penaltyScore(m) {
    var size = m.length;
    var score = 0;

    // Rule 1: adjacent runs >= 5
    for (var r = 0; r < size; r++) {
      var runRow = 1;
      var runCol = 1;
      for (var c = 1; c < size; c++) {
        if (m[r][c] === m[r][c - 1]) {
          runRow++;
        } else {
          if (runRow >= 5) score += 3 + (runRow - 5);
          runRow = 1;
        }
        if (m[c][r] === m[c - 1][r]) {
          runCol++;
        } else {
          if (runCol >= 5) score += 3 + (runCol - 5);
          runCol = 1;
        }
      }
      if (runRow >= 5) score += 3 + (runRow - 5);
      if (runCol >= 5) score += 3 + (runCol - 5);
    }

    // Rule 2: 2x2 blocks
    for (var r2 = 0; r2 < size - 1; r2++) {
      for (var c2 = 0; c2 < size - 1; c2++) {
        var val = m[r2][c2];
        if (m[r2][c2 + 1] === val && m[r2 + 1][c2] === val && m[r2 + 1][c2 + 1] === val) {
          score += 3;
        }
      }
    }

    // Rule 3: finder-like pattern 1:1:3:1:1 with 4 light modules
    function hasFinderPattern(arr) {
      for (var i = 0; i <= arr.length - 11; i++) {
        var p1 = arr[i] && !arr[i + 1] && arr[i + 2] && arr[i + 3] && arr[i + 4] && !arr[i + 5] && arr[i + 6] && !arr[i + 7] && !arr[i + 8] && !arr[i + 9] && !arr[i + 10];
        var p2 = !arr[i] && !arr[i + 1] && !arr[i + 2] && !arr[i + 3] && arr[i + 4] && !arr[i + 5] && arr[i + 6] && arr[i + 7] && arr[i + 8] && !arr[i + 9] && arr[i + 10];
        if (p1 || p2) score += 40;
      }
    }

    for (var row = 0; row < size; row++) {
      hasFinderPattern(m[row]);
      var colArr = new Array(size);
      for (var rr = 0; rr < size; rr++) colArr[rr] = m[rr][row];
      hasFinderPattern(colArr);
    }

    // Rule 4: dark ratio
    var darkCount = 0;
    for (var r4 = 0; r4 < size; r4++) {
      for (var c4 = 0; c4 < size; c4++) {
        if (m[r4][c4]) darkCount++;
      }
    }
    var percent = (darkCount * 100) / (size * size);
    var prev5 = Math.floor(percent / 5) * 5;
    var next5 = prev5 + 5;
    score += Math.min(Math.abs(prev5 - 50), Math.abs(next5 - 50)) * 2;

    return score;
  }

  function encode(text) {
    var bytes = utf8Bytes(String(text || ""));
    var version = pickVersion(bytes.length);
    var size = version * 4 + 17;
    var dataCW = buildDataCodewords(bytes, version);
    var bits = interleaveBlocks(dataCW, version);

    var baseGrid = createMatrix(size);
    placeStaticPatterns(baseGrid, version);
    placeDataBits(baseGrid, bits);

    var bestGrid = null;
    var bestPenalty = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var candidate = cloneAndApplyMask(baseGrid, mask);
      var pen = penaltyScore(candidate.m);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestGrid = candidate;
      }
    }

    return {
      version: version,
      size: size,
      modules: bestGrid.m
    };
  }

  function toSVG(text, options) {
    var opts = options || {};
    var margin = typeof opts.margin === "number" ? opts.margin : 4;
    var pxSize = opts.size || 168;
    var fg = opts.color || "#000000";
    var bg = opts.background || "#FFFFFF";
    var qr = encode(text);
    var total = qr.size + margin * 2;
    var paths = [];

    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          paths.push("M" + (c + margin) + "," + (r + margin) + "h1v1h-1z");
        }
      }
    }

    return [
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + pxSize + '" height="' + pxSize + '" viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" role="img" aria-label="QR Code Antrian">',
      '  <rect width="' + total + '" height="' + total + '" fill="' + bg + '"/>',
      '  <path d="' + paths.join("") + '" fill="' + fg + '"/>',
      "</svg>"
    ].join("");
  }

  global.PastiQR = {
    encode: encode,
    toSVG: toSVG
  };
})(window);
