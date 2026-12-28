import AppSidebar from "@/components/layout/app-sidebar";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh w-full min-w-0 max-w-full flex-col lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <AppSidebar />
      <main className="flex w-full min-w-0 max-w-full flex-1 flex-col">
        <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col px-4 py-8 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
