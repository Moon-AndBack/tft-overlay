import { AppShell } from './shell/AppShell';
import { CompareProvider } from './state/compare/CompareProvider';
import { FavoritesProvider } from './state/favorites/FavoritesProvider';
import { FiltersProvider } from './state/filters/FiltersProvider';
import { ShellProvider } from './state/shell/ShellProvider';
import { ToastProvider } from './state/toast/ToastProvider';

export default function App() {
  return (
    <ToastProvider>
      <FiltersProvider>
        <FavoritesProvider>
          <CompareProvider>
            <ShellProvider>
              <AppShell />
            </ShellProvider>
          </CompareProvider>
        </FavoritesProvider>
      </FiltersProvider>
    </ToastProvider>
  );
}
