import { requireUser } from "@/lib/auth-guard";
import { getSettings, getSystemStatus } from "@/lib/settings";
import { rolesLabel } from "@/lib/domain";
import { ContingencyProvider } from "@/components/layout/contingency-provider";
import { MobileTabs, Sidebar, type NavUser } from "@/components/layout/app-nav";
import { DemoBanner, ViewAsBanner } from "@/components/layout/banners";
import { Toaster } from "@/components/ui/toaster";
import { BraveDialog } from "@/components/admin/brave-dialog";
import { JobDialogsProvider } from "@/components/jobs/job-dialogs";
import { isDriveReady } from "@/lib/drive-status";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const settings = await getSettings();
  const system = user.isAdmin && !user.demo && !user.viewAsEmployee ? await getSystemStatus() : null;
  const navUser: NavUser = {
    name: user.demo ? "Visitante" : user.name,
    roleLabel: user.demo ? "Demo · administrador" : rolesLabel(user.roles),
    isAdmin: user.isAdmin,
    viewAsEmployee: user.viewAsEmployee,
    demo: user.demo,
    contingencyUrl: !user.demo && settings.driveContingencyFileId
      ? `https://docs.google.com/spreadsheets/d/${settings.driveContingencyFileId}/edit` : null,
  };

  return (
    <JobDialogsProvider driveReady={system ? isDriveReady(settings) : null}>
      {user.demo && <DemoBanner />}
      <ContingencyProvider sheetId={system?.driveOk ? settings.driveContingencyFileId : null}>
        <div className="flex min-h-dvh">
          <Sidebar user={navUser} studioName={settings.studioName} system={system} />
          <main className="sheet-grid flex min-w-0 flex-1 flex-col">
            <MobileTabs user={navUser} studioName={settings.studioName} system={system} />
            {user.viewAsEmployee && (
              <div className="px-4 pt-4 md:px-9 md:pt-6">
                <ViewAsBanner />
              </div>
            )}
            {children}
          </main>
        </div>
      </ContingencyProvider>
      <Toaster />
      <BraveDialog />
    </JobDialogsProvider>
  );
}
