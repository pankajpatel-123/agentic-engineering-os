'use client';

import { useEffect, useMemo, useState } from 'react';

import { ResourceErrorState } from '@/components/sections/resource-list-states';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import type { Conversation } from '@/lib/services/conversations';
import { useListConversations } from '@/lib/services/conversations-hooks';

import { ConversationSidebar } from './conversation-sidebar';
import { MessageDisplay } from './message-display';

const NO_CONVERSATIONS: Conversation[] = [];

interface Props {
  readonly sessionId: string;
}

export function ConversationsTab({ sessionId }: Props) {
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [showToolCalls, setShowToolCalls] = useState(true);

  const {
    data: conversations,
    isLoading,
    isError,
    error,
    refetch,
  } = useListConversations(sessionId);

  const allConversations = conversations ?? NO_CONVERSATIONS;

  useEffect(() => {
    if (!selectedConversationId && allConversations.length > 0) {
      setSelectedConversationId(allConversations[0].conversationId);
    }
  }, [allConversations, selectedConversationId]);

  const selectedConversation = useMemo(() => {
    return (
      allConversations.find(c => c.conversationId === selectedConversationId) ||
      null
    );
  }, [allConversations, selectedConversationId]);

  if (isLoading && allConversations.length === 0) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (isError && allConversations.length === 0) {
    return (
      <ResourceErrorState
        className="mt-5"
        title="Failed to load conversations"
        description={error instanceof Error ? error.message : undefined}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {allConversations.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No conversations yet</EmptyTitle>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div
          className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-hidden"
          style={{
            gridTemplateColumns:
              'minmax(250px, 300px) minmax(min(400px, 50vw), 1fr)',
          }}>
          <div className="border-stroke-divider flex h-full flex-col overflow-hidden border-r">
            <div className="bg-surface-bg-secondary flex h-14 items-center px-5 py-2">
              <h3 className="text-fg-primary text-sm font-semibold">
                Conversations
              </h3>
            </div>
            <ScrollArea className="h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
              <ConversationSidebar
                conversations={allConversations}
                selectedId={selectedConversationId}
                onSelect={setSelectedConversationId}
              />
            </ScrollArea>
          </div>

          {selectedConversationId ? (
            <div className="border-stroke-divider flex h-full flex-col overflow-hidden border-b">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <MessageDisplay
                  conversationId={selectedConversationId}
                  sessionId={sessionId}
                  conversation={selectedConversation}
                  showToolCalls={showToolCalls}
                  onShowToolCallsChange={setShowToolCalls}
                />
              </div>
            </div>
          ) : (
            <div className="border-stroke-divider flex h-full flex-col overflow-hidden border-b">
              <div className="bg-surface-bg-secondary flex h-14 items-center justify-between pl-4">
                <h3 className="text-fg-primary text-sm font-semibold">
                  No participant selected
                </h3>
              </div>
              <div className="bg-surface-bg-base outline-stroke-divider flex flex-1 flex-col items-center justify-start gap-6 overflow-hidden p-4 outline outline-1 outline-offset-[-1px]">
                <span className="bg-surface-bg-primary text-fg-tertiary outline-stroke-divider inline-flex items-center justify-center gap-1 rounded-full px-3 py-2 text-xs leading-4 font-normal tracking-tight outline outline-1 outline-offset-[-1px]">
                  Select a conversation to view its history
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
