import { Buffer } from "buffer";
import { makeBlockId, splitTextIntoBlocks } from "./blockEngine";
import type { Book, Chapter, ContentBlock, TextBlockKind, TocItem } from "./types";
import { normalizeZipPath, readZipEntries, resolveZipPath } from "./zipReader";

interface ManifestItem {
  id: string;
  href: string;
  fullPath: string;
  mediaType: string;
  properties: string;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
};

function guessMimeType(filePath: string, fallback = "image/png"): string {
  const dotIdx = filePath.lastIndexOf(".");
  if (dotIdx < 0) return fallback;
  const ext = filePath.slice(dotIdx + 1).toLowerCase();
  return MIME_BY_EXT[ext] ?? fallback;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

/**
 * Decodes common XML/HTML entities and numeric character references.
 */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    attrs[match[1].toLowerCase()] = decodeHtmlEntities(match[2] ?? match[3] ?? "");
  }
  return attrs;
}

function extractFirstTagText(xml: string, tagNamePattern: string): string | undefined {
  const regex = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${tagNamePattern}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagNamePattern}>`,
    "i",
  );
  const match = regex.exec(xml);
  if (!match) return undefined;
  return decodeHtmlEntities(match[1].replace(/<[^>]+>/g, "")).trim();
}

function toDataUrl(bytes: Uint8Array, mimeType: string): string {
  const base64 = Buffer.from(bytes).toString("base64");
  return `data:${mimeType};base64,${base64}`;
}

function findEntryCaseInsensitive(
  entries: Map<string, Uint8Array>,
  path: string,
): { path: string; bytes: Uint8Array } | undefined {
  const direct = entries.get(path);
  if (direct) return { path, bytes: direct };
  const lower = path.toLowerCase();
  for (const [key, value] of entries.entries()) {
    if (key.toLowerCase() === lower) {
      return { path: key, bytes: value };
    }
  }
  return undefined;
}

function parseSvgAspectRatio(svgMarkup: string): number | undefined {
  const openTagMatch = /<svg\b([^>]*)>/i.exec(svgMarkup);
  if (!openTagMatch) return undefined;
  const attrs = parseAttributes(openTagMatch[1]);
  if (attrs.viewbox) {
    const nums = attrs.viewbox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
      return nums[2] / nums[3];
    }
  }
  const w = parseFloat(attrs.width ?? "");
  const h = parseFloat(attrs.height ?? "");
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return w / h;
  }
  return undefined;
}

/**
 * Parses a chapter's XHTML body into ordered text blocks (split by `\n`) and image blocks (`<img>` / `<svg>`).
 */
export function parseXhtmlToBlocks(
  xhtml: string,
  chapterPath: string,
  entries: Map<string, Uint8Array>,
  bookId: string,
  chapterIndex: number,
  manifestByPath: Map<string, ManifestItem>,
): { title?: string; blocks: ContentBlock[] } {
  const headTitle = extractFirstTagText(xhtml, "title");

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(xhtml);
  let body = bodyMatch ? bodyMatch[1] : xhtml;

  // Strip non-content markup.
  body = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");

  const blocks: ContentBlock[] = [];
  let order = 0;

  const pushText = (raw: string, kind: TextBlockKind, level?: number) => {
    const withBreaks = raw
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote|pre)>/gi, "\n")
      .replace(/<[^>]+>/g, "");
    const decoded = decodeHtmlEntities(withBreaks);
    const created = splitTextIntoBlocks(decoded, kind, bookId, chapterIndex, order, level);
    for (const block of created) {
      blocks.push(block);
      order = block.order + 1;
    }
  };

  const pushImageFromSrc = (rawSrc: string, alt: string, aspectRatio?: number) => {
    if (!rawSrc) return;
    let dataUrl = rawSrc;
    if (!rawSrc.startsWith("data:")) {
      const resolvedPath = resolveZipPath(chapterPath, rawSrc);
      const found = findEntryCaseInsensitive(entries, resolvedPath);
      if (!found) return;
      const manifestItem = manifestByPath.get(found.path.toLowerCase());
      const mimeType = manifestItem?.mediaType ?? guessMimeType(found.path);
      dataUrl = toDataUrl(found.bytes, mimeType);
    }
    blocks.push({
      id: makeBlockId(bookId, chapterIndex, order),
      order,
      kind: "image",
      src: dataUrl,
      alt: alt || "插图",
      ...(aspectRatio !== undefined ? { aspectRatio } : {}),
    });
    order += 1;
  };

  const pushSvgBlock = (svgMarkup: string) => {
    // Handle EPUB SVG wrapper around raster <image xlink:href="..."> (common for full-bleed covers/illustrations).
    const embeddedImageMatch = /<image\b([^>]*)\/?>/i.exec(svgMarkup);
    if (embeddedImageMatch) {
      const imgAttrs = parseAttributes(embeddedImageMatch[1]);
      const href = imgAttrs["xlink:href"] ?? imgAttrs.href;
      if (href && !href.startsWith("data:")) {
        const ratio = parseSvgAspectRatio(svgMarkup);
        pushImageFromSrc(href, imgAttrs.alt ?? "插图", ratio);
        return;
      }
    }

    const normalizedSvg = svgMarkup.includes("xmlns=")
      ? svgMarkup
      : svgMarkup.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(svgMarkup);
    const alt = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : "矢量插图";
    const ratio = parseSvgAspectRatio(svgMarkup);
    const svgDataUrl = toDataUrl(new TextEncoder().encode(normalizedSvg), "image/svg+xml");

    blocks.push({
      id: makeBlockId(bookId, chapterIndex, order),
      order,
      kind: "image",
      src: svgDataUrl,
      alt: alt || "矢量插图",
      ...(ratio !== undefined ? { aspectRatio: ratio } : {}),
    });
    order += 1;
  };

  // Tokenize top-level semantic elements and media nodes in exact document order.
  const tokenRegex =
    /<svg\b[^>]*>[\s\S]*?<\/svg>|<img\b[^>]*\/?>|<(h[1-6]|p|blockquote|pre|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(body)) !== null) {
    const leadingText = body.slice(lastIndex, match.index);
    if (leadingText.replace(/<[^>]+>/g, "").trim()) {
      pushText(leadingText, "paragraph");
    }

    const fullMatch = match[0];
    if (/^<svg\b/i.test(fullMatch)) {
      pushSvgBlock(fullMatch);
    } else if (/^<img\b/i.test(fullMatch)) {
      const attrs = parseAttributes(fullMatch);
      const w = parseFloat(attrs.width ?? "");
      const h = parseFloat(attrs.height ?? "");
      const ratio = Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? w / h : undefined;
      pushImageFromSrc(attrs.src ?? "", attrs.alt ?? "", ratio);
    } else {
      const tagName = (match[1] ?? "p").toLowerCase();
      const innerHtml = match[2] ?? "";

      // Extract any nested <img> or <svg> inside <p>/<blockquote>/<li> while preserving surrounding text order.
      const nestedMediaRegex = /<svg\b[^>]*>[\s\S]*?<\/svg>|<img\b[^>]*\/?>/gi;
      let innerCursor = 0;
      let mediaMatch: RegExpExecArray | null;

      const kind: TextBlockKind = tagName.startsWith("h")
        ? "heading"
        : tagName === "blockquote"
          ? "quote"
          : tagName === "pre"
            ? "code"
            : "paragraph";
      const level = tagName.startsWith("h") ? Number(tagName[1]) : undefined;

      while ((mediaMatch = nestedMediaRegex.exec(innerHtml)) !== null) {
        const beforeMedia = innerHtml.slice(innerCursor, mediaMatch.index);
        if (beforeMedia.trim()) {
          pushText(beforeMedia, kind, level);
        }
        const mediaToken = mediaMatch[0];
        if (/^<svg\b/i.test(mediaToken)) {
          pushSvgBlock(mediaToken);
        } else {
          const attrs = parseAttributes(mediaToken);
          pushImageFromSrc(attrs.src ?? "", attrs.alt ?? "");
        }
        innerCursor = mediaMatch.index + mediaToken.length;
      }

      const trailingInner = innerHtml.slice(innerCursor);
      if (trailingInner.trim()) {
        pushText(trailingInner, kind, level);
      }
    }

    lastIndex = match.index + fullMatch.length;
  }

  const trailingBody = body.slice(lastIndex);
  if (trailingBody.replace(/<[^>]+>/g, "").trim()) {
    pushText(trailingBody, "paragraph");
  }

  const firstHeading = blocks.find((b) => b.kind === "heading");
  const title =
    (firstHeading && firstHeading.kind === "heading" ? firstHeading.text : undefined) ??
    (headTitle && headTitle.length > 0 ? headTitle : undefined);

  return { title, blocks };
}

function parseNavXhtmlToc(
  navXml: string,
  navPath: string,
  chapterIndexByPath: Map<string, number>,
): TocItem[] {
  const tocNavMatch =
    /<nav\b[^>]*epub:type\s*=\s*["'][^"']*toc[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(navXml) ??
    /<nav\b[^>]*>([\s\S]*?)<\/nav>/i.exec(navXml);
  if (!tocNavMatch) return [];

  const content = tocNavMatch[1];
  const items: TocItem[] = [];
  const linkRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = linkRegex.exec(content)) !== null) {
    const attrs = parseAttributes(match[1]);
    const href = attrs.href ?? "";
    const title = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    if (!title || !href) continue;

    const resolved = resolveZipPath(navPath, href).toLowerCase();
    const chapterIndex = chapterIndexByPath.get(resolved);
    if (chapterIndex === undefined) continue;

    items.push({
      id: `toc-${idx++}`,
      title,
      href: resolved,
      chapterIndex,
      depth: 0,
    });
  }

  return items;
}

function parseNcxToc(
  ncxXml: string,
  ncxPath: string,
  chapterIndexByPath: Map<string, number>,
): TocItem[] {
  const items: TocItem[] = [];
  const navPointRegex =
    /<navLabel\b[^>]*>[\s\S]*?<text\b[^>]*>([\s\S]*?)<\/text>[\s\S]*?<\/navLabel>[\s\S]*?<content\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = navPointRegex.exec(ncxXml)) !== null) {
    const title = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    const attrs = parseAttributes(match[2]);
    const src = attrs.src ?? "";
    if (!title || !src) continue;

    const resolved = resolveZipPath(ncxPath, src).toLowerCase();
    const chapterIndex = chapterIndexByPath.get(resolved);
    if (chapterIndex === undefined) continue;

    items.push({
      id: `toc-${idx++}`,
      title,
      href: resolved,
      chapterIndex,
      depth: 0,
    });
  }

  return items;
}

/**
 * Parses raw EPUB archive bytes into a structured `Book` with chapters, newline-delimited
 * text blocks, inline `<img>` / `<svg>` blocks, cover data URI, and table of contents.
 */
export function parseEpub(
  epubBytes: Uint8Array,
  options?: { id?: string; fallbackTitle?: string; addedAt?: number },
): Book {
  const entries = readZipEntries(epubBytes);

  const containerEntry = findEntryCaseInsensitive(entries, "META-INF/container.xml");
  if (!containerEntry) {
    throw new Error("Invalid EPUB: missing META-INF/container.xml.");
  }

  const containerXml = decodeUtf8(containerEntry.bytes);
  const rootfileMatch = /<rootfile\b([^>]*)\/?>/i.exec(containerXml);
  if (!rootfileMatch) {
    throw new Error("Invalid EPUB: missing <rootfile> in container.xml.");
  }
  const rootfileAttrs = parseAttributes(rootfileMatch[1]);
  const opfPath = normalizeZipPath(rootfileAttrs["full-path"] ?? "");
  const opfEntry = findEntryCaseInsensitive(entries, opfPath);
  if (!opfEntry) {
    throw new Error(`Invalid EPUB: OPF package not found at ${opfPath}.`);
  }

  const opfXml = decodeUtf8(opfEntry.bytes);
  const title =
    extractFirstTagText(opfXml, "title") ||
    options?.fallbackTitle?.replace(/\.epub$/i, "") ||
    "未命名电子书";
  const author = extractFirstTagText(opfXml, "creator") || "未知作者";
  const language = extractFirstTagText(opfXml, "language") || "zh";

  // Parse manifest items.
  const manifestById = new Map<string, ManifestItem>();
  const manifestByPath = new Map<string, ManifestItem>();
  const itemRegex = /<item\b([^>]*)\/?>/gi;
  let itemMatch: RegExpExecArray | null;
  let navItem: ManifestItem | undefined;
  let ncxItem: ManifestItem | undefined;
  let coverItem: ManifestItem | undefined;

  while ((itemMatch = itemRegex.exec(opfXml)) !== null) {
    const attrs = parseAttributes(itemMatch[1]);
    const id = attrs.id ?? "";
    const href = attrs.href ?? "";
    if (!id || !href) continue;

    const fullPath = resolveZipPath(opfEntry.path, href);
    const mediaType = attrs["media-type"] ?? "";
    const properties = attrs.properties ?? "";

    const manifestItem: ManifestItem = { id, href, fullPath, mediaType, properties };
    manifestById.set(id, manifestItem);
    manifestByPath.set(fullPath.toLowerCase(), manifestItem);

    if (properties.split(/\s+/).includes("nav")) {
      navItem = manifestItem;
    }
    if (mediaType === "application/x-dtbncx+xml") {
      ncxItem = manifestItem;
    }
    if (properties.split(/\s+/).includes("cover-image")) {
      coverItem = manifestItem;
    }
  }

  // Fallback EPUB 2 cover meta tag (<meta name="cover" content="cover-id" />).
  if (!coverItem) {
    const metaRegex = /<meta\b([^>]*)\/?>/gi;
    let metaMatch: RegExpExecArray | null;
    while ((metaMatch = metaRegex.exec(opfXml)) !== null) {
      const attrs = parseAttributes(metaMatch[1]);
      if (attrs.name?.toLowerCase() === "cover" && attrs.content) {
        coverItem = manifestById.get(attrs.content);
        break;
      }
    }
  }

  let coverDataUrl: string | undefined;
  if (coverItem) {
    const coverEntry = findEntryCaseInsensitive(entries, coverItem.fullPath);
    if (coverEntry) {
      coverDataUrl = toDataUrl(
        coverEntry.bytes,
        coverItem.mediaType || guessMimeType(coverEntry.path),
      );
    }
  }

  // Parse spine order.
  const spineMatch = /<spine\b([^>]*)>([\s\S]*?)<\/spine>/i.exec(opfXml);
  if (!spineMatch) {
    throw new Error("Invalid EPUB: missing <spine> in OPF package.");
  }
  const spineAttrs = parseAttributes(spineMatch[1]);
  if (!ncxItem && spineAttrs.toc) {
    ncxItem = manifestById.get(spineAttrs.toc);
  }

  const bookId = options?.id ?? `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const chapters: Chapter[] = [];
  const chapterIndexByPath = new Map<string, number>();

  const itemrefRegex = /<itemref\b([^>]*)\/?>/gi;
  let refMatch: RegExpExecArray | null;
  let chapterIdx = 0;

  while ((refMatch = itemrefRegex.exec(spineMatch[2])) !== null) {
    const attrs = parseAttributes(refMatch[1]);
    if (attrs.linear?.toLowerCase() === "no") continue;
    const manifestItem = manifestById.get(attrs.idref ?? "");
    if (!manifestItem) continue;

    const chapterEntry = findEntryCaseInsensitive(entries, manifestItem.fullPath);
    if (!chapterEntry) continue;

    const xhtml = decodeUtf8(chapterEntry.bytes);
    const parsed = parseXhtmlToBlocks(
      xhtml,
      chapterEntry.path,
      entries,
      bookId,
      chapterIdx,
      manifestByPath,
    );

    if (parsed.blocks.length === 0) continue;

    chapterIndexByPath.set(chapterEntry.path.toLowerCase(), chapterIdx);
    chapters.push({
      index: chapterIdx,
      id: manifestItem.id,
      href: chapterEntry.path,
      title: parsed.title || `第 ${chapterIdx + 1} 章`,
      blocks: parsed.blocks,
    });
    chapterIdx += 1;
  }

  if (chapters.length === 0) {
    throw new Error("Invalid EPUB: no readable chapters found in spine.");
  }

  // Parse Table of Contents (prefer EPUB 3 nav, fallback to EPUB 2 NCX, then spine titles).
  let toc: TocItem[] = [];
  if (navItem) {
    const navEntry = findEntryCaseInsensitive(entries, navItem.fullPath);
    if (navEntry) {
      toc = parseNavXhtmlToc(decodeUtf8(navEntry.bytes), navEntry.path, chapterIndexByPath);
    }
  }
  if (toc.length === 0 && ncxItem) {
    const ncxEntry = findEntryCaseInsensitive(entries, ncxItem.fullPath);
    if (ncxEntry) {
      toc = parseNcxToc(decodeUtf8(ncxEntry.bytes), ncxEntry.path, chapterIndexByPath);
    }
  }
  if (toc.length === 0) {
    toc = chapters.map((ch) => ({
      id: `toc-${ch.index}`,
      title: ch.title,
      href: ch.href,
      chapterIndex: ch.index,
      depth: 0,
    }));
  } else {
    // Sync clearer TOC labels back onto chapters when chapters fell back to generic numbering.
    for (const item of toc) {
      const target = chapters[item.chapterIndex];
      if (target && target.title.startsWith("第 ")) {
        target.title = item.title;
      }
    }
  }

  return {
    id: bookId,
    title,
    author,
    language,
    coverDataUrl,
    addedAt: options?.addedAt ?? Date.now(),
    chapters,
    toc,
  };
}
