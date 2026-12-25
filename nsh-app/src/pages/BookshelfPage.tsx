import { computed, List, platform, Text, View, windowSize } from "nsh";
import { AlertDialog, NavPage } from "nsh/base";
import { BookCard } from "../components/BookCard";
import { Header } from "../components/Header";
import type { Book } from "../core/types";
import { nav } from "../nav";
import {
  allBooks,
  importLocalEpub,
  isImportingBook,
  removeBook,
} from "../store/libraryStore";
import { showToast } from "../store/toastStore";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

/**
 * Bookshelf screen displaying local EPUB books in a responsive virtualized grid.
 */
export function BookshelfPage() {
  const columns = computed(() => {
    const width = windowSize().width;
    if (width >= 1040) return 5;
    if (width >= 760) return 4;
    if (width >= 540) return 3;
    return 2;
  });

  const handleOpenBook = (bookId: string) => {
    nav.push({ name: "reader", bookId });
  };

  const handleRequestRemove = async (book: Book) => {
    const { action } = await AlertDialog.show({
      title: `从书架移除《${book.title}》？`,
      description: "将从本地书架中删除该书及解析缓存。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "remove", label: "移除", role: "destructive" },
      ],
    });
    if (action !== "remove") return;
    await removeBook(book.id);
    showToast(`已移除《${book.title}》`);
  };

  return (
    <NavPage
      title="书架"
      header={
        <Header
          title="Anx Reader"
          subtitle={`共 ${allBooks().length} 本 EPUB`}
          trailing={
            <Button
              label={isImportingBook() ? "解析中…" : "导入 EPUB"}
              icon="plus"
              variant="primary"
              size="sm"
              disabled={isImportingBook()}
              testID="import-epub-btn"
              onPress={() => void importLocalEpub()}
            />
          }
        />
      }
    >
      <View class="flex-1 bg-background pb-[env(safe-area-inset-bottom)]">
        {/* Android primary action bar (Desktop uses the Header trailing action) */}
        <If when={!platform.desktop}>
          <View class="flex-row items-center justify-between border-b border-border bg-card px-4 py-3">
            <Text class="text-sm text-muted-foreground">
              {`共 ${allBooks().length} 本 EPUB`}
            </Text>
            <Button
              label={isImportingBook() ? "解析中…" : "导入 EPUB"}
              icon="plus"
              variant="primary"
              size="sm"
              disabled={isImportingBook()}
              testID="import-epub-btn-mobile"
              onPress={() => void importLocalEpub()}
            />
          </View>
        </If>

        <List
          each={allBooks()}
          keyExtractor={(book) => book.id}
          numColumns={columns()}
          estimatedItemSize={268}
          testID="bookshelf-grid"
          class="flex-1"
          contentClass="p-3 pb-10"
          empty={
            <View class="flex-1 items-center justify-center gap-4 px-8 py-20">
              <View class="size-14 items-center justify-center rounded-2xl bg-muted">
                <Icon name="book-open" size={28} tone="muted" />
              </View>
              <View class="items-center gap-1">
                <Text class="text-base font-semibold text-foreground">书架空空如也</Text>
                <Text class="text-center text-sm text-muted-foreground">
                  导入本地 .epub 电子书开始沉浸阅读
                </Text>
              </View>
              <Button
                label="导入 EPUB"
                icon="plus"
                variant="primary"
                onPress={() => void importLocalEpub()}
              />
            </View>
          }
        >
          {(book) => (
            <BookCard
              book={book}
              onOpen={handleOpenBook}
              onRequestRemove={(target) => void handleRequestRemove(target)}
            />
          )}
        </List>
      </View>
    </NavPage>
  );
}
