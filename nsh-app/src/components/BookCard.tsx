import { Image, Text, View } from "nsh";
import type { Book } from "../core/types";
import { readingProgressFor } from "../store/readerStore";
import { IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";

export interface BookCardProps {
  book: () => Book;
  onOpen: (bookId: string) => void;
  onRequestRemove: (book: Book) => void;
}

/**
 * Bookshelf grid item. Reads `props.book()` in bindings so it is safe inside virtualized <List>.
 */
export function BookCard(props: BookCardProps) {
  const progress = () => readingProgressFor(props.book().id);
  const progressLabel = () => {
    const p = progress();
    return p ? `${p.percent}%` : "未读";
  };

  return (
    <View class="flex-1 p-2">
      <View
        role="button"
        accessibilityLabel={`打开《${props.book().title}》`}
        testID={`book-card-${props.book().id}`}
        onPress={() => props.onOpen(props.book().id)}
        onLongPress={() => props.onRequestRemove(props.book())}
        class="overflow-hidden rounded-(--radius) border border-border bg-card transition-all duration-150 hover:border-primary/40 active:scale-(--press-scale) motion-reduce:transition-none"
      >
        <View class="h-44 w-full overflow-hidden bg-cover-surface">
          <If
            when={props.book().coverDataUrl}
            else={
              <View class="flex-1 flex-row">
                <View class="w-2.5 bg-cover-spine" />
                <View class="flex-1 justify-between p-3.5">
                  <Icon name="book-open" size={20} tone="primary" />
                  <View class="gap-1">
                    <Text numberOfLines={3} class="text-sm font-semibold text-cover-ink">
                      {props.book().title}
                    </Text>
                    <Text numberOfLines={1} class="text-xs text-muted-foreground">
                      {props.book().author}
                    </Text>
                  </View>
                </View>
              </View>
            }
          >
            {(cover: () => string) => (
              <Image
                src={cover()}
                accessibilityLabel={`${props.book().title} 封面`}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}
          </If>
        </View>

        <View class="gap-1 p-3">
          <Text numberOfLines={1} class="text-sm font-semibold text-card-foreground">
            {props.book().title}
          </Text>
          <View class="flex-row items-center justify-between gap-2">
            <Text numberOfLines={1} class="flex-1 text-xs text-muted-foreground">
              {props.book().author}
            </Text>
            <Text class="font-mono text-xs text-muted-foreground tabular-nums">
              {progressLabel()}
            </Text>
          </View>
          <View class="mt-1 flex-row items-center justify-between border-t border-border pt-2">
            <Text class="text-xs text-muted-foreground">
              {`${props.book().chapters.length} 章`}
            </Text>
            <IconButton
              icon="trash"
              tone="muted"
              accessibilityLabel={`移除《${props.book().title}》`}
              testID={`remove-book-${props.book().id}`}
              onPress={() => props.onRequestRemove(props.book())}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
