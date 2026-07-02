import React from "react";

interface CoreLayoutProps {
  children: React.ReactNode;
  sidebar: React.ReactNode;
  header: React.ReactNode;
  isSidebarOpen: boolean;
  onCloseSidebar: () => void;
}

export default function CoreLayout({
  children,
  sidebar,
  header,
  isSidebarOpen,
  onCloseSidebar,
}: CoreLayoutProps) {
  return (
    <div className="flex h-screen bg-gray-100 overflow-hidden font-sans relative">
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-300"
          onClick={onCloseSidebar}
        />
      )}

      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-50
          bg-white text-gray-900 border-r border-gray-200 transition-all duration-300 ease-in-out
          ${isSidebarOpen ? "w-64 translate-x-0" : "w-0 -translate-x-full md:w-20 md:translate-x-0"}
          flex flex-col shadow-2xl overflow-hidden
        `}
      >
        {sidebar}
      </aside>

      <main className="flex-1 overflow-y-auto flex flex-col min-w-0">
        <header className="bg-white border-b px-4 md:px-8 py-4 flex items-center justify-between shadow-sm sticky top-0 z-30">
          {header}
        </header>

        <div className="p-4 md:p-8 max-w-[1600px] mx-auto w-full">
          {children}
        </div>
      </main>
    </div>
  );
}
