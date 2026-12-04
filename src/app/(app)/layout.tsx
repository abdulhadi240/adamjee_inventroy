"use client";

import { Suspense, useState } from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import Sidebar from "@/components/layout/Sidebar";
import Topbar from "@/components/layout/Topbar";
import { BundleContentsProvider } from "@/components/features/bundles/BundleContents";

const AppLayout = ({ children }: { children: React.ReactNode }) => {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const pathname = usePathname();

  return (
    <div className="min-h-screen">
      {/* Navigation is left off printed pages (e.g. the one-page report) */}
      <div className="print:hidden">
        <Sidebar
          isOpen={isMobileSidebarOpen}
          setIsOpen={setIsMobileSidebarOpen}
        />
      </div>

      <div className="flex min-h-screen flex-col md:pl-60 print:pl-0">
        {/* Sticky here, since the bar can only stick within its own wrapper */}
        <div className="sticky top-0 z-20 print:hidden">
          <Topbar onMenuClick={() => setIsMobileSidebarOpen(true)} />
        </div>
        {/* Page transition: each route fades/slides in */}
        <motion.main
          key={pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 md:px-7 print:p-0"
        >
          {/* Pages read the URL via useSearchParams (tables, filters) */}
          <Suspense fallback={null}>
            <BundleContentsProvider>{children}</BundleContentsProvider>
          </Suspense>
        </motion.main>
      </div>
    </div>
  );
};

export default AppLayout;
