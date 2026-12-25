import { readFile } from "fs/promises";
import { Picker, signal, Storage } from "nsh";
import { FileDialog, isAvailable as isDesktopAvailable } from "nsh/desktop";
import { basename } from "path";
import { parseEpub } from "../core/epubParser";
import { createSampleBook } from "../core/sampleBook";
import type { Book } from "../core/types";
import { showToast } from "./toastStore";

const STORAGE_BOOKS_KEY = "anx:books:v1";

const books = signal<Book[]>([createSampleBook()]);
const importing = signal(false);
let hydrated = false;

/** All books on the bookshelf (tracked where read). */
export const allBooks = () => books();

/** Looks up one book by id (tracked where read). */
export const bookById = (id: string) => books().find((book) => book.id === id);

/** Whether an EPUB import is currently running (tracked where read). */
export const isImportingBook = () => importing();

async function persistBooks(list: Book[]) {
  try {
    await Storage.setItem(STORAGE_BOOKS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota overflow for very large EPUBs while keeping them readable in memory.
  }
}

/** Loads persisted books from NSH Storage on startup. */
export async function hydrateLibrary(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = await Storage.getItem(STORAGE_BOOKS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Book[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      books.set(parsed);
    }
  } catch {
    // Keep built-in sample book if stored JSON is invalid.
  }
}

/** Adds an already-parsed book to the front of the bookshelf and persists it. */
export async function addParsedBook(book: Book): Promise<void> {
  const next = [book, ...books().filter((existing) => existing.id !== book.id)];
  books.set(next);
  await persistBooks(next);
}

/** Removes a book from the bookshelf and updates persisted Storage. */
export async function removeBook(bookId: string): Promise<void> {
  const next = books().filter((book) => book.id !== bookId);
  books.set(next);
  await persistBooks(next);
}

/**
 * Imports one or more local `.epub` files using FileDialog on Desktop and Picker on Android/Web.
 */
export async function importLocalEpub(): Promise<Book[]> {
  if (importing()) return [];
  importing.set(true);
  const imported: Book[] = [];

  try {
    if (isDesktopAvailable) {
      const paths = await FileDialog.openFiles({
        title: "选择 EPUB 电子书",
        buttonLabel: "导入",
        filters: [{ name: "EPUB 电子书", extensions: ["epub"] }],
      });

      for (const filePath of paths) {
        const buf = await readFile(filePath);
        const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        const book = parseEpub(bytes, { fallbackTitle: basename(filePath) });
        imported.push(book);
      }
    } else {
      const picked = await Picker.pickFiles({ multiple: true });
      for (const file of picked) {
        const lower = file.name.toLowerCase();
        if (!lower.endsWith(".epub")) {
          showToast(`已跳过不支持的格式：${file.name}`, "error");
          continue;
        }
        const arrayBuf = await file.arrayBuffer();
        const book = parseEpub(new Uint8Array(arrayBuf), { fallbackTitle: file.name });
        imported.push(book);
      }
    }

    if (imported.length > 0) {
      const next = [...imported, ...books()];
      books.set(next);
      await persistBooks(next);
      showToast(
        imported.length === 1
          ? `已导入《${imported[0].title}》`
          : `已导入 ${imported.length} 本 EPUB`,
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "EPUB 解析失败";
    showToast(message, "error");
  } finally {
    importing.set(false);
  }

  return imported;
}
