'use client';

import React, { useCallback } from 'react';
import { Joyride, type EventData, type Controls, STATUS } from 'react-joyride';
import { useTheme } from '@/theme/ThemeProvider';
import type { Step } from 'react-joyride';
import { MEO_TOUR_STEPS } from './tourSteps';

interface ProductTourProps {
  run: boolean;
  /** Called with 'skipped' when the person skips, else 'finished'. */
  onFinish: (status?: 'finished' | 'skipped') => void;
  /** Defaults to the chat tour; screen tours pass their own. */
  steps?: Step[];
  /** Fixed-layout screens (the practitioner portal) pass false: scrolling the page shifts the shell. */
  scroll?: boolean;
}

export function ProductTour({ run, onFinish, steps = MEO_TOUR_STEPS, scroll = true }: ProductTourProps) {
  const { colors } = useTheme();

  const handleEvent = useCallback((data: EventData, _controls: Controls) => {
    const { status } = data;
    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      onFinish(status === STATUS.SKIPPED ? 'skipped' : 'finished');
    }
  }, [onFinish]);

  return (
    <Joyride
      steps={steps}
      run={run}
      continuous
      scrollToFirstStep={scroll}
      onEvent={handleEvent}
      options={{
        primaryColor: colors.primary,
        backgroundColor: colors.card,
        textColor: colors.foreground,
        arrowColor: colors.card,
        overlayColor: 'rgba(0, 0, 0, 0.55)',
        zIndex: 10000,
        showProgress: true,
        buttons: ['back', 'close', 'primary', 'skip'],
      }}
      // Keep the tooltip (and its Next / Skip buttons) on screen. Without this,
      // a target taller than the window (the Review table, the plan grid, the
      // receipts panel) leaves no room above or below it, flip has nowhere to
      // go, and the tooltip is placed off screen. 'fixed' measures against the
      // window rather than the page, which matters in the portal where an inner
      // pane scrolls and the page itself never does; shifting on both axes then
      // pulls the tooltip back inside the window, over the target if it must.
      floatingOptions={{
        strategy: 'fixed',
        shiftOptions: { crossAxis: true, padding: 12 },
        flipOptions: { padding: 12, fallbackAxisSideDirection: 'start' },
        autoUpdate: { ancestorScroll: true, elementResize: true },
      }}
      styles={{
        tooltip: {
          borderRadius: 12,
          fontSize: 16,
          padding: '16px 20px',
        },
        tooltipTitle: {
          fontSize: 17,
          fontWeight: 600,
          marginBottom: 6,
          color: colors.foreground,
        },
        tooltipContent: {
          color: colors.muted,
          lineHeight: 1.6,
        },
        buttonPrimary: {
          backgroundColor: colors.primary,
          borderRadius: 8,
          fontSize: 15,
          fontWeight: 500,
          padding: '8px 16px',
        },
        buttonBack: {
          color: colors.muted,
          fontSize: 15,
        },
        buttonSkip: {
          color: colors.muted,
          fontSize: 14,
        },
      }}
      locale={{
        back: 'Back',
        close: 'Close',
        last: 'Done',
        next: 'Next',
        skip: 'Skip tour',
      }}
    />
  );
}
