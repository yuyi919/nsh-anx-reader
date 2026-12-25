import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "buffer";
import { deflateRawSync } from "zlib";
import { filterVisibleBlocks } from "./blockEngine";
import { parseEpub } from "./epubParser";

interface ZipInputFile {
  name: string;
  content: Uint8Array | string;
  compress?: boolean;
}

/**
 * Minimal ZIP builder for deterministic binary EPUB test fixtures (supports STORED and DEFLATE).
 */
function buildZip(files: ZipInputFile[]): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf-8");
    const rawBuf =
      typeof file.content === "string" ? Buffer.from(file.content, "utf-8") : Buffer.from(file.content);
    const useDeflate = file.compress !== false;
    const payload = useDeflate ? deflateRawSync(rawBuf) : rawBuf;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localParts, centralDirBuf, eocd]));
}

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function createFixtureEpub(): Uint8Array {
  return buildZip([
    { name: "mimetype", content: "application/epub+zip", compress: false },
    {
      name: "META-INF/container.xml",
      content: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    },
    {
      name: "OEBPS/content.opf",
      content: `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" xmlns="http://www.idpf.org/2007/opf">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>测试 EPUB 样书</dc:title>
    <dc:creator>林青</dc:creator>
    <dc:language>zh</dc:language>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="cover-img" href="images/cover.png" media-type="image/png" properties="cover-image"/>
    <item id="fig1" href="images/fig1.png" media-type="image/png"/>
    <item id="ch1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`,
    },
    {
      name: "OEBPS/nav.xhtml",
      content: `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <body>
    <nav epub:type="toc">
      <ol>
        <li><a href="text/ch1.xhtml">第一章 启程</a></li>
        <li><a href="text/ch2.xhtml#sec1">第二章 远航</a></li>
      </ol>
    </nav>
  </body>
</html>`,
    },
    { name: "OEBPS/images/cover.png", content: TINY_PNG, compress: false },
    { name: "OEBPS/images/fig1.png", content: TINY_PNG },
    {
      name: "OEBPS/text/ch1.xhtml",
      content: `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Ch1</title></head>
  <body>
    <h1>第一章 启程</h1>
    <p>第一段正文。<br/>第二段通过换行拆分 &amp; 解码。</p>
    <p><img src="../images/fig1.png" alt="航线图"/></p>
    <blockquote>这是一段引用文字。</blockquote>
    <svg viewBox="0 0 200 100"><title>矢量图</title><rect width="200" height="100" fill="#2f6f5e"/></svg>
    <p>结尾段落。</p>
  </body>
</html>`,
    },
    {
      name: "OEBPS/text/ch2.xhtml",
      content: `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <body>
    <h2>第二章 远航</h2>
    <p>第二章正文内容。</p>
  </body>
</html>`,
    },
  ]);
}

test("parseEpub extracts metadata, cover, TOC, newline text blocks, <img> and inline <svg>", () => {
  const bytes = createFixtureEpub();
  const book = parseEpub(bytes, { id: "fixture-book", addedAt: 123456 });

  assert.equal(book.id, "fixture-book");
  assert.equal(book.title, "测试 EPUB 样书");
  assert.equal(book.author, "林青");
  assert.ok(book.coverDataUrl?.startsWith("data:image/png;base64,"));
  assert.equal(book.chapters.length, 2);
  assert.deepEqual(
    book.toc.map((t) => ({ title: t.title, chapterIndex: t.chapterIndex })),
    [
      { title: "第一章 启程", chapterIndex: 0 },
      { title: "第二章 远航", chapterIndex: 1 },
    ],
  );

  const ch1 = book.chapters[0];
  assert.deepEqual(
    ch1.blocks.map((b) => b.kind),
    ["heading", "paragraph", "paragraph", "image", "quote", "image", "paragraph"],
  );

  assert.equal(ch1.blocks[1].kind === "paragraph" ? ch1.blocks[1].text : "", "第一段正文。");
  assert.equal(
    ch1.blocks[2].kind === "paragraph" ? ch1.blocks[2].text : "",
    "第二段通过换行拆分 & 解码。",
  );

  // Verify <img> and <svg> blocks both produce valid data URIs and disappear cleanly when hideImages is enabled.
  const imgBlock = ch1.blocks[3];
  const svgBlock = ch1.blocks[5];
  assert.equal(imgBlock.kind, "image");
  assert.ok(imgBlock.kind === "image" && imgBlock.src.startsWith("data:image/png;base64,"));
  assert.equal(svgBlock.kind, "image");
  assert.ok(svgBlock.kind === "image" && svgBlock.src.startsWith("data:image/svg+xml;base64,"));
  assert.equal(svgBlock.kind === "image" ? svgBlock.aspectRatio : 0, 2);

  const noImages = filterVisibleBlocks(ch1.blocks, true);
  assert.equal(noImages.length, 5);
  assert.equal(noImages.some((b) => b.kind === "image"), false);
});

test("parseEpub rejects corrupt non-ZIP archives with a clear error", () => {
  assert.throws(() => parseEpub(new Uint8Array([1, 2, 3, 4, 5])), /Invalid EPUB archive/);
});
