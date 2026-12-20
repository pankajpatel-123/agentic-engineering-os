'use client';

import { useParams } from 'next/navigation';
import { useCallback } from 'react';

import { ChevronLeft } from '@/components/icons';
import { ResourceErrorState } from '@/components/sections/resource-list-states';
import { ConversationsTab } from '@/components/sessions-conversations/conversations-tab';
import { LogsTab } from '@/components/sessions-conversations/logs-tab';
import { SessionConversationHeader } from '@/components/sessions-conversations/session-conversation-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { APIError } from '@/lib/api/client';
import { useListReturnHref } from '@/lib/hooks/use-list-return-href';
import { useNamespacedNavigation } from '@/lib/hooks/use-namespaced-navigation';
import { useGetSession } from '@/lib/services/broker-sessions-hooks';

const HISTORY_TAB = 'history';
const LOGS_TAB = 'logs';

export default function SessionDetailPage() {
  const params = useParams();
  const session_id = params.session_id as string;
  const { push } = useNamespacedNavigation();

  const sessionsReturnHref = useListReturnHref('/sessions');

  const handleBackToSessions = useCallback(() => {
    push(sessionsReturnHref);
  }, [push, sessionsReturnHref]);

  const {
    data: session,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetSession(session_id);
  const isNotFound = error instanceof APIError && error.status === 404;

  if (isLoading && !session) {
    return (
      <div className="flex h-full flex-col space-y-6 py-8">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isNotFound || !session) {
    return (
      <div className="flex h-full flex-col space-y-6 py-8">
        <button
          onClick={handleBackToSessions}
          className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-2 text-sm transition-colors">
          <ChevronLeft className="size-4" />
          Back to all sessions
        </button>
        {isError && !isNotFound ? (
          <ResourceErrorState
            title="Failed to load session details"
            description={error instanceof Error ? error.message : undefined}
            onRetry={() => refetch()}
          />
        ) : (
          <div className="text-muted-foreground flex flex-1 items-center justify-center">
            Session not found
          </div>
        )}
      </div>
    );
  }

  const date = new Date(session.createdAt);
  const dateStr = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const formattedDate = `${dateStr} ${timeStr}`;

  return (
    <div className="flex flex-col gap-5">
      <button
        onClick={handleBackToSessions}
        className="text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center gap-2 self-start text-sm transition-colors">
        <ChevronLeft className="size-4" />
        Back to all sessions
      </button>

      <SessionConversationHeader
        session={session}
        formattedDate={formattedDate}
      />

      <Tabs
        defaultValue={HISTORY_TAB}
        className="content-shell flex shrink-0 flex-col">
        <TabsList className="border-stroke-tertiary bg-surface-bg-base sticky top-0 z-20 h-auto shrink-0 items-center justify-start gap-3 rounded-none border-b p-0">
          <TabsTrigger
            value={HISTORY_TAB}
            className="text-fg-secondary data-[state=active]:border-b-stroke-active data-[state=active]:text-fg-primary flex-none rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-4 pt-2 pb-3 text-base leading-6 font-normal shadow-none outline-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:bg-transparent data-[state=active]:font-normal data-[state=active]:shadow-none">
            History
          </TabsTrigger>
          <TabsTrigger
            value={LOGS_TAB}
            className="text-fg-secondary data-[state=active]:border-b-stroke-active data-[state=active]:text-fg-primary flex-none rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-4 pt-2 pb-3 text-base leading-6 font-normal shadow-none outline-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:bg-transparent data-[state=active]:font-normal data-[state=active]:shadow-none">
            Logs
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value={HISTORY_TAB}
          className="flex h-[calc(100vh-104px)] min-h-0 flex-col">
          <ConversationsTab sessionId={session_id} />
        </TabsContent>

        <TabsContent
          value={LOGS_TAB}
          className="flex h-[calc(100vh-104px)] min-h-0 flex-col">
          <LogsTab sessionId={session_id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
