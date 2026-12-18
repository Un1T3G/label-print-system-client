'use client';

import React from 'react';
import type { PrintTemplate } from '@/features/templates';
import { Button, Card, CardContent } from '@/shared/ui';
import { Send, Loader2 } from 'lucide-react';
import { usePrinterSettingsStore } from '../../model/printer-settings-store';

interface PrintActionsCardProps {
  totalLabelsCount: number;
  itemsCount: number;
  activeTemplate?: PrintTemplate;
  isSendingPdf: boolean;
  onSendPdfToService: () => void;
}

export function PrintActionsCard({
  totalLabelsCount,
  itemsCount,
  activeTemplate,
  isSendingPdf,
  onSendPdfToService,
}: PrintActionsCardProps) {
  const isActionDisabled = itemsCount === 0 || !activeTemplate;
  const serverUrl = usePrinterSettingsStore((s) => s.serverUrl);
  const displayHost = serverUrl.replace(/^https?:\/\//i, '');

  return (
    <Card>
      <CardContent className="p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground font-medium">Всего к печати:</span>
          <span className="text-2xl font-black text-primary">
            {totalLabelsCount} шт.
          </span>
        </div>

        {/* Send PDF to local print service */}
        <Button
          onClick={onSendPdfToService}
          disabled={isSendingPdf || isActionDisabled}
          size="lg"
          className="w-full h-11 font-semibold shadow-xs"
        >
          {isSendingPdf ? (
            <Loader2 data-icon="inline-start" className="animate-spin" />
          ) : (
            <Send data-icon="inline-start" />
          )}
          <span className="sm:hidden">{isSendingPdf ? 'Отправка...' : 'Отправить на принтер'}</span>
          <span className="hidden sm:inline">
            {isSendingPdf ? 'Отправка PDF в сервис...' : `Отправить на принтер (${displayHost})`}
          </span>
        </Button>
      </CardContent>
    </Card>
  );
}
