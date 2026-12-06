import * as React from 'react';
import {
  ApplicationOutcomeType,
  ApplicationStageType,
  TaskPriorityType,
} from '@tracker/shared';
import {
  cn,
  OUTCOME_BADGE_CLASSES,
  PRIORITY_BADGE_CLASSES,
  STAGE_BADGE_CLASSES,
  STAGE_LABELS,
} from '@/lib/utils';

export function Badge({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function StageBadge({ stage }: { stage: ApplicationStageType }) {
  return <Badge className={STAGE_BADGE_CLASSES[stage]}>{STAGE_LABELS[stage]}</Badge>;
}

export function OutcomeBadge({ outcome }: { outcome: ApplicationOutcomeType }) {
  return (
    <Badge className={OUTCOME_BADGE_CLASSES[outcome]}>
      {outcome.replace('_', ' ')}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriorityType }) {
  return <Badge className={PRIORITY_BADGE_CLASSES[priority]}>{priority}</Badge>;
}
