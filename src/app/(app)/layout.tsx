import { QueryProvider } from "@/components/QueryProvider";
import { Sidebar, TabBar } from "@/components/Sidebar";
import { PlayerProvider } from "@/components/player/PlayerProvider";
import { PlayerBar } from "@/components/player/PlayerBar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <PlayerProvider>
        <div className="flex h-dvh flex-col">
          <div className="flex min-h-0 flex-1">
            <Sidebar />
            {children}
          </div>
          <PlayerBar />
          <TabBar />
        </div>
      </PlayerProvider>
    </QueryProvider>
  );
}
