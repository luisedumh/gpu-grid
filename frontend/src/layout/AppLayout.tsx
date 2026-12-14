import { Outlet } from 'react-router';
import { Sidebar } from './Sidebar.tsx';

/**
 * Shared frame of every page: sidebar on the left, the current page on the right.
 * The frame is exactly the size of the window and never scrolls: each page scrolls inside.
 * (relative + overflow-hidden also keep hidden elements, like the tables of the charts for
 * screen readers, from making the whole window scroll in some browsers.)
 */
export function AppLayout() {
  return (
    <div className="relative flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        {/* The page that matches the current URL is rendered here */}
        <Outlet />
      </main>
    </div>
  );
}
