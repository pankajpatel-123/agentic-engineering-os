'use client';

import { useState } from 'react';

import { type ToolCallData } from '@/components/chat/tool-call';
import { ChevronRight, ErrorIcon } from '@/components/icons';
import { Build } from '@/components/icons/build';
import { SmartToy } from '@/components/icons/smart-toy';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { IconShell } from '@/components/ui/icon-shell';
import { cn } from '@/lib/utils';

interface SessionMessageProps {
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: ToolCallData[];
  sender?: string;
  timestamp?: string;
  className?: string;
  showToolCalls?: boolean;
}

function hasToolError(toolCall: ToolCallData): boolean {
  if (!toolCall.result) return false;
  const result = toolCall.result.toLowerCase();
  return (
    result.includes('error') ||
    result.includes('failed') ||
    result.includes('exception')
  );
}

function getToolIconColor(toolCall: ToolCallData): string {
  return hasToolError(toolCall)
    ? 'bg-status-error/10 text-status-error'
    : 'bg-viz-categorical-08/5 text-viz-categorical-08';
}

function ToolCallTreeItem({ toolCall }: Readonly<{ toolCall: ToolCallData }>) {
  const [inputOpen, setInputOpen] = useState(false);
  const [outputOpen, setOutputOpen] = useState(false);
  const toolColor = getToolIconColor(toolCall);
  const toolName = toolCall.function?.name || 'Unknown';
  const toolInput = toolCall.function?.arguments
    ? JSON.parse(toolCall.function.arguments)
    : undefined;
  const hasOutput = !!toolCall.result;

  return (
    <div className="flex flex-col gap-0">
      {/* Tool name row */}
      <div className="flex h-9 items-start gap-0">
        <div className="border-stroke-divider -ml-3 h-5 w-8 border-b border-l" />
        <div className="mt-2 -ml-3 flex items-center gap-2">
          <IconShell size="sm" className={cn('size-6', toolColor)}>
            <Build className="size-4" />
          </IconShell>
          <span className="text-fg-primary text-sm leading-5">{toolName}</span>
        </div>
      </div>

      {/* Input/Output container with additional indentation */}
      <div className="flex flex-col gap-0 pl-5">
        {/* Input section */}
        <div className="flex gap-0">
          <div className="border-stroke-divider h-5 min-h-5 w-5 border-b border-l" />
          <div className="flex-1">
            <Collapsible open={inputOpen} onOpenChange={setInputOpen}>
              <CollapsibleTrigger className="hover:bg-stateslayer-overlay-hover flex w-full items-center gap-2 p-2 text-left transition-colors">
                <IconShell
                  size="sm"
                  className={cn(
                    'transition-transform',
                    inputOpen && 'rotate-90',
                  )}>
                  <ChevronRight />
                </IconShell>
                <span className="text-fg-secondary text-sm leading-5">
                  Input
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="p-2 pl-6">
                  <pre className="text-fg-tertiary overflow-hidden text-xs leading-4 break-words whitespace-pre-wrap">
                    {JSON.stringify(toolInput, null, 2)}
                  </pre>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>

        {/* Output section */}
        {hasOutput && (
          <div className="flex gap-0">
            <div className="border-stroke-divider h-5 min-h-5 w-5 rounded-bl border-b border-l" />
            <div className="flex-1">
              <Collapsible open={outputOpen} onOpenChange={setOutputOpen}>
                <CollapsibleTrigger className="hover:bg-stateslayer-overlay-hover flex w-full items-center gap-2 p-2 text-left transition-colors">
                  <IconShell
                    size="sm"
                    className={cn(
                      'transition-transform',
                      outputOpen && 'rotate-90',
                    )}>
                    <ChevronRight />
                  </IconShell>
                  <span className="text-fg-secondary text-sm leading-5">
                    Output
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="p-2 pl-6">
                    <pre className="text-fg-tertiary overflow-hidden text-xs leading-4 break-words whitespace-pre-wrap">
                      {toolCall.result}
                    </pre>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SessionMessage({
  role,
  content,
  toolCalls,
  sender,
  timestamp,
  className,
  showToolCalls = false,
}: Readonly<SessionMessageProps>) {
  const isUser = role === 'user';
  const isAssistantWithoutName = role === 'assistant' && !sender;

  const hasContent = content && content.trim().length > 0;
  const hasToolCalls = toolCalls && toolCalls.length > 0;

  // Hide messages that only have tool calls when showToolCalls is false
  if (!hasContent && hasToolCalls && !showToolCalls) {
    return null;
  }

  // User messages - right aligned
  if (isUser) {
    return (
      <div className={cn('flex flex-col items-end gap-1 pr-3 pb-2', className)}>
        <div className="bg-surface-bg-tertiary max-w-[56%] p-3">
          <div className="text-fg-primary text-sm leading-5 font-normal">
            {content}
          </div>
        </div>
      </div>
    );
  }

  // System messages (assistant without sender)
  if (isAssistantWithoutName) {
    if (hasContent) {
      return (
        <div className={cn('flex flex-col items-start', className)}>
          <div className="max-w-[80%] pl-4 text-sm">
            <div className="flex items-center gap-2 py-1.5">
              <IconShell
                size="sm"
                variant="secondary"
                className="flex-shrink-0">
                <ErrorIcon />
              </IconShell>
              <span className="text-fg-secondary text-xs font-medium">
                System
              </span>
            </div>
            <div className="mt-1 pl-6">
              <pre className="text-fg-tertiary overflow-hidden p-2 text-xs break-words whitespace-pre-wrap">
                {content}
              </pre>
            </div>
          </div>
        </div>
      );
    }
    return null;
  }

  // Agent messages with sender
  return (
    <div className={cn('flex flex-col', className)}>
      {/* Agent header row */}
      <div className="flex items-start gap-2">
        <IconShell
          size="sm"
          className="bg-brand-accents-qb-accent/10 text-brand-accents-qb-accent size-6">
          <SmartToy className="size-4" />
        </IconShell>
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-fg-primary line-clamp-1 text-sm leading-5 font-normal">
              {sender}
            </span>
            {timestamp && (
              <span className="text-fg-tertiary text-xs leading-4 font-normal">
                {new Date(timestamp).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                })}
              </span>
            )}
          </div>
          {hasContent && (
            <div className="text-fg-secondary text-sm leading-5 font-normal">
              {content}
            </div>
          )}
        </div>
      </div>

      {/* Tool calls tree - indented to align with center of icon */}
      {hasToolCalls && showToolCalls && (
        <div className="relative mt-2 flex flex-col gap-2 pl-3">
          {/* Vertical line at 12px - only extends to first tool's connector */}
          <div className="bg-stroke-divider absolute top-0 left-3 h-2 w-px" />

          {/* Tool items */}
          <div className="flex flex-col gap-2 pl-3">
            {toolCalls.map(toolCall => (
              <ToolCallTreeItem key={toolCall.id} toolCall={toolCall} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
