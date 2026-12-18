'use client';

import React from 'react';
import Link from 'next/link';
import { usePrintQueue } from '../hooks/use-print-queue';
import { Button } from '@/shared/ui';
import { ArrowLeft, Trash2 } from 'lucide-react';
import {
  PrintQueueEmptyState,
  PrintQueueItemList,
  PrintPreviewCard,
  PrintActionsCard,
} from './queue';

export function PrintQueuePage() {
  const {
    items,
    totalLabelsCount,
    updateQuantity,
    removeItem,
    clearCart,
    templates,
    isLoadingTemplates,
    selectedTemplateId,
    setSelectedTemplateId,
    previewItemIndex,
    setPreviewItemIndex,
    activeTemplate,
    previewItem,
    getItemTemplate,
    isSendingPdf,
    handleSendPdfToService,
  } = usePrintQueue();

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href="/products"
            className="text-muted-foreground hover:text-foreground transition-colors p-1.5 -ml-1.5 rounded-xl active:bg-secondary/60"
          >
            <ArrowLeft className="size-5" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Очередь печати
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block mt-0.5">
              Выберите шаблон, проверьте количество и отправьте ценники на принтер
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearCart}
            className="text-destructive hover:bg-destructive/12 hover:text-destructive shrink-0"
          >
            <Trash2 data-icon="inline-start" />
            <span className="hidden sm:inline">Очистить всю</span>
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <PrintQueueEmptyState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_1fr] gap-5 items-start">
          {/* Print Actions Card: first at top on mobile, top-right on desktop */}
          <div className="lg:col-span-5 lg:col-start-8 lg:row-start-1">
            <PrintActionsCard
              totalLabelsCount={totalLabelsCount}
              itemsCount={items.length}
              activeTemplate={activeTemplate}
              isSendingPdf={isSendingPdf}
              onSendPdfToService={handleSendPdfToService}
            />
          </div>

          {/* Items List: left column on desktop, second on mobile */}
          <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:row-span-2 flex flex-col gap-4">
            <PrintQueueItemList
              items={items}
              totalLabelsCount={totalLabelsCount}
              currencySymbol={activeTemplate?.config?.currencySymbol}
              previewItemIndex={previewItemIndex}
              getItemTemplate={getItemTemplate}
              onSelectPreviewItem={setPreviewItemIndex}
              onUpdateQuantity={updateQuantity}
              onRemoveItem={removeItem}
            />
          </div>

          {/* Template selection & Preview: right column under Print button on desktop, bottom on mobile */}
          <div className="lg:col-span-5 lg:col-start-8 lg:row-start-2">
            <PrintPreviewCard
              templates={templates}
              isLoadingTemplates={isLoadingTemplates}
              activeTemplate={activeTemplate}
              previewItem={previewItem}
              selectedTemplateId={selectedTemplateId}
              onSelectTemplateId={setSelectedTemplateId}
            />
          </div>
        </div>
      )}
    </div>
  );
}
