'use client';

import { Build, ChatBubble, Schedule } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { IconShell } from '@/components/ui/icon-shell';
import { TruncatedTooltip } from '@/components/ui/truncated-tooltip';
import type { Conversation } from '@/lib/services/conversations';
import { cn } from '@/lib/utils';
import { stripNamespace } from '@/lib/utils/participant';
import { getParticipantIcon } from '@/lib/utils/participant-icon';

interface Props {
  readonly conversations: Conversation[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}

type ConversationStatus = 'error' | 'active' | 'completed';

function getConversationStatus(conv: Conversation): ConversationStatus {
  if (conv.errorCount > 0) return 'error';
  if (conv.duration === 'ongoing') return 'active';
  return 'completed';
}

function getStatusBorderClass(status: ConversationStatus): string {
  const borderColors = {
    error: 'bg-stroke-status-error',
    active: 'bg-stroke-status-focus',
    completed: 'bg-stroke-status-mono',
  };
  return borderColors[status];
}

function formatAbsoluteTime(timestamp: string): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function ConversationSidebar({
  conversations,
  selectedId,
  onSelect,
}: Props) {
  return (
    <div
      className="flex flex-col gap-2 py-3 pr-3"
      data-testid="conversation-sidebar">
      {conversations.map(conv => {
        const status = getConversationStatus(conv);
        const isSelected = selectedId === conv.conversationId;

        return (
          <button
            key={conv.conversationId}
            type="button"
            data-testid="conversation-item"
            className={cn(
              'relative flex h-auto w-full cursor-pointer items-start justify-start text-left transition-colors',
              isSelected && 'bg-stateslayer-overlay-hover',
              !isSelected && 'hover:bg-stateslayer-overlay-hover',
            )}
            onClick={() => onSelect(conv.conversationId)}>
            <div
              className={cn('w-px self-stretch', getStatusBorderClass(status))}
            />
            <div className="flex min-w-0 flex-1 flex-col items-start justify-start gap-3 px-3 py-2">
              <div className="flex items-center justify-between gap-2 self-stretch">
                <div className="flex min-w-0 items-center justify-start gap-1">
                  <IconShell size="sm" className="opacity-100">
                    {getParticipantIcon(conv.participantType, {
                      name: conv.name,
                      size: '4',
                    })}
                  </IconShell>
                  <TruncatedTooltip label={stripNamespace(conv.name)}>
                    <span
                      className="text-fg-primary block min-w-0 flex-1 truncate text-sm leading-5 font-normal"
                      data-testid="conversation-participant-name">
                      {stripNamespace(conv.name)}
                    </span>
                  </TruncatedTooltip>
                </div>
                <span className="text-fg-secondary shrink-0 text-xs leading-4 font-normal">
                  {formatAbsoluteTime(conv.startTime)}
                </span>
              </div>

              <div className="flex items-center justify-start gap-2">
                <span className="flex items-center justify-start gap-1">
                  <IconShell size="sm" variant="secondary">
                    <ChatBubble />
                  </IconShell>
                  <span className="text-fg-primary line-clamp-1 text-xs leading-4 font-normal">
                    {conv.messageCount}
                  </span>
                </span>
                <span className="flex items-center justify-start gap-1">
                  <IconShell size="sm" variant="secondary">
                    <Build />
                  </IconShell>
                  <span className="text-fg-primary line-clamp-1 text-xs leading-4 font-normal">
                    {conv.toolCallCount}
                  </span>
                </span>
                {conv.duration !== 'ongoing' && (
                  <span className="flex items-center justify-start gap-1">
                    <IconShell size="sm" variant="secondary">
                      <Schedule />
                    </IconShell>
                    <span className="text-fg-primary line-clamp-1 text-xs leading-4 font-normal">
                      {conv.duration}
                    </span>
                  </span>
                )}
              </div>

              {status === 'error' && conv.errorCount > 0 && (
                <Badge variant="error" outline size="sm" format="rect">
                  {conv.errorCount}
                </Badge>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
