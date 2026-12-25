import { mount, View } from "nsh";
import { NavStack } from "nsh/base";
import { Window } from "nsh/desktop";
import { nav } from "./src/nav";
import { BookshelfPage } from "./src/pages/BookshelfPage";
import { ReaderPage } from "./src/pages/ReaderPage";
import { hydrateLibrary } from "./src/store/libraryStore";
import { hydrateReaderState } from "./src/store/readerStore";
import { Toaster } from "./src/ui/Toaster";

function App() {
  void hydrateLibrary();
  void hydrateReaderState();

  return (
    <View class="flex-1 bg-background">
      <NavStack state={nav} class="flex-1">
        {(route) => {
          switch (route.name) {
            case "bookshelf":
              return <BookshelfPage />;
            case "reader":
              return <ReaderPage bookId={route.bookId} />;
          }
        }}
      </NavStack>
      <Toaster />
    </View>
  );
}

mount(() => (
  <Window id="main" title="Anx Reader NSH">
    <App />
  </Window>
));
