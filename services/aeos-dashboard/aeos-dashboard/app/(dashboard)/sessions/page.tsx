'use client';

import { Earthquake } from '@/components/icons';
import { SessionsTable } from '@/components/sessions-conversations/sessions-table';
import { useNamespacedNavigation } from '@/lib/hooks/use-namespaced-navigation';

export default function SessionsPage() {
  const { push } = useNamespacedNavigation();

  return (
    <div className="content-shell flex h-full w-full flex-col gap-5">
      <div className="flex flex-col gap-1" data-testid="page-header">
        <div className="flex items-center gap-1">
          <Earthquake className="size-5" />
          <h1 className="text-fg-primary text-2xl font-normal">Sessions</h1>
        </div>
        <p className="text-fg-secondary text-sm">
          Monitor all sessions across agents, teams and tools
        </p>
      </div>

      <SessionsTable
        onSelectSession={sessionId => push(`/sessions/${sessionId}`)}
        selectedSessionId={null}
      />
    </div>
  );
}
