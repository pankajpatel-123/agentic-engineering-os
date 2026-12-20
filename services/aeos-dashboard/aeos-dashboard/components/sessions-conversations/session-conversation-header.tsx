'use client';

import { ChatBubble, Group } from '@/components/icons';
import { Badge, NumericBadge, StatusBadge } from '@/components/ui/badge';
import { IconShell } from '@/components/ui/icon-shell';
import { Tag } from '@/components/ui/tag';
import type { BrokerSession } from '@/lib/services/broker-sessions';
import type { ParticipantType } from '@/lib/services/conversations';
import { cn } from '@/lib/utils';
import { stripNamespace } from '@/lib/utils/participant';
import { getParticipantIcon } from '@/lib/utils/participant-icon';

interface SessionConversationHeaderProps {
  readonly session: BrokerSession;
  readonly formattedDate: string;
}

const MAX_VISIBLE_PARTICIPANTS = 5;

function getStatusBadgeVariant(
  status: string,
): 'brand-accent' | 'high-emphasis' | 'alternative' {
  if (status === 'active') return 'brand-accent';
  if (status === 'error') return 'high-emphasis';
  return 'alternative'; // idle
}

function getStatusBorderColor(status: string): string {
  if (status === 'error') return 'outline-status-error';
  if (status === 'active') return 'outline-status-information';
  return 'outline-stroke-tertiary'; // idle
}

export function SessionConversationHeader({
  session,
  formattedDate,
}: SessionConversationHeaderProps) {
  const participants = session.participants || [];
  const conversationCount = session.conversationCount || 0;
  const errorCount = session.errorCount || 0;
  const sessionStatus = session.status;

  const visibleParticipants = participants.slice(0, MAX_VISIBLE_PARTICIPANTS);
  const remainingCount = Math.max(
    0,
    participants.length - MAX_VISIBLE_PARTICIPANTS,
  );

  return (
    <div className="flex shrink-0 items-center justify-start overflow-hidden">
      <div className="content-shell bg-surface-bg-secondary outline-stroke-divider flex flex-1 flex-col items-start justify-center gap-5 p-5 outline outline-1 outline-offset-[-1px]">
        <div className="flex items-start justify-between self-stretch">
          <div className="flex items-end justify-start gap-9">
            <div className="flex flex-col items-start justify-center gap-1">
              <div className="text-fg-secondary line-clamp-1 text-xs leading-4 font-normal tracking-tight">
                {formattedDate}
              </div>
              <div className="text-fg-primary text-xl leading-7 font-semibold">
                {session.sessionId}
              </div>
            </div>
            <div className="flex items-center justify-start gap-6">
              <div className="flex items-center justify-start gap-2">
                <IconShell size="sm" variant="secondary">
                  <ChatBubble />
                </IconShell>
                <div className="flex items-center justify-start gap-1">
                  <div className="flex items-center justify-center gap-1 pb-0.5">
                    <div className="text-fg-primary line-clamp-1 text-base leading-6 font-semibold">
                      {conversationCount}
                    </div>
                  </div>
                  <div className="text-fg-secondary line-clamp-1 text-sm leading-5 font-normal">
                    Conversations
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-start gap-2">
                <IconShell size="sm" variant="secondary">
                  <Group />
                </IconShell>
                <div className="flex items-center justify-start gap-1">
                  <div className="flex items-center justify-center gap-1 pb-0.5">
                    <div className="text-fg-primary line-clamp-1 text-base leading-6 font-semibold">
                      {participants.length}
                    </div>
                  </div>
                  <div className="text-fg-secondary line-clamp-1 text-sm leading-5 font-normal">
                    Targets
                  </div>
                </div>
              </div>
              <div className="bg-stroke-divider -mx-2 h-5 w-px shrink-0" />
              <div className="flex items-center justify-start gap-2">
                <StatusBadge variant="error" size="default" />
                <div className="flex items-center justify-start gap-1">
                  <div className="flex items-center justify-center gap-1 pb-0.5">
                    <div className="text-fg-primary line-clamp-1 text-base leading-6 font-semibold">
                      {errorCount}
                    </div>
                  </div>
                  <div className="text-fg-secondary line-clamp-1 text-sm leading-5 font-normal">
                    errors
                  </div>
                </div>
              </div>
            </div>
          </div>
          <Badge
            variant={getStatusBadgeVariant(sessionStatus)}
            format="pill"
            outline
            className={cn(
              'bg-transparent capitalize',
              getStatusBorderColor(sessionStatus),
            )}>
            {sessionStatus}
          </Badge>
        </div>
        <div className="flex items-center justify-between self-stretch">
          <div className="flex items-center justify-start gap-2">
            {visibleParticipants.map(p => (
              <Tag
                key={p.id}
                variant="primary"
                size="default"
                disabled
                className="text-fg-primary cursor-default gap-1 hover:no-underline">
                <IconShell size="sm" className="opacity-100">
                  {getParticipantIcon(p.type as ParticipantType)}
                </IconShell>
                <span className="text-fg-primary text-sm leading-5 font-normal">
                  {stripNamespace(p.name)}
                </span>
              </Tag>
            ))}
            {remainingCount > 0 && (
              <NumericBadge variant="primary" size="sm">
                +{remainingCount}
              </NumericBadge>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
